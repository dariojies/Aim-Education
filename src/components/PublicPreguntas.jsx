import React, { useState, useEffect, useMemo } from 'react';
import { I } from './Icons.jsx';
import { AimHeader, AimFooter, MagicText } from './Shared.jsx';
import { useRouter } from '../App.jsx';
import { preguntasFrecuentes, TELEFONO } from '../preguntasFrecuentes.js';

// ─────────────────────────────────────────────────────────────────────────────
// Preguntas frecuentes (/preguntas, auditoría SEO de dic. 2026): lo que nos
// preguntan las familias antes de llamar. Los textos, en preguntasFrecuentes.js
// (los mismos que lee Google en seo.js).
// ─────────────────────────────────────────────────────────────────────────────

function Respuesta({ r, go }) {
  return (
    <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.6, color: 'var(--ink-2)' }}>
      {r.map((x, i) => (typeof x === 'string' ? <React.Fragment key={i}>{x}</React.Fragment> : (
        <a key={i} href={x.href} onClick={(e) => { e.preventDefault(); go(x.href); }} style={{ color: 'var(--purple)', fontWeight: 700 }}>{x.a}</a>
      )))}
    </p>
  );
}

// Una columna por temas; cada pregunta se abre al tocarla (el texto está en la
// página aunque esté cerrada: Google lo lee igual).
function Acordeon({ temas, go }) {
  return (
    <div style={{ maxWidth: 820, margin: '0 auto', display: 'grid', gap: 34 }}>
      {temas.map(t => (
        <section key={t.id}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 10, height: 10, borderRadius: 99, background: t.color }} />{t.tema}
          </h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {t.preguntas.map(q => (
              <details key={q.p} className="faq-item" style={{ background: 'var(--bg-2, #fff)', border: '1px solid var(--line)', borderRadius: 16, padding: '4px 18px' }}>
                <summary style={{ cursor: 'pointer', padding: '14px 0', fontWeight: 800, fontSize: 16.5, listStyle: 'none', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                  {q.p}<span className="faq-mas" aria-hidden="true" style={{ color: t.color, fontSize: 22, lineHeight: 1 }}>+</span>
                </summary>
                <div style={{ padding: '0 0 16px' }}><Respuesta r={q.r} go={go} /></div>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function PublicPreguntas() {
  const { go } = useRouter();
  const [precios, setPrecios] = useState({});
  useEffect(() => {
    fetch('/api/landing').then(r => (r.ok ? r.json() : null))
      .then(d => setPrecios({ pase: d?.paseExplorador || null, matricula: d?.matricula || null })).catch(() => {});
  }, []);
  const temas = useMemo(() => preguntasFrecuentes(precios), [precios]);

  return (
    <>
      <AimHeader route="faq" />
      <main style={{ paddingTop: 0 }}>
        <section className="block tight">
          <div className="container">
            <div style={{ textAlign: 'center', maxWidth: 720, margin: '0 auto 34px' }}>
              <span className="eyebrow purple">Preguntas frecuentes</span>
              <h1 className="title-display">Lo que nos preguntan <MagicText>las familias.</MagicText></h1>
              <p className="section-lede" style={{ margin: '14px auto 0' }}>
                Edades, cómo probar, precios, horarios y cómo funcionan las clases en Aim Education, en Algeciras.
              </p>
            </div>
            <Acordeon temas={temas} go={go} />
          </div>
        </section>

        <section className="block tight" style={{ background: 'var(--bg-3)' }}>
          <div className="container" style={{ textAlign: 'center', maxWidth: 640 }}>
            <h2 className="section-title">¿No encuentras tu pregunta?</h2>
            <p className="section-lede" style={{ margin: '12px auto 24px' }}>Llámanos al {TELEFONO} o escríbenos y te respondemos enseguida.</p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="btn btn-gradient btn-lg" onClick={() => go('/contacto')}>Escríbenos <I.Arrow /></button>
              <button className="btn btn-outline btn-lg" onClick={() => go('/actividades')}>Ver actividades</button>
            </div>
          </div>
        </section>

        <AimFooter />
      </main>
    </>
  );
}
