/**
 * Master Schedule Service (Single Source of Truth)
 * Clave compartida y modelo unificado de horarios para toda la aplicación.
 */

export const MASTER_SCHEDULE_STORAGE_KEY = 'project_nataly_master_schedule';

export const DAYS_CONFIG = [
  { id: 1, dia: 'LUNES', name: 'Lunes', short: 'Lun' },
  { id: 2, dia: 'MARTES', name: 'Martes', short: 'Mar' },
  { id: 3, dia: 'MIERCOLES', name: 'Miércoles', short: 'Mié' },
  { id: 4, dia: 'JUEVES', name: 'Jueves', short: 'Jue' },
  { id: 5, dia: 'VIERNES', name: 'Viernes', short: 'Vie' },
  { id: 6, dia: 'SABADO', name: 'Sábado', short: 'Sáb' }
];

export const DAY_NUMBER_TO_NAME = {
  1: 'LUNES',
  2: 'MARTES',
  3: 'MIERCOLES',
  4: 'JUEVES',
  5: 'VIERNES',
  6: 'SABADO',
  7: 'DOMINGO'
};

export const DAY_NAME_TO_NUMBER = {
  LUNES: 1,
  MARTES: 2,
  MIERCOLES: 3,
  'MIÉRCOLES': 3,
  JUEVES: 4,
  VIERNES: 5,
  SABADO: 6,
  'SÁBADO': 6,
  DOMINGO: 7
};

export const DAY_NUMBER_TO_DISPLAY = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo'
};

/**
 * Normaliza cualquier representación de día a la cadena estándar en mayúsculas: 'LUNES' | 'MARTES' | etc.
 */
export function normalizeDayToName(day) {
  if (!day && day !== 0) return 'LUNES';
  if (typeof day === 'number' || !isNaN(Number(day))) {
    return DAY_NUMBER_TO_NAME[Number(day)] || 'LUNES';
  }
  const clean = String(day).trim().toUpperCase();
  if (clean === 'MIÉRCOLES') return 'MIERCOLES';
  if (clean === 'SÁBADO') return 'SABADO';
  if (DAY_NAME_TO_NUMBER[clean]) return clean;
  return 'LUNES';
}

/**
 * Normaliza cualquier representación de día al número correspondiente (1 = Lunes, 6 = Sábado).
 */
export function normalizeDayToNumber(day) {
  if (typeof day === 'number') return day;
  if (!day) return 1;
  const num = Number(day);
  if (!isNaN(num) && num >= 1 && num <= 7) return num;
  const clean = String(day).trim().toUpperCase();
  return DAY_NAME_TO_NUMBER[clean] || 1;
}

/**
 * Normaliza cualquier representación de día para visualización ('Lunes', 'Martes', etc.)
 */
export function normalizeDayToDisplay(day) {
  const num = normalizeDayToNumber(day);
  return DAY_NUMBER_TO_DISPLAY[num] || 'Lunes';
}

/**
 * Normaliza un bloque de horario para garantizar el cumplimiento del modelo:
 * interface HorarioBloque {
 *   id: string;
 *   curso_id: string;
 *   materia_id: string;
 *   docente_id: string;
 *   salon_id: string;
 *   dia: 'LUNES' | 'MARTES' | 'MIERCOLES' | 'JUEVES' | 'VIERNES' | 'SABADO';
 *   hora_inicio: string;
 *   hora_fin: string;
 * }
 * Además preserva compatibilidad con nombres snake_case de Supabase.
 */
export function normalizeScheduleBlock(raw, courseLookup = null) {
  if (!raw) return null;

  const cursoId = String(raw.curso_id || raw.class_group_id || raw.course_id || '');
  const materiaId = String(raw.materia_id || raw.subject_id || '');
  const docenteId = raw.docente_id || raw.teacher_id || null;

  let salonId = raw.salon_id || raw.room_id || null;
  if (!salonId && courseLookup) {
    const course = typeof courseLookup.get === 'function'
      ? courseLookup.get(cursoId)
      : (Array.isArray(courseLookup) ? courseLookup.find(c => c.id === cursoId) : null);
    salonId = course?.salonId || course?.salon || 'Aula';
  }
  if (!salonId) {
    salonId = raw.salon || raw.room || 'Aula';
  }

  const dia = normalizeDayToName(raw.dia || raw.day_of_week);
  const dayOfWeek = normalizeDayToNumber(raw.day_of_week || raw.dia);

  const rawStart = raw.hora_inicio || raw.start_time || '07:00';
  const rawEnd = raw.hora_fin || raw.end_time || '08:00';
  const horaInicio = String(rawStart).slice(0, 5);
  const horaFin = String(rawEnd).slice(0, 5);

  return {
    id: String(raw.id || `sched-${cursoId}-${dayOfWeek}-${horaInicio}`),
    // Modelo Canónico Single Source of Truth
    curso_id: cursoId,
    materia_id: materiaId,
    docente_id: docenteId ? String(docenteId) : null,
    salon_id: String(salonId),
    dia,
    hora_inicio: horaInicio,
    hora_fin: horaFin,

    // Retrocompatibilidad con esquemas de Supabase y componentes legados
    class_group_id: cursoId,
    subject_id: materiaId,
    teacher_id: docenteId ? String(docenteId) : null,
    day_of_week: dayOfWeek,
    start_time: horaInicio,
    end_time: horaFin,
    topic: raw.topic || null,
    is_break: Boolean(raw.is_break),
    label: raw.label || null
  };
}

/**
 * Carga el horario maestro desde localStorage (fallback o sincronización offline).
 */
export function loadLocalMasterSchedule() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(MASTER_SCHEDULE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(b => normalizeScheduleBlock(b)).filter(Boolean);
  } catch (err) {
    console.warn('Error leyendo Master Schedule de localStorage:', err);
    return [];
  }
}

