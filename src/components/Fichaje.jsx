import React, { useState, useEffect, useCallback, useRef } from 'react';
import { I } from './Icons.jsx';

// ─────────────────────────────────────────────────────────────────────────────
// Registro de jornada / fichaje (tickets #233 y #251). Cada trabajador ficha su
// jornada (entrada, pausas y salida) y ve su registro; secretaría/dirección ve el
// de todos y exporta para la Inspección. La hora la pone siempre el servidor.
//
// Correcciones (#251): nada cambia sin que lo apruebe la otra parte. Si la
// propone la empresa, la aprueba el trabajador; si la pide el trabajador, la
// valida secretaría/dirección. Mientras está pendiente vale el fichaje original,
// y todo (también lo anulado) queda visible y en las descargas.
// ─────────────────────────────────────────────────────────────────────────────

const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
const fmtHora = (ts) => ts ? new Date(ts).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }) : '';
const fmtFechaHora = (ts) => ts ? new Date(ts).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const isoDeTs = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
const fmtDia = (d) => new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const hms = (seg) => {
  seg = Math.max(0, Math.round(seg));
  const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
};
const ETQ = { entrada: 'Entrada', salida: 'Salida', pausa_inicio: 'Inicio de pausa', pausa_fin: 'Fin de pausa' };
// Un botón para cada cosa (ticket #252).
const BOTON = { entrada: 'Iniciar jornada', pausa_inicio: 'Iniciar pausa', pausa_fin: 'Finalizar pausa', salida: 'Finalizar jornada' };
const COLOR_TIPO = { entrada: 'var(--teal)', salida: 'var(--orange)', pausa_inicio: '#b45309', pausa_fin: 'var(--teal)' };
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']; // 0 = lunes
const hm2min = (s) => { const [h, m] = String(s || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const ORIGEN = { correccion: 'Corrección', incidencia: 'Incidencia', automatico: 'Cierre automático' };
const ESTADO_SOL = {
  pendiente: { t: 'Pendiente', c: '#b45309' },
  aprobada: { t: 'Aprobada', c: 'var(--teal)' },
  rechazada: { t: 'Rechazada', c: 'var(--orange)' },
  cancelada: { t: 'Cancelada', c: 'var(--ink-3)' },
};
const textoTramos = (tramos) => (tramos || []).map(t => `${t.entrada}–${t.salida}`).join(' y ');
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (mes) => { const [y, m] = String(mes).split('-').map(Number); return `${MESES[m - 1]} de ${y}`; };
const moverMes = (mes, delta) => { const [y, m] = mes.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
// Horas en horas y minutos («13 h 29 min»), no en decimales («13,49 h»), que no
// se entendían. Se redondea al minuto.
const horas = (n) => {
  if (n == null) return '—';
  const total = Math.round(Math.abs(Number(n)) * 60), h = Math.floor(total / 60), m = total % 60;
  const t = h && m ? `${h} h ${String(m).padStart(2, '0')} min` : h ? `${h} h` : m ? `${m} min` : '0 h';
  return Number(n) < 0 && total ? `−${t}` : t;
};
const textoJornada = (jornada, horasSemana) => jornada
  ? `${jornada === 'parcial' ? 'Tiempo parcial' : 'Jornada completa'}${horasSemana != null ? ` · ${horas(horasSemana)} a la semana` : ''}`
  : null;

async function enviar(url, body, method = 'POST') {
  const r = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json' }, credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'No se pudo completar.');
  return d;
}

export default function Fichaje({ showToast, permisos, enlace }) {
  const puedeGestionar = !!permisos?.fichajesGestion;
  const [tab, setTab] = useState('mi');
  // ?pestana=gestion desde un aviso (#360): lo que hay que aprobar está ahí.
  useEffect(() => {
    const p = enlace?.seg?.[1] === 'fichaje' ? enlace.params?.pestana : null;
    if (p && (p !== 'gestion' || puedeGestionar)) setTab(p);
  }, [enlace?.ruta]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabs = [['mi', 'Mi fichaje'], ['calendario', 'Vacaciones y festivos'], ...(puedeGestionar ? [['gestion', 'Registro del personal']] : [])];
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {tabs.map(([id, l]) => (
          <button key={id} className={`filter-pill ${tab === id ? 'is-active' : ''}`} onClick={() => setTab(id)} style={{ borderRadius: 8, padding: '8px 16px' }}>{l}</button>
        ))}
      </div>
      {tab === 'mi' && <MiFichaje showToast={showToast} />}
      {tab === 'calendario' && <VacacionesYFestivos showToast={showToast} puedeGestionar={puedeGestionar} />}
      {tab === 'gestion' && puedeGestionar && <GestionFichajes showToast={showToast} />}
    </div>
  );
}

// ── Piezas comunes ───────────────────────────────────────────────────────────

// Un apunte del registro. Los anulados salen tachados; los corregidos, marcados.
// Si se puede pedir una corrección sobre él, es pulsable.
function Apunte({ a, onCorregir }) {
  const clicable = !!onCorregir && !a.anulado && !a.solicitudPendiente;
  const titulo = [
    a.corregido ? `${ORIGEN[a.origen] || 'Corrección'}${a.creadoPor ? ` de ${a.creadoPor}` : ''}${a.motivo ? `: ${a.motivo}` : ''}` : null,
    a.anulado ? `Anulado el ${fmtFechaHora(a.anulacion?.at)}${a.anulacion?.por ? ` por ${a.anulacion.por}` : ''}${a.anulacion?.motivo ? `: ${a.anulacion.motivo}` : ''}` : null,
    a.solicitudPendiente ? 'Tiene una corrección pendiente de aprobar' : null,
    clicable ? 'Pulsa para pedir una corrección' : null,
  ].filter(Boolean).join('\n');
  return (
    <button type="button" disabled={!clicable} onClick={() => clicable && onCorregir(a)} title={titulo}
      style={{ fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center', padding: '2px 9px', borderRadius: 999, fontFamily: 'inherit',
        border: `1px solid ${a.solicitudPendiente ? '#b45309' : 'var(--line)'}`, background: 'var(--bg-2)',
        cursor: clicable ? 'pointer' : 'default', opacity: a.anulado ? 0.6 : 1, color: 'var(--ink-2)' }}>
      <span style={{ color: COLOR_TIPO[a.tipo], fontWeight: 700, textDecoration: a.anulado ? 'line-through' : 'none' }}>{ETQ[a.tipo]}</span>
      <span style={{ textDecoration: a.anulado ? 'line-through' : 'none' }}>{fmtHora(a.ts)}</span>
      {a.corregido && <span title="Corrección">✎</span>}
      {a.solicitudPendiente && <span>⏳</span>}
    </button>
  );
}

// Un día del registro, con sus apuntes y, debajo y a la vista, el detalle de lo
// anulado y lo corregido (quién, cuándo y por qué): no se esconde nada.
function DiaRegistro({ d, onCorregir, onCorregirJornada, fondo = 'var(--bg-2)' }) {
  const anulados = d.apuntes.filter(a => a.anulado);
  const corregidos = d.apuntes.filter(a => a.corregido && !a.anulado);
  return (
    <div style={{ background: fondo, border: '1px solid var(--line)', borderRadius: 12, padding: '10px 14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 13, textTransform: 'capitalize' }}>{fmtDia(d.dia)}</b>
        <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {onCorregirJornada && (
            <button type="button" className="btn btn-sm btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => onCorregirJornada(d)}
              title="Cambiar, anular o añadir los fichajes de este día de una vez">Corregir jornada</button>
          )}
          <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--teal)' }}>{hms(d.segundos)}</span>
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
        {d.apuntes.map(a => <Apunte key={a.id} a={a} onCorregir={onCorregir} />)}
      </div>
      {(anulados.length > 0 || corregidos.length > 0) && (
        <div style={{ display: 'grid', gap: 2, marginTop: 6, fontSize: 11, color: 'var(--ink-3)' }}>
          {corregidos.map(a => (
            <div key={'c' + a.id}>✎ {ETQ[a.tipo]} {fmtHora(a.ts)}: {ORIGEN[a.origen] || 'corrección'}{a.creadoPor ? ` propuesta por ${a.creadoPor}` : ''}{a.motivo ? ` — ${a.motivo}` : ''}</div>
          ))}
          {anulados.map(a => (
            <div key={'a' + a.id}>✕ {ETQ[a.tipo]} {fmtHora(a.ts)} anulado el {fmtFechaHora(a.anulacion?.at)}{a.anulacion?.por ? ` (propuesto por ${a.anulacion.por})` : ''}{a.anulacion?.motivo ? ` — ${a.anulacion.motivo}` : ''}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// Corregir una jornada entera de una vez (#409): los fichajes vigentes del día,
// cada uno con su hora (o para anularlo), y los que falten, con un solo motivo.
// Se manda todo junto; el trabajador lo aprueba (puede aprobarlo todo de golpe).
// Sin `d`, es una jornada que no se fichó: se elige el día y se ponen sus horas.
function ModalJornada({ destino, d, onClose, onDone }) {
  const [fecha, setFecha] = useState(() => (d ? String(d.dia).slice(0, 10) : hoyISO()));
  const [filas, setFilas] = useState(() => (d
    ? d.apuntes.filter(a => !a.anulado)
      .map(a => ({ id: a.id, tipo: a.tipo, hora: fmtHora(a.ts), orig: { tipo: a.tipo, hora: fmtHora(a.ts) }, anular: false, bloqueado: !!a.solicitudPendiente }))
    : [{ tipo: 'entrada', hora: '' }, { tipo: 'salida', hora: '' }]));
  const [motivo, setMotivo] = useState('');
  const [incidencia, setIncidencia] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const cambiar = (i, c) => setFilas(fs => fs.map((f, j) => (j === i ? { ...f, ...c } : f)));
  const cambios = filas.flatMap(f => {
    if (f.bloqueado) return [];
    if (!f.id) return f.hora ? [{ accion: 'alta', tipo: f.tipo, hora: f.hora }] : [];
    if (f.anular) return [{ accion: 'anular', fichajeId: f.id }];
    if (f.tipo !== f.orig.tipo || f.hora !== f.orig.hora) return [{ accion: 'modificar', fichajeId: f.id, tipo: f.tipo, hora: f.hora }];
    return [];
  });

  async function guardar(e) {
    e.preventDefault();
    if (!cambios.length) { alert('No has cambiado nada.'); return; }
    setGuardando(true);
    try {
      await enviar('/api/fichaje/solicitudes/jornada', {
        userId: destino.userId, fecha, motivo, cambios,
        origen: incidencia ? 'incidencia' : 'correccion',
      });
      onDone?.(`${d ? 'Corrección de la jornada' : 'Jornada'} propuesta (${cambios.length} fichaje${cambios.length !== 1 ? 's' : ''}). ${destino.nombre} tiene que aprobarla.`);
    } catch (err) { alert(err.message); } finally { setGuardando(false); }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 16 }} onClick={onClose}>
      <form onClick={e => e.stopPropagation()} onSubmit={guardar}
        style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 12, width: 'min(520px, 100%)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{d ? 'Corregir jornada' : 'Añadir una jornada'} · {destino.nombre}</h3>
        {d ? <span style={{ fontSize: 13, color: 'var(--ink-2)', textTransform: 'capitalize', marginTop: -6 }}>{fmtDia(d.dia)}</span> : (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--ink-2)' }}>
            Día <input type="date" value={fecha} max={hoyISO()} required onChange={e => setFecha(e.target.value)} style={{ ...inp, padding: '7px 9px' }} />
            <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>(un día que no fichó)</span>
          </label>
        )}
        <div style={{ display: 'grid', gap: 6 }}>
          {filas.map((f, i) => (
            <div key={f.id || `n${i}`} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', opacity: f.anular || f.bloqueado ? 0.55 : 1 }}>
              <select value={f.tipo} disabled={f.anular || f.bloqueado} onChange={e => cambiar(i, { tipo: e.target.value })} style={{ ...inp, padding: '7px 9px', flex: '1 1 150px' }} aria-label="Tipo">
                {Object.entries(ETQ).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <input type="time" value={f.hora} required={!f.anular && !f.bloqueado} disabled={f.anular || f.bloqueado}
                onChange={e => cambiar(i, { hora: e.target.value })} style={{ ...inp, padding: '7px 9px', textDecoration: f.anular ? 'line-through' : 'none' }} aria-label="Hora" />
              {f.bloqueado ? <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>ya tiene una corrección pendiente</span>
                : f.id ? (
                  <button type="button" className="btn btn-sm btn-outline" style={{ fontSize: 11, color: f.anular ? 'var(--ink-2)' : 'var(--orange)' }}
                    onClick={() => cambiar(i, { anular: !f.anular })}>{f.anular ? 'No anular' : 'Anular'}</button>
                ) : (
                  <button type="button" className="icon-btn danger" onClick={() => setFilas(fs => fs.filter((_, j) => j !== i))} aria-label="Quitar"><I.X /></button>
                )}
              {f.id && !f.anular && !f.bloqueado && (f.tipo !== f.orig.tipo || f.hora !== f.orig.hora) && (
                <span style={{ fontSize: 11, color: 'var(--purple)' }}>antes {ETQ[f.orig.tipo].toLowerCase()} {f.orig.hora}</span>
              )}
              {!f.id && <span style={{ fontSize: 11, color: 'var(--teal)', fontWeight: 700 }}>nuevo</span>}
            </div>
          ))}
          {!filas.length && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Ese día no tiene fichajes.</p>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['entrada', '+ Entrada'], ['salida', '+ Salida'], ['pausa_inicio', '+ Pausa']].map(([t, l]) => (
              <button key={t} type="button" className="btn btn-sm btn-outline" style={{ fontSize: 11 }}
                onClick={() => setFilas(fs => (t === 'pausa_inicio'
                  ? [...fs, { tipo: 'pausa_inicio', hora: '' }, { tipo: 'pausa_fin', hora: '' }]
                  : [...fs, { tipo: t, hora: '' }]))}>{l}</button>
            ))}
          </div>
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={incidencia} onChange={e => setIncidencia(e.target.checked)} style={{ marginTop: 2 }} />
          <span>No se pudo fichar a su hora por un fallo técnico (sin conexión, la web no cargaba...)</span>
        </label>
        <textarea placeholder="Motivo (obligatorio, vale para todos los cambios)" value={motivo} onChange={e => setMotivo(e.target.value)} required rows={2} style={{ ...inp, resize: 'vertical' }} />
        <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
          {cambios.length ? `${cambios.length} cambio${cambios.length !== 1 ? 's' : ''}. ` : ''}No se aplica nada hasta que {destino.nombre} lo apruebe; le llega todo junto y puede aprobarlo de una vez.
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={guardando || !cambios.length}>{guardando ? 'Enviando…' : 'Proponer corrección'}</button>
        </div>
      </form>
    </div>
  );
}

// Pedir (trabajador) o proponer (empresa) una corrección. 'apunte' viene si se
// corrige un fichaje concreto (cambiar su hora o anularlo); si no, es añadir uno.
function ModalSolicitud({ destino, apunte, esEmpresa, onClose, onDone }) {
  const [f, setF] = useState(() => apunte
    ? { accion: 'modificar', tipo: apunte.tipo, fecha: isoDeTs(apunte.ts), hora: fmtHora(apunte.ts), motivo: '', incidencia: false }
    : { accion: 'alta', tipo: 'entrada', fecha: hoyISO(), hora: '', motivo: '', incidencia: false });
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    try {
      await enviar('/api/fichaje/solicitudes', {
        userId: esEmpresa ? destino.userId : undefined,
        accion: f.accion, fichajeId: apunte?.id, tipo: f.tipo, fecha: f.fecha, hora: f.hora, motivo: f.motivo,
        origen: f.incidencia && f.accion !== 'anular' ? 'incidencia' : 'correccion',
      });
      onDone?.(esEmpresa ? 'Corrección propuesta. El trabajador tiene que aprobarla.' : 'Solicitud enviada. Secretaría o dirección tiene que validarla.');
    } catch (err) { alert(err.message); } finally { setGuardando(false); }
  }

  const pideHora = f.accion !== 'anular';
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 16 }} onClick={onClose}>
      <form onClick={e => e.stopPropagation()} onSubmit={guardar}
        style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 12, width: 'min(460px, 100%)' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{esEmpresa ? `Proponer corrección · ${destino.nombre}` : 'Pedir una corrección'}</h3>
        {apunte ? (
          <>
            <div style={{ fontSize: 13, background: 'var(--bg-3)', borderRadius: 10, padding: '8px 12px' }}>
              Fichaje actual: <b>{ETQ[apunte.tipo]}</b> el {fmtFechaHora(apunte.ts)}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {[['modificar', 'Cambiar la hora'], ['anular', 'Anularlo']].map(([v, l]) => (
                <button key={v} type="button" className={`filter-pill ${f.accion === v ? 'is-active' : ''}`} onClick={() => set('accion', v)}>{l}</button>
              ))}
            </div>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>Añadir un fichaje que no se registró (p. ej. se olvidó fichar la salida).</p>
        )}
        {pideHora && (
          <>
            <select value={f.tipo} onChange={e => set('tipo', e.target.value)} style={inp}>
              {Object.entries(ETQ).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="date" value={f.fecha} max={hoyISO()} onChange={e => set('fecha', e.target.value)} required style={{ ...inp, flex: 1 }} />
              <input type="time" value={f.hora} onChange={e => set('hora', e.target.value)} required style={{ ...inp, flex: 1 }} />
            </div>
            {/* Procedimiento alternativo (#252): si no se pudo fichar a la hora por
                una caída de internet o un fallo, se incorpora después como incidencia. */}
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={f.incidencia} onChange={e => set('incidencia', e.target.checked)} style={{ marginTop: 2 }} />
              <span>No se pudo fichar a su hora por un fallo técnico (sin conexión, la web no cargaba...)
                <span style={{ display: 'block', fontSize: 11, color: 'var(--ink-3)' }}>Queda registrado como incidencia, con la hora real indicada y la hora en que se anota.</span>
              </span>
            </label>
          </>
        )}
        <textarea placeholder="Motivo (obligatorio)" value={f.motivo} onChange={e => set('motivo', e.target.value)} required rows={2} style={{ ...inp, resize: 'vertical' }} />
        <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
          {esEmpresa
            ? 'El trabajador recibirá un aviso para aprobarla. Mientras no la apruebe, vale el fichaje original.'
            : 'Secretaría o dirección tendrá que validarla. Mientras tanto, vale el fichaje original.'}
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={guardando || !f.motivo.trim() || (pideHora && !f.hora)}>
            {guardando ? 'Enviando...' : esEmpresa ? 'Proponer' : 'Enviar solicitud'}
          </button>
        </div>
      </form>
    </div>
  );
}

// Lista de solicitudes con sus acciones (aprobar/rechazar o retirar).
function ListaSolicitudes({ solicitudes, mostrarTrabajador, onCambio, showToast }) {
  async function resolver(s, aprobar) {
    let respuesta = null;
    if (!aprobar) {
      respuesta = window.prompt('¿Por qué la rechazas? (queda registrado)');
      if (!respuesta || !respuesta.trim()) return;
    } else if (!window.confirm(`¿Aprobar «${s.descripcion}»? Se aplicará al registro.`)) return;
    try {
      await enviar(`/api/fichaje/solicitudes/${s.id}/resolver`, { aprobar, respuesta });
      showToast?.(aprobar ? 'Corrección aprobada y aplicada.' : 'Corrección rechazada.');
      onCambio?.();
    } catch (err) { alert(err.message); }
  }
  const resolubles = solicitudes.filter(s => s.puedoResolver);
  async function resolverTodas(aprobar) {
    let respuesta = null;
    if (!aprobar) {
      respuesta = window.prompt(`¿Por qué rechazas las ${resolubles.length}? (queda registrado)`);
      if (!respuesta || !respuesta.trim()) return;
    } else if (!window.confirm(`¿Aprobar las ${resolubles.length} correcciones? Se aplicarán al registro.`)) return;
    try {
      const d = await enviar('/api/fichaje/solicitudes/resolver-varias', { ids: resolubles.map(s => s.id), aprobar, respuesta });
      showToast?.(aprobar ? `${d.resueltas} correcciones aprobadas y aplicadas.` : `${d.resueltas} correcciones rechazadas.`);
      onCambio?.();
    } catch (err) { alert(err.message); }
  }
  async function cancelar(s) {
    if (!window.confirm('¿Retirar esta solicitud?')) return;
    try { await enviar(`/api/fichaje/solicitudes/${s.id}/cancelar`); showToast?.('Solicitud retirada.'); onCambio?.(); }
    catch (err) { alert(err.message); }
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {resolubles.length > 1 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn btn-sm btn-primary" onClick={() => resolverTodas(true)}>Aprobar todas ({resolubles.length})</button>
          <button className="btn btn-sm btn-outline" onClick={() => resolverTodas(false)}>Rechazar todas</button>
        </div>
      )}
      {solicitudes.map(s => {
        const e = ESTADO_SOL[s.estado] || ESTADO_SOL.pendiente;
        return (
          <div key={s.id} style={{ background: 'var(--bg-2)', border: `1px solid ${s.puedoResolver ? '#b45309' : 'var(--line)'}`, borderRadius: 12, padding: '10px 14px', display: 'grid', gap: 4 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: e.c }}>● {e.t}</span>
              {mostrarTrabajador && <b style={{ fontSize: 13 }}>{s.trabajador}</b>}
              <span style={{ fontSize: 13 }}>{s.descripcion}</span>
              {s.origen === 'incidencia' && <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--purple)' }}>INCIDENCIA</span>}
              <div style={{ flex: 1 }} />
              {s.puedoResolver && (
                <>
                  <button className="btn btn-sm btn-primary" onClick={() => resolver(s, true)}>Aprobar</button>
                  <button className="btn btn-sm btn-outline" onClick={() => resolver(s, false)}>Rechazar</button>
                </>
              )}
              {s.puedoCancelar && <button className="btn btn-sm btn-outline" onClick={() => cancelar(s)}>Retirar</button>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              Motivo: {s.motivo} · {s.iniciadoPor === 'empresa' ? 'propuesta' : 'pedida'} por {s.solicitadoPor || '—'} el {fmtFechaHora(s.creadaAt)}
              {s.estado === 'pendiente' && !s.puedoResolver && (s.iniciadoPor === 'empresa' ? ' · esperando al trabajador' : ' · esperando a secretaría/dirección')}
              {s.resueltoAt && ` · ${e.t.toLowerCase()} por ${s.resueltoPor || '—'} el ${fmtFechaHora(s.resueltoAt)}`}
              {s.respuesta && ` · «${s.respuesta}»`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Cómputo de un mes (ticket #252): trabajadas frente a contratadas, semana a
// semana, y el informe en PDF de ese mes. Sin 'persona', el del propio trabajador.
function ComputoMes({ persona, fondo = 'var(--bg-2)' }) {
  const [mes, setMes] = useState(hoyISO().slice(0, 7));
  const [c, setC] = useState(null);
  const [verSemanas, setVerSemanas] = useState(false);
  useEffect(() => {
    let vivo = true;
    setC(null);
    fetch(`/api/fichaje/mes?mes=${mes}${persona ? `&persona=${persona}` : ''}`, { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(d => { if (vivo) setC(d); }).catch(() => {});
    return () => { vivo = false; };
  }, [mes, persona]);

  const parcial = c?.jornada === 'parcial';
  const pdf = c ? (persona
    ? `/api/admin/fichajes/informe.pdf?persona=${persona}&desde=${c.desde}&hasta=${c.hasta}`
    : `/api/fichaje/informe.pdf?desde=${c.desde}&hasta=${c.hasta}`) : null;
  const caja = (t, v, color) => (
    <div style={{ flex: '1 1 120px', background: 'var(--bg-3)', borderRadius: 10, padding: '8px 12px' }}>
      <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--ink-3)' }}>{t}</div>
      <div style={{ fontSize: 17, fontWeight: 800, color: color || 'var(--ink)' }}>{v}</div>
    </div>
  );

  return (
    <div style={{ background: fondo, border: '1px solid var(--line)', borderRadius: 14, padding: 14, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 14 }}>Cómputo mensual</b>
        <button className="btn btn-sm btn-outline" onClick={() => setMes(m => moverMes(m, -1))} aria-label="Mes anterior">‹</button>
        <span style={{ fontSize: 13, fontWeight: 700, minWidth: 130, textAlign: 'center', textTransform: 'capitalize' }}>{nombreMes(mes)}</span>
        <button className="btn btn-sm btn-outline" onClick={() => setMes(m => moverMes(m, 1))} disabled={mes >= hoyISO().slice(0, 7)} aria-label="Mes siguiente">›</button>
        <div style={{ flex: 1 }} />
        {pdf && <a className="btn btn-sm btn-outline" href={pdf} target="_blank" rel="noopener noreferrer"><I.Download /> Informe PDF</a>}
      </div>
      {!c && <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>Cargando...</span>}
      {c && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {caja('Trabajadas', horas(c.trabajadas), 'var(--teal)')}
            {caja(c.estado === 'en_curso' ? 'Contratadas hasta hoy' : 'Contratadas', horas(c.contratadas))}
            {c.contratadas != null && c.justificadas > 0 && caja('Festivos y ausencias', horas(c.justificadas))}
            {c.contratadas != null && caja('Ordinarias', horas(c.ordinarias))}
            {c.contratadas != null && caja(parcial ? 'Complementarias' : 'Por encima de jornada', horas(c.complementarias), c.complementarias > 0 ? 'var(--orange)' : null)}
          </div>
          {c.noLaborables?.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              🌴 {c.noLaborables.map(x => `${x.dia.slice(8)}/${x.dia.slice(5, 7)} ${x.motivo}`).join(' · ')}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, color: 'var(--ink-3)' }}>
            <span>{c.horasSemana == null ? 'Sin horas contratadas indicadas: solo se cuentan las trabajadas.' : textoJornada(c.jornada, c.horasSemana)}</span>
            {/* Si el contrato cambió este mes, desde qué día (cada día cuenta con el suyo). */}
            {c.cambiosContrato?.map(t => (
              <span key={t.desde}>· desde el {t.desde.split('-').reverse().slice(0, 2).join('/')}: {textoJornada(t.jornada, t.horasSemana)}</span>
            ))}
            {c.semanas?.length > 0 && <button className="btn btn-sm btn-outline" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => setVerSemanas(v => !v)}>{verSemanas ? 'Ocultar semanas' : 'Ver por semanas'}</button>}
          </div>
          {verSemanas && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ color: 'var(--ink-3)', textAlign: 'right' }}>
                    <th style={{ textAlign: 'left', padding: '4px 6px' }}>Semana</th>
                    <th style={{ padding: '4px 6px' }}>Contratadas</th>
                    <th style={{ padding: '4px 6px' }}>Festivos/aus.</th>
                    <th style={{ padding: '4px 6px' }}>Trabajadas</th>
                    <th style={{ padding: '4px 6px' }}>{parcial ? 'Complementarias' : 'Exceso'}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.semanas.map(s => (
                    <tr key={s.desde} style={{ borderTop: '1px solid var(--line)', textAlign: 'right' }}>
                      <td style={{ textAlign: 'left', padding: '4px 6px' }}>{s.desde.slice(8)}/{s.desde.slice(5, 7)} – {s.hasta.slice(8)}/{s.hasta.slice(5, 7)}</td>
                      <td style={{ padding: '4px 6px' }}>{c.contratadas == null ? '—' : horas(s.contratadas)}</td>
                      <td style={{ padding: '4px 6px' }}>{c.contratadas == null ? '—' : horas(s.justificadas || 0)}</td>
                      <td style={{ padding: '4px 6px', fontWeight: 700 }}>{horas(s.trabajadas)}</td>
                      <td style={{ padding: '4px 6px', color: s.exceso > 0 ? 'var(--orange)' : undefined }}>{c.contratadas == null ? '—' : horas(s.exceso)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Resúmenes mensuales del propio trabajador, para confirmar que los ha recibido.
function MisResumenes({ resumenes, onCambio, showToast }) {
  async function confirmar(r) {
    if (!window.confirm(`¿Confirmas que has recibido el resumen de horas de ${nombreMes(r.mes)}? Queda registrado.`)) return;
    try { await enviar(`/api/fichaje/resumenes/${r.id}/confirmar`); showToast?.('Recepción confirmada.'); onCambio?.(); }
    catch (err) { alert(err.message); }
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {resumenes.map(r => (
        <div key={r.id} style={{ background: 'var(--bg-2)', border: `1px solid ${r.ultima && !r.confirmadoAt ? '#b45309' : 'var(--line)'}`, borderRadius: 12, padding: '10px 14px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', opacity: r.ultima ? 1 : 0.65 }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <b style={{ fontSize: 13, textTransform: 'capitalize' }}>{nombreMes(r.mes)}</b>
            {r.version > 1 && <span style={{ fontSize: 11, color: 'var(--ink-3)' }}> · versión {r.version}</span>}
            {!r.ultima && <span style={{ fontSize: 11, color: 'var(--ink-3)' }}> · sustituida</span>}
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              {horas(r.ordinarias)} ordinarias · {horas(r.complementarias)} {r.jornada === 'parcial' ? 'complementarias' : 'por encima de jornada'} · {horas(r.trabajadas)} en total
            </div>
          </div>
          <a className="btn btn-sm btn-outline" href={`/api/fichaje/resumenes/${r.id}/pdf`} target="_blank" rel="noopener noreferrer"><I.Download /> PDF</a>
          {r.confirmadoAt
            ? <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal)' }}>✓ Recibido el {fmtFechaHora(r.confirmadoAt)}</span>
            : r.ultima && <button className="btn btn-sm btn-primary" onClick={() => confirmar(r)}>Confirmar que lo he recibido</button>}
        </div>
      ))}
    </div>
  );
}

// Lo que le toca fichar al Equipo IT los próximos días, tal y como se ha
// planificado en su apartado: ahí se pone una vez y de ahí sale todo.
function ProximasHorasIT({ plan }) {
  if (!plan?.length) return null;
  const porDia = [];
  for (const t of plan) {
    const ult = porDia[porDia.length - 1];
    if (ult && ult.fecha === t.fecha) ult.tramos.push(t);
    else porDia.push({ fecha: t.fecha, tramos: [t] });
  }
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  return (
    <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, display: 'grid', gap: 10 }}>
      <div>
        <b style={{ fontSize: 14 }}>Tus horas del Equipo IT</b>
        <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
          Lo planificado en «Equipo IT»: esas son las horas que tienes que fichar, y salen como ocupadas en «Mi día».
        </div>
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {porDia.slice(0, 10).map(d => (
          <div key={d.fecha} style={{
            display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 13,
            padding: '7px 10px', borderRadius: 10, background: 'var(--bg-3)',
            outline: d.fecha === hoy ? '2px solid color-mix(in oklab, var(--purple) 45%, transparent)' : 'none',
          }}>
            <b style={{ textTransform: 'capitalize', minWidth: 150 }}>
              {d.fecha === hoy ? 'Hoy' : fmtDiaCorto(d.fecha)}
            </b>
            <span>{d.tramos.map(t => `${t.inicio}–${t.fin}`).join(' y ')}</span>
            {d.tramos.some(t => t.nota) && (
              <span style={{ color: 'var(--ink-3)' }}>· {d.tramos.map(t => t.nota).filter(Boolean).join(' · ')}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Mi fichaje ───────────────────────────────────────────────────────────────
function MiFichaje({ showToast }) {
  const [est, setEst] = useState(null);
  const [hist, setHist] = useState(null);
  const [sols, setSols] = useState([]);
  const [resumenes, setResumenes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [fichando, setFichando] = useState(false);
  const [modal, setModal] = useState(null); // { apunte? }
  // Lo que tiene planificado en «Equipo IT»: esos días son sus horas de fichaje.
  const [planIT, setPlanIT] = useState([]);
  const [now, setNow] = useState(Date.now());
  const timer = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const [e, h, s, rs, ho] = await Promise.all([
        fetch('/api/fichaje/estado', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null),
        fetch('/api/fichaje/mios', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null),
        fetch('/api/fichaje/solicitudes', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : { solicitudes: [] }),
        fetch('/api/fichaje/resumenes', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : { resumenes: [] }),
        fetch('/api/fichaje/mi-horario', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : { it: [] }),
      ]);
      setEst(e); setHist(h); setSols(s.solicitudes || []); setResumenes(rs.resumenes || []); setPlanIT(ho.it || []);
    } catch { /* noop */ } finally { setCargando(false); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  // Reloj en vivo: cada segundo si está trabajando (para el cronómetro), y cada
  // 30 s en otro caso (para que el aviso de "toca fichar" aparezca solo).
  useEffect(() => {
    clearInterval(timer.current);
    const ms = est?.estado === 'dentro' ? 1000 : 30000;
    timer.current = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer.current);
  }, [est?.estado]);

  async function fichar(tipo) {
    setFichando(true);
    try {
      const d = await enviar('/api/fichaje', { tipo });
      showToast?.(`${BOTON[tipo]}: registrado a las ${fmtHora(d.ts)}.`); await cargar();
    } catch (err) { alert(err.message); } finally { setFichando(false); }
  }

  if (cargando) return <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Cargando...</p>;

  const estado = est?.estado || 'fuera';
  const extra = estado === 'dentro' && est?.trabajandoDesde ? Math.max(0, (now - new Date(est.trabajandoDesde).getTime()) / 1000) : 0;
  const totalHoy = (est?.trabajadoHoySeg || 0) + extra;
  const badge = estado === 'dentro' ? { t: 'Trabajando', c: 'var(--teal)' }
    : estado === 'pausa' ? { t: 'En pausa', c: '#b45309' }
      : { t: 'Fuera', c: 'var(--ink-3)' };

  // Aviso "toca fichar" según los turnos de hoy (mañana y, si hay, tarde): se
  // mira el último turno que ya ha empezado.
  const tramos = Array.isArray(est?.horarioHoy) ? est.horarioHoy : [];
  const nowD = new Date(now);
  const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
  const actual = [...tramos].reverse().find(t => nowMin >= hm2min(t.entrada));
  // Los días planificados en «Equipo IT» mandan sobre el horario semanal.
  const horarioEsIT = est?.horarioOrigen === 'it';
  let aviso = null;
  // Festivo o ausencia aprobada hoy (#233): no hay que fichar y no se avisa.
  const noLab = est?.noLaborableHoy || null;
  if (actual && !noLab) {
    const turno = horarioEsIT ? ' del Equipo IT' : tramos.length > 1 ? ` de ${actual.tramo === 2 ? 'tarde' : 'mañana'}` : '';
    if (estado === 'fuera' && nowMin < hm2min(actual.salida)) aviso = `Tu turno${turno} empezó a las ${actual.entrada}. No olvides fichar la entrada.`;
    else if (estado !== 'fuera' && nowMin >= hm2min(actual.salida)) aviso = `Tu turno${turno} terminaba a las ${actual.salida}. No olvides fichar la salida.`;
  }

  const porAprobar = sols.filter(s => s.puedoResolver);
  const otras = sols.filter(s => !s.puedoResolver);
  const sinConfirmar = resumenes.filter(r => r.ultima && !r.confirmadoAt);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {sinConfirmar.length > 0 && (
        <div style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 14, background: 'color-mix(in oklab, #b45309 8%, var(--bg-2))', border: '1px solid color-mix(in oklab, #b45309 35%, var(--line))' }}>
          <b style={{ fontSize: 14 }}>Tienes {sinConfirmar.length === 1 ? 'un resumen de horas' : `${sinConfirmar.length} resúmenes de horas`} por confirmar</b>
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Revísalo y confirma que lo has recibido.</span>
          <MisResumenes resumenes={sinConfirmar} onCambio={cargar} showToast={showToast} />
        </div>
      )}

      {/* Correcciones que ha propuesto la empresa: no se aplican sin su aprobación. */}
      {porAprobar.length > 0 && (
        <div style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 14, background: 'color-mix(in oklab, #b45309 8%, var(--bg-2))', border: '1px solid color-mix(in oklab, #b45309 35%, var(--line))' }}>
          <b style={{ fontSize: 14 }}>Tienes {porAprobar.length} corrección{porAprobar.length !== 1 ? 'es' : ''} de tu registro por aprobar</b>
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>No se aplican hasta que las apruebes. Si no estás de acuerdo, recházala indicando el motivo.</span>
          <ListaSolicitudes solicitudes={porAprobar} onCambio={cargar} showToast={showToast} />
        </div>
      )}

      {aviso && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 16px', borderRadius: 12, fontSize: 14, fontWeight: 700,
          color: 'var(--orange)', background: 'color-mix(in oklab, var(--orange) 10%, var(--bg-2))', border: '1px solid color-mix(in oklab, var(--orange) 35%, var(--line))' }}>
          ⏰ {aviso}
        </div>
      )}
      {noLab && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 16px', borderRadius: 12, fontSize: 14, fontWeight: 700,
          color: 'var(--teal)', background: 'color-mix(in oklab, var(--teal) 10%, var(--bg-2))', border: '1px solid color-mix(in oklab, var(--teal) 35%, var(--line))' }}>
          🌴 {noLab.ausencia ? `Hoy tienes ${noLab.ausencia.nombre.toLowerCase()}` : `Hoy es festivo: ${noLab.festivo.nombre}`}. Si aun así trabajas, ficha con normalidad.
        </div>
      )}

      {/* Panel de fichar */}
      <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 14, justifyItems: 'center', textAlign: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 800, padding: '4px 14px', borderRadius: 999, color: badge.c, background: `color-mix(in oklab, ${badge.c} 12%, var(--bg-2))` }}>
          ● {badge.t}
        </span>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>{hms(totalHoy)}</div>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: -8 }}>
          trabajado hoy{tramos.length ? ` · ${horarioEsIT ? 'hoy, según el Equipo IT' : 'horario'} ${textoTramos(tramos)}` : ''}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {estado === 'fuera' && est?.inactivo && (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)', maxWidth: 380 }}>
              Estás marcado como <b>inactivo en Fichajes</b>, así que no tienes que fichar. Si es un error, avisa a secretaría.
            </p>
          )}
          {estado === 'fuera' && !est?.inactivo && (
            <button className="btn btn-primary" onClick={() => fichar('entrada')} disabled={fichando} style={{ fontSize: 15, padding: '12px 24px' }}>{BOTON.entrada}</button>
          )}
          {estado === 'dentro' && (
            <>
              <button className="btn btn-outline" onClick={() => fichar('pausa_inicio')} disabled={fichando}>{BOTON.pausa_inicio}</button>
              <button className="btn btn-primary" onClick={() => fichar('salida')} disabled={fichando} style={{ background: 'var(--orange)' }}>{BOTON.salida}</button>
            </>
          )}
          {estado === 'pausa' && (
            <>
              <button className="btn btn-primary" onClick={() => fichar('pausa_fin')} disabled={fichando}>{BOTON.pausa_fin}</button>
              <button className="btn btn-outline" onClick={() => fichar('salida')} disabled={fichando}>{BOTON.salida}</button>
            </>
          )}
        </div>
      </div>

      <ProximasHorasIT plan={planIT} />

      <ComputoMes />

      {/* Mi historial */}
      <div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>Mi registro (últimos 30 días)</h3>
          <div style={{ flex: 1 }} />
          <button className="btn btn-sm btn-outline" onClick={() => setModal({})}><I.Plus /> Añadir un fichaje olvidado</button>
        </div>
        <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--ink-3)' }}>Si un fichaje está mal, púlsalo para pedir que se cambie o se anule.</p>
        {(!hist?.dias || hist.dias.length === 0) && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Todavía no tienes fichajes.</p>}
        <div style={{ display: 'grid', gap: 8 }}>
          {(hist?.dias || []).map(d => <DiaRegistro key={d.dia} d={d} onCorregir={a => setModal({ apunte: a })} />)}
        </div>
      </div>

      {otras.length > 0 && (
        <div>
          <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>Mis solicitudes de corrección</h3>
          <ListaSolicitudes solicitudes={otras} onCambio={cargar} showToast={showToast} />
        </div>
      )}

      {resumenes.length > sinConfirmar.length && (
        <div>
          <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>Mis resúmenes mensuales</h3>
          <MisResumenes resumenes={resumenes.filter(r => !(r.ultima && !r.confirmadoAt))} onCambio={cargar} showToast={showToast} />
        </div>
      )}

      {modal && (
        <ModalSolicitud apunte={modal.apunte} esEmpresa={false} onClose={() => setModal(null)}
          onDone={msg => { setModal(null); showToast?.(msg); cargar(); }} />
      )}
    </div>
  );
}

// ── Vacaciones y festivos (ticket #233, chat con el equipo) ──────────────────
const ESTADO_AUS = {
  pendiente: { t: 'Pendiente', c: '#b45309' },
  aprobada: { t: 'Aprobada', c: 'var(--teal)' },
  rechazada: { t: 'Rechazada', c: 'var(--orange)' },
  cancelada: { t: 'Cancelada', c: 'var(--ink-3)' },
};
const fmtDiaCorto = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const textoFechas = (a) => a.desde === a.hasta ? fmtDiaCorto(a.desde) : `${fmtDiaCorto(a.desde)} – ${fmtDiaCorto(a.hasta)} (${a.dias} días)`;

// Quién da las clases del ausente esos días (#445): una por una o todas a la vez.
function Sustitutos({ ausencia, onCerrar, showToast }) {
  const [d, setD] = useState(null);
  const [puestos, setPuestos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const k = (c) => `${c.fecha}|${c.groupId}|${c.hora}`;
  useEffect(() => {
    fetch(`/api/admin/ausencias/${ausencia.id}/sustitutos`, { credentials: 'include', cache: 'no-store' })
      .then(async r => { const x = await r.json(); if (!r.ok) throw new Error(x.error || 'No se ha podido cargar.'); return x; })
      .then(x => { setD(x); setPuestos(Object.fromEntries(x.clases.map(c => [k(c), c.sustitutoId || '']))); })
      .catch(e => setD({ error: e.message }));
  }, [ausencia.id]);
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onCerrar]);
  async function guardar() {
    setGuardando(true);
    try {
      const r = await enviar(`/api/admin/ausencias/${ausencia.id}/sustitutos`, { asignaciones: d.clases.map(c => ({ fecha: c.fecha, groupId: c.groupId, hora: c.hora, sustitutoId: puestos[k(c)] || null })) }, 'PUT');
      showToast?.(r.puestos ? 'Sustitutos guardados: les llega el aviso y lo ven en su Mi día.' : 'Guardado.');
      onCerrar();
    } catch (e) { alert(e.message); } finally { setGuardando(false); }
  }
  const sel = { fontFamily: 'inherit', fontSize: 13, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-2)', color: 'var(--ink)', maxWidth: '100%' };
  const opciones = (d?.personal || []).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>);
  return (
    <div role="dialog" aria-label="Sustitutos" onClick={onCerrar}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 80, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, width: 'min(680px, 100%)', maxHeight: 'calc(100dvh - 40px)', display: 'grid', gridTemplateRows: 'auto 1fr auto', overflow: 'hidden' }}>
        <div style={{ padding: '16px 18px 10px', display: 'grid', gap: 4 }}>
          <b style={{ fontSize: 16 }}>👥 Sustitutos de {ausencia.trabajador}</b>
          <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{ausencia.tipoNombre} · {textoFechas(ausencia)}. El sustituto ve la clase en su Mi día, puede pasar lista y le llega un aviso. A las familias no se les dice nada.</span>
        </div>
        <div style={{ overflowY: 'auto', padding: '0 18px', display: 'grid', gap: 8, alignContent: 'start' }}>
          {!d && <p style={{ color: 'var(--ink-3)', fontSize: 13 }}>Cargando…</p>}
          {d?.error && <p style={{ color: 'var(--orange)', fontSize: 13 }}>{d.error}</p>}
          {d?.clases && !d.clases.length && <p style={{ color: 'var(--ink-3)', fontSize: 13 }}>No tiene clases esos días (o son días de cierre).</p>}
          {d?.clases?.length > 0 && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, fontWeight: 700, padding: '8px 10px', borderRadius: 10, background: 'var(--bg-3)' }}>
              Todas a:
              <select style={sel} value="" onChange={e => { const v = e.target.value; if (v) setPuestos(Object.fromEntries(d.clases.map(c => [k(c), v === 'nadie' ? '' : v]))); }}>
                <option value="">Elegir…</option>
                <option value="nadie">— Nadie —</option>
                {opciones}
              </select>
              <span style={{ fontWeight: 500, color: 'var(--ink-3)' }}>({d.clases.length} clase{d.clases.length !== 1 ? 's' : ''})</span>
            </label>
          )}
          {d?.clases?.map(c => (
            <div key={k(c)} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 0', borderBottom: '1px solid var(--line-2)' }}>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{c.grupo}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'capitalize' }}>{fmtDiaCorto(c.fecha)} · {c.hora}{c.horaFin ? `–${c.horaFin}` : ''}{c.actividad ? ` · ${c.actividad}` : ''}</div>
              </div>
              <select style={{ ...sel, flex: '0 1 230px' }} aria-label={`Sustituto ${c.grupo} ${c.fecha}`} value={puestos[k(c)] || ''} onChange={e => setPuestos(p => ({ ...p, [k(c)]: e.target.value }))}>
                <option value="">— Sin sustituto —</option>
                {opciones}
              </select>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 18px', borderTop: '1px solid var(--line)' }}>
          <button type="button" className="btn btn-sm btn-outline" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn btn-sm btn-primary" disabled={!d?.clases?.length || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  );
}

function ListaAusencias({ ausencias, mostrarTrabajador, onCambio, showToast }) {
  const [sustitutos, setSustitutos] = useState(null);
  async function resolver(a, aprobar) {
    let respuesta = null;
    if (!aprobar) {
      respuesta = window.prompt('¿Por qué la rechazas? (se le envía al trabajador)');
      if (!respuesta || !respuesta.trim()) return;
    } else if (!window.confirm(`¿Aprobar ${a.tipoNombre.toLowerCase()} de ${a.trabajador}: ${textoFechas(a)}?`)) return;
    try { await enviar(`/api/fichaje/ausencias/${a.id}/resolver`, { aprobar, respuesta }); showToast?.(aprobar ? 'Aprobada.' : 'Rechazada.'); onCambio?.(); }
    catch (err) { alert(err.message); }
  }
  async function cancelar(a) {
    let motivo = null;
    if (a.estado === 'aprobada') {
      motivo = window.prompt('¿Por qué se cancela esta ausencia ya aprobada? (queda registrado)');
      if (!motivo || !motivo.trim()) return;
    } else if (!window.confirm('¿Retirar esta petición?')) return;
    try { await enviar(`/api/fichaje/ausencias/${a.id}/cancelar`, { motivo }); showToast?.('Cancelada.'); onCambio?.(); }
    catch (err) { alert(err.message); }
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {ausencias.map(a => {
        const e = ESTADO_AUS[a.estado] || ESTADO_AUS.pendiente;
        return (
          <div key={a.id} style={{ background: 'var(--bg-2)', border: `1px solid ${a.puedoResolver ? '#b45309' : 'var(--line)'}`, borderRadius: 12, padding: '10px 14px', display: 'grid', gap: 4 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: e.c }}>● {e.t}</span>
              {mostrarTrabajador && <b style={{ fontSize: 13 }}>{a.trabajador}</b>}
              <span style={{ fontSize: 13, fontWeight: 700 }}>{a.tipoNombre}</span>
              <span style={{ fontSize: 13, textTransform: 'capitalize' }}>{textoFechas(a)}</span>
              <div style={{ flex: 1 }} />
              {a.puedoResolver && (
                <>
                  <button className="btn btn-sm btn-primary" onClick={() => resolver(a, true)}>Aprobar</button>
                  <button className="btn btn-sm btn-outline" onClick={() => resolver(a, false)}>Rechazar</button>
                </>
              )}
              {mostrarTrabajador && a.estado === 'aprobada' && <button className="btn btn-sm btn-outline" onClick={() => setSustitutos(a)} title="Quién da sus clases esos días">👥 Sustitutos</button>}
              {a.puedoCancelar && <button className="btn btn-sm btn-outline" onClick={() => cancelar(a)}>{a.estado === 'pendiente' ? 'Retirar' : 'Cancelar'}</button>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              {a.notas ? `${a.notas} · ` : ''}{a.iniciadoPor === 'empresa' ? 'registrada' : 'pedida'} por {a.solicitadoPor || '—'} el {fmtFechaHora(a.creadaAt)}
              {a.resueltoAt && a.iniciadoPor !== 'empresa' && ` · ${e.t.toLowerCase()} por ${a.resueltoPor || '—'} el ${fmtFechaHora(a.resueltoAt)}`}
              {a.resueltoAt && a.iniciadoPor === 'empresa' && a.estado === 'cancelada' && ` · cancelada por ${a.resueltoPor || '—'} el ${fmtFechaHora(a.resueltoAt)}`}
              {a.respuesta && ` · «${a.respuesta}»`}
            </div>
          </div>
        );
      })}
      {sustitutos && <Sustitutos ausencia={sustitutos} showToast={showToast} onCerrar={() => setSustitutos(null)} />}
    </div>
  );
}

// Pedir (para uno mismo) o registrar (secretaría, para otra persona) una ausencia.
function ModalAusencia({ tipos, trabajadores, onClose, onDone }) {
  const esEmpresa = !!trabajadores;
  const [f, setF] = useState({ userId: '', tipo: 'vacaciones', desde: hoyISO(), hasta: hoyISO(), notas: '' });
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v, ...(k === 'desde' && x.hasta < v ? { hasta: v } : {}) }));
  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    try {
      const d = await enviar('/api/fichaje/ausencias', { ...f, userId: esEmpresa ? f.userId : undefined });
      onDone?.(d.estado === 'aprobada' ? 'Ausencia registrada.' : 'Petición enviada. Secretaría o dirección tiene que aprobarla.');
    } catch (err) { alert(err.message); } finally { setGuardando(false); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 16 }} onClick={onClose}>
      <form onClick={e => e.stopPropagation()} onSubmit={guardar}
        style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 12, width: 'min(460px, 100%)' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{esEmpresa ? 'Registrar una ausencia' : 'Pedir vacaciones o una ausencia'}</h3>
        {esEmpresa && (
          <select value={f.userId} onChange={e => set('userId', e.target.value)} required style={inp}>
            <option value="">¿Quién?...</option>
            {trabajadores.map(t => <option key={t.userId} value={t.userId}>{t.nombre}</option>)}
          </select>
        )}
        <select value={f.tipo} onChange={e => set('tipo', e.target.value)} style={inp}>
          {Object.entries(tipos || {}).map(([v, t]) => <option key={v} value={v}>{t.nombre}</option>)}
        </select>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="date" value={f.desde} onChange={e => set('desde', e.target.value)} required style={{ ...inp, flex: 1 }} />
          <span style={{ color: 'var(--ink-3)' }}>–</span>
          <input type="date" value={f.hasta} min={f.desde} onChange={e => set('hasta', e.target.value)} required style={{ ...inp, flex: 1 }} />
        </div>
        <textarea placeholder="Notas (opcional)" value={f.notas} onChange={e => set('notas', e.target.value)} rows={2} style={{ ...inp, resize: 'vertical' }} />
        <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
          {esEmpresa ? 'Queda aprobada directamente y se le avisa en su Fichaje.' : 'Secretaría o dirección tendrá que aprobarla. Te llegará la respuesta por correo.'}
          {' '}Esos días no se recuerda fichar{tipos?.[f.tipo]?.justifica ? ' y sus horas previstas cuentan como justificadas' : ''}.
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={guardando || (esEmpresa && !f.userId)}>{guardando ? 'Enviando...' : esEmpresa ? 'Registrar' : 'Pedir'}</button>
        </div>
      </form>
    </div>
  );
}

