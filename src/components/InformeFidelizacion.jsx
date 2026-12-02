import React, { useState, useEffect, useMemo } from 'react';
import { MOTIVOS_BAJA, MOTIVOS_SECUNDARIOS } from '../../motivos-baja.js';

// ─────────────────────────────────────────────────────────────────────────────
// Reportes › Bajas y seguimiento (AE-660, prioridad 4). Por qué se van los
// alumnos (lo que dicen las familias en el cuestionario) y si el seguimiento
// preventivo ayuda a que sigan. Con su propio periodo y filtros por actividad,
// grupo, profe y motivo. Las cuentas están en informe-fidelizacion.js.
// Sirve para ver tendencias, no para atribuir una baja a un profe sin contexto.
// ─────────────────────────────────────────────────────────────────────────────

const num = (n) => Number(n || 0).toLocaleString('es-ES');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
const ultimoDia = (mes) => { const [y, m] = mes.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const inicioCurso = (f) => { const [y, m] = f.split('-').map(Number); return `${m >= 9 ? y : y - 1}-09-01`; };
const nombreMes = (mes) => { const t = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, 1).toLocaleDateString('es-ES', { month: 'short' }); return t.charAt(0).toUpperCase() + t.slice(1).replace('.', ''); };
const fecha = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const COLORES = ['#5233A8', '#21B668', '#F99B35', '#00BBF4', '#FF5FA2', '#E53935', '#8D6E63', '#3E63DD', '#B45309', '#0E7490', '#AF99FF', '#64748B', '#9CA3AF', '#D4D4D8', '#BDBDBD'];
const campo = { fontFamily: 'inherit', fontSize: 13, padding: '7px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-2)', color: 'var(--ink)' };

