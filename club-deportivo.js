// ─────────────────────────────────────────────────────────────────────────────
// El club deportivo (exámenes, federación, torneos…).
//
// Es otra entidad, con su propio TPV virtual de Redsys. Lo que está marcado como
// «Club deportivo» (un concepto de Precios o un evento) NO se cobra en la
// pasarela de Aim ni genera factura de Aim: se paga en la página del club
// (allegro.in-mae.es, CLUB_URL) con el TPV del club, o en el mostrador con el
// datáfono del club, y se lleva aparte, con su recibo (no es una factura).
//
// · Un cargo es del club si su concepto está marcado en Precios o si es la
//   inscripción a un evento marcado (sqlEsClub). Pagado, queda en estado 'club'
//   y su pago en aim_club_pagos, con su número de recibo del club (CLUB-2026-0001).
// · La familia llega a la página del club con un enlace firmado (sin iniciar
//   sesión: es otro dominio); el enlace dice quién es y caduca.
// · TPV del club: REDSYS_CLUB_COMERCIO, REDSYS_CLUB_TERMINAL, REDSYS_CLUB_CLAVE y
//   REDSYS_CLUB_ENTORNO=real. Sin ellos el pago por internet del club está
//   cerrado (con REDSYS_CLUB_ENTORNO=pruebas, abierto contra el banco de pruebas).
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import crypto from 'crypto';
import * as redsys from './redsys.js';

// ¿Es del club este cargo? (alias de aim_cargos)
export const sqlEsClub = (a = 'c') => `(EXISTS (SELECT 1 FROM aim_precios pc_ WHERE pc_.concepto = ${a}.concepto AND pc_.club_deportivo)
    OR EXISTS (SELECT 1 FROM aim_event_registrations er_ JOIN aim_eventos ev_ ON ev_.id = er_.event_id
               WHERE er_.cargo_id = ${a}.id AND ev_.club_deportivo))`;

export const MEDIOS_CLUB = { web: 'Por internet', tarjeta: 'Datáfono del club', efectivo: 'Efectivo', bizum: 'Bizum', transferencia: 'Transferencia' };
const DATOS_POR_DEFECTO = { nombre: 'Club Deportivo', cif: '', direccion: '', cp: '', telefono: '', email: '', web: '' };
const DIAS_ENLACE = 15;

