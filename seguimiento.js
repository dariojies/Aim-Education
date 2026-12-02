// ─────────────────────────────────────────────────────────────────────────────
// Seguimiento preventivo del alumnado (AE-660, protocolo de fidelización,
// prioridades 2 y 3).
//
// No hay un sistema nuevo de registro: el panel junta lo que ya se apunta.
// · Asistencia (la lista que pasan los profes): las 4 faltas seguidas de siempre
//   y, con un criterio que se cambia desde el panel, la asistencia del curso muy
//   baja o la de las últimas 4 semanas muy por debajo de la del curso.
// · Observaciones de los profes: las incidencias de tipo «Seguimiento del
//   interés y participación» (estado 'seguimiento' en aim_incidencias).
// · Avisos a secretaría (📣 desde Pasar lista) con el motivo «Puede dejar la
//   actividad».
// Una alerta no confirma nada: pone al alumno en el panel «Pendiente de
// revisar». Secretaría cambia el estado y apunta cada contacto con la familia;
// todo queda en su historial (y la llamada, en la ficha del alumno). Si al final
// causa baja, el seguimiento se cierra solo como «Baja confirmada» y se ve desde
// la ficha de baja.
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import { ESTADOS_SEGUIMIENTO, NOMBRE_ESTADO_SEGUIMIENTO, ESTADOS_CERRADOS, CRITERIOS_POR_DEFECTO, NOMBRE_OBSERVACION } from './seguimiento-comun.js';

const DIAS_ALERTAS = 90;           // observaciones y avisos que cuentan
const DIAS_VENTANA = 28;           // «las últimas 4 semanas»
const DIAS_SIN_REPETIR = 28;       // tras cerrar uno, la alerta de asistencia no vuelve hasta entonces
const MIN_CLASES_CURSO = 6, MIN_CLASES_VENTANA = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function crearTablasSeguimiento(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS aim_seguimientos (
            id SERIAL PRIMARY KEY,
            student_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
            actividad TEXT NOT NULL,
            estado VARCHAR(20) NOT NULL DEFAULT 'revisar',
            alertas TEXT[] NOT NULL DEFAULT '{}',
            proxima_revision DATE,
            abierto_at TIMESTAMPTZ DEFAULT NOW(),
            abierto_por UUID,
            cerrado_at TIMESTAMPTZ,
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )`);
    // El grupo y los profes que tenía al abrirlo (para el informe, prioridad 4).
    await client.query(`ALTER TABLE aim_seguimientos ADD COLUMN IF NOT EXISTS grupos TEXT`);
    await client.query(`ALTER TABLE aim_seguimientos ADD COLUMN IF NOT EXISTS profesores TEXT`);
    // Uno abierto como mucho por alumno y actividad.
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_seguimiento_abierto ON aim_seguimientos (student_id, actividad) WHERE cerrado_at IS NULL`);
    await client.query(`
        CREATE TABLE IF NOT EXISTS aim_seguimiento_eventos (
            id SERIAL PRIMARY KEY,
            seguimiento_id INTEGER NOT NULL REFERENCES aim_seguimientos(id) ON DELETE CASCADE,
            tipo VARCHAR(12) NOT NULL,
            antes VARCHAR(20),
            despues VARCHAR(20),
            fecha DATE,
            quien UUID,
            motivo TEXT,
            situacion TEXT,
            actuacion TEXT,
            proxima DATE,
            observaciones TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )`);
    await client.query(`CREATE INDEX IF NOT EXISTS ix_seguimiento_eventos ON aim_seguimiento_eventos (seguimiento_id, created_at)`);
    // Las observaciones de seguimiento de los profes van en Incidencias, con su tipo.
    await client.query(`ALTER TABLE aim_incidencias ADD COLUMN IF NOT EXISTS seguimiento VARCHAR(30)`);
}

