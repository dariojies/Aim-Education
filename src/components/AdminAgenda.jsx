import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { I } from './Icons.jsx';
import { useRouter } from '../App.jsx';
import CalendarioMovil from './CalendarioMovil.jsx';

// ─────────────────────────────────────────────────────────────────────────────
// La agenda de cada uno: lo que ya tiene ocupado ese día (las clases que da y
// los eventos donde figura como docente) y sus tareas. Las clases, los eventos
// y sus turnos se pueden llevar al calendario del móvil (#390).
//
// Es privada. No hay forma de ver la de otro: el servidor solo devuelve las de
// quien pregunta, y todas las consultas llevan su user_id.
// ─────────────────────────────────────────────────────────────────────────────

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const HOY = () => iso(new Date());

// De qué hora a qué hora se pinta el día por defecto (si no hay horario propio).
const DESDE = 8, HASTA = 24;
const selHora = { fontFamily: 'inherit', fontSize: 12, fontWeight: 700, padding: '5px 6px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-2)', color: 'var(--ink)' };
const enMinutos = (h) => { const [a, b] = String(h || '').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const ahoraHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// Etiquetas de recurrencia para "Mi día" (ticket #237).
const RECURRENCIAS_TAREA = [['', 'No se repite'], ['diaria', 'Cada día'], ['semanal', 'Cada semana'], ['mensual', 'Cada mes']];
const nombreRecurrencia = (r) => ({ diaria: 'Cada día', semanal: 'Cada semana', quincenal: 'Cada 15 días', mensual: 'Cada mes', anual: 'Cada año' }[r] || null);
const comoHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// El color de cada cosa que ocupa el día: clases, eventos y las horas del Equipo IT.
// Los bloques fijos (AE-688), en gris: ocupan, pero no son del club.
const colorOcupado = (tipo) => tipo === 'clase' ? 'var(--purple)' : tipo === 'it' ? 'var(--c-ingles)' : tipo === 'fijo' ? '#64748B' : 'var(--teal)';

const fechaLarga = (f) => new Date(f + 'T12:00:00')
    .toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const vistaFecha = (f) => new Date(String(f).slice(0, 10) + 'T12:00:00')
    .toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });

// Elegir un ticket para engancharlo a una tarea. Se puede mirar entre los
// propios, entre los que no tiene nadie —para cogerlos— o entre todos.
function ElegirTicket({ valor, onElegir, coger, onCoger, yo }) {
    const [tickets, setTickets] = useState([]);
    const [ambito, setAmbito] = useState('mios'); // 'mios' | 'sinDuenio' | 'todos'
    const [busca, setBusca] = useState('');
    const [abierto, setAbierto] = useState(false);

    useEffect(() => {
        fetch('/api/support', { credentials: 'include', cache: 'no-store' })
            .then(r => r.ok ? r.json() : null)
            .then(d => setTickets(d?.tickets || []))
            .catch(() => {});
    }, []);

    const lista = useMemo(() => {
        const q = busca.trim().toLowerCase();
        return tickets
            .filter(t => t.status === 'open')
            .filter(t => ambito === 'todos'
                || (ambito === 'mios' && (t.assigned_to === yo || t.user_id === yo || t.asignados?.some(a => a.id === yo)))
                || (ambito === 'sinDuenio' && !t.assigned_to && !t.asignados?.length))
            .filter(t => !q || `${t.id} ${t.ref || ''} ${t.subject}`.toLowerCase().includes(q))
            .slice(0, 40);
    }, [tickets, ambito, busca, yo]);

    const elegido = tickets.find(t => t.id === valor);

    if (valor && !abierto) {
        return (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>
                    {elegido?.ref || `#${valor}`}{elegido ? ` · ${elegido.subject}` : ''}
                </span>
                <button type="button" className="btn btn-sm btn-outline" onClick={() => setAbierto(true)}>Cambiar</button>
                <button type="button" className="btn btn-sm btn-outline" onClick={() => onElegir(null)}>Quitar</button>
            </div>
        );
    }

    return (
        <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[['mios', 'Míos'], ['sinDuenio', 'Sin dueño'], ['todos', 'Todos']].map(([v, l]) => (
                    <button key={v} type="button" className={`filter-pill ${ambito === v ? 'is-active' : ''}`}
                        onClick={() => setAmbito(v)}>{l}</button>
                ))}
            </div>
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por número o asunto..." />
            <div style={{ maxHeight: 190, overflowY: 'auto', display: 'grid', gap: 5 }}>
                {lista.map(t => (
                    <button key={t.id} type="button"
                        onClick={() => { onElegir(t.id, t.ref); setAbierto(false); }}
                        style={{
                            textAlign: 'left', padding: '7px 10px', borderRadius: 8, cursor: 'pointer',
                            border: '1px solid var(--line)', background: 'var(--bg-2)', fontFamily: 'inherit', fontSize: 12,
                        }}>
                        <b>{t.ref || `#${t.id}`}</b> {t.subject}
                        <span style={{ color: 'var(--ink-3)' }}>
                            {' · '}{t.priority === 'high' ? 'alta' : t.priority === 'medium' ? 'media' : 'baja'}
                            {!t.assigned_to && !t.asignados?.length ? ' · sin dueño' : ''}
                        </span>
                    </button>
                ))}
                {!lista.length && (
                    <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                        {ambito === 'mios' ? 'No tienes tickets abiertos.' : 'Ninguno con ese filtro.'}
                    </span>
                )}
            </div>
            {ambito !== 'mios' && (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={coger} onChange={e => onCoger(e.target.checked)} style={{ accentColor: 'var(--teal)' }} />
                    Asignármelo si no tiene dueño
                </label>
            )}
        </div>
    );
}

