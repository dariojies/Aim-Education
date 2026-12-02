// ─────────────────────────────────────────────────────────────────────────────
// Informe de bajas y seguimiento (AE-660, protocolo de fidelización,
// prioridad 4). En Reportes › «Bajas y seguimiento», para la dirección.
//
// · Bajas (aim_bajas, sin las descartadas): cuántas, por actividad, grupo y
//   profe; motivos principales y secundarios; su evolución mes a mes; cuántas
//   familias contestan el cuestionario y cuántas bajas quedan sin motivo claro.
// · Seguimiento (aim_seguimientos): cuántos alumnos, qué alertas los trajeron,
//   cuántos siguen después de hablar con la familia y cuántos acaban de baja,
//   por actividad, grupo y profe.
// Sirve para ver tendencias: una baja no se atribuye sola a un profe o a una
// actividad sin mirar su contexto.
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import { NOMBRE_MOTIVO_BAJA, NOMBRE_CAUSA_AIM } from './motivos-baja.js';
import { TIPOS_ALERTA } from './seguimiento-comun.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const mesMas = (mes, n) => { const [y, m] = mes.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function crearInformeFidelizacion({ pool, authenticateSession, requirePermiso }) {
    const router = express.Router();
    const cuenta = (lista) => {
        const m = new Map();
        for (const k of lista) if (k) m.set(k, (m.get(k) || 0) + 1);
        return [...m.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n || String(a.k).localeCompare(String(b.k), 'es'));
    };
    const partes = (t) => String(t || '').split(', ').map(x => x.trim()).filter(Boolean);

    router.get('/api/admin/reportes/fidelizacion', authenticateSession, requirePermiso('reportesGenerales'), async (req, res) => {
        const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
        const desde = FECHA.test(String(req.query.desde || '')) ? req.query.desde : `${hoy.slice(0, 7)}-01`;
        const hasta = FECHA.test(String(req.query.hasta || '')) && req.query.hasta >= desde ? req.query.hasta : hoy;
        const f = {
            actividad: req.query.actividad ? String(req.query.actividad) : null,
            grupo: req.query.grupo ? String(req.query.grupo) : null,
            profe: req.query.profe ? String(req.query.profe) : null,
            motivo: req.query.motivo ? String(req.query.motivo) : null,
            otro: req.query.otro ? String(req.query.otro) : null,
        };
        try {
            // Todas las bajas de los doce meses que acaban en «hasta» (para la
            // evolución) y del periodo; los filtros se aplican aquí, en JS.
            const ini12 = `${mesMas(hasta.slice(0, 7), -11)}-01`;
            const inicio = [ini12, desde].sort()[0];
            const bajas = (await pool.query(
                `SELECT id, actividad, fecha_baja::text AS fecha, grupos, profesores, motivo, otros_motivos, canal, enviado_at, respondido_at, causa_aim
                 FROM aim_bajas WHERE descartada_at IS NULL AND fecha_baja BETWEEN $1::date AND $2::date`, [inicio, hasta])).rows;
            const pasa = (b) => (!f.actividad || b.actividad === f.actividad)
                && (!f.grupo || partes(b.grupos).includes(f.grupo))
                && (!f.profe || partes(b.profesores).includes(f.profe))
                && (!f.motivo || (f.motivo === 'sin' ? !b.motivo : b.motivo === f.motivo))
                && (!f.otro || (b.otros_motivos || []).includes(f.otro));
            const filtradas = bajas.filter(pasa);
            const delPeriodo = filtradas.filter(b => b.fecha >= desde && b.fecha <= hasta);
            const contestadas = delPeriodo.filter(b => b.respondido_at);
            const meses = Array.from({ length: 12 }, (_, i) => mesMas(hasta.slice(0, 7), i - 11));
            const evolucion = meses.map(m => {
                const de = filtradas.filter(b => b.fecha.slice(0, 7) === m);
                return { mes: m, total: de.length, motivos: Object.fromEntries(cuenta(de.map(b => b.motivo || 'sin')).map(x => [x.k, x.n])) };
            });
            const nombreMotivo = (k) => (k === 'sin' ? 'Sin contestar' : NOMBRE_MOTIVO_BAJA[k] || k);

            // Seguimientos abiertos en el periodo.
            const segs = (await pool.query(
                `SELECT s.id, s.student_id, s.actividad, s.estado, s.alertas, s.grupos, s.profesores, s.abierto_at, s.cerrado_at,
                        (SELECT COUNT(*) FROM aim_seguimiento_eventos e WHERE e.seguimiento_id = s.id AND e.tipo = 'contacto')::int AS contactos
                 FROM aim_seguimientos s
                 WHERE (s.abierto_at AT TIME ZONE 'Europe/Madrid')::date BETWEEN $1::date AND $2::date`, [desde, hasta])).rows
                .filter(s => (!f.actividad || s.actividad === f.actividad) && (!f.grupo || partes(s.grupos).includes(f.grupo)) && (!f.profe || partes(s.profesores).includes(f.profe)));
            const alumnos = new Set(segs.map(s => s.student_id)).size;
            const intervenidos = segs.filter(s => s.contactos > 0);
            const deBaja = segs.filter(s => s.estado === 'baja');
            const resultado = (lista) => ({
                seguimientos: lista.length, intervenidos: lista.filter(s => s.contactos > 0).length,
                siguen: lista.filter(s => s.contactos > 0 && s.estado !== 'baja').length, baja: lista.filter(s => s.estado === 'baja').length,
            });
            const porClave = (clave) => {
                const m = new Map();
                for (const s of segs) for (const k of clave(s)) { if (!m.has(k)) m.set(k, []); m.get(k).push(s); }
                return [...m.entries()].map(([nombre, l]) => ({ nombre, ...resultado(l) })).sort((a, b) => b.seguimientos - a.seguimientos || a.nombre.localeCompare(b.nombre, 'es'));
            };

            // Para los desplegables: lo que hay en los datos.
            const uniq = (l) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
            res.set('Cache-Control', 'no-store');
            res.json({
                desde, hasta,
                opciones: {
                    actividades: uniq([...bajas.map(b => b.actividad), ...segs.map(s => s.actividad)]),
                    grupos: uniq([...bajas.flatMap(b => partes(b.grupos)), ...segs.flatMap(s => partes(s.grupos))]),
                    profes: uniq([...bajas.flatMap(b => partes(b.profesores)), ...segs.flatMap(s => partes(s.profesores))]),
                },
                bajas: {
                    total: delPeriodo.length,
                    contestadas: contestadas.length,
                    porFormulario: contestadas.filter(b => b.canal === 'formulario').length,
                    porLlamada: contestadas.filter(b => b.canal === 'llamada').length,
                    enviadas: delPeriodo.filter(b => b.enviado_at).length,
                    // Sin motivo claro: sin contestar, «Prefiero no indicarlo» o la dirección lo dejó como no determinado.
                    sinDeterminar: delPeriodo.filter(b => !b.motivo || b.motivo === 'no_indica' || b.causa_aim === 'no_determinado').length,
                    porActividad: cuenta(delPeriodo.map(b => b.actividad)).map(x => ({ nombre: x.k, n: x.n })),
                    porGrupo: cuenta(delPeriodo.flatMap(b => partes(b.grupos))).map(x => ({ nombre: x.k, n: x.n })),
                    porProfe: cuenta(delPeriodo.flatMap(b => partes(b.profesores))).map(x => ({ nombre: x.k, n: x.n })),
                    motivos: cuenta(delPeriodo.map(b => b.motivo || 'sin')).map(x => ({ k: x.k, nombre: nombreMotivo(x.k), n: x.n })),
                    otros: cuenta(delPeriodo.flatMap(b => b.otros_motivos || [])).map(x => ({ k: x.k, nombre: nombreMotivo(x.k), n: x.n })),
                    causasAim: cuenta(delPeriodo.map(b => b.causa_aim)).map(x => ({ k: x.k, nombre: NOMBRE_CAUSA_AIM[x.k] || x.k, n: x.n })),
                    evolucion, nombres: Object.fromEntries([...new Set(evolucion.flatMap(e => Object.keys(e.motivos)))].map(k => [k, nombreMotivo(k)])),
                },
                seguimiento: {
                    alumnos, seguimientos: segs.length, abiertos: segs.filter(s => !s.cerrado_at).length,
                    intervenidos: intervenidos.length,
                    siguen: intervenidos.filter(s => s.estado !== 'baja').length,
                    baja: deBaja.length,
                    alertas: cuenta(segs.flatMap(s => s.alertas || [])).map(x => ({ k: x.k, nombre: TIPOS_ALERTA[x.k] || x.k, n: x.n })),
                    porActividad: porClave(s => [s.actividad]),
                    porGrupo: porClave(s => partes(s.grupos)),
                    porProfe: porClave(s => partes(s.profesores)),
                },
            });
        } catch (err) {
            console.error('Reportes (fidelización):', err);
            res.status(500).json({ error: 'No se ha podido calcular el informe.' });
        }
    });
    return { router };
}