export function crearSeguimiento({ pool, clubId, authenticateSession, requirePermiso, sqlEsIndividual, rachasDeFaltas, FALTAS_PARA_LLAMAR, llamadaDeFaltas }) {
    const router = express.Router();
    const hoyMadrid = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
    const sumarDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    // El curso empieza el 1 de septiembre.
    const inicioCurso = (hoy) => { const [y, m] = hoy.split('-').map(Number); return `${m >= 9 ? y : y - 1}-09-01`; };
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
    const SQL_PROFES = (g) => `(SELECT string_agg(DISTINCT TRIM(CONCAT(u.name, ' ', COALESCE(u.surname, ''))), ', ')
        FROM jsonb_array_elements(COALESCE(${g}.sessions::jsonb, '[]'::jsonb)) sess
        LEFT JOIN LATERAL jsonb_array_elements(COALESCE(sess->'instructors', '[]'::jsonb)) d ON TRUE
        JOIN users u ON u.user_id::text IN (COALESCE(sess->>'instructorId', ''), COALESCE(d->>'id', '')))`;

    async function criterios() {
        const v = (await pool.query(`SELECT valor FROM aim_ajustes WHERE clave = 'seguimiento_criterios'`)).rows[0]?.valor || {};
        const n = (x, d, min, max) => (Number.isFinite(Number(x)) ? Math.min(max, Math.max(min, Math.round(Number(x)))) : d);
        return { bajada: n(v.bajada, CRITERIOS_POR_DEFECTO.bajada, 5, 100), minimo: n(v.minimo, CRITERIOS_POR_DEFECTO.minimo, 0, 100) };
    }

    // Si ha causado baja de esa actividad, el seguimiento abierto se cierra solo.
    async function cerrarPorBaja() {
        const r = await pool.query(`
            UPDATE aim_seguimientos s SET estado = 'baja', cerrado_at = NOW(), updated_at = NOW()
            FROM aim_bajas b
            WHERE s.cerrado_at IS NULL AND b.student_id = s.student_id AND b.actividad = s.actividad AND b.descartada_at IS NULL
              AND b.fecha_baja >= (s.abierto_at AT TIME ZONE 'Europe/Madrid')::date - 7
            RETURNING s.id, (SELECT estado FROM aim_seguimientos WHERE id = s.id) AS antes`).catch(() => ({ rows: [] }));
        for (const x of r.rows) {
            await pool.query(`INSERT INTO aim_seguimiento_eventos (seguimiento_id, tipo, antes, despues, observaciones) VALUES ($1, 'estado', $2, 'baja', 'Ha causado baja de la actividad (automático).')`, [x.id, x.antes]);
        }
    }

    async function panel({ cerrados = false } = {}) {
        await cerrarPorBaja();
        const hoy = hoyMadrid(), inicio = inicioCurso(hoy), desdeVentana = sumarDias(hoy, -DIAS_VENTANA);
        const crit = await criterios();
        const [miembros, asis, rachas, obs, avisos, segs, llamadas] = await Promise.all([
            pool.query(`
                SELECT gs.student_id, TRIM(CONCAT(s.name, ' ', COALESCE(s.surname, ''))) AS alumno, a.name AS actividad,
                       g.group_id, g.name AS grupo, ${SQL_PROFES('g')} AS profes
                FROM tul_group_students gs
                JOIN tul_groups g ON g.group_id = gs.group_id
                JOIN tul_activities a ON a.activity_id = g.activity_id
                JOIN users s ON s.user_id = gs.student_id
                WHERE a.club_id = $1 AND NOT ${sqlEsIndividual('g', 'a')}`, [clubId]),
            pool.query(`
                SELECT t.student_id, t.group_id,
                       COUNT(*)::int AS total, COUNT(*) FILTER (WHERE t.status IN ('present', 'late'))::int AS vino,
                       COUNT(*) FILTER (WHERE t.date >= $2::date)::int AS total4,
                       COUNT(*) FILTER (WHERE t.date >= $2::date AND t.status IN ('present', 'late'))::int AS vino4,
                       COUNT(*) FILTER (WHERE t.status = 'absent')::int AS faltas,
                       MAX(t.date) FILTER (WHERE t.status <> 'absent')::text AS ultima
                FROM tul_attendance t
                JOIN tul_group_students gs ON gs.group_id = t.group_id AND gs.student_id = t.student_id
                WHERE t.date >= $1::date AND t.date <= $3::date
                GROUP BY t.student_id, t.group_id`, [inicio, desdeVentana, hoy]),
            rachasDeFaltas({ minimo: FALTAS_PARA_LLAMAR }).catch(() => []),
            pool.query(`
                SELECT i.id, i.seguimiento, i.texto, i.created_at, a.name AS actividad, x.student_id,
                       TRIM(CONCAT(au.name, ' ', COALESCE(au.surname, ''))) AS autor
                FROM aim_incidencias i
                CROSS JOIN LATERAL unnest(i.implicados) AS x(student_id)
                LEFT JOIN tul_groups g ON g.group_id = i.group_id
                LEFT JOIN tul_activities a ON a.activity_id = g.activity_id
                LEFT JOIN users au ON au.user_id = i.autor_id
                WHERE i.estado = 'seguimiento' AND i.created_at > NOW() - make_interval(days => $1)
                ORDER BY i.created_at DESC`, [DIAS_ALERTAS]),
            pool.query(`
                SELECT c.id, c.persona_id AS student_id, c.asunto, c.cuerpo, c.estado, c.created_at, split_part(c.plantilla, ':', 3) AS motivo,
                       a.name AS actividad, TRIM(CONCAT(au.name, ' ', COALESCE(au.surname, ''))) AS autor
                FROM aim_comunicaciones c
                LEFT JOIN tul_groups g ON g.group_id::text = split_part(c.plantilla, ':', 6)
                LEFT JOIN tul_activities a ON a.activity_id = g.activity_id
                LEFT JOIN users au ON au.user_id = c.enviado_por
                WHERE c.tipo = 'aviso_profe' AND c.created_at > NOW() - make_interval(days => $1)
                ORDER BY c.created_at DESC`, [DIAS_ALERTAS]),
            pool.query(`
                SELECT s.*, TRIM(CONCAT(u.name, ' ', COALESCE(u.surname, ''))) AS alumno
                FROM aim_seguimientos s JOIN users u ON u.user_id = s.student_id
                WHERE s.cerrado_at IS NULL OR s.cerrado_at > NOW() - make_interval(days => $1)`, [DIAS_ALERTAS]),
            // El último contacto con la familia: llamadas de Faltas o del seguimiento.
            pool.query(`
                SELECT DISTINCT ON (c.persona_id) c.persona_id AS student_id, c.created_at, c.asunto, c.cuerpo,
                       TRIM(CONCAT(u.name, ' ', COALESCE(u.surname, ''))) AS quien
                FROM aim_comunicaciones c LEFT JOIN users u ON u.user_id = c.enviado_por
                WHERE c.tipo = 'llamada'
                ORDER BY c.persona_id, c.created_at DESC`),
        ]);

        const filas = new Map();
        const clave = (st, act) => `${st}|${act}`;
        const fila = (st, act, alumno) => {
            const k = clave(st, act);
            if (!filas.has(k)) filas.set(k, { studentId: st, alumno, actividad: act, grupos: [], profesores: new Set(), groupIds: [], stats: { total: 0, vino: 0, total4: 0, vino4: 0, faltas: 0, ultima: null } });
            return filas.get(k);
        };
        for (const m of miembros.rows) {
            const f = fila(m.student_id, m.actividad, m.alumno);
            f.grupos.push(m.grupo); f.groupIds.push(String(m.group_id));
            for (const p of String(m.profes || '').split(', ').filter(Boolean)) f.profesores.add(p);
        }
        const porGrupo = new Map(asis.rows.map(x => [`${x.student_id}|${x.group_id}`, x]));
        for (const f of filas.values()) {
            for (const g of f.groupIds) {
                const a = porGrupo.get(`${f.studentId}|${g}`);
                if (!a) continue;
                for (const k of ['total', 'vino', 'total4', 'vino4', 'faltas']) f.stats[k] += a[k];
                if (a.ultima && (!f.stats.ultima || a.ultima > f.stats.ultima)) f.stats.ultima = a.ultima;
            }
        }
        const abiertos = new Map(), ultimoCierre = new Map();
        for (const s of segs.rows) {
            const k = clave(s.student_id, s.actividad);
            if (!s.cerrado_at) { abiertos.set(k, s); if (!filas.has(k)) fila(s.student_id, s.actividad, s.alumno); }
            else if (!ultimoCierre.has(k) || new Date(s.cerrado_at) > new Date(ultimoCierre.get(k).cerrado_at)) ultimoCierre.set(k, s);
        }
        const ultLlamada = new Map(llamadas.rows.map(x => [String(x.student_id), x]));
        const ahora = Date.now();
        const salida = [];
        for (const [k, f] of filas) {
            const abierto = abiertos.get(k), cierre = ultimoCierre.get(k);
            const cerradoAt = cierre ? new Date(cierre.cerrado_at).getTime() : 0;
            const tras = (fecha) => new Date(fecha).getTime() > cerradoAt;
            const alertas = [];
            for (const r of rachas) {
                if (String(r.studentId) !== String(f.studentId) || r.actividad !== f.actividad) continue;
                alertas.push({ tipo: 'faltas', texto: `${r.racha} faltas seguidas en ${r.clase}`, fecha: r.desde, nueva: !r.contactado && !r.avisoFalta, contactado: r.contactado, avisoFalta: !!r.avisoFalta });
            }
            const s = f.stats, pc = pct(s.vino, s.total), p4 = pct(s.vino4, s.total4);
            const asistenciaNueva = !cerradoAt || ahora - cerradoAt > DIAS_SIN_REPETIR * 864e5;
            if (s.total >= MIN_CLASES_CURSO && pc < crit.minimo) alertas.push({ tipo: 'asistencia', texto: `Asistencia del curso: ${pc} % (menos del ${crit.minimo} %)`, nueva: asistenciaNueva });
            else if (s.total4 >= MIN_CLASES_VENTANA && pc != null && p4 <= pc - crit.bajada) alertas.push({ tipo: 'asistencia', texto: `Últimas 4 semanas: ${p4} % (en el curso, ${pc} %)`, nueva: asistenciaNueva });
            const susObs = obs.rows.filter(o => String(o.student_id) === String(f.studentId) && (!o.actividad || o.actividad === f.actividad));
            for (const o of susObs) alertas.push({ tipo: 'observacion', texto: NOMBRE_OBSERVACION[o.seguimiento] || 'Observación', fecha: o.created_at, nueva: tras(o.created_at) });
            const susAvisos = avisos.rows.filter(a => String(a.student_id) === String(f.studentId) && (!a.actividad || a.actividad === f.actividad));
            for (const a of susAvisos.filter(a => a.motivo === 'dejar')) alertas.push({ tipo: 'posible_baja', texto: `${a.autor || 'Un profe'} avisa de que puede dejar la actividad`, fecha: a.created_at, nueva: tras(a.created_at) });
            if (!abierto && !(cerrados && cierre) && !alertas.some(a => a.nueva)) continue;
            const ll = ultLlamada.get(String(f.studentId));
            const base = abierto || (cerrados && !alertas.some(a => a.nueva) ? cierre : null);
            salida.push({
                clave: k, studentId: f.studentId, alumno: f.alumno, actividad: f.actividad,
                grupos: f.grupos.join(', '), profesores: [...f.profesores].join(', '),
                asistencia: s.total ? { curso: pc, ultimas: s.total4 ? p4 : null, clases: s.total, faltas: s.faltas, ultima: s.ultima } : null,
                alertas,
                observaciones: susObs.slice(0, 3).map(o => ({ id: o.id, tipo: NOMBRE_OBSERVACION[o.seguimiento] || 'Observación', texto: o.texto, fecha: o.created_at, autor: o.autor })),
                avisos: susAvisos.slice(0, 3).map(a => ({ id: a.id, asunto: a.asunto, nota: a.cuerpo, fecha: a.created_at, atendido: a.estado === 'atendido', autor: a.autor })),
                ultimoContacto: ll ? { fecha: ll.created_at, quien: ll.quien, asunto: ll.asunto, nota: ll.cuerpo } : null,
                seguimientoId: base?.id || null, estado: base ? base.estado : 'revisar', cerrado: !!base?.cerrado_at,
                abiertoAt: base?.abierto_at || null, proximaRevision: base?.proxima_revision ? String(base.proxima_revision).slice(0, 10) : null,
                revisarHoy: !!(base && !base.cerrado_at && base.proxima_revision && String(base.proxima_revision).slice(0, 10) <= hoy),
            });
        }
        const orden = Object.fromEntries(ESTADOS_SEGUIMIENTO.map(([k], i) => [k, i]));
        salida.sort((a, b) => (b.revisarHoy - a.revisarHoy) || (orden[a.estado] - orden[b.estado]) || a.alumno.localeCompare(b.alumno, 'es'));
        return { filas: salida, criterios: crit, hoy };
    }

    // El seguimiento abierto de ese alumno y actividad (se abre si no lo hay).
    async function abrir(client, studentId, actividad, userId, alertas = []) {
        const r = await client.query(`SELECT * FROM aim_seguimientos WHERE student_id = $1 AND actividad = $2 AND cerrado_at IS NULL`, [studentId, actividad]);
        if (r.rows[0]) return r.rows[0];
        // Sus grupos de esa actividad y sus profes, como están hoy.
        const g = (await client.query(
            `SELECT string_agg(DISTINCT g.name, ', ') AS grupos, string_agg(DISTINCT p.nombre, ', ') AS profes
             FROM tul_group_students gs
             JOIN tul_groups g ON g.group_id = gs.group_id
             JOIN tul_activities a ON a.activity_id = g.activity_id
             LEFT JOIN LATERAL (SELECT unnest(string_to_array(${SQL_PROFES('g')}, ', ')) AS nombre) p ON TRUE
             WHERE gs.student_id = $1 AND a.club_id = $2 AND a.name = $3`, [studentId, clubId, actividad])).rows[0] || {};
        const n = await client.query(
            `INSERT INTO aim_seguimientos (student_id, actividad, estado, alertas, abierto_por, grupos, profesores) VALUES ($1, $2, 'revisar', $3, $4, $5, $6)
             ON CONFLICT (student_id, actividad) WHERE cerrado_at IS NULL DO UPDATE SET updated_at = NOW() RETURNING *`,
            [studentId, actividad, alertas, userId, g.grupos || null, g.profes || null]);
        return n.rows[0];
    }
    async function cambiarEstado(client, seg, estado, userId, observaciones = null) {
        if (seg.estado === estado && !observaciones) return seg;
        const cerrar = ESTADOS_CERRADOS.includes(estado);
        const r = await client.query(
            `UPDATE aim_seguimientos SET estado = $2, updated_at = NOW(), cerrado_at = CASE WHEN $3::boolean THEN NOW() ELSE NULL END,
                    proxima_revision = CASE WHEN $3::boolean THEN NULL ELSE proxima_revision END
             WHERE id = $1 RETURNING *`, [seg.id, estado, cerrar]);
        if (seg.estado !== estado || observaciones) {
            await client.query(`INSERT INTO aim_seguimiento_eventos (seguimiento_id, tipo, antes, despues, quien, observaciones) VALUES ($1, 'estado', $2, $3, $4, $5)`,
                [seg.id, seg.estado, estado, userId, observaciones]);
        }
        return r.rows[0];
    }
    const datosAlumno = (b) => {
        const studentId = String(b?.studentId || ''), actividad = String(b?.actividad || '').trim().slice(0, 200);
        return UUID.test(studentId) && actividad ? { studentId, actividad } : null;
    };

    router.get('/api/admin/seguimiento', authenticateSession, requirePermiso('seguimiento'), async (req, res) => {
        try {
            res.set('Cache-Control', 'no-store');
            res.json(await panel({ cerrados: req.query.cerrados === '1' }));
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    router.put('/api/admin/seguimiento/criterios', authenticateSession, requirePermiso('seguimiento'), async (req, res) => {
        const bajada = Number(req.body?.bajada), minimo = Number(req.body?.minimo);
        if (!(bajada >= 5 && bajada <= 100) || !(minimo >= 0 && minimo <= 100)) return res.status(400).json({ error: 'La bajada va de 5 a 100 puntos y el mínimo, de 0 a 100 %.' });
        try {
            await pool.query(
                `INSERT INTO aim_ajustes (clave, valor, actualizado_at, actualizado_por) VALUES ('seguimiento_criterios', $1::jsonb, NOW(), $2)
                 ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_at = NOW(), actualizado_por = EXCLUDED.actualizado_por`,
                [JSON.stringify({ bajada: Math.round(bajada), minimo: Math.round(minimo) }), req.userSession.userId]);
            res.json({ criterios: await criterios() });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    router.post('/api/admin/seguimiento/estado', authenticateSession, requirePermiso('seguimiento'), async (req, res) => {
        const a = datosAlumno(req.body);
        const estado = NOMBRE_ESTADO_SEGUIMIENTO[req.body?.estado] ? req.body.estado : null;
        if (!a || !estado) return res.status(400).json({ error: 'Falta el alumno, la actividad o el estado.' });
        const nota = String(req.body?.nota || '').trim().slice(0, 2000) || null;
        const alertas = (Array.isArray(req.body?.alertas) ? req.body.alertas : []).map(String).slice(0, 10);
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            // Reabrir uno cerrado es abrir otro nuevo (el cerrado se queda en su historial).
            const seg = await abrir(client, a.studentId, a.actividad, req.userSession.userId, alertas);
            await cambiarEstado(client, seg, estado, req.userSession.userId, nota);
            await client.query('COMMIT');
            res.json({ success: true });
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); res.status(500).json({ error: err.message }); }
        finally { client.release(); }
    });

    // Un contacto con la familia (o una actuación): queda en el historial del
    // seguimiento y, como llamada, en la ficha del alumno. Si tiene faltas
    // seguidas sin llamar en esa actividad, cuenta como la llamada de Faltas.
    router.post('/api/admin/seguimiento/contacto', authenticateSession, requirePermiso('seguimiento'), async (req, res) => {
        const a = datosAlumno(req.body);
        if (!a) return res.status(400).json({ error: 'Falta el alumno o la actividad.' });
        const b = req.body || {};
        const texto = (v) => String(v || '').trim().slice(0, 2000) || null;
        const fecha = FECHA.test(String(b.fecha || '')) ? b.fecha : hoyMadrid();
        if (fecha > hoyMadrid()) return res.status(400).json({ error: 'La fecha del contacto no puede ser futura.' });
        const proxima = FECHA.test(String(b.proxima || '')) ? b.proxima : null;
        const estado = NOMBRE_ESTADO_SEGUIMIENTO[b.estado] ? b.estado : 'contactado';
        const c = { motivo: texto(b.motivo), situacion: texto(b.situacion), actuacion: texto(b.actuacion), observaciones: texto(b.observaciones) };
        if (!c.motivo && !c.situacion && !c.actuacion && !c.observaciones) return res.status(400).json({ error: 'Apunta al menos qué te han contado o qué se ha hecho.' });
        const alertas = (Array.isArray(b.alertas) ? b.alertas : []).map(String).slice(0, 10);
        const yo = req.userSession.userId;
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            let seg = await abrir(client, a.studentId, a.actividad, yo, alertas);
            await client.query(
                `INSERT INTO aim_seguimiento_eventos (seguimiento_id, tipo, fecha, quien, motivo, situacion, actuacion, proxima, observaciones)
                 VALUES ($1, 'contacto', $2, $3, $4, $5, $6, $7, $8)`,
                [seg.id, fecha, yo, c.motivo, c.situacion, c.actuacion, proxima, c.observaciones]);
            await client.query(`UPDATE aim_seguimientos SET proxima_revision = $2, updated_at = NOW() WHERE id = $1`, [seg.id, proxima]);
            seg = await cambiarEstado(client, { ...seg, proxima_revision: proxima }, estado, yo);
            // En la ficha del alumno, como las llamadas de Faltas.
            const resumen = [c.motivo && `Lo que cuenta la familia: ${c.motivo}`, c.situacion && `Situación: ${c.situacion}`,
                c.actuacion && `Qué se ha hecho: ${c.actuacion}`, proxima && `Próxima revisión: ${proxima.split('-').reverse().join('/')}`,
                c.observaciones && `Observaciones: ${c.observaciones}`].filter(Boolean).join('\n');
            const rachas = (await rachasDeFaltas({ minimo: FALTAS_PARA_LLAMAR, studentId: a.studentId }).catch(() => []))
                .filter(r => r.actividad === a.actividad && !r.contactado);
            let apuntadas = 0;
            for (const r of rachas) {
                const x = await client.query(
                    `INSERT INTO aim_comunicaciones (persona_id, destinatarios, asunto, cuerpo, plantilla, tipo, estado, enviado_por)
                     SELECT $1::uuid, '{}', $2::text, $3::text, $4::varchar, 'llamada', 'hecha', $5::uuid
                     WHERE NOT EXISTS (SELECT 1 FROM aim_comunicaciones WHERE persona_id = $1::uuid AND tipo = 'llamada' AND plantilla = $4::varchar)`,
                    [a.studentId, `Llamada a la familia: ${r.racha} faltas seguidas en ${r.clase}`, resumen, llamadaDeFaltas(r.groupId, r.desde, r.racha), yo]);
                apuntadas += x.rowCount;
            }
            if (!apuntadas) {
                await client.query(
                    `INSERT INTO aim_comunicaciones (persona_id, destinatarios, asunto, cuerpo, plantilla, tipo, estado, enviado_por)
                     VALUES ($1, '{}', $2, $3, $4, 'llamada', 'hecha', $5)`,
                    [a.studentId, `Contacto con la familia (seguimiento de ${a.actividad})`, resumen, `llamada:seguimiento:${seg.id}:${fecha}`.slice(0, 80), yo]);
            }
            await client.query('COMMIT');
            res.json({ success: true, estado: seg.estado });
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); res.status(500).json({ error: err.message }); }
        finally { client.release(); }
    });

    // Todo el historial de seguimiento de un alumno (de una actividad o de todas).
    async function historial(studentId, actividad = null) {
        const segs = (await pool.query(
            `SELECT s.*, TRIM(CONCAT(u.name, ' ', COALESCE(u.surname, ''))) AS abierto_por_nombre FROM aim_seguimientos s
             LEFT JOIN users u ON u.user_id = s.abierto_por
             WHERE s.student_id = $1 AND ($2::text IS NULL OR s.actividad = $2) ORDER BY s.abierto_at DESC`, [studentId, actividad])).rows;
        const ev = segs.length ? (await pool.query(
            `SELECT e.*, TRIM(CONCAT(u.name, ' ', COALESCE(u.surname, ''))) AS quien_nombre FROM aim_seguimiento_eventos e
             LEFT JOIN users u ON u.user_id = e.quien WHERE e.seguimiento_id = ANY($1::int[]) ORDER BY e.created_at DESC`, [segs.map(s => s.id)])).rows : [];
        return segs.map(s => ({
            id: s.id, actividad: s.actividad, estado: s.estado, alertas: s.alertas, abiertoAt: s.abierto_at, abiertoPor: s.abierto_por_nombre || null,
            cerradoAt: s.cerrado_at, proximaRevision: s.proxima_revision ? String(s.proxima_revision).slice(0, 10) : null,
            eventos: ev.filter(e => e.seguimiento_id === s.id).map(e => ({
                id: e.id, tipo: e.tipo, antes: e.antes, despues: e.despues, fecha: e.fecha ? String(e.fecha).slice(0, 10) : null, cuando: e.created_at,
                quien: e.quien_nombre || null, motivo: e.motivo, situacion: e.situacion, actuacion: e.actuacion,
                proxima: e.proxima ? String(e.proxima).slice(0, 10) : null, observaciones: e.observaciones,
            })),
        }));
    }
    router.get('/api/admin/seguimiento/historial', authenticateSession, requirePermiso('seguimiento'), async (req, res) => {
        const studentId = String(req.query.studentId || '');
        if (!UUID.test(studentId)) return res.status(400).json({ error: 'Falta el alumno.' });
        try {
            res.set('Cache-Control', 'no-store');
            res.json({ seguimientos: await historial(studentId, req.query.actividad ? String(req.query.actividad) : null) });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    return { router, historial };
}