export default function AdminAgenda({ showToast, user, puedePasarLista = false }) {
    const { go } = useRouter();
    // Con ?fecha= (el aviso de una sustitución, #445) abre ese día.
    const [dia, setDia] = useState(() => { try { const f = new URLSearchParams(window.location.search).get('fecha'); return /^\d{4}-\d{2}-\d{2}$/.test(f || '') ? f : HOY(); } catch { return HOY(); } });
    const [datos, setDatos] = useState(null);
    const [cargando, setCargando] = useState(false);
    const [editando, setEditando] = useState(null); // tarea nueva o existente
    const [guardando, setGuardando] = useState(false);
    const [movil, setMovil] = useState(false); // «Sincronizar con mi móvil» (#390)
    const [fijo, setFijo] = useState(null); // bloque fijo nuevo o existente (AE-688)
    // A quién se le pueden poner tareas (la dirección y el Equipo IT): el personal.
    const [personal, setPersonal] = useState([]);
    useEffect(() => {
        if (!datos?.puedeAsignar || personal.length) return;
        fetch('/api/chats/personas', { credentials: 'include', cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null)).then(d => setPersonal(d?.personas || [])).catch(() => {});
    }, [datos?.puedeAsignar]); // eslint-disable-line react-hooks/exhaustive-deps

    const cargar = useCallback(async () => {
        setCargando(true);
        try {
            const r = await fetch(`/api/me/agenda?fecha=${dia}`, { credentials: 'include', cache: 'no-store' });
            if (r.ok) setDatos(await r.json());
        } catch { /* noop */ }
        finally { setCargando(false); }
    }, [dia]);
    useEffect(() => { cargar(); }, [cargar]);

    function moverDia(delta) {
        const d = new Date(dia + 'T12:00:00');
        d.setDate(d.getDate() + delta);
        setDia(iso(d));
    }

    async function guardar(e) {
        e.preventDefault();
        // Día de la tarea: el que se elija en el formulario (permite moverla a un
        // día futuro, ticket #236); si no, el día que se está viendo.
        const fechaTarea = editando.fecha ? String(editando.fecha).slice(0, 10) : dia;
        // No se puede poner en el pasado (ticket #236): ni un día pasado ni, si es
        // hoy, una hora que ya pasó.
        if (fechaTarea < HOY()) return alert('No puedes poner una tarea en un día que ya ha pasado.');
        if (fechaTarea === HOY() && editando.hora && editando.hora < ahoraHHMM()) {
            return alert('Esa hora ya ha pasado hoy. Elige una hora futura o déjala sin hora.');
        }
        setGuardando(true);
        try {
            const nueva = !editando.id;
            const r = await fetch(nueva ? '/api/me/tareas' : `/api/me/tareas/${editando.id}`, {
                method: nueva ? 'POST' : 'PATCH',
                headers: { 'Content-Type': 'application/json' }, credentials: 'include',
                body: JSON.stringify({ ...editando, fecha: fechaTarea }),
            });
            const d = await r.json();
            if (!r.ok) return alert(d.error || 'No se ha podido guardar.');
            if (nueva && editando.para) showToast?.(`Tarea puesta a ${personal.find(p => p.id === editando.para)?.nombre || 'esa persona'}: le llega el aviso.`);
            setEditando(null);
            await cargar();
        } catch { alert('Error de conexión.'); }
        finally { setGuardando(false); }
    }

    async function marcar(t) {
        await fetch(`/api/me/tareas/${t.id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
            body: JSON.stringify({ hecha: !t.hecha }),
        });
        setDatos(d => ({ ...d, tareas: d.tareas.map(x => x.id === t.id ? { ...x, hecha: !x.hecha } : x) }));
    }

    async function borrar(t) {
        if (!window.confirm(`¿Quitar "${t.titulo}"?`)) return;
        const r = await fetch(`/api/me/tareas/${t.id}`, { method: 'DELETE', credentials: 'include' });
        if (r.ok) { await cargar(); showToast?.('Tarea quitada.'); }
        else showToast?.((await r.json().catch(() => ({}))).error || 'No se ha podido quitar.');
    }

    // Reprogramar una tarea vencida al día que se está viendo (ticket #225): así
    // se recupera y deja de estar perdida en un día pasado. Si tenía hora fuera
    // del horario o daba error, se quita la hora para no bloquear el cambio.
    async function reprogramar(t) {
        const r = await fetch(`/api/me/tareas/${t.id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
            body: JSON.stringify({ fecha: dia, hora: null }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return showToast?.(d.error || 'No se pudo mover la tarea.');
        await cargar();
        showToast?.(`"${t.titulo}" movida a ${dia === HOY() ? 'hoy' : 'este día'}.`);
    }
    // Marcar hecha una vencida y refrescar (para que salga de la lista).
    async function marcarYRecargar(t) { await marcar(t); await cargar(); }

    // Cambiar el horario de trabajo propio: entre qué horas se pinta el día y se
    // pueden poner tareas (ticket #217).
    async function guardarJornada(horaInicio, horaFin) {
        const r = await fetch('/api/me/agenda-config', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
            body: JSON.stringify({ horaInicio, horaFin }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return showToast?.(d.error || 'No se pudo guardar el horario.');
        await cargar();
    }

    // Lo que ocupa cada franja: las clases y los eventos son intocables, las
    // tareas con hora se pintan encima de su hueco.
    const ocupado = [
        ...(datos?.clases || []).map(c => ({ ...c, tipo: 'clase', nombre: c.grupo,
          // Sustituciones (#445): a quién cubre, o quién le cubre a él.
          detalle: [c.sustituyeA ? `Sustituyes a ${c.sustituyeA}` : c.sustituto ? `Te sustituye ${c.sustituto}` : null, c.actividad, c.aula].filter(Boolean).join(' · ') })),
        ...(datos?.eventos || []).map(e => ({ ...e, tipo: 'evento', nombre: e.titulo, detalle: e.lugar })),
        // Las horas del Equipo IT, tal y como se planificaron en su apartado: ese
        // rato está ocupado y es lo que hay que fichar.
        ...(datos?.it || []).map(x => ({ ...x, tipo: 'it', nombre: 'Equipo IT', detalle: x.nota || 'Horas planificadas' })),
        // Los bloques fijos de cada semana (AE-688): guardias, reuniones…
        ...(datos?.fijos || []).map(x => ({ ...x, tipo: 'fijo', nombre: x.titulo, detalle: x.lugar || 'Bloque fijo' })),
    ].filter(x => x.hora);
    // Abrir un bloque fijo para cambiarlo (con sus días y fechas, que no vienen en el día).
    async function abrirFijo(fijoId) {
        try {
            const r = await fetch('/api/me/agenda-fijos', { credentials: 'include', cache: 'no-store' });
            const d = await r.json();
            const b = (d.fijos || []).find(x => x.id === fijoId);
            if (b) setFijo({ ...b, desde: b.desde || '', hasta: b.hasta || '', lugar: b.lugar || '' });
        } catch { showToast?.('No se ha podido abrir.'); }
    }

    // Lo que no tiene hora (o el día de cierre): va arriba, «todo el día».
    const todoElDia = (datos?.eventos || []).filter(e => !e.hora);

    const conHora = (datos?.tareas || []).filter(t => t.hora);
    const sinHora = (datos?.tareas || []).filter(t => !t.hora);
    const vencidas = datos?.vencidas || [];
    // Las que ha puesto a otros (sin hacer y las hechas de la última semana).
    const puestas = datos?.puestas || [];

    // El día se pinta entre las horas del horario de trabajo de cada uno
    // (ticket #217), no de 8 a 22 fijo. Por defecto 8:00–00:00.
    const desdeH = datos?.config?.horaInicio ?? DESDE;
    const hastaH = datos?.config?.horaFin ?? HASTA;

    // Una franja por hora. Dentro de cada una se listan las cosas que empiezan ahí.
    const franjas = [];
    for (let h = desdeH; h < hastaH; h++) {
        const desde = h * 60, hasta = desde + 60;
        const dentro = (x) => enMinutos(x.hora) >= desde && enMinutos(x.hora) < hasta;
        franjas.push({
            hora: comoHora(desde),
            ocupado: ocupado.filter(dentro),
            tareas: conHora.filter(dentro),
            // Lo que empezó antes y sigue en esta hora (una guardia de 9 a 12, una
            // clase de hora y media): esa hora tampoco está libre.
            sigue: ocupado.filter(x => x.horaFin && enMinutos(x.hora) < desde && enMinutos(x.horaFin) > desde),
        });
    }
    // Tareas que quedaron fuera del horario (p. ej. de antes de configurarlo):
    // se enseñan aparte para que no se pierda ninguna.
    const fueraDeHorario = conHora.filter(t => {
        const m = enMinutos(t.hora);
        return m < desdeH * 60 || m >= hastaH * 60;
    });

    const libres = franjas.filter(f => !f.ocupado.length && !f.tareas.length && !f.sigue.length).length;
    const hechas = (datos?.tareas || []).filter(t => t.hecha).length;

    const abrirEn = (hora) => setEditando({ titulo: '', hora, horaFin: '', notas: '', fecha: dia, recurrencia: '' });

    return (
        <div style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="btn btn-icon" onClick={() => moverDia(-1)} aria-label="Día anterior">‹</button>
                <input type="date" value={dia} onChange={e => e.target.value && setDia(e.target.value)}
                    style={{ fontFamily: 'inherit', fontSize: 14, fontWeight: 700, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-2)', color: 'var(--ink)' }} />
                <button className="btn btn-icon" onClick={() => moverDia(1)} aria-label="Día siguiente">›</button>
                {dia !== HOY() && <button className="btn btn-sm btn-outline" onClick={() => setDia(HOY())}>Hoy</button>}
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-2)', textTransform: 'capitalize' }}>{fechaLarga(dia)}</span>
                <div style={{ flex: 1 }} />
                {/* Horario de trabajo: entre estas horas se pinta el día y puedes
                    ponerte tareas (ticket #217). */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ink-3)' }}
                    title="Tu horario de trabajo: solo puedes ponerte tareas entre estas horas.">
                    <span style={{ fontWeight: 700 }}>Mi horario</span>
                    <select value={desdeH} onChange={e => guardarJornada(Number(e.target.value), hastaH)} style={selHora}>
                        {Array.from({ length: 24 }, (_, h) => h).map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                    </select>
                    <span>–</span>
                    <select value={hastaH} onChange={e => guardarJornada(desdeH, Number(e.target.value))} style={selHora}>
                        {Array.from({ length: 24 }, (_, i) => i + 1).map(h => <option key={h} value={h}>{h >= 24 ? '00:00' : `${String(h).padStart(2, '0')}:00`}</option>)}
                    </select>
                </div>
                {/* Pasar lista desde Mi día (#360), sin quitarlo de Clases. */}
                {puedePasarLista && (
                    <button className="btn btn-sm btn-outline" onClick={() => go(`/admin/clases/lista${dia !== HOY() ? `?fecha=${dia}` : ''}`)} title="Las listas de las clases de este día">
                        <I.Check /> Pasar lista
                    </button>
                )}
                <button className="btn btn-sm btn-outline" onClick={() => setMovil(true)} title="Tus clases, eventos y turnos en el calendario del móvil">
                    <I.Calendar width={14} height={14} /> Sincronizar con mi móvil
                </button>
                <button className="btn btn-sm btn-outline" onClick={() => setFijo({ titulo: '', lugar: '', dias: [], inicio: '', fin: '', desde: '', hasta: '' })}
                    title="Algo que te ocupa cada semana a la misma hora: una guardia, una reunión…"><I.Plus /> Bloque fijo</button>
                <button className="btn btn-sm btn-primary" onClick={() => abrirEn('')}><I.Plus /> Nueva tarea</button>
            </div>

            {/* Día de cierre del centro y eventos sin hora (#390): no tienen hueco
                en las horas, así que van aquí arriba. */}
            {(datos?.cierre || todoElDia.length > 0) && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {datos?.cierre && (
                        <div style={{ background: 'color-mix(in oklab, var(--orange) 12%, var(--bg-2))', borderLeft: '3px solid var(--orange)', borderRadius: 8, padding: '8px 12px', fontSize: 13 }}>
                            <b>Centro cerrado: {datos.cierre.nombre}</b>
                            <span style={{ color: 'var(--ink-3)' }}> · {dia === HOY() ? 'hoy' : 'ese día'} no hay clases</span>
                        </div>
                    )}
                    {todoElDia.map(e => (
                        <div key={e.id} style={{ background: `color-mix(in oklab, ${colorOcupado('evento')} 12%, var(--bg-2))`, borderLeft: `3px solid ${colorOcupado('evento')}`, borderRadius: 8, padding: '8px 12px', fontSize: 13 }}>
                            <b>{e.titulo}</b>
                            <span style={{ color: 'var(--ink-3)' }}>
                                {' · evento'}{e.hasta ? ` · del ${vistaFecha(e.desde)} al ${vistaFecha(e.hasta)}` : ''}{e.horaTexto ? ` · ${e.horaTexto}` : ''}{e.lugar ? ` · ${e.lugar}` : ''}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            <div className="kpis">
                <KPI label="Clases" valor={String((datos?.clases || []).length)} pie="que das hoy" />
                <KPI label="Tareas" valor={String((datos?.tareas || []).length)} pie={`${hechas} hechas`} />
                <KPI label="Horas libres" valor={String(libres)} pie={`de ${hastaH - desdeH} del día`} />
            </div>

            {cargando && <p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Cargando...</p>}

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(240px, 1fr)', gap: 18, alignItems: 'start' }}>
                {/* El día, hora a hora */}
                <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
                    {franjas.map((f, i) => {
                        const libre = !f.ocupado.length && !f.tareas.length && !f.sigue.length;
                        return (
                            <div key={f.hora} style={{
                                display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr)', gap: 12,
                                borderTop: i ? '1px solid var(--line)' : 'none',
                                minHeight: 46, alignItems: 'stretch',
                            }}>
                                <div style={{ padding: '10px 0 10px 14px', fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
                                    {f.hora}
                                </div>
                                <div style={{ padding: '6px 12px 6px 0', display: 'grid', gap: 6, alignContent: 'center' }}>
                                    {f.ocupado.map(o => (
                                        <div key={o.id}
                                            role={(o.tipo === 'clase' && puedePasarLista && o.grupoId) || o.tipo === 'fijo' ? 'button' : undefined}
                                            tabIndex={(o.tipo === 'clase' && puedePasarLista && o.grupoId) || o.tipo === 'fijo' ? 0 : undefined}
                                            title={o.tipo === 'clase' && puedePasarLista && o.grupoId ? 'Pasar lista de esta clase' : o.tipo === 'fijo' ? 'Cambiar o quitar este bloque fijo' : undefined}
                                            onClick={o.tipo === 'clase' && puedePasarLista && o.grupoId ? () => go(`/admin/clases/lista/${o.grupoId}?fecha=${dia}`) : o.tipo === 'fijo' ? () => abrirFijo(o.fijoId) : undefined}
                                            onKeyDown={o.tipo === 'clase' && puedePasarLista && o.grupoId ? (e) => { if (e.key === 'Enter') go(`/admin/clases/lista/${o.grupoId}?fecha=${dia}`); } : o.tipo === 'fijo' ? (e) => { if (e.key === 'Enter') abrirFijo(o.fijoId); } : undefined}
                                            style={{
                                            background: `color-mix(in oklab, ${colorOcupado(o.tipo)} 12%, var(--bg-2))`,
                                            borderLeft: `3px solid ${colorOcupado(o.tipo)}`,
                                            borderRadius: 8, padding: '8px 10px',
                                            cursor: (o.tipo === 'clase' && puedePasarLista && o.grupoId) || o.tipo === 'fijo' ? 'pointer' : 'default',
                                        }}>
                                            <div style={{ fontWeight: 800, fontSize: 13 }}>{o.nombre}</div>
                                            <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                                                {[o.hora && `${o.hora}${o.horaFin ? `–${o.horaFin}` : ''}`, o.detalle].filter(Boolean).join(' · ')}
                                                {o.tipo === 'evento' ? ' · evento' : ''}
                                                {o.tipo === 'fijo' && o.lugar ? ' · cada semana' : ''}
                                                {o.tipo === 'evento' && o.hasta ? ` · del ${vistaFecha(o.desde)} al ${vistaFecha(o.hasta)}` : ''}
                                            </div>
                                        </div>
                                    ))}
                                    {f.sigue.map(o => (
                                        <div key={`sigue-${o.id}`} style={{ borderLeft: `3px solid ${colorOcupado(o.tipo)}`, padding: '4px 10px', fontSize: 11, color: 'var(--ink-3)' }}>
                                            Sigue: {o.nombre} (hasta las {o.horaFin})
                                        </div>
                                    ))}
                                    {f.tareas.map(t => (
                                        <TareaFila key={t.id} t={t} onMarcar={marcar} onEditar={setEditando} onBorrar={borrar} onIrTicket={(id) => go(`/admin/soporte/${id}`)} />
                                    ))}
                                    {libre && (
                                        <button onClick={() => abrirEn(f.hora)} style={{
                                            textAlign: 'left', border: '1px dashed var(--line-2)', background: 'transparent',
                                            borderRadius: 8, padding: '7px 10px', cursor: 'pointer',
                                            color: 'var(--ink-3)', fontSize: 12, fontFamily: 'inherit',
                                        }}>
                                            + Poner algo a las {f.hora}
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Columna derecha: sin hora, vencidas y fuera de horario, apiladas.
                    Van juntas en un contenedor para que no caigan bajo las horas. */}
                <div style={{ display: 'grid', gap: 18, alignItems: 'start' }}>
                {/* Lo que hay que hacer sin hora concreta */}
                <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 18, display: 'grid', gap: 10 }}>
                    <div>
                        <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>Sin hora</h3>
                        <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>
                            Cosas del día que da igual cuándo.
                        </p>
                    </div>
                    {sinHora.map(t => (
                        <TareaFila key={t.id} t={t} onMarcar={marcar} onEditar={setEditando} onBorrar={borrar} onIrTicket={(id) => go(`/admin/soporte/${id}`)} />
                    ))}
                    {!sinHora.length && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Nada apuntado.</p>}
                    <button className="btn btn-sm btn-outline" onClick={() => abrirEn('')}><I.Plus /> Añadir</button>
                </div>

                {/* Tareas vencidas: de días anteriores sin terminar (ticket #225).
                    Salen aquí para reprogramarlas o hacerlas, y que ninguna quede
                    olvidada en el calendario. */}
                {vencidas.length > 0 && (
                    <div style={{ background: 'color-mix(in oklab, var(--red, #dc2626) 8%, var(--bg-2))', border: '1px solid color-mix(in oklab, var(--red, #dc2626) 30%, var(--line))', borderRadius: 16, padding: 18, display: 'grid', gap: 10 }}>
                        <div>
                            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800, color: 'var(--red, #dc2626)' }}>
                                Tareas vencidas ({vencidas.length})
                            </h3>
                            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>
                                De días anteriores, sin terminar. Pásalas a este día o márcalas hechas.
                            </p>
                        </div>
                        {vencidas.map(t => (
                            <div key={t.id} style={{ display: 'grid', gap: 4 }}>
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--red, #dc2626)' }}>
                                    Vencía el {vistaFecha(t.fecha)}{t.hora ? ` · ${t.hora}` : ''}
                                </span>
                                <TareaFila t={t} onMarcar={marcarYRecargar} onEditar={setEditando} onBorrar={borrar} onIrTicket={(id) => go(`/admin/soporte/${id}`)} />
                                <button className="btn btn-sm btn-outline" style={{ justifySelf: 'start' }} onClick={() => reprogramar(t)}>
                                    Pasar a {dia === HOY() ? 'hoy' : 'este día'}
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {/* Las tareas que ha puesto a otros: cómo van. */}
                {(puestas.length > 0 || datos?.puedeAsignar) && (
                    <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 18, display: 'grid', gap: 10 }} data-puestas>
                        <div>
                            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>Tareas que has puesto</h3>
                            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>
                                A otros del equipo, sin ticket. Te avisamos cuando las hacen.
                            </p>
                        </div>
                        {puestas.map(t => (
                            <TareaFila key={t.id} t={t} onMarcar={async (x) => { await marcar(x); await cargar(); }} onEditar={setEditando} onBorrar={borrar} onIrTicket={(id) => go(`/admin/soporte/${id}`)} />
                        ))}
                        {!puestas.length && <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Ninguna ahora mismo.</p>}
                        {datos?.puedeAsignar && (
                            <button className="btn btn-sm btn-outline" onClick={() => setEditando({ titulo: '', hora: '', horaFin: '', notas: '', fecha: dia, recurrencia: '', para: '' , elegirPara: true })}>
                                <I.Plus /> Poner una tarea a alguien
                            </button>
                        )}
                    </div>
                )}

                {/* Tareas que quedaron fuera del horario: se enseñan aquí para que
                    no se pierda ninguna. Se pueden editar (cambiarles la hora) o quitar. */}
                {fueraDeHorario.length > 0 && (
                    <div style={{ background: 'color-mix(in oklab, var(--orange) 8%, var(--bg-2))', border: '1px solid color-mix(in oklab, var(--orange) 30%, var(--line))', borderRadius: 16, padding: 18, display: 'grid', gap: 10 }}>
                        <div>
                            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800, color: 'var(--orange)' }}>Fuera de tu horario</h3>
                            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>
                                A una hora que ya no entra en tu día. Cámbiales la hora o amplía tu horario arriba.
                            </p>
                        </div>
                        {fueraDeHorario.map(t => (
                            <TareaFila key={t.id} t={t} onMarcar={marcar} onEditar={setEditando} onBorrar={borrar} onIrTicket={(id) => go(`/admin/soporte/${id}`)} />
                        ))}
                    </div>
                )}
                </div>
            </div>

            {movil && <CalendarioMovil onCerrar={() => setMovil(false)} showToast={showToast} />}
            {fijo && <BloqueFijo valor={fijo} onCerrar={() => setFijo(null)} onGuardado={() => { setFijo(null); cargar(); }} showToast={showToast} />}

            {editando && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'grid', placeItems: 'center', padding: 20 }}
                    onClick={e => { if (e.target === e.currentTarget) setEditando(null); }}>
                    {/* Nunca más alta que la pantalla: con la lista de tickets, el «Guardar» se salía por abajo. */}
                    <form onSubmit={guardar} style={{ background: 'var(--bg-2)', borderRadius: 20, width: '100%', maxWidth: 460, maxHeight: 'calc(100dvh - 40px)', overflowY: 'auto', padding: '24px 24px 0', display: 'grid', gap: 14 }}>
                        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                            {editando.id ? 'Cambiar la tarea' : 'Nueva tarea'}
                        </h3>
                        {/* Para quién: secretaría, la dirección y el Equipo IT pueden ponérsela a cualquiera del personal. */}
                        {!editando.id && datos?.puedeAsignar && (
                            <div className="field">
                                <label>Para quién</label>
                                <select value={editando.para || ''} autoFocus={!!editando.elegirPara} required={!!editando.elegirPara}
                                    onChange={e => setEditando({ ...editando, para: e.target.value })}
                                    style={{ fontFamily: 'inherit', fontSize: 14, padding: '9px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--ink)' }}>
                                    <option value="">{editando.elegirPara ? 'Elige a quién…' : 'Para mí'}</option>
                                    {personal.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                                </select>
                                {editando.para && <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>Le sale en su Mi día y le llega el aviso. Cuando la haga, te avisamos.</span>}
                            </div>
                        )}
                        {editando.id && (editando.asignadaPor || editando.para) && (
                            <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>
                                {editando.asignadaPor ? `Te la ha puesto ${editando.asignadaPor.nombre}.` : `Es de ${editando.para.nombre}: la has puesto tú.`}
                            </p>
                        )}
                        <div className="field">
                            <label>Qué hay que hacer</label>
                            <input autoFocus={!editando.elegirPara} value={editando.titulo || ''} required
                                onChange={e => setEditando({ ...editando, titulo: e.target.value })} />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <div className="field">
                                {/* Día de la tarea: se puede mover a un día futuro (ticket #236).
                                    No deja elegir un día pasado. */}
                                <label>Qué día</label>
                                <input type="date" min={HOY()}
                                    value={editando.fecha ? String(editando.fecha).slice(0, 10) : dia}
                                    onChange={e => e.target.value && setEditando({ ...editando, fecha: e.target.value })} />
                            </div>
                            <div className="field">
                                {/* Repetir la tarea (ticket #237): al marcarla hecha se crea sola
                                    la del siguiente periodo. */}
                                <label>Repetir</label>
                                <select value={editando.recurrencia || ''}
                                    onChange={e => setEditando({ ...editando, recurrencia: e.target.value })}
                                    style={{ fontFamily: 'inherit', fontSize: 14, padding: '9px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--ink)' }}>
                                    {RECURRENCIAS_TAREA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                </select>
                            </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <div className="field">
                                <label>A qué hora</label>
                                <input type="time" value={editando.hora || ''}
                                    onChange={e => setEditando({ ...editando, hora: e.target.value })} />
                                <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>Vacío: sin hora.</span>
                            </div>
                            <div className="field">
                                <label>Hasta</label>
                                <input type="time" value={editando.horaFin || ''}
                                    onChange={e => setEditando({ ...editando, horaFin: e.target.value })} />
                            </div>
                        </div>
                        {!(editando.para && typeof editando.para === 'object') && <div className="field">
                            <label>Ticket de soporte</label>
                            <ElegirTicket
                                valor={editando.ticketId || null}
                                onElegir={(id, ref) => setEditando(e => ({
                                    ...e, ticketId: id,
                                    // Si la tarea no tiene nombre todavía, se le pone el del ticket.
                                    titulo: e.titulo?.trim() ? e.titulo : (id ? `Ticket ${ref || `#${id}`}` : ''),
                                }))}
                                coger={editando.cogerTicket !== false && !editando.para}
                                onCoger={(v) => setEditando(e => ({ ...e, cogerTicket: v }))}
                                yo={user?.id} />
                        </div>}

                        <div className="field">
                            <label>Notas</label>
                            <textarea rows={2} value={editando.notas || ''}
                                onChange={e => setEditando({ ...editando, notas: e.target.value })}
                                style={{ width: '100%', fontFamily: 'inherit', fontSize: 14, padding: 12, background: 'var(--bg-3)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)', resize: 'vertical' }} />
                        </div>
                        {/* Los botones, siempre a la vista aunque haya que bajar. */}
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', position: 'sticky', bottom: 0, background: 'var(--bg-2)', padding: '12px 0 20px', borderTop: '1px solid var(--line)' }}>
                            <button type="button" className="btn btn-sm btn-outline" onClick={() => setEditando(null)}>Cancelar</button>
                            <button type="submit" className="btn btn-sm btn-primary" disabled={guardando}>
                                {guardando ? 'Guardando...' : 'Guardar'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}

// Un bloque fijo de la agenda (AE-688): lo que ocupa cada semana a la misma hora
// y no es una clase ni una tarea (una guardia, una coordinación, una reunión).
// No lleva alumnos ni se marca como hecho: solo ocupa su hueco.
const DIAS_FIJO = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
function BloqueFijo({ valor, onCerrar, onGuardado, showToast }) {
    const [b, setB] = useState(valor);
    const [guardando, setGuardando] = useState(false);
    const campo = { fontFamily: 'inherit', fontSize: 14, padding: '9px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--ink)' };
    async function guardar(e) {
        e.preventDefault();
        setGuardando(true);
        try {
            const r = await fetch(b.id ? `/api/me/agenda-fijos/${b.id}` : '/api/me/agenda-fijos', {
                method: b.id ? 'PUT' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) return showToast?.(d.error || 'No se ha podido guardar.');
            showToast?.(b.id ? 'Bloque fijo cambiado.' : 'Bloque fijo añadido.');
            onGuardado();
        } finally { setGuardando(false); }
    }
    async function quitar() {
        if (!window.confirm(`¿Quitar «${b.titulo}» de tu agenda? Deja de salir todas las semanas.`)) return;
        const r = await fetch(`/api/me/agenda-fijos/${b.id}`, { method: 'DELETE', credentials: 'include' });
        if (!r.ok) return showToast?.('No se ha podido quitar.');
        showToast?.('Bloque fijo quitado.');
        onGuardado();
    }
    const dias = b.dias || [];
    return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'grid', placeItems: 'center', padding: 20 }}
            onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
            <form onSubmit={guardar} style={{ background: 'var(--bg-2)', borderRadius: 20, width: '100%', maxWidth: 460, maxHeight: 'calc(100dvh - 40px)', overflowY: 'auto', padding: 24, display: 'grid', gap: 14 }}>
                <div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{b.id ? 'Cambiar el bloque fijo' : 'Nuevo bloque fijo'}</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--ink-3)' }}>
                        Algo que te ocupa cada semana a la misma hora: una guardia, una coordinación, una reunión… Sale en Mi día y en el calendario del móvil, sin alumnos ni marcarlo como hecho.
                    </p>
                </div>
                <div className="field">
                    <label>Qué es</label>
                    <input autoFocus value={b.titulo} required maxLength={120} placeholder="Guardia / Coordinación STEM" onChange={e => setB({ ...b, titulo: e.target.value })} style={campo} />
                </div>
                <div className="field">
                    <label>Dónde <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}>(si quieres)</span></label>
                    <input value={b.lugar} maxLength={120} placeholder="Colegio Huerta de la Cruz" onChange={e => setB({ ...b, lugar: e.target.value })} style={campo} />
                </div>
                <div className="field">
                    <label>Qué días</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {DIAS_FIJO.map((l, i) => (
                            <button key={i} type="button" title={NOMBRES_DIA[i]} aria-pressed={dias.includes(i)}
                                className={`filter-pill ${dias.includes(i) ? 'is-active' : ''}`} style={{ minWidth: 40 }}
                                onClick={() => setB({ ...b, dias: dias.includes(i) ? dias.filter(x => x !== i) : [...dias, i].sort() })}>{l}</button>
                        ))}
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div className="field" style={{ flex: '1 1 120px' }}>
                        <label>De</label>
                        <input type="time" required value={b.inicio} onChange={e => setB({ ...b, inicio: e.target.value })} style={campo} />
                    </div>
                    <div className="field" style={{ flex: '1 1 120px' }}>
                        <label>A</label>
                        <input type="time" required value={b.fin} onChange={e => setB({ ...b, fin: e.target.value })} style={campo} />
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div className="field" style={{ flex: '1 1 150px' }}>
                        <label>Desde <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}>(si quieres)</span></label>
                        <input type="date" value={b.desde} onChange={e => setB({ ...b, desde: e.target.value })} style={campo} />
                    </div>
                    <div className="field" style={{ flex: '1 1 150px' }}>
                        <label>Hasta <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}>(si quieres)</span></label>
                        <input type="date" value={b.hasta} onChange={e => setB({ ...b, hasta: e.target.value })} style={campo} />
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}>
                    {b.id ? <button type="button" className="btn btn-sm btn-outline" style={{ color: 'var(--red, #E5484D)' }} onClick={quitar}>Quitar</button> : <span />}
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button type="button" className="btn btn-outline" onClick={onCerrar}>Cancelar</button>
                        <button type="submit" className="btn btn-primary" disabled={guardando || !dias.length}>{guardando ? 'Guardando…' : 'Guardar'}</button>
                    </div>
                </div>
            </form>
        </div>
    );
}

function TareaFila({ t, onMarcar, onEditar, onBorrar, onIrTicket }) {
    return (
        <div style={{
            display: 'flex', gap: 8, alignItems: 'center',
            background: 'var(--bg-3)', borderLeft: `3px solid ${t.hecha ? 'var(--teal)' : 'var(--orange)'}`,
            borderRadius: 8, padding: '7px 10px',
        }}>
            <input type="checkbox" checked={!!t.hecha} onChange={() => onMarcar(t)}
                style={{ accentColor: 'var(--teal)', cursor: 'pointer', flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                    fontWeight: 700, fontSize: 13,
                    textDecoration: t.hecha ? 'line-through' : 'none',
                    color: t.hecha ? 'var(--ink-3)' : 'var(--ink)',
                }}>{t.titulo}</div>
                {(t.hora || t.notas) && (
                    <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                        {[t.hora && `${t.hora}${t.horaFin ? `–${t.horaFin}` : ''}`, t.notas].filter(Boolean).join(' · ')}
                    </div>
                )}
                {/* Puesta entre el personal: quién se la puso, o para quién es. */}
                {(t.asignadaPor || t.para) && (
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--orange)' }}>
                        {t.asignadaPor ? `Te la ha puesto ${t.asignadaPor.nombre}` : `Para ${t.para.nombre} · ${vistaFecha(t.fecha)}${t.hecha ? ' · hecha ✓' : ''}`}
                    </div>
                )}
                {t.recurrencia && (
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--purple)' }} title="Se repite: al marcarla hecha aparece la siguiente">
                        🔁 {nombreRecurrencia(t.recurrencia)}
                    </div>
                )}
                {t.ticket && (
                    <button type="button" onClick={() => onIrTicket(t.ticket.id)}
                        title={t.ticket.asunto}
                        style={{
                            marginTop: 3, padding: '2px 8px', borderRadius: 999, cursor: 'pointer',
                            border: '1px solid var(--line)', background: 'var(--bg-2)',
                            fontFamily: 'inherit', fontSize: 10, fontWeight: 800, color: 'var(--purple)',
                            maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        }}>
                        {t.ticket.ref || `#${t.ticket.id}`} · {t.ticket.asunto}
                    </button>
                )}
            </div>
            <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => onEditar(t)} aria-label="Cambiar"><I.Edit /></button>
            {/* La que le pusieron la quita quien la puso. */}
            {!t.asignadaPor && <button className="icon-btn danger" style={{ width: 26, height: 26 }} onClick={() => onBorrar(t)} aria-label="Quitar"><I.Trash /></button>}
        </div>
    );
}

function KPI({ label, valor, pie }) {
    return (
        <div style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 18px' }}>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--ink-3)' }}>{label}</div>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 26, lineHeight: 1.1, color: 'var(--ink)' }}>{valor}</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{pie}</div>
        </div>
    );
}
