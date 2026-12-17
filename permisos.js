// ─────────────────────────────────────────────────────────────────────────────
// Quién puede ver y tocar qué en el panel.
//
// Este archivo lo usan el servidor y la pantalla a la vez, a propósito: si cada
// uno llevara su propia lista, acabarían diciendo cosas distintas y saldría un
// menú con secciones que luego dan 403, o peor, al revés.
//
// Esconder un botón no es seguridad: el permiso se comprueba SIEMPRE también en
// el servidor. Lo de aquí sirve para que la pantalla enseñe solo lo que hay.
// ─────────────────────────────────────────────────────────────────────────────

// De menos a más mando. El trabajador (personal que no da clase: limpieza,
// recepción…) está por debajo del instructor y por encima del alumno: entra al
// panel para fichar. 'secretaria' va por encima de los instructores y por debajo
// del dueño del club, que ve lo mismo salvo los ajustes. El Equipo IT tiene los
// mismos privilegios que el dueño del club. El IT Junior es quien acaba de entrar
// al Equipo IT: ve lo de un instructor (muchos además dan clase) más la
// planificación del equipo, y lleva los tickets que se le asignan.
export const RANGO = { trabajador: 1, instructor: 2, it_junior: 2, secretaria: 3, club_owner: 4, equipo_it: 4, superadmin: 5 };
export const ROLES_STAFF = Object.keys(RANGO);

export const NOMBRE_ROL = {
    trabajador: 'Trabajador',
    instructor: 'Instructor',
    secretaria: 'Secretaría',
    club_owner: 'Dueño del club',
    equipo_it: 'Equipo IT',
    it_junior: 'IT Junior',
    superadmin: 'Superadmin',
};

// Rangos que solo existen en Aim Education. La cuenta la comparten otras apps
// (Aim-Tul solo conoce alumno, instructor y dueño), así que estos no se escriben
// en ella: van en la tabla aim_rangos, y allí cada uno sigue con el suyo.
// Al IT Junior que además da clase se le deja la cuenta como instructor: sigue
// dando sus clases (y en Learning Dungeon) y aquí manda su rango.
export const RANGOS_PROPIOS = ['trabajador', 'secretaria', 'equipo_it', 'it_junior'];
// Los que se pueden dar desde el panel. El superadmin no: es un rango de
// desarrollo, para gente concreta, y no se muestra en ningún sitio.
export const RANGOS_ASIGNABLES = ['student', 'trabajador', 'instructor', 'secretaria', 'club_owner', 'it_junior', 'equipo_it'];
export const NOMBRE_RANGO = {
    student: 'Alumno', trabajador: 'Trabajador', instructor: 'Instructor', secretaria: 'Secretaría',
    club_owner: 'Dueño del club', it_junior: 'IT Junior', equipo_it: 'Equipo IT',
};
// Quien da clase en el panel: el instructor y el IT Junior (que puede darlas).
export const daClase = (rol) => rol === 'instructor' || rol === 'it_junior';

// El rango de alguien en Aim Education: el propio (aim_rangos) si lo tiene y, si
// no, el de su cuenta.
const rangoBase = (role, rangoAim) => String(rangoAim || role || '').toLowerCase();

// El rol con el que se entra al panel y que decide qué se puede hacer. El
// superadmin (dev_role) manda por encima de todo, pero no cambia el rango que se
// ve: es invisible.
export function rolEfectivo(role, devRole, rangoAim) {
    const base = rangoBase(role, rangoAim);
    if (base === 'superadmin' || String(devRole || '').toLowerCase() === 'superadmin'
        || String(role || '').toLowerCase() === 'superadmin') return 'superadmin';
    return RANGO[base] ? base : null; // null: no es personal del club
}

// El rango que se enseña. Nunca "superadmin": ese poder existe, pero no se ve.
export function rolVisible(role, rangoAim) {
    const base = rangoBase(role, rangoAim);
    return NOMBRE_RANGO[base] ? base : null;
}

export const mandaAlMenos = (rol, minimo) => (RANGO[rol] || 0) >= (RANGO[minimo] || 99);

