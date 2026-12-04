import React, { useState, useEffect, useCallback } from 'react';
import { I } from './Icons.jsx';
import { EditorNoPuede, textoNoPuede } from './NoPuedeSpeaking.jsx';
import { useEnVivo } from '../envivo.js';
import Campanita from './Campanita.jsx';
import { AimLogo, ACT_BY_ID, CampDayPicker, campFmtLong, nombreMedioPago } from './Shared.jsx';
import { useRouter } from '../App.jsx';
import { UserSupport } from './AdminSupport.jsx';
import { FotosFamilia } from './Galeria.jsx';
import { BrickslabFamilia } from './Brickslab.jsx';
import { MisCursos } from './Aula.jsx';
import { MisPedidos } from './Tienda.jsx';
import { fmtFecha } from '../fechas.js';
import { esApp, compartirArchivo, abrirFuera, desactivarAvisos } from '../app-movil.js';
import { TarjetaAvisos, AjustesAvisos } from './AvisosMovil.jsx';
import Chats from './Chats.jsx';
import NoticiasFamilia from './NoticiasFamilia.jsx';
import { AulaDeClase } from './AulaClase.jsx';
import { PLAZAS_POCAS, textoQuedan, estiloQuedan } from './clasesPublicas.js';

function EmptyState({ icon, text, accion, onAccion }) {
  return (
    <div style={{display: "flex", alignItems: "center", flexWrap: "wrap", gap: 14, padding: "18px 16px", color: "var(--ink-3)",
                 background: "var(--bg-3)", border: "1px dashed var(--line)", borderRadius: 14}}>
      {icon && <span style={{opacity: .5, flexShrink: 0, display: "grid", placeItems: "center"}}>{icon}</span>}
      <p style={{margin: 0, fontSize: 14, lineHeight: 1.5, flex: "1 1 200px", minWidth: 0}}>{text}</p>
      {accion && (
        <button className="btn btn-brand btn-sm" style={{flexShrink: 0}} onClick={onAccion}>{accion}</button>
      )}
    </div>
  );
}

// Acceso rápido a lo que más se hace, igual que en el panel de admin.
function AccesoRapido({ titulo, desc, color, icon, onClick }) {
  return (
    <button onClick={onClick} style={{
      background: "var(--bg-2)", border: "1px solid var(--line)", borderRadius: 18, padding: 20,
      cursor: "pointer", textAlign: "left", fontFamily: "inherit", display: "flex", gap: 14,
      alignItems: "flex-start", width: "100%",
      transition: "transform var(--tx-base) ease, box-shadow var(--tx-base) ease, border-color var(--tx-base) ease",
    }}
      onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-3px)"; e.currentTarget.style.boxShadow = "var(--shadow)"; e.currentTarget.style.borderColor = "transparent"; }}
      onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.borderColor = "var(--line)"; }}>
      <span style={{
        width: 44, height: 44, borderRadius: 12, flexShrink: 0, display: "grid", placeItems: "center",
        background: `color-mix(in oklab, ${color} 16%, var(--bg-2))`, color,
      }}>{icon}</span>
      <span style={{minWidth: 0}}>
        <span style={{display: "block", fontWeight: 800, fontSize: 15, color: "var(--ink)"}}>{titulo}</span>
        <span style={{display: "block", fontSize: 13, color: "var(--ink-3)", marginTop: 4, lineHeight: 1.45}}>{desc}</span>
      </span>
    </button>
  );
}

const DAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

