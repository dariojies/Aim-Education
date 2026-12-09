import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { I } from './Icons.jsx';
import { fmtFecha } from '../fechas.js';
import { HistorialSeguimiento } from './AdminSeguimiento.jsx';
import { MOTIVOS_BAJA, MOTIVOS_SECUNDARIOS, NOMBRE_MOTIVO_BAJA, CAUSAS_AIM, NOMBRE_CAUSA_AIM, PREGUNTAS_BAJA } from '../../motivos-baja.js';

// ─────────────────────────────────────────────────────────────────────────────
// Bajas (AE-660, protocolo de fidelización, prioridad 1). Cada vez que un alumno
// deja una actividad queda aquí su «ficha de baja». Secretaría manda a la familia
// el enlace al cuestionario o lo rellena durante la llamada; las dos vías guardan
// lo mismo. La dirección apunta aparte la «causa identificada por AIM», que no es
// lo que dice la familia.
// ─────────────────────────────────────────────────────────────────────────────

const ESTADOS = {
  pendiente: { label: 'Pendiente', color: 'var(--orange)' },
  enviada: { label: 'Cuestionario enviado', color: '#3E63DD' },
  respondida: { label: 'Contestada', color: 'var(--teal)' },
  descartada: { label: 'No era una baja', color: 'var(--ink-3)' },
};
const FILTROS = [['pendiente', 'Pendientes'], ['enviada', 'Enviadas'], ['respondida', 'Contestadas'], ['descartada', 'Descartadas']];
const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const pastilla = (activo) => ({
  padding: '7px 14px', fontSize: 13, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer', border: 0,
  background: activo ? 'var(--purple)' : 'transparent', color: activo ? '#fff' : 'var(--ink-2)',
});
const chip = (color) => ({ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 999, color, background: `color-mix(in oklab, ${color} 14%, var(--bg-2))`, whiteSpace: 'nowrap' });