export default function InformeFidelizacion({ mes }) {
  const [periodo, setPeriodo] = useState('mes');
  const [fechas, setFechas] = useState({ desde: '', hasta: '' });
  const [f, setF] = useState({ actividad: '', grupo: '', profe: '', motivo: '', otro: '' });
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);

  const rango = useMemo(() => {
    const finMes = [ultimoDia(mes), hoyISO()].sort()[0];
    if (periodo === 'curso') return { desde: inicioCurso(finMes), hasta: finMes };
    if (periodo === 'fechas' && fechas.desde && fechas.hasta) return fechas;
    return { desde: `${mes}-01`, hasta: finMes };
  }, [periodo, fechas, mes]);

  useEffect(() => {
    let vivo = true;
    setError(null);
    const p = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
    fetch(`/api/admin/reportes/fidelizacion?${p}`, { credentials: 'include', cache: 'no-store' })
      .then(async r => { const x = await r.json().catch(() => ({})); if (!r.ok) throw new Error(x.error || 'No se ha podido cargar.'); return x; })
      .then(x => { if (vivo) setD(x); }).catch(e => { if (vivo) setError(e.message); });
    return () => { vivo = false; };
  }, [rango.desde, rango.hasta, f.actividad, f.grupo, f.profe, f.motivo, f.otro]); // eslint-disable-line react-hooks/exhaustive-deps

  const pon = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const filtros = (
    <div style={{ display: 'grid', gap: 10, background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={periodo} onChange={e => setPeriodo(e.target.value)} style={{ ...campo, fontWeight: 700 }} aria-label="Periodo">
          <option value="mes">El mes de arriba</option><option value="curso">Todo el curso</option><option value="fechas">Entre fechas…</option>
        </select>
        {periodo === 'fechas' && <>
          <input type="date" value={fechas.desde} onChange={e => setFechas(x => ({ ...x, desde: e.target.value }))} style={campo} aria-label="Desde" />
          <input type="date" value={fechas.hasta} min={fechas.desde || undefined} onChange={e => setFechas(x => ({ ...x, hasta: e.target.value }))} style={campo} aria-label="Hasta" />
        </>}
        <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Del {fecha(rango.desde)} al {fecha(rango.hasta)}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select value={f.actividad} onChange={pon('actividad')} style={campo} aria-label="Actividad"><option value="">Todas las actividades</option>{(d?.opciones.actividades || []).map(x => <option key={x}>{x}</option>)}</select>
        <select value={f.grupo} onChange={pon('grupo')} style={campo} aria-label="Grupo"><option value="">Todos los grupos</option>{(d?.opciones.grupos || []).map(x => <option key={x}>{x}</option>)}</select>
        <select value={f.profe} onChange={pon('profe')} style={campo} aria-label="Profe"><option value="">Todos los profes</option>{(d?.opciones.profes || []).map(x => <option key={x}>{x}</option>)}</select>
        <select value={f.motivo} onChange={pon('motivo')} style={campo} aria-label="Motivo principal"><option value="">Cualquier motivo principal</option><option value="sin">Sin contestar</option>{MOTIVOS_BAJA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={f.otro} onChange={pon('otro')} style={campo} aria-label="Otro motivo"><option value="">Cualquier otro motivo</option>{MOTIVOS_SECUNDARIOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
    </div>
  );

  if (error) return <div style={{ display: 'grid', gap: 16 }}>{filtros}<p style={{ color: '#c62828' }}>{error}</p></div>;
  if (!d) return <div style={{ display: 'grid', gap: 16 }}>{filtros}<p style={{ color: 'var(--ink-3)', fontSize: 14 }}>Calculando…</p></div>;
  const nota = <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-3)' }}>Sirve para ver tendencias y dónde mejorar. Una baja no se atribuye a un profe o a una actividad sin mirar su contexto.</p>;
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {filtros}
      <h3 style={{ margin: '4px 0 -4px', fontSize: 17, fontWeight: 800 }}>Bajas</h3>
      <Bajas b={d.bajas} />
      <h3 style={{ margin: '8px 0 -4px', fontSize: 17, fontWeight: 800 }}>Seguimiento</h3>
      <Seguimiento s={d.seguimiento} />
      {nota}
    </div>
  );
}

function Cifra({ etiqueta, valor, detalle, tono }) {
  const color = tono === 'mal' ? 'var(--danger, #dc2626)' : tono === 'aviso' ? 'var(--orange)' : tono === 'bien' ? 'var(--teal)' : 'var(--ink)';
  return (
    <div style={{ flex: '1 1 170px', minWidth: 0, background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: '14px 16px', display: 'grid', gap: 4, alignContent: 'start' }}>
      <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.07em', color: 'var(--ink-3)' }}>{etiqueta}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color, lineHeight: 1.1 }}>{valor}</div>
      {detalle && <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{detalle}</div>}
    </div>
  );
}
const Cifras = ({ children }) => <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{children}</div>;
const Bloque = ({ titulo, sub, children }) => (
  <section style={{ background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, display: 'grid', gap: 12, minWidth: 0 }}>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{titulo}</h3>{sub && <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{sub}</span>}
    </div>
    {children}
  </section>
);
const Rejilla = ({ children }) => <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>{children}</div>;

// Barras horizontales con cuántos y su parte del total.
function Barras({ filas, color = 'var(--purple)', vacio = 'Ninguna en este periodo.' }) {
  if (!filas.length) return <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>{vacio}</p>;
  const max = Math.max(1, ...filas.map(x => x.n)), total = filas.reduce((s, x) => s + x.n, 0);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {filas.map(x => (
        <div key={x.nombre} style={{ display: 'grid', gap: 3 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
            <span style={{ fontWeight: 700, minWidth: 0 }}>{x.nombre}</span>
            <span style={{ whiteSpace: 'nowrap' }}><b>{num(x.n)}</b><span style={{ color: 'var(--ink-3)', fontSize: 12 }}> · {pct(x.n, total)} %</span></span>
          </div>
          <div style={{ height: 7, borderRadius: 99, background: 'var(--bg-3)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(x.n / max) * 100}%`, background: x.color || color, borderRadius: 99 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// Doce meses, cada uno con sus bajas partidas por motivo (cabe en el móvil).
function Evolucion({ evolucion, nombres }) {
  const claves = Object.keys(nombres).sort((a, b) => evolucion.reduce((s, e) => s + (e.motivos[b] || 0), 0) - evolucion.reduce((s, e) => s + (e.motivos[a] || 0), 0));
  const color = Object.fromEntries(claves.map((k, i) => [k, k === 'sin' ? '#D4D4D8' : COLORES[i % COLORES.length]]));
  const max = Math.max(1, ...evolucion.map(e => e.total));
  if (!evolucion.some(e => e.total)) return <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Ninguna baja en estos doce meses.</p>;
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end' }}>
        {evolucion.map(e => (
          <div key={e.mes} style={{ flex: 1, minWidth: 0, textAlign: 'center', display: 'grid', gap: 3 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: e.total ? 'var(--ink)' : 'var(--ink-3)' }}>{e.total || '—'}</div>
            <div style={{ height: 110, display: 'flex', flexDirection: 'column-reverse', justifyContent: 'flex-start' }}>
              <div style={{ display: 'flex', flexDirection: 'column-reverse', height: `${(e.total / max) * 100}%`, borderRadius: '4px 4px 0 0', overflow: 'hidden', margin: '0 auto', width: '70%', maxWidth: 22 }}>
                {claves.filter(k => e.motivos[k]).map(k => <div key={k} title={`${nombres[k]}: ${e.motivos[k]}`} style={{ flex: e.motivos[k], background: color[k] }} />)}
              </div>
            </div>
            <div style={{ fontSize: 10, color: 'var(--ink-3)' }}>{nombreMes(e.mes)}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, fontWeight: 700, color: 'var(--ink-2)' }}>
        {claves.map(k => <span key={k}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: color[k], marginRight: 4 }} />{nombres[k]}</span>)}
      </div>
    </div>
  );
}

function Bajas({ b }) {
  const cont = pct(b.contestadas, b.total);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Cifras>
        <Cifra etiqueta="Bajas" valor={num(b.total)} detalle="alumnos que dejan una actividad" />
        <Cifra etiqueta="Cuestionario contestado" valor={cont === null ? '—' : `${cont} %`} detalle={`${num(b.contestadas)} de ${num(b.total)} · ${num(b.porFormulario)} por correo, ${num(b.porLlamada)} en la llamada`} tono={cont !== null && cont < 50 ? 'aviso' : null} />
        <Cifra etiqueta="Sin motivo claro" valor={num(b.sinDeterminar)} detalle="sin contestar, «prefiero no indicarlo» o no determinado" tono={b.sinDeterminar ? 'aviso' : null} />
      </Cifras>
      <Rejilla>
        <Bloque titulo="Motivo principal" sub="lo que dicen las familias"><Barras filas={b.motivos.map(x => ({ ...x, color: x.k === 'sin' ? '#BDBDBD' : undefined }))} /></Bloque>
        <Bloque titulo="Otros motivos que influyeron"><Barras filas={b.otros} color="#3E63DD" vacio="Nadie ha marcado otros motivos." /></Bloque>
      </Rejilla>
      <Bloque titulo="Evolución de cada motivo" sub="los doce meses que acaban en el periodo"><Evolucion evolucion={b.evolucion} nombres={b.nombres} /></Bloque>
      <Rejilla>
        <Bloque titulo="Por actividad"><Barras filas={b.porActividad} color="var(--teal)" /></Bloque>
        <Bloque titulo="Por grupo"><Barras filas={b.porGrupo} color="var(--teal)" /></Bloque>
        <Bloque titulo="Por profe" sub="del grupo que deja"><Barras filas={b.porProfe} color="var(--teal)" /></Bloque>
        <Bloque titulo="Causa identificada por AIM" sub="la que pone la dirección"><Barras filas={b.causasAim} color="var(--orange)" vacio="Todavía sin causas puestas." /></Bloque>
      </Rejilla>
    </div>
  );
}

// Una fila de resultados: en seguimiento, siguen tras hablar con la familia y bajas.
function Resultados({ filas }) {
  if (!filas.length) return <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-3)' }}>Nadie en seguimiento en este periodo.</p>;
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {filas.map(x => (
        <div key={x.nombre} style={{ display: 'grid', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, flexWrap: 'wrap' }}>
            <b>{x.nombre}</b>
            <span style={{ color: 'var(--ink-2)' }}>{num(x.seguimientos)} en seguimiento · <span style={{ color: 'var(--teal)', fontWeight: 700 }}>{num(x.siguen)} siguen</span> · <span style={{ color: 'var(--danger, #dc2626)', fontWeight: 700 }}>{num(x.baja)} de baja</span>{x.seguimientos ? ` (${pct(x.baja, x.seguimientos)} %)` : ''}</span>
          </div>
          <div style={{ display: 'flex', height: 7, borderRadius: 99, overflow: 'hidden', background: 'var(--bg-3)' }}>
            <div style={{ width: `${pct(x.siguen, x.seguimientos)}%`, background: 'var(--teal)' }} />
            <div style={{ width: `${pct(x.baja, x.seguimientos)}%`, background: 'var(--danger, #dc2626)' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Seguimiento({ s }) {
  const pb = pct(s.baja, s.seguimientos);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Cifras>
        <Cifra etiqueta="Alumnos en seguimiento" valor={num(s.alumnos)} detalle={`${num(s.seguimientos)} seguimientos · ${num(s.abiertos)} siguen abiertos`} />
        <Cifra etiqueta="Siguen tras hablar con la familia" valor={num(s.siguen)} detalle={`de ${num(s.intervenidos)} con algún contacto`} tono={s.siguen ? 'bien' : null} />
        <Cifra etiqueta="Acaban de baja" valor={pb === null ? '—' : `${pb} %`} detalle={`${num(s.baja)} de ${num(s.seguimientos)} seguimientos`} tono={pb ? 'aviso' : null} />
      </Cifras>
      <Rejilla>
        <Bloque titulo="Qué los trajo al seguimiento" sub="las alertas"><Barras filas={s.alertas} color="var(--orange)" vacio="Nadie en seguimiento en este periodo." /></Bloque>
        <Bloque titulo="Por actividad"><Resultados filas={s.porActividad} /></Bloque>
        <Bloque titulo="Por grupo"><Resultados filas={s.porGrupo} /></Bloque>
        <Bloque titulo="Por profe"><Resultados filas={s.porProfe} /></Bloque>
      </Rejilla>
    </div>
  );
}
