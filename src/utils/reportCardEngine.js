import { Capacitor } from '@capacitor/core';
import { formatInstitutionalGrade } from './gradeMask.js';
import {
  generateReportCardPdfWithRust,
  isRustCoreReady,
  tryComputeClassroomRankWithRustSync,
  tryBuildReportCardModelWithRustSync,
  computeCourseReportCardsWithRust
} from '../services/rustCoreBridge.js';

export const DEFAULT_REPORT_CARD_CONFIG = {
  schoolName: 'Gimnasio Moderno Americano',
  city: 'Melgar, Tolima',
  phone: '3102303897',
  subtitle: 'Informe Periódico de Evaluación Académica',
  logoUrl: '/logo.png',
  signatureUrl: '',
  signerTitle: 'Rectoría / Coordinación Académica',
  showSignature: true,
  guardianAccessEnabled: true,
  publishedTerm: '1',
  templateStyle: 'classic',
  paperColor: '#FAF8F0',
  headerColor: '#2F3542',
  headerTextColor: '#FFFFFF',
  borderColor: '#475569',
  accentColor: '#334155'
};

export const PUBLISHED_TERM_OPTIONS = [
  { id: '1', label: 'Periodo 1', shortLabel: 'P1' },
  { id: '2', label: 'Periodo 2', shortLabel: 'P2' },
  { id: '3', label: 'Periodo 3', shortLabel: 'P3' },
  { id: '4', label: 'Periodo 4', shortLabel: 'P4' }
];

/**
 * Normaliza el término publicado a un número entero entre 1 y 4.
 * Convierte valores legados como 'all' a 4 (Periodo 4 / Final Acumulado).
 */
export function resolvePublishedTermNumber(rawTerm, fallback = 1) {
  const clean = String(rawTerm ?? '').trim();
  if (clean === 'all' || clean === '4') return 4;
  if (clean === '1' || clean === '2' || clean === '3') return Number(clean);

  const fbClean = String(fallback ?? '').trim();
  if (fbClean === 'all' || fbClean === '4') return 4;
  if (fbClean === '1' || fbClean === '2' || fbClean === '3') return Number(fbClean);
  return 1;
}

export const NEUTRAL_REPORT_CARD_PRESETS = [
  {
    id: 'classic',
    label: 'Clásico Crema',
    templateStyle: 'classic',
    paperColor: '#FAF8F0',
    headerColor: '#2F3542',
    headerTextColor: '#FFFFFF',
    borderColor: '#475569',
    accentColor: '#334155'
  },
  {
    id: 'sober',
    label: 'Blanco Pizarra',
    templateStyle: 'sober',
    paperColor: '#FFFFFF',
    headerColor: '#1E293B',
    headerTextColor: '#FFFFFF',
    borderColor: '#94A3B8',
    accentColor: '#0F172A'
  },
  {
    id: 'warm-sand',
    label: 'Arena Cálida',
    templateStyle: 'classic',
    paperColor: '#F5EFE6',
    headerColor: '#3F3A34',
    headerTextColor: '#FFFFFF',
    borderColor: '#78716C',
    accentColor: '#44403C'
  },
  {
    id: 'compact',
    label: 'Gris Ejecutivo',
    templateStyle: 'compact',
    paperColor: '#F8FAFC',
    headerColor: '#334155',
    headerTextColor: '#F8FAFC',
    borderColor: '#64748B',
    accentColor: '#1E293B'
  }
];

const LETTER_SCORE_MAP = { A: 5.0, B: 4.0, C: 3.0, D: 2.0, F: 1.0 };

export function buildDefaultAcademicPeriods(year = new Date().getFullYear()) {
  const yr = Number(year) || new Date().getFullYear();
  return [
    { periodNumber: 1, academicYear: yr, name: 'Periodo 1', startDate: `${yr}-01-15`, endDate: `${yr}-04-05` },
    { periodNumber: 2, academicYear: yr, name: 'Periodo 2', startDate: `${yr}-04-06`, endDate: `${yr}-06-25` },
    { periodNumber: 3, academicYear: yr, name: 'Periodo 3', startDate: `${yr}-07-01`, endDate: `${yr}-09-20` },
    { periodNumber: 4, academicYear: yr, name: 'Periodo 4', startDate: `${yr}-09-21`, endDate: `${yr}-11-30` }
  ];
}

