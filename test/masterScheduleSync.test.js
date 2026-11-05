import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeScheduleBlock,
  normalizeDayToName,
  normalizeDayToNumber,
  filterScheduleBlocks,
  buildWeeklyScheduleGrid,
  mergeMasterSchedule,
  MASTER_SCHEDULE_STORAGE_KEY
} from '../src/services/masterScheduleService.js';

describe('Centralized Master Schedule Synchronization Engine', () => {
  const mockCourses = [
    { id: 'septimo-a', name: 'Séptimo A', salon: 'Aula 102' },
    { id: 'noveno-a', name: 'Noveno A', salon: 'Aula 205' },
    { id: 'undecimo-a', name: 'Undécimo A', salon: 'Aula 301' }
  ];

  const mockSubjects = [
    { id: 'estadistica-y-analisis', name: 'Estadística y análisis' },
    { id: 'matematicas', name: 'Matemáticas' },
    { id: 'ingles', name: 'Inglés' },
    { id: 'lengua-castellana', name: 'Lengua Castellana' }
  ];

  const mockTeachers = [
    { id: 'docente-nataly', name: 'Nataly Ramírez' },
    { id: 'docente-carlos', name: 'Carlos Gómez' },
    { id: 'docente-laura', name: 'Laura Vega' }
  ];

  describe('1. Modelo de Datos Centralizado (normalizeScheduleBlock)', () => {
    it('normalizes Supabase snake_case row to canonical HorarioBloque format', () => {
      const supabaseRow = {
        id: 'block-uuid-123',
        class_group_id: 'septimo-a',
        subject_id: 'estadistica-y-analisis',
        teacher_id: 'docente-nataly',
        room_id: 'aula-102',
        day_of_week: 1, // Lunes
        start_time: '07:00:00',
        end_time: '08:00:00'
      };

      const normalized = normalizeScheduleBlock(supabaseRow, mockCourses);

      // Verificación de modelo canónico Single Source of Truth
      assert.equal(normalized.id, 'block-uuid-123');
      assert.equal(normalized.curso_id, 'septimo-a');
      assert.equal(normalized.materia_id, 'estadistica-y-analisis');
      assert.equal(normalized.docente_id, 'docente-nataly');
      assert.equal(normalized.salon_id, 'aula-102');
      assert.equal(normalized.dia, 'LUNES');
      assert.equal(normalized.hora_inicio, '07:00');
      assert.equal(normalized.hora_fin, '08:00');

      // Verificación de retrocompatibilidad con Supabase
      assert.equal(normalized.class_group_id, 'septimo-a');
      assert.equal(normalized.subject_id, 'estadistica-y-analisis');
      assert.equal(normalized.teacher_id, 'docente-nataly');
      assert.equal(normalized.day_of_week, 1);
      assert.equal(normalized.start_time, '07:00');
      assert.equal(normalized.end_time, '08:00');
    });

    it('handles canonical Spanish property names and accents correctly', () => {
      const canonicalInput = {
        id: 'block-456',
        curso_id: 'septimo-a',
        materia_id: 'matematicas',
        docente_id: 'docente-carlos',
        salon_id: 'aula-102',
        dia: 'MIÉRCOLES',
        hora_inicio: '08:00',
        hora_fin: '09:00'
      };

      const normalized = normalizeScheduleBlock(canonicalInput, mockCourses);
      assert.equal(normalized.dia, 'MIERCOLES');
      assert.equal(normalized.day_of_week, 3);
      assert.equal(normalized.hora_inicio, '08:00');
      assert.equal(normalized.hora_fin, '09:00');
    });

    it('resolves salon from course lookup when salon_id is absent in block', () => {
      const blockWithoutSalon = {
        id: 'block-no-salon',
        curso_id: 'noveno-a',
        materia_id: 'ingles',
        docente_id: 'docente-laura',
        dia: 'JUEVES',
        hora_inicio: '09:00',
        hora_fin: '10:00'
      };

      const normalized = normalizeScheduleBlock(blockWithoutSalon, mockCourses);
      assert.equal(normalized.salon_id, 'Aula 205');
    });

    it('normalizes day helper functions (normalizeDayToName & normalizeDayToNumber)', () => {
      assert.equal(normalizeDayToName(1), 'LUNES');
      assert.equal(normalizeDayToName(2), 'MARTES');
      assert.equal(normalizeDayToName(3), 'MIERCOLES');
      assert.equal(normalizeDayToName('MIÉRCOLES'), 'MIERCOLES');
      assert.equal(normalizeDayToName(6), 'SABADO');
      assert.equal(normalizeDayToName('SÁBADO'), 'SABADO');

      assert.equal(normalizeDayToNumber('LUNES'), 1);
      assert.equal(normalizeDayToNumber('MARTES'), 2);
      assert.equal(normalizeDayToNumber('MIERCOLES'), 3);
      assert.equal(normalizeDayToNumber('MIÉRCOLES'), 3);
      assert.equal(normalizeDayToNumber('SABADO'), 6);
      assert.equal(normalizeDayToNumber('SÁBADO'), 6);
      assert.equal(normalizeDayToNumber(4), 4);
    });
  });

  describe('2. Sincronización y Filtrado por Rol (filterScheduleBlocks)', () => {
    // Escenario real: Admin configuró:
    // - 1 clase en Séptimo A (Lunes 07:00 - 08:00 Nataly)
    // - 1 clase en Noveno A (Miércoles 09:00 - 10:00 Nataly)
    // - 1 clase en Undécimo A (Lunes 07:00 - 08:30 Carlos) -> solapada a las 07:00 en otro salón!
    const masterBlocks = [
      normalizeScheduleBlock({
        id: 'sched-1',
        curso_id: 'septimo-a',
        materia_id: 'estadistica-y-analisis',
        docente_id: 'docente-nataly',
        salon_id: 'aula-102',
        dia: 'LUNES',
        hora_inicio: '07:00',
        hora_fin: '08:00'
      }),
      normalizeScheduleBlock({
        id: 'sched-2',
        curso_id: 'noveno-a',
        materia_id: 'estadistica-y-analisis',
        docente_id: 'docente-nataly',
        salon_id: 'aula-205',
        dia: 'MIERCOLES',
        hora_inicio: '09:00',
        hora_fin: '10:00'
      }),
      normalizeScheduleBlock({
        id: 'sched-3',
        curso_id: 'undecimo-a',
        materia_id: 'matematicas',
        docente_id: 'docente-carlos',
        salon_id: 'aula-301',
        dia: 'LUNES',
        hora_inicio: '07:00',
        hora_fin: '08:30'
      })
    ];

    it('Student/Guardian View: filters strictly by curso_id and eliminates overlaps from other grades', () => {
      // Alumno de Séptimo A: sólo debe ver sched-1 (Lunes 7-8 AM).
      // NO debe ver sched-3 (Undécimo A a las 7:00 AM) ni sched-2 (Noveno A).
      const studentBlocks = filterScheduleBlocks(masterBlocks, { cursoId: 'septimo-a' });

      assert.equal(studentBlocks.length, 1);
      assert.equal(studentBlocks[0].id, 'sched-1');
      assert.equal(studentBlocks[0].curso_id, 'septimo-a');
      assert.equal(studentBlocks[0].hora_inicio, '07:00');
    });

    it('Teacher View: filters strictly by docente_id across all grades taught by the teacher', () => {
      // Profesora Nataly dicta en Séptimo A y en Noveno A.
      // Debe ver sched-1 y sched-2, pero NO sched-3 (Carlos).
      const natalyBlocks = filterScheduleBlocks(masterBlocks, { docenteId: 'docente-nataly' });

      assert.equal(natalyBlocks.length, 2);
      const coursesTaught = natalyBlocks.map(b => b.curso_id).sort();
      assert.deepEqual(coursesTaught, ['noveno-a', 'septimo-a']);

      // Al cambiar de profesor a Carlos:
      const carlosBlocks = filterScheduleBlocks(masterBlocks, { docenteId: 'docente-carlos' });
      assert.equal(carlosBlocks.length, 1);
      assert.equal(carlosBlocks[0].id, 'sched-3');
      assert.equal(carlosBlocks[0].curso_id, 'undecimo-a');
    });
  });

  describe('3. Cuadrícula Semanal Derivada y Días Vacíos (buildWeeklyScheduleGrid)', () => {
    it('preserves all school days (Lunes a Viernes) and marks unscheduled days with empty periods', () => {
      // Solo 1 bloque en Séptimo A el Lunes
      const septimoBlocks = [
        normalizeScheduleBlock({
          id: 'sched-1',
          curso_id: 'septimo-a',
          materia_id: 'estadistica-y-analisis',
          docente_id: 'docente-nataly',
          salon_id: 'aula-102',
          dia: 'LUNES',
          hora_inicio: '07:00',
          hora_fin: '08:00'
        })
      ];

      const weeklyGrid = buildWeeklyScheduleGrid({
        blocks: septimoBlocks,
        includeSaturday: false,
        grades: mockCourses,
        subjects: mockSubjects,
        teachers: mockTeachers
      });

      assert.equal(weeklyGrid.length, 5, 'Must have exactly 5 days for Mon-Fri');

      // Lunes: 1 período resuelto con metadatos completos
      const lunes = weeklyGrid[0];
      assert.equal(lunes.dia, 'LUNES');
      assert.equal(lunes.dayOfWeek, 1);
      assert.equal(lunes.periods.length, 1);
      assert.equal(lunes.periods[0].subjectName, 'Estadística y análisis');
      assert.equal(lunes.periods[0].teacherName, 'Nataly Ramírez');
      assert.equal(lunes.periods[0].time, '07:00 - 08:00');

      // Martes, Miércoles, Jueves, Viernes: períodos vacíos para mostrar "Sin clases programadas"
      for (let i = 1; i < 5; i++) {
        const day = weeklyGrid[i];
        assert.equal(day.periods.length, 0, `Day ${day.dia} must have 0 periods when unscheduled`);
      }
    });

    it('orders periods chronologically within a day', () => {
      const multiBlocks = [
        normalizeScheduleBlock({
          id: 'b-2',
          curso_id: 'septimo-a',
          materia_id: 'ingles',
          dia: 'LUNES',
          hora_inicio: '09:00',
          hora_fin: '10:00'
        }),
        normalizeScheduleBlock({
          id: 'b-1',
          curso_id: 'septimo-a',
          materia_id: 'estadistica-y-analisis',
          dia: 'LUNES',
          hora_inicio: '07:00',
          hora_fin: '08:00'
        })
      ];

      const grid = buildWeeklyScheduleGrid({
        blocks: multiBlocks,
        grades: mockCourses,
        subjects: mockSubjects,
        teachers: mockTeachers
      });

      const lunes = grid[0];
      assert.equal(lunes.periods.length, 2);
      assert.equal(lunes.periods[0].hora_inicio, '07:00');
      assert.equal(lunes.periods[1].hora_inicio, '09:00');
    });
  });

  describe('4. Fusión y Persistencia (mergeMasterSchedule)', () => {
    it('merges local and remote blocks avoiding duplicate IDs', () => {
      const local = [
        { id: 'b-1', curso_id: 'septimo-a', materia_id: 'matematicas', dia: 'LUNES', hora_inicio: '07:00', hora_fin: '08:00' },
        { id: 'b-local-only', curso_id: 'septimo-a', materia_id: 'ingles', dia: 'MARTES', hora_inicio: '08:00', hora_fin: '09:00' }
      ];

      const remote = [
        { id: 'b-1', curso_id: 'septimo-a', materia_id: 'estadistica-y-analisis', dia: 'LUNES', hora_inicio: '07:00', hora_fin: '08:00' },
        { id: 'b-remote-only', curso_id: 'septimo-a', materia_id: 'lengua-castellana', dia: 'MIERCOLES', hora_inicio: '10:00', hora_fin: '11:00' }
      ];

      const merged = mergeMasterSchedule(remote, local, mockCourses);
      assert.equal(merged.length, 3);

      const b1 = merged.find(b => b.id === 'b-1');
      // Remote overrides local when both exist
      assert.equal(b1.materia_id, 'estadistica-y-analisis');
    });

    it('exports expected storage key constant', () => {
      assert.equal(MASTER_SCHEDULE_STORAGE_KEY, 'project_nataly_master_schedule');
    });
  });

  describe('5. Cruce de Asistencia Reactivo (Historial de Asistencia por Clases)', () => {
    it('attendance modal generates classes ONLY from Master Schedule and does not invent classes on unscheduled days', () => {
      // Supongamos que el Admin configuró solo Lunes 07:00 - 08:00 en Séptimo A
      const adminMasterSchedule = [
        normalizeScheduleBlock({
          id: 'sched-mon-1',
          curso_id: 'septimo-a',
          materia_id: 'estadistica-y-analisis',
          docente_id: 'docente-nataly',
          salon_id: 'aula-102',
          dia: 'LUNES',
          hora_inicio: '07:00',
          hora_fin: '08:00'
        })
      ];

      // Simulamos la lógica de cruce de AttendanceCalendarModal:
      const studentGradeId = 'septimo-a';
      const studentCourseHorarios = adminMasterSchedule.filter(
        h => (h.curso_id || h.class_group_id) === studentGradeId
      );

      // Registros de asistencia del estudiante:
      const studentAttendances = [
        { student_id: 'st-julia', date: '2026-10-12', subject_id: 'estadistica-y-analisis', status: 'presente' }
      ];

      // Verificar para cada día de la semana (1..5):
      const resultsByDay = [1, 2, 3, 4, 5].map(dayOfWeekId => {
        const dayBlocks = studentCourseHorarios.filter(
          h => normalizeDayToNumber(h.day_of_week || h.dia) === dayOfWeekId
        );

        if (dayBlocks.length === 0) {
          return { dayOfWeekId, periods: [] };
        }

        const periods = dayBlocks.map(b => {
          const matchedAttendance = studentAttendances.find(
            a => a.subject_id === (b.materia_id || b.subject_id)
          );
          return {
            id: b.id,
            subjectId: b.materia_id,
            status: matchedAttendance?.status || null
          };
        });

        return { dayOfWeekId, periods };
      });

      // Lunes (1): exactamente 1 clase, con status 'presente'
      assert.equal(resultsByDay[0].dayOfWeekId, 1);
      assert.equal(resultsByDay[0].periods.length, 1);
      assert.equal(resultsByDay[0].periods[0].subjectId, 'estadistica-y-analisis');
      assert.equal(resultsByDay[0].periods[0].status, 'presente');

      // Martes (2), Miércoles (3), Jueves (4), Viernes (5): CERO clases inventadas
      assert.equal(resultsByDay[1].periods.length, 0, 'Martes must be empty');
      assert.equal(resultsByDay[2].periods.length, 0, 'Miércoles must be empty');
      assert.equal(resultsByDay[3].periods.length, 0, 'Jueves must be empty');
      assert.equal(resultsByDay[4].periods.length, 0, 'Viernes must be empty');
    });

    it('prunes deleted remote UUID blocks from localStorage while keeping unsynced local sched-* blocks', () => {
      const localCachedBlocks = [
        {
          id: '11111111-2222-4333-8444-555555555555',
          class_group_id: 'septimo-a',
          subject_id: 'mat-1',
          day_of_week: 1,
          start_time: '08:00:00',
          end_time: '09:00:00'
        },
        {
          id: 'sched-offline-draft-1',
          class_group_id: 'septimo-a',
          subject_id: 'esp-1',
          day_of_week: 2,
          start_time: '10:00:00',
          end_time: '11:00:00'
        }
      ];

      // En el servidor, el bloque UUID 11111111-... fue eliminado y solo existe otro bloque remoto
      const remoteBlocks = [
        {
          id: '99999999-2222-4333-8444-555555555555',
          class_group_id: 'septimo-a',
          subject_id: 'cie-1',
          day_of_week: 3,
          start_time: '09:00:00',
          end_time: '10:00:00'
        }
      ];

      const merged = mergeMasterSchedule(remoteBlocks, localCachedBlocks);
      assert.equal(merged.length, 2);
      assert.equal(
        merged.some(b => b.id === '11111111-2222-4333-8444-555555555555'),
        false,
        'Deleted remote UUID block must not resurrect from localStorage'
      );
      assert.equal(merged.some(b => b.id === '99999999-2222-4333-8444-555555555555'), true);
      assert.equal(merged.some(b => b.id === 'sched-offline-draft-1'), true);
    });
  });
});
