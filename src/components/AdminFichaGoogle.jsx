import React, { useEffect, useState } from 'react';
import { I } from './Icons.jsx';

// ─────────────────────────────────────────────────────────────────────────────
// Web › Ficha de Google (AE-694): el horario de apertura del centro, que se
// rellena una vez, y los días de cierre del calendario laboral, que salen
// solos. La web los manda a la ficha de Google (Perfil de Empresa): ya no hay
// que poner a mano en Google cada día que se cierra. Ver ficha-google.js.
// ─────────────────────────────────────────────────────────────────────────────

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const caja = { background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 18, display: 'grid', gap: 12 };
const suave = { fontSize: 13, color: 'var(--ink-3)', margin: 0 };
const campo = { fontFamily: 'inherit', fontSize: 14, padding: '7px 8px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--ink)' };
const fecha = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
// Los días seguidos con el mismo nombre, en un solo tramo («23 dic – 8 ene»).
function tramosCierre(cierres) {
  const out = [];
  for (const c of cierres) {
    const u = out[out.length - 1];
    const siguiente = u && new Date(new Date(`${u.hasta}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
    if (u && u.nombre === c.nombre && siguiente === c.fecha) u.hasta = c.fecha;
    else out.push({ desde: c.fecha, hasta: c.fecha, nombre: c.nombre, dias: 0 });
    out[out.length - 1].dias += 1;
  }
  return out;
}
const cuando = (iso) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ERRORES = {
  'sin-cliente': 'Falta el cliente de Google en el servidor (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).',
  cancelado: 'Has cancelado el permiso en Google.',
  caducado: 'Ha tardado demasiado: vuelve a pulsar «Conectar con Google».',
  'sin-permiso': 'Google no ha dado permiso para gestionar la ficha. Vuelve a conectar y marca la casilla del permiso.',
  fallo: 'No se ha podido conectar con Google. Inténtalo otra vez.',
};

async function api(url, opciones = {}) {
  const r = await fetch(url, { credentials: 'include', cache: 'no-store', ...opciones, headers: { 'Content-Type': 'application/json', ...(opciones.headers || {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'No se ha podido.');
  return d;
}

function Ultima({ u }) {
  if (!u) return <p style={suave}>Todavía no se ha mandado nada a la ficha.</p>;
  return u.ok
    ? <p style={{ ...suave, color: 'var(--teal)' }}>✓ Ficha puesta al día el {cuando(u.at)}: el horario y {u.cierres} día{u.cierres === 1 ? '' : 's'} de cierre.</p>
    : <p style={{ ...suave, color: '#b45309' }}>No se pudo poner al día ({cuando(u.at)}): {u.mensaje}</p>;
}

export default function AdminFichaGoogle({ showToast }) {
  const [d, setD] = useState(null);
  const [horario, setHorario] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [fichas, setFichas] = useState(null);
  const [error, setError] = useState('');

  const cargar = () => api('/api/admin/ficha-google').then(x => { setD(x); setHorario(x.horario); }).catch(e => setError(e.message));
  useEffect(() => {
    cargar();
    const q = new URLSearchParams(window.location.search);
    if (q.get('conectada')) showToast?.('Cuenta de Google conectada.');
    if (q.get('error')) setError(ERRORES[q.get('error')] || 'No se ha podido conectar con Google.');
    if (q.get('conectada') || q.get('error')) window.history.replaceState(null, '', window.location.pathname);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tramo = (dia, i, campoT, v) => setHorario(h => h.map(x => x.dia !== dia ? x : { ...x, tramos: x.tramos.map((t, j) => j === i ? { ...t, [campoT]: v } : t) }));
  async function guardarHorario() {
    setGuardando(true);
    try {
      const r = await api('/api/admin/ficha-google/horario', { method: 'PUT', body: JSON.stringify({ horario }) });
      showToast?.(r.ultima ? (r.ultima.ok ? 'Horario guardado y mandado a la ficha.' : 'Horario guardado, pero no se pudo mandar a la ficha.') : 'Horario guardado.');
      cargar();
    } catch (e) { showToast?.(e.message); } finally { setGuardando(false); }
  }
  async function mandar() {
    try { const r = await api('/api/admin/ficha-google/mandar', { method: 'POST' }); showToast?.(r.ultima.ok ? 'Ficha puesta al día.' : 'No se pudo poner al día.'); cargar(); }
    catch (e) { showToast?.(e.message); }
  }
  async function verFichas() {
    setFichas('cargando');
    try { setFichas((await api('/api/admin/ficha-google/fichas')).fichas); } catch (e) { setFichas(null); showToast?.(e.message); }
  }
  async function elegir(f) {
    try { await api('/api/admin/ficha-google/ubicacion', { method: 'PUT', body: JSON.stringify(f) }); setFichas(null); cargar(); showToast?.('Ficha elegida.'); }
    catch (e) { showToast?.(e.message); }
  }
  async function desconectar() {
    if (!window.confirm('¿Desconectar la cuenta de Google? La ficha deja de ponerse al día sola.')) return;
    try { await api('/api/admin/ficha-google/desconectar', { method: 'POST' }); cargar(); } catch (e) { showToast?.(e.message); }
  }

  if (!d || !horario) return <p style={suave}>{error || 'Cargando…'}</p>;
  const cambiado = JSON.stringify(horario) !== JSON.stringify(d.horario);

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 820 }}>
      <p style={{ ...suave, fontSize: 14 }}>
        El horario de apertura y los días de cierre de la ficha del centro en Google (Maps y el buscador) salen de aquí.
        El horario se pone una vez; los cierres salen solos del <b>calendario laboral</b> (Fichaje › Vacaciones y festivos).
        Se manda al guardar y sola cada seis horas.
      </p>
      {error && <p style={{ margin: 0, fontSize: 13, color: '#b45309' }}>{error}</p>}

      {/* La cuenta de Google que gestiona la ficha */}
      <div style={caja}>
        <b style={{ fontSize: 15 }}>Cuenta de Google</b>
        {d.conectada ? (
          <>
            <p style={{ margin: 0, fontSize: 14 }}>Conectada{d.conectada.email ? <> con <b>{d.conectada.email}</b></> : ''}{d.ubicacion ? <> · ficha: <b>{d.ubicacion.title || d.ubicacion.name}</b></> : ''}.</p>
            {!d.ubicacion && <p style={{ ...suave, color: '#b45309' }}>Falta elegir qué ficha es la del centro.</p>}
            <Ultima u={d.ultima} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-sm btn-primary" disabled={!d.ubicacion} onClick={mandar}>Mandar ahora</button>
              <button className="btn btn-sm btn-outline" onClick={verFichas}>{d.ubicacion ? 'Cambiar de ficha' : 'Elegir la ficha'}</button>
              <button className="btn btn-sm btn-outline" onClick={desconectar}>Desconectar</button>
            </div>
            {fichas === 'cargando' && <p style={suave}>Buscando las fichas de esa cuenta…</p>}
            {Array.isArray(fichas) && (fichas.length ? (
              <div style={{ display: 'grid', gap: 6 }}>
                {fichas.map(f => (
                  <button key={f.name} className="btn btn-outline" style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => elegir(f)}>
                    <span><b>{f.title}</b>{f.direccion ? <span style={suave}> · {f.direccion}</span> : null}</span>
                  </button>
                ))}
              </div>
            ) : <p style={suave}>Esa cuenta no gestiona ninguna ficha.</p>)}
          </>
        ) : (
          <>
            <p style={{ margin: 0, fontSize: 14 }}>
              Conecta la cuenta de Google que gestiona la ficha del centro. Google pedirá permiso para «ver y gestionar tus fichas de empresa».
            </p>
            {!d.clienteListo && <p style={{ ...suave, color: '#b45309' }}>Falta el cliente de Google en el servidor.</p>}
            <div><a className="btn btn-sm btn-primary" href="/api/admin/ficha-google/conectar"><I.Globe width={16} height={16} /> Conectar con Google</a></div>
            <p style={suave}>Para Google Cloud, dirección de vuelta autorizada: <code style={{ userSelect: 'all', wordBreak: 'break-all' }}>{d.vuelta}</code></p>
          </>
        )}
      </div>

      {/* El horario de apertura */}
      <div style={caja}>
        <div>
          <b style={{ fontSize: 15 }}>Horario de apertura</b>
          <p style={suave}>Cada día, de qué hora a qué hora está abierto. Si cierra a mediodía, añade un segundo tramo. Un día sin tramos sale como cerrado.</p>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {horario.map(x => (
            <div key={x.dia} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px', padding: '6px 0', borderTop: x.dia ? '1px solid var(--line)' : 'none' }}>
              <b style={{ width: 92, fontSize: 14 }}>{DIAS[x.dia]}</b>
              {!x.tramos.length && <span style={{ ...suave, marginRight: 4 }}>Cerrado</span>}
              {x.tramos.map((t, i) => (
                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input type="time" aria-label={`${DIAS[x.dia]}: abre`} value={t.desde} onChange={e => tramo(x.dia, i, 'desde', e.target.value)} style={campo} />
                  –
                  <input type="time" aria-label={`${DIAS[x.dia]}: cierra`} value={t.hasta} onChange={e => tramo(x.dia, i, 'hasta', e.target.value)} style={campo} />
                  <button type="button" className="btn btn-sm btn-outline" title="Quitar este tramo" aria-label="Quitar este tramo"
                    onClick={() => setHorario(h => h.map(y => y.dia !== x.dia ? y : { ...y, tramos: y.tramos.filter((_, j) => j !== i) }))}>×</button>
                </span>
              ))}
              {x.tramos.length < 2 && (
                <button type="button" className="btn btn-sm btn-outline"
                  onClick={() => setHorario(h => h.map(y => y.dia !== x.dia ? y : { ...y, tramos: [...y.tramos, y.tramos.length ? { desde: '16:00', hasta: '21:00' } : { desde: '09:00', hasta: '14:00' }] }))}>
                  + {x.tramos.length ? 'Otro tramo' : 'Abierto'}
                </button>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" disabled={!cambiado || guardando} onClick={guardarHorario}>{guardando ? 'Guardando…' : 'Guardar el horario'}</button>
          {cambiado && <button className="btn btn-outline" onClick={() => setHorario(d.horario)}>Deshacer</button>}
        </div>
      </div>

      {/* Los cierres que se mandan */}
      <div style={caja}>
        <div>
          <b style={{ fontSize: 15 }}>Días de cierre que se mandan</b>
          <p style={suave}>Los del calendario laboral del próximo año ({d.cierres.length} días). En la ficha salen como «cerrado» cada uno de esos días.</p>
        </div>
        {d.cierres.length ? (
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 14 }}>
            {tramosCierre(d.cierres).map(t => (
              <li key={t.desde}>
                <b>{t.desde === t.hasta ? fecha(t.desde) : `${fecha(t.desde)} – ${fecha(t.hasta)}`}</b> · {t.nombre}
                {t.dias > 1 && <span style={suave}> ({t.dias} días)</span>}
              </li>
            ))}
          </ul>
        ) : <p style={suave}>No hay ningún cierre puesto en el próximo año.</p>}
      </div>
    </div>
  );
}
