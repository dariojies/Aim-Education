import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { I } from './Icons.jsx';
import { imprimirTicketRecibo } from '../ticket-recibo.js';

// Facturación › Club deportivo: lo que se cobra para el club (exámenes,
// federación, torneos…), aparte de Aim. Pendiente (poner cargos y cobrarlos en
// el mostrador con el datáfono del club), Cobros (la contabilidad del club) y
// Ajustes (sus datos para el recibo). Ver club-deportivo.js.

const eur = (n) => `${(Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const MEDIOS = [['tarjeta', 'Datáfono del club'], ['efectivo', 'Efectivo'], ['bizum', 'Bizum'], ['transferencia', 'Transferencia']];
const NOMBRE_MEDIO = { web: 'Por internet', tarjeta: 'Datáfono del club', efectivo: 'Efectivo', bizum: 'Bizum', transferencia: 'Transferencia' };
const fecha = (f) => new Date(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' });
const mesLargo = (ym) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

async function api(url, opciones = {}) {
  const r = await fetch(url, { credentials: 'include', cache: 'no-store', ...opciones, headers: { 'Content-Type': 'application/json', ...(opciones.headers || {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'No se ha podido hacer.');
  return d;
}

const tarjeta = { background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 14px' };
const campo = { fontFamily: 'inherit', fontSize: 14, padding: '9px 11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-2)', width: '100%', boxSizing: 'border-box' };

export default function AdminClub({ showToast }) {
  const [pestana, setPestana] = useState('pendiente');
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  const [desde, setDesde] = useState(`${hoy.slice(0, 4)}-01-01`);
  const [hasta, setHasta] = useState(hoy);
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(() => {
    api(`/api/admin/club?desde=${desde}&hasta=${hasta}`).then(x => { setD(x); setError(''); }).catch(e => setError(e.message));
  }, [desde, hasta]);
  useEffect(() => { cargar(); }, [cargar]);

  if (error && !d) return <div className="panel"><p style={{ color: 'var(--orange)', fontWeight: 700 }}>{error}</p></div>;
  if (!d) return <div className="panel"><p className="sub">Cargando…</p></div>;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="panel" style={{ margin: 0 }}>
        <h2 style={{ marginBottom: 4 }}><I.Trophy /> {d.club.nombre}</h2>
        <p className="sub" style={{ margin: 0 }}>
          Exámenes, federación, torneos… Lo marcado como «Club deportivo» en Precios o en Eventos se cobra aquí, aparte de Aim:
          sin factura de Aim, con el recibo del club. Las familias lo pagan por internet en <b>{d.urlClub.replace(/^https?:\/\//, '')}</b> o en el mostrador con el datáfono del club.
        </p>
        {!d.tpv.abierto && (
          <p style={{ margin: '10px 0 0', padding: '9px 12px', borderRadius: 10, fontSize: 13, background: 'color-mix(in oklab, var(--orange) 10%, var(--bg-2))', border: '1px solid color-mix(in oklab, var(--orange) 30%, transparent)' }}>
            <b>El pago por internet del club está apagado</b>: faltan en Heroku los datos del TPV virtual del club (REDSYS_CLUB_COMERCIO, REDSYS_CLUB_TERMINAL, REDSYS_CLUB_CLAVE y REDSYS_CLUB_ENTORNO=real). Mientras tanto, las familias ven lo pendiente y se cobra en el mostrador.
          </p>
        )}
        {d.tpv.abierto && d.tpv.entorno !== 'real' && (
          <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--orange)', fontWeight: 700 }}>El TPV del club está en modo de pruebas: no se cobra dinero de verdad.</p>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          {[['pendiente', `Pendiente (${d.pendientes.length})`], ['cobros', 'Cobros'], ['ajustes', 'Datos del club']].map(([id, txt]) => (
            <button key={id} type="button" className={`btn btn-sm ${pestana === id ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPestana(id)}>{txt}</button>
          ))}
        </div>
      </div>
      {pestana === 'pendiente' && <Pendiente d={d} recargar={cargar} showToast={showToast} />}
      {pestana === 'cobros' && <Cobros d={d} desde={desde} hasta={hasta} setDesde={setDesde} setHasta={setHasta} recargar={cargar} showToast={showToast} />}
      {pestana === 'ajustes' && <Ajustes d={d} recargar={cargar} showToast={showToast} />}
    </div>
  );
}