export function normalizeReportCardConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_REPORT_CARD_CONFIG };
  }
  return {
    schoolName: (raw.schoolName ?? raw.school_name ?? DEFAULT_REPORT_CARD_CONFIG.schoolName).trim() || DEFAULT_REPORT_CARD_CONFIG.schoolName,
    city: (raw.city ?? DEFAULT_REPORT_CARD_CONFIG.city).trim() || DEFAULT_REPORT_CARD_CONFIG.city,
    phone: (raw.phone ?? DEFAULT_REPORT_CARD_CONFIG.phone).trim() || DEFAULT_REPORT_CARD_CONFIG.phone,
    subtitle: raw.subtitle ?? DEFAULT_REPORT_CARD_CONFIG.subtitle,
    logoUrl: raw.logoUrl ?? raw.logo_url ?? DEFAULT_REPORT_CARD_CONFIG.logoUrl,
    signatureUrl: raw.signatureUrl ?? raw.signature_url ?? DEFAULT_REPORT_CARD_CONFIG.signatureUrl,
    signerTitle: (raw.signerTitle ?? raw.signer_title ?? DEFAULT_REPORT_CARD_CONFIG.signerTitle).trim() || DEFAULT_REPORT_CARD_CONFIG.signerTitle,
    showSignature: typeof (raw.showSignature ?? raw.show_signature) === 'boolean'
      ? (raw.showSignature ?? raw.show_signature)
      : DEFAULT_REPORT_CARD_CONFIG.showSignature,
    guardianAccessEnabled: typeof (raw.guardianAccessEnabled ?? raw.guardian_access_enabled) === 'boolean'
      ? (raw.guardianAccessEnabled ?? raw.guardian_access_enabled)
      : DEFAULT_REPORT_CARD_CONFIG.guardianAccessEnabled,
    publishedTerm: String(
      resolvePublishedTermNumber(
        raw.publishedTerm ?? raw.published_term,
        DEFAULT_REPORT_CARD_CONFIG.publishedTerm
      )
    ),
    templateStyle: ['classic', 'sober', 'compact'].includes(raw.templateStyle ?? raw.template_style)
      ? (raw.templateStyle ?? raw.template_style)
      : DEFAULT_REPORT_CARD_CONFIG.templateStyle,
    paperColor: raw.paperColor ?? raw.paper_color ?? DEFAULT_REPORT_CARD_CONFIG.paperColor,
    headerColor: raw.headerColor ?? raw.header_color ?? DEFAULT_REPORT_CARD_CONFIG.headerColor,
    headerTextColor: raw.headerTextColor ?? raw.header_text_color ?? DEFAULT_REPORT_CARD_CONFIG.headerTextColor,
    borderColor: raw.borderColor ?? raw.border_color ?? DEFAULT_REPORT_CARD_CONFIG.borderColor,
    accentColor: raw.accentColor ?? raw.accent_color ?? DEFAULT_REPORT_CARD_CONFIG.accentColor
  };
}

/**
 * Fusiona la configuración local cacheada con la fila remota de Supabase (`configuracion_boletin`),
 * garantizando que los valores remotos (en snake_case o camelCase) siempre tengan prioridad sobre el caché local.
 */
export function mergeRemoteReportCardConfig(localConfig, remoteRow) {
  const base = normalizeReportCardConfig(localConfig);
  if (!remoteRow || typeof remoteRow !== 'object') {
    return base;
  }

  const pick = (camelKey, snakeKey, fallback) => {
    if (remoteRow[snakeKey] !== undefined) return remoteRow[snakeKey];
    if (remoteRow[camelKey] !== undefined) return remoteRow[camelKey];
    return fallback;
  };

  return normalizeReportCardConfig({
    schoolName: pick('schoolName', 'school_name', base.schoolName),
    city: pick('city', 'city', base.city),
    phone: pick('phone', 'phone', base.phone),
    subtitle: pick('subtitle', 'subtitle', base.subtitle),
    logoUrl: pick('logoUrl', 'logo_url', base.logoUrl),
    signatureUrl: pick('signatureUrl', 'signature_url', base.signatureUrl),
    signerTitle: pick('signerTitle', 'signer_title', base.signerTitle),
    showSignature: pick('showSignature', 'show_signature', base.showSignature),
    guardianAccessEnabled: pick(
      'guardianAccessEnabled',
      'guardian_access_enabled',
      base.guardianAccessEnabled
    ),
    publishedTerm: pick('publishedTerm', 'published_term', base.publishedTerm),
    templateStyle: pick('templateStyle', 'template_style', base.templateStyle),
    paperColor: pick('paperColor', 'paper_color', base.paperColor),
    headerColor: pick('headerColor', 'header_color', base.headerColor),
    headerTextColor: pick('headerTextColor', 'header_text_color', base.headerTextColor),
    borderColor: pick('borderColor', 'border_color', base.borderColor),
    accentColor: pick('accentColor', 'accent_color', base.accentColor)
  });
}

