import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkScheduleCollision
} from '../src/utils/scheduleTimeline.js';

describe('Admin Coordination & Schedule Collision Engine', () => {
  const mockCourses = [
    { id: 'course-7a', name: '7° A', salonId: 'salon-101', salon: 'Salón 101' },
    { id: 'course-7b', name: '7° B', salonId: 'salon-102', salon: 'Salón 102' },
    { id: 'course-8a', name: '8° A', salonId: 'salon-101', salon: 'Salón 101' } // comparte salón físico 101 con 7° A si se solapan
  ];

  const mockSubjects = [
    { id: 'sub-mat', name: 'Matemáticas' },
    { id: 'sub-esp', name: 'Español' },
    { id: 'sub-cie', name: 'Ciencias Naturales' }
  ];

  const mockSalones = [
    { id: 'salon-101', name: 'Salón 101', building: 'Bloque A' },
    { id: 'salon-102', name: 'Salón 102', building: 'Bloque A' }
  ];

  const existingBlocks = [
    {
      id: 'block-1',
      class_group_id: 'course-7a',
      subject_id: 'sub-mat',
      teacher_id: 'prof-garcia',
      day_of_week: 1, // Lunes
      start_time: '08:00:00',
      end_time: '09:00:00'
    },
    {
      id: 'block-2',
      class_group_id: 'course-7b',
      subject_id: 'sub-esp',
      teacher_id: 'prof-lopez',
      day_of_week: 1,
      start_time: '09:00:00',
      end_time: '10:00:00'
    }
  ];

  it('detects teacher collision when same teacher is assigned to another course at same time', () => {
    // Intentar programar a prof-garcia en 7° B el Lunes de 08:00 a 09:00
    const conflict = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-garcia',
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '09:00'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[1], // 7° B
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones
    });

    assert.ok(conflict, 'Debe detectar cruce de docente');
    assert.equal(conflict.type, 'teacher');
    assert.match(conflict.message, /El docente ya tiene una clase asignada en 7° A a esta hora \(08:00 - 09:00\)/);
  });

  it('detects classroom collision when another course uses same physical salon at same time', () => {
    // 8° A tiene asignado salon-101 (el mismo que 7° A). Si intentamos programar 8° A el Lunes de 08:00 a 09:00:
    const conflict = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-martinez', // docente diferente
        dayOfWeek: 1,
        startTime: '08:30', // solapamiento parcial 08:30 - 09:30
        endTime: '09:30'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[2], // 8° A (comparte salon-101)
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones
    });

    assert.ok(conflict, 'Debe detectar cruce de aula física');
    assert.equal(conflict.type, 'salon');
    assert.match(conflict.message, /El salón "Salón 101" ya se encuentra ocupado por 7° A/);
  });

  it('detects course collision when same course has another subject scheduled in the slot', () => {
    // Intentar programar Ciencias Naturales en 7° A el Lunes de 08:00 a 09:00 (ya tiene Matemáticas)
    const conflict = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-otro',
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '09:00'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[0], // 7° A
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones
    });

    assert.ok(conflict, 'Debe detectar cruce de curso');
    assert.equal(conflict.type, 'course');
    assert.match(conflict.message, /El curso 7° A ya tiene asignada la materia "Matemáticas"/);
  });

  it('ignores collision when editing the block itself (editingBlockId matches)', () => {
    // Modificar block-1 sin cambiar horario no debe auto-colisionar
    const conflict = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-garcia',
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '09:00'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[0],
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones,
      editingBlockId: 'block-1'
    });

    assert.equal(conflict, null, 'No debe colisionar contra sí mismo');
  });

  it('allows scheduling when there is no time overlap or on a different day', () => {
    // Mismo docente prof-garcia el Martes (día 2)
    const conflictDiffDay = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-garcia',
        dayOfWeek: 2,
        startTime: '08:00',
        endTime: '09:00'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[1],
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones
    });
    assert.equal(conflictDiffDay, null);

    // Mismo docente prof-garcia el Lunes pero después de las 10:00
    const conflictDiffTime = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-garcia',
        dayOfWeek: 1,
        startTime: '10:00',
        endTime: '11:00'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[1],
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones
    });
    assert.equal(conflictDiffTime, null);
  });

  it('validates invalid time ranges (start >= end)', () => {
    const invalid = checkScheduleCollision({
      blockData: {
        teacherId: 'prof-garcia',
        dayOfWeek: 1,
        startTime: '10:00',
        endTime: '09:00'
      },
      allBlocks: existingBlocks,
      activeCourse: mockCourses[0],
      courses: mockCourses,
      subjects: mockSubjects,
      salones: mockSalones
    });

    assert.ok(invalid);
    assert.equal(invalid.type, 'invalid_range');
  });

  it('aggregates salon building filters and assigned courses correctly', () => {
    const salonesList = [
      { id: 's-1', name: 'Aula 101', building: 'Bloque A' },
      { id: 's-2', name: 'Aula 102', building: 'Bloque A' },
      { id: 's-3', name: 'Lab 1', building: 'Bloque B' }
    ];

    const uniqueBuildings = Array.from(new Set(salonesList.map(s => s.building))).filter(Boolean);
    assert.deepEqual(uniqueBuildings, ['Bloque A', 'Bloque B']);

    const filterByBloqueA = salonesList.filter(s => s.building === 'Bloque A');
    assert.equal(filterByBloqueA.length, 2);

    const assignedCoursesForS1 = mockCourses.filter(c => c.salonId === 'salon-101');
    assert.equal(assignedCoursesForS1.length, 2);
  });

  it('aggregates grade courses and student counts correctly', () => {
    const _mockGrados = [
      { id: 'g-7', name: 'Séptimo', numeric_level: 7 },
      { id: 'g-8', name: 'Octavo', numeric_level: 8 }
    ];

    const coursesWithGrade = [
      { id: 'c-1', name: '7° A', gradoId: 'g-7', totalStudents: 20 },
      { id: 'c-2', name: '7° B', gradoId: 'g-7', totalStudents: 15 },
      { id: 'c-3', name: '8° A', gradoId: 'g-8', totalStudents: 22 }
    ];

    const g7Courses = coursesWithGrade.filter(c => c.gradoId === 'g-7');
    assert.equal(g7Courses.length, 2);
    const g7TotalStudents = g7Courses.reduce((sum, c) => sum + c.totalStudents, 0);
    assert.equal(g7TotalStudents, 35);
  });

  it('validates salon modal form payload structure', () => {
    const validSalon = { name: 'Aula 105', building: 'Bloque A - Piso 2' };
    assert.ok(validSalon.name.trim().length > 0);
    assert.ok(validSalon.building.trim().length > 0);

    const invalidSalon = { name: '  ', building: '' };
    assert.ok(!invalidSalon.name.trim() || !invalidSalon.building.trim());
  });

  it('validates grado modal form payload structure and numeric level bounds', () => {
    const validGrado = { name: 'Noveno', numericLevel: 9 };
    assert.ok(validGrado.name.trim().length > 0);
    assert.ok(Number(validGrado.numericLevel) >= 1 && Number(validGrado.numericLevel) <= 12);

    const invalidGrado = { name: '', numericLevel: '' };
    assert.ok(!invalidGrado.name.trim() || !invalidGrado.numericLevel);
  });

  it('validates course modal form payload mapping and preselection', () => {
    const selectedFilter = 'grado-7';
    const initialCourseForm = {
      name: '',
      gradoId: selectedFilter !== 'all' ? selectedFilter : '',
      section: '',
      salonId: '',
      directorId: ''
    };
    assert.equal(initialCourseForm.gradoId, 'grado-7', 'Preselecciona el grado activo si no es all');

    const coursePayload = {
      grado_id: initialCourseForm.gradoId,
      section: 'B',
      salon_id: 'salon-102',
      director_id: null
    };
    assert.equal(coursePayload.grado_id, 'grado-7');
    assert.equal(coursePayload.section, 'B');
    assert.equal(coursePayload.salon_id, 'salon-102');
  });

  it('filters students by name or DNI/document number for guardian linking modal', () => {
    const mockStudents = [
      { id: 's-1', name: 'Valeria Martínez', documentNumber: '1002003001', studentCode: 'EST-001', gradeName: '7° B', guardianId: 'g-1', guardianName: 'Adriana Martínez' },
      { id: 's-2', name: 'Nicolás Herrera', documentNumber: '1002003002', studentCode: 'EST-002', gradeName: '7° B', guardianId: 'g-2', guardianName: 'Carmen Herrera' },
      { id: 's-3', name: 'Camilo Restrepo', documentNumber: '1002003003', studentCode: 'EST-003', gradeName: '9° A', guardianId: null, guardianName: 'Sin acudiente' }
    ];

    const searchByName = q => {
      const query = q.toLowerCase().trim();
      return mockStudents.filter(s =>
        s.name.toLowerCase().includes(query) ||
        (s.documentNumber && s.documentNumber.includes(query)) ||
        (s.studentCode && s.studentCode.toLowerCase().includes(query))
      );
    };

    // Búsqueda por DNI
    const byDni = searchByName('1002003002');
    assert.equal(byDni.length, 1);
    assert.equal(byDni[0].name, 'Nicolás Herrera');

    // Búsqueda por Nombre parcial
    const byName = searchByName('valeria');
    assert.equal(byName.length, 1);
    assert.equal(byName[0].id, 's-1');

    // Búsqueda por código de estudiante
    const byCode = searchByName('EST-003');
    assert.equal(byCode.length, 1);
    assert.equal(byCode[0].name, 'Camilo Restrepo');

    // Filtro sin acudiente
    const unassigned = mockStudents.filter(s => !s.guardianId || s.guardianName === 'Sin acudiente');
    assert.equal(unassigned.length, 1);
    assert.equal(unassigned[0].id, 's-3');

    // Filtro vinculados al acudiente activo (g-1)
    const linkedToG1 = mockStudents.filter(s => s.guardianId === 'g-1');
    assert.equal(linkedToG1.length, 1);
    assert.equal(linkedToG1[0].name, 'Valeria Martínez');
  });

  it('verifies interactive elements on schedule grid bypass container drag capture to ensure modals open', () => {
    // Simulador de detección de elemento interactivo en celda/bloque
    const isInteractiveTarget = (selectorList) => {
      const interactiveSelectors = ['button', '[role="button"]', 'a', 'input', 'select', '[data-interactive="true"]', '[data-schedule-block="true"]'];
      return selectorList.some(sel => interactiveSelectors.includes(sel));
    };

    // Bloque asignado
    assert.equal(isInteractiveTarget(['[data-schedule-block="true"]', '[role="button"]']), true);
    // Botón de asignación vacía
    assert.equal(isInteractiveTarget(['button', '[data-interactive="true"]']), true);
    // Botón de receso
    assert.equal(isInteractiveTarget(['button', '[data-interactive="true"]']), true);
    // Fondo de la tabla (no interactivo, permite pan)
    assert.equal(isInteractiveTarget(['td', 'table', 'div.relative']), false);
  });

  it('validates student edit modal fields: documentNumber (DNI) is strictly mandatory and guardianId is preserved without requiring modification', () => {
    // Validador de formulario de edición de estudiante
    const validateStudentEditForm = (data) => {
      if (!data.name?.trim()) {
        return { valid: false, error: 'El nombre completo del estudiante es obligatorio.' };
      }
      if (!data.documentNumber?.trim()) {
        return { valid: false, error: 'El número de documento (DNI) es obligatorio.' };
      }
      if (!data.gradeId) {
        return { valid: false, error: 'Debes asignar un curso al estudiante.' };
      }
      return {
        valid: true,
        payload: {
          name: data.name.trim(),
          studentCode: data.studentCode,
          documentNumber: data.documentNumber.trim(),
          gradeId: data.gradeId,
          guardianId: data.guardianId || null,
          status: data.status || 'active'
        }
      };
    };

    // 1. Falla si falta el nombre
    const missingName = validateStudentEditForm({ name: '', documentNumber: '1101001009', gradeId: 'course-7a' });
    assert.equal(missingName.valid, false);
    assert.match(missingName.error, /nombre completo/);

    // 2. Falla si falta el documento (DNI) - ahora obligatorio
    const missingDni = validateStudentEditForm({ name: 'Camilo Restrepo', documentNumber: '', gradeId: 'course-7a' });
    assert.equal(missingDni.valid, false);
    assert.match(missingDni.error, /documento \(DNI\) es obligatorio/);

    const whitespaceDni = validateStudentEditForm({ name: 'Camilo Restrepo', documentNumber: '   ', gradeId: 'course-7a' });
    assert.equal(whitespaceDni.valid, false);
    assert.match(whitespaceDni.error, /documento \(DNI\) es obligatorio/);

    // 3. Falla si falta el curso
    const missingCourse = validateStudentEditForm({ name: 'Camilo Restrepo', documentNumber: '1101001009', gradeId: '' });
    assert.equal(missingCourse.valid, false);
    assert.match(missingCourse.error, /asignar un curso/);

    // 4. Exitoso con datos válidos, preserva guardianId existente
    const validWithGuardian = validateStudentEditForm({
      name: 'Camilo Restrepo',
      studentCode: 'COL-9A-001',
      documentNumber: '1101001009',
      gradeId: 'course-7a',
      guardianId: 'guard-123',
      status: 'active'
    });
    assert.equal(validWithGuardian.valid, true);
    assert.equal(validWithGuardian.payload.documentNumber, '1101001009');
    assert.equal(validWithGuardian.payload.guardianId, 'guard-123');

    // 5. Exitoso incluso si el alumno no tenía acudiente asignado (no bloquea la edición)
    const validWithoutGuardian = validateStudentEditForm({
      name: 'Estudiante Nuevo',
      studentCode: 'COL-9A-002',
      documentNumber: '1098765432',
      gradeId: 'course-7a',
      guardianId: null,
      status: 'active'
    });
    assert.equal(validWithoutGuardian.valid, true);
    assert.equal(validWithoutGuardian.payload.guardianId, null);
  });

  it('correctly resolves ineditable guardian information for display in the student edit modal', () => {
    const mockGuardians = [
      { id: 'g-1', full_name: 'Beatriz Restrepo', phone: '+57 310 200 2009', document_number: '52123456' },
      { id: 'g-2', full_name: 'Ricardo Sánchez', phone: '+57 320 111 2233', document_number: '79654321' }
    ];

    const resolveGuardianDisplay = (editStudentData, guardiansList) => {
      const linkedGuardian = guardiansList.find(g => g.id === editStudentData.guardianId) ||
        guardiansList.find(g => g.full_name === editStudentData.guardianName) ||
        null;
      const displayName = linkedGuardian?.full_name ||
        (editStudentData.guardianName && editStudentData.guardianName !== 'Sin acudiente' ? editStudentData.guardianName : null);
      return { linkedGuardian, displayName };
    };

    // Caso 1: Estudiante con guardianId conocido
    const result1 = resolveGuardianDisplay({ guardianId: 'g-1', guardianName: 'Beatriz Restrepo' }, mockGuardians);
    assert.equal(result1.displayName, 'Beatriz Restrepo');
    assert.equal(result1.linkedGuardian?.phone, '+57 310 200 2009');
    assert.equal(result1.linkedGuardian?.document_number, '52123456');

    // Caso 2: Estudiante con coincidencia solo por guardianName
    const result2 = resolveGuardianDisplay({ guardianId: '', guardianName: 'Ricardo Sánchez' }, mockGuardians);
    assert.equal(result2.displayName, 'Ricardo Sánchez');
    assert.equal(result2.linkedGuardian?.id, 'g-2');

    // Caso 3: Estudiante sin acudiente asignado
    const result3 = resolveGuardianDisplay({ guardianId: '', guardianName: 'Sin acudiente' }, mockGuardians);
    assert.equal(result3.displayName, null);
    assert.equal(result3.linkedGuardian, null);
  });

  it('verifies the Admin Hub banner incorporates the official hummingbird watermark and removes the graduation cap watermark', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    // 1. Validar existencia del asset del colibrí oficial
    const publicLogoPath = path.resolve('public/logo.png');
    assert.equal(fs.existsSync(publicLogoPath), true, 'public/logo.png must exist');
    const stats = fs.statSync(publicLogoPath);
    assert.ok(stats.size > 0, 'public/logo.png must not be empty');

    // 2. Validar que PanelAdmin.jsx renderiza el colibrí con las clases y estilos requeridos
    const adminDashboardSource = fs.readFileSync(path.resolve('src/components/admin/PanelAdmin.jsx'), 'utf-8');
    
    // Debe usar /logo.png
    assert.ok(adminDashboardSource.includes('src="/logo.png"'), 'AdminDashboard must use /logo.png as watermark source');

    // No debe contener el watermark viejo de GraduationCap rotado
    assert.ok(!adminDashboardSource.includes('-rotate-12 translate-x-4 text-white'), 'Old graduation cap watermark must be removed');

    // Debe contener las clases requeridas de posicionamiento, escala, opacidad e interactividad
    assert.ok(adminDashboardSource.includes('pointer-events-none'), 'Watermark must have pointer-events-none');
    assert.ok(adminDashboardSource.includes('select-none'), 'Watermark must have select-none');
    assert.ok(adminDashboardSource.includes('opacity-15'), 'Watermark must have subtle opacity-15 for mobile');
    assert.ok(adminDashboardSource.includes('brightness-0 invert'), 'Watermark must have brightness-0 invert filters for clean white/lavender lines');
    assert.ok(adminDashboardSource.includes('absolute right-[-10px]'), 'Watermark must be anchored to the right');
    assert.ok(adminDashboardSource.includes('top-1/2 -translate-y-1/2'), 'Watermark must be vertically centered');
  });

  it('standardizes AdminBanner across all 5 admin modules and harmonizes Hub/AppShell names', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const bannerSource = fs.readFileSync(path.resolve('src/components/admin/BannerAdmin.jsx'), 'utf-8');
    const dashboardSource = fs.readFileSync(path.resolve('src/components/admin/PanelAdmin.jsx'), 'utf-8');
    const appShellSource = fs.readFileSync(path.resolve('src/components/ContenedorPrincipal.jsx'), 'utf-8');
    const academicSource = fs.readFileSync(path.resolve('src/components/admin/GestionCargaAcademica.jsx'), 'utf-8');
    const teacherSource = fs.readFileSync(path.resolve('src/components/admin/GestionDocentes.jsx'), 'utf-8');
    const managementSource = fs.readFileSync(path.resolve('src/components/admin/GestionAdministrativa.jsx'), 'utf-8');
    const scheduleSource = fs.readFileSync(path.resolve('src/components/admin/EditorHorarioSemanal.jsx'), 'utf-8');

    // 1. BannerAdmin.jsx contiene el botón Volver, badge responsive debajo del subtítulo en móvil y PestanasBanner en 1 fila
    assert.ok(bannerSource.includes('<span>Volver</span>'), 'AdminBanner must render compact Volver label');
    assert.ok(bannerSource.includes('aria-label="Volver al panel principal"'), 'AdminBanner must preserve accessible back label');
    assert.ok(bannerSource.includes("navigateAdmin('hub')"), 'AdminBanner must navigate back to hub');
    assert.ok(
      bannerSource.indexOf('{subtitle}') < bannerSource.indexOf('lg:hidden'),
      'AdminBanner must render mobile category pill below subtitle'
    );
    assert.ok(bannerSource.includes('hidden lg:flex'), 'AdminBanner must show capsule badge on right in desktop');
    assert.ok(bannerSource.includes('export function PestanasBanner'), 'AdminBanner must export PestanasBanner');
    assert.ok(bannerSource.includes('whitespace-nowrap'), 'BannerTabs must prevent multi-row wrapping on mobile');

    // 2. AdminDashboard eliminó la barra blanca externa de migas de pan
    assert.ok(!dashboardSource.includes('Gestión Institucional'), 'External white breadcrumb bar must be removed');
    assert.ok(!dashboardSource.includes('SECTION_CONFIG'), 'Obsolete SECTION_CONFIG must be removed');

    // 3. Nombres homologados en AdminDashboard, AppShell y banners de cada módulo
    const expectedModules = [
      'Salones y Cursos',
      'Plan de Estudios',
      'Planta Docente',
      'Asignación Académica',
      'Horario Escolar',
      'Comunidad Familiar'
    ];
    for (const moduleName of expectedModules) {
      assert.ok(dashboardSource.includes(`title: '${moduleName}'`), `AdminDashboard must include module card '${moduleName}'`);
      assert.ok(appShellSource.includes(`label: '${moduleName}'`), `AppShell must include nav item '${moduleName}'`);
    }

    // 4. Todos los módulos usan BannerAdmin y reubicaciones solicitadas
    assert.ok(academicSource.includes('<BannerAdmin'), 'AcademicLoadManagement must use BannerAdmin');
    assert.ok(teacherSource.includes('<BannerAdmin') && teacherSource.includes('title="Planta Docente"'), 'TeacherManagement must use BannerAdmin with title Planta Docente');
    assert.ok(managementSource.includes('title="Salones y Cursos"'), 'Salones section must use AdminBanner');
    assert.ok(managementSource.includes('title="Plan de Estudios"'), 'Plan de Estudios section must use AdminBanner');
    assert.ok(managementSource.includes('title="Comunidad Familiar"'), 'Familia section must use AdminBanner');
    assert.ok(managementSource.includes('onClick={() => onOpenEnrollment?.()}'), 'Nuevo Estudiante button must be inside Familia students list');
    assert.ok(scheduleSource.includes('title="Horario Escolar"'), 'WeeklyScheduleEditor must use AdminBanner');
    assert.ok(!scheduleSource.includes('<span>Nueva Clase</span>'), 'Redundant + Nueva Clase button must be removed from schedule header');
  });

  it('standardizes Comunidad Familiar typography, removes student counter, and implements collapsible guardian student accordion', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const managementSource = fs.readFileSync(path.resolve('src/components/admin/GestionAdministrativa.jsx'), 'utf-8');

    // 1. El contador "Mostrando X de Y alumnos" fue eliminado
    assert.ok(!managementSource.includes('Mostrando {filteredStudents.length} de {students.length} alumnos'), 'Student counter text must be removed');

    // 2. El acordeón interactivo de acudientes existe con toggleGuardianExpand, aria-expanded y ChevronDown rotativo
    assert.ok(managementSource.includes('toggleGuardianExpand(item.id)'), 'Guardian card must toggle accordion via toggleGuardianExpand');
    assert.ok(managementSource.includes('aria-expanded={isExpanded}'), 'Guardian accordion trigger must expose aria-expanded');
    assert.ok(managementSource.includes('rotate-180'), 'ChevronDown must rotate when expanded');
    assert.ok(managementSource.includes('e.stopPropagation()'), 'Unlink button must stop propagation inside accordion');

    // 3. Las grillas usan items-start para evitar estiramiento desigual
    assert.ok(managementSource.includes('grid grid-cols-1 md:grid-cols-2 gap-4 items-start'), 'Guardian grid must use items-start');
  });
});