// ── Pendiente: poner cargos y cobrarlos en el mostrador ──
function Pendiente({ d, recargar, showToast }) {
  const [buscar, setBuscar] = useState('');
  const [sel, setSel] = useState(new Set());
  const [medio, setMedio] = useState('tarjeta');
  const [cobrando, setCobrando] = useState(null);
  const grupos = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const m = new Map();
    for (const l of d.pendientes) {
      if (q && !`${l.alumno} ${l.descripcion}`.toLowerCase().includes(q)) continue;
      if (!m.has(l.clienteId)) m.set(l.clienteId, { alumno: l.alumno, lineas: [] });
      m.get(l.clienteId).lineas.push(l);
    }
    return [...m.entries()];
  }, [d.pendientes, buscar]);

  async function cobrar(clienteId, lineas) {
    const ids = lineas.filter(l => sel.has(l.cargoId)).map(l => l.cargoId);
    if (!ids.length) return;
    const total = lineas.filter(l => sel.has(l.cargoId)).reduce((s, l) => s + l.total, 0);
    if (!window.confirm(`¿Cobrar ${eur(total)} con ${NOMBRE_MEDIO[medio].toLowerCase()}?`)) return;
    setCobrando(clienteId);
    try {
      const r = await api('/api/admin/club/cobrar', { method: 'POST', body: JSON.stringify({ cargoIds: ids, medio }) });
      showToast?.(`Cobrado: recibo ${r.numero}.`);
      if (r.ticket) imprimirTicketRecibo(r.ticket);
      setSel(new Set());
      recargar();
    } catch (e) { alert(e.message); }
    finally { setCobrando(null); }
  }
  async function quitar(l) {
    if (!window.confirm(`¿Quitar «${l.descripcion}» de ${l.alumno}? Se borra el cargo pendiente.`)) return;
    try { await api(`/api/admin/club/cargos/${l.cargoId}`, { method: 'DELETE' }); recargar(); } catch (e) { alert(e.message); }
  }

  return (
    <>
      <PonerCargos d={d} recargar={recargar} showToast={showToast} />
      <div className="panel" style={{ margin: 0 }}>
        <h2 style={{ marginBottom: 4 }}>Pendiente de pago · {eur(d.totalPendiente)}</h2>
        <p className="sub" style={{ marginTop: 0 }}>Marca lo que paga cada alumno y cóbralo con el datáfono del club (o en efectivo). Sale el recibo del club en la impresora de tickets.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input style={{ ...campo, flex: '1 1 220px', width: 'auto' }} placeholder="Buscar alumno o concepto" value={buscar} onChange={e => setBuscar(e.target.value)} />
          <select style={{ ...campo, flex: '0 1 220px', width: 'auto' }} value={medio} onChange={e => setMedio(e.target.value)} aria-label="Cómo paga">
            {MEDIOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        {!grupos.length && <p className="sub">No hay nada pendiente{buscar ? ' con esa búsqueda' : ''}.</p>}
        <div style={{ display: 'grid', gap: 10 }}>
          {grupos.map(([clienteId, g]) => {
            const marcadas = g.lineas.filter(l => sel.has(l.cargoId));
            return (
              <div key={clienteId} style={tarjeta}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 15 }}>{g.alumno}</b>
                  <button type="button" className="btn btn-primary btn-sm" disabled={!marcadas.length || cobrando === clienteId} onClick={() => cobrar(clienteId, g.lineas)}>
                    {cobrando === clienteId ? 'Cobrando…' : marcadas.length ? `Cobrar ${eur(marcadas.reduce((s, l) => s + l.total, 0))}` : 'Marca qué paga'}
                  </button>
                </div>
                {g.lineas.map(l => (
                  <div key={l.cargoId} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--line-2, var(--line))', marginTop: 8 }}>
                    <input type="checkbox" checked={sel.has(l.cargoId)} aria-label={`Cobrar ${l.descripcion}`} style={{ width: 18, height: 18, accentColor: 'var(--purple)' }}
                      onChange={() => setSel(s => { const n = new Set(s); n.has(l.cargoId) ? n.delete(l.cargoId) : n.add(l.cargoId); return n; })} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{l.descripcion}</span>
                    <b style={{ whiteSpace: 'nowrap' }}>{eur(l.total)}</b>
                    <button type="button" className="btn btn-outline btn-sm" title="Quitar este cargo" aria-label={`Quitar ${l.descripcion}`} onClick={() => quitar(l)} style={{ padding: '4px 8px' }}><I.Trash width={14} height={14} /></button>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function PonerCargos({ d, recargar, showToast }) {
  const [concepto, setConcepto] = useState('');
  const [modo, setModo] = useState('actividad');
  const [actividad, setActividad] = useState('');
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState([]);
  const [alumno, setAlumno] = useState(null);
  const [poniendo, setPoniendo] = useState(false);
  const activos = d.conceptos.filter(c => c.activo);
  useEffect(() => {
    if (modo !== 'alumno' || q.trim().length < 2 || alumno) { setResultados([]); return; }
    const t = setTimeout(() => {
      fetch(`/api/admin/billing/tpv/buscar?q=${encodeURIComponent(q.trim())}`, { credentials: 'include' })
        .then(r => r.ok ? r.json() : []).then(setResultados).catch(() => setResultados([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, modo, alumno]);

  async function poner() {
    setPoniendo(true);
    try {
      const r = await api('/api/admin/club/cargos', { method: 'POST', body: JSON.stringify(modo === 'alumno' ? { concepto, alumnoId: alumno?.id } : { concepto, actividad }) });
      showToast?.(`Puesto a ${r.creados} alumno${r.creados === 1 ? '' : 's'}${r.yaLoTenian ? ` (${r.yaLoTenian} ya lo tenían pendiente)` : ''}.`);
      setAlumno(null); setQ('');
      recargar();
    } catch (e) { alert(e.message); }
    finally { setPoniendo(false); }
  }

  if (!activos.length) {
    return (
      <div className="panel" style={{ margin: 0 }}>
        <h2 style={{ marginBottom: 4 }}>Poner un cargo del club</h2>
        <p className="sub" style={{ margin: 0 }}>Todavía no hay conceptos del club. En <b>Facturación › Ingresos › Precios</b>, crea los conceptos (examen, licencia federativa, torneo…) con su precio y marca «Es del club deportivo».</p>
      </div>
    );
  }
  const listo = concepto && (modo === 'alumno' ? !!alumno : !!actividad);
  return (
    <div className="panel" style={{ margin: 0 }}>
      <h2 style={{ marginBottom: 4 }}>Poner un cargo del club</h2>
      <p className="sub" style={{ marginTop: 0 }}>Queda pendiente: la familia lo ve en su área para pagarlo en la página del club, o se cobra aquí. A quien ya lo tenga pendiente no se le pone otra vez.</p>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700 }}>Concepto
          <select style={campo} value={concepto} onChange={e => setConcepto(e.target.value)}>
            <option value="">Elige…</option>
            {activos.map(c => <option key={c.concepto} value={c.concepto}>{c.descripcion} · {eur(c.precio)}</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700 }}>A quién
          <select style={campo} value={modo} onChange={e => { setModo(e.target.value); setAlumno(null); }}>
            <option value="actividad">A todos los alumnos de una actividad</option>
            <option value="alumno">A un alumno</option>
          </select>
        </label>
        {modo === 'actividad' ? (
          <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700 }}>Actividad
            <select style={campo} value={actividad} onChange={e => setActividad(e.target.value)}>
              <option value="">Elige…</option>
              {d.actividades.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        ) : (
          <div style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700, position: 'relative' }}>Alumno
            {alumno ? (
              <div style={{ ...campo, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{alumno.nombre} {alumno.apellidos}</span>
                <button type="button" onClick={() => { setAlumno(null); setQ(''); }} style={{ border: 0, background: 'none', color: 'var(--purple)', fontWeight: 700, cursor: 'pointer' }}>Cambiar</button>
              </div>
            ) : (
              <input style={campo} placeholder="Escribe el nombre" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar alumno" />
            )}
            {!alumno && resultados.length > 0 && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 10, maxHeight: 240, overflowY: 'auto', boxShadow: '0 8px 20px rgba(0,0,0,.12)' }}>
                {resultados.map(u => (
                  <button key={u.id} type="button" onClick={() => { setAlumno(u); setResultados([]); }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', border: 0, background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>
                    {u.nombre} {u.apellidos}{u.edad != null ? <span style={{ color: 'var(--ink-3)' }}> · {u.edad} años</span> : null}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={!listo || poniendo} onClick={poner}>{poniendo ? 'Poniendo…' : 'Poner el cargo'}</button>
      </div>
    </div>
  );
}

// ── Cobros: la contabilidad del club ──
function Cobros({ d, desde, hasta, setDesde, setHasta, recargar, showToast }) {
  const r = d.resumen;
  const max = (l) => Math.max(1, ...l.map(x => x.total));
  async function imprimir(p) {
    try { imprimirTicketRecibo(await api(`/api/admin/club/pagos/${p.id}/ticket`)); } catch (e) { alert(e.message); }
  }
  async function anular(p) {
    const motivo = window.prompt(`Anular el recibo ${p.numero} (${eur(p.importe)}). Los cargos vuelven a quedar pendientes.${p.medio === 'web' ? ' Si se pagó por internet, la devolución se hace en el banco del club.' : ''}\n\nMotivo:`);
    if (!motivo?.trim()) return;
    try { await api(`/api/admin/club/pagos/${p.id}/anular`, { method: 'POST', body: JSON.stringify({ motivo }) }); showToast?.('Recibo anulado.'); recargar(); } catch (e) { alert(e.message); }
  }
  const Barras = ({ titulo, lista, nombre = (k) => k }) => (
    <div style={tarjeta}>
      <b style={{ fontSize: 13 }}>{titulo}</b>
      {!lista.length && <p className="sub" style={{ margin: '6px 0 0' }}>Nada en este periodo.</p>}
      {lista.map(x => (
        <div key={x.k} style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre(x.k)}</span><b style={{ whiteSpace: 'nowrap' }}>{eur(x.total)}</b></div>
          <div style={{ height: 6, borderRadius: 3, background: 'var(--bg-3)', marginTop: 3 }}><div style={{ height: 6, borderRadius: 3, width: `${(x.total / max(lista)) * 100}%`, background: 'var(--purple)' }} /></div>
        </div>
      ))}
    </div>
  );
  return (
    <div className="panel" style={{ margin: 0 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>Desde<input type="date" style={campo} value={desde} onChange={e => setDesde(e.target.value)} /></label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>Hasta<input type="date" style={campo} value={hasta} onChange={e => setHasta(e.target.value)} /></label>
        <a className="btn btn-outline btn-sm" href={`/api/admin/club/csv?desde=${desde}&hasta=${hasta}`}>Descargar para Excel</a>
      </div>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', marginBottom: 14 }}>
        <div style={tarjeta}><span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Cobrado en el periodo</span><div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 26 }}>{eur(r.total)}</div><span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{r.n} recibo{r.n === 1 ? '' : 's'}</span></div>
        <Barras titulo="Por concepto" lista={r.porConcepto} />
        <Barras titulo="Por cómo se pagó" lista={r.porMedio} />
        <Barras titulo="Por mes" lista={r.porMes} nombre={mesLargo} />
      </div>
      <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Recibos</h3>
      {!d.pagos.length && <p className="sub">No hay cobros en este periodo.</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {d.pagos.map(p => (
          <div key={p.id} style={{ ...tarjeta, opacity: p.estado === 'anulado' ? 0.6 : 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span><b>{p.numero || 'Sin número'}</b> · {fecha(p.fecha)} · {p.pagador || '—'}</span>
              <b style={{ fontSize: 16 }}>{eur(p.importe)}</b>
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 4 }}>
              {p.lineas.map((l, i) => <div key={i}>{l.descripcion} · {l.alumno} · {eur(l.total)}</div>)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                {NOMBRE_MEDIO[p.medio] || p.medio}{p.cobrador ? ` · cobró ${p.cobrador}` : ''}
                {p.estado === 'anulado' && <b style={{ color: 'var(--orange)' }}> · ANULADO{p.anuladoMotivo ? `: ${p.anuladoMotivo}` : ''}</b>}
                {p.estado === 'revisar' && <b style={{ color: 'var(--orange)' }}> · A REVISAR: {p.motivo}</b>}
                {p.estado === 'pagado' && p.motivo && <b style={{ color: 'var(--orange)' }}> · {p.motivo}</b>}
              </span>
              {p.estado === 'pagado' && (
                <span style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => imprimir(p)}><I.Print width={14} height={14} /> Imprimir</button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => anular(p)}>Anular</button>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Los datos del club (salen en el recibo y en su página) ──
function Ajustes({ d, recargar, showToast }) {
  const [f, setF] = useState(d.club);
  const [guardando, setGuardando] = useState(false);
  const campos = [['nombre', 'Nombre del club'], ['cif', 'CIF'], ['direccion', 'Dirección'], ['cp', 'Código postal y población'], ['telefono', 'Teléfono'], ['email', 'Correo'], ['web', 'Web']];
  async function guardar(e) {
    e.preventDefault(); setGuardando(true);
    try { await api('/api/admin/club/ajustes', { method: 'PUT', body: JSON.stringify(f) }); showToast?.('Datos del club guardados.'); recargar(); } catch (er) { alert(er.message); }
    finally { setGuardando(false); }
  }
  return (
    <form className="panel" style={{ margin: 0 }} onSubmit={guardar}>
      <h2 style={{ marginBottom: 4 }}>Datos del club</h2>
      <p className="sub" style={{ marginTop: 0 }}>Salen en el recibo del club y en su página de pago.</p>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        {campos.map(([k, t]) => (
          <label key={k} style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700 }}>{t}
            <input style={campo} value={f[k] || ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div style={{ ...tarjeta, marginTop: 14, fontSize: 13 }}>
        <b>TPV virtual del club</b>: {d.tpv.abierto ? (d.tpv.entorno === 'real' ? 'encendido (cobra de verdad)' : 'en pruebas') : 'apagado (faltan sus datos en Heroku)'}.
        {' '}Página de pago: <b>{d.urlClub}</b>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="submit" className="btn btn-primary btn-sm" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
}
