// ─────────────────────────────────────────────────────────────────────────────
// Lo que leen Google y las redes de cada página (tickets #438 y #425).
//
// La web es una sola página que monta el navegador: sin esto, todas las páginas
// llegaban con el mismo título y una caja vacía, y Google tenía que esperar a
// ejecutar el JavaScript para saber de qué iban (lo hace, pero más tarde). Aquí,
// antes de mandar el index.html, a cada página pública se le pone:
//  · su título, su descripción, su imagen, su dirección canónica y Open Graph
//    (también para WhatsApp y las redes);
//  · sus datos estructurados (JSON-LD): el club como negocio local de Algeciras,
//    cada noticia como artículo, cada actividad, curso y producto, y las migas;
//  · su contenido en HTML sencillo dentro de #root (títulos, textos y enlaces),
//    que el navegador sustituye al arrancar la web: Google lo lee a la primera.
// Lo que no existe responde 404 (no una página vacía que diga 200), y las zonas
// privadas llevan noindex. Más el sitemap.xml, el de noticias recientes y el
// robots.txt.
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import fs from 'fs';
import { textoDeHtml, cuerpoHtml } from './noticias-html.js';
import { ACTIVITIES } from './src/actividadesWeb.js';
import { DOCS_LEGALES } from './src/legal/textos.js';
import { preguntasFrecuentes, textoRespuesta } from './src/preguntasFrecuentes.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const corto = (s, n = 160) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t; };
const fechaLarga = (d) => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });

export const NEGOCIO = {
    nombre: 'Aim Education', razon: 'AIM Deporte y Educación S.L.',
    calle: 'Urb. Terrazas de Doña Lola, Local 1', cp: '11203', ciudad: 'Algeciras', provincia: 'Cádiz',
    telefono: '+34 956 742 216', email: 'info@aimeducation.es', logo: '/src/brand/Aim_Horizontal.png',
    redes: ['https://www.instagram.com/aimeducationesp', 'https://www.facebook.com/aimeducationesp', 'https://www.youtube.com/@aimeducationesp',
        'https://www.linkedin.com/company/aimeducationesp/'],
};
// Las secciones de la web, para los enlaces del contenido previo.
const SECCIONES = [['/', 'Inicio'], ['/actividades', 'Actividades'], ['/campamento', 'Campamento de verano'], ['/calendario', 'Calendario'],
    ['/noticias', 'Noticias'], ['/blog', 'Blog'], ['/aula', 'Aula virtual'], ['/tienda', 'Tienda'], ['/brickslab', 'Brickslab y Biblioteca'],
    ['/conocenos', 'Conócenos'], ['/preguntas', 'Preguntas frecuentes'], ['/contacto', 'Contacto']];
// Las páginas fijas: título y descripción para Google. El título, de 50 a 60
// letras, y la descripción, de 120 a 160: más largos, Google los corta. Los
// títulos dicen qué se busca y dónde (auditoría SEO de dic. 2026: «Blog»,
// «Tienda» o «Contacto» a secas no le dicen nada a Google); el h1 de la página
// sigue siendo el corto.
const FIJAS = {
    '/': { tituloCompleto: 'Aim Education Algeciras: Taekwondo, Ballet, Inglés, Robótica',
        descripcion: 'Academia en Algeciras con Taekwon-Do ITF, ballet RAD, inglés Cambridge, robótica y STEM, baile y pilates. Formación integral con valores para niños y adultos.' },
    '/actividades': { titulo: 'Actividades en Algeciras: taekwondo, ballet, inglés y más',
        descripcion: 'Todas las actividades de Aim Education en Algeciras: artes marciales, danza, idiomas, robótica, arte y deporte, con grupos por edades y horarios.' },
    '/campamento': { titulo: 'Campamento de verano en Algeciras',
        descripcion: 'Campamento de verano de Aim Education en Algeciras para niños de 4 a 14 años: deporte, inglés y talleres creativos cada semana, por la mañana.' },
    '/calendario': { titulo: 'Calendario de eventos en Algeciras', h1: 'Calendario', descripcion: 'Los eventos, exámenes de cinturón, competiciones, talleres y fechas importantes de Aim Education en Algeciras, con su hora, lugar y precio.' },
    '/conocenos': { titulo: 'Quiénes somos: academia en Algeciras', h1: 'Conócenos', descripcion: 'Quiénes somos: el equipo y la forma de trabajar de Aim Education, academia de deporte, idiomas y educación en Algeciras.' },
    '/contacto': { titulo: 'Contacto y cómo llegar en Algeciras', h1: 'Contacto', descripcion: `Escríbenos o llámanos: ${NEGOCIO.telefono}. Estamos en ${NEGOCIO.calle}, ${NEGOCIO.cp} ${NEGOCIO.ciudad} (${NEGOCIO.provincia}).` },
    '/preguntas': { titulo: 'Preguntas frecuentes: edades, precios y clases', h1: 'Preguntas frecuentes',
        descripcion: 'Lo que preguntan las familias: a qué edad empezar, cómo probar con el Pase Explorador, descuentos, pagos, exámenes y horarios en Aim Education, Algeciras.' },
    '/brickslab': { titulo: 'Brickslab: LEGO y libros para llevar a casa', h1: 'Brickslab y Biblioteca', descripcion: 'Sets de LEGO y libros para reservar y llevarse a casa en Aim Education, Algeciras: se eligen en la web, se recogen en el local y se disfrutan en familia.' },
    '/biblioteca': { titulo: 'Brickslab: LEGO y libros para llevar a casa', h1: 'Brickslab y Biblioteca', descripcion: 'Sets de LEGO y libros para reservar y llevarse a casa en Aim Education, Algeciras: se eligen en la web, se recogen en el local y se disfrutan en familia.', canonica: '/brickslab' },
    '/noticias': { titulo: 'Noticias de la academia en Algeciras', descripcion: 'Noticias, eventos, convocatorias y novedades de Aim Education en Algeciras.' },
    '/blog': { titulo: 'Blog de Taekwon-Do, idiomas y educación', descripcion: 'Ideas y consejos del equipo de Aim Education: entrenamiento, lectura, idiomas y mucho más.' },
    '/aula': { titulo: 'Aula virtual: cursos online y teoría ITF', descripcion: 'Cursos online de Aim Education, gratis y de pago, con vídeos, materiales y tareas que corrige el profesor.' },
    '/tienda': { titulo: 'Tienda: doboks, protecciones y ballet', descripcion: 'El material del club: doboks, protecciones, guantes y más. Recógelo en Aim Education (Algeciras) o recíbelo en casa.' },
};

