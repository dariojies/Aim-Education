// ─────────────────────────────────────────────────────────────────────────────
// Preguntas frecuentes de la web (/preguntas, auditoría SEO de dic. 2026): lo
// que preguntan las familias antes de llamar. Las usan la página (React) y
// seo.js (el HTML y los datos FAQPage para Google), así que solo datos: nada de
// React. Todo sale de lo que ya hace la web; lo que cambia (edades, precio del
// Pase Explorador) se calcula, para que no se quede viejo.
//
// Cada respuesta es una lista de trozos: texto o { a: 'texto', href: '/ruta' }.
// ─────────────────────────────────────────────────────────────────────────────
import { ACTIVITIES } from './actividadesWeb.js';

export const TELEFONO = '956 742 216';
export const CORREO = 'info@aimeducation.es';
export const DIRECCION_CORTA = 'Urb. Terrazas de Doña Lola, Local 1, 11203 Algeciras (Cádiz)';

// «Taekwon-Do ITF: desde 3 años», de las fichas de cada actividad.
function edades() {
  return ACTIVITIES
    .filter(a => !a.enlace && a.id !== 'camaleon' && a.ages && /\d|adult/i.test(a.ages))
    .map(a => `${a.name}: ${a.ages.split('·')[0].trim().replace(/^./, c => c.toLowerCase())}`);
}

// `pase` y `matricula`: sus precios del catálogo («15 €»), o null si no se saben.
export function preguntasFrecuentes({ pase, matricula } = {}) {
  return [
    { id: 'empezar', tema: 'Empezar', color: 'var(--c-taekwondo, #21B668)', preguntas: [
      { p: '¿A partir de qué edad se puede empezar?',
        r: ['Depende de la actividad. Los grupos van por edades, desde los 3 años hasta adultos. ',
          `${edades().join('; ')}. `,
          'Los más pequeños, de 3 a 5 años, empiezan en el Taekwon-Do jugando, con el ', { a: 'Programa Camaleón', href: '/actividades/camaleon' }, '.'] },
      { p: '¿Se puede probar antes de apuntarse?',
        r: [`Sí. Con el Pase Explorador${pase ? ` (${pase})` : ''} tienes 3 sesiones para probar las actividades que quieras y ver cuál te gusta. `,
          'Si te apuntas en los 30 días siguientes, lo que pagaste por el pase se descuenta de tu primera mensualidad.'] },
      { p: '¿Cómo me apunto?',
        r: ['Puedes reservar tu plaza en la web, ', { a: 'creando tu cuenta', href: '/auth?mode=register' },
          `; llamarnos al ${TELEFONO}; o pasarte por la academia y te ayudamos.`] },
      { p: '¿Me puedo apuntar con el curso ya empezado?',
        r: ['Sí, si queda sitio en el grupo. En la página de cada actividad ves qué grupos tienen plazas libres y cuáles están completos; en estos puedes apuntarte a la lista de espera. ',
          { a: 'Ver actividades y horarios', href: '/actividades' }, '.'] },
    ] },
    { id: 'precios', tema: 'Precios y pagos', color: 'var(--c-ingles, #00A6DA)', preguntas: [
      { p: '¿Cuánto cuesta cada actividad?',
        r: [`Depende de la actividad y del grupo. Te lo contamos sin compromiso: llámanos al ${TELEFONO}, escríbenos a ${CORREO} o desde la página de `,
          { a: 'contacto', href: '/contacto' }, '.'] },
      { p: '¿Hay que pagar matrícula?',
        r: [`Sí: al apuntarse hay una matrícula${matricula ? ` de ${matricula}` : ''}. Después, cada mes, la mensualidad de cada actividad.`] },
      { p: '¿Hay descuento por hacer varias actividades?',
        r: ['Sí. Con varias actividades contratadas, las mensualidades tienen descuento: un 5 % con 2, un 8 % con 3 y un 10 % con 4 o más.'] },
      { p: '¿Cómo se paga?',
        r: ['En la academia, en efectivo, con tarjeta o por Bizum, o con tarjeta desde tu cuenta en la web. Cada pago tiene su factura, que puedes descargar cuando quieras en «Pagos y recibos».'] },
    ] },
    { id: 'clases', tema: 'Las clases', color: 'var(--c-ballet, #E8559F)', preguntas: [
      { p: '¿Cuántos alumnos hay en cada grupo?',
        r: ['Pocos. Limitamos las plazas de todas las actividades para trabajar en grupos reducidos y organizados por edades, con la atención más personalizada posible.'] },
      { p: '¿Cuándo empieza y acaba el curso?',
        r: ['El curso va de septiembre a junio. Los días sin clase (festivos y vacaciones) y los eventos están en el ', { a: 'calendario', href: '/calendario' }, '.'] },
      { p: '¿Hay exámenes oficiales?',
        r: ['Sí. En Taekwon-Do, los exámenes de cinturón de la ITF; en inglés preparamos los exámenes de Cambridge English; y el ballet sigue el programa de la Royal Academy of Dance.'] },
      { p: '¿Cómo sé lo que hace mi hijo en clase?',
        r: ['En tu cuenta de la web y en la app: sus clases y horarios, la asistencia, los avisos del club, las fotos de las clases y los recibos.'] },
      { p: '¿Hay campamento en verano?',
        r: ['Sí, para niños de 4 a 14 años, por la mañana: deporte, inglés y talleres creativos, con un tema distinto cada semana. ',
          { a: 'Ver el campamento', href: '/campamento' }, '.'] },
    ] },
    { id: 'donde', tema: 'Dónde estamos', color: 'var(--c-robotica, #F5A400)', preguntas: [
      { p: '¿Dónde está la academia?',
        r: [`En la ${DIRECCION_CORTA}. Puedes llamarnos al ${TELEFONO} o escribirnos a ${CORREO}. `, { a: 'Cómo llegar', href: '/contacto' }, '.'] },
    ] },
  ];
}

// La respuesta en texto llano (para Google y para buscar).
export const textoRespuesta = (r) => r.map(x => (typeof x === 'string' ? x : x.a)).join('').trim();
