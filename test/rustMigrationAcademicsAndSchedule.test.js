import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isRustCoreReady,
  preloadRustCore,
  computeClassroomRankWithRust,
  buildReportCardModelWithRust,
  computeCourseReportCardsWithRust,
  generateScheduleTimelineWithRust,
  checkScheduleCollisionWithRust,
  auditMasterScheduleWithRust
} from '../src/services/rustCoreBridge.js';
import {
  computeClassroomRankFromData,
  buildStudentReportCardModel,
  computeCourseReportCardsBatch
} from '../src/utils/reportCardEngine.js';
import {
  generateScheduleTimeline,
  checkScheduleCollision
} from '../src/utils/scheduleTimeline.js';

describe('Migración Rust/WASM: paridad académica, boletines en lote y auditoría de horarios', () => {
  const academicPeriods = [
    { periodNumber: 1, academicYear: 2026, name: 'Periodo 1', startDate: '2026-01-15', endDate: '2026-04-05' },
    { periodNumber: 2, academicYear: 2026, name: 'Periodo 2', startDate: '2026-04-06', endDate: '2026-06-25' },
    { periodNumber: 3, academicYear: 2026, name: 'Periodo 3', startDate: '2026-07-01', endDate: '2026-09-20' },
    { periodNumber: 4, academicYear: 2026, name: 'Periodo 4', startDate: '2026-09-21', endDate: '2026-11-30' }
  ];

  const students = [
    { id: 'est-1', name: 'Ana Gómez', gradeId: 'c1', gradeName: '7° A', status: 'Activo' },
    { id: 'est-2', name: 'Luis Pérez', gradeId: 'c1', gradeName: '7° A', status: 'Activo' },
    { id: 'est-3', name: 'Sofía Díaz', gradeId: 'c1', gradeName: '7° A', status: 'Activo' }
  ];

  const subjects = [
    { id: 'mat', name: 'Matemáticas' },
    { id: 'etica', name: 'Ética' },
    { id: 'alg', name: 'Álgebra' },
    { id: 'esp', name: 'Español' }
  ];

  const teachers = [{ id: 'p1', name: 'Prof. Ana' }];
  const teacherAssignments = [
    { class_group_id: 'c1', subject_id: 'mat', teacher_id: 'p1' },
    { class_group_id: 'c1', subject_id: 'etica', teacher_id: 'p1' },
    { class_group_id: 'c1', subject_id: 'alg', teacher_id: 'p1' },
    { class_group_id: 'c1', subject_id: 'esp', teacher_id: 'p1' }
  ];

  const tasks = [
    {
      id: 't1',
      subjectId: 'mat',
      gradeId: 'c1',
      dueDate: '2026-02-15',
      studentGrades: { 'est-1': { score: 4.8 }, 'est-2': { score: 3.5 }, 'est-3': { score: 4.8 } }
    },
    {
      id: 't2',
      subjectId: 'etica',
      gradeId: 'c1',
      dueDate: '2026-05-10',
      studentGrades: { 'est-1': { score: 4.25 }, 'est-2': { score: 3.6 }, 'est-3': { score: 4.25 } }
    },
    {
      id: 't3',
      subjectId: 'alg',
      gradeId: 'c1',
      dueDate: '2026-10-10',
      studentGrades: { 'est-1': { score: 4.6 }, 'est-2': { letterGrade: 'B' }, 'est-3': { score: 4.6 } }
    },
    {
      id: 't4',
      subjectId: 'esp',
      gradeId: 'c1',
      dueDate: null,
      studentGrades: { 'est-1': { score: 4.0 } }
    }
  ];

  const attendances = [
    { student_id: 'est-1', status: 'ausente', date: '2026-03-01' },
    { student_id: 'est-1', status: 'tardanza', date: '2026-05-02' }
  ];

  const courses = [
    { id: 'course-7a', name: '7° A', salonId: 'salon-101', salon: 'Salón 101' },
    { id: 'course-7b', name: '7° B', salonId: 'salon-102', salon: 'Salón 102' },
    { id: 'course-8a', name: '8° A', salonId: 'salon-101', salon: 'Salón 101' }
  ];

  const collisionSubjects = [
    { id: 'sub-mat', name: 'Matemáticas' },
    { id: 'sub-esp', name: 'Español' }
  ];

  const salones = [
    { id: 'salon-101', name: 'Salón 101' },
    { id: 'salon-102', name: 'Salón 102' }
  ];

  const existingBlocks = [
    {
      id: 'b1',
      class_group_id: 'course-7a',
      subject_id: 'sub-mat',
      teacher_id: 'prof-1',
      day_of_week: 1,
      start_time: '08:00:00',
      end_time: '09:00:00'
    },
    {
      id: 'b2',
      class_group_id: 'course-8a',
      subject_id: 'sub-esp',
      teacher_id: 'prof-2',
      day_of_week: 1,
      start_time: '08:30:00',
      end_time: '09:30:00'
    }
  ];

  it('mantiene paridad exacta JS vs Rust/WASM en rankings, boletines, escalas, línea de tiempo y colisiones', async () => {
    assert.equal(isRustCoreReady(), false, 'El binario WASM aún no debe estar cargado en frío');

    // 1. Capturar resultados de referencia JS antes de cargar WASM
    const jsRankP2 = computeClassroomRankFromData({
      studentId: 'est-1',
      students,
      tasks,
      academicPeriods,
      selectedTerm: '2'
    });
    const jsRankP4 = computeClassroomRankFromData({
      studentId: 'est-2',
      students,
      tasks,
      academicPeriods,
      selectedTerm: '4'
    });

    const jsModelOneFive = buildStudentReportCardModel({
      student: students[0],
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'one_five', passingValue: 3.0 },
      rankingInfo: jsRankP2,
      selectedTerm: '4'
    });
    const jsModelZeroHundred = buildStudentReportCardModel({
      student: students[0],
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'zero_hundred', passingValue: 60 },
      rankingInfo: jsRankP4,
      selectedTerm: '4'
    });
    const jsModelAF = buildStudentReportCardModel({
      student: students[0],
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'a_f', passingValue: 3.0 },
      rankingInfo: jsRankP4,
      selectedTerm: '4'
    });
    const jsModelNullStudent = buildStudentReportCardModel({
      student: null,
      academicPeriods,
      selectedTerm: '2'
    });

    const jsTimelineArr = generateScheduleTimeline('07:00', 6, [{ slotIndex: 2, duration: 15 }]);
    const jsTimelineObj = generateScheduleTimeline('07:00', 6, { 1: 25, 3: 60 });

    const collisionTeacherReq = {
      blockData: { teacherId: 'prof-1', dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      allBlocks: existingBlocks,
      activeCourse: courses[1],
      courses,
      subjects: collisionSubjects,
      salones
    };
    const collisionSalonReq = {
      blockData: { teacherId: 'prof-9', dayOfWeek: 1, startTime: '08:15', endTime: '08:45' },
      allBlocks: existingBlocks,
      activeCourse: courses[2],
      courses,
      subjects: collisionSubjects,
      salones
    };
    const collisionCourseReq = {
      blockData: { teacherId: 'prof-9', dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      allBlocks: existingBlocks,
      activeCourse: courses[0],
      courses,
      subjects: collisionSubjects,
      salones
    };
    const collisionSelfEditReq = {
      blockData: { teacherId: 'prof-1', dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      allBlocks: existingBlocks,
      activeCourse: courses[0],
      courses,
      subjects: collisionSubjects,
      salones,
      editingBlockId: 'b1'
    };

    const collisionNoOverlapReq = {
      blockData: { teacherId: 'prof-1', dayOfWeek: 1, startTime: '10:00', endTime: '11:00' },
      allBlocks: existingBlocks,
      activeCourse: courses[0],
      courses,
      subjects: collisionSubjects,
      salones
    };

    const jsCollisionTeacher = checkScheduleCollision(collisionTeacherReq);
    const jsCollisionSalon = checkScheduleCollision(collisionSalonReq);
    const jsCollisionCourse = checkScheduleCollision(collisionCourseReq);
    const jsCollisionSelfEdit = checkScheduleCollision(collisionSelfEditReq);
    const jsCollisionNone = checkScheduleCollision(collisionNoOverlapReq);

    // 2. Precargar Rust/WASM y verificar ruta caliente + APIs asíncronas
    await preloadRustCore();
    assert.equal(isRustCoreReady(), true, 'El binario WASM debe quedar listo tras preloadRustCore');

    const wasmRankP2 = await computeClassroomRankWithRust({
      studentId: 'est-1',
      students,
      tasks,
      academicPeriods,
      selectedTerm: '2',
      fallbackYear: 2026
    });
    const wasmRankP4 = computeClassroomRankFromData({
      studentId: 'est-2',
      students,
      tasks,
      academicPeriods,
      selectedTerm: '4'
    });
    assert.deepEqual(wasmRankP2, jsRankP2);
    assert.deepEqual(wasmRankP4, jsRankP4);

    const wasmModelOneFive = await buildReportCardModelWithRust({
      student: students[0],
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'one_five', passingValue: 3.0 },
      rankingInfo: jsRankP2,
      selectedTerm: '4',
      fallbackYear: 2026
    });
    const wasmModelZeroHundred = buildStudentReportCardModel({
      student: students[0],
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'zero_hundred', passingValue: 60 },
      rankingInfo: jsRankP4,
      selectedTerm: '4'
    });
    const wasmModelAF = buildStudentReportCardModel({
      student: students[0],
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'a_f', passingValue: 3.0 },
      rankingInfo: jsRankP4,
      selectedTerm: '4'
    });
    const wasmModelNullStudent = buildStudentReportCardModel({
      student: null,
      academicPeriods,
      selectedTerm: '2'
    });

    assert.deepEqual(wasmModelOneFive, jsModelOneFive);
    assert.deepEqual(wasmModelZeroHundred, jsModelZeroHundred);
    assert.deepEqual(wasmModelAF, jsModelAF);
    assert.deepEqual(wasmModelNullStudent, jsModelNullStudent);
    assert.deepEqual(
      wasmModelOneFive.subjects.map(s => s.subjectName),
      ['Álgebra', 'Español', 'Ética', 'Matemáticas']
    );

    // 3. Batch O(N) por curso
    const batch = await computeCourseReportCardsBatch({
      courseId: 'c1',
      students,
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings: { format: 'one_five', passingValue: 3.0 },
      selectedTerm: '4'
    });
    assert.equal(batch.items.length, 3);
    assert.deepEqual(batch.rankings['est-2'], jsRankP4);

    const batchDirect = await computeCourseReportCardsWithRust({
      courseId: 'c1',
      students,
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      selectedTerm: '4',
      fallbackYear: 2026
    });
    assert.equal(batchDirect.items.length, 3);

    // 4. Línea de tiempo y colisiones
    const wasmTimelineArr = await generateScheduleTimelineWithRust({
      startHour: '07:00',
      totalSlots: 6,
      breaks: [{ slotIndex: 2, duration: 15 }]
    });
    const wasmTimelineObj = generateScheduleTimeline('07:00', 6, { 1: 25, 3: 60 });
    assert.deepEqual(wasmTimelineArr, jsTimelineArr);
    assert.deepEqual(wasmTimelineObj, jsTimelineObj);

    const wasmCollisionTeacher = await checkScheduleCollisionWithRust(collisionTeacherReq);
    const wasmCollisionSalon = checkScheduleCollision(collisionSalonReq);
    const wasmCollisionCourse = checkScheduleCollision(collisionCourseReq);
    const wasmCollisionSelfEdit = checkScheduleCollision(collisionSelfEditReq);
    const wasmCollisionNone = checkScheduleCollision(collisionNoOverlapReq);
    assert.deepEqual(wasmCollisionTeacher, jsCollisionTeacher);
    assert.deepEqual(wasmCollisionSalon, jsCollisionSalon);
    assert.deepEqual(wasmCollisionCourse, jsCollisionCourse);
    assert.deepEqual(wasmCollisionSelfEdit, jsCollisionSelfEdit);
    assert.equal(wasmCollisionNone, null);
    assert.equal(jsCollisionNone, null);

    // 5. Auditoría global del horario maestro
    const conflicts = await auditMasterScheduleWithRust({
      blocks: existingBlocks,
      courses,
      subjects: collisionSubjects,
      salones
    });
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].conflictType, 'salon');
    assert.equal(conflicts[0].dayOfWeek, 1);
    assert.equal(conflicts[0].blockAId, 'b1');
    assert.equal(conflicts[0].blockBId, 'b2');
  });
});