// Saldo de vacaciones de un trabajador en un curso (días naturales, #386).
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function SaldoVacaciones({ s }) {
  const caja = (t, v, color) => (
    <div style={{ flex: '1 1 120px', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 12px' }}>
      <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--ink-3)' }}>{t}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: color || 'var(--ink)' }}>{v}</div>
    </div>
  );
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {caja(`Te tocan en el curso ${s.etiqueta}`, plural(s.derecho, 'día', 'días'))}
        {caja('Cierres del centro', plural(s.centro, 'día', 'días'))}
        {caja('Tus vacaciones', plural(s.propias, 'día', 'días'))}
        {caja('Te quedan', plural(s.quedan, 'día', 'días'), s.quedan < 0 ? 'var(--orange)' : 'var(--teal)')}
      </div>
      <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>
        Días naturales: 2,5 por mes trabajado ({String(s.mesesContrato).replace('.', ',')} meses = {s.diasContrato} días en el curso completo).{s.proporcional ? ' Proporcional a los días de alta en el curso.' : ''}
        {s.pendientes > 0 ? ` Además tienes ${plural(s.pendientes, 'día pedido', 'días pedidos')} sin aprobar todavía.` : ''}
        {s.quedan < 0 ? ' Has pasado de los días que te tocan: habla con secretaría.' : ''}
      </span>
    </div>
  );
}