export function normalizeAcademicPeriods(rawList, fallbackYear = new Date().getFullYear()) {
  const defaults = buildDefaultAcademicPeriods(fallbackYear);
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return defaults;
  }
  const byNumber = new Map();
  for (const item of rawList) {
    const num = Number(item?.periodNumber ?? item?.period_number);
    if (num >= 1 && num <= 4) {
      byNumber.set(num, {
        ...(item.id !== undefined && item.id !== null ? { id: item.id } : {}),
        periodNumber: num,
        academicYear: Number(item.academicYear ?? item.academic_year) || fallbackYear,
        name: String(item.name || `Periodo ${num}`).trim(),
        startDate: String(item.startDate ?? item.start_date ?? '').slice(0, 10),
        endDate: String(item.endDate ?? item.end_date ?? '').slice(0, 10)
      });
    }
  }
  return defaults.map(def => {
    const custom = byNumber.get(def.periodNumber);
    if (!custom || !custom.startDate || !custom.endDate) return def;
    return custom;
  });
}

export function toIsoDateOnly(rawDate) {
  if (!rawDate) return null;
  const str = String(rawDate).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function resolveTaskPeriodNumber(task, periods = []) {
  const effectiveDate = toIsoDateOnly(
    task?.dueDate || task?.due_date || task?.assignedDate || task?.assignedAt || task?.assigned_at
  );
  if (!effectiveDate) return null;

  for (const period of periods) {
    const start = toIsoDateOnly(period.startDate || period.start_date);
    const end = toIsoDateOnly(period.endDate || period.end_date);
    if (start && end && effectiveDate >= start && effectiveDate <= end) {
      return Number(period.periodNumber || period.period_number);
    }
  }
  return null;
}

export function extractNumericGrade(gradeObj) {
  if (!gradeObj) return null;
  const rawScore = gradeObj.score;
  if (rawScore !== null && rawScore !== undefined && rawScore !== '') {
    const num = Number(rawScore);
    if (!Number.isNaN(num)) return num;
  }
  const letter = (gradeObj.letterGrade ?? gradeObj.letter_grade ?? '').toString().trim().toUpperCase();
  if (LETTER_SCORE_MAP[letter] !== undefined) {
    return LETTER_SCORE_MAP[letter];
  }
  return null;
}

export function formatRankingLabel(rankingInfo) {
  if (!rankingInfo || !rankingInfo.totalStudents) {
    return 'Sin calcular';
  }
  if (!rankingInfo.rank) {
    return `En cálculo (${rankingInfo.totalStudents} est.)`;
  }
  return `#${rankingInfo.rank} de ${rankingInfo.totalStudents}`;
}

/**
 * Calcula de forma privada (solo devuelve puesto y total del curso para studentId)
 * el puesto en el salón usando el promedio general acumulado hasta el período publicado (1..N).
 */
export function computeClassroomRankFromData({
  studentId,
  students = [],
  tasks = [],
  academicPeriods = [],
  selectedTerm = '4'
}) {
  if (isRustCoreReady()) {
    const rustResult = tryComputeClassroomRankWithRustSync({
      studentId,
      students,
      tasks,
      academicPeriods,
      selectedTerm,
      fallbackYear: new Date().getFullYear()
    });
    if (rustResult !== undefined) {
      return rustResult;
    }
  }

  const targetStudent = students.find(s => s.id === studentId);
  if (!targetStudent) {
    return { rank: null, totalStudents: 0, gradedStudents: 0, average: null };
  }

  const activeTermNum = resolvePublishedTermNumber(selectedTerm, 4);

  const courseId = targetStudent.gradeId || targetStudent.class_group_id;
  const classmates = students.filter(
    s =>
      (s.gradeId || s.class_group_id) === courseId &&
      (s.id === studentId || s.status === 'Activo' || s.status === 'active')
  );
  const courseTasks = tasks.filter(t => (t.gradeId || t.class_group_id) === courseId);

  const studentScores = classmates.map(student => {
    // Map<subjectId, { periods: Map<number, number[]>, unperioded: number[] }>
    const bySubject = new Map();
    for (const task of courseTasks) {
      const pNum = resolveTaskPeriodNumber(task, academicPeriods);
      const isIncluded =
        (pNum !== null && pNum >= 1 && pNum <= activeTermNum) ||
        (pNum === null && activeTermNum === 4);
      if (!isIncluded) {
        continue;
      }
      const gradeObj = task.studentGrades?.[student.id];
      const numeric = extractNumericGrade(gradeObj);
      if (numeric === null) continue;
      const subjectId = task.subjectId || task.subject_id;
      if (!bySubject.has(subjectId)) {
        bySubject.set(subjectId, { periods: new Map(), unperioded: [] });
      }
      const bucket = bySubject.get(subjectId);
      if (pNum) {
        if (!bucket.periods.has(pNum)) bucket.periods.set(pNum, []);
        bucket.periods.get(pNum).push(numeric);
      } else {
        bucket.unperioded.push(numeric);
      }
    }

    const subjectAverages = [];
    for (const bucket of bySubject.values()) {
      if (bucket.periods.size > 0) {
        const periodAvgs = [];
        for (const scores of bucket.periods.values()) {
          periodAvgs.push(scores.reduce((a, b) => a + b, 0) / scores.length);
        }
        subjectAverages.push(periodAvgs.reduce((a, b) => a + b, 0) / periodAvgs.length);
      } else if (bucket.unperioded.length > 0) {
        subjectAverages.push(bucket.unperioded.reduce((a, b) => a + b, 0) / bucket.unperioded.length);
      }
    }

    const overall = subjectAverages.length
      ? subjectAverages.reduce((a, b) => a + b, 0) / subjectAverages.length
      : null;

    return { id: student.id, overall };
  });

  const graded = studentScores
    .filter(item => item.overall !== null)
    .sort((a, b) => b.overall - a.overall);

  const targetEntry = graded.find(item => item.id === studentId);
  if (!targetEntry) {
    return {
      rank: null,
      totalStudents: classmates.length,
      gradedStudents: graded.length,
      average: null
    };
  }

  const targetRounded = Math.round(targetEntry.overall * 10000);
  const higherCount = graded.filter(item => Math.round(item.overall * 10000) > targetRounded).length;

  return {
    rank: higherCount + 1,
    totalStudents: classmates.length,
    gradedStudents: graded.length,
    average: Number(targetEntry.overall.toFixed(2))
  };
}

/**
 * Construye el modelo completo del boletín académico del estudiante
 * tanto para previsualización React como para exportación PDF en Rust/WASM.
 */
export function buildStudentReportCardModel({
  student,
  subjects = [],
  teachers = [],
  teacherAssignments = [],
  tasks = [],
  attendances = [],
  academicPeriods = [],
  gradingSettings = null,
  rankingInfo = null,
  reportCardConfig = DEFAULT_REPORT_CARD_CONFIG,
  selectedTerm = null
}) {
  if (isRustCoreReady()) {
    const rustResult = tryBuildReportCardModelWithRustSync({
      student,
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings,
      rankingInfo,
      reportCardConfig,
      selectedTerm,
      fallbackYear: new Date().getFullYear()
    });
    if (rustResult !== undefined) {
      return rustResult;
    }
  }

  const cfg = normalizeReportCardConfig(reportCardConfig);
  const activeTermNum = resolvePublishedTermNumber(selectedTerm, cfg.publishedTerm);
  const effectiveTerm = String(activeTermNum);
  const periods = normalizeAcademicPeriods(academicPeriods);
  const academicYear = String(periods[0]?.academicYear || new Date().getFullYear());
  const activePeriodObj =
    periods.find(p => p.periodNumber === activeTermNum) ||
    periods[activeTermNum - 1] ||
    periods[0];
  const periodDatesLabel =
    activePeriodObj?.startDate && activePeriodObj?.endDate
      ? `${activePeriodObj.startDate} al ${activePeriodObj.endDate}`
      : academicYear;

  if (!student) {
    return {
      config: cfg,
      periods,
      selectedTerm: effectiveTerm,
      academicYear,
      termLabel: activePeriodObj ? activePeriodObj.name : `Periodo ${activeTermNum}`,
      datesLabel: periodDatesLabel,
      studentName: 'Estudiante',
      gradeName: 'Sin asignar',
      classroomRank: 'Sin calcular',
      subjects: [],
      periodAverageNumeric: null,
      periodAverage: '—',
      periodAbsences: 0,
      periodTardies: 0,
      overallAverageNumeric: null,
      overallAverage: '—',
      absences: 0,
      tardies: 0
    };
  }

  const courseId = student.gradeId || student.class_group_id;
  const studentTasks = tasks.filter(t => (t.gradeId || t.class_group_id) === courseId);
  const courseAssignments = teacherAssignments.filter(a => a.class_group_id === courseId);

  const teachersById = new Map(teachers.map(t => [t.id, t]));
  const subjectsById = new Map(subjects.map(s => [s.id, s]));

  // Determinar materias del curso: carga académica asignada + materias con tareas publicadas
  const subjectIdsOrdered = [];
  const seenSubjectIds = new Set();
  for (const a of courseAssignments) {
    if (a.subject_id && !seenSubjectIds.has(a.subject_id)) {
      seenSubjectIds.add(a.subject_id);
      subjectIdsOrdered.push(a.subject_id);
    }
  }
  for (const t of studentTasks) {
    const sid = t.subjectId || t.subject_id;
    if (sid && !seenSubjectIds.has(sid)) {
      seenSubjectIds.add(sid);
      subjectIdsOrdered.push(sid);
    }
  }
  if (subjectIdsOrdered.length === 0) {
    for (const s of subjects) {
      if (!seenSubjectIds.has(s.id)) {
        seenSubjectIds.add(s.id);
        subjectIdsOrdered.push(s.id);
      }
    }
  }

  const subjectRows = subjectIdsOrdered.map(subjectId => {
    const subjectObj = subjectsById.get(subjectId);
    const assignment = courseAssignments.find(a => a.subject_id === subjectId);
    const subjTasks = studentTasks.filter(t => (t.subjectId || t.subject_id) === subjectId);

    const teacherFromAssignment = assignment?.teacher_id ? teachersById.get(assignment.teacher_id) : null;
    const teacherFromTask = subjTasks[0]?.teacherId ? teachersById.get(subjTasks[0].teacherId) : null;
    const teacherName =
      teacherFromAssignment?.name ||
      teacherFromTask?.name ||
      subjTasks[0]?.teacherName ||
      'Por asignar';

    const byPeriod = { 1: [], 2: [], 3: [], 4: [] };
    const unperioded = [];

    for (const t of subjTasks) {
      const gradeObj = t.studentGrades?.[student.id];
      const numeric = extractNumericGrade(gradeObj);
      if (numeric === null) continue;
      const pNum = resolveTaskPeriodNumber(t, periods);
      if (pNum && byPeriod[pNum]) {
        byPeriod[pNum].push(numeric);
      } else {
        unperioded.push(numeric);
      }
    }

    const periodAverages = [1, 2, 3, 4].map(pNum => {
      const scores = byPeriod[pNum];
      if (!scores.length) return null;
      return scores.reduce((sum, val) => sum + val, 0) / scores.length;
    });

    // Mostrar notas acumulativas desde Periodo 1 hasta el período publicado por el Admin
    const visiblePeriodAverages = [1, 2, 3, 4].map((pNum, idx) =>
      pNum <= activeTermNum ? periodAverages[idx] : null
    );

    const currentPeriodNumeric = periodAverages[activeTermNum - 1] ?? null;
    const gradedVisiblePeriods = visiblePeriodAverages.filter(v => v !== null);
    let finalNumeric = null;
    if (gradedVisiblePeriods.length > 0) {
      finalNumeric =
        gradedVisiblePeriods.reduce((sum, val) => sum + val, 0) / gradedVisiblePeriods.length;
    } else if (activeTermNum === 4 && unperioded.length > 0) {
      finalNumeric = unperioded.reduce((sum, val) => sum + val, 0) / unperioded.length;
    }

    return {
      subjectId,
      subjectName: subjectObj?.name || 'Asignatura',
      teacherName,
      periodAverages: visiblePeriodAverages,
      p1: visiblePeriodAverages[0] !== null ? formatInstitutionalGrade(visiblePeriodAverages[0], gradingSettings) : '—',
      p2: visiblePeriodAverages[1] !== null ? formatInstitutionalGrade(visiblePeriodAverages[1], gradingSettings) : '—',
      p3: visiblePeriodAverages[2] !== null ? formatInstitutionalGrade(visiblePeriodAverages[2], gradingSettings) : '—',
      p4: visiblePeriodAverages[3] !== null ? formatInstitutionalGrade(visiblePeriodAverages[3], gradingSettings) : '—',
      currentPeriodNumeric,
      currentPeriodGrade: currentPeriodNumeric !== null ? formatInstitutionalGrade(currentPeriodNumeric, gradingSettings) : '—',
      finalNumeric,
      finalGrade: finalNumeric !== null ? formatInstitutionalGrade(finalNumeric, gradingSettings) : '—'
    };
  });

  subjectRows.sort((a, b) => a.subjectName.localeCompare(b.subjectName, 'es'));

  const gradedCurrentPeriodSubjects = subjectRows.filter(row => row.currentPeriodNumeric !== null);
  const periodAverageNumeric = gradedCurrentPeriodSubjects.length
    ? gradedCurrentPeriodSubjects.reduce((sum, row) => sum + row.currentPeriodNumeric, 0) /
      gradedCurrentPeriodSubjects.length
    : null;
  const periodAverage = periodAverageNumeric !== null
    ? formatInstitutionalGrade(periodAverageNumeric, gradingSettings)
    : '—';

  const gradedSubjects = subjectRows.filter(row => row.finalNumeric !== null);
  const overallAverageNumeric = gradedSubjects.length
    ? gradedSubjects.reduce((sum, row) => sum + row.finalNumeric, 0) / gradedSubjects.length
    : null;
  const overallAverage = overallAverageNumeric !== null
    ? formatInstitutionalGrade(overallAverageNumeric, gradingSettings)
    : '—';

  const currentStart = activePeriodObj?.startDate || '';
  const currentEnd = activePeriodObj?.endDate || '';
  const cumulativeStart = periods[0]?.startDate || currentStart;
  const cumulativeEnd = currentEnd || periods[3]?.endDate || '';

  const periodFilteredAttendances = attendances.filter(a => {
    if (a.student_id !== student.id) return false;
    if (!currentStart || !currentEnd) return false;
    const d = toIsoDateOnly(a.date);
    return d ? d >= currentStart && d <= currentEnd : false;
  });

  const cumulativeAttendances = attendances.filter(a => {
    if (a.student_id !== student.id) return false;
    if (!cumulativeStart || !cumulativeEnd) return true;
    const d = toIsoDateOnly(a.date);
    return d ? d >= cumulativeStart && d <= cumulativeEnd : false;
  });

  const periodAbsences = periodFilteredAttendances.filter(a => a.status === 'ausente').length;
  const periodTardies = periodFilteredAttendances.filter(a => a.status === 'tardanza').length;
  const absences = cumulativeAttendances.filter(a => a.status === 'ausente').length;
  const tardies = cumulativeAttendances.filter(a => a.status === 'tardanza').length;

  return {
    config: cfg,
    periods,
    selectedTerm: effectiveTerm,
    academicYear,
    termLabel: activePeriodObj ? activePeriodObj.name : `Periodo ${activeTermNum}`,
    datesLabel: periodDatesLabel,
    studentName: student.name || 'Estudiante',
    gradeName: student.gradeName || 'Curso',
    classroomRank: formatRankingLabel(rankingInfo),
    subjects: subjectRows,
    periodAverageNumeric,
    periodAverage,
    periodAbsences,
    periodTardies,
    overallAverageNumeric,
    overallAverage,
    absences,
    tardies
  };
}

/**
 * Carga una imagen PNG desde URL, ruta pública (/logo.png) o data URL base64 como Uint8Array.
 * @param {string} urlOrDataUrl
 * @returns {Promise<Uint8Array|null>}
 */
export async function loadPngBytes(urlOrDataUrl) {
  if (!urlOrDataUrl || typeof urlOrDataUrl !== 'string') return null;
  const trimmed = urlOrDataUrl.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('data:image/png;base64,')) {
      const b64 = trimmed.slice('data:image/png;base64,'.length);
      if (typeof atob === 'function') {
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
      }
      if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(b64, 'base64'));
      }
      return null;
    }

    if (typeof fetch !== 'function') return null;
    const response = await fetch(trimmed);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // Verificar firma mágica PNG \x89PNG
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4E || bytes[3] !== 0x47) {
      return null;
    }
    return bytes;
  } catch {
    return null;
  }
}

