import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

import {
  solveScheduleWithRust,
  generateReportCardPdfWithRust
} from '../src/services/rustCoreBridge.js';
import {
  DEFAULT_REPORT_CARD_CONFIG,
  PUBLISHED_TERM_OPTIONS,
  buildDefaultAcademicPeriods,
  normalizeReportCardConfig,
  mergeRemoteReportCardConfig,
  resolveTaskPeriodNumber,
  computeClassroomRankFromData,
  buildStudentReportCardModel
} from '../src/utils/reportCardEngine.js';

function decompressPdfStreams(pdfBytes) {
  const raw = Buffer.from(pdfBytes).toString('latin1');
  const texts = [];
  const regex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    const buf = Buffer.from(match[1], 'latin1');
    try {
      const inflated = inflateSync(buf).toString('latin1');
      if (inflated.includes('BT ') || inflated.includes('Tj')) {
        texts.push(inflated);
      }
    } catch {
      // ignore non-page streams
    }
  }
  return texts.join('\n');
}

describe('Fase 4 - Núcleo Rust/WASM, Ranking Privado y Boletines PDF', () => {
  it('genera horarios escolares libres de colisiones de docente, salón y curso respetando recesos vía Rust WASM', async () => {
    const req = {
      target_course_id: 'curso-5a',
      salon_id: 'salon-101',
      days: [1, 2, 3, 4, 5],
      slots: [
        { slot_index: 0, start_time: '07:00', end_time: '08:00', is_break: false },
        { slot_index: 1, start_time: '08:00', end_time: '09:00', is_break: false },
        { slot_index: 2, start_time: '09:00', end_time: '09:20', is_break: true },
        { slot_index: 2, start_time: '09:20', end_time: '10:00', is_break: false },
        { slot_index: 3, start_time: '10:00', end_time: '11:00', is_break: false },
        { slot_index: 4, start_time: '11:00', end_time: '12:00', is_break: false }
      ],
      assignments: [
        { subject_id: 'sub-mat', subject_name: 'Matemáticas', teacher_id: 'prof-1', weekly_hours: 4 },
        { subject_id: 'sub-esp', subject_name: 'Español', teacher_id: 'prof-2', weekly_hours: 4 },
        { subject_id: 'sub-cie', subject_name: 'Ciencias', teacher_id: 'prof-1', weekly_hours: 3 },
        { subject_id: 'sub-his', subject_name: 'Historia', teacher_id: 'prof-3', weekly_hours: 3 }
      ],
      fixed_blocks: [
        // prof-1 ocupado en curso-6a Lunes y Martes 07:00-08:00
        {
          class_group_id: 'curso-6a',
          salon_id: 'salon-205',
          teacher_id: 'prof-1',
          subject_id: 'sub-mat',
          day_of_week: 1,
          start_time: '07:00',
          end_time: '08:00',
          is_break: false
        },
        {
          class_group_id: 'curso-6a',
          salon_id: 'salon-205',
          teacher_id: 'prof-1',
          subject_id: 'sub-mat',
          day_of_week: 2,
          start_time: '07:00',
          end_time: '08:00',
          is_break: false
        },
        // salon-101 ocupado por curso-5b el Miércoles 10:00-11:00
        {
          class_group_id: 'curso-5b',
          salon_id: 'salon-101',
          teacher_id: 'prof-9',
          subject_id: 'sub-art',
          day_of_week: 3,
          start_time: '10:00',
          end_time: '11:00',
          is_break: false
        }
      ],
      seed: 1
    };

    const res = await solveScheduleWithRust(req);
    assert.equal(res.complete, true);
    assert.equal(res.total_requested_hours, 14);
    assert.equal(res.total_placed_hours, 14);
    assert.equal(res.unplaced.length, 0);

    const seenSlots = new Set();
    for (const b of res.placed_blocks) {
      assert.notEqual(b.start_time, '09:00', 'Nunca debe asignar clase durante el receso');
      const key = `${b.day_of_week}-${b.start_time}`;
      assert.equal(seenSlots.has(key), false, 'Sin colisiones en el curso destino');
      seenSlots.add(key);

      if (b.teacher_id === 'prof-1' && (b.day_of_week === 1 || b.day_of_week === 2)) {
        assert.notEqual(b.start_time, '07:00', 'Sin cruce de docente entre cursos');
      }
      if (b.day_of_week === 3) {
        assert.notEqual(b.start_time, '10:00', 'Sin cruce de salón físico');
      }
    }

    // Diagnóstico claro cuando las horas exceden capacidad (sin bloqueo previo de docente)
    const impossible = await solveScheduleWithRust({
      ...req,
      days: [1],
      slots: [{ slot_index: 0, start_time: '07:00', end_time: '08:00', is_break: false }],
      assignments: [{ subject_id: 'sub-mat', subject_name: 'Matemáticas', teacher_id: 'prof-99', weekly_hours: 3 }]
    });
    assert.equal(impossible.complete, false);
    assert.equal(impossible.total_placed_hours, 1);
    assert.equal(impossible.unplaced[0].missing_hours, 2);

    // Confirmar bloqueo estricto cuando el docente ya dicta a esa misma hora en otro curso
    const teacherBlocked = await solveScheduleWithRust({
      ...req,
      days: [1],
      slots: [{ slot_index: 0, start_time: '07:00', end_time: '08:00', is_break: false }],
      assignments: [{ subject_id: 'sub-mat', subject_name: 'Matemáticas', teacher_id: 'prof-1', weekly_hours: 2 }]
    });
    assert.equal(teacherBlocked.complete, false);
    assert.equal(teacherBlocked.total_placed_hours, 0);
    assert.equal(teacherBlocked.unplaced[0].missing_hours, 2);
  });

  it('genera PDF vectorial válido en Rust WASM con logo PNG, firma RGBA, colores neutros y texto en español', async () => {
    const logoBytes = new Uint8Array(readFileSync(path.resolve('public/logo.png')));
    const payload = {
      title: 'BOLETÍN DE NOTAS',
      subtitle: 'Informe Periódico de Evaluación Académica',
      school_name: 'Gimnasio Moderno Americano',
      city: 'Melgar, Tolima',
      phone: '3102303897',
      student_name: 'Tomás Rodríguez Ñáñez',
      grade_name: 'Quinto A',
      classroom_rank: '#2 de 28',
      academic_year: '2026',
      term_label: 'Periodo 4',
      dates_label: '2026-09-21 al 2026-11-30',
      period_average: '4.7',
      period_absences: 0,
      period_tardies: 1,
      overall_average: '4.6',
      absences: 1,
      tardies: 2,
      show_signature: true,
      signer_title: 'Rectoría / Coordinación Académica',
      subjects: [
        {
          subject_name: 'Matemáticas',
          teacher_name: 'Carlos Gómez',
          p1: '4.5',
          p2: '4.6',
          p3: '4.7',
          p4: '4.8',
          final_grade: '4.7'
        },
        {
          subject_name: 'Lengua Castellana',
          teacher_name: 'Laura Mendoza',
          p1: '4.4',
          p2: '4.5',
          p3: '4.6',
          p4: '4.7',
          final_grade: '4.6'
        }
      ],
      theme: {
        template_style: 'classic',
        paper_color: '#FAF8F0',
        header_color: '#2F3542',
        header_text_color: '#FFFFFF',
        border_color: '#475569',
        accent_color: '#334155'
      }
    };

    const pdfBytes = await generateReportCardPdfWithRust(payload, logoBytes, logoBytes);
    const pdfAscii = Buffer.from(pdfBytes).toString('latin1');
    assert.ok(pdfAscii.startsWith('%PDF-1.4'), 'Debe comenzar con cabecera PDF 1.4');
    assert.ok(pdfAscii.trimEnd().endsWith('%%EOF'), 'Debe cerrar con marcador %%EOF');
    assert.ok(pdfAscii.includes('/Subtype /Image'), 'Debe incrustar los PNG como XObject /Image');
    assert.ok(pdfAscii.includes('/SMask'), 'Debe preservar transparencia alfa con /SMask');
    assert.ok(pdfAscii.includes('/Encoding /WinAnsiEncoding'));

    const pageContent = decompressPdfStreams(pdfBytes);
    assert.ok(pageContent.includes('Gimnasio Moderno Americano'));
    assert.ok(pageContent.includes('Melgar, Tolima'));
    assert.ok(pageContent.includes('3102303897'));
    assert.ok(pageContent.includes('#2 de 28'));
    assert.ok(pageContent.includes('PROM. GENERAL'));
    assert.ok(pageContent.includes('RESUMEN'));
    assert.ok(pageContent.includes('PROMEDIO GENERAL:'));
    assert.ok(pageContent.includes('AUSENCIAS:'));
    assert.ok(pageContent.includes('TARD\\315AS:'));
    assert.ok(!pageContent.includes('DESPIDOS'), 'Debe excluir despidos anticipados');
    assert.ok(!pageContent.includes('SANCIONES'), 'Debe excluir sanciones');
  });

  it('clasifica tareas en P1-P4, calcula ranking privado y construye modelo acumulativo del boletín', () => {
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.schoolName, 'Gimnasio Moderno Americano');
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.city, 'Melgar, Tolima');
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.phone, '3102303897');
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.logoUrl, '/logo.png');
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.showSignature, true);
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.guardianAccessEnabled, true);
    assert.equal(DEFAULT_REPORT_CARD_CONFIG.publishedTerm, '1');
    assert.deepEqual(
      PUBLISHED_TERM_OPTIONS.map(o => o.id),
      ['1', '2', '3', '4']
    );
    assert.equal(normalizeReportCardConfig({ publishedTerm: 'all' }).publishedTerm, '4');

    const periods = buildDefaultAcademicPeriods(2026);
    assert.equal(resolveTaskPeriodNumber({ dueDate: '2026-02-10' }, periods), 1);
    assert.equal(resolveTaskPeriodNumber({ dueDate: '2026-05-12' }, periods), 2);
    assert.equal(resolveTaskPeriodNumber({ assignedDate: '2026-08-19' }, periods), 3);
    assert.equal(resolveTaskPeriodNumber({ dueDate: '2026-10-25' }, periods), 4);

    const mockStudents = [
      { id: 'est-1', name: 'Sofía', gradeId: 'c1', gradeName: 'Quinto A', status: 'Activo' },
      { id: 'est-2', name: 'Mateo', gradeId: 'c1', gradeName: 'Quinto A', status: 'Activo' },
      { id: 'est-3', name: 'Lucía', gradeId: 'c1', gradeName: 'Quinto A', status: 'Activo' }
    ];
    const mockTasks = [
      {
        id: 't1',
        subjectId: 'mat',
        gradeId: 'c1',
        dueDate: '2026-02-15',
        studentGrades: { 'est-1': { score: 4.8 }, 'est-2': { score: 4.0 }, 'est-3': { score: 4.8 } }
      },
      {
        id: 't2',
        subjectId: 'esp',
        gradeId: 'c1',
        dueDate: '2026-05-10',
        studentGrades: { 'est-1': { score: 4.2 }, 'est-2': { score: 3.6 }, 'est-3': { score: 4.2 } }
      },
      {
        id: 't3',
        subjectId: 'esp',
        gradeId: 'c1',
        dueDate: '2026-10-10',
        studentGrades: { 'est-1': { score: 4.6 }, 'est-2': { score: 3.8 }, 'est-3': { score: 4.6 } }
      }
    ];

    const rankEst1 = computeClassroomRankFromData({
      studentId: 'est-1',
      students: mockStudents,
      tasks: mockTasks,
      academicPeriods: periods,
      selectedTerm: '4'
    });
    const rankEst2 = computeClassroomRankFromData({
      studentId: 'est-2',
      students: mockStudents,
      tasks: mockTasks,
      academicPeriods: periods,
      selectedTerm: '4'
    });
    const rankEst1P1 = computeClassroomRankFromData({
      studentId: 'est-1',
      students: mockStudents,
      tasks: mockTasks,
      academicPeriods: periods,
      selectedTerm: '1'
    });
    const rankEst1P2 = computeClassroomRankFromData({
      studentId: 'est-1',
      students: mockStudents,
      tasks: mockTasks,
      academicPeriods: periods,
      selectedTerm: '2'
    });

    assert.deepEqual(Object.keys(rankEst1).sort(), ['average', 'gradedStudents', 'rank', 'totalStudents']);
    assert.equal(rankEst1.rank, 1);
    assert.equal(rankEst1.totalStudents, 3);
    assert.equal(rankEst2.rank, 3); // empate en puesto 1 deja el siguiente en puesto 3
    assert.equal(rankEst1P1.average, 4.8);
    assert.equal(rankEst1P2.average, 4.5); // acumulado P1..P2: (4.8 + 4.2) / 2
    assert.equal(rankEst1.average, 4.6); // acumulado P1..P4: (4.8 + (4.2 + 4.6)/2) / 2

    const commonInput = {
      student: mockStudents[0],
      subjects: [
        { id: 'mat', name: 'Matemáticas' },
        { id: 'esp', name: 'Español' }
      ],
      teachers: [{ id: 'p1', name: 'Prof. Ana' }],
      teacherAssignments: [
        { class_group_id: 'c1', subject_id: 'mat', teacher_id: 'p1', weekly_hours: 4 },
        { class_group_id: 'c1', subject_id: 'esp', teacher_id: 'p1', weekly_hours: 3 }
      ],
      tasks: mockTasks,
      attendances: [
        { student_id: 'est-1', status: 'ausente', date: '2026-03-01' },
        { student_id: 'est-1', status: 'tardanza', date: '2026-03-02' },
        { student_id: 'est-1', status: 'tardanza', date: '2026-03-03' }
      ],
      academicPeriods: periods,
      gradingSettings: { format: 'one_five', passingValue: 3.0 },
      rankingInfo: rankEst1
    };

    // Periodo 1: solo muestra notas de P1 (oculta P2..P4)
    const modelP1 = buildStudentReportCardModel({
      ...commonInput,
      rankingInfo: rankEst1P1,
      selectedTerm: '1'
    });
    const matRowP1 = modelP1.subjects.find((s) => s.subjectId === 'mat');
    const espRowP1 = modelP1.subjects.find((s) => s.subjectId === 'esp');
    assert.equal(modelP1.termLabel, 'Periodo 1');
    assert.equal(modelP1.datesLabel, '2026-01-15 al 2026-04-05');
    assert.equal(matRowP1.p1, '4.8');
    assert.equal(matRowP1.p2, '—');
    assert.equal(matRowP1.finalGrade, '4.8');
    assert.equal(espRowP1.p1, '—');
    assert.equal(espRowP1.p2, '—');
    assert.equal(espRowP1.finalGrade, '—');
    assert.equal(modelP1.periodAverage, '4.8');
    assert.equal(modelP1.overallAverage, '4.8');
    assert.equal(modelP1.periodAbsences, 1);
    assert.equal(modelP1.periodTardies, 2);
    assert.equal(modelP1.absences, 1);
    assert.equal(modelP1.tardies, 2);

    // Acumulativo progresivo en Periodo 2: muestra P1 y P2 (oculta P3 y P4)
    const modelP2 = buildStudentReportCardModel({
      ...commonInput,
      rankingInfo: rankEst1P2,
      selectedTerm: '2'
    });
    const matRowP2 = modelP2.subjects.find((s) => s.subjectId === 'mat');
    const espRowP2 = modelP2.subjects.find((s) => s.subjectId === 'esp');
    assert.equal(modelP2.classroomRank, '#1 de 3');
    assert.equal(modelP2.termLabel, 'Periodo 2');
    assert.equal(modelP2.datesLabel, '2026-04-06 al 2026-06-25');
    assert.equal(matRowP2.teacherName, 'Prof. Ana');
    assert.equal(matRowP2.p1, '4.8');
    assert.equal(matRowP2.p2, '—');
    assert.equal(matRowP2.finalGrade, '4.8');
    assert.equal(espRowP2.p1, '—');
    assert.equal(espRowP2.p2, '4.2');
    assert.equal(espRowP2.p4, '—');
    assert.equal(espRowP2.finalGrade, '4.2');
    assert.equal(modelP2.periodAverage, '4.2');
    assert.equal(modelP2.overallAverage, '4.5');
    assert.equal(modelP2.periodAbsences, 0);
    assert.equal(modelP2.periodTardies, 0);
    assert.equal(modelP2.absences, 1);
    assert.equal(modelP2.tardies, 2);

    // Periodo 4 equivale al final acumulado con fechas exclusivas de Periodo 4
    const modelP4 = buildStudentReportCardModel({
      ...commonInput,
      rankingInfo: rankEst1,
      selectedTerm: '4'
    });
    const espRowP4 = modelP4.subjects.find((s) => s.subjectId === 'esp');
    assert.equal(modelP4.termLabel, 'Periodo 4');
    assert.equal(modelP4.datesLabel, '2026-09-21 al 2026-11-30');
    assert.equal(espRowP4.p2, '4.2');
    assert.equal(espRowP4.p4, '4.6');
    assert.equal(espRowP4.finalGrade, '4.4');
    assert.equal(modelP4.periodAverage, '4.6');
    assert.equal(modelP4.overallAverage, '4.6');
    assert.equal(modelP4.periodAbsences, 0);
    assert.equal(modelP4.absences, 1);

    // Prioridad estricta de Supabase (snake_case) sobre caché local (camelCase)
    const mergedDisable = mergeRemoteReportCardConfig(
      { guardianAccessEnabled: true, publishedTerm: '1' },
      { guardian_access_enabled: false, published_term: '3' }
    );
    assert.equal(mergedDisable.guardianAccessEnabled, false);
    assert.equal(mergedDisable.publishedTerm, '3');

    const mergedEnable = mergeRemoteReportCardConfig(
      { guardianAccessEnabled: false, publishedTerm: '2' },
      { guardian_access_enabled: true, published_term: '4' }
    );
    assert.equal(mergedEnable.guardianAccessEnabled, true);
    assert.equal(mergedEnable.publishedTerm, '4');

    const mergedPartial = mergeRemoteReportCardConfig(
      { guardianAccessEnabled: false, publishedTerm: '2' },
      { school_name: 'Colegio X' }
    );
    assert.equal(mergedPartial.schoolName, 'Colegio X');
    assert.equal(mergedPartial.guardianAccessEnabled, false);
    assert.equal(mergedPartial.publishedTerm, '2');
  });

  it('verifica contratos de migración SQL, UI de acudiente/admin y manifiesto Android para PDF', () => {
    const migrationSql = readFileSync(path.resolve('supabase/migration_fase4_horarios_boletines.sql'), 'utf-8');
    const boletinAccessSql = readFileSync(path.resolve('supabase/migration_boletin_acceso_periodo.sql'), 'utf-8');
    const schemaSql = readFileSync(path.resolve('supabase/schema.sql'), 'utf-8');
    const appContextSrc = readFileSync(path.resolve('src/context/AppContext.jsx'), 'utf-8');
    const dropdownSrc = readFileSync(path.resolve('src/components/encabezado/MenuPerfil.jsx'), 'utf-8');
    const appShellSrc = readFileSync(path.resolve('src/components/ContenedorPrincipal.jsx'), 'utf-8');
    const guardianReportSrc = readFileSync(path.resolve('src/components/acudiente/VistaBoletinAcudiente.jsx'), 'utf-8');
    const settingsEditorSrc = readFileSync(path.resolve('src/components/admin/EditorConfiguracionBoletin.jsx'), 'utf-8');
    const reportCardSrc = readFileSync(path.resolve('src/components/comunes/VistaPreviaBoletin.jsx'), 'utf-8');
    const scheduleSrc = readFileSync(path.resolve('src/components/admin/EditorHorarioSemanal.jsx'), 'utf-8');
    const manifestSrc = readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');

    for (const sqlText of [migrationSql, schemaSql]) {
      assert.ok(sqlText.includes('weekly_hours'));
      assert.ok(sqlText.includes('periodos_academicos'));
      assert.ok(sqlText.includes('configuracion_boletin'));
      assert.ok(sqlText.includes('guardian_access_enabled'));
      assert.ok(sqlText.includes('published_term'));
      assert.ok(sqlText.includes('institucion-assets'));
      assert.ok(sqlText.includes('obtener_ranking_salon'));
      assert.ok(sqlText.includes('reemplazar_horario_curso'));
    }

    assert.ok(boletinAccessSql.includes('guardian_access_enabled'));
    assert.ok(boletinAccessSql.includes('published_term'));
    assert.ok(boletinAccessSql.includes('p_period_number smallint default null'));
    assert.ok(boletinAccessSql.includes('pa.period_number <= p_period_number'));
    assert.ok(boletinAccessSql.includes('supabase_realtime'));

    assert.ok(appContextSrc.includes('mergeRemoteReportCardConfig'));
    assert.ok(appContextSrc.includes('syncReportCardConfigFromRemote'));
    assert.ok(appContextSrc.includes("guardianSection === 'boletin'"));

    assert.ok(dropdownSrc.includes('Puesto {formatRankingLabel(rankInfo)}'));
    assert.ok(appShellSrc.includes("label: 'Boletín'"));
    assert.ok(
      appShellSrc.indexOf("label: 'Horario semanal'") < appShellSrc.indexOf("label: 'Boletín'"),
      'Boletín debe ser la última opción del menú de acudiente'
    );
    assert.ok(appShellSrc.includes('guardianAccessEnabled === false'));
    assert.ok(!guardianReportSrc.includes('guardian-boletin-term'));
    assert.ok(guardianReportSrc.includes('publishedTerm'));
    assert.ok(settingsEditorSrc.includes('guardianAccessEnabled'));
    assert.ok(settingsEditorSrc.includes('PUBLISHED_TERM_OPTIONS'));
    assert.ok(appShellSrc.includes("label: 'Boletines y Períodos'"));
    assert.ok(reportCardSrc.includes('PUESTO EN EL SALÓN:'));
    assert.ok(reportCardSrc.includes('Prom. General'));
    assert.ok(reportCardSrc.includes('Resumen General Acumulado'));
    assert.ok(reportCardSrc.includes('PROMEDIO DEL PERÍODO:'));
    assert.ok(!reportCardSrc.includes('DESPIDOS'));
    assert.ok(!reportCardSrc.includes('SANCIONES'));
    assert.ok(scheduleSrc.includes('solveScheduleWithRust'));
    assert.ok(scheduleSrc.includes('replaceCourseScheduleBlocks'));
    assert.ok(manifestSrc.includes('application/pdf'));
  });
});