// Qué puede hacer cada rol. Se parte de que todo está permitido y se recorta
// para los instructores y, más todavía, para los trabajadores.
export function permisosDe(rol) {
    // El trabajador solo entra a lo suyo: fichar, su día y soporte.
    const trabajador = rol === 'trabajador';
    // El IT Junior ve lo de un instructor (sus clases, si las da) más la
    // planificación del Equipo IT, y solo sus tickets.
    const itJunior = rol === 'it_junior';
    // Lo que no ve un instructor tampoco lo ve un trabajador (ni un IT Junior).
    const instructor = rol === 'instructor' || trabajador || itJunior;
    const jefe = mandaAlMenos(rol, 'club_owner');

    return {
        rol,
        // ── Secciones del menú ──
        secciones: {
            // El resumen lo tiene todo el mundo, cada uno con lo suyo (#327): el
            // trabajador ve su día (fichaje, tareas).
            overview: true,
            // La agenda es de cada uno: la tiene todo el que entra al panel.
            agenda: true,
            // Mi espacio (#497): sus nóminas, contratos, certificado y ficha. Todo el personal.
            espacio: true,
            students: !trabajador,
            familias: !instructor,
            billing: !instructor,
            payments: !instructor,     // gastos del club
            // El club deportivo (exámenes, federación, torneos): sus cobros, aparte de Aim.
            club: mandaAlMenos(rol, 'secretaria'),
            classes: !trabajador,
            // Las clases individuales (antes Speaking; tickets #228 y #388) las
            // gestionan los profes (apuntar alumnos) y las ve secretaría (llamar a
            // los padres). El id sigue siendo 'speaking'.
            speaking: !trabajador,
            // El fichaje (registro de jornada) lo usa TODO el personal, también los
            // instructores y los trabajadores: cada uno ficha su jornada (#233).
            fichaje: true,
            camp: !trabajador,
            // Los títulos y las notas de examen los sube el club, no el monitor.
            titulos: !instructor,
            // Objetos perdidos: lo lleva secretaría/dirección.
            objetos: !instructor,
            // El almacén (inventario) lo gestiona secretaría/dirección (ticket #250).
            almacen: !instructor,
            // La tienda online (#432): productos y pedidos, como el almacén.
            tienda: !instructor,
            reportes: !trabajador,
            events: !trabajador,
            news: !instructor,
            groups: !trabajador,
            instructors: !instructor,
            portada: !instructor,
            // La ficha de Google (AE-694): su horario y sus cierres, como la portada.
            fichaGoogle: !instructor,
            // Los avisos y llamadas a la acción de la web (#341), como la portada.
            ctas: !instructor,
            // Las consultas del formulario de contacto de la web (ticket #295):
            // las atienden secretaría y dirección.
            contactos: mandaAlMenos(rol, 'secretaria'),
            // Personas → Contactos (#499): la gente de las listas hechas a mano
            // (AMPAs, colegios, asociaciones…). Como Comunicación.
            listas: mandaAlMenos(rol, 'secretaria'),
            // La oferta educativa para colegios (#652): sus citas, horarios y oferta.
            colegios: mandaAlMenos(rol, 'secretaria'),
            // Los currículums de «Trabaja con nosotros» (#368): secretaría y dirección.
            candidatos: mandaAlMenos(rol, 'secretaria'),
            // La galería de fotos (#364): el club entero; los profes, solo de sus
            // clases (soloSusGrupos).
            galeria: !trabajador,
            // Evaluación (#411): los profes, de sus clases; la dirección, de todas.
            evaluacion: !trabajador,
            // El aula virtual (#433): los profes, los cursos de los que son
            // profesores (crearlos, su temario y corregir); el resto, todos.
            aula: !trabajador,
            // Las aulas de clase (tipo Classroom, una por clase): los profes, las
            // suyas (y las que sustituyen); secretaría y dirección, todas.
            aulasClase: !trabajador,
            // Brickslab y Biblioteca (#291): préstamos, catálogo, permisos y
            // votaciones. Lo llevan secretaría y dirección.
            brickslab: mandaAlMenos(rol, 'secretaria'),
            // Incidencias (#383): las registra cualquiera del personal (en su
            // apartado o desde la lista de clase); cada uno ve las suyas.
            incidencias: true,
            // Mensajes: el chat interno (privados y grupos del personal; el Equipo
            // IT, además, con cualquiera de la web). Lo tiene todo el personal.
            mensajes: true,
            // Faltas seguidas de los alumnos, para llamar a las familias: secretaría
            // y dirección.
            faltas: mandaAlMenos(rol, 'secretaria'),
            // CRM: segmentos, campañas y correo del club (tickets #310-#316).
            comunicaciones: mandaAlMenos(rol, 'secretaria'),
            // Aim Design (el «Canva» del club): carteles, posts, historias y diplomas.
            grafico: mandaAlMenos(rol, 'secretaria'),
            // La bandeja de correo: el suyo de @aimeducation.es (#449, todo el
            // personal) y, para secretaría y dirección, el general (info@, #317).
            bandeja: true,
            // Los mensajes de Messenger, Instagram y WhatsApp (#341), como el correo.
            redes: mandaAlMenos(rol, 'secretaria'),
            // La planificación del Equipo IT: la ven secretaría y dirección; solo
            // la tocan el propio equipo y los superadmin (editarEquipoIT).
            equipo_it: mandaAlMenos(rol, 'secretaria') || itJunior,
            // El registro de cambios de cada deploy (#397): lo leen secretaría y
            // dirección; lo escriben el Equipo IT y los superadmin (editarCambios).
            cambios: mandaAlMenos(rol, 'secretaria'),
            settings: jefe,            // los ajustes del club son cosa del club
            // Qué ve y qué avisos recibe cada rango (ticket #333).
            rangos: jefe,
            support: true,
        },

        // ── Qué se puede hacer dentro de cada una ──
        // El resumen de un instructor solo habla de lo suyo (el servidor elige
        // qué resumen toca según el rango: /api/admin/resumen).
        resumenGeneral: !instructor,
        // Las fichas de alumno se miran, no se tocan.
        editarAlumnos: !instructor,
        // Pasar lista y ver la lista solo de los grupos que lleva.
        soloSusGrupos: instructor,
        // Del campamento, solo la lista y la agenda del día.
        campCompleto: !instructor,
        // Las estadísticas de los demás no son asunto suyo.
        reportesGenerales: !instructor,
        // Los eventos se ven y se consultan los inscritos, pero no se tocan.
        editarEventos: !instructor,
        verDineroEventos: !instructor,
        // Un instructor pide que se cree un evento; lo aprueba el club.
        pedirEventos: daClase(rol),
        // En soporte ve sus tickets, como cualquiera desde su perfil.
        soporteCompleto: !instructor,
        // Los tickets de Aim Soluciones Digitales (la empresa que vende la web a
        // otras academias, y KidsNGrow): llevan datos de otros clientes, así que
        // solo el Equipo IT y los superadmin (los socios). Ni siquiera la dirección
        // ni secretaría de Aim, aunque tengan el soporte completo.
        soporteEmpresa: rol === 'equipo_it' || rol === 'superadmin',
        // Ver los fichajes de TODO el personal, corregir olvidos y exportar para la
        // Inspección es cosa de secretaría/dirección; un instructor solo ve el suyo.
        fichajesGestion: mandaAlMenos(rol, 'secretaria'),
        // Planificar las semanas del Equipo IT: el equipo y los superadmin.
        editarEquipoIT: rol === 'equipo_it' || rol === 'superadmin',
        // El IT Junior: solo sus propios tramos de la planificación.
        editarMiEquipoIT: itJunior,
        // Escribir en «Cambios» (#397): título y texto de cada deploy y entradas a mano.
        editarCambios: rol === 'equipo_it' || rol === 'superadmin',
        // Dar o quitar rangos del club (dueño del club y por encima).
        cambiarRangos: jefe,
        // Poner tareas en «Mi día» de cualquiera del personal, sin ticket:
        // secretaría, la dirección y el Equipo IT (secretaría desde AE-662).
        asignarTareas: mandaAlMenos(rol, 'secretaria'),
        // Bajas y su cuestionario (AE-660): secretaría y la dirección. La «causa
        // identificada por AIM», solo la dirección.
        bajas: mandaAlMenos(rol, 'secretaria'),
        // El panel de seguimiento preventivo del alumnado (AE-660): secretaría y dirección.
        seguimiento: mandaAlMenos(rol, 'secretaria'),
        causaBajas: jefe,
        // Incidencias (#383): secretaría y dirección las ven todas; solo la
        // dirección las gestiona (responsable, fecha límite, resolverlas). El
        // resto ve las que ha escrito y las que tiene que resolver.
        verTodasIncidencias: mandaAlMenos(rol, 'secretaria'),
        gestionarIncidencias: jefe,
        // El currículo de la evaluación (categorías, contenidos y objetivos, #411):
        // la dirección y el Equipo IT. Los profes lo usan, no lo cambian.
        editarCurriculo: jefe || rol === 'equipo_it',
        // Aula virtual (#433): todos los cursos, sus precios y dar o quitar el
        // acceso. Un instructor solo lleva los suyos y no toca dinero.
        aulaCompleta: !instructor,
        // El buzón general (info@) dentro de «Correo» (#449): nunca un profe ni un
        // trabajador, aunque se les dé el apartado. Ellos ven solo el suyo.
        correoGeneral: mandaAlMenos(rol, 'secretaria'),
        // Poner un correo del dominio (@aimeducation.es) en una ficha: da entrada a
        // ese buzón (#449), así que solo la dirección.
        correoDelDominio: jefe,
        // Mi espacio (#497): subir nóminas y contratos al personal y ver sus
        // certificados y fichas. Secretaría y la dirección.
        gestionarPersonal: mandaAlMenos(rol, 'secretaria'),
        // La firma de los correos y su aviso legal (#501): la dirección y el Equipo IT.
        // Cada uno pone su cargo y su teléfono.
        editarFirmaCorreo: jefe,
    };
}