// Clases individuales (#228; antes «Speaking», #388): las próximas de los hijos,
// de cualquier actividad («Clase individual de Taekwondo»), para que la familia
// confirme la asistencia desde la web (además del correo). Y (#363) los días y
// horas en que cada uno NO puede, para que el club solo le cite cuando pueda.
// Se ve si hay alguna cita o alguien que vaya a una actividad con clases
// individuales.
function SpeakingFamilia() {
  const [sesiones, setSesiones] = useState(null);
  const [alumnos, setAlumnos] = useState([]);
  const [guardando, setGuardando] = useState(null);
  const [editando, setEditando] = useState(null);

  const cargar = () => fetch('/api/me/speaking', { credentials: 'include', cache: 'no-store' })
    .then(r => r.ok ? r.json() : { sesiones: [] })
    .then(d => { setSesiones(d.sesiones || []); setAlumnos(d.alumnos || []); })
    .catch(() => setSesiones([]));
  useEffect(() => { cargar(); }, []);

  async function guardarNoPuede(a, datos) {
    setGuardando(`np-${a.studentId}`);
    try {
      const r = await fetch(`/api/me/speaking/disponibilidad/${a.studentId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(datos),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return alert(d.error || 'No se pudo guardar.');
      setAlumnos(prev => prev.map(x => (x.studentId === a.studentId ? { ...x, noPuede: d.noPuede, nota: d.nota } : x)));
      setEditando(null);
    } catch { alert('Error de conexión.'); } finally { setGuardando(null); }
  }

  async function responder(s, confirmado) {
    setGuardando(s.id);
    try {
      const r = await fetch(`/api/me/speaking/${s.id}/confirmar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ confirmado }),
      });
      if (r.ok) setSesiones(prev => prev.map(x => x.id === s.id ? { ...x, confirmado } : x));
      else { const d = await r.json().catch(() => ({})); alert(d.error || 'No se pudo guardar.'); }
    } catch { alert('Error de conexión.'); }
    finally { setGuardando(null); }
  }

  if (!sesiones || (sesiones.length === 0 && alumnos.length === 0)) return null;
  const fmt = (f) => new Date(String(f).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  // Franjas con las horas reales de la clase (si el servidor las manda); si no, el nº.
  // El servidor manda { n, desde, hasta } cuando la clase tiene horas y { n, label }
  // si no: antes solo se leía label y con horas salía vacío («martes · »).
  const franjas = (s) => {
    if ((s.franjas || []).length === 3) return 'la hora entera';
    const tx = (s.franjasTexto || []).filter(f => (s.franjas || []).includes(f.n))
      .map(f => f.label || (f.desde ? `${f.desde}–${f.hasta}` : '')).filter(Boolean);
    return tx.length ? tx.join(', ') : `franja${(s.franjas || []).length !== 1 ? 's' : ''} ${(s.franjas || []).join(', ')}`;
  };

  return (
    <div className="panel">
      <h2><I.Calendar /> Clases individuales</h2>
      {sesiones.length > 0 && <p className="sub">Confirma si tu hijo/a podrá asistir a estas clases. Hay que confirmar como tarde 2 días antes de la clase; si no, se pierde la plaza de ese día.</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {sesiones.map(s => (
          <div key={s.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--bg-2)' }}>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{s.alumno}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--purple)' }}>Clase individual{s.actividad ? ` de ${s.actividad}` : ''}</div>
              <div style={{ fontSize: 13, color: 'var(--ink-3)', textTransform: 'capitalize' }}>{fmt(s.fecha)} · {franjas(s)}</div>
              {s.confirmado == null && s.limite && !s.perdida && (
                <div style={{ fontSize: 12, color: 'var(--orange)', fontWeight: 700, marginTop: 2 }}>Confirma como tarde el {fmt(s.limite)}</div>
              )}
            </div>
            {s.perdida ? (
              <span style={{ fontWeight: 800, color: 'var(--ink-3)', fontSize: 13, maxWidth: 260 }}>⌛ No se confirmó a tiempo: esta clase se ha perdido.</span>
            ) : s.confirmado === true ? (
              <span style={{ fontWeight: 800, color: 'var(--teal)', fontSize: 14 }}>✓ Confirmado <button onClick={() => responder(s, false)} style={{ marginLeft: 8, fontSize: 12, background: 'none', border: 0, color: 'var(--ink-3)', textDecoration: 'underline', cursor: 'pointer' }}>cambiar</button></span>
            ) : s.confirmado === false ? (
              <span style={{ fontWeight: 800, color: 'var(--orange)', fontSize: 14 }}>✗ No asistirá {s.plazoAbierto !== false && <button onClick={() => responder(s, true)} style={{ marginLeft: 8, fontSize: 12, background: 'none', border: 0, color: 'var(--ink-3)', textDecoration: 'underline', cursor: 'pointer' }}>cambiar</button>}</span>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm" disabled={guardando === s.id} onClick={() => responder(s, true)}
                  style={{ background: 'var(--teal)', color: '#fff', fontWeight: 700 }}>Sí, asistirá</button>
                <button className="btn btn-sm btn-outline" disabled={guardando === s.id} onClick={() => responder(s, false)}>No podrá</button>
              </div>
            )}
          </div>
        ))}
      </div>
      {/* Cuándo no puede cada uno (#363). */}
      {alumnos.length > 0 && (
        <div style={{ marginTop: sesiones.length ? 18 : 0 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 800 }}>Días y horas en que no puede</h3>
          <p className="sub" style={{ marginTop: 0 }}>Dinos qué días u horas no puede venir y solo le citaremos a una clase individual cuando pueda (vale para todas sus actividades). Por ejemplo: «los martes no», o «los jueves a en punto no, pero a y cuarto sí».</p>
          <div style={{ display: 'grid', gap: 10 }}>
            {alumnos.map(a => (
              <div key={a.studentId} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--bg-2)', display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{a.nombre}</div>
                    <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>
                      {a.noPuede.length ? `No puede ${textoNoPuede(a.noPuede)}.` : 'Puede venir cualquier día.'}
                      {a.nota ? ` ${a.nota}` : ''}
                    </div>
                  </div>
                  {editando !== a.studentId && (
                    <button className="btn btn-sm btn-outline" onClick={() => setEditando(a.studentId)}>
                      {a.noPuede.length || a.nota ? 'Cambiar' : 'Indicar cuándo no puede'}
                    </button>
                  )}
                </div>
                {editando === a.studentId && (
                  <EditorNoPuede inicial={a.noPuede} notaInicial={a.nota} quien={a.nombre.split(' ')[0]}
                    guardando={guardando === `np-${a.studentId}`} onCancelar={() => setEditando(null)} onGuardar={(d) => guardarNoPuede(a, d)} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Bonos de clases (ticket #253): lo que le queda a cada uno y las plazas libres
// de la semana abierta para reservar con el bono. Cada domingo se abre la semana
// siguiente. Reservar gasta la clase del bono; cancelar antes del día la devuelve.
// Solo se ve si alguien de la familia tiene bono.
function BonosFamilia() {
  const [d, setD] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const cargar = useCallback(() => fetch('/api/me/bonos', { credentials: 'include', cache: 'no-store' })
    .then(r => r.ok ? r.json() : null).then(setD).catch(() => setD(null)), []);
  useEffect(() => { cargar(); }, [cargar]);

  if (!d || !(d.alumnos || []).length) return null;
  const fmtDia = (f) => new Date(String(f).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

  async function reservar(a, p) {
    if (!window.confirm(`¿Reservar ${p.clase} (${p.actividad}) el ${fmtDia(p.fecha)} a las ${p.hora} para ${a.nombre}? Se gasta una clase del bono; si cancelas antes de ese día, se te devuelve.`)) return;
    setOcupado(`${p.groupId}|${p.fecha}`);
    try {
      const r = await fetch('/api/me/bonos/reservas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ studentId: a.studentId, groupId: p.groupId, fecha: p.fecha }),
      });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) alert(x.error || 'No se pudo reservar.');
      await cargar();
    } catch { alert('Error de conexión.'); } finally { setOcupado(null); }
  }
  async function cancelar(rv) {
    if (!window.confirm(`¿Cancelar la reserva de ${rv.clase} del ${fmtDia(rv.fecha)}? Se te devuelve la clase al bono.`)) return;
    setOcupado(`r${rv.id}`);
    try {
      const r = await fetch(`/api/me/bonos/reservas/${rv.id}/cancelar`, { method: 'POST', credentials: 'include' });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) alert(x.error || 'No se pudo cancelar.');
      await cargar();
    } catch { alert('Error de conexión.'); } finally { setOcupado(null); }
  }

  return (
    <div className="panel" style={{marginBottom: 16}}>
      <h2><I.Calendar /> Bonos de clases</h2>
      <p className="sub">Cada domingo se abren las plazas libres de la semana siguiente. Reserva el día que quieras venir: se gasta una clase del bono, y si cancelas antes de ese día se te devuelve.</p>
      <div style={{display: "grid", gap: 14, marginTop: 12}}>
        {d.alumnos.map(a => {
          const restantes = a.bonos.reduce((s, b) => s + b.restantes, 0);
          const plazas = (a.plazas || []).filter(p => !p.reservado);
          return (
            <div key={a.studentId} style={{background: "var(--bg-3)", border: "1px solid var(--line)", borderRadius: 14, padding: 14, display: "grid", gap: 10}}>
              <div style={{display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap"}}>
                <b style={{fontSize: 15}}>{a.nombre}</b>
                <span style={{fontSize: 13, color: restantes ? "var(--teal)" : "var(--ink-3)", fontWeight: 700}}>
                  {restantes ? `${restantes} clase${restantes !== 1 ? 's' : ''} disponible${restantes !== 1 ? 's' : ''}` : 'Bono agotado'}
                </span>
                <span style={{fontSize: 12, color: "var(--ink-3)"}}>
                  {a.bonos.map(b => `${b.actividad || 'Bono'}: ${b.restantes}/${b.total}`).join(' · ')}
                </span>
              </div>

              {a.reservas.length > 0 && (
                <div style={{display: "grid", gap: 6}}>
                  <div style={{fontSize: 12, fontWeight: 800, color: "var(--ink-2)"}}>Tus reservas</div>
                  {a.reservas.map(rv => (
                    <div key={rv.id} style={{display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", background: "var(--bg-2)", borderRadius: 10, borderLeft: "3px solid var(--teal)"}}>
                      <span style={{flex: "1 1 200px", fontSize: 13}}><b>{rv.clase}</b> · {rv.actividad} · <span style={{textTransform: "capitalize"}}>{fmtDia(rv.fecha)}</span>{rv.hora ? ` · ${rv.hora}` : ''}</span>
                      {rv.puedeCancelar
                        ? <button className="btn btn-sm btn-outline" disabled={ocupado === `r${rv.id}`} onClick={() => cancelar(rv)}>Cancelar</button>
                        : <span style={{fontSize: 11, color: "var(--ink-3)"}}>Es hoy: ya no se puede cancelar</span>}
                    </div>
                  ))}
                </div>
              )}

              {restantes > 0 && (
                <div style={{display: "grid", gap: 6}}>
                  <div style={{fontSize: 12, fontWeight: 800, color: "var(--ink-2)"}}>Plazas libres hasta el {fmtDia(d.ventana.hasta)}</div>
                  {!plazas.length && <p style={{margin: 0, fontSize: 13, color: "var(--ink-3)"}}>Ahora mismo no hay plazas libres en las clases donde vale tu bono. El domingo se abre la semana siguiente.</p>}
                  <div style={{display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8}}>
                    {plazas.map(p => (
                      <div key={`${p.groupId}|${p.fecha}`} style={{background: "var(--bg-2)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px", display: "grid", gap: 6}}>
                        <div>
                          <div style={{fontWeight: 800, fontSize: 14}}>{p.clase}</div>
                          <div style={{fontSize: 12, color: "var(--ink-3)"}}>{p.actividad}</div>
                          <div style={{fontSize: 13, textTransform: "capitalize"}}>{fmtDia(p.fecha)} · {p.hora}{p.horaFin ? `–${p.horaFin}` : ''}</div>
                        </div>
                        <div style={{display: "flex", alignItems: "center", gap: 8}}>
                          {/* Más de 5 libres (o las que diga el club, #527): sin número; esas o menos: el número, en amarillo (como en la web). */}
                          {p.libres > 0 && p.libres <= (d?.plazasPocas ?? PLAZAS_POCAS)
                            ? <span data-plazas="pocas" style={{fontSize: 12, whiteSpace: "nowrap", ...estiloQuedan}}>{textoQuedan(p.libres)}</span>
                            : <span data-plazas={p.libres ? 'libres' : 'completo'} style={{fontSize: 12, fontWeight: 700, color: p.libres ? "var(--teal)" : "var(--orange)"}}>{p.libres ? 'Hay plazas disponibles' : 'Completa'}</span>}
                          <div style={{flex: 1}} />
                          <button className="btn btn-sm btn-brand" disabled={!p.libres || ocupado === `${p.groupId}|${p.fecha}`} onClick={() => reservar(a, p)}>Reservar</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Días de cierre del centro (#256): festivos, vacaciones y cierres, para que las
// familias sepan de antemano qué días no hay clase. Si no hay ninguno marcado, no
// se enseña nada.
const fmtCierre = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const etiquetaCierre = (tipo) => (tipo === 'vacaciones' ? 'Vacaciones' : tipo === 'cierre' ? 'Cierre' : 'Festivo');

function CierresCentro() {
  const [periodos, setPeriodos] = useState(null);
  const [verTodos, setVerTodos] = useState(false);
  useEffect(() => {
    fetch('/api/cierres').then(r => r.ok ? r.json() : null).then(d => setPeriodos(d?.periodos || [])).catch(() => setPeriodos([]));
  }, []);
  if (!periodos?.length) return null;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  const visibles = verTodos ? periodos : periodos.slice(0, 5);
  return (
    <div className="panel" style={{ marginTop: 22 }}>
      <h2><I.Calendar /> Días de cierre del centro</h2>
      <p className="sub">Esos días no hay clases. Tenlo en cuenta al organizarte.</p>
      <div style={{ display: 'grid', gap: 8 }}>
        {visibles.map(p => {
          const ahora = p.desde <= hoy && hoy <= p.hasta;
          return (
            <div key={p.desde} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 12, background: ahora ? 'color-mix(in oklab, var(--orange) 10%, var(--bg-2))' : 'var(--bg-2)', border: '1px solid var(--line)' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 800, textTransform: 'capitalize' }}>
                  {p.desde === p.hasta ? fmtCierre(p.desde) : `${fmtCierre(p.desde)} – ${fmtCierre(p.hasta)}`}
                </div>
                <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>{p.nombre}</div>
              </div>
              <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 10px', borderRadius: 999, whiteSpace: 'nowrap', background: p.tipo === 'vacaciones' ? 'color-mix(in oklab, var(--teal) 15%, transparent)' : 'color-mix(in oklab, var(--orange) 15%, transparent)', color: p.tipo === 'vacaciones' ? 'var(--teal)' : 'var(--orange)' }}>
                {ahora ? 'Cerrado ahora' : etiquetaCierre(p.tipo)}
              </span>
            </div>
          );
        })}
      </div>
      {periodos.length > 5 && (
        <button className="btn btn-sm btn-outline" style={{ marginTop: 10 }} onClick={() => setVerTodos(v => !v)}>
          {verTodos ? 'Ver menos' : `Ver los ${periodos.length}`}
        </button>
      )}
    </div>
  );
}

function DashOverview({ go, setView }) {
  const [slots, setSlots] = useState([]);
  const [groups, setGroups] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [posts, setPosts] = useState([]);
  const [recibos, setRecibos] = useState([]);
  const [pendiente, setPendiente] = useState(0);
  const [ahorro, setAhorro] = useState(null);   // lo ahorrado con descuentos (#514)
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/me/groups', { credentials: 'include' }).then(r => r.ok ? r.json() : { groups: [], slots: [] }),
      fetch('/api/me/attendance', { credentials: 'include' }).then(r => r.ok ? r.json() : []),
      fetch('/api/posts?limit=3').then(r => r.ok ? r.json() : []),
      fetch('/api/me/recibos', { credentials: 'include' }).then(r => r.ok ? r.json() : []),
      fetch('/api/me/cargos', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null),
      fetch('/api/me/ahorro', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null),
    ]).then(([g, at, p, rc, cg, ah]) => {
      setGroups(g.groups || []);
      setSlots(g.slots || []);
      setAttendance(Array.isArray(at) ? at : []);
      setPosts(Array.isArray(p) ? p : []);
      setRecibos(Array.isArray(rc) ? rc : []);
      setPendiente(Number(cg?.total || 0));
      setAhorro(ah);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // Lo pendiente es lo que más cambia por detrás: se mantiene al día solo.
  useEnVivo(() => {
    fetch('/api/me/cargos', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => setPendiente(Number(d?.total || 0)))
      .catch(() => {});
  }, { cada: 15000 });

  // Solo cuentan los recibos que siguen en pie: un recibo anulado no es dinero pagado.
  const recibosValidos = recibos.filter(r => r.estado !== 'anulado');

  const weekClasses = [...slots].sort((a, b) => (a.d - b.d) || (a.s - b.s)).slice(0, 6);
  const attWithRecords = attendance.filter(a => a.total > 0);
  const totAttended = attWithRecords.reduce((s, a) => s + a.attended, 0);
  const totSessions = attWithRecords.reduce((s, a) => s + a.total, 0);
  const attPct = totSessions > 0 ? Math.round((totAttended / totSessions) * 100) : null;

  return (
    <>
      <div className="dash-cards" style={{gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))"}}>
        <div className="stat-card">
          <div className="corner" style={{color: "#5233A8"}}><I.Calendar /></div>
          <div className="l">Clases de la familia</div>
          <div className="v">{groups.length}</div>
          <div className="trend" style={{background: "color-mix(in oklab, #5233A8 14%, var(--bg-2))", color: "#5233A8"}}>
            {groups.length === 1 ? "1 grupo matriculado" : `${groups.length} grupos matriculados`}
          </div>
        </div>
        <div className="stat-card">
          <div className="corner" style={{color: "#DB7093"}}><I.Check /></div>
          <div className="l">Asistencia</div>
          <div className="v">{attPct != null ? `${attPct}%` : "—"}</div>
          <div className="trend" style={{background: "color-mix(in oklab, #DB7093 14%, var(--bg-2))", color: "#DB7093"}}>
            {attPct != null ? "del trimestre" : "sin registros aún"}
          </div>
        </div>
        <div className="stat-card">
          <div className="corner" style={{color: pendiente > 0 ? "var(--orange)" : "var(--teal)"}}><I.Wallet /></div>
          <div className="l">Pendiente de pago</div>
          <div className="v">{pendiente > 0 ? `${pendiente.toFixed(2)} €` : "0 €"}</div>
          <div className="trend" style={{
            background: `color-mix(in oklab, ${pendiente > 0 ? "var(--orange)" : "var(--teal)"} 14%, var(--bg-2))`,
            color: pendiente > 0 ? "var(--orange)" : "var(--teal)",
          }}>
            {pendiente > 0 ? "hay recibos que pagar" : "todo al día"}
          </div>
        </div>
      </div>

      <div className="panel">
        <h2><I.Calendar /> El horario de esta semana</h2>
        <p className="sub">Las clases de la familia, día a día.</p>
        {loading ? (
          <EmptyState text="Cargando horario..." />
        ) : weekClasses.length === 0 ? (
          <EmptyState icon={<I.Calendar />}
            text="Todavía no hay ninguna clase apuntada en la familia. Mira lo que hacemos y habla con el club para apuntaros."
            accion="Ver actividades" onAccion={() => esApp ? abrirFuera(`${window.location.origin}/actividades`) : go("/actividades")} />
        ) : (
          <div className="classes-grid">
            {weekClasses.map((c) => {
              const a = ACT_BY_ID[c.act];
              return (
                <div key={c.id} className={`class-row ${a?.className || ""}`}>
                  <div className="day">
                    <div className="d">{(DAY_NAMES[c.d] || "").slice(0, 3)}</div>
                    <div className="w">{(c.time || "").split("–")[0] || `${c.s}:00`}</div>
                  </div>
                  <div className="info">
                    <h4>{c.title}</h4>
                    <p>{c.time || `${c.s}:00`}{c.room ? ` · ${c.room}` : ""}</p>
                    {c.alumno && <span className="quien"><I.User width={11} height={11} /> {c.alumno}</span>}
                  </div>
                  <span className="badge">{a?.name || c.act}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <SpeakingFamilia />

      <div style={{display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 22}}>
        <div className="panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h2><I.Bell /> Avisos recientes</h2>
            {posts.length > 0 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => go('/dashboard/noticias')}>Ver todas las noticias →</button>}
          </div>
          <p className="sub">Comunicaciones del club.</p>
          {loading ? (
            <EmptyState text="Cargando avisos..." />
          ) : posts.length === 0 ? (
            <EmptyState icon={<I.Bell />} text="No hay avisos publicados." />
          ) : posts.map((n, i) => {
            const color = CAT_COLOR[n.category] || "var(--purple)";
            return (
              <div key={n.id} style={{display: "flex", gap: 14, padding: "14px 0", borderBottom: i < posts.length - 1 ? "1px solid var(--line-2)" : "0"}}>
                <div style={{width: 8, height: 8, borderRadius: "50%", background: color, marginTop: 8, flexShrink: 0}} />
                <div style={{flex: 1}}>
                  <div style={{display: "flex", justifyContent: "space-between", marginBottom: 4}}>
                    <span style={{fontSize: 10, fontWeight: 800, letterSpacing: ".12em", textTransform: "uppercase", color}}>{n.category || "Aim"}</span>
                    <span style={{fontSize: 11, color: "var(--ink-3)"}}>{timeAgo(n.published_at || n.created_at)}</span>
                  </div>
                  <h4 style={{margin: "0 0 4px", fontSize: 14, fontWeight: 700, color: "var(--ink)"}}>{n.title}</h4>
                  {n.excerpt && <p style={{margin: 0, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.45}}>{n.excerpt}</p>}
                  {/* Entera, sin salir del área (#511). */}
                  <button type="button" className="btn btn-sm btn-outline" style={{ marginTop: 8 }} data-leer-noticia={n.slug} onClick={() => go(`/dashboard/noticias/${n.slug}`)}>Leer la noticia</button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="panel">
          <h2><I.Wallet /> Resumen económico</h2>
          <p className="sub">Tus recibos registrados.</p>
          {recibosValidos.length === 0 ? (
            <EmptyState icon={<I.Wallet />} text="No hay recibos disponibles." />
          ) : (
            <div style={{
              background: "var(--grad-aim)",
              borderRadius: 14,
              padding: 22,
              color: "white",
              position: "relative",
              overflow: "hidden",
            }}>
              {/* Lo ahorrado con los descuentos, no lo pagado (#514). */}
              <div style={{fontSize: 12, opacity: .8, textTransform: "uppercase", letterSpacing: ".1em", fontWeight: 700}}>Llevas ahorrado</div>
              <div style={{fontFamily: "var(--font-display)", fontSize: 42, fontWeight: 800, letterSpacing: "-.025em", marginTop: 6}} data-ahorrado>{Number(ahorro?.total || 0).toLocaleString("es-ES", {minimumFractionDigits: 2, maximumFractionDigits: 2})}€</div>
              <div style={{fontSize: 12, marginTop: 8, opacity: .9}}>{textoAhorro(ahorro)}</div>
              <div style={{fontSize: 12, marginTop: 4, opacity: .9, lineHeight: 1.4}} data-descuento-varias>{DESCUENTO_VARIAS}</div>
              <button className="btn" style={{background: "var(--ink)", color: "white", marginTop: 14}} onClick={() => setView("payments")}>
                Ver recibos <I.Arrow />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Los atajos a lo que más se hace, como los del panel de admin. */}
      <div style={{display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginTop: 22}}>
        <AccesoRapido
          titulo={pendiente > 0 ? "Pagar mis recibos" : "Mis recibos"}
          desc={pendiente > 0 ? `Tienes ${pendiente.toFixed(2)} € pendientes de pago.` : "Consulta y descarga tus recibos."}
          color={pendiente > 0 ? "var(--orange)" : "var(--teal)"}
          icon={<I.Wallet />} onClick={() => setView("payments")} />
        <AccesoRapido
          titulo="Campamento de verano"
          desc="Apunta a los tuyos y consulta los días."
          color="#F99B35" icon={<I.Sun />} onClick={() => setView("camp")} />
        <AccesoRapido
          titulo="¿Necesitas ayuda?"
          desc="Escribe al club y te contestamos por aquí."
          color="#5233A8" icon={<I.Shield />} onClick={() => setView("support")} />
      </div>

      <CierresCentro />
    </>
  );
}

function DashClasses() {
  const days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const [groups, setGroups] = useState([]);
  const [slots, setSlots] = useState([]);
  const [espera, setEspera] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState(null);
  // El aula de una clase (?aula=<clase>, también desde un aviso).
  const [aula, setAula] = useState(() => { try { return new URLSearchParams(window.location.search).get('aula') || null; } catch { return null; } });
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (aula) u.searchParams.set('aula', aula); else u.searchParams.delete('aula');
      window.history.replaceState(window.history.state, '', u.pathname + u.search);
    } catch { /* nada */ }
  }, [aula]);

  useEffect(() => {
    fetch('/api/me/groups', { credentials: 'include' })
      .then(r => r.ok ? r.json() : { groups: [], slots: [] })
      .then(data => {
        setGroups(data.groups || []);
        setSlots(data.slots || []);
        setEspera(data.espera || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // Clases llenas en las que se está esperando plaza, con el puesto en la cola.
  const bloqueEspera = espera.length > 0 && (
    <div className="panel" style={{marginBottom: 16}}>
      <h2><I.Clock /> En lista de espera</h2>
      <p className="sub">Te avisaremos en cuanto quede una plaza libre.</p>
      <div style={{display: "grid", gap: 10, marginTop: 12}}>
        {espera.map((e, i) => (
          <div key={i} style={{background: "var(--bg-3)", border: "1px solid var(--line)", borderLeft: "4px solid var(--purple)", borderRadius: 12, padding: "12px 14px"}}>
            <div style={{fontWeight: 800, fontSize: 15}}>{e.grupo} <span style={{fontWeight: 400, color: "var(--ink-3)", fontSize: 13}}>· {e.actividad}</span></div>
            <div style={{display: "flex", gap: 10, flexWrap: "wrap", alignItems: "baseline", marginTop: 4}}>
              <span style={{fontSize: 22, fontWeight: 800, fontFamily: "var(--font-display)", color: "var(--purple)"}}>{e.puesto}º</span>
              <span style={{fontSize: 13, color: "var(--ink-2)"}}>de {e.total} en la lista</span>
            </div>
            {e.provisional && (
              <div style={{fontSize: 12, color: "var(--ink-3)", marginTop: 4}}>
                Mientras tanto vas a <b>{e.provisional}</b>.
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const HOURS = Array.from({length: 14}, (_, i) => 9 + i);

  if (aula) return <AulaDeClase grupoId={aula} ambito="familia" onVolver={() => setAula(null)} />;
  if (loading) {
    return <div className="panel"><h2><I.Calendar /> Mis clases</h2><EmptyState text="Cargando tus clases..." /></div>;
  }
  if (groups.length === 0) {
    return (
      <>
      <BonosFamilia />
      {bloqueEspera}
      <div className="panel">
        <h2><I.Calendar /> Mis clases</h2>
        <p className="sub">Tus grupos y tu horario.</p>
        <EmptyState icon={<I.Calendar />} text="Todavía no hay ninguna clase en la familia. Habla con el club para apuntaros y aquí veréis el horario." />
      </div>
      </>
    );
  }

  return (
    <>
      <BonosFamilia />
      {bloqueEspera}
      <div className="panel">
        <h2><I.Calendar /> Clases de la familia</h2>
        <p className="sub">Las clases tuyas y las de los tuyos.</p>
        <div style={{display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12, marginTop: 14}}>
          {groups.map(g => {
            const a = ACT_BY_ID[g.act];
            return (
              <div key={g.id} style={{background: "var(--bg-3)", border: "1px solid var(--line)", borderRadius: 14, padding: 16, borderLeft: `4px solid ${a?.color || "var(--ink)"}`}}>
                <div style={{fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: ".08em", color: a?.color || "var(--ink-3)"}}>{g.activityName}</div>
                <div style={{fontWeight: 700, fontSize: 15, margin: "4px 0"}}>{g.name}</div>
                {g.alumno && (
                  <div style={{fontSize: 12, color: "var(--ink-2)", fontWeight: 600, marginBottom: 6, display: "flex", alignItems: "center", gap: 5}}>
                    <I.User width={12} height={12} /> {g.alumno}
                  </div>
                )}
                {g.level && <span style={{display: "inline-block", fontSize: 11, fontWeight: 700, background: "color-mix(in oklab, var(--purple) 12%, var(--bg-2))", color: "var(--purple)", padding: "2px 8px", borderRadius: 6}}>Nivel: {g.level}</span>}
                {/* El aula de la clase: avisos, materiales, tareas y lo de cada día. */}
                <button type="button" className="btn btn-sm btn-outline" style={{marginTop: 10, width: "100%", justifyContent: "center"}} onClick={() => setAula(g.id)} data-abrir-aula={g.id}>
                  🎒 Aula de la clase
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel">
        <h2><I.Calendar /> Mi horario semanal</h2>
        <p className="sub">Tus clases distribuidas en la semana.</p>
        <div className="schedule-scroll-wrap">
        <div className="week-grid" style={{gridTemplateColumns: "80px repeat(6, 1fr)"}}>
          <div className="hdr"></div>
          {days.map(d => <div key={d} className="hdr">{d}</div>)}
          {HOURS.map(h => (
            <React.Fragment key={h}>
              <div className="time">{h}:00</div>
              {days.map((_, dIdx) => {
                const slotsInCell = slots.filter(s => s.d === dIdx && s.s === h);
                return (
                  <div key={dIdx} style={{minHeight: 52, display: "flex", flexDirection: "column", gap: 4, padding: 4, position: "relative"}}>
                    {slotsInCell.map((slot, sIdx) => (
                      <button key={sIdx} className={`slot ${ACT_BY_ID[slot.act]?.className || ""}`}
                        onClick={() => setSelectedSlot(slot)}
                        style={{
                          position: "relative", inset: "auto", height: "auto",
                          background: ACT_BY_ID[slot.act]?.color || "var(--ink)",
                          display: "flex", flexDirection: "column", gap: 2, width: "100%", boxSizing: "border-box"
                        }}>
                        <span className="t" style={{ fontSize: 12, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{slot.title}</span>
                        <span className="meta" style={{ fontSize: 10, opacity: 0.9 }}>{slot.time || `${h}:00`} · {slot.room}</span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>
        </div>
      </div>

      {/* Modal Detalles de Clase (Solo Info para Alumnos) */}
      {selectedSlot && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(6px)',
          display: 'grid', placeItems: 'center', zIndex: 1050
        }}>
          <div style={{
            background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 20,
            padding: 24, width: '100%', maxWidth: 400, position: 'relative'
          }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 800, color: 'var(--ink)' }}>{selectedSlot.title}</h3>
            <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-2)' }}><strong>Actividad:</strong> {ACT_BY_ID[selectedSlot.act]?.name || selectedSlot.act}</p>
            <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-2)' }}><strong>Horario:</strong> {selectedSlot.time || `${selectedSlot.s}:00`}</p>
            <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-2)' }}><strong>Sala:</strong> {selectedSlot.room}</p>
            <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-2)' }}><strong>Profesor/a:</strong> {selectedSlot.monitor || '—'}</p>
            <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink-2)' }}><strong>Alumnos:</strong> {selectedSlot.students}</p>
            
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setSelectedSlot(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DashAttendance() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/me/attendance', { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setRows(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const withRecords = rows.filter(r => r.total > 0);

  return (
    <div className="panel">
      <h2><I.Check /> Mi asistencia</h2>
      <p className="sub">Tu asistencia por grupo. Verde: asististe. Naranja: ausencia.</p>
      {loading ? (
        <EmptyState text="Cargando asistencia..." />
      ) : withRecords.length === 0 ? (
        <EmptyState icon={<I.Check />} text="Aún no hay asistencia registrada. Aparecerá aquí cuando el club empiece a pasar lista en tus clases." />
      ) : (
        <div style={{display: "grid", gap: 20, marginTop: 16}}>
          {withRecords.map((s) => {
            const a = ACT_BY_ID[s.act];
            const color = s.percent >= 90 ? "var(--teal)" : s.percent >= 75 ? "var(--orange-soft)" : "var(--orange)";
            const cells = Math.max(s.total, 1);
            return (
              <div key={s.groupId} className={a?.className || ""}>
                <div style={{display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10}}>
                  <div style={{display: "flex", alignItems: "center", gap: 10}}>
                    <div className="avatar" style={{background: a?.color || "var(--ink)"}}>{(s.activityName || "?")[0]}</div>
                    <div>
                      <div style={{fontWeight: 700, fontSize: 15}}>{s.groupName}</div>
                      <div style={{fontSize: 12, color: "var(--ink-3)"}}>{s.activityName} · {s.attended}/{s.total} sesiones</div>
                    </div>
                  </div>
                  <div style={{textAlign: "right"}}>
                    <div style={{fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 28, letterSpacing: "-.02em", lineHeight: 1, color}}>{s.percent}%</div>
                    <div style={{fontSize: 11, color: "var(--ink-3)", fontWeight: 600, marginTop: 2}}>asistencia</div>
                  </div>
                </div>
                <div className="attendance-bar">
                  {Array.from({length: cells}).map((_, idx) => {
                    if (idx < s.attended) return <div key={idx} className="ok" style={{flex: 1}} />;
                    if (idx < s.attended + s.missed) return <div key={idx} className="miss" style={{flex: 1}} />;
                    return <div key={idx} className="future" style={{flex: 1}} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Recibos de la familia: solo los suyos (donde es pagador o tiene algún cargo).
const MESES_REC = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesRec = (iso) => {
  if (!iso) return '';
  const [y, m] = String(iso).slice(0, 7).split('-');
  return `${MESES_REC[Number(m) - 1]} ${y}`;
};
const eurRec = (n) => `${Number(n || 0).toFixed(2)} €`;
// Debajo de lo ahorrado (#514): de dónde sale, o cómo empezar a ahorrar.
const textoAhorro = (a) => (Number(a?.total) > 0
  ? 'Con los descuentos de tus recibos.'
  : 'Todavía no has tenido descuentos.');
// Cómo se ahorra (lo pidió Darío en #514): el descuento por varias actividades,
// con los mismos tramos que aplica el cobro (tramoPorMensualidades en billing.js).
const DESCUENTO_VARIAS = 'Con varias actividades contratadas, las mensualidades tienen descuento: un 5 % con 2, un 8 % con 3 y un 10 % con 4 o más.';

// ── Vuelta del banco ─────────────────────────────────────────────────────────
// Al volver de la pasarela no se puede soltar a la familia en la portada sin
// decirle nada: se le confirma lo cobrado y se le enseña el recibo.
function GraciasPorPagar({ pago, onCerrar }) {
  const pdf = pago.recibo ? `/api/me/recibos/${pago.reciboId}/pdf` : null;
  return (
    <div className="panel" style={{ marginBottom: 22 }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        <span style={{
          width: 48, height: 48, borderRadius: 999, flexShrink: 0, display: 'grid', placeItems: 'center',
          background: 'color-mix(in oklab, var(--teal) 16%, transparent)', color: 'var(--teal)',
        }}><I.Check width={24} height={24} /></span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h2 style={{ margin: 0 }}>¡Gracias! Hemos recibido tu pago</h2>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Se han cobrado <b>{Number(pago.importe).toFixed(2)} €</b>
            {pago.recibo ? <> y ya tienes la factura <b>#{pago.recibo}</b>.</> : '.'}
          </p>
        </div>
      </div>

      {pdf && !esApp && (
        <div style={{ border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', background: 'var(--bg-3)', marginTop: 12 }}>
          <iframe src={pdf} title="Factura" style={{ width: '100%', height: 460, border: 0, display: 'block' }} />
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        {pdf && esApp && (
          <button className="btn btn-outline btn-sm" onClick={() => compartirArchivo(pdf, `Factura ${pago.recibo}`).catch(e => alert(e.message))}>
            <I.Download /> Ver o guardar la factura
          </button>
        )}
        {pdf && !esApp && (
          <>
            <a className="btn btn-outline btn-sm" href={`${pdf}?descargar=1`}>
              <I.Print /> Descargar la factura
            </a>
            <a className="btn btn-outline btn-sm" href={pdf} target="_blank" rel="noreferrer">
              <I.Eye /> Abrirlo aparte
            </a>
          </>
        )}
        <div style={{ flex: 1 }} />
        <button className="btn btn-primary" onClick={onCerrar}>Volver a Pagos y recibos</button>
      </div>
    </div>
  );
}

// Los dos botoncitos de cada recibo: verlo y guardarlo.
function BotonesRecibo({ id }) {
  const [viendo, setViendo] = useState(false);
  // En la app, el PDF se abre con el móvil (verlo, guardarlo, mandarlo).
  if (esApp) {
    return (
      <button className="btn btn-sm btn-outline" title="Ver o guardar la factura"
        onClick={(e) => { e.stopPropagation(); compartirArchivo(`/api/me/recibos/${id}/pdf`, 'Factura').catch(err => alert(err.message)); }}>
        <I.Download /> Factura
      </button>
    );
  }
  return (
    <>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn btn-sm btn-outline" title="Ver la factura"
          onClick={(e) => { e.stopPropagation(); setViendo(v => !v); }}>
          <I.Eye /> Ver
        </button>
        <a className="btn btn-sm btn-outline" title="Descargar la factura"
          href={`/api/me/recibos/${id}/pdf?descargar=1`} onClick={(e) => e.stopPropagation()}>
          <I.Print /> PDF
        </a>
      </div>
      {viendo && (
        <div style={{ gridColumn: '1 / -1', width: '100%', marginTop: 10 }}>
          <div style={{ border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', background: 'var(--bg-3)' }}>
            <iframe src={`/api/me/recibos/${id}/pdf`} title={`Factura ${id}`}
              style={{ width: '100%', height: 460, border: 0, display: 'block' }} />
          </div>
          <a href={`/api/me/recibos/${id}/pdf`} target="_blank" rel="noreferrer"
            style={{ display: 'inline-block', marginTop: 6, fontSize: 12, color: 'var(--purple)', fontWeight: 700 }}>
            ¿No se ve? Ábrelo en otra pestaña
          </a>
        </div>
      )}
    </>
  );
}

// ── Pagar por internet ───────────────────────────────────────────────────────
// Los recibos pendientes de la familia y el botón que lleva al TPV del banco.
// La tarjeta se teclea en la pasarela, aquí no se ve nunca. Si la familia lo
// pide, la guarda Redsys y aquí solo queda su referencia (pago en un clic).
function PagoPendiente({ onPagado, onPagoHecho }) {
  const [datos, setDatos] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [yendo, setYendo] = useState(false);
  const [error, setError] = useState('');
  const [proximamente, setProximamente] = useState(false);
  const [guardar, setGuardar] = useState(false);
  const [quitando, setQuitando] = useState(false);

  const cargar = useCallback(() => {
    fetch('/api/me/cargos', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        setDatos(d);
        setSel(new Set((d?.lineas || []).map(l => l.cargoId)));
      })
      .catch(() => setDatos(null));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // Si en secretaría cobran un recibo, desaparece de aquí sin recargar.
  useEnVivo(cargar, { cada: 12000 });

  // Al volver del banco se comprueba cómo acabó el pago.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('p');
    if (!p) return;
    let intentos = 0;
    const mirar = () => {
      fetch(`/api/me/pagos/${p}`, { credentials: 'include', cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(d => {
          if (!d) return;
          if (d.estado === 'pagado') { onPagado?.(d); onPagoHecho?.(d); cargar(); return; }
          if (d.estado === 'rechazado') { setError(d.motivo || 'El pago no se ha podido completar.'); cargar(); return; }
          // Puede tardar un instante en llegarnos el aviso del banco.
          if (++intentos < 6) setTimeout(mirar, 1500);
        })
        .catch(() => {});
    };
    mirar();
    window.history.replaceState({}, '', window.location.pathname);
  }, [cargar, onPagado]);

  const lineas = datos?.lineas || [];
  const elegidas = lineas.filter(l => sel.has(l.cargoId));
  const total = elegidas.reduce((t, l) => t + Number(l.total || 0), 0);

  function alternar(id) {
    setSel(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  // Se va al banco con un formulario: es como exige el TPV virtual.
  // usarTarjeta: con la tarjeta guardada (pago en un clic).
  async function pagar(usarTarjeta = false) {
    // Mientras el club no abra el pago por internet, solo se avisa.
    if (!datos?.pagoOnline) { setProximamente(true); return; }
    setYendo(true); setError('');
    try {
      const r = await fetch('/api/me/pagos/iniciar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ cargoIds: [...sel], usarTarjeta, guardarTarjeta: !usarTarjeta && guardar }),
      });
      const d = await r.json();
      if (d.proximamente) { setProximamente(true); setYendo(false); return; }
      if (d.sinTarjeta) cargar();
      if (!r.ok) { setError(d.error || 'No se ha podido iniciar el pago.'); setYendo(false); return; }
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = d.url;
      for (const [k, v] of Object.entries(d.campos)) {
        const i = document.createElement('input');
        i.type = 'hidden'; i.name = k; i.value = v;
        form.appendChild(i);
      }
      document.body.appendChild(form);
      form.submit();
    } catch {
      setError('No hay conexión con el servidor.');
      setYendo(false);
    }
  }

  async function quitarTarjeta() {
    if (!window.confirm('¿Quitar la tarjeta guardada? La próxima vez tendrás que escribirla otra vez.')) return;
    setQuitando(true);
    try {
      const r = await fetch('/api/me/tarjeta', { method: 'DELETE', credentials: 'include' });
      if (!r.ok) setError('No se ha podido quitar la tarjeta. Vuelve a intentarlo.');
      cargar();
    } finally { setQuitando(false); }
  }

  // Lo del club deportivo (exámenes, federación…) va aparte: se paga en su página.
  const club = datos?.club?.lineas?.length ? datos.club : null;
  if (!datos || (!lineas.length && !club)) {
    return error ? (
      <div className="panel">
        <h2><I.CreditCard /> Pagar por internet</h2>
        <p style={{ color: 'var(--red, #E5484D)', fontWeight: 600, fontSize: 14 }}>{error}</p>
      </div>
    ) : null;
  }

  if (!lineas.length) return <ClubPendiente club={club} />;

  return (
    <>
    <div className="panel">
      <h2><I.CreditCard /> Pendiente de pago</h2>
      <p className="sub">
        {datos.pagoOnline
          ? 'Elige lo que quieres pagar. Se paga con tarjeta o Bizum en la pasarela segura del banco: los datos de la tarjeta nunca pasan por aquí.'
          : 'Esto es lo que tenéis pendiente. Muy pronto podréis pagarlo desde aquí con tarjeta o Bizum; de momento, en secretaría.'}
      </p>
      {proximamente && (
        <div role="dialog" aria-modal="true" aria-labelledby="pago-proximamente"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'grid', placeItems: 'center', padding: 20 }}
          onClick={() => setProximamente(false)}>
          <div className="panel" style={{ maxWidth: 420, width: '100%', margin: 0, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
            <span style={{
              width: 56, height: 56, borderRadius: 999, margin: '0 auto 12px', display: 'grid', placeItems: 'center',
              background: 'color-mix(in oklab, var(--purple) 16%, transparent)', color: 'var(--purple)',
            }}><I.CreditCard width={26} height={26} /></span>
            <h2 id="pago-proximamente" style={{ margin: '0 0 6px', justifyContent: 'center' }}>Próximamente</h2>
            <p className="sub" style={{ margin: '0 0 18px' }}>
              Estamos terminando de preparar el pago con tarjeta o Bizum por internet. Mientras tanto, podéis pagar
              lo pendiente en secretaría.
            </p>
            <button type="button" className="btn btn-primary" autoFocus onClick={() => setProximamente(false)}>Entendido</button>
          </div>
        </div>
      )}

      {error && (
        <p style={{ color: '#E5484D', fontWeight: 600, fontSize: 14, marginTop: 0 }}>{error}</p>
      )}

      {lineas.map(l => (
        <label key={l.cargoId} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--line-2)', cursor: 'pointer' }}>
          <input type="checkbox" checked={sel.has(l.cargoId)} onChange={() => alternar(l.cargoId)}
            style={{ width: 18, height: 18, accentColor: 'var(--purple)' }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{l.descripcion}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
              {l.alumno}{l.mes ? ` · ${mesRec(l.mes)}` : ''}
              {l.descuentoMensPct > 0 ? ` · ${l.descuentoMensPct}% por varias mensualidades` : ''}
              {l.pagandoDesde && <span style={{ display: 'block', color: 'var(--orange)', fontWeight: 700 }}>Pago en curso desde las {new Date(l.pagandoDesde).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}. Si no lo terminaste, puedes volver a intentarlo.</span>}
            </span>
          </span>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 17 }}>{eurRec(l.total)}</span>
        </label>
      ))}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
        <span style={{ flex: 1, minWidth: 120 }}>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)' }}>Total a pagar</span>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 26 }}>{eurRec(total)}</span>
        </span>
        {datos.pagoOnline && datos.tarjeta ? (
          <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-outline" disabled={!sel.size || yendo || total <= 0} onClick={() => pagar(false)}>
              Otra tarjeta o Bizum
            </button>
            <button className="btn btn-primary" disabled={!sel.size || yendo || total <= 0} onClick={() => pagar(true)}>
              {yendo ? 'Conectando con el banco...' : `Pagar con ${datos.tarjeta.nombre}`}
            </button>
          </span>
        ) : (
          <button className="btn btn-primary" disabled={!sel.size || yendo || total <= 0} onClick={() => pagar(false)}>
            {yendo ? 'Conectando con el banco...' : 'Pagar con tarjeta o Bizum'}
          </button>
        )}
      </div>
      {/* Pago en un clic: la tarjeta la guarda el banco (Redsys), no nosotros. */}
      {datos.pagoOnline && datos.unClic && (datos.tarjeta ? (
        <p style={{ fontSize: 12, color: 'var(--ink-3)', margin: '10px 0 0' }}>
          Tarjeta guardada: <b style={{ color: 'var(--ink-2)' }}>{datos.tarjeta.nombre}</b>{datos.tarjeta.caduca ? ` (caduca ${datos.tarjeta.caduca})` : ''}.
          {' '}No hace falta volver a escribirla: solo confirmar el pago con tu banco.{' '}
          <button type="button" onClick={quitarTarjeta} disabled={quitando}
            style={{ background: 'none', border: 0, padding: 0, color: 'var(--purple)', fontWeight: 700, fontSize: 12, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }}>
            {quitando ? 'Quitando...' : 'Quitar tarjeta'}
          </button>
        </p>
      ) : (
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: 'var(--ink-2)', marginTop: 12, cursor: 'pointer' }}>
          <input type="checkbox" checked={guardar} onChange={e => setGuardar(e.target.checked)}
            style={{ width: 16, height: 16, marginTop: 1, accentColor: 'var(--purple)' }} />
          <span>
            Guardar la tarjeta para pagar en un clic la próxima vez.
            <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)' }}>La guarda el banco, no nosotros. No se cobra nada sin que tú lo confirmes, y puedes quitarla cuando quieras.</span>
          </span>
        </label>
      ))}
      {datos.ahorro > 0 && sel.size === lineas.length && (
        <p style={{ fontSize: 12, color: 'var(--teal)', fontWeight: 700, margin: '8px 0 0' }}>
          Pagándolo todo junto te ahorras {eurRec(datos.ahorro)}.
        </p>
      )}
    </div>
    {club && <ClubPendiente club={club} />}
    </>
  );
}

// Lo pendiente con el club deportivo: se paga en la página del club (su TPV),
// no aquí. El enlace va firmado y lleva a la familia sin tener que entrar otra vez.
function ClubPendiente({ club }) {
  return (
    <div className="panel">
      <h2><I.Trophy /> {club.nombre || 'Club deportivo'}</h2>
      <p className="sub">Exámenes, federación, torneos… Esto se paga al club deportivo, aparte de los recibos de AIM Education.</p>
      {club.lineas.map(l => (
        <div key={l.cargoId} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--line-2)' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{l.descripcion}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>{l.alumno}</span>
          </span>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 17 }}>{eurRec(l.total)}</span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
        <span style={{ flex: 1, minWidth: 120 }}>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)' }}>Total</span>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 26 }}>{eurRec(club.total)}</span>
        </span>
        {club.enlace
          ? <a className="btn btn-primary" href={club.enlace}>Pagar en el club</a>
          : <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>De momento se paga en secretaría, con el datáfono del club.</span>}
      </div>
    </div>
  );
}

// Todas las facturas de un año en un ZIP (#447): las que están a su nombre, sin
// las anuladas. Elige el año entre los que tiene alguna.
function DescargarFacturasAnio({ recibos }) {
  const anios = [...new Set(recibos.filter(r => r.mia && r.estado !== 'anulado' && r.fecha).map(r => String(r.fecha).slice(0, 4)))].sort().reverse();
  const [anio, setAnio] = useState('');
  const elegido = anios.includes(anio) ? anio : anios[0];
  const [bajando, setBajando] = useState(false);
  if (!anios.length) return null;
  const url = `/api/me/recibos/zip?anio=${elegido}`;
  const n = recibos.filter(r => r.mia && r.estado !== 'anulado' && String(r.fecha).startsWith(elegido)).length;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 6px', padding: '10px 12px', borderRadius: 12, background: 'var(--bg-3)' }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>Todas las facturas de</span>
      <select value={elegido} onChange={e => setAnio(e.target.value)} aria-label="Año"
        style={{ fontFamily: 'inherit', fontSize: 13, fontWeight: 700, padding: '5px 8px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-2)', color: 'var(--ink)' }}>
        {anios.map(a => <option key={a} value={a}>{a}</option>)}
      </select>
      {esApp ? (
        <button type="button" className="btn btn-sm btn-outline" disabled={bajando}
          onClick={async () => { setBajando(true); try { await compartirArchivo(url, `Facturas ${elegido}`); } catch (e) { alert(e.message); } finally { setBajando(false); } }}>
          <I.Download /> {bajando ? 'Preparando…' : `Descargar (${n})`}
        </button>
      ) : (
        <a className="btn btn-sm btn-outline" href={url} download><I.Download /> Descargar {n === 1 ? 'la factura' : `las ${n}`} (.zip)</a>
      )}
      <span style={{ fontSize: 11.5, color: 'var(--ink-3)', flexBasis: '100%' }}>Las que están a tu nombre, en un archivo .zip con un PDF por factura.</span>
    </div>
  );
}

function DashPayments() {
  const [recibos, setRecibos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [abierto, setAbierto] = useState(null);
  const [gracias, setGracias] = useState(null);   // pago recién hecho, para agradecerlo

  useEffect(() => {
    fetch('/api/me/recibos', { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(d => { setRecibos(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
    fetch('/api/me/ahorro', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(d => d && setAhorro(d)).catch(() => {});
  }, []);

  const validos = recibos.filter(r => r.estado !== 'anulado');
  const [ahorro, setAhorro] = useState(null);

  const recargar = useCallback(() => {
    fetch('/api/me/recibos', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : [])
      .then(d => setRecibos(Array.isArray(d) ? d : []))
      .catch(() => {});
    fetch('/api/me/ahorro', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setAhorro(d))
      .catch(() => {});
  }, []);
  // Un cobro en secretaría también genera recibo: aparece aquí sin recargar.
  useEnVivo(recargar, { cada: 12000 });

  return (
    <>
      {gracias && <GraciasPorPagar pago={gracias} onCerrar={() => setGracias(null)} />}
      <PagoPendiente onPagado={recargar} onPagoHecho={setGracias} />
      {validos.length > 0 && (
        <div className="dash-cards" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <div className="stat-card">
            <div className="l">Llevas ahorrado</div>
            <div className="v" data-ahorrado>{eurRec(ahorro?.total)}</div>
            <div style={{ marginTop: 8, fontSize: 13, color: 'var(--ink-2)' }}>{textoAhorro(ahorro)}</div>
            <div style={{ marginTop: 4, fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.4 }} data-descuento-varias>{DESCUENTO_VARIAS}</div>
          </div>
          <div className="stat-card">
            <div className="l">Último pago</div>
            <div className="v">{fmtFecha(validos[0]?.fecha)}</div>
            <div style={{ marginTop: 8, fontSize: 13, color: 'var(--ink-2)' }}>{nombreMedioPago(validos[0]?.medioPago)}</div>
          </div>
        </div>
      )}

      <div className="panel">
        <h2><I.Wallet /> Mis facturas</h2>
        <p className="sub">Los pagos de la familia. Toca uno para ver el detalle.</p>
        <DescargarFacturasAnio recibos={recibos} />

        {loading && <EmptyState text="Cargando recibos..." />}
        {!loading && recibos.length === 0 && (
          <EmptyState icon={<I.Wallet />} text="Todavía no hay facturas de la familia. Aparecerán aquí en cuanto hagáis un pago en el club." />
        )}

        {recibos.map(r => {
          const anulado = r.estado === 'anulado';
          const open = abierto === r.numero;
          return (
            <div key={r.numero} style={{ borderBottom: '1px solid var(--line-2)' }}>
              <div style={{ display: 'flex', width: '100%', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '14px 0', opacity: anulado ? .55 : 1 }}>
                <button onClick={() => setAbierto(open ? null : r.numero)}
                  style={{ flex: 1, minWidth: 160, textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
                    Factura #{r.numero}
                    {anulado && <span className="status-pill pending" style={{ marginLeft: 8 }}>Anulado</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                    {fmtFecha(r.fecha, '')}{r.medioPago ? ` · ${nombreMedioPago(r.medioPago)}` : ''}
                  </div>
                </button>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, textDecoration: anulado ? 'line-through' : 'none' }}>
                  {eurRec(r.importe)}
                </div>
                {r.mia
                  ? <BotonesRecibo id={r.id} />
                  : <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--teal)', background: 'color-mix(in oklab, var(--teal) 12%, transparent)', borderRadius: 999, padding: '3px 10px' }}>
                      Pagado por {r.pagador}
                    </span>}
              </div>
              {open && (
                <div style={{ padding: '0 0 14px', display: 'grid', gap: 6 }}>
                  {r.lineas.length === 0 && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Sin detalle disponible.</p>}
                  {r.lineas.map((l, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, background: 'var(--bg-3)', borderRadius: 8, padding: '8px 12px' }}>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{l.descripcion}</div>
                        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'capitalize' }}>{l.alumno} · {mesRec(l.mes)}</div>
                      </div>
                      <div style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{eurRec(l.importe + l.importe * l.ivaPct / 100)}</div>
                    </div>
                  ))}
                  {anulado && (
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--orange)' }}>
                      Este recibo fue anulado por el club. Si tienes dudas, pregúntanos.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── Campamento de verano (vista familia) ──
const EMPTY_KID = { nombre: '', apellidos: '', edad: '', alergias: '', observaciones: '', contacto: '', recogida: '', fotosRrss: false, days: [] };

function DashCamp() {
  const [weeks, setWeeks] = useState([]);
  const [kids, setKids] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);        // datos del niño (nuevo si !form.id)
  const [saving, setSaving] = useState(false);
  const [daysOpenFor, setDaysOpenFor] = useState(null);  // kid.id con selector de días abierto
  const [daysDraft, setDaysDraft] = useState([]);
  const [errorDias, setErrorDias] = useState('');
  const [diaryOpenFor, setDiaryOpenFor] = useState(null); // kid.id con diario abierto
  const [diary, setDiary] = useState([]);
  const [diaryLoading, setDiaryLoading] = useState(false);

  async function loadAll() {
    try {
      const [wRes, kRes] = await Promise.all([
        fetch('/api/camp/weeks', { credentials: 'include' }),
        fetch('/api/camp/children', { credentials: 'include' }),
      ]);
      if (wRes.ok) setWeeks(await wRes.json());
      if (kRes.ok) setKids(await kRes.json());
    } catch { /* noop */ }
    finally { setLoading(false); }
  }
  useEffect(() => { loadAll(); }, []);

  async function submitKid(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const isEdit = !!form.id;
      const r = await fetch(isEdit ? `/api/camp/children/${form.id}` : '/api/camp/children', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ ...form, edad: form.edad || null }),
      });
      if (r.ok) { setForm(null); await loadAll(); }
      else { const d = await r.json(); alert(d.error || 'Error al guardar.'); }
    } catch { alert('Error de conexión.'); }
    finally { setSaving(false); }
  }

  // Guardar los días. El servidor tiene la última palabra: comprueba plazas,
  // festivos, días pasados y si ya hay algo cobrado.
  async function saveDays(kid) {
    setSaving(true); setErrorDias('');
    try {
      const r = await fetch(`/api/camp/children/${kid.id}/days`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ days: daysDraft }),
      });
      if (r.ok) { setDaysOpenFor(null); await loadAll(); }
      else { const d = await r.json(); setErrorDias(d.error || 'No se han podido guardar los días.'); }
    } catch { setErrorDias('No hay conexión con el servidor.'); }
    finally { setSaving(false); }
  }

  async function openDiary(kid) {
    if (diaryOpenFor === kid.id) { setDiaryOpenFor(null); return; }
    setDiaryOpenFor(kid.id);
    setDiaryLoading(true);
    setDiary([]);
    try {
      const r = await fetch(`/api/camp/children/${kid.id}/diary`, { credentials: 'include' });
      if (r.ok) setDiary(await r.json());
    } catch { /* noop */ }
    finally { setDiaryLoading(false); }
  }

  const kidFields = (
    <>
      <div className="field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className="field"><label>Nombre</label><input value={form?.nombre || ''} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} required /></div>
        <div className="field"><label>Apellidos</label><input value={form?.apellidos || ''} onChange={e => setForm(f => ({ ...f, apellidos: e.target.value }))} required /></div>
      </div>
      <div className="field-row" style={{ display: 'grid', gridTemplateColumns: '80px 1fr', gap: 12 }}>
        <div className="field"><label>Edad</label><input type="number" min="2" max="17" value={form?.edad || ''} onChange={e => setForm(f => ({ ...f, edad: e.target.value }))} /></div>
        <div className="field"><label>Teléfono de contacto</label><input value={form?.contacto || ''} onChange={e => setForm(f => ({ ...f, contacto: e.target.value }))} placeholder="+34 600 000 000" /></div>
      </div>
      <div className="field"><label>Alergias / intolerancias</label><input value={form?.alergias || ''} onChange={e => setForm(f => ({ ...f, alergias: e.target.value }))} placeholder="Ej. frutos secos, lactosa..." /></div>
      <div className="field"><label>Personas autorizadas a recogerle</label><input value={form?.recogida || ''} onChange={e => setForm(f => ({ ...f, recogida: e.target.value }))} placeholder="Ej. madre, abuela Carmen..." /></div>
      <div className="field"><label>Observaciones para los monitores</label><textarea rows={2} value={form?.observaciones || ''} onChange={e => setForm(f => ({ ...f, observaciones: e.target.value }))} style={{ fontFamily: 'inherit', fontSize: 14, padding: 12, background: 'var(--bg-3)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)', resize: 'vertical' }} placeholder="Medicación, necesidades especiales, miedos..." /></div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}>
        <input type="checkbox" checked={!!form?.fotosRrss} onChange={e => setForm(f => ({ ...f, fotosRrss: e.target.checked }))} />
        Autorizo el uso de fotos en redes sociales del club
      </label>
    </>
  );

  return (
    <>
      <div className="panel">
        <h2><I.Sun /> Campamento de verano</h2>
        <p className="sub">Inscribe a tus hijos, elige los días que les quedan por venir y sigue su día a día.</p>

        {loading && <EmptyState text="Cargando campamento..." />}

        {!loading && weeks.length === 0 && (
          <EmptyState icon={<I.Sun />} text="El campamento aún no tiene fechas publicadas. Vuelve pronto." />
        )}

        {!loading && weeks.length > 0 && kids.length === 0 && !form && (
          <div style={{ textAlign: 'center', padding: '28px 16px' }}>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', margin: '0 0 16px' }}>
              Todavía no has inscrito a ningún niño/a.
            </p>
            <button className="btn btn-gradient" onClick={() => setForm({ ...EMPTY_KID })}>
              <I.Plus /> Inscribir a mi hijo/a
            </button>
          </div>
        )}

        {!loading && kids.length > 0 && (
          <div style={{ display: 'grid', gap: 14, marginTop: 8 }}>
            {kids.map(kid => (
              <div key={kid.id} style={{ background: 'var(--bg-3)', border: '1px solid var(--line-2)', borderRadius: 14, padding: '14px 16px', display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--ink)' }}>
                      {kid.nombre} {kid.apellidos}
                      {kid.edad ? <span style={{ fontWeight: 600, color: 'var(--ink-3)', marginLeft: 6, fontSize: 12 }}>{kid.edad} años</span> : null}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, fontSize: 11 }}>
                      <span style={{ background: 'var(--bg-2)', color: 'var(--ink-2)', fontWeight: 700, padding: '2px 8px', borderRadius: 999, border: '1px solid var(--line-2)' }}>
                        {(kid.days || []).length} día{(kid.days || []).length !== 1 ? 's' : ''} elegido{(kid.days || []).length !== 1 ? 's' : ''}
                      </span>
                      {kid.apuntadoPor && (
                        <span style={{ background: 'color-mix(in oklab, var(--purple) 12%, transparent)', color: 'var(--purple)', fontWeight: 800, padding: '2px 8px', borderRadius: 999 }}>
                          Apuntado por {kid.apuntadoPor}
                        </span>
                      )}
                      <span style={{ fontWeight: 800, padding: '2px 8px', borderRadius: 999, color: kid.pagado ? 'var(--teal)' : 'var(--orange)', background: `color-mix(in oklab, ${kid.pagado ? 'var(--teal)' : 'var(--orange)'} 12%, var(--bg-2))` }}>
                        {kid.pagado ? 'Pagado' : 'Pago pendiente'}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="btn btn-sm btn-outline" onClick={() => {
                      if (daysOpenFor === kid.id) { setDaysOpenFor(null); return; }
                      setDaysOpenFor(kid.id); setDaysDraft([...(kid.days || [])]); setDiaryOpenFor(null);
                    }}>
                      <I.Calendar /> Días
                    </button>
                    <button className="btn btn-sm btn-outline" onClick={() => { openDiary(kid); setDaysOpenFor(null); }}>
                      <I.Newspaper /> Diario
                    </button>
                    <button className="icon-btn" onClick={() => setForm({ id: kid.id, nombre: kid.nombre, apellidos: kid.apellidos, edad: kid.edad || '', alergias: kid.alergias || '', observaciones: kid.observaciones || '', contacto: kid.contacto || '', recogida: kid.recogida || '', fotosRrss: !!kid.fotosRrss })} aria-label="Editar datos"><I.Edit /></button>
                  </div>
                </div>

                {daysOpenFor === kid.id && (
                  <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 12, display: 'grid', gap: 12 }}>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.55 }}>
                      Puedes apuntarle a los días que quedan y tienen plaza. Los días que ya han pasado no se
                      tocan{kid.pagado ? ', y como el campamento ya está pagado, para quitar días habla con el club' : ''}.
                    </p>
                    <CampDayPicker weeks={weeks} selected={daysDraft} onChange={setDaysDraft} bloquearPasados />
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
                      {errorDias && <span style={{ flex: 1, fontSize: 12, color: '#E5484D', fontWeight: 700 }}>{errorDias}</span>}
                      <button className="btn btn-sm btn-outline" onClick={() => setDaysOpenFor(null)}>Cancelar</button>
                      <button className="btn btn-sm btn-primary" disabled={saving} onClick={() => saveDays(kid)}>
                        {saving ? 'Guardando...' : `Guardar (${daysDraft.length} días)`}
                      </button>
                    </div>
                  </div>
                )}

                {diaryOpenFor === kid.id && (
                  <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
                    {diaryLoading && <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0 }}>Cargando diario...</p>}
                    {!diaryLoading && diary.length === 0 && <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0 }}>Aún no hay anotaciones de los monitores.</p>}
                    {!diaryLoading && diary.map(d => (
                      <div key={d.day} style={{ display: 'flex', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--line-2)', alignItems: 'flex-start' }}>
                        <span style={{
                          flexShrink: 0, fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 999,
                          color: d.asistio ? 'var(--teal)' : d.asistio === false ? 'var(--orange)' : 'var(--ink-3)',
                          background: `color-mix(in oklab, ${d.asistio ? 'var(--teal)' : d.asistio === false ? 'var(--orange)' : 'var(--ink-3)'} 12%, var(--bg-2))`,
                        }}>
                          {d.asistio ? '✓' : d.asistio === false ? '✗' : '·'}
                        </span>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', textTransform: 'capitalize' }}>{campFmtLong(d.day)}</div>
                          {d.note
                            ? <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>{d.note}</p>
                            : <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>{d.asistio ? 'Asistió — sin anotaciones.' : d.asistio === false ? 'No asistió.' : 'Sin registro.'}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {!form && (
              <div>
                <button className="btn btn-sm btn-outline" onClick={() => setForm({ ...EMPTY_KID })}>
                  <I.Plus /> Inscribir a otro hijo/a
                </button>
              </div>
            )}
          </div>
        )}

        {form && (
          <form onSubmit={submitKid} style={{ marginTop: 18, background: 'var(--bg-3)', border: '1px solid var(--line)', borderRadius: 14, padding: 18, display: 'grid', gap: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--ink)' }}>{form.id ? `Editar datos de ${form.nombre}` : 'Inscribir niño/a al campamento'}</div>
            {kidFields}
            {!form.id && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--ink)', marginBottom: 8 }}>¿Qué días asistirá?</div>
                <p style={{ fontSize: 12, color: 'var(--ink-3)', margin: '0 0 10px' }}>Puedes cambiarlos más adelante desde esta misma pantalla.</p>
                <CampDayPicker weeks={weeks} selected={form.days || []} onChange={days => setForm(f => ({ ...f, days }))} />
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-outline" onClick={() => setForm(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Guardando...' : (form.id ? 'Guardar cambios' : 'Inscribir')}</button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

function DashWallet() {
  return (
    <div className="panel">
      <h2><I.CreditCard /> Tu cartera de comisiones</h2>
      <p className="sub">Gana recompensas por cada familia que se inscriba con tu código.</p>
      <EmptyState icon={<I.CreditCard />} text="La cartera de comisiones aún no está disponible. Pronto podrás ver tu código de referido y tu saldo aquí." />
    </div>
  );
}

const CAT_COLOR = { ballet: "var(--pink)", taekwondo: "var(--teal)", ingles: "var(--blue)", robotica: "var(--yellow)", pintura: "var(--purple)", funcional: "var(--orange)", general: "var(--purple)", club: "var(--purple)", competicion: "var(--teal)" };

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const h = Math.floor(diff / 3_600_000);
  if (h < 1) return "Hace menos de 1h";
  if (h < 24) return `Hace ${h}h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Ayer";
  if (d < 7) return `Hace ${d} días`;
  return `Hace ${Math.floor(d / 7)} semana${Math.floor(d / 7) > 1 ? "s" : ""}`;
}

// Permisos y comunicaciones (ticket #170), de uno mismo y de sus hijos. Las
// comunicaciones se cambian al momento; el permiso de fotos se SOLICITA y lo
// confirma el club (hasta entonces sigue como estaba).
function SiNoFamilia({ valor, onCambio, disabled }) {
  const b = (v, t, color) => (
    <button type="button" disabled={disabled} aria-pressed={valor === v} onClick={() => onCambio(v)}
      style={{ padding: '6px 16px', fontSize: 13, fontWeight: 800, fontFamily: 'inherit', border: 0, cursor: 'pointer',
        background: valor === v ? color : 'transparent', color: valor === v ? '#fff' : 'var(--ink-2)' }}>{t}</button>
  );
  return (
    <div style={{ display: 'inline-flex', border: '1px solid var(--line)', borderRadius: 999, overflow: 'hidden', background: 'var(--bg-2)', flexShrink: 0 }}>
      {b(true, 'Sí', 'var(--teal)')}{b(false, 'No', 'var(--orange)')}
    </div>
  );
}

function PermisosFamilia() {
  const [personas, setPersonas] = useState(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(null);
  const cargar = useCallback(() => fetch('/api/me/permisos', { credentials: 'include', cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null)).then(d => d && setPersonas(d.personas || [])).catch(() => {}), []);
  useEffect(() => { cargar(); }, [cargar]);

  async function cambiar(p, campo, v) {
    setPersonas(prev => prev.map(x => (x.id === p.id ? { ...x, [campo]: v } : x)));
    const r = await fetch(`/api/me/permisos/${p.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
      body: JSON.stringify({ [campo]: v }),
    }).catch(() => null);
    setAviso(r?.ok ? 'Guardado.' : 'No se ha podido guardar. Vuelve a intentarlo.');
    if (!r?.ok) cargar();
  }
  async function pedirFotos(p, otorgar) {
    setOcupado(p.id);
    try {
      const r = await fetch(`/api/me/permisos/${p.id}/fotos`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ otorgar }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setAviso(d.error || 'No se ha podido enviar.'); return; }
      setAviso(d.anulada ? 'Solicitud anulada.' : 'Solicitud enviada. El club la revisará y te la confirmará.');
      await cargar();
    } catch { setAviso('No hay conexión con el servidor.'); }
    finally { setOcupado(null); }
  }

  if (!personas?.length) return null;
  const fmt = (f) => new Date(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
  const fila = { display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' };

  return (
    <div style={{ marginTop: 24, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
      <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--ink-3)' }}>
        Permisos y comunicaciones
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.55 }}>
        Las comunicaciones las puedes cambiar cuando quieras y se aplican al momento.
        El permiso de fotos se solicita al club, y cambia cuando el club lo confirma.
      </p>
      <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
        {personas.map(p => (
          <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 14, display: 'grid', gap: 12, background: 'var(--bg-2)' }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>{p.nombre}{p.yo ? ' (tú)' : ''}</div>
            {[
              ['comActividades', 'Comunicaciones de sus actividades', 'Avisos e información de las actividades en las que está apuntado/a (clases individuales, exámenes…). Miramos si se abren y en qué se pulsa.'],
              ['comComerciales', 'Comunicaciones comerciales', 'Novedades, eventos y ofertas de otras actividades del club. Miramos si se abren y en qué se pulsa.'],
            ].map(([campo, titulo, ayuda]) => (
              <div key={campo} style={fila}>
                <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{titulo}</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{ayuda}{p[campo] == null ? ' Aún no nos has dicho nada.' : ''}</div>
                </div>
                <SiNoFamilia valor={p[campo]} onCambio={v => cambiar(p, campo, v)} />
              </div>
            ))}
            <div style={fila}>
              <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Fotos y redes sociales</div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  Salir en fotos y vídeos que el club publica en sus redes y su web. Ahora mismo:{' '}
                  <b style={{ color: p.fotosRedes ? 'var(--teal)' : 'var(--orange)' }}>{p.fotosRedes ? 'con permiso' : 'sin permiso'}</b>.
                </div>
                {p.solicitudFotos && (
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--orange)', marginTop: 4 }}>
                    Has solicitado {p.solicitudFotos.otorgar ? 'DAR' : 'QUITAR'} el permiso el {fmt(p.solicitudFotos.at)}. Pendiente de que el club lo confirme.
                  </div>
                )}
              </div>
              {p.solicitudFotos ? (
                <button className="btn btn-sm btn-outline" disabled={ocupado === p.id} onClick={() => pedirFotos(p, null)}>Anular solicitud</button>
              ) : (
                <button className="btn btn-sm btn-outline" disabled={ocupado === p.id} onClick={() => pedirFotos(p, !p.fotosRedes)}>
                  {p.fotosRedes ? 'Solicitar quitar el permiso' : 'Solicitar dar el permiso'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {aviso && <div style={{ marginTop: 10, fontSize: 13, fontWeight: 700, color: 'var(--teal)' }}>{aviso}</div>}
    </div>
  );
}

function DashProfile({ user }) {
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(() => {
    fetch('/api/me/perfil', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return;
        setDatos(d);
        setForm({ telefono: d.telefono || '', ...Object.fromEntries(
          ['dni', 'domicilio', 'cp', 'poblacion'].map(c => [c, d.fiscales[c] || ''])) });
      })
      .catch(() => {});
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useEnVivo(cargar, { cada: 20000 });

  if (!datos || !form) {
    return <div className="panel"><h2><I.User /> Perfil de la familia</h2><EmptyState text="Cargando tus datos..." /></div>;
  }

  const cambiaFiscal = ['dni', 'domicilio', 'cp', 'poblacion']
    .some(c => (form[c] || '') !== (datos.fiscales[c] || ''));
  const necesitaVisto = datos.yaRellenados && cambiaFiscal;

  async function guardar() {
    setGuardando(true); setAviso('');
    try {
      const r = await fetch('/api/me/perfil', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) { setAviso(d.error || 'No se ha podido guardar.'); return; }
      setAviso(d.requiereVisto
        ? 'Enviado. El club tiene que dar el visto bueno al cambio; mientras tanto siguen los datos de antes.'
        : 'Datos guardados.');
      cargar();
    } catch { setAviso('No hay conexión con el servidor.'); }
    finally { setGuardando(false); }
  }

  const campo = (k, etiqueta, extra = {}) => (
    <div className="field">
      <label>{etiqueta}</label>
      <input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} {...extra} />
    </div>
  );

  return (
    <div className="panel">
      <h2><I.User /> Perfil de la familia</h2>
      <p className="sub">Tus datos de contacto y los que salen en las facturas.</p>

      {datos.pendiente && (
        <div style={{
          marginTop: 14, padding: '12px 14px', borderRadius: 12,
          background: 'color-mix(in oklab, var(--orange) 10%, transparent)',
          border: '1px solid color-mix(in oklab, var(--orange) 35%, transparent)',
        }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--orange)' }}>Tienes un cambio esperando al club</div>
          <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 4, lineHeight: 1.5 }}>
            Has pedido cambiar a: {[datos.pendiente.dni, datos.pendiente.domicilio,
              [datos.pendiente.cp, datos.pendiente.poblacion].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || '(vacío)'}.
            <br />Hasta que lo autoricen, tus facturas salen con los datos de antes.
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginTop: 16 }}>
        <div className="field"><label>Nombre</label><input value={datos.nombre || ''} readOnly /></div>
        <div className="field"><label>Apellidos</label><input value={datos.apellidos || ''} readOnly /></div>
        <div className="field"><label>Email</label><input type="email" value={datos.email || ''} readOnly /></div>
        {campo('telefono', 'Teléfono', { type: 'tel', placeholder: '600 000 000' })}
      </div>

      <div style={{ marginTop: 24, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--ink-3)' }}>
          Datos para la factura
        </div>
        <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.55 }}>
          {datos.yaRellenados
            ? 'Estos datos ya han salido en facturas emitidas, así que cambiarlos tiene que autorizarlo el club.'
            : 'Rellénalos una vez y saldrán en todas tus facturas. Después, para cambiarlos habrá que pedírselo al club.'}
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginTop: 14 }}>
          {campo('dni', 'DNI / NIF', { placeholder: '12345678Z' })}
          {campo('domicilio', 'Domicilio', { placeholder: 'Calle, número, piso' })}
          {campo('cp', 'Código postal', { placeholder: '11201' })}
          {campo('poblacion', 'Población', { placeholder: 'Algeciras' })}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 18 }}>
        <button className="btn btn-primary" disabled={guardando} onClick={guardar}>
          {guardando ? 'Guardando...' : necesitaVisto ? 'Pedir el cambio' : 'Guardar'}
        </button>
        {necesitaVisto && (
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
            El club recibirá tu petición y la revisará.
          </span>
        )}
        {aviso && <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--teal)' }}>{aviso}</span>}
      </div>

      <PermisosFamilia />

      <p style={{ marginTop: 22, fontSize: 13, color: 'var(--ink-3)' }}>
        Para cambiar otros datos de tus hijos, habla con el club.
      </p>
      {!user?.canAccessAdmin && <EliminarCuenta />}
    </div>
  );
}

// Pedir que se elimine la cuenta (#218; lo exigen Apple y Google). Secretaría lo
// completa; desde que se pide, la cuenta ya no puede entrar.
function EliminarCuenta() {
  const [abierto, setAbierto] = useState(false);
  const [pw, setPw] = useState('');
  const [motivo, setMotivo] = useState('');
  const [estado, setEstado] = useState('');
  const [hecho, setHecho] = useState(false);
  async function pedir() {
    setEstado('enviando');
    try {
      // Antes que nada, este móvil deja de recibir avisos (si no, el servicio
      // diría «vuelve a entrar en la app» al cerrarle la sesión).
      if (esApp) await desactivarAvisos();
      const r = await fetch('/api/me/cuenta/eliminar', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw, motivo }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado(d.error || 'No se ha podido enviar.'); return; }
      try { localStorage.removeItem('aim_push_dispositivo'); } catch { /* nada */ }
      window.dispatchEvent(new CustomEvent('aim-cuenta-eliminada'));
      setHecho(true);
    } catch { setEstado('No hay conexión con el servidor.'); }
  }
  if (hecho) {
    return (
      <div className="panel" style={{ marginTop: 22, borderColor: 'var(--orange)' }}>
        <h3 style={{ margin: '0 0 6px' }}>Solicitud enviada</h3>
        <p className="sub" style={{ margin: '0 0 14px' }}>
          Tu cuenta ya no puede entrar. Secretaría eliminará tus datos en un plazo de 30 días y conservará solo lo que exige la ley (las facturas).
          Si cambias de opinión, escríbenos antes de que se complete.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => { window.location.href = '/auth'; }}>Entendido</button>
      </div>
    );
  }
  return (
    <div style={{ marginTop: 26, borderTop: '1px solid var(--line)', paddingTop: 16 }}>
      {!abierto ? (
        <button type="button" onClick={() => setAbierto(true)}
          style={{ background: 'none', border: 0, padding: 0, color: 'var(--pink)', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
          Eliminar mi cuenta
        </button>
      ) : (
        <div style={{ display: 'grid', gap: 10, maxWidth: 520 }}>
          <b>Eliminar mi cuenta</b>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55 }}>
            Se avisará a secretaría, que eliminará tu cuenta y tus datos personales en un plazo de 30 días. Las facturas se
            conservan el tiempo que exige la ley. <b>Desde ahora mismo no podrás volver a entrar</b> (ni aquí, ni en la app).
            Si en tu cuenta están tus hijos con clases o recibos pendientes, el club hablará contigo antes.
          </p>
          <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700 }}>Tu contraseña
            <input type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password"
              style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', fontFamily: 'inherit', fontSize: 15 }} />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700 }}>Motivo (opcional)
            <textarea value={motivo} onChange={e => setMotivo(e.target.value)} rows={2} maxLength={1000}
              style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', fontFamily: 'inherit', fontSize: 14 }} />
          </label>
          {estado && estado !== 'enviando' && <span style={{ fontSize: 13, color: 'var(--orange)', fontWeight: 700 }}>{estado}</span>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={!pw || estado === 'enviando'} onClick={pedir}
              style={{ background: 'var(--pink)', color: '#fff' }}>{estado === 'enviando' ? 'Enviando…' : 'Pedir la eliminación'}</button>
            <button type="button" className="btn btn-outline" onClick={() => { setAbierto(false); setPw(''); setEstado(''); }}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

function DashSettings() {
  return (
    <div className="panel">
      <h2><I.Settings /> Ajustes</h2>
      <p className="sub">Qué comunicaciones quieres recibir y el permiso de fotos.</p>
      {/* Antes aquí había unos interruptores que no guardaban nada (#170). */}
      {esApp && <AjustesAvisos />}
      <PermisosFamilia />
    </div>
  );
}

// Cada sección del área con su dirección (/dashboard/pagos…): así el botón
// atrás del navegador y del móvil vuelve a la anterior.
const RUTA_SECCION = { overview: '', noticias: 'noticias', mensajes: 'mensajes', pedidos: 'pedidos', cursos: 'cursos', classes: 'clases', camp: 'campamento', attendance: 'asistencia', fotos: 'fotos', brickslab: 'brickslab', payments: 'pagos', wallet: 'cartera', profile: 'perfil', settings: 'ajustes', support: 'soporte', mas: 'mas' };
// Abajo, en la app: lo de cada día. El resto, en «Más».
const PESTANAS_APP = [
  { id: 'overview', label: 'Inicio', icon: <I.Dashboard /> },
  { id: 'classes', label: 'Clases', icon: <I.Calendar /> },
  { id: 'payments', label: 'Pagos', icon: <I.Wallet /> },
  { id: 'fotos', label: 'Fotos', icon: <I.Sparkle width={20} height={20} /> },
  { id: 'mas', label: 'Más', icon: <I.Menu /> },
];

function MasApp({ items, onIr, onSalir, user, go }) {
  return (
    <div className="panel app-mas">
      {items.map(it => (
        <button key={it.id} type="button" className="app-mas-fila" onClick={() => onIr(it.id)}>
          <span className="ico">{it.icon}</span><span>{it.label}</span><I.Chevron style={{ transform: 'rotate(-90deg)', marginLeft: 'auto', opacity: .5 }} />
        </button>
      ))}
      {user?.canAccessAdmin && (
        <button type="button" className="app-mas-fila" onClick={() => go('/admin')}>
          <span className="ico"><I.Dashboard /></span><span>Panel de admin</span>
        </button>
      )}
      <button type="button" className="app-mas-fila" onClick={onSalir} style={{ color: 'var(--pink)' }}>
        <span className="ico"><I.LogOut /></span><span>Cerrar sesión</span>
      </button>
    </div>
  );
}

export default function StudentDashboard({ user, onLogout, subroute = "overview", noticia = null }) {
  const { go } = useRouter();
  const [view, setView] = useState(subroute);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => { setView(subroute); }, [subroute]);
  // «Mensajes» sale cuando el Equipo IT le ha escrito alguna vez, con lo que
  // tenga sin leer.
  const [mensajes, setMensajes] = useState(null);
  useEffect(() => {
    let vivo = true;
    const mirar = () => fetch('/api/chats/resumen?ambito=familia', { credentials: 'include', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (vivo && d) setMensajes(d); }).catch(() => {});
    mirar();
    const t = setInterval(() => { if (!document.hidden) mirar(); }, 30000);
    return () => { vivo = false; clearInterval(t); };
  }, [view]);

  const initials = `${user?.firstName?.[0] || ""}${user?.lastName?.[0] || ""}`.toUpperCase() || "?";
  const familyLabel = user?.lastName ? `Familia ${user.lastName}` : (user?.firstName || "Mi familia");

  const navItems = [
    { id: "overview", label: "Resumen", icon: <I.Dashboard /> },
    // Todas las noticias del club, para leerlas enteras aquí (#511).
    { id: "noticias", label: "Noticias", icon: <I.Bell /> },
    { id: "classes", label: "Mis clases", icon: <I.Calendar /> },
    { id: "camp", label: "Campamento", icon: <I.Sun /> },
    { id: "attendance", label: "Asistencia", icon: <I.Check /> },
    // Las fotos del club donde sale alguien de la familia (#364).
    { id: "fotos", label: "Fotos", icon: <I.Sparkle /> },
    // Sets de LEGO y libros para reservar (#291).
    { id: "brickslab", label: "Brickslab y Biblioteca", icon: <I.Package /> },
    // Los cursos online del aula virtual (#433).
    { id: "cursos", label: "Mis cursos", icon: <I.Birrete /> },
    // Lo comprado en la tienda (#432).
    { id: "pedidos", label: "Mis pedidos", icon: <I.Package /> },
    // Lo que le escribe el Equipo IT, si le ha escrito.
    ...(mensajes?.tiene || view === 'mensajes' ? [{ id: "mensajes", label: mensajes?.sinLeer ? `Mensajes (${mensajes.sinLeer})` : "Mensajes", icon: <I.Chat /> }] : []),
    { id: "payments", label: "Pagos y recibos", icon: <I.Wallet /> },
    // Aún vacía: en la app no se enseña.
    ...(esApp ? [] : [{ id: "wallet", label: "Mi cartera", icon: <I.CreditCard /> }]),
  ];
  const settingsItems = [
    { id: "profile", label: "Perfil", icon: <I.User /> },
    { id: "settings", label: "Ajustes", icon: <I.Settings /> },
    { id: "support", label: "Soporte", icon: <I.Shield /> },
  ];

  async function handleLogout() {
    if (onLogout) await onLogout();
    else go("/");
  }

  function navTo(id) {
    setSidebarOpen(false);
    if (id === view) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const r = RUTA_SECCION[id];
    if (r === undefined) { setView(id); return; }
    go(r ? `/dashboard/${r}` : '/dashboard');
  }
  const todas = navItems.concat(settingsItems, [{ id: 'mas', label: 'Más' }]);
  const enPestana = PESTANAS_APP.some(p => p.id === view);

  return (
    <main style={{paddingTop: 0}} className={esApp ? 'dash-app' : undefined}>
      {sidebarOpen && <div className="dash-overlay" onClick={() => setSidebarOpen(false)} />}
      <div className="dash-layout">
        {!esApp && <aside className={`dash-side${sidebarOpen ? ' is-open' : ''}`}>
          <div className="brand">
            <AimLogo size="sm" auto onClick={() => go("/")} />
            <div className="role">Zona de familias</div>
          </div>

          <nav className="dash-nav">
            <div className="heading">{familyLabel}</div>
            {navItems.map(it => (
              <button key={it.id} className={view === it.id ? "is-active" : ""} onClick={() => navTo(it.id)}>
                <span className="ico">{it.icon}</span>
                <span>{it.label}</span>
              </button>
            ))}
            <div className="heading">Cuenta</div>
            {settingsItems.map(it => (
              <button key={it.id} className={view === it.id ? "is-active" : ""} onClick={() => navTo(it.id)}>
                <span className="ico">{it.icon}</span>
                <span>{it.label}</span>
              </button>
            ))}
            {/* Vuelta al panel para quien además trabaja en el club. */}
            {user?.canAccessAdmin && (
              <button onClick={() => { go("/admin"); setSidebarOpen(false); }} style={{marginTop: 16, borderTop: "1px dashed var(--line-2)", paddingTop: 16, fontWeight: 700}}>
                <span className="ico"><I.Dashboard width={16} height={16} /></span>
                <span>Panel de admin</span>
              </button>
            )}
            <button onClick={() => { go("/"); setSidebarOpen(false); }} style={{marginTop: user?.canAccessAdmin ? 8 : 16, borderTop: user?.canAccessAdmin ? 0 : "1px dashed var(--line-2)", paddingTop: user?.canAccessAdmin ? 0 : 16}}>
              <span className="ico"><I.Globe width={16} height={16} /></span>
              <span>Volver a la Web</span>
            </button>
            <button onClick={handleLogout} style={{marginTop: 8}}>
              <span className="ico"><I.LogOut /></span>
              <span>Cerrar sesión</span>
            </button>
          </nav>
        </aside>}

        <div className="dash-main">
          <div className="dash-topbar">
            <div style={{display: "flex", gap: 12, alignItems: "center"}}>
              {!esApp && (
                <button className="btn btn-icon dash-hamburger" aria-label="Menú" onClick={() => setSidebarOpen(o => !o)}>
                  <I.Menu />
                </button>
              )}
              {/* En la app, desde una sección de «Más», la flecha para volver. */}
              {esApp && !enPestana && (
                <button className="btn btn-icon" aria-label="Volver" onClick={() => window.history.back()}>
                  <I.Arrow style={{ transform: 'rotate(180deg)' }} />
                </button>
              )}
              <div>
                {!esApp && (
                  <p style={{margin: 0, fontSize: 13, color: "var(--ink-3)", fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase"}}>
                    {todas.find(i => i.id === view)?.label || "Resumen"}
                  </p>
                )}
                <h1>
                  {view === "overview"
                    ? <>{"¡Hola "}<span className="grad">{user?.firstName || ""}</span>!</>
                    : todas.find(i => i.id === view)?.label}
                </h1>
                {view === "overview" && <p style={{margin: "6px 0 0", color: "var(--ink-3)"}}>Este es el resumen de tu familia esta semana.</p>}
              </div>
            </div>
            <div style={{display: "flex", gap: 12, alignItems: "center"}}>
              <Campanita url="/api/me/notificaciones" onIr={(destino) => (String(destino).startsWith('/') ? go(destino) : navTo(destino))}
                vacio="No tienes nada pendiente ahora mismo." />
              <div className="avatar">{initials}</div>
            </div>
          </div>

          {view === "overview" && esApp && <TarjetaAvisos />}
          {view === "overview" && <DashOverview go={go} setView={navTo} />}
          {view === "noticias" && <NoticiasFamilia slug={noticia} />}
          {view === "classes" && <DashClasses />}
          {view === "camp" && <DashCamp />}
          {view === "attendance" && <DashAttendance />}
          {view === "payments" && <DashPayments />}
          {view === "wallet" && <DashWallet />}
          {view === "profile" && <DashProfile user={user} />}
          {view === "settings" && <DashSettings />}
          {view === "support" && <UserSupport user={user} />}
          {view === "fotos" && <FotosFamilia />}
          {view === "brickslab" && <BrickslabFamilia />}
          {view === "cursos" && <MisCursos />}
          {view === "pedidos" && <MisPedidos />}
          {view === "mensajes" && <Chats ambito="familia" />}
          {view === "mas" && (
            <MasApp user={user} go={go} onIr={navTo} onSalir={handleLogout}
              items={navItems.concat(settingsItems).filter(it => !PESTANAS_APP.some(p => p.id === it.id))} />
          )}
        </div>
      </div>
      {esApp && (
        <nav className="app-pestanas" aria-label="Secciones">
          {PESTANAS_APP.map(p => {
            const activa = p.id === view || (p.id === 'mas' && !enPestana);
            return (
              <button key={p.id} type="button" className={activa ? 'is-active' : ''} aria-current={activa ? 'page' : undefined} onClick={() => navTo(p.id)}>
                {p.icon}<span>{p.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </main>
  );
}