function uint8ToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Genera el PDF del boletín en Rust/WASM y lo descarga (Web) o abre nativamente (Android).
 */
export async function exportReportCardPdf({ model, reportCardConfig, fileName = '' }) {
  const cfg = normalizeReportCardConfig(reportCardConfig || model?.config);
  const safeStudentSlug = (model?.studentName || 'estudiante')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'boletin';
  const resolvedFileName = fileName || `boletin-${safeStudentSlug}-${model?.academicYear || '2026'}.pdf`;

  const [logoBytes, signatureBytes] = await Promise.all([
    loadPngBytes(cfg.logoUrl || '/logo.png'),
    cfg.showSignature && cfg.signatureUrl ? loadPngBytes(cfg.signatureUrl) : Promise.resolve(null)
  ]);

  const payload = {
    title: 'BOLETÍN DE NOTAS',
    subtitle: cfg.subtitle || 'Informe Periódico de Evaluación Académica',
    school_name: cfg.schoolName,
    city: cfg.city,
    phone: cfg.phone,
    student_name: model.studentName,
    grade_name: model.gradeName,
    classroom_rank: model.classroomRank,
    academic_year: model.academicYear,
    term_label: model.termLabel,
    dates_label: model.datesLabel,
    period_average: model.periodAverage || '—',
    period_absences: Number(model.periodAbsences || 0),
    period_tardies: Number(model.periodTardies || 0),
    overall_average: model.overallAverage,
    absences: Number(model.absences || 0),
    tardies: Number(model.tardies || 0),
    show_signature: Boolean(cfg.showSignature),
    signer_title: cfg.signerTitle,
    subjects: (model.subjects || []).map(row => ({
      subject_name: row.subjectName,
      teacher_name: row.teacherName,
      p1: row.p1,
      p2: row.p2,
      p3: row.p3,
      p4: row.p4,
      final_grade: row.finalGrade
    })),
    theme: {
      template_style: cfg.templateStyle,
      paper_color: cfg.paperColor,
      header_color: cfg.headerColor,
      header_text_color: cfg.headerTextColor,
      border_color: cfg.borderColor,
      accent_color: cfg.accentColor
    }
  };

  const pdfBytes = await generateReportCardPdfWithRust(payload, logoBytes, signatureBytes);

  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { FileOpener }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor-community/file-opener')
    ]);
    const base64Data = uint8ToBase64(pdfBytes);
    await Filesystem.writeFile({
      path: resolvedFileName,
      data: base64Data,
      directory: Directory.Cache
    });
    const fileUri = await Filesystem.getUri({
      directory: Directory.Cache,
      path: resolvedFileName
    });
    const cleanPath = fileUri.uri.replace(/^file:\/\//, '');
    try {
      await FileOpener.open({
        filePath: fileUri.uri,
        contentType: 'application/pdf',
        mimeType: 'application/pdf',
        openWithDefault: true
      });
    } catch {
      await FileOpener.open({
        filePath: cleanPath,
        contentType: 'application/pdf',
        mimeType: 'application/pdf',
        openWithDefault: true
      });
    }
    return { platform: 'android', fileName: resolvedFileName, byteLength: pdfBytes.length };
  }

  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = resolvedFileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2000);

  return { platform: 'web', fileName: resolvedFileName, byteLength: pdfBytes.length };
}

/**
 * Calcula en lote rankings y modelos de boletín de un curso (o todos los cursos) usando Rust/WASM.
 */
export async function computeCourseReportCardsBatch({
  courseId = null,
  students = [],
  subjects = [],
  teachers = [],
  teacherAssignments = [],
  tasks = [],
  attendances = [],
  academicPeriods = [],
  gradingSettings = null,
  reportCardConfig = DEFAULT_REPORT_CARD_CONFIG,
  selectedTerm = null
}) {
  return computeCourseReportCardsWithRust({
    courseId,
    students,
    subjects,
    teachers,
    teacherAssignments,
    tasks,
    attendances,
    academicPeriods,
    gradingSettings,
    reportCardConfig,
    selectedTerm,
    fallbackYear: new Date().getFullYear()
  });
}
