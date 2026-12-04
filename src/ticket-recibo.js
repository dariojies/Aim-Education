// ─────────────────────────────────────────────────────────────────────────────
// Ticket del cobro para la impresora de tickets (ticket #292).
//
// La del mostrador es una Xprinter XP-58IIH: papel de 58 mm, de los que imprime
// 48 mm de ancho, térmica (solo negro, sin grises). El ticket se maqueta a esa
// medida exacta: 48 mm de contenido, página de 58 mm sin márgenes (así el
// navegador no añade cabecera ni pie) y del largo justo de lo impreso, para que
// no salga papel en blanco ni se parta en dos.
//
// Para la familia este ticket ES su factura (simplificada o completa), así que
// lleva lo que exige el art. 6/7 del RD 1619/2012: emisor y NIF, número y fecha,
// qué se cobra, tipo de IVA, total y, si algo va exento, el porqué. Con
// VERI*FACTU encendido, además, el QR tributario de cada factura.
// ─────────────────────────────────────────────────────────────────────────────
import { fmtFecha } from './fechas.js';
// El logo en negro (ticket #297). Va metido en el propio ticket (data:), así no
// hay que esperar a descargarlo antes de imprimir. Es el de los iconos con
// detalle; en la térmica un gris sale flojo o a puntos, así que se imprime en
// negro puro (ver .logo img).
import logoTicket from './brand/logo-ticket.js';

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const eur = (n) => `${(Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const num = (n) => (Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MEDIOS = { tarjeta: 'Tarjeta', bizum: 'Bizum', efectivo: 'Efectivo', transferencia: 'Transferencia', tpv_online: 'Pago por internet', mixto: 'Varios' };
const medio = (m) => MEDIOS[m] || (m ? m.charAt(0).toUpperCase() + m.slice(1) : '');
const mesCorto = (iso) => {
  if (!iso) return '';
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return isNaN(d) ? '' : d.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '');
};

// Medidas de la XP-58IIH.
export const ANCHO_PAPEL_MM = 58;
export const ANCHO_IMPRESION_MM = 48;

const CSS = `
  @page { size: ${ANCHO_PAPEL_MM}mm 297mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    width: ${ANCHO_IMPRESION_MM}mm; margin: 0 auto; padding: 2mm 1mm 4mm;
    font-family: Arial, Helvetica, sans-serif; font-size: 11.5px; line-height: 1.3; color: #000;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .c { text-align: center; }
  .logo { text-align: center; margin: 0 0 3px; }
  .logo img { width: 22mm; height: auto; display: inline-block; filter: grayscale(1) contrast(1000%); }
  .emp { font-size: 13px; font-weight: 800; text-align: center; line-height: 1.2; }
  .dat { text-align: center; font-size: 10.5px; }
  .sep { border-top: 1px dashed #000; margin: 5px 0; }
  .sep2 { border-top: 2px solid #000; margin: 5px 0; }
  .tit { text-align: center; font-weight: 800; font-size: 12.5px; letter-spacing: .02em; }
  .fila { display: flex; justify-content: space-between; gap: 4px; }
  .fila > span:last-child { text-align: right; white-space: nowrap; }
  .lin { margin: 3px 0; }
  .lin .d { font-weight: 700; word-break: break-word; }
  .lin .s { font-size: 10.5px; }
  .tot { font-size: 16px; font-weight: 800; }
  .caja { border: 2px solid #000; padding: 3px; text-align: center; font-weight: 800; margin: 5px 0; }
  .qr { text-align: center; margin: 4px 0 2px; }
  .qr img { width: 32mm; height: 32mm; image-rendering: pixelated; }
  .peq { font-size: 10px; }
  .ley { font-size: 10px; text-align: center; line-height: 1.35; margin: 2px 0; }
  b { font-weight: 800; }
`;

// El HTML del ticket. `t` es lo que devuelve el cobro (uno o varios en uno) o el
// detalle de un recibo al reimprimirlo.
export function htmlTicketRecibo(t) {
  const r = t.recibo || {};
  const e = t.empresa || {};
  const anulado = r.estado === 'anulado';
  const rect = r.tipo === 'rectificativo';
  const facturas = Array.isArray(t.facturas) && t.facturas.length > 1 ? t.facturas : null;
  const tipoFactura = r.tipoFactura || facturas?.[0]?.tipoFactura || 'F1';
  const simplificada = ['F2', 'R5'].includes(tipoFactura);
  // El recibo del club deportivo (otra entidad, sin IVA ni factura): mismo ticket,
  // con sus datos, sin el logo de Aim y sin nada de IVA.
  const club = !!t.club;
  const titulo = club ? 'RECIBO' : rect ? 'FACTURA RECTIFICATIVA' : simplificada ? 'FACTURA SIMPLIFICADA' : 'FACTURA';
  const hayExento = !club && (t.detalle || []).some(d => !(Number(d.ivaPct) > 0));
  // La nota de la exención, centrada y en líneas cortas que no se partan a mitad
  // de la cita legal. Si el ticket junta facturas con y sin IVA, se dice cuál es
  // la exenta: antes ponía «Operación exenta» aunque parte llevara IVA.
  const cita = '(art.&nbsp;20.Uno.9º Ley&nbsp;37/1992)';
  const exentas = facturas ? facturas.filter(f => f.conIva === false) : [];
  const hayConIva = (t.detalle || []).some(d => Number(d.ivaPct) > 0);
  const notaExencion = exentas.length && exentas.length < facturas.length
    ? `<div class="ley">${exentas.length === 1 ? 'Factura' : 'Facturas'} <b>${exentas.map(f => esc(f.numeroVisible || f.numero)).join(', ')}</b>:<br>exenta${exentas.length === 1 ? '' : 's'} de IVA por enseñanza<br>${cita}</div>`
    : hayConIva
      ? `<div class="ley">Las líneas marcadas «Exento» son enseñanza,<br>exenta de IVA ${cita}</div>`
      : `<div class="ley">Exenta de IVA por enseñanza<br>${cita}</div>`;

  const qr = (src, numero) => src ? `
    <div class="qr"><div class="peq"><b>QR tributario:</b></div><img src="${src}" alt="QR"><div><b>VERI*FACTU</b></div>${numero ? `<div class="peq">${esc(numero)}</div>` : ''}</div>` : '';

  const lineas = (t.detalle || []).map(d => {
    const extra = [];
    if (d.tipo === 'Mensualidad' && d.mes) extra.push(mesCorto(d.mes));
    if (d.cliente) extra.push(esc(d.cliente));
    const dto = [];
    if (Number(d.descuentoPct)) dto.push(`dto ${num(d.descuentoPct).replace(',00', '')}%`);
    if (Number(d.descuentoMensPct)) dto.push(`${num(d.descuentoMensPct).replace(',00', '')}% varias act.`);
    const iva = Number(d.ivaPct) > 0 ? `IVA ${num(d.ivaPct).replace(',00', '')}%` : 'Exento';
    return `<div class="lin">
      <div class="d">${esc(d.descripcion)}</div>
      ${extra.length ? `<div class="s">${extra.join(' · ')}</div>` : ''}
      <div class="fila s"><span>${club ? (dto.length ? dto.join(' · ') : '') : `${iva}${dto.length ? ` · ${dto.join(' · ')}` : ''}`}</span><span><b>${num(d.total)}</b></span></div>
    </div>`;
  }).join('');

  const bases = (t.basesPorIva || []).map(b => Number(b.ivaPct) > 0
    ? `<div class="fila"><span>Base ${num(b.ivaPct).replace(',00', '')}%</span><span>${num(b.base)}</span></div>
       <div class="fila"><span>IVA ${num(b.ivaPct).replace(',00', '')}%</span><span>${num(b.iva)}</span></div>`
    : `<div class="fila"><span>Exento de IVA</span><span>${num(b.base)}</span></div>`).join('');

  const pagos = (r.pagos && r.pagos.length > 1)
    ? r.pagos.map(p => `<div class="fila"><span>${medio(p.medio)}</span><span>${num(p.importe)}</span></div>`).join('')
    : `<div class="fila"><span>${medio(r.medioPago)}</span><span>${num(r.total)}</span></div>`;

  const numero = facturas ? null : (r.numeroVisible || r.numero);
  const cliente = [
    r.pagador ? `<div>Cliente: <b>${esc(r.pagador)}</b></div>` : '',
    !simplificada && r.pagadorDni ? `<div>NIF: ${esc(r.pagadorDni)}</div>` : '',
    !simplificada && r.pagadorDomicilio ? `<div class="peq">${esc(r.pagadorDomicilio)}</div>` : '',
  ].join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${esc(titulo)} ${esc(numero || '')}</title>
<style>${CSS}</style></head><body>
  ${club ? '' : `<div class="logo"><img src="${logoTicket}" alt="AIM Education"></div>`}
  <div class="emp">${esc(e.nombre)}</div>
  <div class="dat">${e.nif ? `CIF ${esc(e.nif)}<br>` : ''}${esc(e.direccion)}<br>${esc(e.cp)}${e.tel || e.web ? `<br>${esc([e.tel, e.web].filter(Boolean).join(' · '))}` : ''}</div>
  <div class="sep"></div>
  <div class="tit">${titulo}</div>
  ${anulado ? `<div class="caja">ANULADA${r.anuladoMotivo ? `<br><span class="peq">${esc(r.anuladoMotivo)}</span>` : ''}</div>` : ''}
  ${numero ? `<div class="fila"><span>Nº</span><span><b>${esc(numero)}</b></span></div>` : ''}
  <div class="fila"><span>Fecha</span><span>${esc(fmtFecha(r.fecha))}</span></div>
  ${rect ? `<div class="peq">Rectifica a la nº <b>${esc(r.rectificaNumero || '—')}</b>${r.rectificaFecha ? ` de ${esc(fmtFecha(r.rectificaFecha))}` : ''}, por ${r.rectMetodo === 'diferencias' ? 'diferencias' : 'sustitución'}.${r.rectMotivo ? ` Motivo: ${esc(r.rectMotivo)}` : ''}</div>` : ''}
  ${cliente}
  ${!facturas ? qr(t.qrTributario) : ''}
  <div class="sep"></div>
  ${lineas}
  <div class="sep"></div>
  ${club ? '' : `${bases}`}
  <div class="sep2"></div>
  <div class="fila tot"><span>TOTAL</span><span>${eur(r.total)}</span></div>
  ${pagos}
  ${Number(r.cambio) > 0 ? `<div class="fila"><span>Entregado</span><span>${num(r.entregado)}</span></div><div class="fila"><span>Cambio</span><span>${num(r.cambio)}</span></div>` : ''}
  ${Number(t.ahorro) > 0 ? `<div class="fila"><span>Ahorro en descuentos</span><span>${num(t.ahorro)}</span></div>` : ''}
  ${facturas ? `<div class="sep"></div>
    <div class="peq"><b>Este ticket reúne ${facturas.length} facturas:</b></div>
    ${facturas.map(f => `<div class="fila peq"><span>${esc(f.numeroVisible || f.numero)}</span><span>${num(f.total)}</span></div>${qr(f.qrTributario, f.numeroVisible || f.numero)}`).join('')}` : ''}
  ${hayExento ? `<div class="sep"></div>${notaExencion}` : ''}
  ${simplificada && !rect && (t.detalle || []).some(d => Number(d.ivaPct) > 0) ? '<div class="peq">IVA incluido.</div>' : ''}
  ${club ? '<div class="ley">Recibo del club: no es una factura.</div>' : ''}
  <div class="sep"></div>
  <div class="c"><b>¡Gracias!</b></div>
</body></html>`;
}

// Un ticket largo, en varias hojas. El controlador de la XP-58IIH tiene un largo
// máximo de página: lo que pasa de ahí no sale (el recibo AIMSP26-00166, de
// 297 mm, se cortaba en febrero). Así que si no cabe en una hoja de como mucho
// LARGO_MAX_HOJA_MM, se parte en varias, siempre entre una línea y la siguiente
// (nunca a mitad de una), cada una del largo justo de lo suyo: en el rollo salen
// seguidas. Mete cada trozo en un <section class="hoja"> y devuelve sus largos en mm.
//
// Las hojas van pegadas (dic. 2026): salía un hueco a mitad del recibo, porque
// cada hoja llevaba su margen de arriba y de abajo (2 + 4 mm) y su largo se
// redondeaba hacia arriba hasta 2 mm más. Ahora solo la primera lleva el margen
// de arriba y solo la última el de abajo, y cada hoja mide lo justo (en décimas
// de mm): donde se parte no queda papel en blanco.
export const LARGO_MAX_HOJA_MM = 150;
const PX_POR_MM = 96 / 25.4;
const ARRIBA_MM = 2, ABAJO_MM = 4;
const RELLENO_HOJA_MM = ARRIBA_MM + ABAJO_MM;
const decimas = (mm) => Math.ceil(mm * 10) / 10;
export function partirEnHojas(doc) {
  const body = doc.body, win = doc.defaultView;
  const piezas = [...body.children].filter(el => !['STYLE', 'SCRIPT'].includes(el.tagName));
  const caja = (el) => {
    const cs = win.getComputedStyle(el);
    return { arriba: el.offsetTop - parseFloat(cs.marginTop || 0), abajo: el.offsetTop + el.offsetHeight + parseFloat(cs.marginBottom || 0) };
  };
  const tope = (LARGO_MAX_HOJA_MM - RELLENO_HOJA_MM - 2) * PX_POR_MM;
  // Repartido a partes parecidas (no dos llenas y un «¡Gracias!» suelto).
  const totalPx = piezas.length ? caja(piezas[piezas.length - 1]).abajo - caja(piezas[0]).arriba : 0;
  const maxPx = Math.min(tope, totalPx / Math.max(1, Math.ceil(totalPx / tope)) + 12 * PX_POR_MM);
  const grupos = [];
  let g = null;
  for (const el of piezas) {
    const c = caja(el);
    if (g && c.abajo - g.arriba > maxPx) { grupos.push(g); g = null; }
    if (!g) g = { arriba: c.arriba, abajo: c.abajo, els: [] };
    g.els.push(el); g.abajo = Math.max(g.abajo, c.abajo);
  }
  if (g) grupos.push(g);
  // Cada hoja empieza justo donde acaba la anterior (de lo alto de un trozo a lo
  // alto del siguiente): así no se pierde ni se repite nada al partir.
  const ultima = grupos.length - 1;
  return grupos.map((gr, i) => {
    const s = doc.createElement('section');
    s.className = `hoja hoja${i}`;
    body.insertBefore(s, gr.els[0]);
    for (const el of gr.els) s.appendChild(el);
    const hasta = i < ultima ? grupos[i + 1].arriba : gr.abajo;
    // Un pelín de holgura (medio mm donde se parte, uno al final): si la página
    // se queda corta por una décima, Chrome abre otra casi vacía y eso sí es un hueco.
    return decimas((hasta - gr.arriba) / PX_POR_MM + (i === 0 ? ARRIBA_MM : 0) + (i === ultima ? ABAJO_MM + 1 : 0.5));
  });
}
// El CSS de esas hojas: cada una, una página de su largo (páginas con nombre),
// con el margen de arriba solo en la primera y el de abajo solo en la última.
export function cssHojas(largos) {
  const max = Math.max(...largos);
  return `@page { size: ${ANCHO_PAPEL_MM}mm ${max}mm; margin: 0; }
    body { padding: 0 1mm !important; }
    .hoja { padding: 0; }
    .hoja:first-child { padding-top: ${ARRIBA_MM}mm; }
    .hoja:last-child { padding-bottom: ${ABAJO_MM}mm; }
    .hoja:not(:last-child) { break-after: page; }
    .hoja > :first-child { margin-top: 0; }
    ${largos.map((mm, i) => `@page h${i} { size: ${ANCHO_PAPEL_MM}mm ${mm}mm; margin: 0; } .hoja${i} { page: h${i}; }`).join('\n    ')}`;
}

// Abre el ticket y lo manda a imprimir. Antes de imprimir se ajusta el largo de
// la página a lo que ocupa el ticket, para que salga de una pieza y sin papel de
// más (en un rollo continuo, la página es lo que el papel avanza); si es muy
// largo, en varias hojas seguidas (ver partirEnHojas).
export function imprimirTicketRecibo(t) {
  const w = window.open('', '_blank', 'width=320,height=720');
  if (!w) { alert('El navegador ha bloqueado la ventana del ticket. Permite las ventanas emergentes de esta página e inténtalo otra vez.'); return; }
  w.document.open();
  w.document.write(htmlTicketRecibo(t));
  w.document.close();
  const imprimir = () => {
    const st = w.document.createElement('style');
    st.textContent = cssHojas(partirEnHojas(w.document));
    w.document.head.appendChild(st);
    w.focus();
    w.onafterprint = () => w.close();
    w.print();
  };
  // Se espera a que carguen las imágenes (el logo y los QR) antes de medir: si
  // no, el largo del papel se calcula sin ellas y el ticket sale cortado.
  const cuandoCarguen = () => Promise.all([...w.document.images].map(img => (img.complete
    ? (img.decode ? img.decode().catch(() => {}) : null)
    : new Promise(r => { img.onload = img.onerror = r; }))));
  const lanzar = () => cuandoCarguen().then(() => setTimeout(imprimir, 50));
  if (w.document.readyState === 'complete') lanzar();
  else w.addEventListener('load', lanzar);
}