async function llamar(url, opts = {}) {
  const r = await fetch(url, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

export default function AdminBajas({ onAbrirFicha, showToast }) {
  const [datos, setDatos] = useState(null);
  const [filtro, setFiltro] = useState('pendiente');
  const [q, setQ] = useState('');
  const [rellenar, setRellenar] = useState(null);
  const [causa, setCausa] = useState(null);
  const [ocupada, setOcupada] = useState(null);
  const [verSeguimiento, setVerSeguimiento] = useState(null);
  const avisar = (t) => (showToast ? showToast(t) : window.alert(t));

  const cargar = useCallback((fresco = false) => llamar(`/api/admin/bajas${fresco ? '?fresco=1' : ''}`)
    .then(setDatos).catch(e => setDatos({ bajas: [], error: e.message })), []);
  useEffect(() => { cargar(true); }, [cargar]);
  const cambiar = (b) => setDatos(d => ({ ...d, bajas: d.bajas.map(x => (x.id === b.id ? b : x)) }));

  async function accion(b, url, body, ok, metodo = 'PUT') {
    setOcupada(b.id);
    try { const d = await llamar(url, { method: metodo, body }); cambiar(d.baja); if (ok) avisar(ok); return true; }
    catch (e) { window.alert(e.message); return false; }
    finally { setOcupada(null); }
  }
  const enviar = (b) => {
    if (b.estado === 'enviada' && !window.confirm('El cuestionario ya se mandó. ¿Mandarlo otra vez?')) return;
    accion(b, `/api/admin/bajas/${b.id}/enviar`, undefined, 'Cuestionario enviado a la familia.', 'POST');
  };
  const descartar = (b, si = true) => {
    if (si && !window.confirm(`¿Quitar la baja de ${b.alumno} de ${b.actividad}? Úsalo si no ha dejado la actividad (por ejemplo, se le quitó por error).`)) return;
    accion(b, `/api/admin/bajas/${b.id}/descartar`, { descartar: si }, si ? 'Quitada de las bajas.' : 'Vuelve a estar en las bajas.');
  };

  const bajas = datos?.bajas || [];
  const cuenta = useMemo(() => Object.fromEntries(FILTROS.map(([k]) => [k, bajas.filter(b => b.estado === k).length])), [bajas]);
  const buscadas = useMemo(() => {
    const t = sinTildes(q.trim());
    return bajas.filter(b => !t || sinTildes(`${b.alumno} ${b.actividad} ${b.grupos || ''} ${b.profesores || ''}`).includes(t));
  }, [bajas, q]);
  const visibles = buscadas.filter(b => b.estado === filtro);

  const tarjeta = (b) => (
    <TarjetaBaja key={b.id} b={b} ocupada={ocupada === b.id} puedeCausa={datos?.puedeCausa}
      onAbrirFicha={onAbrirFicha} onEnviar={enviar} onRellenar={setRellenar} onDescartar={descartar} onCausa={setCausa} onSeguimiento={setVerSeguimiento} />
  );

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="panel">
        <h2><I.User /> Bajas</h2>
        <p className="sub">
          Cada vez que un alumno deja una actividad sale aquí (los cambios de grupo dentro de la misma actividad y las
          clases individuales no cuentan). Manda a la familia el cuestionario por correo o rellénalo durante la llamada:
          las respuestas se guardan en la baja. Si al final no era una baja, quítala con «No es una baja».
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <div style={{ display: 'inline-flex', flexWrap: 'wrap', border: '1px solid var(--line)', borderRadius: 999, overflow: 'hidden', background: 'var(--bg-2)' }}>
            {FILTROS.map(([k, t]) => <button key={k} type="button" style={pastilla(filtro === k)} onClick={() => setFiltro(k)}>{t}{cuenta[k] ? ` (${cuenta[k]})` : ''}</button>)}
          </div>
          <div className="search-input" style={{ flex: '1 1 220px', maxWidth: 320 }}>
            <I.Search />
            <input placeholder="Buscar alumno, actividad o profe..." value={q} onChange={e => setQ(e.target.value)} />
          </div>
        </div>
      </div>

      {!datos && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Cargando...</p>}
      {datos?.error && <p style={{ color: '#c62828', fontSize: 14 }}>{datos.error}</p>}

      {datos && (visibles.length === 0
        ? <div style={{ padding: 24, textAlign: 'center', background: 'var(--bg-2)', border: '1px dashed var(--line)', borderRadius: 14, color: 'var(--ink-3)', fontSize: 14 }}>
            {filtro === 'pendiente' ? 'No hay bajas pendientes.' : filtro === 'enviada' ? 'No hay cuestionarios esperando respuesta.' : filtro === 'respondida' ? 'Todavía no hay cuestionarios contestados.' : 'No hay bajas descartadas.'}
          </div>
        : <div style={{ display: 'grid', gap: 10 }}>{visibles.map(tarjeta)}</div>)}


      {rellenar && <Cuestionario b={rellenar} onCerrar={() => setRellenar(null)}
        onGuardar={async (r) => { if (await accion(rellenar, `/api/admin/bajas/${rellenar.id}/respuestas`, r, 'Respuestas guardadas.')) setRellenar(null); }} />}
      {verSeguimiento && <HistorialSeguimiento studentId={verSeguimiento.alumnoId} actividad={verSeguimiento.actividad} alumno={verSeguimiento.alumno} onCerrar={() => setVerSeguimiento(null)} />}
      {causa && <CausaAim b={causa} onCerrar={() => setCausa(null)}
        onGuardar={async (c) => { if (await accion(causa, `/api/admin/bajas/${causa.id}/causa`, c, 'Causa guardada.')) setCausa(null); }} />}
    </div>
  );
}

function TarjetaBaja({ b, ocupada, puedeCausa, onAbrirFicha, onEnviar, onRellenar, onDescartar, onCausa, onSeguimiento }) {
  const e = ESTADOS[b.estado];
  const tels = (b.contactos || []).filter(c => c.telefono);
  return (
    <div style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 14, background: 'var(--bg-2)', border: '1px solid var(--line)', opacity: b.estado === 'descartada' ? 0.6 : 1 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => onAbrirFicha?.({ id: b.alumnoId })} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 800, fontSize: 15, color: 'var(--ink)', cursor: 'pointer', textAlign: 'left' }}>{b.alumno}</button>
        <span style={chip(e.color)}>{e.label}</span>
      </div>
      <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.45 }}>
        <b>{b.actividad}</b>{b.grupos ? ` · ${b.grupos}` : ''}
        <br />Baja el {fmtFecha(b.fechaBaja)}{b.profesores ? ` · Profe: ${b.profesores}` : ''}
      </div>
      {tels.length > 0 && b.estado !== 'respondida' && (
        <div style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {tels.map((c, i) => <a key={i} href={`tel:${c.telefono}`} style={{ color: 'var(--ink-2)' }}><I.Phone width={12} height={12} /> {c.nombre}: {c.telefono}</a>)}
        </div>
      )}
      {b.estado === 'enviada' && (
        <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Enviado el {fmtFecha(b.enviadoAt)}{b.enviadoA?.length ? ` a ${b.enviadoA.join(', ')}` : ''}{b.enviadoPor ? ` (por ${b.enviadoPor})` : ''}. Aún no han contestado.</div>
      )}
      {b.estado === 'respondida' && <Respuestas b={b} />}
      {b.seguimiento && (
        <div style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--ink-2)' }}>Estuvo en seguimiento desde el {fmtFecha(b.seguimiento.abiertoAt)}: {b.seguimiento.contactos} contacto{Number(b.seguimiento.contactos) !== 1 ? 's' : ''} con la familia.</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => onSeguimiento(b)}>Ver el seguimiento</button>
        </div>
      )}
      {(b.causaAim || (puedeCausa && b.estado !== 'descartada')) && (
        <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 10, background: 'var(--bg-3)', border: '1px solid var(--line-2)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 200px' }}>
            <b>Causa identificada por AIM:</b> {b.causaAim ? NOMBRE_CAUSA_AIM[b.causaAim] : <span style={{ color: 'var(--ink-3)' }}>sin poner</span>}
            {b.causaAimNota ? <span style={{ color: 'var(--ink-2)' }}> · {b.causaAimNota}</span> : null}
          </span>
          {puedeCausa && <button type="button" className="btn btn-sm btn-outline" onClick={() => onCausa(b)}>{b.causaAim ? 'Cambiar' : 'Poner la causa'}</button>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(b.estado === 'pendiente' || b.estado === 'enviada') && <>
          <button type="button" className="btn btn-sm btn-primary" disabled={ocupada} onClick={() => onRellenar(b)}><I.Phone width={14} height={14} /> Rellenar en la llamada</button>
          <button type="button" className="btn btn-sm btn-outline" disabled={ocupada} onClick={() => onEnviar(b)}>{b.estado === 'enviada' ? 'Volver a mandar' : 'Mandar el cuestionario'}</button>
          {b.estado === 'pendiente' && <button type="button" className="btn btn-sm btn-outline" disabled={ocupada} onClick={() => onDescartar(b)}>No es una baja</button>}
        </>}
        {b.estado === 'respondida' && b.canal === 'llamada' && <button type="button" className="btn btn-sm btn-outline" disabled={ocupada} onClick={() => onRellenar(b)}>Corregir</button>}
        {b.estado === 'descartada' && <button type="button" className="btn btn-sm btn-outline" disabled={ocupada} onClick={() => onDescartar(b, false)}>Sí era una baja</button>}
      </div>
    </div>
  );
}