// A partir de cuántas faltas seguidas hay que llamar a la familia: lo usan el
// aviso, la lista de faltas del servidor y la pantalla.
export const FALTAS_PARA_LLAMAR = 4;

// ── Avisos de la campanita (ticket #333) ──
// Quién recibe cada aviso. El servidor pregunta aquí antes de mandar cada uno
// (/api/admin/notificaciones) y la página «Rangos y permisos» lo enseña: así lo
// que se ve en esa página es siempre lo que pasa de verdad.
//   quien(permisos, rol) → ¿lo recibe? · nota(rol) → matiz para ese rango.
const todos = () => true;
const secretariaOMas = (p, rol) => mandaAlMenos(rol, 'secretaria');
export const AVISOS = [
    { id: 'tickets_sin_asignar', grupo: 'Soporte', texto: 'Tickets sin asignar', quien: (p) => p.soporteCompleto },
    { id: 'tickets_mios', grupo: 'Soporte', texto: 'Tickets asignados a ti', quien: todos },
    { id: 'tickets_mensajes', grupo: 'Soporte', texto: 'Mensajes nuevos en un ticket', quien: todos,
      nota: (p) => (p.soporteCompleto ? 'de todos los tickets' : 'solo de los suyos') },
    { id: 'cobros_pendientes', grupo: 'Dinero', texto: 'Cargos pendientes de cobrar', quien: (p) => p.secciones.billing },
    { id: 'caja_sin_cerrar', grupo: 'Dinero', texto: 'Días con cobros y sin arqueo de caja', quien: (p) => p.secciones.billing },
    { id: 'datos_fiscales', grupo: 'Dinero', texto: 'Cambios de datos fiscales por autorizar', quien: (p) => p.secciones.billing },
    // #600: lo mismo que avisa el libro registro, para arreglarlo antes de mandárselo a la gestoría.
    { id: 'facturas_sin_dni', grupo: 'Dinero', texto: 'Facturas emitidas sin el DNI del cliente', quien: (p) => p.secciones.billing },
    { id: 'campamento_sin_ficha', grupo: 'Clases', texto: 'Niños del campamento sin ficha', quien: (p) => p.campCompleto },
    { id: 'colegios_pendientes', grupo: 'Clases', texto: 'Peticiones de colegios sin contestar', quien: (p) => p.secciones.colegios },
    { id: 'eventos_propuestos', grupo: 'Clases', texto: 'Eventos propuestos sin decidir', quien: (p) => p.editarEventos },
    { id: 'eventos_respondidos', grupo: 'Clases', texto: 'Respuesta a un evento que ha propuesto', quien: (p) => !p.editarEventos },
    { id: 'lista_espera', grupo: 'Clases', texto: 'Clases con plaza libre y gente esperando', quien: (p, rol) => rol !== 'trabajador',
      nota: (p) => (p.soloSusGrupos ? 'solo de sus clases' : null) },
    { id: 'faltas', grupo: 'Clases', texto: `Alumnos con ${FALTAS_PARA_LLAMAR} o más faltas seguidas`, quien: (p) => p.secciones.faltas },
    // #638: lo que avisa un profe desde Pasar lista, para hablar con la familia.
    { id: 'avisos_profes', grupo: 'Clases', texto: 'Avisos de los profes sobre un alumno (va a faltar, está enfermo…)', quien: (p) => p.secciones.faltas },
    // Clases individuales (#388, antes «Speaking»): los ids no cambian, para no
    // perder lo que la dirección haya ajustado. Solo a quien ve el apartado: sin
    // él, el aviso llevaría a una página que no le abre.
    // Llamar es cosa de secretaría; quien no viene, de los profes de esa clase,
    // que citan a otra persona en el hueco (#406).
    { id: 'speaking_por_llamar', grupo: 'Clases individuales', texto: 'Alumnos de clases individuales sin contestar, por llamar a los padres', quien: (p, rol) => p.secciones.speaking && !daClase(rol) },
    // Las clases que da en lugar de un compañero ausente (#445).
    { id: 'sustituciones', grupo: 'Clases', texto: 'Clases en las que sustituye a un compañero', quien: (p, rol) => rol !== 'trabajador' },
    // Al que no puede le sustituye su reserva (#443): quién va en lugar de quién.
    { id: 'speaking_reserva', grupo: 'Clases individuales', texto: 'Se ha citado a un reserva porque el alumno no podía', quien: (p) => p.secciones.speaking },
    { id: 'speaking_rechazados', grupo: 'Clases individuales', texto: 'Alumnos que no vendrán a una clase individual (se va al verlo)', quien: (p, rol) => p.secciones.speaking && daClase(rol),
      nota: () => 'solo de sus clases' },
    { id: 'fotos', grupo: 'Familias', texto: 'Solicitudes del permiso de fotos', quien: (p) => p.editarAlumnos },
    { id: 'aulaclase', grupo: 'Clases', texto: 'Aulas de clase: entregas por corregir y comentarios de las familias', quien: (p) => p.secciones.aulasClase,
      nota: (p) => (p.soloSusGrupos ? 'solo de sus clases' : null) },
    // Las entregas del aula virtual (#433): los profes, de sus cursos.
    { id: 'aula_por_corregir', grupo: 'Clases', texto: 'Tareas del aula virtual por corregir', quien: (p) => p.secciones.aula,
      nota: (p) => (p.aulaCompleta ? null : 'solo de sus cursos') },
    // Las dudas de los alumnos (#461): el profesor del curso; si no tiene, secretaría.
    { id: 'aula_dudas', grupo: 'Clases', texto: 'Dudas del aula virtual por contestar', quien: (p) => p.secciones.aula,
      nota: (p) => (p.aulaCompleta ? 'de sus cursos y de los que no tienen profesor' : 'solo de sus cursos') },
    // Aim Design: la dirección aprueba lo que se va a publicar; quien lo diseñó se entera de la respuesta.
    { id: 'disenos_por_aprobar', grupo: 'Club', texto: 'Diseños de Aim Design esperando su aprobación', quien: (p, rol) => p.secciones.grafico && rol === 'club_owner' },
    { id: 'disenos_revision', grupo: 'Club', texto: 'Comentarios y respuestas en sus diseños de Aim Design', quien: (p) => p.secciones.grafico },
    { id: 'disenos_menciones', grupo: 'Club', texto: 'Le mencionan (@) en un comentario de Aim Design', quien: (p) => p.secciones.grafico },
    // Los correos que no llegan (#430), para arreglar la dirección.
    { id: 'correos_rebotan', grupo: 'Correo', texto: 'Correos que rebotan (no les llega nada)', quien: (p) => p.secciones.comunicaciones },
    // Las efemérides de Publicaciones (#479): una semana antes, si ese día no hay nada programado.
    { id: 'efemerides_sin_publicar', grupo: 'Club', texto: 'Efemérides sin nada programado en redes (una semana antes)', quien: (p) => p.secciones.comunicaciones },
    // La vigilancia de los servicios: si algo se cae, al Equipo IT y los superadmin.
    { id: 'servicios_caidos', grupo: 'Sistema', texto: 'Servicios de la web con problemas', quien: (p) => p.editarEquipoIT },
    { id: 'contactos', grupo: 'Familias', texto: 'Consultas de la web sin atender', quien: (p) => p.secciones.contactos },
    { id: 'candidatos', grupo: 'Club', texto: 'Candidaturas nuevas de «Trabaja con nosotros»', quien: (p) => p.secciones.candidatos },
    { id: 'correos_asignados', grupo: 'Correo', texto: 'Correos de info@ asignados a él', quien: (p) => p.secciones.bandeja && p.correoGeneral },
    { id: 'redes_sin_leer', grupo: 'Correo', texto: 'Mensajes de redes sociales sin leer (suyos o sin asignar)', quien: (p) => p.secciones.redes },
    { id: 'almacen', grupo: 'Club', texto: 'Artículos del almacén por debajo del mínimo', quien: (p) => p.secciones.almacen },
    { id: 'tienda_pedidos', grupo: 'Club', texto: 'Pedidos de la tienda pagados por preparar', quien: (p) => p.secciones.tienda },
    { id: 'brickslab_reservas', grupo: 'Club', texto: 'Reservas de Brickslab y Biblioteca por entregar', quien: (p) => p.secciones.brickslab },
    { id: 'incidencias_nuevas', grupo: 'Club', texto: 'Incidencias abiertas sin responsable', quien: (p) => p.gestionarIncidencias },
    { id: 'incidencias_mias', grupo: 'Club', texto: 'Incidencias que tiene que resolver', quien: todos },
    // #401: al personal implicado, al registrarla (o al añadirle después) y al
    // resolverla (también a quien la registró). Sin el apartado no podría abrirla.
    { id: 'incidencias_implicado', grupo: 'Club', texto: 'Incidencias en las que está implicado, y cuándo se resuelven', quien: (p) => p.secciones.incidencias },
    { id: 'chat_mensajes', grupo: 'Mensajes', texto: 'Mensajes nuevos del chat interno (privados, grupos y del Equipo IT)', quien: todos },
    { id: 'tareas_asignadas', grupo: 'Mi día', texto: 'Tareas que le ponen en Mi día', quien: todos },
    { id: 'tareas_hechas', grupo: 'Mi día', texto: 'Las tareas que ha puesto a otros, cuando se hacen', quien: (p) => p.asignarTareas },
    { id: 'documentos_personal', grupo: 'Mi espacio', texto: 'Nóminas, contratos y documentos nuevos en su espacio', quien: todos },
    { id: 'certificados_faltan', grupo: 'Mi espacio', texto: 'Personal sin el certificado de delitos sexuales subido', quien: (p) => p.gestionarPersonal },
    { id: 'resumen_horas', grupo: 'Fichaje', texto: 'Su resumen de horas del mes, por confirmar', quien: todos },
    { id: 'correcciones_por_aprobar', grupo: 'Fichaje', texto: 'Correcciones de su fichaje que le proponen', quien: todos },
    { id: 'correcciones_por_validar', grupo: 'Fichaje', texto: 'Correcciones de fichaje que piden los trabajadores', quien: secretariaOMas },
    { id: 'correcciones_respondidas', grupo: 'Fichaje', texto: 'Respuesta a una corrección que ha pedido', quien: todos },
    { id: 'ausencias_por_aprobar', grupo: 'Fichaje', texto: 'Vacaciones y ausencias por aprobar', quien: secretariaOMas },
    { id: 'ausencias_respondidas', grupo: 'Fichaje', texto: 'Respuesta a sus vacaciones o ausencias', quien: todos },
];
const AVISO_POR_ID = Object.fromEntries(AVISOS.map(a => [a.id, a]));
export function recibeAviso(id, permisos, rol) {
    const a = AVISO_POR_ID[id];
    if (!a) return false;
    // Lo que haya cambiado la dirección en «Rangos y permisos» manda.
    if (typeof permisos?.avisos?.[id] === 'boolean') return permisos.avisos[id];
    // Un superadmin recibe lo mismo que la dirección.
    return !!a.quien(permisos, rol === 'superadmin' ? 'club_owner' : rol);
}

