// ─────────────────────────────────────────────────────────────────────────────
// La ficha de Google (Perfil de Empresa) con los datos de la web (AE-694).
//
// Se rellena una vez el horario de apertura en el panel (Web › Ficha de Google)
// y los días de cierre salen solos del calendario laboral (festivos, cierres y
// vacaciones). La web los manda a la ficha: el horario normal como su horario,
// y cada día de cierre como «horario especial: cerrado». Así no hay que tocar
// la ficha a mano cada vez que se cierra.
//
// Cómo se conecta: alguien que gestiona la ficha pulsa «Conectar con Google» y
// da permiso (alcance business.manage). Se guarda solo el token para renovar
// el acceso (aim_ajustes 'ficha_google_token'), que nunca sale al navegador.
// Usa el mismo cliente de Google que «Entrar con Google» (GOOGLE_CLIENT_ID y
// GOOGLE_CLIENT_SECRET); en Google Cloud hay que añadir la dirección de vuelta
// /api/admin/ficha-google/vuelta, activar las APIs del Perfil de Empresa y que
// Google apruebe el acceso (hasta entonces su cuota es 0).
//
// La ficha se pone al día al guardar el horario, con «Mandar ahora» y sola cada
// seis horas (en Heroku), para que los cierres nuevos lleguen sin hacer nada.
// Lo que manda reemplaza el horario y los horarios especiales que tenga la ficha.
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import crypto from 'crypto';

const CLAVE = 'ficha_google';            // { horario, ubicacion, ultima }
const CLAVE_TOKEN = 'ficha_google_token'; // { refresh_token, email, conectado_at }: secreto
const ALCANCE = 'https://www.googleapis.com/auth/business.manage';
const DIAS_API = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const DIAS_CIERRE = 365; // los cierres del próximo año

const hoyMadrid = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const sumarDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hora = (t) => { const [h, m] = t.split(':').map(Number); return m ? { hours: h, minutes: m } : { hours: h }; };

// El horario de la semana, limpio: 7 días (0 = lunes), cada uno con 0 a 2 tramos.
export function horarioLimpio(h) {
    const dias = Array.from({ length: 7 }, (_, i) => {
        const d = Array.isArray(h) ? h.find(x => Number(x?.dia) === i) : null;
        const tramos = (Array.isArray(d?.tramos) ? d.tramos : [])
            .map(t => ({ desde: String(t?.desde || ''), hasta: String(t?.hasta || '') }))
            .filter(t => HHMM.test(t.desde) && HHMM.test(t.hasta));
        return { dia: i, tramos: tramos.slice(0, 2) };
    });
    for (const d of dias) {
        for (const t of d.tramos) if (t.hasta <= t.desde) return { error: 'En cada tramo, la hora de cierre tiene que ser después de la de apertura.' };
        if (d.tramos.length === 2 && d.tramos[1].desde < d.tramos[0].hasta) return { error: 'El segundo tramo de un día tiene que empezar después de que acabe el primero.' };
    }
    return { dias };
}

// Lo que se manda a Google: el horario normal y los días de cierre.
export function cuerpoFicha(dias, cierres) {
    return {
        regularHours: {
            periods: dias.flatMap(d => d.tramos.map(t => ({
                openDay: DIAS_API[d.dia], openTime: hora(t.desde), closeDay: DIAS_API[d.dia], closeTime: hora(t.hasta),
            }))),
        },
        specialHours: {
            specialHourPeriods: cierres.map(c => {
                const [year, month, day] = c.fecha.split('-').map(Number);
                return { startDate: { year, month, day }, closed: true };
            }),
        },
    };
}

// Los mensajes de Google, en castellano y diciendo qué hacer.
function explicarError(status, j) {
    const m = j?.error?.message || '';
    if (status === 429 || /quota/i.test(m)) return 'Google aún no ha aprobado el acceso a la API del Perfil de Empresa (su cuota es 0). Hay que pedirlo con su formulario y esperar la respuesta.';
    if (status === 403 && /has not been used|disabled|not been enabled/i.test(m)) return 'Las APIs del Perfil de Empresa no están activadas en el proyecto de Google Cloud.';
    if (status === 403) return 'La cuenta conectada no gestiona esta ficha, o no tiene permiso para cambiarla.';
    if (status === 401) return 'El permiso de Google ha caducado: vuelve a conectar la cuenta.';
    return m ? `Google dice: ${m}` : `Google ha respondido con un error (${status}).`;
}

