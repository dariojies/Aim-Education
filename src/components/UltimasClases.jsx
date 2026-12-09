import React, { useEffect, useState } from 'react';

// Las últimas clases del alumno con su asistencia (AE-665), de un vistazo: si
// vino, llegó tarde o faltó. Lo ven también los profes (no lleva dinero).
const ESTADO = {
  present: ['Vino', 'var(--teal)', '✓'],
  late: ['Tarde', 'var(--orange)', '◷'],
  absent: ['Faltó', 'var(--danger, #dc2626)', '✕'],
};
const dia = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

export default function UltimasClases({ studentId, n = 6 }) {
  const [lista, setLista] = useState(null);
  useEffect(() => {
    let vivo = true;
    setLista(null);
    fetch(`/api/admin/alumnos/${studentId}/ultimas-clases?n=${n}`, { credentials: 'include', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : [])).then(d => { if (vivo) setLista(d); }).catch(() => { if (vivo) setLista([]); });
    return () => { vivo = false; };
  }, [studentId, n]);
  if (!lista) return null;
  const faltas = lista.filter(x => x.status === 'absent').length;
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--ink-3)' }}>Últimas {n} clases</span>
        {lista.length > 0 && <span style={{ fontSize: 12, color: faltas ? 'var(--danger, #dc2626)' : 'var(--teal)', fontWeight: 700 }}>
          {faltas ? `${faltas} falta${faltas === 1 ? '' : 's'}` : 'Sin faltas'}
        </span>}
      </div>
      {!lista.length && <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '6px 0 0' }}>Todavía no tiene asistencia apuntada.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6, marginTop: 6 }}>
        {lista.map((x, i) => {
          const [txt, col, sim] = ESTADO[x.status] || [x.status, 'var(--ink-3)', '·'];
          return (
            <div key={i} title={`${x.actividad || ''} · ${x.grupo}`} style={{ border: '1px solid var(--line)', borderLeft: `4px solid ${col}`, borderRadius: 10, padding: '6px 10px', background: 'var(--bg-2)', minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12.5 }}>
                <b style={{ textTransform: 'capitalize' }}>{dia(x.fecha)}</b>
                <b style={{ color: col }}>{sim} {txt}</b>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.grupo}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
