import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { I } from './Icons.jsx';
import { fmtFecha, fmtFechaHora } from '../fechas.js';
import { ESTADOS_SEGUIMIENTO, NOMBRE_ESTADO_SEGUIMIENTO, ESTADOS_CERRADOS, TIPOS_ALERTA } from '../../seguimiento-comun.js';

// ─────────────────────────────────────────────────────────────────────────────
// Seguimiento del alumnado (AE-660, protocolo de fidelización, prioridades 2 y
// 3). Junta lo que ya se apunta: faltas y asistencia, las observaciones de
// seguimiento de los profes (Incidencias) y sus avisos de «Puede dejar la
// actividad». Una alerta no confirma nada: pone al alumno aquí para revisarlo.
// Secretaría cambia el estado y apunta cada contacto con la familia; queda en el
// historial del seguimiento y, como llamada, en la ficha del alumno.
// ─────────────────────────────────────────────────────────────────────────────

const COLOR_ESTADO = {
  revisar: 'var(--orange)', contactar: '#E5484D', contactado: '#3E63DD',
  en_curso: 'var(--purple)', resuelta: 'var(--teal)', baja: 'var(--ink-3)',
};
const COLOR_ALERTA = { faltas: '#E5484D', asistencia: 'var(--orange)', observacion: '#3E63DD', posible_baja: '#B42318' };
const chip = (color, extra = {}) => ({ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 999, color, background: `color-mix(in oklab, ${color} 14%, var(--bg-2))`, whiteSpace: 'nowrap', ...extra });
const campo = { fontFamily: 'inherit', fontSize: 13, padding: '7px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-2)', color: 'var(--ink)' };
const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const hoyISO = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

