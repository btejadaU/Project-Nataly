/**
 * Motor algorítmico de generación de línea de tiempo y franjas horarias escolares
 * para Project Nataly.
 *
 * Soporta jornada dinámica, bloques base de 1 hora, recesos flexibles
 * y absorción de tiempo para mantener las horas en punto cerradas.
 */
import {
  isRustCoreReady,
  tryGenerateScheduleTimelineWithRustSync,
  tryCheckScheduleCollisionWithRustSync
} from '../services/rustCoreBridge.js';

export const START_HOUR_OPTIONS = [
  { value: '06:00', label: '06:00 AM' },
  { value: '06:30', label: '06:30 AM' },
  { value: '07:00', label: '07:00 AM (Estándar)' },
  { value: '07:30', label: '07:30 AM' },
  { value: '08:00', label: '08:00 AM' },
  { value: '08:30', label: '08:30 AM' },
  { value: '09:00', label: '09:00 AM' }
];

export const BREAK_DURATIONS = [
  { value: 15, label: '15 minutos' },
  { value: 20, label: '20 minutos' },
  { value: 30, label: '30 minutos' }
];

export function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMinutes) {
  const norm = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
  const hours = Math.floor(norm / 60);
  const minutes = norm % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function doTimeRangesOverlap(startA, endA, startB, endB) {
  const sA = timeToMinutes(startA);
  const eA = timeToMinutes(endA);
  const sB = timeToMinutes(startB);
  const eB = timeToMinutes(endB);
  return sA < eB && eA > sB;
}

/**
 * Genera el array ordenado de franjas horarias para la grilla semanal.
 *
 * @param {string} startHour - Hora inicial de la jornada (ej. '07:00')
 * @param {number} totalSlots - Número base de horas/franjas de clase (ej. 6)
 * @param {Array|Object} breaks - Lista o mapa de recesos por índice de franja (ej. [{ slotIndex: 2, duration: 15 }])
 * @returns {Array} timeline - Lista ordenada de franjas horarias y recesos
 */
export function generateScheduleTimeline(startHour = '07:00', totalSlots = 6, breaks = []) {
  if (isRustCoreReady()) {
    const rustResult = tryGenerateScheduleTimelineWithRustSync({
      startHour,
      totalSlots,
      breaks
    });
    if (rustResult !== undefined) {
      return rustResult;
    }
  }

  const startMinutes = timeToMinutes(startHour);
  const timeline = [];

  // Normalizar breaks a un mapa por slotIndex: { [slotIndex]: durationMinutes }
  const breaksBySlot = {};
  if (Array.isArray(breaks)) {
    for (const b of breaks) {
      if (b && typeof b.slotIndex === 'number') {
        breaksBySlot[b.slotIndex] = Number(b.duration || b.durationMinutes || 20);
      }
    }
  } else if (breaks && typeof breaks === 'object') {
    for (const [key, val] of Object.entries(breaks)) {
      breaksBySlot[Number(key)] = Number(val);
    }
  }

  let classSlotCounter = 1;

  for (let slotIdx = 0; slotIdx < totalSlots; slotIdx++) {
    const baseHourStart = startMinutes + slotIdx * 60;
    const baseHourEnd = baseHourStart + 60;
    const breakDuration = breaksBySlot[slotIdx] ? Number(breaksBySlot[slotIdx]) : 0;

    if (breakDuration >= 60) {
      // 1. Franja completa de receso escolar (ej. 60 min)
      timeline.push({
        id: `break-${slotIdx}`,
        slotIndex: slotIdx,
        isBreak: true,
        startTime: minutesToTime(baseHourStart),
        endTime: minutesToTime(baseHourEnd),
        durationMinutes: 60,
        label: `Receso escolar (60 min)`
      });
      // No se genera franja de clase absorbida en una hora completa de receso
    } else if (breakDuration > 0) {
      // 1. Franja de receso (desde el inicio de la hora hasta el fin del receso)
      const breakStart = baseHourStart;
      const breakEnd = baseHourStart + breakDuration;

      timeline.push({
        id: `break-${slotIdx}`,
        slotIndex: slotIdx,
        isBreak: true,
        startTime: minutesToTime(breakStart),
        endTime: minutesToTime(breakEnd),
        durationMinutes: breakDuration,
        label: `Receso escolar (${breakDuration} min)`
      });

      // 2. Franja de clase absorbida (inicia al terminar el receso y termina en la siguiente hora en punto)
      const classStart = breakEnd;
      const classEnd = baseHourEnd;
      const classDuration = 60 - breakDuration;

      timeline.push({
        id: `slot-${slotIdx}`,
        slotIndex: slotIdx,
        isBreak: false,
        startTime: minutesToTime(classStart),
        endTime: minutesToTime(classEnd),
        durationMinutes: classDuration,
        label: `${classSlotCounter}ª Franja`
      });

      classSlotCounter++;
    } else {
      // Franja estándar completa de 60 minutos
      timeline.push({
        id: `slot-${slotIdx}`,
        slotIndex: slotIdx,
        isBreak: false,
        startTime: minutesToTime(baseHourStart),
        endTime: minutesToTime(baseHourEnd),
        durationMinutes: 60,
        label: `${classSlotCounter}ª Franja`
      });

      classSlotCounter++;
    }
  }

  return timeline;
}

/**
 * Valida conflictos y colisiones de horario:
 * - Cruce de Docente: El mismo profesor programado en dos salones a la misma hora
 * - Cruce de Aula: Dos asignaturas simultáneas en el mismo salón físico
 * - Cruce de Curso: El mismo curso con dos materias en la misma franja
 *
 * @param {Object} params
 * @returns {Object|null} { type, message } o null si no hay conflicto
 */
export function checkScheduleCollision({
  blockData,
  allBlocks = [],
  activeCourse = null,
  courses = [],
  subjects = [],
  salones = [],
  editingBlockId = null
}) {
  if (isRustCoreReady()) {
    const rustResult = tryCheckScheduleCollisionWithRustSync({
      blockData,
      allBlocks,
      activeCourse,
      courses,
      subjects,
      salones,
      editingBlockId
    });
    if (rustResult !== undefined) {
      return rustResult;
    }
  }

  if (!blockData || blockData.blockType === 'break') return null;
  if (!blockData.dayOfWeek || !blockData.startTime || !blockData.endTime) return null;

  const startMin = timeToMinutes(blockData.startTime);
  const endMin = timeToMinutes(blockData.endTime);

  if (startMin >= endMin) {
    return {
      type: 'invalid_range',
      message: 'La hora de inicio debe ser anterior a la hora de fin.'
    };
  }

  const targetDay = Number(blockData.dayOfWeek);

  for (const b of allBlocks) {
    if (editingBlockId && b.id === editingBlockId) continue;
    if (Number(b.day_of_week) !== targetDay) continue;

    const overlap = doTimeRangesOverlap(blockData.startTime, blockData.endTime, b.start_time, b.end_time);
    if (!overlap) continue;

    const bTimeFmt = `${b.start_time.slice(0, 5)} - ${b.end_time.slice(0, 5)}`;
    const bCourse = courses.find(g => g.id === b.class_group_id);
    const bSubject = subjects.find(s => s.id === b.subject_id);

    // 1. Cruce de Docente: Impedir que el mismo profesor sea programado en dos salones distintos en la misma franja
    if (blockData.teacherId && b.teacher_id === blockData.teacherId) {
      const otherCourse = bCourse?.name || 'otro curso';
      return {
        type: 'teacher',
        message: `El docente ya tiene una clase asignada en ${otherCourse} a esta hora (${bTimeFmt}).`
      };
    }

    // 2. Cruce de Aula: Validar que un salón/aula física no tenga dos asignaturas simultáneamente
    if (activeCourse?.salonId && bCourse?.salonId === activeCourse.salonId && b.class_group_id !== activeCourse.id) {
      const salonObj = salones.find(s => s.id === activeCourse.salonId);
      const salonName = salonObj?.name || activeCourse?.salon || 'el aula';
      const otherCourse = bCourse?.name || 'otro curso';
      return {
        type: 'salon',
        message: `El salón "${salonName}" ya se encuentra ocupado por ${otherCourse} en esta franja horaria (${bTimeFmt}).`
      };
    }

    // 3. Cruce de Curso: El mismo curso ya tiene asignada otra asignatura en esta franja
    if (activeCourse && b.class_group_id === activeCourse.id) {
      return {
        type: 'course',
        message: `El curso ${activeCourse.name} ya tiene asignada la materia "${bSubject?.name || 'otra asignatura'}" a esta misma hora (${bTimeFmt}).`
      };
    }
  }

  return null;
}