export function crearSeo({ pool, urlBase, archivoIndex, clasesPublicas }) {
    const router = express.Router();
    const base = () => urlBase().replace(/\/+$/, '');
    const absoluta = (u) => (!u ? null : /^https?:\/\//i.test(u) ? u : `${base()}${u.startsWith('/') ? '' : '/'}${u}`);
    let cache = null;
    const leerIndex = () => {
        if (process.env.NODE_ENV === 'production' && cache) return cache;
        const html = fs.readFileSync(archivoIndex(), 'utf8');
        if (process.env.NODE_ENV === 'production') cache = html;
        return html;
    };
    const negocioLd = () => ({
        '@context': 'https://schema.org', '@type': ['EducationalOrganization', 'SportsActivityLocation'], '@id': `${base()}/#organizacion`,
        name: NEGOCIO.nombre, legalName: NEGOCIO.razon, url: `${base()}/`, logo: absoluta(NEGOCIO.logo), image: absoluta(NEGOCIO.logo),
        telephone: NEGOCIO.telefono, email: NEGOCIO.email,
        address: { '@type': 'PostalAddress', streetAddress: NEGOCIO.calle, postalCode: NEGOCIO.cp, addressLocality: NEGOCIO.ciudad, addressRegion: NEGOCIO.provincia, addressCountry: 'ES' },
        areaServed: { '@type': 'City', name: NEGOCIO.ciudad }, sameAs: NEGOCIO.redes,
        hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${NEGOCIO.nombre}, ${NEGOCIO.calle}, ${NEGOCIO.cp} ${NEGOCIO.ciudad}`)}`,
    });
    const migas = (lista) => ({
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: lista.map(([ruta, nombre], i) => ({ '@type': 'ListItem', position: i + 1, name: nombre, item: `${base()}${ruta}` })),
    });

    // ── El contenido previo: HTML sencillo con lo que dice la página ──
    const previo = ({ h1, intro, cuerpo = '', enlaces = [], tituloEnlaces }) => `<div class="seo-previo">
<nav aria-label="Secciones">${SECCIONES.map(([r, t]) => `<a href="${r}">${esc(t)}</a>`).join(' ')}</nav>
<main><h1>${esc(h1)}</h1>${intro ? `<p>${esc(intro)}</p>` : ''}${cuerpo}${enlaces.length ? `${tituloEnlaces ? `<h2>${esc(tituloEnlaces)}</h2>` : ''}<ul>${enlaces.map(e => `<li><a href="${esc(e.ruta)}">${esc(e.texto)}</a>${e.detalle ? ` — ${esc(e.detalle)}` : ''}</li>`).join('')}</ul>` : ''}</main>
<footer><p>${esc(NEGOCIO.nombre)} · ${esc(NEGOCIO.calle)}, ${esc(NEGOCIO.cp)} ${esc(NEGOCIO.ciudad)} (${esc(NEGOCIO.provincia)}) · <a href="tel:${NEGOCIO.telefono.replace(/\s/g, '')}">${esc(NEGOCIO.telefono)}</a> · <a href="mailto:${NEGOCIO.email}">${esc(NEGOCIO.email)}</a></p></footer>
</div>`;

    // El index.html con lo de esta página.
    function enviar(res, m) {
        // « | Aim Education» detrás solo si cabe: Google corta hacia las 60 letras
        // y se perdía el final del título (las noticias largas, los cursos).
        const conMarca = m.titulo && `${m.titulo} | ${NEGOCIO.nombre}`;
        const titulo = m.tituloCompleto || (!m.titulo ? null : m.titulo.includes(NEGOCIO.nombre) || conMarca.length > 60 ? m.titulo : conMarca);
        let html = leerIndex();
        if (titulo) html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(titulo)}</title>`);
        if (m.descripcion) html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(m.descripcion)}">`);
        const url = `${base()}${m.canonica || m.ruta}`;
        const ld = [].concat(m.jsonld || []).filter(Boolean);
        const cabeza = [
            m.noindex ? `<meta name="robots" content="noindex">` : `<link rel="canonical" href="${esc(url)}">`,
            process.env.GOOGLE_SITE_VERIFICATION && `<meta name="google-site-verification" content="${esc(process.env.GOOGLE_SITE_VERIFICATION)}">`,
            `<meta property="og:site_name" content="${NEGOCIO.nombre}">`,
            `<meta property="og:locale" content="es_ES">`,
            `<meta property="og:type" content="${m.tipo || 'website'}">`,
            `<meta property="og:url" content="${esc(url)}">`,
            titulo && `<meta property="og:title" content="${esc(m.titulo || titulo)}">`,
            m.descripcion && `<meta property="og:description" content="${esc(m.descripcion)}">`,
            `<meta property="og:image" content="${esc(absoluta(m.imagen || NEGOCIO.logo))}">`,
            `<meta name="twitter:card" content="${m.imagen ? 'summary_large_image' : 'summary'}">`,
            m.publicado && `<meta property="article:published_time" content="${new Date(m.publicado).toISOString()}">`,
            m.modificado && `<meta property="article:modified_time" content="${new Date(m.modificado).toISOString()}">`,
            ...ld.map(x => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`),
        ].filter(Boolean).join('\n  ');
        html = html.replace('</head>', `  ${cabeza}\n</head>`);
        if (m.contenido) html = html.replace('<div id="root"></div>', `<div id="root">${m.contenido}</div>`);
        res.status(m.estado || 200).set('Content-Type', 'text/html; charset=utf-8').set('Cache-Control', 'no-cache').send(html);
    }
    // Si algo falla, la página de siempre: nunca se queda nadie sin web.
    const pagina = (fn) => async (req, res) => {
        try { const m = await fn(req); enviar(res, { ruta: req.path, ...m }); }
        catch (e) { console.error('[seo]', req.path, e.message); try { enviar(res, { ruta: req.path }); } catch { res.sendFile(archivoIndex()); } }
    };
    const noExiste = (que) => ({ estado: 404, noindex: true, titulo: 'No encontrado', contenido: previo({ h1: `${que} no existe o ya no está publicado`, enlaces: [] }) });


    // ── Lo que se añade con datos de la base (auditoría SEO de dic. 2026): las
    // páginas decían poco más que el menú, y Google las tomaba por flojas ──
    const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    const diasTexto = (ds) => { const n = ds.map(d => DIAS[d]).filter(Boolean); return n.length <= 1 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`; };
    const horarioGrupo = (g) => {
        const porHora = new Map();
        for (const x of g.sesiones || []) {
            const k = `${x.inicio}–${x.fin || ''}`;
            if (!porHora.has(k)) porHora.set(k, { inicio: x.inicio, fin: x.fin, dias: new Set() });
            x.dias.forEach(d => porHora.get(k).dias.add(d));
        }
        return [...porHora.values()].map(h => ({ ...h, dias: [...h.dias].sort((a, b) => a - b) }))
            .sort((a, b) => (a.dias[0] - b.dias[0]) || String(a.inicio).localeCompare(String(b.inicio)))
            .map(h => `${diasTexto(h.dias)}, de ${h.inicio}${h.fin ? ` a ${h.fin}` : ''}`);
    };
    const edadGrupo = (g) => {
        const min = g.minAge, max = g.maxAge != null && g.maxAge < 60 ? g.maxAge : null;
        if (min == null && max == null) return null;
        if (min != null && max != null) return min === max ? `${min} años` : `de ${min} a ${max} años`;
        return min != null ? (min >= 18 ? 'adultos' : `desde ${min} años`) : `hasta ${max} años`;
    };
    // Los grupos de la web, como /api/publico/clases (un minuto en memoria: Google
    // pide muchas páginas seguidas).
    let clasesCache = null, clasesEn = 0;
    const gruposDe = async (a) => {
        if (!clasesPublicas) return [];
        if (!clasesCache || Date.now() - clasesEn > 60_000) { clasesCache = await clasesPublicas().catch(() => []); clasesEn = Date.now(); }
        const todos = clasesCache.flatMap(x => x.grupos.map(g => ({ ...g, act: x.act })));
        const gs = a.programa ? (a.grupoPatron ? todos.filter(g => a.grupoPatron.test(g.nombre)) : []) : todos.filter(g => g.act === a.id);
        return gs.sort((x, y) => ((x.minAge ?? 99) - (y.minAge ?? 99)) || String(x.nombre).localeCompare(String(y.nombre), 'es', { numeric: true }));
    };
    const cursoActual = () => { const h = new Date(); const y = h.getMonth() >= 7 ? h.getFullYear() : h.getFullYear() - 1; return `${y}-${String(y + 1).slice(2)}`; };
    const horariosHtml = (a, gs) => {
        if (!gs.length) return a.sinHorario ? `<h2>Horarios</h2><p>${esc(a.sinHorario)}</p>` : '';
        return `<h2>Grupos y horarios en Algeciras (curso ${cursoActual()})</h2><ul>${gs.map(g => {
            const partes = [edadGrupo(g), ...horarioGrupo(g), g.plazas === 'completo' ? 'completo, con lista de espera' : g.plazas === 'pocas' ? 'últimas plazas' : null].filter(Boolean);
            return `<li><strong>${esc(g.nombre)}</strong>${partes.length ? `: ${esc(partes.join('; '))}` : ''}</li>`;
        }).join('')}</ul><p>Para apuntarse o probar una clase con el Pase Explorador, llámanos al ${esc(NEGOCIO.telefono)} o escríbenos a ${esc(NEGOCIO.email)}.</p>`;
    };

    // Los próximos eventos del calendario, en su ficha de Google (Event).
    const proximosEventos = async () => (await pool.query(
        `SELECT title, description, to_char(event_date, 'YYYY-MM-DD') AS dia, to_char(end_date, 'YYYY-MM-DD') AS hasta, time, end_time, venue, precio, poster_url
         FROM aim_eventos WHERE (publicar_at IS NULL OR publicar_at <= NOW())
           AND COALESCE(end_date, event_date) >= (now() AT TIME ZONE 'Europe/Madrid')::date
         ORDER BY event_date, time NULLS FIRST LIMIT 30`).catch(() => ({ rows: [] }))).rows;
    // La hora de Madrid con su desfase de ese día (+01:00 en invierno, +02:00 en verano).
    const horaMadrid = (dia, hora) => {
        if (!hora || !/^\d{1,2}:\d{2}/.test(hora)) return dia;
        const hhmm = hora.slice(0, 5).padStart(5, '0');
        const comoUtc = new Date(`${dia}T${hhmm}:00Z`);
        const enMadrid = new Date(comoUtc.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));
        const enUtc = new Date(comoUtc.toLocaleString('en-US', { timeZone: 'UTC' }));
        const min = Math.round((enMadrid - enUtc) / 60000);
        return `${dia}T${hhmm}:00${min >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`;
    };
    const lugar = (venue) => venue
        ? { '@type': 'Place', name: venue, address: venue }
        : { '@type': 'Place', name: NEGOCIO.nombre, address: { '@type': 'PostalAddress', streetAddress: NEGOCIO.calle, postalCode: NEGOCIO.cp, addressLocality: NEGOCIO.ciudad, addressRegion: NEGOCIO.provincia, addressCountry: 'ES' } };
    const eventosLd = async () => (await proximosEventos()).map(e => ({
        '@context': 'https://schema.org', '@type': 'Event', name: e.title,
        startDate: horaMadrid(e.dia, e.time), ...(e.hasta || e.end_time ? { endDate: horaMadrid(e.hasta || e.dia, e.end_time) } : {}),
        eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: lugar(e.venue), image: [absoluta(e.poster_url || NEGOCIO.logo)],
        description: corto(e.description || `${e.title}, en ${NEGOCIO.nombre} (${NEGOCIO.ciudad}).`, 300),
        organizer: { '@type': 'Organization', name: NEGOCIO.nombre, url: `${base()}/` },
        ...(e.precio != null ? { offers: { '@type': 'Offer', price: Number(e.precio).toFixed(2), priceCurrency: 'EUR', url: `${base()}/calendario`, availability: 'https://schema.org/InStock' } } : {}),
    }));
    // Lo de más de cada página fija: los eventos en el calendario y las semanas
    // del campamento que aún no han pasado.
    const extraFija = async (ruta) => {
        if (ruta === '/calendario') {
            const evs = await proximosEventos();
            if (!evs.length) return '';
            return `<h2>Próximos eventos</h2><ul>${evs.map(e => `<li><strong>${esc(e.title)}</strong>: ${esc(fechaLarga(`${e.dia}T12:00:00Z`))}${e.hasta && e.hasta !== e.dia ? ` al ${esc(fechaLarga(`${e.hasta}T12:00:00Z`))}` : ''}${e.time ? `, a las ${esc(e.time.slice(0, 5))}` : ''}${e.venue ? `. ${esc(e.venue)}` : ''}${e.precio != null ? `. ${esc(Number(e.precio).toFixed(2).replace('.', ','))} €` : ''}${e.description ? `. ${esc(corto(e.description, 200))}` : ''}</li>`).join('')}</ul>`;
        }
        if (ruta === '/campamento') {
            const ws = (await pool.query(`SELECT label, to_char(start_date, 'YYYY-MM-DD') AS ini, to_char(end_date, 'YYYY-MM-DD') AS fin FROM aim_camp_weeks WHERE end_date >= CURRENT_DATE ORDER BY start_date`).catch(() => ({ rows: [] }))).rows;
            return ws.length ? `<h2>Semanas del campamento</h2><ul>${ws.map(w => `<li>${esc(w.label || 'Semana')}: del ${esc(fechaLarga(`${w.ini}T12:00:00Z`))} al ${esc(fechaLarga(`${w.fin}T12:00:00Z`))}</li>`).join('')}</ul>` : '';
        }
        return '';
    };

    // ── Datos ──
    const ultimas = async (tipo, n = 30) => (await pool.query(
        `SELECT title, slug, excerpt, content, formato, tipo, published_at FROM aim_education_posts
         WHERE status = 'published' ${tipo ? 'AND tipo = $1' : ''} ORDER BY published_at DESC NULLS LAST LIMIT ${n}`, tipo ? [tipo] : [])).rows;
    const rutaPost = (p) => `/${p.tipo === 'blog' ? 'blog' : 'noticias'}/${p.slug}`;
    const resumenPost = (p) => corto(p.excerpt || textoDeHtml(cuerpoHtml(p)), 200);
    const enlacesPosts = (ps) => ps.map(p => ({ ruta: rutaPost(p), texto: p.title, detalle: `${p.published_at ? `${fechaLarga(p.published_at)}. ` : ''}${resumenPost(p)}` }));
    const actividadesWeb = () => ACTIVITIES.filter(a => !a.enlace).map(a => ({ ruta: `/actividades/${a.id}`, texto: a.name, detalle: [a.tag, a.lede, a.ages].filter(Boolean).join(' · ') }));

    // Una sola dirección por página (Search Console: «Duplicada: Google ha
    // elegido otra canónica»): /Actividades y /actividades/ llevan a
    // /actividades, e /index.html a la portada. Solo en las secciones públicas:
    // los enlaces con claves (bajas, clases individuales…) distinguen mayúsculas.
    const SECCIONES_PUBLICAS = new Set(['actividades', 'campamento', 'calendario', 'legal', 'contacto', 'brickslab', 'biblioteca', 'conocenos', 'preguntas', 'noticias', 'blog', 'tienda', 'aula']);
    router.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
        if (req.path === '/index.html') return res.redirect(301, `/${q}`);
        const m = req.path.match(/^\/([^/]+)(.*)$/);
        if (!m || !SECCIONES_PUBLICAS.has(m[1].toLowerCase())) return next();
        const limpio = `/${m[1].toLowerCase()}${m[2]}`.replace(/\/+$/, '');
        return limpio === req.path ? next() : res.redirect(301, `${limpio}${q}`);
    });

    // Las zonas privadas no se indexan.
    router.use((req, res, next) => {
        if (/^\/(admin|dashboard|auth)(\/|$)/.test(req.path)) res.set('X-Robots-Tag', 'noindex, nofollow');
        next();
    });

    // ── Inicio y páginas fijas ──
    router.get('/', pagina(async () => {
        const noticias = await ultimas(null, 6);
        return {
            ...FIJAS['/'], jsonld: [negocioLd(), { '@context': 'https://schema.org', '@type': 'WebSite', name: NEGOCIO.nombre, url: `${base()}/`, inLanguage: 'es-ES' }],
            contenido: previo({
                h1: 'Aim Education: innovación educativa y pasión en Algeciras', intro: FIJAS['/'].descripcion,
                // Lo mismo que dice la portada, para quien no ejecuta JavaScript
                // (y los asistentes de IA, que leen esto).
                cuerpo: `<p>Taekwondo, ballet, inglés, robótica y mucho más. Una formación integral en valores, en un entorno de respeto y tolerancia. Cada actividad está diseñada para sacar lo mejor de cada alumno.</p>
<h2>Actividades</h2><ul>${actividadesWeb().map(e => `<li><a href="${e.ruta}">${esc(e.texto)}</a> — ${esc(e.detalle)}</li>`).join('')}</ul>
<h2>Una formación integral y con valores</h2>
<p>Nuestra misión es proporcionar una formación integral, fomentando los valores fundamentales entre nuestros alumnos en un entorno de respeto y tolerancia. Utilizamos una amplia variedad de actividades como herramienta principal en nuestro programa educativo, diseñadas y organizadas para adaptarse específicamente a las características de cada grupo.</p>
<p>Nuestras actividades se clasifican por grupos de edad, desde los 3 años hasta la edad adulta. Así la enseñanza se ajusta a la edad y las necesidades de cada estudiante. Además, limitamos las plazas de todas las actividades para trabajar en grupos reducidos, con la atención más personalizada posible.</p>
<h3>Innovación</h3><p>Perseguimos la innovación para ofrecer nuevas oportunidades a nuestros alumnos.</p>
<h3>Excelencia</h3><p>Nos exigimos lo mejor para ofrecer excelencia en nuestros servicios.</p>
<h3>Pasión</h3><p>Sentimos pasión por nuestro trabajo. Disfrutamos de cada clase.</p>
<h2>¿Listo para empezar este curso?</h2>
<p>Reserva tu plaza online. ¿Quieres probar antes? Con el Pase Explorador tienes un bono de 3 sesiones para probar las actividades que quieras y ver en cuál te apuntas. <a href="/actividades">Ver horarios</a>.</p>`,
                tituloEnlaces: 'Últimas noticias', enlaces: enlacesPosts(noticias),
            }),
        };
    }));
    // Las direcciones de la web antigua (contactar.php…) aún tienen enlaces de
    // fuera: a su página de ahora, con una redirección permanente.
    const ANTIGUAS = { 'contactar.php': '/contacto', 'contacto.php': '/contacto', 'index.php': '/', 'actividades.php': '/actividades', 'noticias.php': '/noticias' };
    router.get(/^\/[\w-]+\.php$/i, (req, res) => res.redirect(301, ANTIGUAS[req.path.slice(1).toLowerCase()] || '/'));

    router.get('/actividades', pagina(async () => ({
        ...FIJAS['/actividades'], jsonld: migas([['/', 'Inicio'], ['/actividades', 'Actividades']]),
        contenido: previo({ h1: 'Actividades en Aim Education (Algeciras)', intro: FIJAS['/actividades'].descripcion, enlaces: actividadesWeb() }),
    })));
    router.get('/actividades/:id', pagina(async (req) => {
        const a = ACTIVITIES.find(x => x.id === req.params.id);
        const gs = a ? await gruposDe(a) : [];
        // Las actividades nuevas del panel no están en el catálogo: la página de siempre.
        if (!a) return { titulo: 'Actividades', descripcion: FIJAS['/actividades'].descripcion, canonica: '/actividades' };
        // Con el nombre con que la busca la gente (Taekwon-Do → «taekwondo»).
        const descripcion = corto(`${a.name}${a.tambien?.length ? ` (${a.tambien[0]})` : ''} en Algeciras. ${a.long || a.lede || ''}`);
        return {
            titulo: `${a.name} en Algeciras`, descripcion, imagen: a.fullAsset || a.iconAsset,
            jsonld: [migas([['/', 'Inicio'], ['/actividades', 'Actividades'], [`/actividades/${a.id}`, a.name]]),
                { '@context': 'https://schema.org', '@type': 'Service', name: a.name, ...(a.tambien?.length ? { alternateName: a.tambien } : {}), serviceType: a.tag, description: a.long || a.lede,
                  provider: { '@id': `${base()}/#organizacion`, '@type': 'EducationalOrganization', name: NEGOCIO.nombre }, areaServed: { '@type': 'City', name: NEGOCIO.ciudad } }],
            contenido: previo({
                h1: `${a.name} en Algeciras`, intro: a.lede,
                cuerpo: `${a.long ? `<p>${esc(a.long)}</p>` : ''}${a.nota ? `<p>${esc(a.nota)}</p>` : ''}${a.ages ? `<p>${esc(a.ages)}</p>` : ''}${a.aprender?.length ? `<h2>Qué se aprende</h2><ul>${a.aprender.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${horariosHtml(a, gs)}`,
                tituloEnlaces: 'Otras actividades', enlaces: actividadesWeb().filter(e => e.ruta !== `/actividades/${a.id}`),
            }),
        };
    }));
    for (const ruta of ['/campamento', '/calendario', '/conocenos', '/contacto', '/brickslab', '/biblioteca']) {
        router.get(ruta, pagina(async () => {
            const f = FIJAS[ruta];
            const camp = ruta === '/campamento' ? ACTIVITIES.find(a => a.id === 'campamento') : null;
            return {
                ...f, imagen: camp?.fullAsset, jsonld: ruta === '/contacto' || ruta === '/conocenos' ? negocioLd() : [migas([['/', 'Inicio'], [ruta, f.h1 || f.titulo]]), ...(ruta === '/calendario' ? await eventosLd() : [])],
                contenido: previo({ h1: f.h1 || f.titulo, intro: f.descripcion, cuerpo: (camp?.long ? `<p>${esc(camp.long)}</p>` : '') + (await extraFija(ruta)), tituloEnlaces: 'Actividades', enlaces: actividadesWeb() }),
            };
        }));
    }

    // ── Preguntas frecuentes: las mismas de la página, y como FAQPage ──
    router.get('/preguntas', pagina(async () => {
        // Los precios del Pase Explorador y de la matrícula, del catálogo (como /api/landing).
        const prs = (await pool.query(`SELECT concepto, precio, iva_pct FROM aim_precios WHERE concepto IN ('00015', '00000') AND activo = true`).catch(() => ({ rows: [] }))).rows;
        const euros = (c) => { const x = prs.find(r => r.concepto === c); if (!x) return null; const n = Math.round(Number(x.precio) * (1 + Number(x.iva_pct) / 100) * 100) / 100; return n ? `${n.toLocaleString('es-ES', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}\u00a0€` : null; };
        const temas = preguntasFrecuentes({ pase: euros('00015'), matricula: euros('00000') });
        const f = FIJAS['/preguntas'];
        const html = (r) => r.map(x => (typeof x === 'string' ? esc(x) : `<a href="${esc(x.href)}">${esc(x.a)}</a>`)).join('');
        return {
            ...f,
            jsonld: [migas([['/', 'Inicio'], ['/preguntas', f.h1]]), {
                '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: 'es-ES',
                mainEntity: temas.flatMap(t => t.preguntas).map(q => ({ '@type': 'Question', name: q.p, acceptedAnswer: { '@type': 'Answer', text: textoRespuesta(q.r) } })),
            }],
            contenido: previo({ h1: f.h1, intro: f.descripcion, cuerpo: temas.map(t => `<h2>${esc(t.tema)}</h2>${t.preguntas.map(q => `<h3>${esc(q.p)}</h3><p>${html(q.r)}</p>`).join('')}`).join('') }),
        };
    }));

    // ── Textos legales (cada uno con su título, su canónica y su texto: antes
    // salían con los de la portada y Google los tomaba por copias suyas) ──
    const bloqueHtml = ([tipo, v]) => tipo === 'h' ? `<h2>${esc(v)}</h2>`
        : tipo === 'p' ? `<p>${esc(v)}</p>`
            : tipo === 'ul' ? `<ul>${v.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
                : tipo === 'tabla' ? `<table>${v.map((fila, i) => `<tr>${fila.map(c => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>` : '';
    router.get(['/legal', '/legal/:id'], pagina(async (req) => {
        const d = DOCS_LEGALES.find(x => x.id === (req.params.id || 'aviso-legal'));
        if (!d) return noExiste('Ese texto legal');
        const resumen = corto(d.bloques.filter(b => b[0] === 'p').map(b => b[1]).join(' '));
        return {
            titulo: d.titulo, descripcion: resumen, canonica: `/legal/${d.id}`,
            jsonld: migas([['/', 'Inicio'], [`/legal/${d.id}`, d.titulo]]),
            contenido: previo({ h1: d.titulo, cuerpo: d.bloques.map(bloqueHtml).join('') }),
        };
    }));

    // ── Noticias y blog ──
    for (const [ruta, tipo, nombre] of [['/noticias', 'noticia', 'Noticias'], ['/blog', 'blog', 'Blog']]) {
        router.get(ruta, pagina(async () => ({
            ...FIJAS[ruta], jsonld: migas([['/', 'Inicio'], [ruta, nombre]]),
            contenido: previo({ h1: tipo === 'blog' ? 'Blog de Aim Education' : 'Noticias de Aim Education', intro: FIJAS[ruta].descripcion, enlaces: enlacesPosts(await ultimas(tipo, 50)) }),
        })));
    }
    const entrada = pagina(async (req) => {
        const p = (await pool.query(
            `SELECT title, slug, excerpt, content, formato, cover_image_url, author_name, published_at, updated_at, tipo, category
             FROM aim_education_posts WHERE slug = $1 AND status = 'published'`, [req.params.slug])).rows[0];
        if (!p) return noExiste('Esta noticia');
        const cuerpo = cuerpoHtml(p);
        const descripcion = corto(p.excerpt || textoDeHtml(cuerpo));
        const ruta = rutaPost(p);
        const seccion = p.tipo === 'blog' ? ['/blog', 'Blog'] : ['/noticias', 'Noticias'];
        const mas = (await ultimas(p.tipo, 7)).filter(x => x.slug !== p.slug).slice(0, 6);
        return {
            ruta, titulo: p.title, descripcion, imagen: p.cover_image_url, tipo: 'article', publicado: p.published_at, modificado: p.updated_at,
            jsonld: [{
                '@context': 'https://schema.org', '@type': p.tipo === 'blog' ? 'BlogPosting' : 'NewsArticle',
                headline: corto(p.title, 110), description: descripcion, mainEntityOfPage: `${base()}${ruta}`,
                image: [absoluta(p.cover_image_url || NEGOCIO.logo)],
                datePublished: p.published_at ? new Date(p.published_at).toISOString() : undefined,
                dateModified: new Date(p.updated_at || p.published_at || Date.now()).toISOString(),
                author: { '@type': 'Organization', name: p.author_name && p.author_name !== 'Admin' ? p.author_name : NEGOCIO.nombre },
                publisher: { '@type': 'Organization', name: NEGOCIO.nombre, url: `${base()}/`, logo: { '@type': 'ImageObject', url: absoluta(NEGOCIO.logo) } },
                articleSection: p.category || undefined, inLanguage: 'es-ES',
            }, migas([['/', 'Inicio'], seccion, [ruta, p.title]])],
            contenido: previo({
                h1: p.title, intro: p.excerpt,
                cuerpo: `${p.published_at ? `<p><time datetime="${new Date(p.published_at).toISOString()}">${fechaLarga(p.published_at)}</time></p>` : ''}${p.cover_image_url ? `<p><img src="${esc(p.cover_image_url)}" alt="${esc(p.title)}"></p>` : ''}<div class="post-content">${cuerpo}</div>`,
                tituloEnlaces: p.tipo === 'blog' ? 'Más del blog' : 'Más noticias', enlaces: enlacesPosts(mas),
            }),
        };
    });
    router.get('/noticias/:slug', entrada);
    router.get('/blog/:slug', entrada);

    // ── Aula y tienda ──
    router.get('/aula', pagina(async () => {
        const cs = (await pool.query(`SELECT id, titulo, resumen FROM aim_aula_cursos WHERE publicado ORDER BY orden, created_at DESC`).catch(() => ({ rows: [] }))).rows;
        const limpio = (t) => String(t).replace(/\s*\((previsualizaci[oó]n|en desarrollo|borrador)\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();
        return { ...FIJAS['/aula'], contenido: previo({ h1: 'Aula virtual de Aim Education', intro: FIJAS['/aula'].descripcion,
            cuerpo: '<p>Cursos para estudiar a tu ritmo desde casa: la teoría y la técnica de cada cinturón de Taekwon-Do ITF y otros temas, con vídeos, materiales y tareas que corrige el profesor. Los alumnos entran con su cuenta de Aim Education.</p>',
            enlaces: cs.map(c => ({ ruta: `/aula/${c.id}`, texto: limpio(c.titulo), detalle: c.resumen })) }) };
    }));
    router.get('/aula/:id', pagina(async (req) => {
        if (!/^\d+$/.test(req.params.id)) return noExiste('Este curso');
        const c = (await pool.query(`SELECT id, titulo, resumen, descripcion, (portada IS NOT NULL) AS con_portada, updated_at, concepto FROM aim_aula_cursos WHERE id = $1 AND publicado`, [req.params.id])).rows[0];
        if (!c) return noExiste('Este curso');
        // El temario (temas y lecciones, solo sus títulos): lo único que dicen los
        // cursos sin descripción. Y el título sin las marcas de trabajo del panel
        // («(Previsualización)», «(En desarrollo)»), que en Google no pintan nada.
        const temas = (await pool.query(
            `SELECT t.titulo, COALESCE(json_agg(l.titulo ORDER BY l.orden, l.id) FILTER (WHERE l.id IS NOT NULL), '[]') AS lecciones
             FROM aim_aula_temas t LEFT JOIN aim_aula_lecciones l ON l.tema_id = t.id
             WHERE t.curso_id = $1 GROUP BY t.id ORDER BY t.orden, t.id`, [c.id]).catch(() => ({ rows: [] }))).rows;
        const nombre = String(c.titulo).replace(/\s*\((previsualizaci[oó]n|en desarrollo|borrador)\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();
        const nLecciones = temas.reduce((n, t) => n + t.lecciones.length, 0);
        const resumenTemario = temas.length ? `${temas.length} tema${temas.length === 1 ? '' : 's'}${nLecciones ? ` y ${nLecciones} lecci${nLecciones === 1 ? 'ón' : 'ones'}` : ''}: ${temas.map(t => t.titulo).join(', ')}.` : '';
        const descripcion = corto(c.resumen && c.resumen.length >= 70 ? c.resumen
            : `${c.resumen ? `${c.resumen.replace(/\.?$/, '.')} ` : ''}${nombre}, curso online del aula virtual de ${NEGOCIO.nombre} (${NEGOCIO.ciudad}). ${resumenTemario}`);
        const temario = temas.length ? `<h2>Temario</h2>${temas.map(t => `<h3>${esc(t.titulo)}</h3>${t.lecciones.length ? `<ul>${t.lecciones.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}`).join('')}` : '';
        return {
            titulo: nombre, descripcion, imagen: c.con_portada ? `/api/aula/cursos/${c.id}/portada?v=${new Date(c.updated_at).getTime()}` : null,
            jsonld: [{ '@context': 'https://schema.org', '@type': 'Course', name: nombre, description: descripcion || nombre, provider: { '@type': 'Organization', name: NEGOCIO.nombre, sameAs: `${base()}/` }, inLanguage: 'es-ES' },
                migas([['/', 'Inicio'], ['/aula', 'Aula virtual'], [`/aula/${c.id}`, nombre]])],
            contenido: previo({ h1: nombre, intro: c.resumen, cuerpo: `${c.descripcion ? `<p>${esc(c.descripcion).replace(/\n/g, '<br>')}</p>` : ''}${temario}`, tituloEnlaces: 'Más cursos del aula', enlaces: [{ ruta: '/aula', texto: 'Todos los cursos del aula virtual' }] }),
        };
    }));
    router.get('/tienda', pagina(async () => {
        const ps = (await pool.query(`SELECT id, nombre, categoria FROM aim_tienda_productos WHERE publicado ORDER BY orden, nombre`).catch(() => ({ rows: [] }))).rows;
        return { ...FIJAS['/tienda'], contenido: previo({ h1: 'Tienda de Aim Education', intro: FIJAS['/tienda'].descripcion, enlaces: ps.map(p => ({ ruta: `/tienda/${p.id}`, texto: p.nombre, detalle: p.categoria })) }) };
    }));
    router.get('/tienda/:id', pagina(async (req) => {
        if (req.params.id === 'carrito') return { titulo: 'Tu carrito', noindex: true };
        if (!/^\d+$/.test(req.params.id)) return noExiste('Este producto');
        const p = (await pool.query(
            `SELECT p.id, p.nombre, p.descripcion, p.categoria, (SELECT f.id FROM aim_tienda_fotos f WHERE f.producto_id = p.id ORDER BY f.orden, f.id LIMIT 1) AS foto
             FROM aim_tienda_productos p WHERE p.id = $1 AND p.publicado`, [req.params.id])).rows[0];
        if (!p) return noExiste('Este producto');
        // El precio (con IVA) y si queda, de sus tallas o colores a la venta. Google
        // pide la oferta en un producto (Search Console: «Debe especificarse "offers"…»):
        // un precio, una oferta; varios, de cuánto a cuánto. Sin nada a la venta, no
        // se dice que es un producto.
        const vs = (await pool.query(
            `SELECT v.etiqueta, ROUND(pr.precio * (1 + COALESCE(pr.iva_pct, 0) / 100.0), 2) AS precio, a.stock
             FROM aim_tienda_variantes v JOIN aim_precios pr ON pr.concepto = v.concepto AND pr.activo AND pr.precio > 0
             LEFT JOIN aim_almacen a ON a.concepto = v.concepto WHERE v.producto_id = $1 ORDER BY v.orden, v.id`, [p.id]).catch(() => ({ rows: [] }))).rows;
        const precios = vs.map(v => Number(v.precio));
        const euros = (n) => `${n.toFixed(2).replace('.', ',')} €`;
        const precioTexto = !precios.length ? '' : new Set(precios).size === 1 ? euros(precios[0]) : `desde ${euros(Math.min(...precios))}`;
        // Sin descripción, una que diga algo: qué es, cuánto cuesta y cómo se recoge.
        const descripcion = corto(p.descripcion && p.descripcion.length >= 70 ? p.descripcion
            : `${p.descripcion ? `${p.descripcion.replace(/\.?$/, '.')} ` : ''}${p.nombre}${p.categoria ? ` (${p.categoria.toLowerCase()})` : ''}${precioTexto ? `, ${precioTexto}` : ''}, en la tienda de ${NEGOCIO.nombre}: recógelo en el local de ${NEGOCIO.ciudad} o recíbelo en casa.`);
        const disponibilidad = `https://schema.org/${vs.some(v => v.stock == null || Number(v.stock) > 0) ? 'InStock' : 'OutOfStock'}`;
        const oferta = !precios.length ? null : new Set(precios).size === 1
            ? { '@type': 'Offer', url: absoluta(`/tienda/${p.id}`), price: precios[0].toFixed(2), priceCurrency: 'EUR', availability: disponibilidad, itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name: NEGOCIO.nombre } }
            : { '@type': 'AggregateOffer', url: absoluta(`/tienda/${p.id}`), lowPrice: Math.min(...precios).toFixed(2), highPrice: Math.max(...precios).toFixed(2), offerCount: precios.length, priceCurrency: 'EUR', availability: disponibilidad };
        return {
            titulo: p.nombre, descripcion, imagen: p.foto ? `/api/tienda/fotos/${p.foto}` : null,
            jsonld: [...(oferta ? [{ '@context': 'https://schema.org', '@type': 'Product', name: p.nombre, description: descripcion, ...(p.foto ? { image: [absoluta(`/api/tienda/fotos/${p.foto}`)] } : {}), brand: { '@type': 'Organization', name: NEGOCIO.nombre }, offers: oferta }] : []),
                migas([['/', 'Inicio'], ['/tienda', 'Tienda'], [`/tienda/${p.id}`, p.nombre]])],
            contenido: previo({ h1: p.nombre, intro: descripcion,
                cuerpo: `${p.descripcion ? `<p>${esc(p.descripcion).replace(/\n/g, '<br>')}</p>` : ''}${vs.length ? `<h2>Tallas y precios</h2><ul>${vs.map(v => `<li>${esc(v.etiqueta)}: ${esc(euros(Number(v.precio)))}${v.stock != null && Number(v.stock) <= 0 ? ' (agotado)' : ''}</li>`).join('')}</ul>` : ''}`,
                tituloEnlaces: 'Más en la tienda', enlaces: [{ ruta: '/tienda', texto: 'Todo el material de la tienda' }] }),
        };
    }));

    // ── Para los buscadores ──
    router.get('/robots.txt', (req, res) => {
        res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(
            `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /api/\nDisallow: /auth\nDisallow: /tienda/carrito\n\n`
            + `Sitemap: ${base()}/sitemap.xml\nSitemap: ${base()}/sitemap-noticias.xml\n`);
    });
    router.get('/sitemap.xml', async (req, res) => {
        try {
            const fijas = ['/', '/actividades', '/campamento', '/calendario', '/noticias', '/blog', '/aula', '/tienda', '/brickslab', '/conocenos', '/preguntas', '/contacto'];
            const [posts, cursos, productos] = await Promise.all([
                pool.query(`SELECT slug, tipo, COALESCE(updated_at, published_at) AS mod FROM aim_education_posts WHERE status = 'published' ORDER BY published_at DESC`),
                pool.query(`SELECT id, updated_at AS mod FROM aim_aula_cursos WHERE publicado`).catch(() => ({ rows: [] })),
                pool.query(`SELECT id, updated_at AS mod FROM aim_tienda_productos WHERE publicado`).catch(() => ({ rows: [] })),
            ]);
            const ultimaNoticia = posts.rows[0]?.mod;
            const url = (ruta, mod) => `  <url><loc>${esc(`${base()}${ruta}`)}</loc>${mod ? `<lastmod>${new Date(mod).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
            const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
                ...fijas.map(r => url(r, ['/', '/noticias', '/blog'].includes(r) ? ultimaNoticia : null)),
                ...ACTIVITIES.filter(a => !a.enlace).map(a => url(`/actividades/${a.id}`)),
                ...posts.rows.map(p => url(rutaPost(p).replace(p.slug, encodeURIComponent(p.slug)), p.mod)),
                ...cursos.rows.map(c => url(`/aula/${c.id}`, c.mod)),
                ...productos.rows.map(p => url(`/tienda/${p.id}`, p.mod)),
                '</urlset>'].join('\n');
            res.type('application/xml').set('Cache-Control', 'public, max-age=900').send(xml);
        } catch (e) { console.error('[seo] sitemap:', e.message); res.status(500).type('text/plain').send('No disponible.'); }
    });
    // Las noticias de los dos últimos días, con el formato de Google Noticias: es
    // lo que Google mira para encontrar enseguida lo recién publicado.
    router.get('/sitemap-noticias.xml', async (req, res) => {
        try {
            const r = await pool.query(
                `SELECT title, slug, tipo, published_at FROM aim_education_posts
                 WHERE status = 'published' AND published_at > NOW() - INTERVAL '2 days' ORDER BY published_at DESC LIMIT 1000`);
            const xml = ['<?xml version="1.0" encoding="UTF-8"?>',
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
                ...r.rows.map(p => `  <url><loc>${esc(`${base()}${rutaPost(p).replace(p.slug, encodeURIComponent(p.slug))}`)}</loc><news:news><news:publication><news:name>${NEGOCIO.nombre}</news:name><news:language>es</news:language></news:publication><news:publication_date>${new Date(p.published_at).toISOString()}</news:publication_date><news:title>${esc(p.title)}</news:title></news:news></url>`),
                '</urlset>'].join('\n');
            res.type('application/xml').set('Cache-Control', 'public, max-age=300').send(xml);
        } catch (e) { console.error('[seo] sitemap noticias:', e.message); res.status(500).type('text/plain').send('No disponible.'); }
    });

    return { router };
}