async function llamar(url, opts = {}) {
  const r = await fetch(url, { credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

export default function AdminSeguimiento({ onAbrirFicha, showToast }) {
  const [datos, setDatos] = useState(null);
  const [cerrados, setCerrados] = useState(false);
  const [f, setF] = useState({ actividad: '', grupo: '', profe: '', estado: '' });
  const [q, setQ] = useState('');
  const [contacto, setContacto] = useState(null);
  const [historial, setHistorial] = useState(null);
  const [verCriterios, setVerCriterios] = useState(false);
  const avisar = (t) => (showToast ? showToast(t) : window.alert(t));

  const cargar = useCallback(() => llamar(`/api/admin/seguimiento${cerrados ? '?cerrados=1' : ''}`)
    .then(setDatos).catch(e => setDatos({ filas: [], error: e.message })), [cerrados]);
  useEffect(() => { cargar(); }, [cargar]);

  const filas = datos?.filas || [];
  const opciones = useMemo(() => {
    const uniq = (l) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    return {
      actividades: uniq(filas.map(x => x.actividad)),
      grupos: uniq(filas.flatMap(x => String(x.grupos || '').split(', '))),
      profes: uniq(filas.flatMap(x => String(x.profesores || '').split(', '))),
    };
  }, [filas]);
  const visibles = useMemo(() => filas.filter(x =>
    (!f.actividad || x.actividad === f.actividad)
    && (!f.grupo || String(x.grupos || '').split(', ').includes(f.grupo))
    && (!f.profe || String(x.profesores || '').split(', ').includes(f.profe))
    && (!f.estado || x.estado === f.estado)
    && (!q.trim() || sinTildes(`${x.alumno} ${x.actividad} ${x.grupos}`).includes(sinTildes(q.trim())))), [filas, f, q]);

  async function cambiarEstado(x, estado) {
    let nota = null;
    if (ESTADOS_CERRADOS.includes(estado)) {
      nota = window.prompt(`${NOMBRE_ESTADO_SEGUIMIENTO[estado]}: ¿quieres dejar una nota? (opcional)`, '');
      if (nota === null) return;
    }
    try {
      await llamar('/api/admin/seguimiento/estado', { method: 'POST', body: { studentId: x.studentId, actividad: x.actividad, estado, nota, alertas: x.alertas.filter(a => a.nueva).map(a => a.tipo) } });
      avisar(`${x.alumno}: ${NOMBRE_ESTADO_SEGUIMIENTO[estado].toLowerCase()}.`);
      cargar();
    } catch (e) { window.alert(e.message); }
  }

  const props = (x) => ({ x, onAbrirFicha, onEstado: cambiarEstado, onContacto: setContacto, onHistorial: setHistorial });
  const nRevisar = filas.filter(x => x.estado === 'revisar').length, nHoy = filas.filter(x => x.revisarHoy).length;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="panel">
        <h2><I.User /> Seguimiento del alumnado</h2>
        <p className="sub">
          Alumnos con alguna señal para revisar: faltas seguidas o la asistencia muy baja, una observación de seguimiento de su
          profe (en Incidencias) o un aviso de que puede dejar la actividad. Una alerta no confirma nada: revísalo, habla con la
          familia si hace falta y apunta el contacto. Al cerrarlo («Situación resuelta» o «Baja confirmada») sale del panel hasta
          que haya otra señal; si causa baja, se cierra solo.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <select value={f.actividad} onChange={e => setF(x => ({ ...x, actividad: e.target.value }))} style={campo} aria-label="Actividad">
            <option value="">Todas las actividades</option>{opciones.actividades.map(a => <option key={a}>{a}</option>)}
          </select>
          <select value={f.grupo} onChange={e => setF(x => ({ ...x, grupo: e.target.value }))} style={campo} aria-label="Grupo">
            <option value="">Todos los grupos</option>{opciones.grupos.map(a => <option key={a}>{a}</option>)}
          </select>
          <select value={f.profe} onChange={e => setF(x => ({ ...x, profe: e.target.value }))} style={campo} aria-label="Profe">
            <option value="">Todos los profes</option>{opciones.profes.map(a => <option key={a}>{a}</option>)}
          </select>
          <select value={f.estado} onChange={e => setF(x => ({ ...x, estado: e.target.value }))} style={campo} aria-label="Estado">
            <option value="">Todos los estados</option>{ESTADOS_SEGUIMIENTO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <div className="search-input" style={{ flex: '1 1 180px', maxWidth: 260 }}>
            <I.Search /><input placeholder="Buscar alumno..." value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <label style={{ fontSize: 13, color: 'var(--ink-2)', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={cerrados} onChange={e => setCerrados(e.target.checked)} /> Ver también los cerrados
          </label>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, fontSize: 13 }}>
          {nRevisar > 0 && <span style={{ fontWeight: 800, color: COLOR_ESTADO.revisar }}>{nRevisar} por revisar</span>}
          {nHoy > 0 && <span style={{ fontWeight: 800, color: '#E5484D' }}>{nHoy} con revisión para hoy</span>}
          {datos?.criterios && (
            <button type="button" onClick={() => setVerCriterios(v => !v)} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontSize: 12, color: 'var(--ink-3)', cursor: 'pointer', textDecoration: 'underline' }}>
              Alerta de asistencia: curso por debajo del {datos.criterios.minimo} % o 4 semanas {datos.criterios.bajada} puntos por debajo · cambiar
            </button>
          )}
        </div>
        {verCriterios && datos?.criterios && <Criterios c={datos.criterios} onGuardado={() => { setVerCriterios(false); cargar(); avisar('Criterio guardado.'); }} />}
      </div>

      {!datos && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Cargando...</p>}
      {datos?.error && <p style={{ color: '#c62828', fontSize: 14 }}>{datos.error}</p>}
      {datos && !datos.error && visibles.length === 0 && (
        <div style={{ padding: 24, textAlign: 'center', background: 'var(--bg-2)', border: '1px dashed var(--line)', borderRadius: 14, color: 'var(--ink-3)', fontSize: 14 }}>
          {filas.length ? 'Nadie con estos filtros.' : 'Ningún alumno con señales para revisar ahora mismo.'}
        </div>
      )}

      <div style={{ display: 'grid', gap: 10 }}>{visibles.map(x => <Tarjeta key={x.clave} {...props(x)} />)}</div>

      {contacto && <Contacto x={contacto} onCerrar={() => setContacto(null)} onGuardado={() => { setContacto(null); avisar('Contacto apuntado.'); cargar(); }} />}
      {historial && <HistorialSeguimiento studentId={historial.studentId} actividad={historial.actividad} alumno={historial.alumno} onCerrar={() => setHistorial(null)} />}
    </div>
  );
}

function Criterios({ c, onGuardado }) {
  const [v, setV] = useState(c);
  const [guardando, setGuardando] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--bg-3)', fontSize: 13 }}>
      Avisar si la asistencia del curso es menor del
      <input type="number" min={0} max={100} value={v.minimo} onChange={e => setV(x => ({ ...x, minimo: e.target.value }))} style={{ ...campo, width: 70 }} /> %
      o si la de las últimas 4 semanas está
      <input type="number" min={5} max={100} value={v.bajada} onChange={e => setV(x => ({ ...x, bajada: e.target.value }))} style={{ ...campo, width: 70 }} />
      puntos o más por debajo de la del curso.
      <button type="button" className="btn btn-sm btn-primary" disabled={guardando} onClick={async () => {
        setGuardando(true);
        try { await llamar('/api/admin/seguimiento/criterios', { method: 'PUT', body: { minimo: Number(v.minimo), bajada: Number(v.bajada) } }); onGuardado(); }
        catch (e) { window.alert(e.message); } finally { setGuardando(false); }
      }}>Guardar</button>
    </div>
  );
}