function Respuestas({ b }) {
  const linea = (t, v) => (v ? <div><span style={{ color: 'var(--ink-3)' }}>{t}</span><br />«{v}»</div> : null);
  return (
    <div style={{ display: 'grid', gap: 6, fontSize: 13, padding: '10px 12px', borderRadius: 10, background: 'color-mix(in oklab, var(--teal) 8%, var(--bg-2))', border: '1px solid color-mix(in oklab, var(--teal) 30%, var(--line))' }}>
      <div><b>Motivo principal:</b> {NOMBRE_MOTIVO_BAJA[b.motivo] || '—'}</div>
      {b.otros?.length > 0 && <div><b>También:</b> {b.otros.map(k => NOMBRE_MOTIVO_BAJA[k]).join(' · ')}</div>}
      {linea('Qué podríamos mejorar', b.mejorar)}
      {linea('Qué podríamos haber hecho para que siguiera', b.continuar)}
      <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
        {b.canal === 'formulario' ? 'Lo contestó la familia' : `En la llamada${b.registradoPor ? `, lo apuntó ${b.registradoPor}` : ''}`} el {fmtFecha(b.respondidoAt)}.
      </div>
    </div>
  );
}

const fondoModal = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto' };
const cajaModal = { background: 'var(--bg-2)', borderRadius: 20, width: '100%', maxWidth: 620, padding: 24, margin: 'auto 0' };
const opcion = { display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 10, cursor: 'pointer', fontSize: 13, lineHeight: 1.35 };