// ── Permisos cambiados por la dirección (ticket #333) ──
// Desde «Rangos y permisos» el dueño del club puede cambiar qué apartados ve
// cada rango y qué avisos le llegan. Se guardan solo los cambios respecto a lo
// de fábrica: { rol: { secciones: { id: bool }, avisos: { id: bool } } }.
export const RANGOS_EDITABLES = ['trabajador', 'instructor', 'it_junior', 'secretaria', 'club_owner'];
// Lo que no se puede cambiar: el fichaje es obligatorio por ley para todo el
// personal, y el dueño no puede quedarse sin «Rangos y permisos» ni «Ajustes»
// (nadie podría deshacerlo). «Rangos y permisos» es solo de la dirección.
export function seccionFija(id, rol) {
    if (id === 'fichaje') return true;
    if (id === 'rangos') return true;
    // «Cambios» (#397) lista los asuntos de todos los tickets: queda como está
    // (de secretaría para arriba), sin poder abrírselo a instructores ni trabajadores.
    if (id === 'cambios') return true;
    if (rol === 'club_owner' && id === 'settings') return true;
    return false;
}
export function aplicarAjustesPermisos(p, rol, ajustes) {
    const a = ajustes?.[rol];
    if (!a || !RANGOS_EDITABLES.includes(rol)) return p;
    const secciones = { ...p.secciones };
    for (const [id, v] of Object.entries(a.secciones || {})) {
        if (id in secciones && !seccionFija(id, rol)) secciones[id] = !!v;
    }
    const avisos = {};
    for (const [id, v] of Object.entries(a.avisos || {})) if (AVISO_POR_ID[id]) avisos[id] = !!v;
    return { ...p, secciones, avisos };
}
// Deja unos ajustes recibidos solo con lo que se puede cambiar y solo con lo
// que difiere de lo de fábrica.
export function limpiarAjustesPermisos(entrada) {
    const out = {};
    for (const rol of RANGOS_EDITABLES) {
        const e = entrada?.[rol];
        if (!e) continue;
        const base = permisosDe(rol);
        const secciones = {}, avisos = {};
        for (const [id, v] of Object.entries(e.secciones || {})) {
            if (id in base.secciones && !seccionFija(id, rol) && !!v !== !!base.secciones[id]) secciones[id] = !!v;
        }
        const conSecciones = { ...base, secciones: { ...base.secciones, ...secciones } };
        for (const [id, v] of Object.entries(e.avisos || {})) {
            if (AVISO_POR_ID[id] && !!v !== recibeAviso(id, conSecciones, rol)) avisos[id] = !!v;
        }
        if (Object.keys(secciones).length || Object.keys(avisos).length) out[rol] = { secciones, avisos };
    }
    return out;
}

// Lo que se manda a la pantalla al entrar. El nombre es el del rango VISIBLE,
// no el efectivo: un superadmin ve su rango de verdad (p. ej. Secretaría).
export function sesionDe(rol, visible) {
    return { rol, nombreRol: NOMBRE_ROL[visible] || null, permisos: permisosDe(rol) };
}