const Alertas = ({ x }) => (
  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    {x.revisarHoy && <span style={chip('#E5484D')}>Revisar hoy</span>}
    {x.alertas.map((a, i) => (
      <span key={i} title={TIPOS_ALERTA[a.tipo]} style={chip(COLOR_ALERTA[a.tipo], { opacity: a.nueva ? 1 : 0.55 })}>
        {a.texto}{a.contactado ? ' · ya llamaron' : ''}{a.avisoFalta ? ' · avisaron' : ''}
      </span>
    ))}
  </div>
);
const Cifras = ({ x }) => {
  const s = x.asistencia;
  if (!s) return <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Ya no está en ningún grupo de la actividad.</div>;
  return (
    <div style={{ fontSize: 12.5, color: 'var(--ink-2)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <span>Asistencia del curso: <b>{s.curso ?? '—'} %</b></span>
      {s.ultimas != null && <span>Últimas 4 semanas: <b>{s.ultimas} %</b></span>}
      <span>{s.faltas} falta{s.faltas !== 1 ? 's' : ''} de {s.clases} clases</span>
      <span>Última vez que vino: <b>{s.ultima ? fmtFecha(s.ultima) : 'nunca'}</b></span>
    </div>
  );
};
function Detalle({ x }) {
  return (
    <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
      {x.observaciones.map(o => (
        <div key={`o${o.id}`} style={{ padding: '7px 10px', borderRadius: 10, background: 'var(--bg-3)' }}>
          <b style={{ color: COLOR_ALERTA.observacion }}>{o.tipo}</b> <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>· {o.autor || 'Un profe'}, {fmtFecha(o.fecha)}</span>
          <div style={{ whiteSpace: 'pre-wrap', color: 'var(--ink-2)' }}>{o.texto}</div>
        </div>
      ))}
      {x.avisos.map(a => (
        <div key={`a${a.id}`} style={{ padding: '7px 10px', borderRadius: 10, background: 'var(--bg-3)' }}>
          <b>{a.asunto}</b> <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>· {fmtFecha(a.fecha)}{a.atendido ? ' · atendido' : ''}</span>
          {a.nota && <div style={{ whiteSpace: 'pre-wrap', color: 'var(--ink-2)' }}>{a.nota}</div>}
        </div>
      ))}
      <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
        {x.ultimoContacto ? <>Último contacto con la familia: <b style={{ color: 'var(--ink-2)' }}>{fmtFecha(x.ultimoContacto.fecha)}</b>{x.ultimoContacto.quien ? ` (${x.ultimoContacto.quien})` : ''} · {x.ultimoContacto.asunto}</> : 'Sin contactos con la familia apuntados.'}
        {x.proximaRevision && <> · Próxima revisión: <b style={{ color: x.revisarHoy ? '#E5484D' : 'var(--ink-2)' }}>{fmtFecha(x.proximaRevision)}</b></>}
      </div>
    </div>
  );
}
function Acciones({ x, onEstado, onContacto, onHistorial }) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <select value={x.estado} onChange={e => onEstado(x, e.target.value)} style={{ ...campo, fontWeight: 700, color: COLOR_ESTADO[x.estado] }} aria-label="Estado del seguimiento">
        {ESTADOS_SEGUIMIENTO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => onContacto(x)}><I.Phone width={14} height={14} /> Apuntar contacto</button>
      {x.seguimientoId && <button type="button" className="btn btn-sm btn-outline" onClick={() => onHistorial(x)}>Historial</button>}
    </div>
  );
}
const Nombre = ({ x, onAbrirFicha }) => (
  <button type="button" onClick={() => onAbrirFicha?.({ id: x.studentId })} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 800, fontSize: 15, color: 'var(--ink)', cursor: 'pointer', textAlign: 'left' }}>{x.alumno}</button>
);

