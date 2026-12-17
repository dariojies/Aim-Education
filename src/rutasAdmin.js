// Las direcciones del panel de administración (/admin/<ruta>) y la sección que
// abre cada una. Varias rutas pueden llevar a la misma sección: los nombres
// antiguos siguen valiendo porque están en avisos y correos ya enviados. La
// primera de cada lista es la que pone el menú al pulsar.
export const RUTAS_ADMIN = {
  overview: ['', 'resumen'],
  agenda: ['mi-dia', 'agenda'],
  espacio: ['mi-espacio'],
  // También /admin/clases/lista[/<grupo>] (los enlaces de Mi día y el Resumen).
  pasarlista: ['pasar-lista'],
  fichaje: ['fichaje'],
  support: ['soporte', 'tickets'],
  incidencias: ['incidencias'],
  mensajes: ['mensajes'],
  listas: ['contactos', 'listas'],
  // La oferta educativa para colegios (#652).
  colegios: ['colegios'],
  classes: ['clases'],
  speaking: ['clases-individuales', 'speaking'],
  faltas: ['faltas'],
  camp: ['campamento'],
  events: ['eventos'],
  galeria: ['fotos', 'galeria'],
  evaluacion: ['evaluacion'],
  aula: ['aula', 'aula-virtual'],
  aulasClase: ['aulas-clase'],
  titulos: ['titulos'],
  reportes: ['reportes'],
  students: ['alumnos'],
  familias: ['familias'],
  instructors: ['personal', 'instructores'],
  candidatos: ['candidatos'],
  billing: ['facturacion', 'ingresos'],
  // 'recibos' es el nombre antiguo: esa sección ahora son los gastos del club.
  payments: ['gastos', 'recibos'],
  club: ['club-deportivo'],
  bandeja: ['correo'],
  // Aim Design: imágenes, diplomas y correos. /admin/disenos era la pestaña
  // de los correos en Comunicación y /admin/diseno-grafico, la de las imágenes.
  grafico: ['aim-design', 'diseno-grafico', 'disenos'],
  redes: ['redes'],
  contactos: ['consultas'],
  comunicaciones: ['comunicaciones', 'crm'],
  almacen: ['almacen'],
  tienda: ['tienda'],
  objetos: ['objetos', 'objetos-perdidos'],
  brickslab: ['brickslab'],
  portada: ['portada'],
  fichaGoogle: ['ficha-google'],
  ctas: ['avisos'],
  news: ['noticias'],
  rangos: ['rangos'],
  settings: ['ajustes'],
  equipo_it: ['equipo-it'],
  cambios: ['cambios'],
};

// Las pestañas de Comunicación tienen dirección propia (/admin/campanas…), y
// también valen como /admin/comunicaciones/<pestaña>.
export const PESTANAS_CRM = ['campanas', 'segmentos', 'automatismos', 'publicaciones', 'rebotes'];

const SECCION_DE_RUTA = Object.fromEntries(
  Object.entries(RUTAS_ADMIN).flatMap(([id, rutas]) => rutas.map(r => [r, id]))
);

// De los trozos de la dirección (['admin', 'clases', 'lista', '12']) a la
// sección y, si es de Comunicación, la pestaña. Lo que no se conoce, al Resumen.
export function seccionDeRuta(seg = [], params = {}) {
  const s = seg[1] || '';
  // Pasar lista es uno solo, se llegue por el menú o por los enlaces antiguos
  // de Clases (/admin/clases/lista, ?vista=asistencia).
  if (s === 'clases' && (seg[2] === 'lista' || params.vista === 'asistencia')) return { view: 'pasarlista', pestana: null };
  if (PESTANAS_CRM.includes(s)) return { view: 'comunicaciones', pestana: s };
  const view = SECCION_DE_RUTA[s] || 'overview';
  // Aim Design: /admin/aim-design/correos…; la de antes de los correos, a su pestaña.
  if (view === 'grafico') return { view, pestana: s === 'disenos' ? 'correos' : seg[2] || null };
  const pestana = view === 'comunicaciones' && PESTANAS_CRM.includes(seg[2]) ? seg[2] : null;
  return { view, pestana };
}

// La dirección que pone el menú para una sección (y pestaña de Comunicación).
export function rutaDeSeccion(id, pestana) {
  if (pestana && PESTANAS_CRM.includes(pestana)) return `/admin/${pestana}`;
  const r = RUTAS_ADMIN[id]?.[0];
  return r ? `/admin/${r}` : '/admin';
}
