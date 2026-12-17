import React, { useEffect, useState } from 'react';
import { I } from './Icons.jsx';

// Modo discreto (AE-684): los importes en euros del panel salen borrosos para
// que no los lea quien esté alrededor. Mientras está activo, cualquier texto con
// una cifra en euros (también lo que aparezca después al cambiar de pantalla)
// queda borroso. Empieza SIEMPRE activado: al pulsar el ojo se ven, pero solo en
// esta pestaña y hasta cerrar sesión. Al volver a entrar, o en otra pestaña,
// vuelven a salir borrosas.
const CLAVE = 'aim.cifrasVistas';
// Al cerrar sesión o entrar: otra vez borrosas.
export function ocultarCifrasOtraVez() {
  try { sessionStorage.removeItem(CLAVE); localStorage.removeItem('aim.modoDiscreto'); } catch { /* sin almacenamiento */ }
}
const IMPORTE = /\d[\d.,]*\s?€|€\s?\d/;
const MARCA = 'cifra-discreta';

// Los elementos que llevan un importe escrito (el más cercano al texto).
function marcar(raiz) {
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (IMPORTE.test(n.nodeValue || '') && n.parentElement && !n.parentElement.closest('[data-sin-discreto], script, style, textarea, input')
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) n.parentElement.classList.add(MARCA);
}
function desmarcar() {
  document.querySelectorAll(`.${MARCA}`).forEach(el => el.classList.remove(MARCA));
}

export default function ModoDiscreto() {
  const [activo, setActivo] = useState(() => { try { return sessionStorage.getItem(CLAVE) !== '1'; } catch { return true; } });
  useEffect(() => {
    try { if (activo) sessionStorage.removeItem(CLAVE); else sessionStorage.setItem(CLAVE, '1'); } catch { /* sin almacenamiento */ }
    document.documentElement.classList.toggle('modo-discreto', activo);
    if (!activo) { desmarcar(); return undefined; }
    marcar(document.body);
    // Lo que se pinta después (otra pantalla, datos que llegan) también.
    let pendiente = null;
    const obs = new MutationObserver(() => {
      if (pendiente) return;
      pendiente = requestAnimationFrame(() => { pendiente = null; marcar(document.body); });
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => { obs.disconnect(); if (pendiente) cancelAnimationFrame(pendiente); };
  }, [activo]);
  // Atajo: Alt + D.
  useEffect(() => {
    const k = (e) => { if (e.altKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); setActivo(a => !a); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const Icono = activo ? I.EyeOff : I.Eye;
  return (
    <button type="button" className="btn btn-icon" data-sin-discreto onClick={() => setActivo(a => !a)}
      aria-pressed={activo} aria-label={activo ? 'Enseñar las cifras' : 'Ocultar las cifras de dinero'}
      title={activo ? 'Cifras ocultas: pulsa para enseñarlas (Alt + D)' : 'Ocultar las cifras de dinero si hay gente delante (Alt + D)'}
      style={activo ? { background: 'var(--ink)', color: 'var(--bg-2)' } : undefined}>
      <Icono width={18} height={18} />
    </button>
  );
}