function Tarjeta({ x, onAbrirFicha, ...acc }) {
  return (
    <div style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 14, background: 'var(--bg-2)', border: '1px solid var(--line)', borderLeft: `4px solid ${COLOR_ESTADO[x.estado]}`, opacity: x.cerrado ? 0.7 : 1 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Nombre x={x} onAbrirFicha={onAbrirFicha} />
        <span style={chip(COLOR_ESTADO[x.estado])}>{NOMBRE_ESTADO_SEGUIMIENTO[x.estado]}</span>
      </div>
      <div style={{ fontSize: 13, color: 'var(--ink-2)' }}><b>{x.actividad}</b>{x.grupos ? ` · ${x.grupos}` : ''}{x.profesores ? ` · Profe: ${x.profesores}` : ''}</div>
      <Alertas x={x} />
      <Cifras x={x} />
      <Detalle x={x} />
      <Acciones x={x} {...acc} />
    </div>
  );
}

const fondoModal = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto' };
const cajaModal = { background: 'var(--bg-2)', borderRadius: 20, width: '100%', maxWidth: 560, padding: 24, margin: 'auto 0', display: 'grid', gap: 12 };
const etiqueta = { display: 'grid', gap: 5, fontSize: 13, fontWeight: 700 };
const area = { fontFamily: 'inherit', fontSize: 14, padding: '9px 11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--ink)', width: '100%', boxSizing: 'border-box', resize: 'vertical' };

// Apuntar una llamada o una actuación (prioridad 3).
function Contacto({ x, onCerrar, onGuardado }) {
  const [c, setC] = useState({ fecha: hoyISO(), motivo: '', situacion: '', actuacion: '', proxima: '', observaciones: '', estado: x.estado === 'revisar' || x.estado === 'contactar' ? 'contactado' : x.estado });
  const [guardando, setGuardando] = useState(false);
  const pon = (k) => (e) => setC(v => ({ ...v, [k]: e.target.value }));
  return (
    <div style={fondoModal} onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <form style={cajaModal} onSubmit={async e => {
        e.preventDefault();
        setGuardando(true);
        try { await llamar('/api/admin/seguimiento/contacto', { method: 'POST', body: { ...c, studentId: x.studentId, actividad: x.actividad, alertas: x.alertas.filter(a => a.nueva).map(a => a.tipo) } }); onGuardado(); }
        catch (er) { window.alert(er.message); } finally { setGuardando(false); }
      }}>
        <div>
          <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800 }}>Contacto con la familia · {x.alumno}</h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>{x.actividad}. Queda en su seguimiento y, como llamada, en su ficha{x.alertas.some(a => a.tipo === 'faltas' && !a.contactado) ? ' (y cuenta como la llamada de Faltas)' : ''}.</p>
        </div>
        <label style={etiqueta}>Fecha del contacto<input type="date" max={hoyISO()} value={c.fecha} onChange={pon('fecha')} style={{ ...area, width: 'auto' }} /></label>
        <label style={etiqueta}>Qué cuenta la familia <span style={{ fontWeight: 400, color: 'var(--ink-3)', fontSize: 12 }}>(motivo de las faltas o la situación)</span><textarea rows={2} value={c.motivo} onChange={pon('motivo')} style={area} /></label>
        <label style={etiqueta}>Situación actual del alumno<textarea rows={2} value={c.situacion} onChange={pon('situacion')} style={area} /></label>
        <label style={etiqueta}>Qué se ha hecho<textarea rows={2} value={c.actuacion} onChange={pon('actuacion')} style={area} placeholder="«Hablamos con el profe para cambiarle de grupo», «le ofrecimos una clase de prueba de…»" /></label>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <label style={etiqueta}>Próxima revisión <span style={{ fontWeight: 400, color: 'var(--ink-3)', fontSize: 12 }}>(si procede)</span><input type="date" min={hoyISO()} value={c.proxima} onChange={pon('proxima')} style={area} /></label>
          <label style={etiqueta}>Estado después
            <select value={c.estado} onChange={pon('estado')} style={area}>{ESTADOS_SEGUIMIENTO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        </div>
        <label style={etiqueta}>Observaciones<textarea rows={2} value={c.observaciones} onChange={pon('observaciones')} style={area} /></label>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}