/**
 * Persiste el horario maestro en localStorage y notifica a los suscriptores.
 */
export function saveLocalMasterSchedule(blocks) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const normalized = (blocks || []).map(b => normalizeScheduleBlock(b)).filter(Boolean);
    window.localStorage.setItem(MASTER_SCHEDULE_STORAGE_KEY, JSON.stringify(normalized));
    if (typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('nataly_master_schedule_changed', { detail: { blocks: normalized } }));
    }
  } catch (err) {
    console.warn('Error guardando Master Schedule en localStorage:', err);
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function scheduleSlotKey(block) {
  return `${block.curso_id}:${block.day_of_week}:${block.hora_inicio}`;
}

/**
 * Fusiona bloques remotos (Supabase) con bloques locales.
 *
 * Supabase es la fuente de verdad: todo bloque remoto se conserva y prevalece.
 * De los bloques locales solo se conservan los que aún no se han sincronizado
 * (ID no-UUID, p. ej. `sched-...`) y que no ocupan la misma franja
 * (curso + día + hora de inicio) que un bloque remoto. Los bloques locales con
 * UUID que ya no existen en Supabase fueron eliminados remotamente y se descartan,
 * evitando que "resuciten" desde localStorage.
 */
export function mergeMasterSchedule(remoteBlocks = [], localBlocks = [], courseLookup = null) {
  const mergedMap = new Map();
  const occupiedSlots = new Set();

  // 1. Remotos primero (fuente de verdad)
  for (const block of remoteBlocks || []) {
    const normalized = normalizeScheduleBlock(block, courseLookup);
    if (normalized?.id) {
      mergedMap.set(normalized.id, normalized);
      occupiedSlots.add(scheduleSlotKey(normalized));
    }
  }

  // 2. Locales pendientes de sincronizar que no colisionan con remotos
  for (const block of localBlocks || []) {
    const normalized = normalizeScheduleBlock(block, courseLookup);
    if (!normalized?.id || mergedMap.has(normalized.id)) continue;
    if (UUID_PATTERN.test(normalized.id)) continue;
    if (occupiedSlots.has(scheduleSlotKey(normalized))) continue;
    mergedMap.set(normalized.id, normalized);
    occupiedSlots.add(scheduleSlotKey(normalized));
  }

  return Array.from(mergedMap.values());
}

/**
 * Filtra los bloques del horario maestro según curso o docente.
 */
export function filterScheduleBlocks(blocks = [], { cursoId = null, docenteId = null } = {}) {
  return (blocks || []).filter(block => {
    if (cursoId) {
      const matchCurso = String(block.curso_id || block.class_group_id) === String(cursoId);
      if (!matchCurso) return false;
    }
    if (docenteId) {
      const matchDocente = String(block.docente_id || block.teacher_id) === String(docenteId);
      if (!matchDocente) return false;
    }
    return true;
  });
}

/**
 * Construye la cuadrícula semanal (Lunes a Viernes o Sábado) con todas las clases resueltas.
 * IMPORTANTE: NO elimina los días vacíos; preserva todos los días lectivos para que las vistas
 * derivadas puedan renderizar limpiamente "Sin clases programadas".
 */
export function buildWeeklyScheduleGrid({
  blocks = [],
  includeSaturday = false,
  grades = [],
  subjects = [],
  teachers = []
} = {}) {
  const gradesMap = new Map(grades.map(g => [String(g.id), g]));
  const subjectsMap = new Map(subjects.map(s => [String(s.id), s]));
  const teachersMap = new Map(teachers.map(t => [String(t.id), t]));

  const daysToInclude = includeSaturday ? DAYS_CONFIG : DAYS_CONFIG.slice(0, 5);

  return daysToInclude.map(dayConfig => {
    const dayBlocks = (blocks || [])
      .filter(b => {
        const num = normalizeDayToNumber(b.day_of_week || b.dia);
        return num === dayConfig.id;
      })
      .sort((a, b) => (a.hora_inicio || a.start_time || '').localeCompare(b.hora_inicio || b.start_time || ''));

    const periods = dayBlocks.map(block => {
      const course = gradesMap.get(String(block.curso_id || block.class_group_id));
      const subject = subjectsMap.get(String(block.materia_id || block.subject_id));
      const teacher = teachersMap.get(String(block.docente_id || block.teacher_id));

      const start = block.hora_inicio || block.start_time || '07:00';
      const end = block.hora_fin || block.end_time || '08:00';

      return {
        id: block.id,
        blockId: block.id,
        curso_id: block.curso_id,
        classGroupId: block.class_group_id,
        courseName: course?.name || 'Curso',
        materia_id: block.materia_id,
        subjectId: block.subject_id,
        subject: subject?.name || (block.is_break ? (block.label || 'Receso') : 'Clase'),
        subjectName: subject?.name || (block.is_break ? (block.label || 'Receso') : 'Clase'),
        docente_id: block.docente_id,
        teacherId: block.teacher_id,
        teacher: teacher?.name || '',
        teacherName: teacher?.name || 'Docente asignado',
        salon_id: block.salon_id,
        room: course?.salon || block.salon_id || 'Aula',
        dia: block.dia,
        dayOfWeek: block.day_of_week,
        hora_inicio: start,
        hora_fin: end,
        startTime: start,
        endTime: end,
        time: `${start} - ${end}`,
        topic: block.topic,
        isBreak: Boolean(block.is_break),
        label: block.label
      };
    });

    return {
      day: dayConfig.name,
      dia: dayConfig.dia,
      short: dayConfig.short,
      dayOfWeek: dayConfig.id,
      periods
    };
  });
}