export async function crearTablasClub(client) {
    await client.query(`ALTER TABLE aim_precios ADD COLUMN IF NOT EXISTS club_deportivo BOOLEAN NOT NULL DEFAULT false`);
    await client.query(`ALTER TABLE aim_eventos ADD COLUMN IF NOT EXISTS club_deportivo BOOLEAN NOT NULL DEFAULT false`);
    await client.query(`
        CREATE TABLE IF NOT EXISTS aim_club_pagos (
            id SERIAL PRIMARY KEY,
            ejercicio INTEGER,
            numero INTEGER,
            pagador_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
            pagador_nombre VARCHAR(255),
            cargo_ids INTEGER[] NOT NULL DEFAULT '{}',
            lineas JSONB NOT NULL DEFAULT '[]',
            importe NUMERIC(10,2) NOT NULL,
            medio VARCHAR(20) NOT NULL,
            estado VARCHAR(20) NOT NULL DEFAULT 'pagado',
            pedido VARCHAR(12) UNIQUE,
            entorno VARCHAR(10),
            ds_response VARCHAR(10),
            motivo TEXT,
            notificacion JSONB,
            cobrado_por UUID REFERENCES users(user_id) ON DELETE SET NULL,
            anulado_motivo TEXT,
            anulado_at TIMESTAMPTZ,
            anulado_por UUID REFERENCES users(user_id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            pagado_at TIMESTAMPTZ
        )`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_club_pagos_numero ON aim_club_pagos (ejercicio, numero) WHERE numero IS NOT NULL`);
    await client.query(`CREATE INDEX IF NOT EXISTS ix_club_pagos_pagado ON aim_club_pagos (pagado_at)`);
}

export const numeroClub = (p) => (p?.numero ? `CLUB-${p.ejercicio}-${String(p.numero).padStart(4, '0')}` : null);

export function crearClub({ pool, authenticateSession, requireSeccion, familiaIds, calcularCobro, cargoParaMotor, secreto, escHtml, urlWeb, clubId }) {
    const router = express.Router();
    const esc = (t) => escHtml(String(t ?? ''));
    const eur = (n) => `${(Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    const urlClub = () => String(process.env.CLUB_URL || 'https://allegro.in-mae.es').replace(/\/+$/, '');

    // ── El TPV del club ──
    function configTpvClub() {
        const entorno = process.env.REDSYS_CLUB_ENTORNO === 'real' ? 'real' : 'pruebas';
        const clave = redsys.limpiaClave(process.env.REDSYS_CLUB_CLAVE);
        const completo = !!(process.env.REDSYS_CLUB_COMERCIO && clave && redsys.claveValida(clave));
        return {
            entorno, url: redsys.ENTORNOS[entorno],
            comercio: entorno === 'real' ? process.env.REDSYS_CLUB_COMERCIO : (process.env.REDSYS_CLUB_COMERCIO || redsys.PRUEBAS.comercio),
            terminal: process.env.REDSYS_CLUB_TERMINAL || (entorno === 'real' ? '1' : redsys.PRUEBAS.terminal),
            clave: entorno === 'real' ? clave : (clave || redsys.PRUEBAS.clave),
            // Abierto: en real con todo puesto; en pruebas solo si se pide a propósito.
            abierto: entorno === 'real' ? completo : process.env.REDSYS_CLUB_ENTORNO === 'pruebas',
            completo,
        };
    }

    async function datosClub(c = pool) {
        const v = (await c.query(`SELECT valor FROM aim_ajustes WHERE clave = 'club_deportivo'`)).rows[0]?.valor || {};
        return { ...DATOS_POR_DEFECTO, ...v };
    }

    // ── El enlace firmado de una familia (sin sesión: allegro es otro dominio) ──
    const firmar = async (datos) => crypto.createHmac('sha256', await secreto()).update(`club:${datos}`).digest('base64url').slice(0, 24);
    async function enlaceDe(userId) {
        const datos = Buffer.from(JSON.stringify([userId, Date.now() + DIAS_ENLACE * 86_400_000])).toString('base64url');
        return `${urlClub()}/club/pagar/${datos}.${await firmar(datos)}`;
    }
    async function leerToken(token) {
        const [datos, firma] = String(token || '').split('.');
        if (!datos || !firma) return null;
        const buena = await firmar(datos);
        if (buena.length !== firma.length || !crypto.timingSafeEqual(Buffer.from(buena), Buffer.from(firma))) return null;
        try {
            const [userId, caduca] = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
            if (!userId || !(caduca > Date.now())) return { caducado: true };
            return { userId };
        } catch { return null; }
    }

    // Los cargos del club pendientes de una familia, con lo que cuestan.
    async function pendientesDeFamilia(personaId, c = pool, ids = null) {
        const fam = await familiaIds(personaId);
        const r = await c.query(
            `SELECT c.*, u.name, u.surname FROM aim_cargos c JOIN users u ON u.user_id = c.cliente_id
             WHERE c.cliente_id = ANY($1::uuid[]) AND c.estado = 'pendiente' AND c.recibo_id IS NULL AND ${sqlEsClub('c')}
               ${ids ? 'AND c.id = ANY($2::int[])' : ''}
             ORDER BY u.surname, u.name, c.mes, c.id ${ids ? 'FOR UPDATE OF c' : ''}`, ids ? [fam, ids] : [fam]);
        return conImportes(r.rows);
    }
    function conImportes(rows) {
        if (!rows.length) return { lineas: [], total: 0 };
        const calc = calcularCobro(rows.map(cargoParaMotor));
        const porId = Object.fromEntries(rows.map(c => [c.id, c]));
        const lineas = calc.detalle.map(d => ({
            cargoId: d.id, descripcion: d.descripcion, concepto: porId[d.id]?.concepto, mes: d.mes,
            alumno: `${porId[d.id]?.name || ''} ${porId[d.id]?.surname || ''}`.trim(), clienteId: porId[d.id]?.cliente_id,
            total: Number(d.total),
        }));
        return { lineas, total: Math.round(lineas.reduce((s, l) => s + l.total, 0) * 100) / 100 };
    }

    // Para el área de la familia (lo llama /api/me/cargos).
    async function clubDeLaFamilia(personaId) {
        const p = await pendientesDeFamilia(personaId);
        const cfg = configTpvClub();
        return { ...p, abierto: cfg.abierto, enlace: p.lineas.length && cfg.abierto ? await enlaceDe(personaId) : null, nombre: (await datosClub()).nombre };
    }

    // Deja pagados unos cargos del club: estado 'club', con su recibo numerado.
    async function asentar(c, pagoId) {
        await c.query(`SELECT pg_advisory_xact_lock(hashtext('club_numero'))`);
        const ej = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }).slice(0, 4));
        const n = (await c.query(`SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM aim_club_pagos WHERE ejercicio = $1`, [ej])).rows[0].n;
        const p = (await c.query(
            `UPDATE aim_club_pagos SET estado = 'pagado', ejercicio = $2, numero = $3, pagado_at = NOW() WHERE id = $1 RETURNING *`, [pagoId, ej, n])).rows[0];
        await c.query(`UPDATE aim_cargos SET estado = 'club' WHERE id = ANY($1::int[]) AND estado = 'pendiente' AND recibo_id IS NULL`, [p.cargo_ids]);
        await c.query(`UPDATE aim_event_registrations SET pagado = true WHERE cargo_id = ANY($1::int[])`, [p.cargo_ids]).catch(() => {});
        return p;
    }
    const nombreDe = async (c, id) => {
        const u = (await c.query(`SELECT name, surname FROM users WHERE user_id = $1`, [id])).rows[0];
        return u ? `${u.name || ''} ${u.surname || ''}`.trim() : null;
    };

    // El ticket (para la impresora del mostrador o para imprimir en casa).
    async function ticketDe(pagoId, c = pool) {
        const p = (await c.query(`SELECT * FROM aim_club_pagos WHERE id = $1`, [pagoId])).rows[0];
        if (!p) return null;
        const d = await datosClub(c);
        return {
            club: true,
            empresa: { nombre: d.nombre, nif: d.cif, direccion: d.direccion, cp: d.cp, tel: d.telefono, web: d.web },
            recibo: {
                numeroVisible: numeroClub(p), fecha: (p.pagado_at || p.created_at), pagador: p.pagador_nombre,
                medioPago: p.medio === 'web' ? 'tpv_online' : p.medio, total: Number(p.importe), tipoFactura: 'CLUB',
                estado: p.estado === 'anulado' ? 'anulado' : 'emitido', anuladoMotivo: p.anulado_motivo,
            },
            detalle: (p.lineas || []).map(l => ({ descripcion: l.descripcion, cliente: l.alumno, total: l.total, ivaPct: 0, tipo: 'Otros' })),
            basesPorIva: [],
        };
    }

    // ═══ La página del club (allegro.in-mae.es) ═══
    const pagina = (club, titulo, cuerpo, { refrescar } = {}) => `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
${refrescar ? `<meta http-equiv="refresh" content="${refrescar}">` : ''}
<title>${esc(titulo)} · ${esc(club.nombre)}</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#eef1f7;color:#161a2e}
  .cab{background:linear-gradient(135deg,#1c2552,#2f3f8f);color:#fff;padding:22px 18px 46px;text-align:center}
  .cab .n{font-weight:800;font-size:21px;letter-spacing:.01em} .cab .s{opacity:.8;font-size:13px;margin-top:4px}
  main{max-width:560px;margin:-30px auto 30px;padding:0 14px}
  .caja{background:#fff;border-radius:18px;box-shadow:0 8px 26px rgba(20,30,70,.12);padding:20px 18px}
  h1{font-size:19px;margin:0 0 6px} p{line-height:1.5;font-size:14.5px;color:#3c4157;margin:6px 0}
  .lin{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #e8ebf3}
  .lin input{width:20px;height:20px;accent-color:#2f3f8f;flex:none}
  .lin .d{flex:1;min-width:0} .lin b{display:block;font-size:15px} .lin small{color:#6b7088;font-size:12.5px}
  .lin .e{font-weight:800;font-size:16px;white-space:nowrap}
  .tot{display:flex;justify-content:space-between;align-items:baseline;margin:16px 0 14px}
  .tot span{color:#6b7088;font-size:13px} .tot b{font-size:26px}
  .btn{display:block;width:100%;border:0;border-radius:12px;padding:14px 16px;font-size:16px;font-weight:800;background:#c8102e;color:#fff;cursor:pointer;text-align:center;text-decoration:none}
  .btn.sec{background:#fff;color:#2f3f8f;border:2px solid #2f3f8f;margin-top:10px}
  .ok{color:#127a3e} .ko{color:#b4232a} .peq{font-size:12px;color:#7a7f96;text-align:center;margin-top:14px}
  @media print{.cab{background:#fff;color:#000;padding:10px}.btn,.noimp{display:none}main{margin:0}.caja{box-shadow:none}}
</style></head><body>
<div class="cab"><div class="n">${esc(club.nombre)}</div>${club.cif ? `<div class="s">CIF ${esc(club.cif)}</div>` : ''}</div>
<main><div class="caja">${cuerpo}</div>
<p class="peq">Pago seguro con tarjeta o Bizum en la pasarela del banco: los datos de la tarjeta no pasan por esta página.</p></main>
</body></html>`;

    router.get('/club/pagar/:token', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const club = await datosClub().catch(() => DATOS_POR_DEFECTO);
        try {
            const t = await leerToken(req.params.token);
            if (!t) return res.status(404).send(pagina(club, 'Enlace no válido', '<h1>Este enlace no es válido</h1><p>Vuelve a entrar desde tu área de la web de AIM Education y pulsa otra vez «Pagar en el club».</p>'));
            if (t.caducado) return res.status(410).send(pagina(club, 'Enlace caducado', '<h1>Este enlace ha caducado</h1><p>Por seguridad, los enlaces de pago duran unos días. Entra en tu área de la web de AIM Education y pulsa otra vez «Pagar en el club».</p>'));
            const cfg = configTpvClub();
            const { lineas, total } = await pendientesDeFamilia(t.userId);
            if (!lineas.length) return res.send(pagina(club, 'Nada pendiente', '<h1>No tenéis nada pendiente con el club</h1><p>Todo está pagado. ¡Gracias!</p>'));
            const filas = lineas.map(l => `<label class="lin"><input type="checkbox" name="cargo" value="${l.cargoId}" checked data-e="${l.total}">
                <span class="d"><b>${esc(l.descripcion)}</b><small>${esc(l.alumno)}</small></span><span class="e">${eur(l.total)}</span></label>`).join('');
            const cuerpo = `<h1>Pagos al club</h1><p>Elige lo que quieres pagar.</p>
                <form method="post" action="/club/pagar/${esc(req.params.token)}">${filas}
                <div class="tot"><span>Total</span><b id="tot">${eur(total)}</b></div>
                ${cfg.abierto ? '<button class="btn" type="submit">Pagar con tarjeta o Bizum</button>'
                    : '<p class="ko"><b>El pago por internet del club todavía no está disponible.</b> Podéis pagarlo en secretaría.</p>'}
                </form>
                <script>document.querySelectorAll('input[name=cargo]').forEach(i=>i.addEventListener('change',()=>{let s=0;document.querySelectorAll('input[name=cargo]:checked').forEach(x=>s+=Number(x.dataset.e));document.getElementById('tot').textContent=s.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';}))</script>`;
            res.send(pagina(club, 'Pagos al club', cuerpo));
        } catch (e) {
            console.error('[club] página de pago:', e.message);
            res.status(500).send(pagina(club, 'Error', '<h1>No se ha podido cargar</h1><p>Inténtalo de nuevo en un momento.</p>'));
        }
    });

    // Se apunta el intento y se manda al navegador al banco del club.
    router.post('/club/pagar/:token', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const club = await datosClub().catch(() => DATOS_POR_DEFECTO);
        const t = await leerToken(req.params.token).catch(() => null);
        if (!t || t.caducado) return res.status(400).send(pagina(club, 'Enlace no válido', '<h1>Este enlace ya no vale</h1><p>Vuelve a entrar desde tu área de la web de AIM Education.</p>'));
        const cfg = configTpvClub();
        if (!cfg.abierto) return res.status(503).send(pagina(club, 'No disponible', '<h1>El pago por internet del club no está disponible</h1><p>Podéis pagarlo en secretaría.</p>'));
        const ids = [].concat(req.body?.cargo || []).map(Number).filter(Boolean);
        if (!ids.length) return res.redirect(303, `/club/pagar/${encodeURIComponent(req.params.token)}`);
        const c = await pool.connect();
        try {
            await c.query('BEGIN');
            const { lineas, total } = await pendientesDeFamilia(t.userId, c, ids);
            if (lineas.length !== ids.length || !(total > 0)) {
                await c.query('ROLLBACK');
                return res.status(409).send(pagina(club, 'Ha cambiado', `<h1>Algo de lo elegido ya no está pendiente</h1><p><a class="btn sec" href="/club/pagar/${esc(req.params.token)}">Volver a la lista</a></p>`));
            }
            const ins = (await c.query(
                `INSERT INTO aim_club_pagos (pagador_id, pagador_nombre, cargo_ids, lineas, importe, medio, estado, entorno)
                 VALUES ($1, $2, $3, $4::jsonb, $5, 'web', 'creado', $6) RETURNING id`,
                [t.userId, await nombreDe(c, t.userId), ids, JSON.stringify(lineas), total, cfg.entorno])).rows[0];
            const pedido = redsys.numeroPedido(ins.id);
            await c.query(`UPDATE aim_club_pagos SET pedido = $1 WHERE id = $2`, [pedido, ins.id]);
            const base = urlClub();
            const concepto = lineas.map(l => l.descripcion).join(', ').slice(0, 120) || club.nombre;
            const parametros = redsys.codificaParametros({
                DS_MERCHANT_AMOUNT: redsys.aCentimos(total), DS_MERCHANT_ORDER: pedido,
                DS_MERCHANT_MERCHANTCODE: cfg.comercio, DS_MERCHANT_CURRENCY: '978',
                DS_MERCHANT_TRANSACTIONTYPE: redsys.TIPO.autorizacion, DS_MERCHANT_TERMINAL: cfg.terminal,
                DS_MERCHANT_MERCHANTURL: `${base}/api/club/redsys/notificacion`,
                DS_MERCHANT_URLOK: `${base}/club/pago/${req.params.token}?p=${pedido}`,
                DS_MERCHANT_URLKO: `${base}/club/pago/${req.params.token}?p=${pedido}`,
                DS_MERCHANT_PRODUCTDESCRIPTION: concepto,
            });
            const firma = redsys.firmar(cfg.clave, pedido, parametros);
            await c.query('COMMIT');
            res.send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Conectando con el banco…</title></head>
<body style="font-family:system-ui,sans-serif;text-align:center;padding:40px">Conectando con el banco…
<form id="f" method="post" action="${esc(cfg.url)}">
<input type="hidden" name="Ds_SignatureVersion" value="HMAC_SHA256_V1">
<input type="hidden" name="Ds_MerchantParameters" value="${esc(parametros)}">
<input type="hidden" name="Ds_Signature" value="${esc(firma)}">
<noscript><button type="submit">Continuar</button></noscript></form>
<script>document.getElementById('f').submit()</script></body></html>`);
        } catch (e) {
            await c.query('ROLLBACK').catch(() => {});
            console.error('[club] iniciar pago:', e.message);
            res.status(500).send(pagina(club, 'Error', '<h1>No se ha podido empezar el pago</h1><p>Inténtalo de nuevo en un momento.</p>'));
        } finally { c.release(); }
    });

    // El aviso del banco del club: la única fuente de verdad.
    router.post('/api/club/redsys/notificacion', async (req, res) => {
        const cfg = configTpvClub();
        const { Ds_MerchantParameters, Ds_Signature } = req.body || {};
        if (!Ds_MerchantParameters || !Ds_Signature) return res.status(400).send('faltan parametros');
        let comprobado;
        try { comprobado = redsys.verificaNotificacion(cfg.clave, Ds_MerchantParameters, Ds_Signature); } catch { return res.status(400).send('parametros ilegibles'); }
        if (!comprobado.valida) { console.error('[club] notificación con firma inválida', comprobado.datos?.Ds_Order); return res.status(403).send('firma no valida'); }
        const aviso = comprobado.datos;
        const c = await pool.connect();
        try {
            await c.query('BEGIN');
            const p = (await c.query(`SELECT * FROM aim_club_pagos WHERE pedido = $1 FOR UPDATE`, [comprobado.pedido])).rows[0];
            if (!p) { await c.query('ROLLBACK'); return res.status(404).send('pedido desconocido'); }
            if (p.estado !== 'creado') { await c.query('COMMIT'); return res.send('OK'); }
            if (String(aviso.Ds_Amount) !== redsys.aCentimos(p.importe)) {
                await c.query(`UPDATE aim_club_pagos SET estado = 'revisar', notificacion = $2, motivo = 'El importe confirmado no coincide con el pedido.' WHERE id = $1`, [p.id, aviso]);
                await c.query('COMMIT'); return res.send('OK');
            }
            if (!redsys.respuestaAutorizada(aviso.Ds_Response)) {
                await c.query(`UPDATE aim_club_pagos SET estado = 'rechazado', ds_response = $2, motivo = $3, notificacion = $4 WHERE id = $1`,
                    [p.id, aviso.Ds_Response, redsys.motivoDe(aviso.Ds_Response), aviso]);
                await c.query('COMMIT'); return res.send('OK');
            }
            // Si mientras tanto alguno se cobró por otro lado, se apunta para devolverlo.
            const siguen = (await c.query(`SELECT id FROM aim_cargos WHERE id = ANY($1::int[]) AND estado = 'pendiente' AND recibo_id IS NULL FOR UPDATE`, [p.cargo_ids])).rowCount;
            await c.query(`UPDATE aim_club_pagos SET ds_response = $2, notificacion = $3 WHERE id = $1`, [p.id, aviso.Ds_Response, aviso]);
            await asentar(c, p.id);
            if (siguen !== p.cargo_ids.length) await c.query(`UPDATE aim_club_pagos SET motivo = 'Algún cargo ya estaba cobrado: revisar si hay que devolver.' WHERE id = $1`, [p.id]);
            await c.query('COMMIT');
            res.send('OK');
        } catch (e) {
            await c.query('ROLLBACK').catch(() => {});
            console.error('[club] notificación:', e.message);
            res.status(500).send('error');
        } finally { c.release(); }
    });

    // Al volver del banco.
    router.get('/club/pago/:token', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const club = await datosClub().catch(() => DATOS_POR_DEFECTO);
        const t = await leerToken(req.params.token).catch(() => null);
        if (!t || t.caducado) return res.status(404).send(pagina(club, 'Enlace no válido', '<h1>Este enlace no es válido</h1>'));
        const p = (await pool.query(`SELECT * FROM aim_club_pagos WHERE pedido = $1 AND pagador_id = $2`, [String(req.query.p || ''), t.userId])).rows[0];
        if (!p) return res.status(404).send(pagina(club, 'Pago no encontrado', '<h1>No encontramos ese pago</h1>'));
        const volver = `<a class="btn sec noimp" href="${esc(urlWeb())}/dashboard/pagos">Volver a mi área</a>`;
        if (p.estado === 'pagado') {
            const lin = (p.lineas || []).map(l => `<div class="lin"><span class="d"><b>${esc(l.descripcion)}</b><small>${esc(l.alumno)}</small></span><span class="e">${eur(l.total)}</span></div>`).join('');
            return res.send(pagina(club, 'Pago hecho', `<h1 class="ok">¡Pago hecho! Gracias</h1><p>Recibo <b>${esc(numeroClub(p))}</b> · ${new Date(p.pagado_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })}${p.pagador_nombre ? ` · ${esc(p.pagador_nombre)}` : ''}</p>
                ${lin}<div class="tot"><span>Total pagado</span><b>${eur(p.importe)}</b></div>
                <button class="btn noimp" onclick="window.print()">Imprimir el recibo</button>${volver}<p class="peq">Recibo del club: no es una factura.</p>`));
        }
        if (p.estado === 'rechazado') return res.send(pagina(club, 'Pago no hecho', `<h1 class="ko">El pago no se ha completado</h1><p>${esc(p.motivo || 'El banco no lo ha autorizado.')} No se ha cobrado nada.</p><a class="btn" href="/club/pagar/${esc(req.params.token)}">Intentarlo otra vez</a>${volver}`));
        // Puede tardar un instante en llegar el aviso del banco.
        res.send(pagina(club, 'Comprobando', '<h1>Comprobando el pago…</h1><p>Estamos esperando la confirmación del banco. Esta página se actualiza sola.</p>', { refrescar: 3 }));
    });

    // ═══ Administración: Facturación › Club deportivo ═══
    const permiso = [authenticateSession, requireSeccion('club')];
    const FECHA = /^\d{4}-\d{2}-\d{2}$/;

    router.get('/api/admin/club', ...permiso, async (req, res) => {
        try {
            const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
            const desde = FECHA.test(String(req.query.desde || '')) ? req.query.desde : `${hoy.slice(0, 4)}-01-01`;
            const hasta = FECHA.test(String(req.query.hasta || '')) ? req.query.hasta : hoy;
            const [pend, pagos, conceptos, actividades] = await Promise.all([
                pool.query(`SELECT c.*, u.name, u.surname FROM aim_cargos c JOIN users u ON u.user_id = c.cliente_id
                            WHERE c.estado = 'pendiente' AND c.recibo_id IS NULL AND ${sqlEsClub('c')} ORDER BY u.surname, u.name, c.id`),
                pool.query(`SELECT p.*, u.name AS cobrador FROM aim_club_pagos p LEFT JOIN users u ON u.user_id = p.cobrado_por
                            WHERE p.estado IN ('pagado', 'anulado', 'revisar')
                              AND (COALESCE(p.pagado_at, p.created_at) AT TIME ZONE 'Europe/Madrid')::date BETWEEN $1::date AND $2::date
                            ORDER BY COALESCE(p.pagado_at, p.created_at) DESC`, [desde, hasta]),
                pool.query(`SELECT concepto, descripcion, precio, activo FROM aim_precios WHERE club_deportivo ORDER BY descripcion`),
                pool.query(`SELECT DISTINCT a.name FROM tul_activities a JOIN tul_groups g ON g.activity_id = a.activity_id WHERE a.club_id = $1 ORDER BY a.name`, [clubId]),
            ]);
            const p = conImportes(pend.rows);
            const validos = pagos.rows.filter(x => x.estado === 'pagado');
            const suma = (l, clave) => {
                const m = new Map();
                for (const x of l) { const k = clave(x); m.set(k, (m.get(k) || 0) + Number(x.importe)); }
                return [...m.entries()].map(([k, v]) => ({ k, total: Math.round(v * 100) / 100 })).sort((a, b) => b.total - a.total);
            };
            const porConceptoLineas = [];
            for (const x of validos) for (const l of x.lineas || []) porConceptoLineas.push({ importe: l.total, k: l.descripcion });
            const cfg = configTpvClub();
            res.set('Cache-Control', 'no-store');
            res.json({
                desde, hasta, club: await datosClub(), urlClub: urlClub(),
                tpv: { abierto: cfg.abierto, entorno: cfg.entorno, completo: cfg.completo },
                conceptos: conceptos.rows.map(c => ({ concepto: c.concepto, descripcion: c.descripcion, precio: Number(c.precio), activo: c.activo })),
                actividades: actividades.rows.map(a => a.name),
                pendientes: p.lineas, totalPendiente: p.total,
                pagos: pagos.rows.map(x => ({
                    id: x.id, numero: numeroClub(x), estado: x.estado, medio: x.medio, importe: Number(x.importe),
                    pagador: x.pagador_nombre, lineas: x.lineas || [], fecha: x.pagado_at || x.created_at, cobrador: x.cobrador || null,
                    motivo: x.motivo, anuladoMotivo: x.anulado_motivo,
                })),
                resumen: {
                    total: Math.round(validos.reduce((s, x) => s + Number(x.importe), 0) * 100) / 100, n: validos.length,
                    porMedio: suma(validos, x => MEDIOS_CLUB[x.medio] || x.medio),
                    porMes: suma(validos, x => new Date(x.pagado_at).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }).slice(0, 7)).sort((a, b) => a.k.localeCompare(b.k)),
                    porConcepto: suma(porConceptoLineas, x => x.k),
                },
            });
        } catch (e) { console.error('[club] panel:', e); res.status(500).json({ error: 'No se ha podido cargar.' }); }
    });

    router.put('/api/admin/club/ajustes', ...permiso, async (req, res) => {
        const b = req.body || {};
        const limpio = (v, n) => String(v ?? '').trim().slice(0, n);
        const v = { nombre: limpio(b.nombre, 120) || DATOS_POR_DEFECTO.nombre, cif: limpio(b.cif, 20).toUpperCase(), direccion: limpio(b.direccion, 160),
            cp: limpio(b.cp, 80), telefono: limpio(b.telefono, 40), email: limpio(b.email, 120), web: limpio(b.web, 120) };
        await pool.query(`INSERT INTO aim_ajustes (clave, valor, actualizado_at, actualizado_por) VALUES ('club_deportivo', $1::jsonb, NOW(), $2)
                          ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_at = NOW(), actualizado_por = EXCLUDED.actualizado_por`,
            [JSON.stringify(v), req.userSession.userId]);
        res.json(v);
    });

    // Poner un cargo del club: a un alumno o a todos los de una actividad.
    router.post('/api/admin/club/cargos', ...permiso, async (req, res) => {
        const { concepto, alumnoId, actividad } = req.body || {};
        try {
            const pr = (await pool.query(`SELECT * FROM aim_precios WHERE concepto = $1 AND club_deportivo AND activo`, [concepto])).rows[0];
            if (!pr) return res.status(400).json({ error: 'Ese concepto no está marcado como del club deportivo (o no está activo).' });
            if (!(Number(pr.precio) > 0)) return res.status(400).json({ error: 'Ese concepto no tiene precio: pónselo en Precios.' });
            let ids = [];
            if (alumnoId) ids = [alumnoId];
            else if (actividad) {
                ids = (await pool.query(`SELECT DISTINCT s.student_id FROM tul_group_students s JOIN tul_groups g ON g.group_id = s.group_id
                         JOIN tul_activities a ON a.activity_id = g.activity_id WHERE a.club_id = $1 AND a.name = $2`, [clubId, actividad])).rows.map(r => r.student_id);
            }
            if (!ids.length) return res.status(400).json({ error: 'Elige un alumno o una actividad con alumnos.' });
            const mes = `${new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }).slice(0, 7)}-01`;
            // A quien ya lo tiene pendiente no se le pone otra vez.
            const r = await pool.query(
                `INSERT INTO aim_cargos (cliente_id, concepto, mes, descripcion, tipo, precio, iva_pct, descuento_pct, importe, estado, origen, actividad)
                 SELECT u.user_id, $2::varchar, $3::date, $4::varchar, $5::varchar, $6::numeric, 0, 0, $6::numeric, 'pendiente', 'manual', $7::varchar
                 FROM users u WHERE u.user_id = ANY($1::uuid[])
                   AND NOT EXISTS (SELECT 1 FROM aim_cargos x WHERE x.cliente_id = u.user_id AND x.concepto = $2::varchar AND x.estado = 'pendiente')
                 RETURNING id`,
                [ids, pr.concepto, mes, pr.descripcion, pr.tipo, Number(pr.precio), actividad || null]);
            res.json({ creados: r.rowCount, yaLoTenian: ids.length - r.rowCount });
        } catch (e) { console.error('[club] poner cargos:', e.message); res.status(500).json({ error: 'No se han podido poner.' }); }
    });

    // Cobrar en el mostrador (datáfono del club, efectivo…).
    router.post('/api/admin/club/cobrar', ...permiso, async (req, res) => {
        const ids = (Array.isArray(req.body?.cargoIds) ? req.body.cargoIds : []).map(Number).filter(Boolean);
        const medio = String(req.body?.medio || '');
        if (!ids.length) return res.status(400).json({ error: 'No has elegido nada que cobrar.' });
        if (!MEDIOS_CLUB[medio] || medio === 'web') return res.status(400).json({ error: 'Medio de pago no válido.' });
        const c = await pool.connect();
        try {
            await c.query('BEGIN');
            const rows = (await c.query(
                `SELECT c.*, u.name, u.surname FROM aim_cargos c JOIN users u ON u.user_id = c.cliente_id
                 WHERE c.id = ANY($1::int[]) AND c.estado = 'pendiente' AND c.recibo_id IS NULL AND ${sqlEsClub('c')} FOR UPDATE OF c`, [ids])).rows;
            if (rows.length !== ids.length) { await c.query('ROLLBACK'); return res.status(409).json({ error: 'Alguno ya no está pendiente o no es del club. Vuelve a cargar.' }); }
            const { lineas, total } = conImportes(rows);
            // A nombre de quien paga: el adulto de la familia si lo hay.
            const alumno = rows[0].cliente_id;
            const adulto = (await c.query(`SELECT familiar_id FROM aim_familias WHERE persona_id = $1 AND tipo IN ('Madre','Padre','Tutor/a') ORDER BY id LIMIT 1`, [alumno])).rows[0]?.familiar_id;
            const pagador = req.body?.pagadorId || adulto || alumno;
            const ins = (await c.query(
                `INSERT INTO aim_club_pagos (pagador_id, pagador_nombre, cargo_ids, lineas, importe, medio, estado, cobrado_por)
                 VALUES ($1, $2, $3, $4::jsonb, $5, $6, 'creado', $7) RETURNING id`,
                [pagador, await nombreDe(c, pagador), ids, JSON.stringify(lineas), total, medio, req.userSession.userId])).rows[0];
            const p = await asentar(c, ins.id);
            await c.query('COMMIT');
            res.json({ id: p.id, numero: numeroClub(p), total, ticket: await ticketDe(p.id) });
        } catch (e) {
            await c.query('ROLLBACK').catch(() => {});
            console.error('[club] cobrar:', e.message);
            res.status(500).json({ error: 'No se ha podido cobrar.' });
        } finally { c.release(); }
    });

    router.get('/api/admin/club/pagos/:id/ticket', ...permiso, async (req, res) => {
        const t = await ticketDe(Number(req.params.id)).catch(() => null);
        if (!t) return res.status(404).json({ error: 'No existe.' });
        res.json(t);
    });

    // Anular un cobro: los cargos vuelven a estar pendientes. (Si se pagó con
    // tarjeta, la devolución se hace en el banco del club.)
    router.post('/api/admin/club/pagos/:id/anular', ...permiso, async (req, res) => {
        const motivo = String(req.body?.motivo || '').trim().slice(0, 300);
        if (!motivo) return res.status(400).json({ error: 'Escribe el motivo.' });
        const c = await pool.connect();
        try {
            await c.query('BEGIN');
            const p = (await c.query(`SELECT * FROM aim_club_pagos WHERE id = $1 FOR UPDATE`, [req.params.id])).rows[0];
            if (!p || p.estado !== 'pagado') { await c.query('ROLLBACK'); return res.status(409).json({ error: 'Ese cobro no se puede anular.' }); }
            await c.query(`UPDATE aim_club_pagos SET estado = 'anulado', anulado_motivo = $2, anulado_at = NOW(), anulado_por = $3 WHERE id = $1`, [p.id, motivo, req.userSession.userId]);
            await c.query(`UPDATE aim_cargos SET estado = 'pendiente' WHERE id = ANY($1::int[]) AND estado = 'club'`, [p.cargo_ids]);
            await c.query(`UPDATE aim_event_registrations SET pagado = false WHERE cargo_id = ANY($1::int[])`, [p.cargo_ids]).catch(() => {});
            await c.query('COMMIT');
            res.json({ success: true });
        } catch (e) {
            await c.query('ROLLBACK').catch(() => {});
            res.status(500).json({ error: 'No se ha podido anular.' });
        } finally { c.release(); }
    });

    // Quitar un cargo del club que se puso por error (solo si está pendiente).
    router.delete('/api/admin/club/cargos/:id', ...permiso, async (req, res) => {
        const r = await pool.query(`DELETE FROM aim_cargos c WHERE c.id = $1 AND c.estado = 'pendiente' AND c.recibo_id IS NULL AND ${sqlEsClub('c')} RETURNING id`, [req.params.id]);
        if (!r.rowCount) return res.status(409).json({ error: 'Ese cargo ya no está pendiente.' });
        res.json({ success: true });
    });

    // Para la contabilidad del club: los cobros del periodo en CSV (para Excel).
    router.get('/api/admin/club/csv', ...permiso, async (req, res) => {
        const desde = FECHA.test(String(req.query.desde || '')) ? req.query.desde : '2000-01-01';
        const hasta = FECHA.test(String(req.query.hasta || '')) ? req.query.hasta : '2999-12-31';
        const r = await pool.query(`SELECT * FROM aim_club_pagos WHERE estado IN ('pagado', 'anulado')
            AND (pagado_at AT TIME ZONE 'Europe/Madrid')::date BETWEEN $1::date AND $2::date ORDER BY pagado_at`, [desde, hasta]);
        const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const filas = [['Recibo', 'Fecha', 'Estado', 'Pagador', 'Alumno', 'Concepto', 'Importe', 'Medio'].map(q).join(';')];
        for (const p of r.rows) for (const l of p.lineas || []) {
            filas.push([numeroClub(p), new Date(p.pagado_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' }), p.estado === 'anulado' ? 'Anulado' : 'Pagado',
                p.pagador_nombre, l.alumno, l.descripcion, String(Number(l.total).toFixed(2)).replace('.', ','), MEDIOS_CLUB[p.medio] || p.medio].map(q).join(';'));
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="club-deportivo-${desde}-${hasta}.csv"`);
        res.send('﻿' + filas.join('\r\n'));
    });

    return { router, clubDeLaFamilia, configTpvClub, urlClub };
}