// Todo el historial de seguimiento de un alumno. También se abre desde Bajas.
export function HistorialSeguimiento({ studentId, actividad = null, alumno = '', onCerrar }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    llamar(`/api/admin/seguimiento/historial?studentId=${studentId}${actividad ? `&actividad=${encodeURIComponent(actividad)}` : ''}`)
      .then(setD).catch(e => setD({ seguimientos: [], error: e.message }));
  }, [studentId, actividad]);
  const linea = (t, v) => (v ? <div><span style={{ color: 'var(--ink-3)' }}>{t}:</span> {v}</div> : null);
  return (
    <div style={fondoModal} onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div style={{ ...cajaModal, maxWidth: 640 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, flex: 1 }}>Seguimiento · {alumno}{actividad ? ` · ${actividad}` : ''}</h3>
          <button type="button" className="icon-btn" onClick={onCerrar} aria-label="Cerrar"><I.X /></button>
        </div>
        {!d && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Cargando...</p>}
        {d?.error && <p style={{ color: '#c62828' }}>{d.error}</p>}
        {d && !d.seguimientos.length && !d.error && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Sin seguimientos.</p>}
        {d?.seguimientos.map(s => (
          <div key={s.id} style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
              <b>{s.actividad}</b><span style={chip(COLOR_ESTADO[s.estado])}>{NOMBRE_ESTADO_SEGUIMIENTO[s.estado]}</span>
              <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>Desde el {fmtFecha(s.abiertoAt)}{s.cerradoAt ? ` hasta el ${fmtFecha(s.cerradoAt)}` : ''}{s.alertas?.length ? ` · por: ${s.alertas.map(a => TIPOS_ALERTA[a] || a).join(', ')}` : ''}</span>
            </div>
            {s.eventos.map(e => (
              <div key={e.id} style={{ fontSize: 13, padding: '8px 10px', borderRadius: 10, background: e.tipo === 'contacto' ? 'color-mix(in oklab, #3E63DD 7%, var(--bg-2))' : 'var(--bg-3)' }}>
                <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 2 }}>
                  {e.tipo === 'contacto' ? `Contacto del ${fmtFecha(e.fecha)}` : fmtFechaHora(e.cuando)}{e.quien ? ` · ${e.quien}` : ''}
                </div>
                {e.tipo === 'estado'
                  ? <div>{e.antes ? <>De «{NOMBRE_ESTADO_SEGUIMIENTO[e.antes] || e.antes}» a </> : 'Pasa a '}<b>«{NOMBRE_ESTADO_SEGUIMIENTO[e.despues] || e.despues}»</b>{e.observaciones ? ` · ${e.observaciones}` : ''}</div>
                  : <>{linea('Qué cuenta la familia', e.motivo)}{linea('Situación', e.situacion)}{linea('Qué se ha hecho', e.actuacion)}{linea('Próxima revisión', e.proxima && fmtFecha(e.proxima))}{linea('Observaciones', e.observaciones)}</>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
