import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// ─────────────────────────────────────────────────────────────────────────────
// Boletín de notas del trimestre (AE-667), como el que se daba en papel: una
// página A4 por alumno con su nivel, las estrellas (sobre 5, a media estrella)
// de cada destreza y las observaciones del profe. Sale de Evaluación › Notas del
// trimestre. Letra Montserrat (OFL, en /fonts).
// ─────────────────────────────────────────────────────────────────────────────

const DIR = path.dirname(fileURLToPath(import.meta.url));
const R = (...p) => path.join(DIR, ...p);
const LOGO_INGLES = R('src', 'submarcas', 'English.png');
const LOGO_CAMBRIDGE = R('src', 'logos', 'Cambridge-sin-curso.png');
const PATRON = R('src', 'brand', 'Aim_PatternH_blanco.png');
const FUENTES = { normal: R('fonts', 'Montserrat-Regular.ttf'), media: R('fonts', 'Montserrat-SemiBold.ttf'), negrita: R('fonts', 'Montserrat-Bold.ttf') };
const AZUL = '#00A9E0', TINTA = '#1A1A1A', SUAVE = '#4B5563', VERDE = '#21B668';
const ORO = '#F7B500', BORDE_ESTRELLA = '#2F7FC1';
const GRADIENTE = [[0, '#5233A8'], [0.3, '#FF99D3'], [0.62, '#FFD526'], [1, '#21B668']];

// La destreza en castellano, debajo de la inglesa (como en el boletín antiguo).
const EN_CASTELLANO = {
    'speaking': 'Expresión oral', 'listening': 'Comprensión auditiva', 'reading': 'Comprensión lectora',
    'writing': 'Expresión escrita', 'use of english': 'Gramática y vocabulario', 'grammar and vocabulary': 'Gramática y vocabulario',
    'grammar': 'Gramática', 'vocabulary': 'Vocabulario', 'pronunciation': 'Pronunciación',
};
const castellano = (n) => EN_CASTELLANO[String(n || '').trim().toLowerCase()] || '';
export const TRIMESTRE_EN = { 1: '1st term', 2: '2nd term', 3: '3rd term' };

function estrella(doc, cx, cy, r) {
    const p = [];
    for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.46 : r;
        p.push([cx + rr * Math.cos(ang), cy + rr * Math.sin(ang)]);
    }
    return doc.polygon(...p);
}
// Cinco estrellas con la nota (de 0 a 5, a medias).
function estrellas(doc, x, y, nota, { r = 11, hueco = 6, borde = BORDE_ESTRELLA, vacia = '#FFFFFF' } = {}) {
    for (let i = 0; i < 5; i++) {
        const cx = x + r + i * (2 * r + hueco), cy = y + r;
        const lleno = Math.max(0, Math.min(1, nota - i));
        estrella(doc, cx, cy, r).fill(vacia);
        if (lleno > 0) {
            doc.save();
            doc.rect(cx - r, cy - r, 2 * r * lleno, 2 * r).clip();
            estrella(doc, cx, cy, r).fill(ORO);
            doc.restore();
        }
        estrella(doc, cx, cy, r).lineWidth(1.3).lineJoin('round').stroke(borde);
    }
}

// alumnos: [{ nombre, notas: [{ nombre, nota }], observaciones }]
export function generarBoletinesPdf({ alumnos, nivel, fecha, web = 'www.aimeducation.es', telefono = '956 74 22 16' }, salida) {
    const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, info: { Title: `Boletín · ${nivel}`, Author: 'AIM Education' } });
    doc.registerFont('normal', FUENTES.normal); doc.registerFont('media', FUENTES.media); doc.registerFont('negrita', FUENTES.negrita);
    doc.pipe(salida);
    for (const a of alumnos) {
        doc.addPage({ size: 'A4', margin: 0 });
        pagina(doc, a, { nivel, fecha, web, telefono });
    }
    if (!alumnos.length) { doc.addPage(); doc.font('normal').fontSize(14).fillColor(SUAVE).text('No hay alumnos con notas en este trimestre.', 60, 100); }
    doc.end();
}