export function crearFichaGoogle({ pool, authenticateSession, requireSeccion, baseWeb }) {
    const router = express.Router();
    const proteger = [authenticateSession, requireSeccion('fichaGoogle')];
    const clienteListo = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    const leer = async (clave) => (await pool.query(`SELECT valor FROM aim_ajustes WHERE clave = $1`, [clave])).rows[0]?.valor || null;
    const guardar = (clave, valor) => pool.query(
        `INSERT INTO aim_ajustes (clave, valor, actualizado_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_at = NOW()`, [clave, JSON.stringify(valor)]);
    const config = async () => ({ horario: horarioLimpio([]).dias, ubicacion: null, ultima: null, ...(await leer(CLAVE) || {}) });
    const proximosCierres = async () => (await pool.query(
        `SELECT fecha::text AS fecha, nombre, tipo FROM aim_calendario_laboral
         WHERE fecha BETWEEN $1::date AND $2::date ORDER BY fecha`, [hoyMadrid(), sumarDias(hoyMadrid(), DIAS_CIERRE)])).rows;

    // Un acceso nuevo con el token guardado.
    async function accesoGoogle() {
        const tk = await leer(CLAVE_TOKEN);
        if (!tk?.refresh_token) return null;
        const r = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: tk.refresh_token, grant_type: 'refresh_token' }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.access_token) throw new Error('El permiso de Google ha caducado o se ha retirado: vuelve a conectar la cuenta.');
        return j.access_token;
    }
    async function google(url, token, opciones = {}) {
        const r = await fetch(url, { ...opciones, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opciones.headers || {}) } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(explicarError(r.status, j));
        return j;
    }
    // Las fichas que gestiona la cuenta conectada.
    async function fichasDeLaCuenta(token) {
        const cuentas = (await google('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', token)).accounts || [];
        const out = [];
        for (const c of cuentas) {
            const l = await google(`https://mybusinessbusinessinformation.googleapis.com/v1/${c.name}/locations?readMask=name,title,storefrontAddress&pageSize=100`, token);
            for (const x of l.locations || []) {
                out.push({ name: x.name, title: x.title, direccion: (x.storefrontAddress?.addressLines || []).join(', ') });
            }
        }
        return out;
    }

    // Manda el horario y los cierres a la ficha. Devuelve lo que ha pasado y lo apunta.
    async function sincronizar() {
        const c = await config();
        const apuntar = async (ultima) => { await guardar(CLAVE, { ...c, ultima }); return ultima; };
        try {
            if (!clienteListo()) throw new Error('Falta el cliente de Google (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).');
            const token = await accesoGoogle();
            if (!token) throw new Error('No hay ninguna cuenta de Google conectada.');
            if (!c.ubicacion?.name) throw new Error('Elige qué ficha de Google es la del centro.');
            const cierres = await proximosCierres();
            const cuerpo = cuerpoFicha(c.horario, cierres);
            await google(`https://mybusinessbusinessinformation.googleapis.com/v1/${c.ubicacion.name}?updateMask=regularHours,specialHours`, token,
                { method: 'PATCH', body: JSON.stringify(cuerpo) });
            return apuntar({ at: new Date().toISOString(), ok: true, cierres: cierres.length, tramos: cuerpo.regularHours.periods.length });
        } catch (e) {
            return apuntar({ at: new Date().toISOString(), ok: false, mensaje: e.message });
        }
    }

    // ── Lo que ve el panel ──
    router.get('/api/admin/ficha-google', ...proteger, async (req, res) => {
        try {
            const c = await config();
            const tk = await leer(CLAVE_TOKEN);
            res.set('Cache-Control', 'no-store');
            res.json({
                horario: c.horario, ubicacion: c.ubicacion, ultima: c.ultima, clienteListo: clienteListo(),
                conectada: tk?.refresh_token ? { email: tk.email || null, desde: tk.conectado_at || null } : null,
                cierres: await proximosCierres(),
                vuelta: `${baseWeb(req)}/api/admin/ficha-google/vuelta`,
            });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });
    router.put('/api/admin/ficha-google/horario', ...proteger, async (req, res) => {
        const h = horarioLimpio(req.body?.horario);
        if (h.error) return res.status(400).json({ error: h.error });
        try {
            const c = await config();
            await guardar(CLAVE, { ...c, horario: h.dias });
            // Si ya está conectada, la ficha se pone al día en el momento.
            const tk = await leer(CLAVE_TOKEN);
            const ultima = tk?.refresh_token && c.ubicacion?.name ? await sincronizar() : null;
            res.json({ success: true, ultima });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });
    router.post('/api/admin/ficha-google/mandar', ...proteger, async (req, res) => {
        try { res.json({ ultima: await sincronizar() }); } catch (err) { res.status(500).json({ error: err.message }); }
    });
    router.get('/api/admin/ficha-google/fichas', ...proteger, async (req, res) => {
        try {
            const token = await accesoGoogle();
            if (!token) return res.status(400).json({ error: 'No hay ninguna cuenta de Google conectada.' });
            res.json({ fichas: await fichasDeLaCuenta(token) });
        } catch (err) { res.status(502).json({ error: err.message }); }
    });
    router.put('/api/admin/ficha-google/ubicacion', ...proteger, async (req, res) => {
        const name = String(req.body?.name || '');
        if (!/^locations\/[\w-]+$/.test(name)) return res.status(400).json({ error: 'Esa ficha no vale.' });
        try {
            const c = await config();
            await guardar(CLAVE, { ...c, ubicacion: { name, title: String(req.body?.title || '').slice(0, 200) || null } });
            res.json({ ultima: await sincronizar() });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });
    router.post('/api/admin/ficha-google/desconectar', ...proteger, async (req, res) => {
        try {
            const tk = await leer(CLAVE_TOKEN);
            if (tk?.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tk.refresh_token)}`, { method: 'POST' }).catch(() => {});
            await pool.query(`DELETE FROM aim_ajustes WHERE clave = $1`, [CLAVE_TOKEN]);
            res.json({ success: true });
        } catch (err) { res.status(500).json({ error: err.message }); }
    });

    // ── Conectar la cuenta que gestiona la ficha ──
    const ESTADOS = new Map(); // state → creado
    router.get('/api/admin/ficha-google/conectar', ...proteger, (req, res) => {
        if (!clienteListo()) return res.redirect('/admin/ficha-google?error=sin-cliente');
        const ahora = Date.now();
        for (const [k, v] of ESTADOS) if (ahora - v > 10 * 60_000) ESTADOS.delete(k);
        const state = crypto.randomBytes(24).toString('base64url');
        ESTADOS.set(state, ahora);
        const q = new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${baseWeb(req)}/api/admin/ficha-google/vuelta`,
            response_type: 'code', scope: `openid email ${ALCANCE}`, state,
            access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true',
        });
        res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
    });
    router.get('/api/admin/ficha-google/vuelta', ...proteger, async (req, res) => {
        const volver = (q) => res.redirect(`/admin/ficha-google?${q}`);
        const { code, state, error } = req.query;
        const creado = state ? ESTADOS.get(String(state)) : null;
        if (state) ESTADOS.delete(String(state));
        if (error) return volver('error=cancelado');
        if (!code || !creado || Date.now() - creado > 10 * 60_000) return volver('error=caducado');
        try {
            const t = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    code: String(code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
                    redirect_uri: `${baseWeb(req)}/api/admin/ficha-google/vuelta`, grant_type: 'authorization_code',
                }),
            });
            const tj = await t.json().catch(() => ({}));
            if (!t.ok || !tj.refresh_token) return volver('error=sin-permiso');
            if (!String(tj.scope || '').includes(ALCANCE)) return volver('error=sin-permiso');
            let email = null;
            if (tj.id_token) {
                const v = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tj.id_token)}`);
                const c = await v.json().catch(() => ({}));
                if (v.ok && c.aud === process.env.GOOGLE_CLIENT_ID) email = c.email || null;
            }
            await guardar(CLAVE_TOKEN, { refresh_token: tj.refresh_token, email, conectado_at: new Date().toISOString() });
            // Si la cuenta gestiona una sola ficha, esa es; si no, se elige en el panel.
            try {
                const fichas = await fichasDeLaCuenta(tj.access_token);
                if (fichas.length === 1) {
                    const c = await config();
                    await guardar(CLAVE, { ...c, ubicacion: { name: fichas[0].name, title: fichas[0].title } });
                    await sincronizar();
                }
            } catch { /* sin acceso a la API todavía: se verá en el panel */ }
            volver('conectada=1');
        } catch (e) {
            console.error('[ficha google]', e.message);
            volver('error=fallo');
        }
    });

    // Sola cada seis horas (en Heroku), si está conectada: así llegan los cierres nuevos.
    function arrancar() {
        if (!process.env.DYNO) return;
        setInterval(async function fichaGoogle() {
            try {
                const tk = await leer(CLAVE_TOKEN);
                const c = await config();
                if (tk?.refresh_token && c.ubicacion?.name) {
                    const u = await sincronizar();
                    if (!u.ok) console.warn('[ficha google]', u.mensaje);
                }
            } catch (e) { console.error('[ficha google]', e.message); }
        }, 6 * 3600_000);
    }

    return { router, sincronizar, arrancar };
}