// El mismo cuestionario que la familia, para rellenarlo durante la llamada.
function Cuestionario({ b, onCerrar, onGuardar }) {
  const [r, setR] = useState({ motivo: b.motivo || '', otros: b.otros || [], mejorar: b.mejorar || '', continuar: b.continuar || '' });
  const [guardando, setGuardando] = useState(false);
  const titulo = (t, extra) => <p style={{ fontWeight: 800, fontSize: 14, margin: '14px 0 8px' }}>{t}{extra}</p>;
  return (
    <div style={fondoModal} onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <form style={cajaModal} onSubmit={async e => {
        e.preventDefault();
        if (!r.motivo) { window.alert('Falta el motivo principal (pregunta 1).'); return; }
        setGuardando(true); await onGuardar(r); setGuardando(false);
      }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800 }}>Cuestionario de baja · {b.alumno}</h3>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>{b.actividad}{b.grupos ? ` · ${b.grupos}` : ''} · baja el {fmtFecha(b.fechaBaja)}. Haz las preguntas durante la llamada y marca lo que te digan.</p>
        {titulo(`1. ${PREGUNTAS_BAJA.motivo}`, <span style={{ color: '#c62828' }}> *</span>)}
        <div style={{ display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          {MOTIVOS_BAJA.map(([k, t]) => (
            <label key={k} style={{ ...opcion, borderColor: r.motivo === k ? 'var(--purple)' : 'var(--line)' }}>
              <input type="radio" name="motivo" checked={r.motivo === k} onChange={() => setR(x => ({ ...x, motivo: k, otros: x.otros.filter(o => o !== k) }))} /> {t}
            </label>
          ))}
        </div>
        {titulo(`2. ${PREGUNTAS_BAJA.otros}`, <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}> (opcional, varios)</span>)}
        <div style={{ display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          {MOTIVOS_SECUNDARIOS.filter(([k]) => k !== r.motivo).map(([k, t]) => (
            <label key={k} style={{ ...opcion, borderColor: r.otros.includes(k) ? 'var(--purple)' : 'var(--line)' }}>
              <input type="checkbox" checked={r.otros.includes(k)} onChange={e => setR(x => ({ ...x, otros: e.target.checked ? [...x.otros, k] : x.otros.filter(o => o !== k) }))} /> {t}
            </label>
          ))}
        </div>
        {titulo(`3. ${PREGUNTAS_BAJA.mejorar}`, <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}> (opcional)</span>)}
        <textarea rows={3} maxLength={2000} value={r.mejorar} onChange={e => setR(x => ({ ...x, mejorar: e.target.value }))} style={{ width: '100%', boxSizing: 'border-box' }} />
        {titulo(`4. ${PREGUNTAS_BAJA.continuar}`, <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}> (opcional)</span>)}
        <textarea rows={3} maxLength={2000} value={r.continuar} onChange={e => setR(x => ({ ...x, continuar: e.target.value }))} style={{ width: '100%', boxSizing: 'border-box' }} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar respuestas'}</button>
        </div>
      </form>
    </div>
  );
}

// La causa que identifica la dirección (no es lo que dice la familia).
function CausaAim({ b, onCerrar, onGuardar }) {
  const [c, setC] = useState({ causa: b.causaAim || '', nota: b.causaAimNota || '' });
  return (
    <div style={fondoModal} onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <form style={{ ...cajaModal, maxWidth: 480 }} onSubmit={async e => { e.preventDefault(); await onGuardar({ causa: c.causa || null, nota: c.nota }); }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800 }}>Causa identificada por AIM</h3>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--ink-3)' }}>
          {b.alumno} · {b.actividad}. Vuestra interpretación después de revisar lo que hay; no es lo que ha dicho la familia.
          Si no hay datos suficientes, «No determinado».
        </p>
        <div className="field">
          <label>Causa</label>
          <select value={c.causa} onChange={e => setC(x => ({ ...x, causa: e.target.value }))}>
            <option value="">Sin poner</option>
            {CAUSAS_AIM.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        <div className="field" style={{ marginTop: 10 }}>
          <label>Nota (opcional)</label>
          <textarea rows={3} maxLength={2000} value={c.nota} onChange={e => setC(x => ({ ...x, nota: e.target.value }))} />
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primary">Guardar</button>
        </div>
      </form>
    </div>
  );
}
