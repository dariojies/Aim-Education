// ─────────────────────────────────────────────────────────────────────────────
// Seguimiento preventivo del alumnado (AE-660, prioridades 2 y 3). Lo comparten
// el servidor (seguimiento.js, incidencias) y la pantalla.
// ─────────────────────────────────────────────────────────────────────────────

// Lo que apunta un profe como «Seguimiento del interés y participación del
// alumno» desde Incidencias (no es una incidencia por resolver ni disciplinaria).
export const OBSERVACIONES_SEGUIMIENTO = [
    ['motivacion', 'Pérdida de motivación o entusiasmo'],
    ['participacion', 'Falta de participación'],
    ['abandonar', 'Dice que quiere dejar la actividad'],
    ['integracion', 'Dificultades de integración en el grupo'],
    ['actividad', 'Desmotivación por la actividad o cómo se da'],
    ['otra', 'Otra observación'],
];
export const NOMBRE_OBSERVACION = Object.fromEntries(OBSERVACIONES_SEGUIMIENTO);

// Estados de cada seguimiento. «Resuelta» y «Baja confirmada» lo cierran.
export const ESTADOS_SEGUIMIENTO = [
    ['revisar', 'Pendiente de revisar'],
    ['contactar', 'Pendiente de contactar con la familia'],
    ['contactado', 'Contacto realizado'],
    ['en_curso', 'Seguimiento en curso'],
    ['resuelta', 'Situación resuelta'],
    ['baja', 'Baja confirmada'],
];
export const NOMBRE_ESTADO_SEGUIMIENTO = Object.fromEntries(ESTADOS_SEGUIMIENTO);
export const ESTADOS_CERRADOS = ['resuelta', 'baja'];

// Los tres tipos de alerta del documento (la de asistencia, con dos causas).
export const TIPOS_ALERTA = {
    faltas: 'Faltas seguidas',
    asistencia: 'Baja la asistencia',
    observacion: 'Observación del profe',
    posible_baja: 'Posible baja',
};

// Criterio de la alerta de asistencia (se cambia desde el panel).
export const CRITERIOS_POR_DEFECTO = { bajada: 25, minimo: 50 };
