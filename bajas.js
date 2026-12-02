// ─────────────────────────────────────────────────────────────────────────────
// Registro y análisis de bajas (AE-660, protocolo de fidelización, prioridad 1).
//
// · Cada vez que un alumno deja una actividad (sale de su grupo y no está ni se
//   apunta en otro grupo de la misma actividad) queda una «ficha de baja»
//   pendiente. Se sacan del histórico de altas y bajas (tul_enrollment_history),
//   que escriben la web y Learning Dungeon: así salen todas, se den donde se den.
//   Los cambios de grupo dentro de la actividad y las clases individuales no cuentan.
// · Secretaría decide: manda a la familia un enlace al cuestionario (sin iniciar
//   sesión) o lo rellena ella durante la llamada. Las dos vías guardan lo mismo.
// · La dirección apunta aparte la «causa identificada por AIM».
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import crypto from 'crypto';
import { MOTIVOS_BAJA, MOTIVOS_SECUNDARIOS, NOMBRE_MOTIVO_BAJA, NOMBRE_CAUSA_AIM, PREGUNTAS_BAJA, limpiarRespuestasBaja } from './motivos-baja.js';

// Las bajas de antes de esta fecha no se registran (el protocolo empieza aquí).
const BAJAS_DESDE = '2026-11-01';
const MS_SINCRONIZAR = 60 * 1000;

export async function crearTablasBajas(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS aim_bajas (
            id SERIAL PRIMARY KEY,
            student_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
            actividad TEXT NOT NULL,
            fecha_baja DATE NOT NULL,
            group_ids UUID[] NOT NULL DEFAULT '{}',
            grupos TEXT,
            profesores TEXT,
            profesor_ids UUID[] NOT NULL DEFAULT '{}',
            historial_ids UUID[] NOT NULL DEFAULT '{}',
            enviado_at TIMESTAMPTZ,
            enviado_a TEXT[],
            enviado_por UUID,
            canal VARCHAR(20),
            motivo VARCHAR(30),
            otros_motivos TEXT[] NOT NULL DEFAULT '{}',
            mejorar TEXT,
            continuar TEXT,
            respondido_at TIMESTAMPTZ,
            registrado_por UUID,
            causa_aim VARCHAR(30),
            causa_aim_nota TEXT,
            causa_aim_por UUID,
            causa_aim_at TIMESTAMPTZ,
            descartada_at TIMESTAMPTZ,
            descartada_por UUID,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (student_id, actividad, fecha_baja)
        )`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_aim_bajas_fecha ON aim_bajas (fecha_baja DESC)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_aim_bajas_historial ON aim_bajas USING GIN (historial_ids)`);
}