function cabecera(doc, { web, telefono }, x0) {
    if (fs.existsSync(LOGO_INGLES)) doc.image(LOGO_INGLES, x0, 40, { height: 58 });
    if (fs.existsSync(LOGO_CAMBRIDGE)) doc.image(LOGO_CAMBRIDGE, x0 + 190, 46, { height: 44 });
    const W = doc.page.width;
    doc.font('normal').fontSize(11).fillColor(TINTA).text(web, W - 230, 52, { width: 180, align: 'right' }).text(telefono, W - 230, 68, { width: 180, align: 'right' });
}
function pie(doc, alto = 52) {
    // La franja de colores de Aim con sus iconos en blanco.
    const W = doc.page.width, H = doc.page.height;
    const g = doc.linearGradient(0, 0, W, 0);
    for (const [p, c] of GRADIENTE) g.stop(p, c);
    doc.rect(0, H - alto, W, alto).fill(g);
    if (fs.existsSync(PATRON)) {
        doc.save(); doc.rect(0, H - alto, W, alto).clip();
        doc.opacity(0.85).image(PATRON, 0, H - alto - 30, { width: W }); doc.restore(); doc.opacity(1);
    }
}
const TEXTO_PIE = [
    'Este boletín tiene carácter informativo y se emite con el propósito de informar a las familias sobre la evolución del alumno/a en las clases.',
    'Recuerde que en nuestro centro podrá optar por certificar su nivel de idiomas siguiendo el estándar internacional que define la competencia lingüística. Somos centro preparador para exámenes de Cambridge y las titulaciones obtenidas están enmarcadas dentro del Marco Común Europeo de Referencia para las lenguas (MCER).',
];

// Lo que ocupa el texto legal del pie, para dejarle su sitio.
function altoTextoPie(doc, ancho, tam) {
    doc.font('normal').fontSize(tam);
    return TEXTO_PIE.reduce((s, t) => s + doc.heightOfString(t, { width: ancho, align: 'justify', lineGap: 1.5 }) + 6, 0);
}
// Las observaciones enteras: si no caben, la letra baja hasta 8,5.
function observacionesQueCaben(doc, texto, x, y, ancho, alto, tam = 11.5) {
    let t = tam;
    doc.font('normal');
    while (t > 8.5 && doc.fontSize(t).heightOfString(texto || '', { width: ancho, lineGap: 2 }) > alto) t -= 0.5;
    doc.fontSize(t).fillColor(TINTA).text(texto || '', x, y, { width: ancho, height: alto, lineGap: 2, ellipsis: true });
}

// Una página: como el boletín que se daba en papel.
function pagina(doc, a, d) {
    const W = doc.page.width, H = doc.page.height, x0 = 70, ancho = W - 2 * x0;
    cabecera(doc, d, x0);
    let y = 120;
    const caja = (en, es, valor) => {
        doc.lineWidth(1).rect(x0, y, ancho, 34).stroke(TINTA);
        doc.font('normal').fontSize(14).fillColor(AZUL).text(en, x0 + 6, y + 4, { lineBreak: false });
        doc.fontSize(8).text(es, x0 + 6, y + 22, { lineBreak: false });
        doc.font('normal').fontSize(13).fillColor(TINTA).text(valor, x0 + 84, y + 9, { width: ancho - 92, height: 18, ellipsis: true });
        y += 43;
    };
    caja('Student', 'Estudiante', a.nombre);
    caja('Date', 'Fecha', d.fecha);
    caja('Level', 'Nivel', d.nivel);
    y += 4;
    const xEst = x0 + 260;
    for (const n of a.notas) {
        doc.font('normal').fontSize(14).fillColor(AZUL).text(n.nombre, x0, y, { width: 250, align: 'right' });
        const es = castellano(n.nombre);
        if (es) doc.fontSize(8.5).text(es, x0, y + 17, { width: 250, align: 'right' });
        estrellas(doc, xEst, y + 1, n.nota);
        y += 37;
    }
    y += 4;
    const finObs = H - 52 - 58 - 10 - altoTextoPie(doc, ancho, 8.6) - 12;
    const altoObs = Math.max(110, finObs - y);
    doc.lineWidth(1).rect(x0, y, ancho, altoObs).stroke(TINTA);
    doc.font('normal').fontSize(14).fillColor(AZUL).text('Comments', x0 + 6, y + 4);
    doc.fontSize(8.5).text('Observaciones', x0 + 6, y + 21);
    observacionesQueCaben(doc, a.observaciones, x0 + 6, y + 36, ancho - 12, altoObs - 42);
    y += altoObs + 12;
    doc.font('normal').fontSize(8.6).fillColor(TINTA);
    for (const t of TEXTO_PIE) { doc.text(t, x0, y, { width: ancho, align: 'justify', lineGap: 1.5 }); y = doc.y + 6; }
    doc.font('negrita').fontSize(19).fillColor(VERDE).text('Innovación educativa,\npasión por el aprendizaje.', x0, H - 52 - 58, { width: ancho, align: 'right', lineGap: -2 });
    pie(doc);
}