function TablaSaldos({ datos }) {
  const th = { textAlign: 'right', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--ink-3)', padding: '6px 8px' };
  const td = { textAlign: 'right', fontSize: 13, padding: '6px 8px', borderTop: '1px solid var(--line-2)' };
  return (
    <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
      <b style={{ fontSize: 13 }}>Vacaciones de la plantilla en el curso {datos.etiqueta}</b>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={{ ...th, textAlign: 'left' }}>Trabajador</th><th style={th}>Meses</th><th style={th}>Le tocan</th><th style={th}>Cierres</th>
            <th style={th}>Suyas</th><th style={th}>Pedidas</th><th style={th}>Quedan</th>
          </tr></thead>
          <tbody>
            {datos.trabajadores.map(t => (
              <tr key={t.userId}>
                <td style={{ ...td, textAlign: 'left' }}>
                  {t.nombre}
                  {!t.deAlta && <span style={{ fontSize: 11, color: 'var(--ink-3)' }}> · no está de alta este curso</span>}
                  {t.deAlta && t.proporcional && <span style={{ fontSize: 11, color: 'var(--ink-3)' }}> · proporcional</span>}
                </td>
                <td style={{ ...td, color: 'var(--ink-3)' }}>{String(t.mesesContrato).replace('.', ',')}</td><td style={td}>{t.derecho}</td><td style={td}>{t.centro}</td><td style={td}>{t.propias}</td>
                <td style={{ ...td, color: t.pendientes ? '#b45309' : 'var(--ink-3)' }}>{t.pendientes}</td>
                <td style={{ ...td, fontWeight: 800, color: t.quedan < 0 ? 'var(--orange)' : 'var(--teal)' }}>{t.quedan}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>
        Días naturales, del 1 de septiembre al 31 de agosto: 2,5 por mes trabajado. Los meses que trabaja cada uno, y las
        fechas de alta y baja para la parte proporcional, se ponen en el «Horario» de cada trabajador (Registro del personal).
      </span>
    </div>
  );
}

function VacacionesYFestivos({ showToast, puedeGestionar }) {
  // Por curso escolar (#386): 2026 = curso 2026-27 (septiembre a agosto).
  const [anio, setAnio] = useState(() => { const [y, m] = hoyISO().split('-').map(Number); return m >= 9 ? y : y - 1; });
  const etiquetaCurso = `${anio}-${String((anio + 1) % 100).padStart(2, '0')}`;
  const [cal, setCal] = useState(null);
  const [mias, setMias] = useState(null);
  const [todas, setTodas] = useState([]);
  const [verTodas, setVerTodas] = useState(false);
  const [trabajadores, setTrabajadores] = useState([]);
  const [modal, setModal] = useState(null); // 'pedir' | 'registrar'
  // Un día suelto o un periodo entero (#256): si "hasta" va vacío, es un solo día.
  const [nuevoFestivo, setNuevoFestivo] = useState({ desde: '', hasta: '', nombre: '', tipo: 'local', restaVacaciones: false });
  // Saldo de vacaciones: el mío y, para quien gestiona, el de toda la plantilla.
  const [miSaldo, setMiSaldo] = useState(null);
  const [saldos, setSaldos] = useState(null);

  const cargar = useCallback(async () => {
    const get = (u) => fetch(u, { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    const [c, m, t, w, ms, ss] = await Promise.all([
      get(`/api/fichaje/calendario?curso=${anio}`),
      get('/api/fichaje/ausencias'),
      puedeGestionar ? get(`/api/admin/fichajes/ausencias?estado=${verTodas ? 'todas' : 'pendientes'}`) : null,
      puedeGestionar ? get(`/api/admin/fichajes?desde=${hoyISO()}&hasta=${hoyISO()}`) : null,
      get(`/api/fichaje/vacaciones?curso=${anio}`),
      puedeGestionar ? get(`/api/admin/fichajes/vacaciones?curso=${anio}`) : null,
    ]);
    setCal(c); setMias(m); setMiSaldo(ms); setSaldos(ss);
    if (t) setTodas(t.ausencias || []);
    if (w) setTrabajadores((w.trabajadores || []).filter(x => x.enPlantilla));
  }, [anio, verTodas, puedeGestionar]);
  useEffect(() => { cargar(); }, [cargar]);

  async function añadirFestivo(e) {
    e.preventDefault();
    const { desde, nombre, tipo, restaVacaciones } = nuevoFestivo;
    const hasta = nuevoFestivo.hasta || desde;
    try {
      const d = await enviar('/api/admin/fichajes/festivos', { desde, hasta, nombre, tipo, restaVacaciones });
      // Si el periodo pisa festivos que ya estaban (p. ej. Navidad sobre el 25 de
      // diciembre), se dice: pasan a contar como lo que se acaba de marcar.
      if (d.sustituidos?.length) {
        alert(`Guardado. Dentro del periodo había ${d.sustituidos.length} día${d.sustituidos.length === 1 ? '' : 's'} ya marcado${d.sustituidos.length === 1 ? '' : 's'}, que ahora cuenta${d.sustituidos.length === 1 ? '' : 'n'} como «${nombre}»:\n\n`
          + d.sustituidos.map(x => `· ${fmtDiaCorto(x.fecha)}: ${x.nombre} (${x.tipoNombre})`).join('\n'));
      }
      // Las reservas con bono de esos días se anulan y la clase vuelve al bono (#530).
      if (d.reservasAnuladas?.length) {
        const n = d.reservasAnuladas.length;
        alert(`${n === 1 ? 'Había 1 reserva' : `Había ${n} reservas`} con bono esos días: ${n === 1 ? 'se ha anulado' : 'se han anulado'} y la clase ha vuelto al bono. A la familia le sale el aviso.\n\n`
          + d.reservasAnuladas.map(x => `· ${fmtDiaCorto(x.fecha)}: ${x.alumno}${x.clase ? ` (${x.clase})` : ''}`).join('\n'));
      }
      showToast?.(d.dias > 1 ? `Periodo guardado (${d.dias} días).` : 'Día guardado.');
      setNuevoFestivo({ desde: '', hasta: '', nombre: '', tipo, restaVacaciones });
      cargar();
    } catch (err) { alert(err.message); }
  }
  async function quitarPeriodo(p) {
    const cuando = p.desde === p.hasta ? `el ${fmtDiaCorto(p.desde)}` : `del ${fmtDiaCorto(p.desde)} al ${fmtDiaCorto(p.hasta)} (${p.dias} días)`;
    if (!window.confirm(`¿Quitar «${p.nombre}» ${cuando}?`)) return;
    try {
      await enviar(`/api/admin/fichajes/festivos?desde=${p.desde}&hasta=${p.hasta}`, null, 'DELETE');
      showToast?.('Quitado del calendario.'); cargar();
    } catch (err) { alert(err.message); }
  }

  const titulo = (t) => <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>{t}</h3>;
  const pendientesOtros = todas.filter(a => a.puedoResolver);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {puedeGestionar && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {titulo(<>Vacaciones y ausencias del personal {pendientesOtros.length > 0 && <span style={{ color: '#b45309' }}>· {pendientesOtros.length} por aprobar</span>}</>)}
            <div style={{ flex: 1 }} />
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', cursor: 'pointer' }}>
              <input type="checkbox" checked={verTodas} onChange={e => setVerTodas(e.target.checked)} /> Ver también las pasadas y resueltas
            </label>
            <button className="btn btn-sm btn-primary" onClick={() => setModal('registrar')}><I.Plus /> Registrar ausencia</button>
          </div>
          {todas.length === 0
            ? <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>No hay peticiones pendientes ni ausencias próximas.</p>
            : <ListaAusencias ausencias={todas} mostrarTrabajador onCambio={cargar} showToast={showToast} />}
          {saldos?.trabajadores?.length > 0 && <TablaSaldos datos={saldos} />}
        </div>
      )}

      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {titulo('Mis vacaciones y ausencias')}
          <div style={{ flex: 1 }} />
          <button className="btn btn-sm btn-outline" onClick={() => setModal('pedir')}><I.Plus /> Pedir vacaciones o ausencia</button>
        </div>
        {miSaldo?.deAlta && <SaldoVacaciones s={miSaldo} />}
        {!(mias?.ausencias || []).length
          ? <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>No tienes vacaciones ni ausencias registradas.</p>
          : <ListaAusencias ausencias={mias.ausencias} onCambio={cargar} showToast={showToast} />}
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {titulo('Calendario laboral')}
          <button className="btn btn-sm btn-outline" onClick={() => setAnio(a => a - 1)} aria-label="Curso anterior">‹</button>
          <b style={{ fontSize: 14 }}>Curso {etiquetaCurso}</b>
          <button className="btn btn-sm btn-outline" onClick={() => setAnio(a => a + 1)} aria-label="Curso siguiente">›</button>
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>1 sep {anio} – 31 ago {anio + 1}</span>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.6 }}>
          Los días que cierra el centro. Esos días no se recuerda fichar a nadie, y <b>las familias los ven en su panel</b> como
          días de cierre. Un <b>festivo</b> (nacional, de Andalucía o local) no son vacaciones del personal; las <b>vacaciones del
          centro</b> (Navidad, Semana Santa…) sí, aunque caiga algún festivo por medio.
        </p>
        {puedeGestionar && (
          <form onSubmit={añadirFestivo} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 12, padding: 10 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--ink-2)' }}>
              Desde
              <input type="date" value={nuevoFestivo.desde} required style={{ ...inp, padding: '6px 8px' }}
                onChange={e => setNuevoFestivo(x => ({ ...x, desde: e.target.value, hasta: x.hasta && x.hasta < e.target.value ? '' : x.hasta }))} />
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--ink-2)' }}>
              Hasta
              <input type="date" value={nuevoFestivo.hasta} min={nuevoFestivo.desde || undefined} style={{ ...inp, padding: '6px 8px' }}
                title="Déjalo vacío si es un solo día"
                onChange={e => setNuevoFestivo(x => ({ ...x, hasta: e.target.value }))} />
            </label>
            <input placeholder="Nombre (p. ej. Vacaciones de Navidad)" value={nuevoFestivo.nombre} onChange={e => setNuevoFestivo(x => ({ ...x, nombre: e.target.value }))} required style={{ ...inp, padding: '6px 8px', flex: '1 1 180px' }} />
            <select value={nuevoFestivo.tipo} style={{ ...inp, padding: '6px 8px' }}
              onChange={e => { const tipo = e.target.value; setNuevoFestivo(x => ({ ...x, tipo, restaVacaciones: (cal?.restanPorDefecto || ['vacaciones']).includes(tipo) })); }}>
              {Object.entries(cal?.tipos || {}).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button type="submit" className="btn btn-sm btn-primary">Añadir</button>
            {/* Si esos días se restan de las vacaciones de toda la plantilla o no.
                Por defecto, sí en las vacaciones del centro y no en los festivos. */}
            <label style={{ flexBasis: '100%', display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 700, cursor: 'pointer',
              padding: '6px 10px', borderRadius: 10, background: nuevoFestivo.restaVacaciones ? 'color-mix(in oklab, var(--teal) 10%, transparent)' : 'transparent' }}>
              <input type="checkbox" checked={!!nuevoFestivo.restaVacaciones}
                onChange={e => setNuevoFestivo(x => ({ ...x, restaVacaciones: e.target.checked }))} />
              Restar estos días de las vacaciones de todos los trabajadores
            </label>
            <span style={{ flexBasis: '100%', fontSize: 11, color: 'var(--ink-3)' }}>
              «Hasta» vacío = un solo día. Con fecha de fin se marca el periodo entero de una vez. Si se restan, a cada
              trabajador se le descuentan los días naturales del periodo que caigan mientras está de alta.
            </span>
          </form>
        )}
        {!(cal?.periodos || []).length
          ? <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>No hay días de cierre marcados en el curso {etiquetaCurso}.</p>
          : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
              {cal.periodos.map(p => (
                <div key={p.desde} style={{ display: 'flex', gap: 8, alignItems: 'center', background: 'var(--bg-2)', border: '1px solid var(--line)', borderLeft: `4px solid ${p.vacacionesPersonal ? 'var(--teal)' : 'var(--orange)'}`, borderRadius: 10, padding: '8px 12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, textTransform: 'capitalize' }}>
                      {p.desde === p.hasta ? fmtDiaCorto(p.desde) : `${fmtDiaCorto(p.desde)} – ${fmtDiaCorto(p.hasta)}`}
                      {p.dias > 1 && <span style={{ fontWeight: 600, color: 'var(--ink-3)', textTransform: 'none' }}> · {p.dias} días</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                      {p.nombre} · {p.tipoNombre} · <b style={{ color: p.vacacionesPersonal ? 'var(--teal)' : 'var(--ink-3)' }}>{p.vacacionesPersonal ? 'resta vacaciones a la plantilla' : 'no resta vacaciones'}</b>
                    </div>
                  </div>
                  {puedeGestionar && <button className="icon-btn danger" onClick={() => quitarPeriodo(p)} aria-label="Quitar del calendario"><I.X /></button>}
                </div>
              ))}
            </div>
          )}
      </div>

      {modal && (
        <ModalAusencia tipos={mias?.tipos} trabajadores={modal === 'registrar' ? trabajadores : null}
          onClose={() => setModal(null)} onDone={msg => { setModal(null); showToast?.(msg); cargar(); }} />
      )}
    </div>
  );
}

// Cierre automático (#349): a quién se le ficha la salida sola si se olvida.
function CierreAutomatico({ showToast }) {
  const [c, setC] = useState(null);
  useEffect(() => {
    fetch('/api/admin/fichajes/cierre-automatico', { credentials: 'include', cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(setC).catch(() => {});
  }, []);
  if (!c) return null;
  async function guardar(cambio) {
    const nuevo = { ...c, ...cambio };
    setC(nuevo);
    try { await enviar('/api/admin/fichajes/cierre-automatico', nuevo, 'PUT'); showToast?.('Guardado.'); } catch (err) { alert(err.message); }
  }
  const sel = { padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-3)', fontFamily: 'inherit', fontSize: 13, color: 'var(--ink)' };
  return (
    <div style={{ display: 'grid', gap: 6, background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 16px' }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <b style={{ fontSize: 13 }}>Cerrar sola la jornada al acabar el horario</b>
        <select value={c.modo} onChange={e => guardar({ modo: e.target.value })} style={sel} aria-label="A quién">
          <option value="instructores">A los profes</option>
          <option value="todos">A todo el personal</option>
          <option value="nadie">A nadie</option>
        </select>
        {c.modo !== 'nadie' && (
          <label style={{ fontSize: 13, color: 'var(--ink-2)', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            si a los
            <select value={c.margen} onChange={e => guardar({ margen: Number(e.target.value) })} style={sel}>
              {[15, 30, 60, 120].map(m => <option key={m} value={m}>{m} min</option>)}
            </select>
            de acabar sigue dentro
          </label>
        )}
      </div>
      <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
        Si alguien se olvida de fichar la salida, se le ficha a la hora en que acababa su horario (el de sus clases, en los profes), con el motivo y en la auditoría.
        Si salió más tarde, que pida una corrección. Si entró con su horario ya acabado (horas extra) o un día sin horario, se le cierra al acabar el día sin sumarle horas, y que pida una corrección con la hora a la que salió.
      </span>
    </div>
  );
}

const hhmmMenos = (h, min) => { const [a, b] = h.split(':').map(Number); const t = Math.max(0, a * 60 + b - min); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

// Importar los horarios de las clases: para cada profe, sus clases asignadas
// se convierten en la plantilla de su horario laboral (se puede editar después).
function ModalImportarHorarios({ onClose, onDone }) {
  const [profes, setProfes] = useState(null);
  const [error, setError] = useState(null);
  const [importando, setImportando] = useState(false);
  // Minutos antes de cada tramo (#563): null hasta saber los guardados.
  const [antes, setAntes] = useState(null);
  const [maxAntes, setMaxAntes] = useState(60);
  const antesOk = antes !== null && antes !== '' && Number.isInteger(Number(antes)) && Number(antes) >= 0 && Number(antes) <= maxAntes;
  useEffect(() => {
    if (antes !== null && !antesOk) return;
    let vale = true;
    const t = setTimeout(() => {
      fetch(`/api/admin/fichajes/horarios/desde-clases${antes !== null ? `?antes=${Number(antes)}` : ''}`, { credentials: 'include', cache: 'no-store' })
        .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); if (!vale) return; setProfes(d.profes || []); setError(null); if (antes === null) setAntes(d.antes ?? 0); if (d.maxAntes) setMaxAntes(d.maxAntes); })
        .catch(e => vale && setError(e.message || 'No se pudo cargar.'));
    }, antes === null ? 0 : 350);
    return () => { vale = false; clearTimeout(t); };
  }, [antes]); // eslint-disable-line react-hooks/exhaustive-deps
  async function importar() {
    setImportando(true);
    try {
      const d = await enviar('/api/admin/fichajes/horarios/desde-clases', { antes: Number(antes) });
      onDone?.(`Horarios importados: ${d.cambiados} profe${d.cambiados !== 1 ? 's' : ''} actualizado${d.cambiados !== 1 ? 's' : ''}.`);
    } catch (err) { alert(err.message); } finally { setImportando(false); }
  }
  const DIAS_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const resumen = (dias) => [0, 1, 2, 3, 4, 5, 6].map(d => {
    const t = dias.filter(x => x.dia === d);
    return t.length ? `${DIAS_CORTOS[d]} ${t.map(x => `${x.entrada}–${x.salida}`).join(' y ')}` : null;
  }).filter(Boolean).join(' · ');
  const cambian = (profes || []).filter(p => !p.igual);
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 12, width: 'min(640px, 100%)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Importar horarios de las clases</h3>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
          A cada profe se le pone como horario laboral el de las clases que tiene asignadas (si entre dos clases hay 30 min o menos, cuentan como un mismo bloque).
          Sustituye el horario que tuviera; después se puede editar en «Horario». Es solo el horario previsto: el registro de jornada sigue siendo lo que cada uno ficha.
        </p>
        <label data-min-antes style={{ display: 'grid', gap: 3, fontSize: 13, fontWeight: 700 }}>
          <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            Entrar
            <input type="number" min={0} max={maxAntes} step={5} value={antes ?? ''} disabled={antes === null}
              onChange={e => setAntes(e.target.value === '' ? '' : Number(e.target.value))}
              style={{ width: 70, padding: '5px 8px', borderRadius: 8, border: `1px solid ${antes === null || antesOk ? 'var(--line)' : 'var(--orange)'}`, background: 'var(--bg)', color: 'var(--ink)', font: 'inherit' }} />
            minutos antes de cada tramo
          </span>
          <span style={{ fontSize: 12, fontWeight: 400, color: antes === null || antesOk ? 'var(--ink-3)' : 'var(--orange)' }}>
            {antesOk && Number(antes) === 0
              ? 'Con 0, la entrada es a la hora en que empieza la primera clase de cada tramo. Se recuerda para la próxima vez.'
              : antes === null || antesOk
              ? <>Con {antesOk ? Number(antes) : 10} min, si la primera clase de la tarde es a las 16:30, la entrada es a las {antesOk ? hhmmMenos('16:30', Number(antes)) : '16:20'}. Se recuerda para la próxima vez.</>
              : `Pon entre 0 y ${maxAntes} minutos.`}
          </span>
        </label>
        {!profes && !error && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Calculando...</p>}
        {error && <p style={{ margin: 0, fontSize: 13, color: 'var(--orange)' }}>{error}</p>}
        {profes && profes.length === 0 && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Ningún trabajador tiene clases asignadas en el horario.</p>}
        {(profes || []).map(p => (
          <div key={p.userId} style={{ background: 'var(--bg-3)', borderRadius: 10, padding: '8px 12px', display: 'grid', gap: 3, opacity: p.igual ? 0.6 : 1 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <b style={{ fontSize: 13 }}>{p.nombre}</b>
              <span style={{ fontSize: 11, fontWeight: 700, color: p.igual ? 'var(--ink-3)' : p.teniaHorario ? 'var(--orange)' : 'var(--teal)' }}>
                {p.igual ? 'ya lo tiene así' : p.teniaHorario ? 'se sustituye su horario' : 'horario nuevo'}
              </span>
            </div>
            <div style={{ fontSize: 12 }}>{resumen(p.dias)}</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{p.clases.join(', ')}</div>
            {p.avisos.map((a, i) => <div key={i} style={{ fontSize: 11, color: '#b45309' }}>⚠ {a}</div>)}
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={importar} disabled={importando || !cambian.length || !antesOk}>
            {importando ? 'Importando...' : cambian.length ? `Importar (${cambian.length})` : 'Nada que cambiar'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Resúmenes mensuales de horas del personal a tiempo parcial (ticket #252): se
// generan solos el día 1; aquí se ve si se enviaron y si cada uno lo confirmó.
function ResumenesGestion({ showToast }) {
  const [mes, setMes] = useState(moverMes(hoyISO().slice(0, 7), -1));
  const [d, setD] = useState(null);
  const [generando, setGenerando] = useState(false);
  const cargar = useCallback(async () => {
    const r = await fetch(`/api/admin/fichajes/resumenes?mes=${mes}`, { credentials: 'include', cache: 'no-store' });
    setD(r.ok ? await r.json() : { resumenes: [], sinResumen: [] });
  }, [mes]);
  useEffect(() => { cargar(); }, [cargar]);

  async function generar() {
    if (!window.confirm(`¿Generar los resúmenes de ${nombreMes(mes)} del personal a tiempo parcial? Si alguno ya existe y el mes no ha cambiado, no se duplica; si ha cambiado, se crea una versión nueva y se le envía.`)) return;
    setGenerando(true);
    try {
      const r = await enviar('/api/admin/fichajes/resumenes/generar', { mes });
      const nuevos = r.resultado.filter(x => x.nuevo).length;
      const errores = r.resultado.filter(x => x.error);
      showToast?.(`${nuevos} resumen${nuevos !== 1 ? 'es' : ''} nuevo${nuevos !== 1 ? 's' : ''}.${errores.length ? ` ${errores.length} con problemas: ${errores[0].error}` : ''}`);
      cargar();
    } catch (err) { alert(err.message); } finally { setGenerando(false); }
  }
  async function reenviar(r) {
    try { await enviar(`/api/admin/fichajes/resumenes/${r.id}/enviar`); showToast?.('Resumen enviado.'); cargar(); }
    catch (err) { alert(err.message); }
  }

  const futuro = mes >= hoyISO().slice(0, 7);
  return (
    <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 14, padding: 14, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 14 }}>Resúmenes mensuales (tiempo parcial)</b>
        <button className="btn btn-sm btn-outline" onClick={() => setMes(m => moverMes(m, -1))} aria-label="Mes anterior">‹</button>
        <span style={{ fontSize: 13, fontWeight: 700, minWidth: 130, textAlign: 'center', textTransform: 'capitalize' }}>{nombreMes(mes)}</span>
        <button className="btn btn-sm btn-outline" onClick={() => setMes(m => moverMes(m, 1))} disabled={futuro} aria-label="Mes siguiente">›</button>
        <div style={{ flex: 1 }} />
        <button className="btn btn-sm btn-primary" onClick={generar} disabled={generando || futuro}>{generando ? 'Generando...' : 'Generar y enviar'}</button>
      </div>
      {futuro && <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>El resumen se genera cuando el mes ha terminado.</span>}
      {d && d.resumenes.length === 0 && d.sinResumen.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>Nadie tiene jornada a tiempo parcial con horas indicadas. Se indica en el «Horario» de cada trabajador.</span>
      )}
      {d?.resumenes.map(r => (
        <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px', background: 'var(--bg-3)', borderRadius: 10, opacity: r.ultima ? 1 : 0.6 }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <b style={{ fontSize: 13 }}>{r.trabajador}</b>
            <span style={{ fontSize: 11, color: 'var(--ink-3)' }}> · v{r.version}{!r.ultima ? ' (sustituida)' : ''}</span>
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{horas(r.ordinarias)} ordinarias · {horas(r.complementarias)} complementarias · {horas(r.trabajadas)} total</div>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: r.enviadoAt ? 'var(--ink-2)' : 'var(--orange)' }}>
            {r.enviadoAt ? `Enviado ${fmtFechaHora(r.enviadoAt)}` : 'Sin enviar'}
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: r.confirmadoAt ? 'var(--teal)' : '#b45309' }}>
            {r.confirmadoAt ? `✓ Confirmado ${fmtFechaHora(r.confirmadoAt)}` : 'Sin confirmar'}
          </span>
          {r.ultima && !r.confirmadoAt && <button className="btn btn-sm btn-outline" onClick={() => reenviar(r)}>{r.enviadoAt ? 'Reenviar' : 'Enviar'}</button>}
          <a className="btn btn-sm btn-outline" href={`/api/fichaje/resumenes/${r.id}/pdf`} target="_blank" rel="noopener noreferrer"><I.Download /> PDF</a>
        </div>
      ))}
      {d?.sinResumen.length > 0 && !futuro && (
        <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Sin resumen de este mes: {d.sinResumen.map(x => x.nombre).join(', ')}.</span>
      )}
    </div>
  );
}

// Resultado de la comprobación de integridad del registro.
function ModalIntegridad({ onClose }) {
  const [v, setV] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetch('/api/admin/fichajes/integridad', { credentials: 'include', cache: 'no-store' })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setV(d); })
      .catch(e => setError(e.message || 'No se pudo comprobar.'));
  }, []);
  const lista = (titulo, items, fmt) => items?.length > 0 && (
    <div style={{ fontSize: 12 }}>
      <b>{titulo}</b>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{items.map((x, i) => <li key={i}>{fmt(x)}</li>)}</ul>
    </div>
  );
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 12, width: 'min(520px, 100%)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Integridad del registro de jornada</h3>
        {!v && !error && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Comprobando toda la cadena...</p>}
        {error && <p style={{ margin: 0, fontSize: 13, color: 'var(--orange)' }}>{error}</p>}
        {v && (
          <>
            <div style={{ padding: '10px 14px', borderRadius: 12, fontWeight: 800, fontSize: 14,
              color: v.ok ? 'var(--teal)' : 'var(--orange)', background: `color-mix(in oklab, ${v.ok ? 'var(--teal)' : 'var(--orange)'} 10%, var(--bg-2))` }}>
              {v.ok ? '✓ Íntegro: nada se ha modificado ni borrado.' : '⚠ Se han encontrado diferencias.'}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
              {v.eventos} apuntes en la cadena de auditoría · {v.fichajes} fichajes · {v.anulaciones} anulaciones. Cada apunte lleva una huella SHA-256 que incluye la del anterior: si alguien cambiara o borrara algo directamente en la base de datos, se detectaría aquí.
            </p>
            {lista('Apuntes de la cadena alterados', v.roturas, x => `Nº ${x.id} (${x.evento}): ${x.motivo}`)}
            {lista('Fichajes cambiados respecto a su apunte original', v.alterados, x => `Fichaje nº ${x.id}: ${x.campos.join(', ')}`)}
            {lista('Registros sin apunte en la auditoría', v.sinTraza, x => `${x.tipo} nº ${x.id}`)}
            {lista('Registros que han desaparecido', v.desaparecidos, x => `${x.tipo} nº ${x.id}`)}
            {lista('Protecciones de la base de datos desactivadas', v.faltanProtecciones, x => x)}
            <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>Huella actual: <code style={{ wordBreak: 'break-all' }}>{v.cabeza || '—'}</code></div>
          </>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-outline" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

// ── Gestión del personal (secretaría / dirección) ────────────────────────────
function GestionFichajes({ showToast }) {
  const inicioMes = (atras = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - atras, 1).toLocaleDateString('en-CA'); };
  const finMes = (atras = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - atras + 1, 0).toLocaleDateString('en-CA'); };
  // Las dos primeras semanas del mes se ve también el anterior (#634): es cuando
  // se corrigen las jornadas que se quedaron mal (nada se cierra al acabar el mes).
  const [desde, setDesde] = useState(() => inicioMes(new Date().getDate() <= 15 ? 1 : 0));
  const [hasta, setHasta] = useState(hoyISO());
  const [data, setData] = useState(null);
  const [sols, setSols] = useState([]);
  const [verTodas, setVerTodas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState(null);
  const [modal, setModal] = useState(null);     // { destino, apunte? }
  const [horario, setHorario] = useState(null); // { userId, nombre, contrato:{jornada,horasSemana}, dias:[{dia,trabaja,manana,m:{},tarde,t:{}}] }
  const [verInactivos, setVerInactivos] = useState(false);
  const [jornada, setJornada] = useState(null); // { destino, d } (#409)
  const [integridad, setIntegridad] = useState(false);
  const [importar, setImportar] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const p = new URLSearchParams();
      if (desde) p.set('desde', desde);
      if (hasta) p.set('hasta', hasta);
      const [r, s] = await Promise.all([
        fetch(`/api/admin/fichajes?${p}`, { credentials: 'include', cache: 'no-store' }),
        fetch(`/api/admin/fichajes/solicitudes?estado=${verTodas ? 'todas' : 'pendientes'}`, { credentials: 'include', cache: 'no-store' }),
      ]);
      if (r.ok) setData(await r.json());
      if (s.ok) setSols((await s.json()).solicitudes || []);
    } catch { /* noop */ } finally { setCargando(false); }
  }, [desde, hasta, verTodas]);
  useEffect(() => { cargar(); }, [cargar]);

  const exportUrl = () => {
    const p = new URLSearchParams();
    if (desde) p.set('desde', desde); if (hasta) p.set('hasta', hasta);
    return `/api/admin/fichajes/export.csv?${p}`;
  };

  async function abrirHorario(t) {
    const r = await fetch(`/api/admin/fichajes/horario/${t.userId}`, { credentials: 'include', cache: 'no-store' });
    const d = await r.json().catch(() => ({ dias: [] }));
    // El servidor guarda el primer y el segundo turno del día (#404). Con dos,
    // son mañana y tarde; con uno solo, es de tarde si empieza a las 14:00 o más.
    const vacio = { entrada: '', salida: '' };
    const dias = [0, 1, 2, 3, 4, 5, 6].map(dia => {
      const suyos = (d.dias || []).filter(x => x.dia === dia).sort((a, b) => Number(a.tramo || 1) - Number(b.tramo || 1))
        .map(x => ({ entrada: x.entrada || '', salida: x.salida || '' }));
      const [m, t] = suyos.length >= 2 ? suyos : suyos.length === 1 ? (suyos[0].entrada >= '14:00' ? [null, suyos[0]] : [suyos[0], null]) : [null, null];
      return { dia, trabaja: !!(m || t), manana: !!m, m: m || vacio, tarde: !!t, t: t || vacio };
    });
    const hoy = new Date();
    const hoyIso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    setHorario({
      userId: t.userId, nombre: t.nombre, dias,
      // Lo de antes, para saber si cambian la jornada o las horas (y pedir desde cuándo).
      original: { jornada: d.contrato?.jornada || 'completa', horasSemana: d.contrato?.horasSemana ?? null },
      historial: d.historial || [],
      contrato: {
        desde: hoyIso,
        jornada: d.contrato?.jornada || 'completa', horasSemana: d.contrato?.horasSemana == null ? '' : String(d.contrato.horasSemana),
        // Se edita en meses trabajados (2,5 días por mes, #386); se guarda en días.
        vacacionesMeses: d.contrato?.vacacionesDias == null ? '10' : String(Math.round(d.contrato.vacacionesDias / 2.5 * 10) / 10),
        fechaAlta: d.contrato?.fechaAlta || '', fechaBaja: d.contrato?.fechaBaja || '',
      },
    });
  }
  const setDia = (i, cambio) => setHorario(h => ({ ...h, dias: h.dias.map((x, j) => {
    if (j !== i) return x;
    const n = { ...x, ...cambio };
    // Al marcar un día sin turnos, empieza con el de tarde.
    if (n.trabaja && !n.manana && !n.tarde) n.tarde = true;
    return n;
  }) }));
  async function guardarHorario(e) {
    e.preventDefault();
    const dias = [];
    for (const d of horario.dias) {
      if (!d.trabaja) continue;
      // Primer turno el que empieza antes (tramo 1) y, si hay otro, el segundo.
      [d.manana && d.m, d.tarde && d.t].filter(x => x && x.entrada && x.salida)
        .sort((a, b) => a.entrada.localeCompare(b.entrada))
        .forEach((x, k) => dias.push({ dia: d.dia, tramo: k + 1, entrada: x.entrada, salida: x.salida }));
    }
    try {
      // Los meses trabajados se guardan como días: 2,5 por mes, redondeando a su favor (#386).
      const meses = Number(String(horario.contrato.vacacionesMeses ?? '').replace(',', '.'));
      const contrato = { ...horario.contrato, vacacionesDias: String(horario.contrato.vacacionesMeses ?? '').trim() === '' ? '' : Math.ceil(meses * 2.5 - 1e-9) };
      await enviar(`/api/admin/fichajes/horario/${horario.userId}`, { dias, contrato }, 'PUT');
      showToast?.('Horario y jornada guardados.'); setHorario(null); cargar();
    } catch (err) { alert(err.message); }
  }

  const pendientes = sols.filter(s => s.estado === 'pendiente');

  // Personal que no ficha (#403): fuera de la lista, con su registro intacto.
  async function marcarInactivo(t, inactivo) {
    if (inactivo && !window.confirm(`¿Marcar a ${t.nombre} como inactivo en Fichajes?\n\nDejará de salir en esta lista y en las vacaciones, y no se le recordará fichar. Lo que haya fichado se conserva, y se puede volver a activar cuando quieras.`)) return;
    try {
      await enviar(`/api/admin/fichajes/inactivo/${t.userId}`, { inactivo }, 'PUT');
      showToast?.(inactivo ? `${t.nombre} ya no sale en Fichajes.` : `${t.nombre} vuelve a salir en Fichajes.`);
      cargar();
    } catch (err) { alert(err.message); }
  }
  const todos = data?.trabajadores || [];
  const activos = todos.filter(t => !t.inactivo), inactivos = todos.filter(t => t.inactivo);

  const fila = (t) => (
    <div key={t.userId} style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 16px', cursor: 'pointer', flexWrap: 'wrap' }}
        onClick={() => setAbierto(abierto === t.userId ? null : t.userId)}>
        <div style={{ flex: '1 1 200px', minWidth: 0, opacity: t.inactivo ? .65 : 1 }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>{t.nombre}
            {t.estado === 'dentro' && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 800, color: 'var(--teal)' }}>● trabajando</span>}
            {t.estado === 'pausa' && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 800, color: '#b45309' }}>● en pausa</span>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
            {t.enPlantilla ? (t.rol || 'Personal') : <span style={{ color: 'var(--orange)', fontWeight: 700 }}>Ya no está en el club (se conserva su registro)</span>}
            {t.jornada && ` · ${textoJornada(t.jornada, t.horasSemana)}`}
          </div>
        </div>
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--teal)' }}>{hms(t.totalSeg)}</span>
        <a className="btn btn-sm btn-outline" onClick={e => e.stopPropagation()} target="_blank" rel="noopener noreferrer"
          href={`/api/admin/fichajes/informe.pdf?persona=${t.userId}&desde=${desde || ''}&hasta=${hasta || ''}`}><I.Download /> PDF</a>
        {t.enPlantilla && <button className="btn btn-sm btn-outline" onClick={e => { e.stopPropagation(); abrirHorario(t); }}>Horario</button>}
        <button className="btn btn-sm btn-outline" onClick={e => { e.stopPropagation(); setModal({ destino: t }); }}>Añadir fichaje</button>
        {t.inactivo
          ? <button className="btn btn-sm btn-outline" onClick={e => { e.stopPropagation(); marcarInactivo(t, false); }}>Volver a activar</button>
          : <button className="btn btn-sm btn-ghost" style={{ padding: '7px 9px', color: 'var(--ink-3)', lineHeight: 0 }} onClick={e => { e.stopPropagation(); marcarInactivo(t, true); }}
              title="Marcar como inactivo: no ficha, deja de salir aquí y no se le recuerda fichar" aria-label={`Marcar a ${t.nombre} como inactivo`}><I.EyeOff /></button>}
        <I.Chevron style={{ transform: abierto === t.userId ? 'rotate(180deg)' : 'none', transition: 'transform .15s', color: 'var(--ink-3)' }} />
      </div>
      {abierto === t.userId && (
        <div style={{ borderTop: '1px solid var(--line)', padding: 14, display: 'grid', gap: 8 }}>
          <ComputoMes persona={t.userId} fondo="var(--bg-3)" />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)', flex: '1 1 260px' }}>Pulsa un fichaje para proponer que se cambie o se anule, o «Corregir jornada» para todo el día de una vez. El trabajador tendrá que aprobarlo.</p>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => setJornada({ destino: t, d: null })}
              title="Entrada, pausas y salida de un día que no fichó, de una vez">+ Añadir jornada</button>
          </div>
          {t.dias.length === 0 && <p style={{ margin: 0, color: 'var(--ink-3)', fontSize: 13 }}>Sin fichajes en este periodo.</p>}
          {t.dias.map(d => <DiaRegistro key={d.dia} d={d} fondo="var(--bg-3)" onCorregir={a => setModal({ destino: t, apunte: a })} onCorregirJornada={dd => setJornada({ destino: t, d: dd })} />)}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {/* Solicitudes de corrección */}
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>
            Correcciones {pendientes.length > 0 && <span style={{ color: '#b45309' }}>· {pendientes.length} pendiente{pendientes.length !== 1 ? 's' : ''}</span>}
          </h3>
          <div style={{ flex: 1 }} />
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={verTodas} onChange={e => setVerTodas(e.target.checked)} /> Ver también las resueltas
          </label>
        </div>
        {sols.length === 0
          ? <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>{verTodas ? 'No hay solicitudes de corrección.' : 'No hay correcciones pendientes.'}</p>
          : <ListaSolicitudes solicitudes={sols} mostrarTrabajador onCambio={cargar} showToast={showToast} />}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 16px' }}>
        <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-2)' }}>Desde</label>
        <input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-3)', fontFamily: 'inherit' }} />
        <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-2)' }}>Hasta</label>
        <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-3)', fontFamily: 'inherit' }} />
        {/* Atajos (#634): el registro de cualquier mes se puede corregir, también los pasados. */}
        <span style={{ display: 'flex', gap: 4 }} data-periodo-fichajes>
          {[['Este mes', inicioMes(0), hoyISO()], ['Mes pasado', inicioMes(1), finMes(1)]].map(([t, d, h]) => (
            <button key={t} type="button" className={`filter-pill ${desde === d && hasta === h ? 'is-active' : ''}`} onClick={() => { setDesde(d); setHasta(h); }}>{t}</button>
          ))}
        </span>
        <div style={{ flex: 1 }} />
        <button className="btn btn-sm btn-outline" onClick={() => setImportar(true)} title="Pone a cada profe el horario de sus clases como plantilla">Importar horarios de las clases</button>
        <button className="btn btn-sm btn-outline" onClick={() => setIntegridad(true)}>Comprobar integridad</button>
        <a className="btn btn-sm btn-outline" href={exportUrl()} target="_blank" rel="noopener noreferrer"><I.Download /> Exportar CSV (Excel)</a>
      </div>

      <CierreAutomatico showToast={showToast} />

      <ResumenesGestion showToast={showToast} />

      {cargando && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Cargando...</p>}
      {!cargando && activos.length === 0 && (
        <div style={{ padding: 24, textAlign: 'center', background: 'var(--bg-2)', border: '1px dashed var(--line)', borderRadius: 14, color: 'var(--ink-3)', fontSize: 14 }}>No hay personal para mostrar.</div>
      )}

      {activos.map(t => fila(t))}

      {inactivos.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          <button type="button" onClick={() => setVerInactivos(v => !v)} aria-expanded={verInactivos}
            style={{ justifySelf: 'start', background: 'none', border: 0, padding: 0, font: 'inherit', fontSize: 13, fontWeight: 700, color: 'var(--ink-3)', cursor: 'pointer', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <I.Chevron width={14} height={14} style={{ transform: verInactivos ? 'none' : 'rotate(-90deg)', transition: 'transform .15s' }} />
            Inactivos en Fichajes ({inactivos.length})
          </button>
          {verInactivos && inactivos.map(t => fila(t))}
        </div>
      )}

      {modal && (
        <ModalSolicitud destino={modal.destino} apunte={modal.apunte} esEmpresa onClose={() => setModal(null)}
          onDone={msg => { setModal(null); showToast?.(msg); cargar(); }} />
      )}

      {jornada && (
        <ModalJornada destino={jornada.destino} d={jornada.d} onClose={() => setJornada(null)}
          onDone={msg => { setJornada(null); showToast?.(msg); cargar(); }} />
      )}
      {integridad && <ModalIntegridad onClose={() => setIntegridad(false)} />}
      {importar && <ModalImportarHorarios onClose={() => setImportar(false)} onDone={msg => { setImportar(false); showToast?.(msg); cargar(); }} />}

      {/* Horario laboral: mañana y, si hace falta, tarde. Base de los recordatorios. */}
      {horario && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 16 }} onClick={() => setHorario(null)}>
          <form onClick={e => e.stopPropagation()} onSubmit={guardarHorario}
            style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 20, display: 'grid', gap: 10, width: 'min(560px, 100%)', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Horario laboral · {horario.nombre}</h3>
            <div style={{ display: 'grid', gap: 8, padding: '10px 12px', background: 'var(--bg-3)', borderRadius: 12 }}>
              <b style={{ fontSize: 13 }}>Jornada contratada</b>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {[['completa', 'Completa'], ['parcial', 'Tiempo parcial']].map(([v, l]) => (
                  <button key={v} type="button" className={`filter-pill ${horario.contrato.jornada === v ? 'is-active' : ''}`}
                    onClick={() => setHorario(h => ({ ...h, contrato: { ...h.contrato, jornada: v } }))}>{l}</button>
                ))}
                {/* En horas y minutos (no «11,5»): se guarda igual, en horas con decimales. */}
                {(() => {
                  const hs = horario.contrato.horasSemana === '' ? null : Number(horario.contrato.horasSemana);
                  const total = hs == null || !Number.isFinite(hs) ? null : Math.round(hs * 60);
                  const hh = total == null ? '' : String(Math.floor(total / 60)), mm = total == null ? '' : String(total % 60);
                  const poner = (h, m) => setHorario(x => ({ ...x, contrato: { ...x.contrato,
                    horasSemana: h === '' && m === '' ? '' : String((Number(h) || 0) + Math.min(59, Number(m) || 0) / 60) } }));
                  return (
                    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--ink-3)' }}>
                      <input type="number" min="0" max="60" step="1" placeholder="h" aria-label="Horas a la semana" value={hh}
                        required={horario.contrato.jornada === 'parcial'} onChange={e => poner(e.target.value, mm)}
                        style={{ ...inp, padding: '6px 8px', width: 64 }} />
                      h
                      <input type="number" min="0" max="59" step="1" placeholder="min" aria-label="Minutos a la semana" value={mm === '' ? '' : mm}
                        onChange={e => poner(hh, e.target.value)} style={{ ...inp, padding: '6px 8px', width: 64 }} />
                      min a la semana
                    </span>
                  );
                })()}
              </div>
              {(() => {
                const o = horario.original, c = horario.contrato;
                const hs = c.horasSemana === '' ? null : Math.round(Number(c.horasSemana) * 100) / 100;
                const cambia = o.jornada !== c.jornada || (o.horasSemana == null ? null : Number(o.horasSemana)) !== hs;
                return cambia && o.horasSemana != null ? (
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-2)' }}>
                    <b>Desde</b>
                    <input type="date" required value={c.desde} onChange={e => { const v = e.target.value; setHorario(h => ({ ...h, contrato: { ...h.contrato, desde: v } })); }}
                      style={{ ...inp, padding: '6px 8px' }} />
                    <span style={{ color: 'var(--ink-3)' }}>Los días de antes se siguen contando con lo que tenía.</span>
                  </label>
                ) : null;
              })()}
              {horario.historial.length > 0 && (
                <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                  <b>Historial:</b> {horario.historial.map(t => `${t.jornada === 'parcial' ? 'parcial' : 'completa'}${t.horasSemana != null ? `, ${horas(t.horasSemana)}` : ''} desde el ${t.desde.split('-').reverse().join('/')}`).join(' · ')}
                </span>
              )}
              <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                Con las horas contratadas se calculan cada mes las horas ordinarias y las complementarias. A tiempo parcial, el día 1 se le genera y envía su resumen del mes anterior para que confirme que lo ha recibido.
              </span>
            </div>
            {/* Vacaciones: días naturales al año y fechas de alta y baja. */}
            <div style={{ display: 'grid', gap: 8, padding: '10px 12px', background: 'var(--bg-3)', borderRadius: 12 }}>
              <b style={{ fontSize: 13 }}>Vacaciones</b>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-2)' }}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="number" min="0" max="12" step="0.5" value={horario.contrato.vacacionesMeses}
                    onChange={e => { const v = e.target.value; setHorario(h => ({ ...h, contrato: { ...h.contrato, vacacionesMeses: v } })); }}
                    style={{ ...inp, padding: '6px 8px', width: 70 }} />
                  meses que trabaja al año
                  <b style={{ color: 'var(--ink)' }}>= {Math.ceil((Number(String(horario.contrato.vacacionesMeses).replace(',', '.')) || 0) * 2.5 - 1e-9)} días de vacaciones</b>
                  <span style={{ color: 'var(--ink-3)' }}>(2,5 por mes)</span>
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  Alta
                  <input type="date" value={horario.contrato.fechaAlta}
                    onChange={e => { const v = e.target.value; setHorario(h => ({ ...h, contrato: { ...h.contrato, fechaAlta: v } })); }}
                    style={{ ...inp, padding: '6px 8px' }} />
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  Baja
                  <input type="date" value={horario.contrato.fechaBaja} min={horario.contrato.fechaAlta || undefined}
                    onChange={e => { const v = e.target.value; setHorario(h => ({ ...h, contrato: { ...h.contrato, fechaBaja: v } })); }}
                    style={{ ...inp, padding: '6px 8px' }} />
                </label>
              </div>
              <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                30 es el mínimo legal. Si entra o sale a mitad de año, le toca la parte proporcional a los días de alta
                (redondeando a su favor). Sin fecha de alta se entiende que está todo el año.
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>Marca los días que trabaja: cada día empieza con el turno de tarde. Si también trabaja por la mañana, o solo por la mañana, añade el turno de mañana (y quita el de tarde si no lo tiene). Con esto se le recuerda por correo y en la app que fiche.</p>
            {horario.dias.map((d, i) => {
              const turnos = [
                d.manana && { k: 'm', nombre: 'Mañana', v: d.m, quitar: { manana: false, m: { entrada: '', salida: '' } } },
                d.tarde && { k: 't', nombre: 'Tarde', v: d.t, quitar: { tarde: false, t: { entrada: '', salida: '' } } },
              ].filter(Boolean);
              const turno = (x, primero) => (
                <div key={x.k} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', paddingLeft: primero ? 0 : 118 }}>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)', width: 52 }}>{x.nombre}</span>
                  <input type="time" value={x.v.entrada} required aria-label={`${DIAS_SEMANA[d.dia]}, ${x.nombre.toLowerCase()}: entrada`}
                    onChange={e => setDia(i, { [x.k]: { ...x.v, entrada: e.target.value } })} style={{ ...inp, padding: '6px 8px' }} />
                  <span style={{ color: 'var(--ink-3)' }}>–</span>
                  <input type="time" value={x.v.salida} required aria-label={`${DIAS_SEMANA[d.dia]}, ${x.nombre.toLowerCase()}: salida`}
                    onChange={e => setDia(i, { [x.k]: { ...x.v, salida: e.target.value } })} style={{ ...inp, padding: '6px 8px' }} />
                  {turnos.length > 1 && (
                    <button type="button" className="icon-btn danger" onClick={() => setDia(i, x.quitar)} aria-label={`Quitar el turno de ${x.nombre.toLowerCase()}`}><I.X /></button>
                  )}
                  {primero && !d.manana && <button type="button" className="btn btn-sm btn-outline" style={{ fontSize: 11 }} onClick={() => setDia(i, { manana: true })}>+ Mañana</button>}
                  {primero && !d.tarde && <button type="button" className="btn btn-sm btn-outline" style={{ fontSize: 11 }} onClick={() => setDia(i, { tarde: true })}>+ Tarde</button>}
                </div>
              );
              return (
                <div key={d.dia} style={{ display: 'grid', gap: 6, paddingBottom: 8, borderBottom: '1px solid var(--line-2)' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', width: 110, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                      <input type="checkbox" checked={d.trabaja} onChange={e => setDia(i, { trabaja: e.target.checked })} />
                      {DIAS_SEMANA[d.dia]}
                    </label>
                    {d.trabaja && turnos[0] && turno(turnos[0], true)}
                  </div>
                  {d.trabaja && turnos.slice(1).map(x => turno(x, false))}
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="button" className="btn btn-outline" onClick={() => setHorario(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const inp = { fontFamily: 'inherit', fontSize: 14, padding: '9px 11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--ink)' };