export function crearBajas({ pool, clubId, authenticateSession, requirePermiso, permisos, sqlEsIndividual, paginaCorreo, escHtml, firmar, enviarCuestionario }) {
    const router = express.Router();
    // La fecha de Madrid de un created_at sin zona (va en la hora del servidor de la base).
    const diaMadrid = (col) => `((${col} AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Europe/Madrid')::date`;
    // ¿Sigue (o ha vuelto) en otro grupo de la misma actividad? Entonces no es baja.
    const sigueEnLaActividad = (alias) => `(
        EXISTS (SELECT 1 FROM tul_group_students gs JOIN tul_groups g2 ON g2.group_id = gs.group_id
                JOIN tul_activities a2 ON a2.activity_id = g2.activity_id
                WHERE gs.student_id = ${alias}.student_id AND a2.club_id = $1 AND a2.name = ${alias}.actividad))`;

    let ultima = 0, enCurso = null;
    async function sincronizar(forzar = false) {
        if (!forzar && Date.now() - ultima < MS_SINCRONIZAR) return;
        if (enCurso) return enCurso;
        enCurso = (async () => {
            // 1) Las salidas de un grupo que aún no tienen ficha, juntas por alumno,
            //    actividad y día (salir del grupo del lunes y del miércoles es una baja).
            await pool.query(`
                INSERT INTO aim_bajas (student_id, actividad, fecha_baja, group_ids, grupos, historial_ids)
                SELECT h.student_id, h.activity_name, ${diaMadrid('h.created_at')},
                       array_agg(DISTINCT h.group_id), string_agg(DISTINCT h.group_name, ', '), array_agg(h.id)
                FROM tul_enrollment_history h
                JOIN users u ON u.user_id = h.student_id
                LEFT JOIN tul_groups g ON g.group_id = h.group_id
                LEFT JOIN tul_activities a ON a.activity_id = g.activity_id
                WHERE h.club_id = $1 AND h.action = 'unenrolled' AND h.activity_name IS NOT NULL
                  AND ${diaMadrid('h.created_at')} >= $2::date
                  AND NOT EXISTS (SELECT 1 FROM aim_bajas b WHERE h.id = ANY(b.historial_ids))
                  -- Las clases individuales se acaban: no son bajas.
                  AND NOT (CASE WHEN g.group_id IS NOT NULL THEN ${sqlEsIndividual('g', 'a')}
                           ELSE (h.group_name ILIKE '%speaking%' OR h.activity_name ILIKE '%speaking%') END)
                  -- Sigue en otro grupo de la actividad…
                  AND NOT EXISTS (SELECT 1 FROM tul_group_students gs JOIN tul_groups g2 ON g2.group_id = gs.group_id
                                  JOIN tul_activities a2 ON a2.activity_id = g2.activity_id
                                  WHERE gs.student_id = h.student_id AND a2.club_id = $1 AND a2.name = h.activity_name)
                  -- …o se ha cambiado de grupo (se apunta a otro de la misma actividad).
                  AND NOT EXISTS (SELECT 1 FROM tul_enrollment_history e
                                  WHERE e.student_id = h.student_id AND e.club_id = h.club_id AND e.action = 'enrolled'
                                    AND e.activity_name = h.activity_name AND e.group_id <> h.group_id
                                    AND e.created_at >= h.created_at - INTERVAL '1 day')
                GROUP BY h.student_id, h.activity_name, ${diaMadrid('h.created_at')}
                ON CONFLICT (student_id, actividad, fecha_baja) DO UPDATE SET
                    group_ids = ARRAY(SELECT DISTINCT unnest(aim_bajas.group_ids || EXCLUDED.group_ids)),
                    historial_ids = ARRAY(SELECT DISTINCT unnest(aim_bajas.historial_ids || EXCLUDED.historial_ids)),
                    grupos = (SELECT string_agg(DISTINCT x, ', ') FROM unnest(string_to_array(COALESCE(aim_bajas.grupos, '') || ', ' || COALESCE(EXCLUDED.grupos, ''), ', ')) x WHERE x <> '')`,
                [clubId, BAJAS_DESDE]);
            // 2) Los profesores de esos grupos, tal y como estaban (del horario).
            await pool.query(`
                UPDATE aim_bajas b SET profesor_ids = p.ids, profesores = p.nombres
                FROM (
                    SELECT b2.id, array_agg(DISTINCT u.user_id) AS ids,
                           string_agg(DISTINCT TRIM(CONCAT(u.name, ' ', COALESCE(u.surname, ''))), ', ') AS nombres
                    FROM aim_bajas b2
                    JOIN tul_groups g ON g.group_id = ANY(b2.group_ids)
                    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(g.sessions::jsonb, '[]'::jsonb)) sess
                    LEFT JOIN LATERAL jsonb_array_elements(COALESCE(sess->'instructors', '[]'::jsonb)) d ON TRUE
                    JOIN users u ON u.user_id::text IN (COALESCE(sess->>'instructorId', ''), COALESCE(d->>'id', ''))
                    WHERE b2.profesores IS NULL
                    GROUP BY b2.id) p
                WHERE b.id = p.id`);
            // 3) Si ha vuelto a la actividad (o se ha apuntado a otro grupo de ella)
            //    antes de que nadie tocara la ficha, no era una baja.
            await pool.query(`
                DELETE FROM aim_bajas b
                WHERE b.enviado_at IS NULL AND b.respondido_at IS NULL AND b.causa_aim IS NULL AND b.descartada_at IS NULL
                  AND (${sigueEnLaActividad('b')}
                       OR EXISTS (SELECT 1 FROM tul_enrollment_history e
                                  WHERE e.student_id = b.student_id AND e.club_id = $1 AND e.action = 'enrolled'
                                    AND e.activity_name = b.actividad AND ${diaMadrid('e.created_at')} >= b.fecha_baja - 1))`, [clubId]);
            ultima = Date.now();
        })().finally(() => { enCurso = null; });
        return enCurso;
    }

    const estadoDe = (b) => (b.descartada_at ? 'descartada' : b.respondido_at ? 'respondida' : b.enviado_at ? 'enviada' : 'pendiente');
    const fila = (b) => ({
        id: b.id, alumnoId: b.student_id, alumno: b.alumno, actividad: b.actividad, grupos: b.grupos, profesores: b.profesores,
        fechaBaja: b.fecha_baja, estado: estadoDe(b),
        enviadoAt: b.enviado_at, enviadoA: b.enviado_a || [], enviadoPor: b.enviado_por_nombre || null,
        canal: b.canal, motivo: b.motivo, otros: b.otros_motivos || [], mejorar: b.mejorar, continuar: b.continuar,
        respondidoAt: b.respondido_at, registradoPor: b.registrado_por_nombre || null,
        causaAim: b.causa_aim, causaAimNota: b.causa_aim_nota, causaAimPor: b.causa_aim_por_nombre || null, causaAimAt: b.causa_aim_at,
        contactos: b.contactos || [],
        seguimiento: b.seguimiento || null,
    });
    const SQL_LISTA = `
        SELECT b.*, TRIM(CONCAT(s.name, ' ', COALESCE(s.surname, ''))) AS alumno,
               TRIM(CONCAT(ue.name, ' ', COALESCE(ue.surname, ''))) AS enviado_por_nombre,
               TRIM(CONCAT(ur.name, ' ', COALESCE(ur.surname, ''))) AS registrado_por_nombre,
               TRIM(CONCAT(uc.name, ' ', COALESCE(uc.surname, ''))) AS causa_aim_por_nombre,
               -- A quién llamar o escribir: la familia (y el propio alumno si tiene correo o teléfono).
               COALESCE((SELECT json_agg(json_build_object('nombre', TRIM(CONCAT(f.name, ' ', COALESCE(f.surname, ''))), 'telefono', f.phone, 'email', f.email) ORDER BY f.name)
                         FROM users f WHERE f.user_id IN (SELECT familiar_id FROM aim_familias WHERE persona_id = b.student_id
                                                         UNION SELECT persona_id FROM aim_familias WHERE familiar_id = b.student_id
                                                         UNION SELECT b.student_id)), '[]') AS contactos,
               -- Si estuvo en seguimiento (AE-660, prioridad 2), para verlo desde la baja.
               (SELECT json_build_object('id', s.id, 'abiertoAt', s.abierto_at, 'estado', s.estado,
                        'contactos', (SELECT COUNT(*) FROM aim_seguimiento_eventos e WHERE e.seguimiento_id = s.id AND e.tipo = 'contacto'))
                FROM aim_seguimientos s
                WHERE s.student_id = b.student_id AND s.actividad = b.actividad
                  AND (s.abierto_at AT TIME ZONE 'Europe/Madrid')::date <= b.fecha_baja + 7
                ORDER BY s.abierto_at DESC LIMIT 1) AS seguimiento
        FROM aim_bajas b
        JOIN users s ON s.user_id = b.student_id
        LEFT JOIN users ue ON ue.user_id = b.enviado_por
        LEFT JOIN users ur ON ur.user_id = b.registrado_por
        LEFT JOIN users uc ON uc.user_id = b.causa_aim_por`;
    const una = async (id) => (await pool.query(`${SQL_LISTA} WHERE b.id = $1`, [id])).rows[0];
    const idValido = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

    router.get('/api/admin/bajas', authenticateSession, requirePermiso('bajas'), async (req, res) => {
        try {
            await sincronizar(req.query.fresco === '1');
            const r = await pool.query(`${SQL_LISTA} ORDER BY b.fecha_baja DESC, b.id DESC LIMIT 500`);
            res.set('Cache-Control', 'no-store');
            res.json({ bajas: r.rows.map(fila), puedeCausa: !!permisos(req).causaBajas, desde: BAJAS_DESDE });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // El enlace al cuestionario, por correo a la familia.
    router.post('/api/admin/bajas/:id/enviar', authenticateSession, requirePermiso('bajas'), async (req, res) => {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ error: 'Baja no válida.' });
        try {
            const b = await una(id);
            if (!b) return res.status(404).json({ error: 'Esa baja ya no está.' });
            if (b.respondido_at) return res.status(409).json({ error: 'El cuestionario ya está contestado.' });
            const r = await enviarCuestionario({ baja: b, enlace: `/cuestionario-baja/${id}/${await firmar(`baja:${id}`)}`, userId: req.userSession.userId });
            if (r.error) return res.status(r.status || 500).json({ error: r.error });
            await pool.query(`UPDATE aim_bajas SET enviado_at = NOW(), enviado_a = $2, enviado_por = $3 WHERE id = $1`, [id, r.a, req.userSession.userId]);
            res.json({ baja: fila(await una(id)) });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // Secretaría lo rellena durante la llamada (o lo corrige).
    router.put('/api/admin/bajas/:id/respuestas', authenticateSession, requirePermiso('bajas'), async (req, res) => {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ error: 'Baja no válida.' });
        const r = limpiarRespuestasBaja(req.body);
        if (!r.motivo) return res.status(400).json({ error: 'Falta el motivo principal.' });
        try {
            const b = (await pool.query(`SELECT canal FROM aim_bajas WHERE id = $1`, [id])).rows[0];
            if (!b) return res.status(404).json({ error: 'Esa baja ya no está.' });
            if (b.canal === 'formulario') return res.status(409).json({ error: 'Lo ha contestado la familia: sus respuestas no se cambian.' });
            await pool.query(
                `UPDATE aim_bajas SET canal = 'llamada', motivo = $2, otros_motivos = $3, mejorar = $4, continuar = $5,
                        respondido_at = COALESCE(respondido_at, NOW()), registrado_por = $6, descartada_at = NULL, descartada_por = NULL
                 WHERE id = $1`, [id, r.motivo, r.otros, r.mejorar, r.continuar, req.userSession.userId]);
            res.json({ baja: fila(await una(id)) });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // La causa identificada por AIM: solo la dirección.
    router.put('/api/admin/bajas/:id/causa', authenticateSession, requirePermiso('causaBajas'), async (req, res) => {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ error: 'Baja no válida.' });
        const causa = req.body?.causa ? String(req.body.causa) : null;
        if (causa && !NOMBRE_CAUSA_AIM[causa]) return res.status(400).json({ error: 'Esa causa no está en la lista.' });
        const nota = String(req.body?.nota || '').trim().slice(0, 2000) || null;
        try {
            const r = await pool.query(
                `UPDATE aim_bajas SET causa_aim = $2::varchar, causa_aim_nota = $3, causa_aim_por = $4, causa_aim_at = CASE WHEN $2::varchar IS NULL THEN NULL ELSE NOW() END
                 WHERE id = $1 RETURNING id`, [id, causa, causa ? nota : null, causa ? req.userSession.userId : null]);
            if (!r.rowCount) return res.status(404).json({ error: 'Esa baja ya no está.' });
            res.json({ baja: fila(await una(id)) });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // «No es una baja» (un error al quitarle de la clase, por ejemplo) o deshacerlo.
    router.put('/api/admin/bajas/:id/descartar', authenticateSession, requirePermiso('bajas'), async (req, res) => {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ error: 'Baja no válida.' });
        const si = req.body?.descartar !== false;
        try {
            const r = await pool.query(
                `UPDATE aim_bajas SET descartada_at = CASE WHEN $2 THEN NOW() END, descartada_por = CASE WHEN $2 THEN $3::uuid END
                 WHERE id = $1 AND ($2 = false OR respondido_at IS NULL) RETURNING id`, [id, si, req.userSession.userId]);
            if (!r.rowCount) return res.status(409).json({ error: 'Una baja con el cuestionario contestado no se puede descartar.' });
            res.json({ baja: fila(await una(id)) });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // ── El cuestionario de la familia (enlace firmado, sin iniciar sesión) ──
    const esFirma = (f) => /^[A-Za-z0-9_-]{24}$/.test(String(f || ''));
    async function firmaBuena(id, f) {
        if (!id || !esFirma(f)) return false;
        return crypto.timingSafeEqual(Buffer.from(await firmar(`baja:${id}`)), Buffer.from(f));
    }
    const opcion = (tipo, name, [k, t], marcado) => `
        <label style="display:flex;gap:10px;align-items:flex-start;padding:9px 10px;border:1px solid #e5e2da;border-radius:10px;cursor:pointer;font-size:14px;line-height:1.35">
          <input type="${tipo}" name="${name}" value="${k}"${marcado ? ' checked' : ''}${tipo === 'radio' ? ' required' : ''} style="margin-top:2px;flex:none">
          <span>${escHtml(t)}</span>
        </label>`;
    const titulo = (t, extra = '') => `<p style="font-weight:700;font-size:15px;margin:22px 0 8px">${escHtml(t)}${extra}</p>`;
    function formulario(b, ruta, error = '', previo = {}) {
        const area = (name, v) => `<textarea name="${name}" rows="4" maxlength="2000" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #ddd;border-radius:10px;font:inherit">${escHtml(v || '')}</textarea>`;
        return `
          ${error ? `<p style="color:#c62828;font-weight:700;margin:14px 0 0">${escHtml(error)}</p>` : ''}
          <form method="post" action="${ruta}" style="text-align:left;margin-top:8px">
            ${titulo(`1. ${PREGUNTAS_BAJA.motivo}`, ' <span style="color:#c62828">*</span>')}
            <div style="display:grid;gap:6px">${MOTIVOS_BAJA.map(m => opcion('radio', 'motivo', m, previo.motivo === m[0])).join('')}</div>
            ${titulo(`2. ${PREGUNTAS_BAJA.otros}`, ' <span style="font-weight:400;color:#888">(opcional, puedes marcar varios)</span>')}
            <div style="display:grid;gap:6px">${MOTIVOS_SECUNDARIOS.map(m => opcion('checkbox', 'otros', m, (previo.otros || []).includes(m[0]))).join('')}</div>
            ${titulo(`3. ${PREGUNTAS_BAJA.mejorar}`, ' <span style="font-weight:400;color:#888">(opcional)</span>')}
            ${area('mejorar', previo.mejorar)}
            ${titulo(`4. ${PREGUNTAS_BAJA.continuar}`, ' <span style="font-weight:400;color:#888">(opcional)</span>')}
            ${area('continuar', previo.continuar)}
            <button type="submit" style="margin-top:18px;width:100%;padding:13px;border:0;border-radius:999px;background:#5233A8;color:#fff;font-weight:700;font-size:15px;cursor:pointer">Enviar</button>
          </form>`;
    }
    // La página del cuestionario es más ancha que la de los avisos.
    const ancha = (html) => html.replace('max-width:460px', 'max-width:600px');
    async function cuestionario(req, res) {
        const id = idValido(req.params.id);
        const malo = (t) => res.status(400).type('html').send(paginaCorreo('Este enlace no vale', t));
        try {
            if (!(await firmaBuena(id, req.params.firma))) return malo('Comprueba que lo has copiado entero.');
            const b = (await pool.query(
                `SELECT b.*, s.name AS alumno_nombre FROM aim_bajas b JOIN users s ON s.user_id = b.student_id WHERE b.id = $1`, [id])).rows[0];
            if (!b) return malo('Este cuestionario ya no está disponible.');
            res.set('Cache-Control', 'no-store');
            if (b.respondido_at) return res.type('html').send(paginaCorreo('¡Gracias!', 'Ya tenemos vuestras respuestas. Nos ayudan mucho a mejorar.'));
            const ruta = `/cuestionario-baja/${id}/${req.params.firma}`;
            const intro = `Sentimos que <b>${escHtml(b.alumno_nombre || '')}</b> deje <b>${escHtml(b.actividad)}</b>. Para mejorar, nos ayudaría mucho saber por qué. Solo la primera pregunta es obligatoria.`;
            if (req.method === 'POST') {
                const r = limpiarRespuestasBaja(req.body);
                if (!r.motivo) return res.status(400).type('html').send(ancha(paginaCorreo('Antes de que te vayas…', intro, formulario(b, ruta, 'Elige el motivo principal (pregunta 1).', r))));
                const g = await pool.query(
                    `UPDATE aim_bajas SET canal = 'formulario', motivo = $2, otros_motivos = $3, mejorar = $4, continuar = $5,
                            respondido_at = NOW(), registrado_por = NULL, descartada_at = NULL, descartada_por = NULL
                     WHERE id = $1 AND respondido_at IS NULL RETURNING id`, [id, r.motivo, r.otros, r.mejorar, r.continuar]);
                return res.type('html').send(paginaCorreo('¡Gracias!', g.rowCount
                    ? 'Hemos recibido vuestras respuestas. Nos ayudan mucho a mejorar. Si algún día queréis volver, aquí estaremos.'
                    : 'Ya tenemos vuestras respuestas. Nos ayudan mucho a mejorar.'));
            }
            res.type('html').send(ancha(paginaCorreo('Antes de que te vayas…', intro, formulario(b, ruta))));
        } catch { res.status(500).type('html').send(paginaCorreo('No se ha podido abrir', 'Inténtalo de nuevo en un rato.')); }
    }
    router.get('/cuestionario-baja/:id/:firma', cuestionario);
    router.post('/cuestionario-baja/:id/:firma', cuestionario);

    return { router, sincronizar, NOMBRE_MOTIVO_BAJA };
}
