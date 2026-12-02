// ─────────────────────────────────────────────────────────────────────────────
// Motivos de baja (AE-660, protocolo de fidelización). Los mismos en el
// cuestionario de las familias, en el que rellena secretaría durante la llamada
// y en la «causa identificada por AIM» de la dirección. Lo usan el servidor
// (bajas.js) y la pantalla de Bajas.
// ─────────────────────────────────────────────────────────────────────────────

export const MOTIVOS_BAJA = [
    ['interes', 'Pérdida de interés del alumno'],
    ['actividad', 'Insatisfacción con la actividad o sus contenidos'],
    ['profesor', 'Problemas relacionados con el profesor o la metodología'],
    ['convivencia', 'Problemas de relación o convivencia con otros alumnos'],
    ['progreso', 'Falta de progreso o de resultados percibidos'],
    ['horarios', 'Incompatibilidad de horarios o dificultades de conciliación'],
    ['economicos', 'Motivos económicos'],
    ['traslado', 'Cambio de colegio, domicilio o lugar de residencia'],
    ['tiempo', 'Exceso de actividades o falta de tiempo'],
    ['personales', 'Circunstancias personales o familiares'],
    ['etapa', 'Finalización de una etapa u objetivo'],
    ['otra_actividad', 'Cambio a otra actividad'],
    ['otro', 'Otro motivo'],
    ['no_indica', 'Prefiero no indicarlo'],
];
export const NOMBRE_MOTIVO_BAJA = Object.fromEntries(MOTIVOS_BAJA);
// Pregunta 2 (otros motivos): los mismos, sin «Prefiero no indicarlo».
export const MOTIVOS_SECUNDARIOS = MOTIVOS_BAJA.filter(([k]) => k !== 'no_indica');
// La causa que identifica AIM: los mismos motivos o «No determinado» si no hay
// datos suficientes (no es lo que declara la familia).
export const CAUSAS_AIM = [...MOTIVOS_SECUNDARIOS, ['no_determinado', 'No determinado']];
export const NOMBRE_CAUSA_AIM = Object.fromEntries(CAUSAS_AIM);

export const PREGUNTAS_BAJA = {
    motivo: '¿Cuál es el principal motivo por el que habéis decidido dejar la actividad?',
    otros: '¿Existe algún otro motivo que también haya influido en vuestra decisión?',
    mejorar: '¿Hay algo de la actividad, del profesor o de la organización que creéis que podríamos mejorar?',
    continuar: '¿Qué podríamos haber hecho para que vuestro hijo o hija hubiera querido continuar?',
};

// Lo que llega del formulario (de la familia o de secretaría), limpio.
export function limpiarRespuestasBaja(b = {}) {
    const motivo = NOMBRE_MOTIVO_BAJA[b.motivo] ? b.motivo : null;
    const otros = [...new Set((Array.isArray(b.otros) ? b.otros : b.otros ? [b.otros] : []).map(String))]
        .filter(k => k !== motivo && MOTIVOS_SECUNDARIOS.some(([x]) => x === k));
    const texto = (v) => String(v || '').trim().slice(0, 2000) || null;
    return { motivo, otros, mejorar: texto(b.mejorar), continuar: texto(b.continuar) };
}
