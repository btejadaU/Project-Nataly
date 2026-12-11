import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { buildAppData, buildAlertsList, createTaskLookups, mapTask, inferNotificationType } from './appDataMappers';
import { getReadAlertIds, saveReadAlertId, saveMultipleReadAlertIds } from '../utils/notificationsStorage';
import { countBy, indexBy } from '../utils/collections';
import { toLocalISODate } from '../utils/formatters';
import { formatInstitutionalGrade, getInstitutionalScaleLabel } from '../utils/gradeMask';
import {
  APPEAL_STATUS,
  loadLocalAppeals,
  saveLocalAppeals,
  fetchAppealsFromSupabase,
  persistAppealToSupabase,
  normalizeAppeal,
  mergeAppeals
} from '../utils/appealsStorage';
import {
  loadLocalMasterSchedule,
  saveLocalMasterSchedule,
  mergeMasterSchedule,
  normalizeScheduleBlock,
  DAY_NUMBER_TO_NAME,
  DAY_NAME_TO_NUMBER
} from '../services/masterScheduleService';
import {
  requestMobileNotificationPermission,
  shouldPromptNotificationPermissionForRole,
  seedExistingAlertsAsShown,
  dispatchNewMobileNotifications,
  initializePushNotifications,
  consumePendingPushDeepLink
} from '../services/mobileNotifications';
import { ANDROID_LIFECYCLE_EVENT } from '../utils/sessionInactivity';
import {
  checkBiometricStatus,
  verifyAndSaveBiometricCredentials,
  shouldOfferBiometricEnrollment,
  setDeclinedBiometricPrompt,
  consumePendingBiometricCredentials
} from '../services/biometricAuth';
import {
  DEFAULT_REPORT_CARD_CONFIG,
  normalizeReportCardConfig,
  mergeRemoteReportCardConfig,
  normalizeAcademicPeriods,
  computeClassroomRankFromData,
  resolvePublishedTermNumber
} from '../utils/reportCardEngine';
import {
  preloadRustCore,
  computeClassroomRankWithRust
} from '../services/rustCoreBridge';
import Swal from '../utils/swal';

const AppContext = createContext();

const ACADEMIC_PERIODS_STORAGE_KEY = 'nataly_academic_periods_v1';
const REPORT_CARD_CONFIG_STORAGE_KEY = 'nataly_report_card_config_v1';
const WEEKLY_HOURS_STORAGE_KEY = 'nataly_weekly_hours_v1';

function loadLocalJson(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveLocalJson(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingRelationError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42883' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the')
  );
}

// Espera tras la última pulsación antes de persistir una nota/observación.
const GRADE_SAVE_DEBOUNCE_MS = 400;
const ATTENDANCE_CONFLICT_KEY = 'student_id,class_group_id,subject_id,date';
const gradeKey = (taskId, studentId) => `${taskId}:${studentId}`;
const attendanceKey = row => `${row.student_id}|${row.class_group_id}|${row.subject_id ?? ''}|${row.date}`;
const roleTableFor = role => (role === 'teacher' ? 'perfiles_profesores' : role === 'guardian' ? 'perfiles_acudientes' : 'perfiles_administradores');

function firstError(results) {
  return results.find(result => result?.error)?.error || null;
}

export function AppProvider({ children }) {
  const { role: authenticatedRole, profile } = useAuth();
  const profileId = profile?.id;
  const [grades, setGrades] = useState([]);
  const [salones, setSalones] = useState([]);
  const [grados, setGrados] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [guardians, setGuardians] = useState([]);
  const [students, setStudents] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [rawHorarios, setRawHorarios] = useState(() => loadLocalMasterSchedule());
  const rawHorariosRef = useRef(rawHorarios);
  useEffect(() => {
    rawHorariosRef.current = rawHorarios;
  }, [rawHorarios]);
  const [tasks, setTasks] = useState([]);
  const [teacherAssignments, setTeacherAssignments] = useState([]);
  const [inAppAlerts, setInAppAlerts] = useState([]);
  const [appeals, setAppeals] = useState(() => loadLocalAppeals());
  const [activeDeepLink, setActiveDeepLink] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [attendances, setAttendances] = useState([]);
  const [activeTeacherId, setActiveTeacherId] = useState(null);
  const [activeStudentId, setActiveStudentId] = useState(null);
  const [guardianSection, setGuardianSection] = useState('grades');
  const [teacherSection, setTeacherSection] = useState(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      if (path.includes('/docente/horario')) return 'schedule';
      if (path.includes('/docente/notas-apeladas')) return 'appeals';
      if (path.includes('/docente/clases')) return 'classes';
    }
    return 'classes';
  });
  const [gradingSettings, setGradingSettings] = useState({ format: 'one_five', passingValue: 3 });
  const [academicPeriods, setAcademicPeriods] = useState(() =>
    normalizeAcademicPeriods(loadLocalJson(ACADEMIC_PERIODS_STORAGE_KEY, []))
  );
  const [reportCardConfig, setReportCardConfig] = useState(() =>
    normalizeReportCardConfig(loadLocalJson(REPORT_CARD_CONFIG_STORAGE_KEY, DEFAULT_REPORT_CARD_CONFIG))
  );
  const [studentRankings, setStudentRankings] = useState({});

  const [adminSection, setAdminSection] = useState(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      if (path.includes('/admin/salones')) return 'salones';
      if (path.includes('/admin/plan-estudios') || path.includes('/admin/materias')) return 'plan-estudios';
      if (path.includes('/admin/docentes') || path.includes('/admin/profesores')) return 'docentes';
      if (path.includes('/admin/gestion-academica') || path.includes('/admin/carga-academica')) return 'gestion-academica';
      if (path.includes('/admin/horarios')) return 'horarios';
      if (path.includes('/admin/familia') || path.includes('/admin/estudiantes') || path.includes('/admin/acudientes')) return 'familia';
      if (path.includes('/admin/boletines') || path.includes('/admin/periodos')) return 'boletines';
      if (path.includes('/admin/metodologia')) return 'plan-estudios';
    }
    return 'hub';
  });

  const navigateAdmin = useCallback((section) => {
    setAdminSection(section);
    if (typeof window !== 'undefined') {
      const sectionPaths = {
        hub: '/admin',
        salones: '/admin/salones',
        'plan-estudios': '/admin/plan-estudios',
        materias: '/admin/plan-estudios',
        'gestion-academica': '/admin/gestion-academica',
        'carga-academica': '/admin/gestion-academica',
        horarios: '/admin/horarios',
        familia: '/admin/familia',
        boletines: '/admin/boletines',
        periodos: '/admin/boletines',
        docentes: '/admin/docentes',
        profesores: '/admin/docentes',
        estudiantes: '/admin/familia',
        acudientes: '/admin/familia',
        metodologia: '/admin/plan-estudios'
      };
      const target = sectionPaths[section] || '/admin';
      if (window.location.pathname !== target) {
        window.history.pushState(null, '', target);
      }
    }
  }, []);

  useEffect(() => {
    if (authenticatedRole === 'admin' && typeof window !== 'undefined') {
      const sectionPaths = {
        hub: '/admin',
        salones: '/admin/salones',
        'plan-estudios': '/admin/plan-estudios',
        materias: '/admin/plan-estudios',
        'gestion-academica': '/admin/gestion-academica',
        'carga-academica': '/admin/gestion-academica',
        horarios: '/admin/horarios',
        familia: '/admin/familia',
        boletines: '/admin/boletines',
        periodos: '/admin/boletines',
        docentes: '/admin/docentes',
        profesores: '/admin/docentes',
        estudiantes: '/admin/familia',
        acudientes: '/admin/familia',
        metodologia: '/admin/plan-estudios'
      };
      const targetPath = sectionPaths[adminSection] || '/admin';
      if (
        window.location.pathname !== targetPath &&
        (window.location.pathname.startsWith('/admin') || window.location.pathname === '/')
      ) {
        window.history.replaceState(null, '', targetPath);
      }
    }
  }, [adminSection, authenticatedRole]);

  useEffect(() => {
    const handlePopState = () => {
      if (authenticatedRole === 'admin' && typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (path.includes('/admin/salones')) setAdminSection('salones');
        else if (path.includes('/admin/plan-estudios') || path.includes('/admin/materias')) setAdminSection('plan-estudios');
        else if (path.includes('/admin/docentes') || path.includes('/admin/profesores')) setAdminSection('docentes');
        else if (path.includes('/admin/gestion-academica') || path.includes('/admin/carga-academica')) setAdminSection('gestion-academica');
        else if (path.includes('/admin/horarios')) setAdminSection('horarios');
        else if (path.includes('/admin/familia') || path.includes('/admin/estudiantes') || path.includes('/admin/acudientes')) setAdminSection('familia');
        else if (path.includes('/admin/boletines') || path.includes('/admin/periodos')) setAdminSection('boletines');
        else if (path.includes('/admin/metodologia')) setAdminSection('plan-estudios');
        else if (path === '/admin' || path === '/') setAdminSection('hub');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [authenticatedRole]);

  useEffect(() => {
    if (authenticatedRole === 'teacher' && typeof window !== 'undefined') {
      const targetPath =
        teacherSection === 'schedule'
          ? '/docente/horario'
          : teacherSection === 'appeals'
            ? '/docente/notas-apeladas'
            : '/docente/clases';
      if (window.location.pathname !== targetPath && (window.location.pathname.startsWith('/docente/') || window.location.pathname === '/')) {
        window.history.replaceState(null, '', targetPath);
      }
    }
  }, [teacherSection, authenticatedRole]);

  const isMountedRef = useRef(true);
  const loadRequestRef = useRef(0);
  const tasksRef = useRef(tasks);
  const studentsRef = useRef(students);
  const subjectsRef = useRef(subjects);
  const gradesRef = useRef(grades);
  const teachersRef = useRef(teachers);
  const appealsRef = useRef(appeals);
  const profilesRef = useRef([]);
  const assignmentsRef = useRef([]);
  const realtimeDebounceTimerRef = useRef(null);
  const pushHandlersRef = useRef({ onForeground: null, onTap: null });
  const pendingGradeWritesRef = useRef(new Map());
  const gradeWriteChainRef = useRef(new Map());

  useEffect(() => {
    appealsRef.current = appeals;
    saveLocalAppeals(appeals);
  }, [appeals]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);
  useEffect(() => {
    studentsRef.current = students;
  }, [students]);
  useEffect(() => {
    subjectsRef.current = subjects;
  }, [subjects]);
  useEffect(() => {
    gradesRef.current = grades;
  }, [grades]);
  useEffect(() => {
    teachersRef.current = teachers;
  }, [teachers]);

  const applyRemoteReportCardRow = useCallback((remoteRow) => {
    if (!remoteRow || typeof remoteRow !== 'object') return;
    const localSavedCfg = loadLocalJson(REPORT_CARD_CONFIG_STORAGE_KEY, {});
    const nextCfg = mergeRemoteReportCardConfig(localSavedCfg, remoteRow);
    saveLocalJson(REPORT_CARD_CONFIG_STORAGE_KEY, nextCfg);
    setReportCardConfig(prev => {
      if (prev && JSON.stringify(prev) === JSON.stringify(nextCfg)) {
        return prev;
      }
      return nextCfg;
    });
  }, []);

  const syncReportCardConfigFromRemote = useCallback(async () => {
    if (!supabase || !isMountedRef.current) return;
    try {
      const { data, error } = await supabase
        .from('configuracion_boletin')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (!error && data && isMountedRef.current) {
        applyRemoteReportCardRow(data);
      }
    } catch {
      // ignore transient network errors on background sync
    }
  }, [applyRemoteReportCardRow]);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    // Solo la petición más reciente puede escribir estado: evita que una recarga lenta
    // (p. ej. disparada por una mutación anterior) sobrescriba datos más nuevos.
    const requestId = ++loadRequestRef.current;
    const isStale = () => !isMountedRef.current || requestId !== loadRequestRef.current;
    setIsLoading(true);
    setLoadError('');
    try {
      const results = await Promise.all([
        supabase.from('salones').select('*').order('name'),
        supabase.from('grados').select('*').order('numeric_level'),
        supabase.from('cursos').select('*, grados(*), salones(*)').order('section'),
        supabase.from('asignaturas').select('*').order('name'),
        supabase.from('perfiles').select('*').order('full_name'),
        supabase.from('estudiantes').select('*').order('full_name'),
        supabase.from('asignaciones_docentes').select('*'),
        supabase.from('horarios').select('*').order('day_of_week').order('start_time'),
        supabase.from('tareas').select('*').order('assigned_at', { ascending: false }),
        supabase.from('calificaciones').select('*'),
        authenticatedRole === 'admin'
          ? Promise.resolve({ data: [] })
          : supabase.from('notificaciones').select('*').order('created_at', { ascending: false }),
        supabase.from('perfiles_administradores').select('*'),
        supabase.from('perfiles_profesores').select('*'),
        supabase.from('perfiles_acudientes').select('*'),
        supabase.from('configuracion_calificaciones').select('*').eq('id', true).maybeSingle(),
        supabase.from('asistencias').select('*').order('date', { ascending: false }),
        supabase.from('profesor_materias').select('*').then(res => (res.error ? { data: [] } : res)).catch(() => ({ data: [] })),
        // Apelaciones en el mismo lote paralelo (antes era una consulta en cascada posterior)
        fetchAppealsFromSupabase(supabase),
        supabase
          .from('periodos_academicos')
          .select('*')
          .order('academic_year', { ascending: false })
          .order('period_number')
          .then(res => (res.error ? { data: null } : res))
          .catch(() => ({ data: null })),
        supabase
          .from('configuracion_boletin')
          .select('*')
          .eq('id', 1)
          .maybeSingle()
          .then(res => (res.error ? { data: null } : res))
          .catch(() => ({ data: null }))
      ]);
      if (isStale()) return;
      const failed = firstError(results.slice(0, 16));
      if (failed) {
        setLoadError(failed.message);
        return;
      }

      const [
        salonResult,
        gradoResult,
        courseResult,
        subjectResult,
        profileResult,
        studentResult,
        assignmentResult,
        scheduleResult,
        taskResult,
        gradeResult,
        notificationResult,
        adminRoleResult,
        teacherRoleResult,
        guardianRoleResult,
        gradingResult,
        attendanceResult,
        teacherSubjectsResult,
        remoteAppeals,
        periodsResult,
        reportConfigResult
      ] = results;

      profilesRef.current = profileResult.data || [];
      assignmentsRef.current = assignmentResult.data || [];

      if (Array.isArray(periodsResult?.data) && periodsResult.data.length > 0) {
        const latestYear = Math.max(...periodsResult.data.map(p => Number(p.academic_year) || new Date().getFullYear()));
        const yearRows = periodsResult.data.filter(p => Number(p.academic_year) === latestYear);
        const normalizedPeriods = normalizeAcademicPeriods(yearRows, latestYear);
        setAcademicPeriods(normalizedPeriods);
        saveLocalJson(ACADEMIC_PERIODS_STORAGE_KEY, normalizedPeriods);
      }

      if (reportConfigResult?.data) {
        applyRemoteReportCardRow(reportConfigResult.data);
      }

      // Unificar apelaciones (remotas de Supabase + locales optimistas) por tarea:estudiante
      const loadedAppeals = mergeAppeals(loadLocalAppeals(), remoteAppeals);
      setAppeals(loadedAppeals);

      const data = buildAppData({
        salones: salonResult.data,
        grados: gradoResult.data,
        cursos: courseResult.data,
        asignaturas: subjectResult.data,
        perfiles: profileResult.data,
        estudiantes: studentResult.data,
        asignaciones: assignmentResult.data,
        horarios: scheduleResult.data,
        tareas: taskResult.data,
        calificaciones: gradeResult.data,
        notificaciones: notificationResult.data,
        administradores: adminRoleResult.data,
        profesores: teacherRoleResult.data,
        acudientes: guardianRoleResult.data,
        configuracionCalificaciones: gradingResult.data,
        asistencias: attendanceResult.data,
        profesorMaterias: teacherSubjectsResult?.data || [],
        appeals: loadedAppeals
      }, {
        readAlertIds: getReadAlertIds(),
        role: authenticatedRole,
        weeklyHoursByKey: loadLocalJson(WEEKLY_HOURS_STORAGE_KEY, {})
      });

      setSalones(data.salones);
      setGrados(data.grados);
      setGrades(data.grades);
      setSubjects(data.subjects);
      setTeachers(data.teachers);
      setGuardians(data.guardians);
      if (data.gradingSettings) setGradingSettings(data.gradingSettings);
      setStudents(data.students);
      setAttendances(data.attendances);
      setTeacherAssignments(data.teacherAssignments);
      setSchedule(data.schedule);
      const localMaster = loadLocalMasterSchedule();
      const unifiedHorarios = mergeMasterSchedule(scheduleResult.data || [], localMaster, data.grades);
      saveLocalMasterSchedule(unifiedHorarios);
      setRawHorarios(unifiedHorarios);
      setTasks(data.tasks);
      setInAppAlerts(data.alerts);
      if (shouldPromptNotificationPermissionForRole(authenticatedRole)) {
        seedExistingAlertsAsShown(data.alerts);
      }
      setActiveTeacherId(current => current || (authenticatedRole === 'teacher' ? profileId : data.teachers[0]?.id));
      setActiveStudentId(current => current || (authenticatedRole === 'guardian' ? data.students[0]?.id : null));
      setIsReady(true);

      // Secuencia de bienvenida en el primer inicio de sesión en Android:
      // 1. Pregunta de activación de huella dactilar (si entró con contraseña válida)
      // 2. Permisos de notificaciones (exclusivamente para Docente y Acudiente)
      (async () => {
        try {
          const pendingBio = consumePendingBiometricCredentials();
          if (pendingBio) {
            const bioStatus = await checkBiometricStatus();
            if (shouldOfferBiometricEnrollment(bioStatus)) {
              const askBio = await Swal.fire({
                title: '¿Activar ingreso con huella dactilar?',
                html: `
                  <div style="display:flex;justify-content:center;margin:0.25rem 0 1rem 0;">
                    <div style="width:3.5rem;height:3.5rem;border-radius:1rem;background:#f5f3ff;border:1px solid #ddd6fe;display:flex;align-items:center;justify-content:center;color:#6d28d9;">
                      <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></svg>
                    </div>
                  </div>
                  <p style="margin:0;color:#475569;font-size:0.875rem;line-height:1.55;">
                    La próxima vez podrás iniciar sesión automáticamente solo poniendo tu huella, sin escribir la contraseña.
                  </p>
                `,
                showCancelButton: true,
                confirmButtonText: 'Activar huella',
                cancelButtonText: 'Ahora no'
              });

              if (askBio.isConfirmed) {
                const bioResult = await verifyAndSaveBiometricCredentials(pendingBio, {
                  title: 'Confirmar tu huella',
                  subtitle: 'Verifica que eres el dueño de este celular para activar el ingreso biométrico'
                });

                if (bioResult.activated) {
                  await Swal.fire({
                    title: '¡Huella dactilar activada!',
                    text: 'La próxima vez podrás iniciar sesión automáticamente usando tu huella.',
                    icon: 'success',
                    timer: 2400,
                    showConfirmButton: false
                  });
                } else if (!bioResult.cancelled) {
                  await Swal.fire({
                    title: 'Huella no verificada',
                    text: bioResult.lockedOut
                      ? 'Se superaron los intentos permitidos. El ingreso con huella no fue activado.'
                      : 'No pudimos confirmar tu huella dactilar, por lo que el ingreso biométrico no fue activado.',
                    icon: 'warning',
                    confirmButtonText: 'Entendido'
                  });
                }
              } else if (askBio.dismiss === Swal.DismissReason.cancel) {
                setDeclinedBiometricPrompt(true);
              }
            }
          }

          if (shouldPromptNotificationPermissionForRole(authenticatedRole)) {
            await requestMobileNotificationPermission({
              role: authenticatedRole,
              userId: profileId,
              onShowContextModal: () =>
                Swal.fire({
                  title: 'Mantente al día con el colegio',
                  html: `
                    <div style="display:flex;justify-content:center;margin:0.25rem 0 1rem 0;">
                      <div style="width:3.5rem;height:3.5rem;border-radius:1rem;background:#f5f3ff;border:1px solid #ddd6fe;display:flex;align-items:center;justify-content:center;color:#6d28d9;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg>
                      </div>
                    </div>
                    <p style="margin:0;color:#475569;font-size:0.875rem;line-height:1.55;">
                      Activa las notificaciones para recibir alertas al instante sobre nuevas calificaciones, tareas, asistencias y novedades escolares.
                    </p>
                  `,
                  confirmButtonText: 'Permitir notificaciones'
                })
            });

            await initializePushNotifications({
              role: authenticatedRole,
              supabaseClient: supabase,
              onForegroundNotification: () => pushHandlersRef.current.onForeground?.(),
              onNotificationTap: (alert) => pushHandlersRef.current.onTap?.(alert)
            });
          }
        } catch (err) {
          console.warn('Error en flujo de bienvenida móvil:', err);
        }
      })();
    } catch (error) {
      if (!isStale()) setLoadError(error?.message || 'Error de conexión al cargar la información.');
    } finally {
      if (!isStale()) setIsLoading(false);
    }
  }, [authenticatedRole, profileId, applyRemoteReportCardRow]);

  useEffect(() => {
    isMountedRef.current = true;
    // Sincronización con un sistema externo (Supabase): la carga es asíncrona por diseño.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData]);

  const refreshAlerts = useCallback(async () => {
    if (!supabase || authenticatedRole === 'admin') {
      if (isMountedRef.current && authenticatedRole === 'admin') {
        setInAppAlerts([]);
      }
      return;
    }
    const { data, error } = await supabase.from('notificaciones').select('*').order('created_at', { ascending: false });
    if (error) {
      console.warn('No se pudieron recargar las notificaciones:', error.message);
      return;
    }
    if (isMountedRef.current) {
      const alerts = buildAlertsList({
        rawNotifications: data || [],
        tasks: tasksRef.current,
        students: studentsRef.current,
        subjects: subjectsRef.current,
        readAlertIds: getReadAlertIds()
      });
      setInAppAlerts(alerts);
    }
  }, [authenticatedRole]);

  // Recarga ligera y reactiva de datos académicos sin alterar isLoading ni provocar parpadeos
  const reloadAcademicData = useCallback(async () => {
    if (!supabase || !isMountedRef.current) return;
    try {
      const [taskRes, gradeRes, notifRes, attRes, remoteAppeals, periodsRes, reportCfgRes] = await Promise.all([
        supabase.from('tareas').select('*').order('assigned_at', { ascending: false }),
        supabase.from('calificaciones').select('*'),
        authenticatedRole === 'admin'
          ? Promise.resolve({ data: [] })
          : supabase.from('notificaciones').select('*').order('created_at', { ascending: false }),
        supabase.from('asistencias').select('*').order('date', { ascending: false }),
        fetchAppealsFromSupabase(supabase),
        supabase
          .from('periodos_academicos')
          .select('*')
          .order('academic_year', { ascending: false })
          .order('period_number')
          .then(res => (res.error ? { data: null } : res))
          .catch(() => ({ data: null })),
        supabase
          .from('configuracion_boletin')
          .select('*')
          .eq('id', 1)
          .maybeSingle()
          .then(res => (res.error ? { data: null } : res))
          .catch(() => ({ data: null }))
      ]);

      if (!isMountedRef.current) return;

      if (Array.isArray(periodsRes?.data) && periodsRes.data.length > 0) {
        const latestYear = Math.max(...periodsRes.data.map(p => Number(p.academic_year) || new Date().getFullYear()));
        const yearRows = periodsRes.data.filter(p => Number(p.academic_year) === latestYear);
        const normalizedPeriods = normalizeAcademicPeriods(yearRows, latestYear);
        setAcademicPeriods(normalizedPeriods);
        saveLocalJson(ACADEMIC_PERIODS_STORAGE_KEY, normalizedPeriods);
      }

      if (reportCfgRes?.data) {
        applyRemoteReportCardRow(reportCfgRes.data);
      }

      const loadedAppeals = mergeAppeals(loadLocalAppeals(), remoteAppeals);
      setAppeals(loadedAppeals);
      appealsRef.current = loadedAppeals;

      if (!taskRes.error && !gradeRes.error && taskRes.data) {
        const lookups = createTaskLookups({
          grades: gradesRef.current,
          subjects: subjectsRef.current,
          teachers: teachersRef.current,
          profiles: profilesRef.current,
          assignments: assignmentsRef.current,
          gradeRows: gradeRes.data || [],
          appeals: loadedAppeals
        });

        const mappedTasks = taskRes.data.map(task => mapTask(task, lookups));
        setTasks(mappedTasks);
        tasksRef.current = mappedTasks;

        if (!notifRes.error) {
          const alerts = authenticatedRole === 'admin'
            ? []
            : buildAlertsList({
              rawNotifications: notifRes.data || [],
              tasks: mappedTasks,
              students: studentsRef.current,
              subjects: subjectsRef.current,
              readAlertIds: getReadAlertIds()
            });
          setInAppAlerts(alerts);
          dispatchNewMobileNotifications({
            alerts,
            role: authenticatedRole,
            profileId,
            studentIds: (studentsRef.current || []).map(s => s.id)
          });
        }
      }

      if (!attRes.error && attRes.data) {
        setAttendances(attRes.data);
      }
    } catch (err) {
      console.warn('Error en sincronización académica en tiempo real:', err);
    }
  }, [authenticatedRole, profileId, applyRemoteReportCardRow]);

  // Debounce para mitigar ráfagas de eventos Postgres (ej. guardado de notas en lote)
  const triggerDebouncedReload = useCallback(() => {
    if (realtimeDebounceTimerRef.current) {
      clearTimeout(realtimeDebounceTimerRef.current);
    }
    realtimeDebounceTimerRef.current = setTimeout(() => {
      reloadAcademicData();
    }, 200);
  }, [reloadAcademicData]);

  // Sincronización instantánea entre pestañas abiertas en el mismo navegador
  const broadcastChange = useCallback((action) => {
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const bc = new BroadcastChannel('project-nataly-sync');
        bc.postMessage({ type: 'ACADEMIC_DATA_CHANGED', action, timestamp: Date.now() });
        bc.close();
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let bc;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('project-nataly-sync');
        bc.onmessage = (event) => {
          if (event.data?.type === 'ACADEMIC_DATA_CHANGED') {
            if (event.data.action === 'REPORT_CARD_CONFIG_UPDATED') {
              setReportCardConfig(
                normalizeReportCardConfig(
                  loadLocalJson(REPORT_CARD_CONFIG_STORAGE_KEY, DEFAULT_REPORT_CARD_CONFIG)
                )
              );
            } else if (event.data.action === 'ACADEMIC_PERIODS_UPDATED') {
              setAcademicPeriods(
                normalizeAcademicPeriods(loadLocalJson(ACADEMIC_PERIODS_STORAGE_KEY, []))
              );
            }
            triggerDebouncedReload();
          }
        };
      }
    } catch {
      // ignore
    }
    return () => {
      if (bc) bc.close();
    };
  }, [triggerDebouncedReload]);

  useEffect(() => {
    if (!supabase || authenticatedRole === 'admin') return;

    // Sincronización en tiempo real vía Realtime Channel
    const channel = supabase
      .channel('notificaciones-realtime-channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notificaciones' }, () => {
        triggerDebouncedReload();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tareas' }, () => {
        triggerDebouncedReload();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'asistencias' }, () => {
        triggerDebouncedReload();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calificaciones' }, () => {
        triggerDebouncedReload();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'apelaciones_calificaciones' }, () => {
        triggerDebouncedReload();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'perfiles' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estudiantes' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'horarios' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'asignaciones_docentes' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cursos' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'configuracion_calificaciones' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'configuracion_boletin' }, (payload) => {
        if (payload?.new && Object.keys(payload.new).length > 0) {
          applyRemoteReportCardRow(payload.new);
        }
        syncReportCardConfigFromRemote();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'periodos_academicos' }, () => {
        triggerDebouncedReload();
      })
      .subscribe();

    // Sondeo ligero dedicado a configuracion_boletin para reflejar cierre o cambio de período
    // en pocos segundos dentro de Android incluso si el WebSocket se suspende.
    const reportCardSyncInterval = authenticatedRole === 'guardian'
      ? setInterval(() => {
        if (document.visibilityState === 'visible') {
          syncReportCardConfigFromRemote();
        }
      }, 8000)
      : null;

    // Sondeo de respaldo (Realtime ya cubre los cambios): cada 60s y solo con la pestaña visible
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        triggerDebouncedReload();
      }
    }, 60000);

    const onWindowFocus = () => {
      syncReportCardConfigFromRemote();
      triggerDebouncedReload();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncReportCardConfigFromRemote();
        triggerDebouncedReload();
      }
    };
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('online', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      supabase.removeChannel(channel);
      if (reportCardSyncInterval) clearInterval(reportCardSyncInterval);
      clearInterval(interval);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('online', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [triggerDebouncedReload, loadData, authenticatedRole, applyRemoteReportCardRow, syncReportCardConfigFromRemote]);

  // ---------------------------------------------------------------------------
  // Calificaciones: actualización optimista + escritura con debounce y serializada
  // ---------------------------------------------------------------------------
  const writeGrade = useCallback(async (taskId, studentId, payload) => {
    // Lee el estado más reciente (no el de un closure viejo) para no pisar campos.
    const existing = tasksRef.current.find(task => task.id === taskId)?.studentGrades?.[studentId] || {};
    const merged = { ...existing, ...payload };
    const { data, error } = await supabase.from('calificaciones').upsert({
      assignment_id: taskId,
      student_id: studentId,
      score: merged.score ?? null,
      teacher_note: merged.teacherNote ?? ''
    }, { onConflict: 'assignment_id,student_id' }).select().single();
    if (error) throw error;
    return data;
  }, []);

  /** Persiste de inmediato los cambios pendientes de una calificación y espera escrituras en curso. */
  const flushGradeWrite = useCallback((taskId, studentId) => {
    const key = gradeKey(taskId, studentId);
    const pending = pendingGradeWritesRef.current.get(key);
    const previous = gradeWriteChainRef.current.get(key) || Promise.resolve();
    if (!pending) return previous;

    pendingGradeWritesRef.current.delete(key);
    clearTimeout(pending.timer);
    // Encadenar garantiza que las escrituras de una misma calificación lleguen en orden.
    const write = previous.catch(() => undefined).then(() => writeGrade(taskId, studentId, pending.payload));
    gradeWriteChainRef.current.set(key, write);
    write.then(pending.resolve, pending.reject);
    write
      .finally(() => {
        if (gradeWriteChainRef.current.get(key) === write) gradeWriteChainRef.current.delete(key);
      })
      .catch(() => undefined);
    return write;
  }, [writeGrade]);

  const updateStudentGrade = useCallback((taskId, studentId, gradePayload) => {
    setTasks(current => current.map(task => task.id !== taskId ? task : {
      ...task,
      studentGrades: { ...task.studentGrades, [studentId]: { ...(task.studentGrades?.[studentId] || {}), ...gradePayload } }
    }));

    const key = gradeKey(taskId, studentId);
    let pending = pendingGradeWritesRef.current.get(key);
    if (!pending) {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      // Evita "unhandled rejection" si nadie espera el resultado; quien lo espere sigue recibiendo el error.
      promise.catch(() => undefined);
      pending = { taskId, studentId, payload: {}, promise, resolve, reject, timer: null };
      pendingGradeWritesRef.current.set(key, pending);
    }
    pending.payload = { ...pending.payload, ...gradePayload };
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => flushGradeWrite(taskId, studentId), GRADE_SAVE_DEBOUNCE_MS);
    return pending.promise;
  }, [flushGradeWrite]);

  useEffect(() => {
    const pendingWrites = pendingGradeWritesRef.current;
    return () => {
      isMountedRef.current = false;
      // No perder ediciones pendientes al desmontar.
      for (const pending of [...pendingWrites.values()]) flushGradeWrite(pending.taskId, pending.studentId);
    };
  }, [flushGradeWrite]);

  const activeTeacher = useMemo(() => teachers.find(item => item.id === activeTeacherId) || teachers[0] || null, [teachers, activeTeacherId]);
  const activeStudent = useMemo(() => students.find(item => item.id === activeStudentId) || students[0] || null, [students, activeStudentId]);
  const teacherClassesMap = useMemo(() => {
    const gradesById = indexBy(grades);
    const subjectsById = indexBy(subjects);
    const studentsPerCourse = countBy(students, student => student.gradeId);
    const result = {};
    for (const assignment of teacherAssignments) {
      const course = gradesById.get(assignment.class_group_id);
      const subject = subjectsById.get(assignment.subject_id);
      if (!course || !subject) continue;
      const classItem = {
        id: `${subject.id}-${course.id}`,
        subjectId: subject.id,
        gradeId: course.id,
        gradeNum: course.gradeNum,
        section: course.section,
        subjectName: subject.name,
        gradeName: course.name,
        salon: course.salon,
        studentsCount: studentsPerCourse.get(course.id) || 0,
        days: []
      };
      if (!result[assignment.teacher_id]) result[assignment.teacher_id] = [];
      result[assignment.teacher_id].push(classItem);
    }
    return result;
  }, [teacherAssignments, grades, subjects, students]);
  const unreadAlertsForActiveStudent = useMemo(() => {
    if (authenticatedRole === 'admin') return 0;
    return inAppAlerts.filter(alert => {
      if (alert.read) return false;
      if (authenticatedRole === 'guardian') {
        if (alert.studentId && activeStudentId && alert.studentId !== activeStudentId) {
          return false;
        }
      }
      if (authenticatedRole === 'teacher') {
        if (alert.isVirtual) return false;
        if (alert.recipientId && activeTeacherId && alert.recipientId !== activeTeacherId) {
          return false;
        }
      }
      return true;
    }).length;
  }, [inAppAlerts, authenticatedRole, activeStudentId, activeTeacherId]);

  const markAlertAsRead = useCallback(async alertId => {
    if (!alertId) return;
    saveReadAlertId(alertId);
    setInAppAlerts(current => current.map(item => item.id === alertId ? { ...item, read: true } : item));

    if (!String(alertId).startsWith('task-virtual-') && supabase) {
      try {
        await supabase.from('notificaciones').update({ is_read: true }).eq('id', alertId);
      } catch (err) {
        console.warn('Error al marcar notificación leída en BD:', err);
      }
    }
  }, []);

  const markAllAlertsAsRead = useCallback(async () => {
    const alertsToMark = inAppAlerts.filter(alert => {
      if (alert.read) return false;
      if (authenticatedRole === 'guardian') {
        if (alert.studentId && activeStudentId && alert.studentId !== activeStudentId) {
          return false;
        }
      }
      if (authenticatedRole === 'teacher') {
        if (alert.isVirtual) return false;
        if (alert.recipientId && activeTeacherId && alert.recipientId !== activeTeacherId) {
          return false;
        }
      }
      return true;
    });

    const alertIds = alertsToMark.map(a => a.id);
    if (!alertIds.length) return;

    saveMultipleReadAlertIds(alertIds);
    setInAppAlerts(current => current.map(item => alertIds.includes(item.id) ? { ...item, read: true } : item));

    if (supabase) {
      try {
        const dbIds = alertIds.filter(id => !String(id).startsWith('task-virtual-'));
        if (dbIds.length > 0) {
          await supabase.from('notificaciones').update({ is_read: true }).in('id', dbIds);
        }
      } catch (err) {
        console.warn('Error al marcar todas las notificaciones como leídas en BD:', err);
      }
    }
  }, [inAppAlerts, authenticatedRole, activeStudentId, activeTeacherId]);

  const createTask = async newTaskData => {
    const { data, error } = await supabase.from('tareas').insert({
      title: newTaskData.title,
      description: newTaskData.description || '',
      subject_id: newTaskData.subjectId,
      class_group_id: newTaskData.gradeId,
      teacher_id: activeTeacherId || profileId,
      due_date: newTaskData.dueDate,
      status: 'pending'
    }).select().single();
    if (error) throw error;
    const mapped = mapTask(data, createTaskLookups({
      grades: gradesRef.current,
      subjects: subjectsRef.current,
      teachers: teachersRef.current,
      profiles: profilesRef.current,
      assignments: assignmentsRef.current
    }));
    setTasks(current => [mapped, ...current]);
    broadcastChange('TASK_CREATED');
    await refreshAlerts();
    return mapped;
  };

  const saveGradesBatch = async (taskId, recordsMap) => {
    const task = tasksRef.current.find(t => t.id === taskId);
    if (!task) throw new Error('Tarea no encontrada');

    const entries = Object.entries(recordsMap || {});
    if (entries.length === 0) return [];

    const nowIso = new Date().toISOString();
    const upsertRows = entries.map(([studentId, data]) => {
      const scoreNum = data.score !== null && data.score !== undefined && data.score !== '' ? Number(data.score) : null;
      return {
        assignment_id: taskId,
        student_id: studentId,
        score: isNaN(scoreNum) ? null : scoreNum,
        letter_grade: data.letterGrade || (typeof data.score === 'string' && ['A', 'B', 'C', 'D', 'F'].includes(data.score.toUpperCase()) ? data.score.toUpperCase() : null),
        teacher_note: data.teacherNote || '',
        is_notified: true,
        notified_at: nowIso,
        is_read: false
      };
    });

    const { data: savedData, error } = await supabase
      .from('calificaciones')
      .upsert(upsertRows, { onConflict: 'assignment_id,student_id' })
      .select();

    if (error) throw error;

    if (supabase) {
      try {
        await supabase.from('tareas').update({ status: 'notified' }).eq('id', taskId);
      } catch (e) {
        console.warn('Aviso al actualizar status de tarea:', e);
      }
    }

    // Actualizar estado local de la tarea
    setTasks(current => current.map(t => {
      if (t.id !== taskId) return t;
      const updatedGrades = { ...t.studentGrades };
      entries.forEach(([studentId, data]) => {
        const scoreNum = data.score !== null && data.score !== undefined && data.score !== '' ? Number(data.score) : null;
        updatedGrades[studentId] = {
          ...(updatedGrades[studentId] || {}),
          score: isNaN(scoreNum) ? null : scoreNum,
          letterGrade: data.letterGrade || (typeof data.score === 'string' && ['A', 'B', 'C', 'D', 'F'].includes(data.score.toUpperCase()) ? data.score.toUpperCase() : null),
          teacherNote: data.teacherNote || '',
          isNotified: true,
          notifiedAt: nowIso
        };
      });
      return { ...t, status: 'Calificada y Notificada', studentGrades: updatedGrades };
    }));

    broadcastChange('GRADES_SAVED');

    // Disparar notificaciones a estudiante y acudiente solo si no fueron creadas por el trigger de BD
    const notifRows = [];
    for (const [studentId, data] of entries) {
      if (data.score === null || data.score === undefined || data.score === '') continue;
      const student = studentsRef.current.find(s => s.id === studentId);
      if (!student || !student.guardianId) continue;

      const formattedScore = formatInstitutionalGrade(
        data.score,
        gradingSettings,
        data.letterGrade
      );
      const scaleSuffix =
        gradingSettings?.format === 'a_f'
          ? ''
          : ` ${getInstitutionalScaleLabel(gradingSettings, 'slash')}`;
      const studentFirst = student.name.split(' ')[0];
      const noteSuffix = data.teacherNote?.trim() ? ` Observación del docente: "${data.teacherNote.trim()}".` : '';

      notifRows.push({
        recipient_id: student.guardianId,
        student_id: studentId,
        assignment_id: taskId,
        title: `Nueva Calificación: ${task.subjectName}`,
        message: `El docente ha calificado la actividad "${task.title}" de ${studentFirst}. Nota obtenida: ${formattedScore}${scaleSuffix}.${noteSuffix}`,
        is_read: false
      });
    }

    if (notifRows.length > 0 && supabase) {
      try {
        // Verificar si el trigger de BD ya insertó notificaciones recientes para esta asignación
        const { data: existingNotifs } = await supabase
          .from('notificaciones')
          .select('student_id')
          .eq('assignment_id', taskId)
          .gte('created_at', new Date(Date.now() - 30000).toISOString());

        const existingStudentIds = new Set((existingNotifs || []).map(n => n.student_id));
        const missingRows = notifRows.filter(r => !existingStudentIds.has(r.student_id));

        if (missingRows.length > 0) {
          await supabase.from('notificaciones').insert(missingRows);
        }
      } catch (err) {
        console.warn('Advertencia al verificar/insertar notificaciones de calificaciones:', err);
      }
    }

    await refreshAlerts();
    return savedData;
  };

  const submitGradeAppeal = useCallback(async ({ taskId, studentId, reason }) => {
    if (!reason || !reason.trim()) {
      throw new Error('El motivo del desacuerdo es obligatorio.');
    }
    const student = studentsRef.current.find(s => s.id === studentId);
    const task = tasksRef.current.find(t => t.id === taskId);
    if (!task) throw new Error('Actividad no encontrada.');

    // Verificar si ya existe una apelación previa registrada
    const existingAppeal = appealsRef.current.find(a =>
      (a.taskId === taskId || a.assignment_id === taskId) &&
      (a.studentId === studentId || a.student_id === studentId)
    ) || task.studentGrades?.[studentId]?.appeal;

    if (existingAppeal) {
      throw new Error('Esta actividad ya cuenta con una solicitud de revisión registrada previamente. Solo se permite una revisión por actividad.');
    }

    const appealId = `appeal-${taskId}-${studentId}`;
    const newAppeal = normalizeAppeal({
      id: appealId,
      nota_id: `${taskId}:${studentId}`,
      assignment_id: taskId,
      student_id: studentId,
      guardian_id: (authenticatedRole === 'guardian' && profileId) ? profileId : (student?.guardianId || profileId),
      teacher_id: task.teacherId,
      subject_id: task.subjectId,
      class_group_id: task.gradeId,
      motivo_acudiente: reason.trim(),
      estado: APPEAL_STATUS.EN_REVISION,
      status: APPEAL_STATUS.EN_REVISION,
      respuesta_docente: '',
      teacher_response: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    // 1. Actualizar estado de apelaciones localmente
    setAppeals(current => {
      const next = current.filter(a => a.id !== appealId && a.nota_id !== newAppeal.nota_id);
      const updated = [newAppeal, ...next];
      saveLocalAppeals(updated);
      return updated;
    });

    // 2. Actualizar estado de tareas localmente
    setTasks(current => current.map(t => {
      if (t.id !== taskId) return t;
      const currentGrade = t.studentGrades?.[studentId] || {};
      return {
        ...t,
        studentGrades: {
          ...t.studentGrades,
          [studentId]: {
            ...currentGrade,
            appealStatus: APPEAL_STATUS.EN_REVISION,
            appeal: newAppeal
          }
        }
      };
    }));

    // 3. Persistir en Supabase (si está configurado)
    if (supabase) {
      persistAppealToSupabase(supabase, newAppeal).then(persisted => {
        if (persisted && persisted.id && persisted.id !== appealId) {
          setAppeals(current => {
            const next = current.map(a =>
              (a.id === appealId || a.nota_id === newAppeal.nota_id) ? { ...a, id: persisted.id } : a
            );
            saveLocalAppeals(next);
            return next;
          });
        }
      }).catch(err => {
        console.warn('Aviso al guardar apelación en Supabase:', err);
      });
    }

    // 4. Despachar notificación al docente titular
    const studentFirst = student ? student.name.split(' ')[0] : 'Estudiante';
    const notifTitle = `Solicitud de Revisión: ${studentFirst} - ${task.title}`;
    const notifMessage = `El acudiente de ${student?.name || studentFirst} solicitó formalmente la revisión de la nota en "${task.title}" (${task.subjectName}). Motivo: "${reason.trim()}".`;

    const notifId = crypto.randomUUID();
    const notificationPayload = {
      id: notifId,
      recipient_id: task.teacherId,
      student_id: studentId,
      assignment_id: taskId,
      title: notifTitle,
      message: notifMessage,
      is_read: false
    };

    const createdAlert = {
      id: notifId,
      title: notifTitle,
      message: notifMessage,
      taskId,
      studentId,
      recipientId: task.teacherId,
      timestamp: new Date().toISOString(),
      read: false,
      isVirtual: false,
      tipo: 'APELACION_NOTA',
      referencia_id: newAppeal.id,
      metadata: {
        tipo: 'APELACION_NOTA',
        referencia_id: newAppeal.id,
        taskId,
        studentId
      }
    };

    if (supabase && task.teacherId) {
      try {
        const { error: notifErr } = await supabase.from('notificaciones').insert(notificationPayload);
        if (notifErr) {
          console.warn('Aviso al insertar notificación de apelación en BD:', notifErr.message);
        }
      } catch (err) {
        console.warn('Advertencia al insertar notificación en BD:', err);
      }
    }

    setInAppAlerts(current => [createdAlert, ...current]);

    broadcastChange('GRADE_APPEAL');
    await refreshAlerts();
    return newAppeal;
  }, [authenticatedRole, profileId, refreshAlerts, broadcastChange]);

  const resolveGradeAppeal = useCallback(async ({ appealId, taskId, studentId, decision, respuestaDocente }) => {
    const existingAppeal = appealsRef.current.find(
      a => a.id === appealId || (a.taskId === taskId && a.studentId === studentId) || (a.assignment_id === taskId && a.student_id === studentId)
    );
    const effectiveTaskId = taskId || existingAppeal?.assignment_id || existingAppeal?.taskId;
    const effectiveStudentId = studentId || existingAppeal?.student_id || existingAppeal?.studentId;

    const student = studentsRef.current.find(s => s.id === effectiveStudentId);
    const task = tasksRef.current.find(t => t.id === effectiveTaskId);

    let newStatus;
    if (decision === 'ACCEPT') {
      newStatus = APPEAL_STATUS.REVISION_ACEPTADA;
    } else if (decision === 'CALIFICADA' || decision === 'RESOLVED' || decision === 'REVISION_COMPLETADA') {
      newStatus = APPEAL_STATUS.CALIFICADA;
    } else {
      newStatus = APPEAL_STATUS.REVISION_RECHAZADA;
    }

    const isAccepted = newStatus === APPEAL_STATUS.REVISION_ACEPTADA;
    const isCalificada = newStatus === APPEAL_STATUS.CALIFICADA;

    const defaultRejectMsg = 'Tras la revisión de la solicitud, la calificación se mantiene ya que refleja fielmente los criterios y el desempeño demostrado en la actividad.';
    const finalComment = newStatus === APPEAL_STATUS.CALIFICADA
      ? (respuestaDocente?.trim() || 'Calificación actualizada tras revisión en clase.')
      : (decision === 'ACCEPT'
        ? (respuestaDocente?.trim() || 'La solicitud de revisión ha sido aceptada. La calificación se revisará en la próxima clase.')
        : (respuestaDocente?.trim() || defaultRejectMsg));

    const updatedAppeal = normalizeAppeal({
      ...(existingAppeal || {}),
      id: appealId || existingAppeal?.id || `appeal-${effectiveTaskId}-${effectiveStudentId}`,
      nota_id: `${effectiveTaskId}:${effectiveStudentId}`,
      assignment_id: effectiveTaskId,
      student_id: effectiveStudentId,
      guardian_id: student?.guardianId || existingAppeal?.guardian_id,
      teacher_id: task?.teacherId || existingAppeal?.teacher_id,
      subject_id: task?.subjectId || existingAppeal?.subject_id,
      class_group_id: task?.gradeId || existingAppeal?.class_group_id,
      estado: newStatus,
      status: newStatus,
      respuesta_docente: finalComment,
      teacher_response: finalComment,
      updated_at: new Date().toISOString()
    });

    setAppeals(current => {
      const next = current.map(a => (a.id === updatedAppeal.id || a.nota_id === updatedAppeal.nota_id) ? updatedAppeal : a);
      saveLocalAppeals(next);
      return next;
    });

    setTasks(current => current.map(t => {
      if (t.id !== effectiveTaskId) return t;
      const currentGrade = t.studentGrades?.[effectiveStudentId] || {};
      return {
        ...t,
        studentGrades: {
          ...t.studentGrades,
          [effectiveStudentId]: {
            ...currentGrade,
            appealStatus: newStatus,
            appeal: updatedAppeal
          }
        }
      };
    }));

    if (supabase) {
      persistAppealToSupabase(supabase, updatedAppeal).then(persisted => {
        if (persisted && persisted.id && persisted.id !== updatedAppeal.id) {
          setAppeals(current => {
            const next = current.map(a =>
              (a.id === updatedAppeal.id || a.nota_id === updatedAppeal.nota_id) ? { ...a, id: persisted.id } : a
            );
            saveLocalAppeals(next);
            return next;
          });
        }
      }).catch(err => {
        console.warn('Aviso al persistir resolución en Supabase:', err);
      });
    }

    // Despachar notificación automática al acudiente
    const guardianId = student?.guardianId || updatedAppeal.guardian_id;
    if (guardianId) {
      const studentFirst = student ? student.name.split(' ')[0] : 'Estudiante';
      const notifTitle = isCalificada
        ? `Revisión Aceptada y Calificada: ${studentFirst} - ${task?.subjectName || 'Calificación'}`
        : isAccepted
          ? `Revisión Aceptada: ${studentFirst} - ${task?.subjectName || 'Calificación'}`
          : `Revisión Rechazada: ${studentFirst} - ${task?.subjectName || 'Calificación'}`;

      const notifId = crypto.randomUUID();
      const notifPayload = {
        id: notifId,
        recipient_id: guardianId,
        student_id: effectiveStudentId,
        assignment_id: effectiveTaskId,
        title: notifTitle,
        message: finalComment,
        is_read: false
      };

      const createdAlert = {
        id: notifId,
        title: notifTitle,
        message: finalComment,
        taskId: effectiveTaskId,
        studentId: effectiveStudentId,
        recipientId: guardianId,
        timestamp: new Date().toISOString(),
        read: false,
        isVirtual: false,
        tipo: 'RESOLUCION_APELACION',
        referencia_id: updatedAppeal.id,
        metadata: {
          tipo: 'RESOLUCION_APELACION',
          referencia_id: updatedAppeal.id,
          taskId: effectiveTaskId,
          studentId: effectiveStudentId,
          decision: newStatus
        }
      };

      if (supabase) {
        try {
          const { error: notifErr } = await supabase.from('notificaciones').insert(notifPayload);
          if (notifErr) {
            console.warn('Aviso al insertar notificación de resolución en BD:', notifErr.message);
          }
        } catch (err) {
          console.warn('Advertencia al insertar notificación de resolución en BD:', err);
        }
      }

      setInAppAlerts(current => [createdAlert, ...current]);
    }

    broadcastChange('APPEAL_RESOLVED');
    await refreshAlerts();
    return updatedAppeal;
  }, [refreshAlerts, broadcastChange]);

  const triggerDeepLink = useCallback((alert) => {
    if (!alert) return;
    if (!alert.read) {
      markAlertAsRead(alert.id);
    }
    const tipo = alert.tipo || alert.metadata?.tipo || inferNotificationType(alert);
    const taskId = alert.taskId || alert.assignment_id || alert.assignmentId || alert.metadata?.taskId;
    const studentId = alert.studentId || alert.student_id || alert.metadata?.studentId;
    const referenciaId = alert.referencia_id || alert.referenciaId || alert.metadata?.referencia_id;

    const matchingAppeal = appealsRef.current.find(
      a => a.id === referenciaId || (taskId && studentId && (a.taskId === taskId || a.assignment_id === taskId) && (a.studentId === studentId || a.student_id === studentId))
    );

    setActiveDeepLink({
      tipo: tipo || 'NOTA',
      taskId,
      studentId,
      referenciaId,
      alert,
      appeal: matchingAppeal || null
    });
  }, [markAlertAsRead]);

  const clearDeepLink = useCallback(() => {
    setActiveDeepLink(null);
  }, []);

  const handlePushNotificationTap = useCallback(
    (alert) => {
      if (!alert) return;
      if (alert.studentId && authenticatedRole === 'guardian') {
        setActiveStudentId(alert.studentId);
      }
      refreshAlerts();
      triggerDeepLink(alert);
    },
    [authenticatedRole, refreshAlerts, triggerDeepLink]
  );

  useEffect(() => {
    pushHandlersRef.current = {
      onForeground: refreshAlerts,
      onTap: handlePushNotificationTap
    };
  }, [refreshAlerts, handlePushNotificationTap]);

  useEffect(() => {
    if (!isReady || !shouldPromptNotificationPermissionForRole(authenticatedRole)) return undefined;

    let pendingTimer = null;
    const pendingPushAlert = consumePendingPushDeepLink();
    if (pendingPushAlert) {
      pendingTimer = setTimeout(() => {
        pushHandlersRef.current.onTap?.(pendingPushAlert);
      }, 0);
    }

    const handleLifecycleResume = (event) => {
      if (event?.detail?.isActive === true) {
        syncReportCardConfigFromRemote();
        triggerDebouncedReload();
        initializePushNotifications({
          role: authenticatedRole,
          supabaseClient: supabase,
          onForegroundNotification: () => pushHandlersRef.current.onForeground?.(),
          onNotificationTap: (alert) => pushHandlersRef.current.onTap?.(alert)
        });
      }
    };

    window.addEventListener(ANDROID_LIFECYCLE_EVENT, handleLifecycleResume);
    return () => {
      if (pendingTimer) clearTimeout(pendingTimer);
      window.removeEventListener(ANDROID_LIFECYCLE_EVENT, handleLifecycleResume);
    };
  }, [isReady, authenticatedRole, syncReportCardConfigFromRemote, triggerDebouncedReload]);

  const notifyGuardian = async (taskId, studentId) => {
    const student = students.find(item => item.id === studentId);
    if (!student || !tasksRef.current.some(item => item.id === taskId)) return;
    // La nota debe existir en BD antes de marcarla como notificada.
    await flushGradeWrite(taskId, studentId);
    const task = tasksRef.current.find(item => item.id === taskId);
    const grade = task?.studentGrades?.[studentId];
    if (!task || !grade) return;

    let guardianId = student.guardianId;
    if (!guardianId) {
      const { data: studentRow, error } = await supabase.from('estudiantes').select('guardian_id').eq('id', studentId).single();
      if (error) throw error;
      guardianId = studentRow?.guardian_id;
    }

    const notifiedAt = new Date().toISOString();
    const notifId = crypto.randomUUID();
    const notifPayload = {
      id: notifId,
      recipient_id: guardianId,
      student_id: studentId,
      assignment_id: taskId,
      title: `Calificación notificada para ${student.name.split(' ')[0]}`,
      message: `${task.subjectName}: calificación de ${grade.score ?? 'N/A'} en "${task.title}".`,
      is_read: false
    };

    const updateResults = await Promise.all([
      supabase.from('calificaciones').update({ is_notified: true, notified_at: notifiedAt, is_read: false }).eq('assignment_id', taskId).eq('student_id', studentId),
      supabase.from('tareas').update({ status: 'notified' }).eq('id', taskId)
    ]);
    const failed = firstError(updateResults);
    if (failed) throw failed;

    try {
      const { error: notifErr } = await supabase.from('notificaciones').insert(notifPayload);
      if (notifErr) console.warn('Aviso en BD al insertar notificación:', notifErr.message);
    } catch (notifErr) {
      console.warn('Advertencia al insertar notificación de calificación:', notifErr);
    }

    setTasks(current => current.map(item => item.id === taskId ? { ...item, status: 'Calificada y Notificada', studentGrades: { ...item.studentGrades, [studentId]: { ...item.studentGrades?.[studentId], isNotified: true, notifiedAt, isRead: false } } } : item));
    setInAppAlerts(current => [{ id: notifId, title: notifPayload.title, message: notifPayload.message, taskId, studentId, timestamp: 'Justo ahora', read: false }, ...current]);
  };

  const confirmReadNotification = async (taskId, studentId) => {
    const readAt = new Date().toISOString();
    if (supabase) {
      try {
        const { error } = await supabase.rpc('confirmar_lectura_calificacion', { p_assignment_id: taskId, p_student_id: studentId });
        if (error) console.warn('Aviso en RPC confirmar_lectura_calificacion:', error);
      } catch (err) {
        console.warn('Aviso al llamar RPC confirmar_lectura_calificacion:', err);
      }
    }

    // Actualizar estado local de la tarea
    setTasks(current => current.map(task => task.id === taskId ? {
      ...task,
      studentGrades: {
        ...task.studentGrades,
        [studentId]: { ...(task.studentGrades?.[studentId] || {}), isRead: true, readAt }
      }
    } : task));

    // Marcar como leída la notificación original que tenía el acudiente
    setInAppAlerts(current => current.map(alert => alert.taskId === taskId && alert.studentId === studentId && !String(alert.title || '').toLowerCase().includes('confirmada') ? { ...alert, read: true } : alert));

    // Generar notificación para el docente titular
    const student = studentsRef.current.find(s => s.id === studentId);
    const task = tasksRef.current.find(t => t.id === taskId);
    const teacherId = task?.teacherId;

    if (teacherId) {
      const studentFirst = student ? student.name.split(' ')[0] : 'Estudiante';
      const notifTitle = `Lectura confirmada: ${studentFirst} - ${task?.title || 'Actividad'}`;
      const notifMessage = `El acudiente de ${student?.name || studentFirst} (${student?.guardianName || 'Acudiente'}) confirmó la lectura y firma de la calificación en "${task?.title || 'la tarea'}" (${task?.subjectName || 'Asignatura'}).`;

      const notifId = crypto.randomUUID();
      const notifPayload = {
        id: notifId,
        recipient_id: teacherId,
        student_id: studentId,
        assignment_id: taskId,
        title: notifTitle,
        message: notifMessage,
        is_read: false
      };

      if (supabase) {
        try {
          const { error: notifErr } = await supabase.from('notificaciones').insert(notifPayload);
          if (notifErr) {
            console.warn('Aviso en BD al insertar confirmación de lectura:', notifErr.message);
          }
        } catch (err) {
          console.warn('Advertencia al insertar notificación de confirmación de lectura:', err);
        }
      }

      const createdAlert = {
        id: notifId,
        title: notifTitle,
        message: notifMessage,
        taskId,
        studentId,
        recipientId: teacherId,
        timestamp: new Date().toISOString(),
        read: false,
        isVirtual: false
      };

      setInAppAlerts(current => [createdAlert, ...current]);

      broadcastChange('CONFIRM_READ');
      await refreshAlerts();
    }
  };

  const toAttendancePayload = ({ studentId, classGroupId, subjectId, teacherId, date, status, note }) => ({
    student_id: studentId,
    class_group_id: classGroupId,
    subject_id: subjectId || null,
    teacher_id: teacherId || profileId || null,
    date: date || toLocalISODate(),
    status: status || 'presente',
    note: note || null
  });

  /** Guarda la asistencia de varios estudiantes en una sola petición. */
  const saveAttendanceBatch = async records => {
    if (!records?.length) return [];
    const payload = records.map(toAttendancePayload);
    const { data, error } = await supabase.from('asistencias').upsert(payload, { onConflict: ATTENDANCE_CONFLICT_KEY }).select();
    if (error) throw error;
    const saved = data || [];
    setAttendances(current => {
      const savedByKey = new Map(saved.map(row => [attendanceKey(row), row]));
      const next = current.map(row => {
        const key = attendanceKey(row);
        if (!savedByKey.has(key)) return row;
        const updated = savedByKey.get(key);
        savedByKey.delete(key);
        return updated;
      });
      return [...savedByKey.values(), ...next];
    });

    // Notificación de respaldo solo si el trigger de BD (`notificar_asistencia_completa`) no la creó ya
    const presentRecords = payload.filter(r => r.status === 'presente');
    if (presentRecords.length > 0 && supabase) {
      const attendanceNotifs = [];
      for (const rec of presentRecords) {
        const student = studentsRef.current.find(s => s.id === rec.student_id);
        if (!student?.guardianId) continue;
        const subject = subjectsRef.current.find(sb => sb.id === rec.subject_id);
        const subjectName = subject?.name || 'la clase';
        const dateFormatted = rec.date || toLocalISODate();

        attendanceNotifs.push({
          recipient_id: student.guardianId,
          student_id: rec.student_id,
          title: 'Asistencia Registrada',
          message: `El estudiante ${student.name} asistió puntualmente a ${subjectName} el día ${dateFormatted}.`,
          is_read: false
        });
      }

      if (attendanceNotifs.length > 0) {
        try {
          const presentStudentIds = attendanceNotifs.map(n => n.student_id);
          const { data: existingNotifs } = await supabase
            .from('notificaciones')
            .select('student_id, title')
            .in('student_id', presentStudentIds)
            .gte('created_at', new Date(Date.now() - 30000).toISOString());

          const alreadyNotifiedStudents = new Set(
            (existingNotifs || [])
              .filter(n => /asistencia/i.test(n.title || ''))
              .map(n => n.student_id)
          );
          const missingNotifs = attendanceNotifs.filter(
            n => !alreadyNotifiedStudents.has(n.student_id)
          );

          if (missingNotifs.length > 0) {
            await supabase.from('notificaciones').insert(missingNotifs);
          }
        } catch (err) {
          console.warn('Advertencia al verificar/insertar notificaciones de asistencia puntual:', err);
        }
      }
    }

    // Si hubo inasistencia, tardanza o asistencia puntual, recargar alertas
    broadcastChange('ATTENDANCE_SAVED');
    await refreshAlerts();
    return saved;
  };

  const saveAttendance = async record => {
    const [saved] = await saveAttendanceBatch([record]);
    return saved;
  };

  const assignTeacherToCourse = async ({ teacherId, subjectId, courseId, weeklyHours = null }) => {
    if (!teacherId || !subjectId || !courseId) {
      throw new Error('Debes seleccionar el curso, la materia y el docente responsable.');
    }

    const existing = teacherAssignments.find(
      a => a.class_group_id === courseId && a.subject_id === subjectId
    );
    const resolvedHours = Math.max(
      1,
      Math.min(20, Number(weeklyHours ?? existing?.weekly_hours ?? 2) || 2)
    );

    const hoursCache = { ...loadLocalJson(WEEKLY_HOURS_STORAGE_KEY, {}) };
    hoursCache[`${courseId}:${subjectId}`] = resolvedHours;
    saveLocalJson(WEEKLY_HOURS_STORAGE_KEY, hoursCache);

    if (supabase) {
      let { error } = await supabase
        .from('asignaciones_docentes')
        .upsert(
          {
            teacher_id: teacherId,
            subject_id: subjectId,
            class_group_id: courseId,
            weekly_hours: resolvedHours
          },
          { onConflict: 'class_group_id,subject_id' }
        );
      if (error && isMissingRelationError(error)) {
        const retry = await supabase
          .from('asignaciones_docentes')
          .upsert(
            {
              teacher_id: teacherId,
              subject_id: subjectId,
              class_group_id: courseId
            },
            { onConflict: 'class_group_id,subject_id' }
          );
        error = retry.error;
      }
      if (error) throw error;
    }

    setTeacherAssignments(current => {
      const filtered = current.filter(
        a => !(a.class_group_id === courseId && a.subject_id === subjectId)
      );
      return [
        ...filtered,
        {
          id: existing?.id || crypto.randomUUID(),
          teacher_id: teacherId,
          subject_id: subjectId,
          class_group_id: courseId,
          academic_year: new Date().getFullYear(),
          weekly_hours: resolvedHours
        }
      ];
    });

    await loadData();
  };

  const removeAcademicAssignment = async ({ courseId, subjectId, assignmentId }) => {
    if (supabase) {
      let query = supabase.from('asignaciones_docentes').delete();
      if (assignmentId) {
        query = query.eq('id', assignmentId);
      } else if (courseId && subjectId) {
        query = query.eq('class_group_id', courseId).eq('subject_id', subjectId);
      } else {
        throw new Error('Identificador de asignación académica no proporcionado.');
      }
      const { error } = await query;
      if (error) throw error;
    }

    setTeacherAssignments(current => current.filter(a => {
      if (assignmentId && a.id === assignmentId) return false;
      if (courseId && subjectId && a.class_group_id === courseId && a.subject_id === subjectId) return false;
      return true;
    }));

    await loadData();
  };

  const saveCourse = async (courseData, courseId = null) => {
    const payload = { grado_id: courseData.gradoId, section: courseData.section, salon_id: courseData.salonId, director_id: courseData.directorId || null };
    const query = courseId
      ? supabase.from('cursos').update(payload).eq('id', courseId)
      : supabase.from('cursos').insert(payload);
    const { error } = await query;
    if (error) throw error;
    await loadData();
  };

  const saveCourseScheduleConfig = async (courseId, scheduleConfig) => {
    if (!courseId || !scheduleConfig) return;
    setGrades(prev => prev.map(g => (g.id === courseId ? { ...g, scheduleConfig } : g)));
    if (!supabase) return;
    try {
      const { error } = await supabase
        .from('cursos')
        .update({ schedule_config: scheduleConfig })
        .eq('id', courseId);
      if (error) {
        console.warn('Advertencia al guardar schedule_config en cursos (se mantiene en localStorage):', error.message);
      }
    } catch (err) {
      console.warn('Error al sincronizar schedule_config en Supabase:', err);
    }
  };

  const removeCourse = async courseId => {
    const { error } = await supabase.from('cursos').delete().eq('id', courseId);
    if (error) throw error;
    await loadData();
  };

  const saveSalon = async (salonData, salonId = null) => {
    const payload = { name: salonData.name, building: salonData.building || '' };
    const query = salonId ? supabase.from('salones').update(payload).eq('id', salonId) : supabase.from('salones').insert(payload);
    const { error } = await query;
    if (error) throw error;
    await loadData();
  };

  const removeSalon = async salonId => {
    const { error } = await supabase.from('salones').delete().eq('id', salonId);
    if (error) throw error;
    await loadData();
  };

  const saveGrado = async (gradoData, gradoId = null) => {
    const payload = { name: gradoData.name, numeric_level: Number(gradoData.numericLevel) };
    const query = gradoId ? supabase.from('grados').update(payload).eq('id', gradoId) : supabase.from('grados').insert(payload);
    const { error } = await query;
    if (error) throw error;
    await loadData();
  };

  const removeGrado = async gradoId => {
    const { error } = await supabase.from('grados').delete().eq('id', gradoId);
    if (error) throw error;
    await loadData();
  };

  const saveSubject = async (subjectData, subjectId = null) => {
    const trimmedName = (subjectData.name || '').trim();
    if (!trimmedName) {
      throw new Error('El nombre de la materia es obligatorio.');
    }

    // Validación de unicidad insensible a mayúsculas/minúsculas y espacios:
    const normalized = trimmedName.toLowerCase();
    const duplicate = subjectsRef.current.find(
      s => s.name.trim().toLowerCase() === normalized && s.id !== subjectId
    );
    if (duplicate) {
      throw new Error(`Ya existe una materia registrada con el nombre "${duplicate.name}".`);
    }

    const payload = {
      name: trimmedName,
      icon: subjectData.icon || 'BookOpen',
      color: subjectData.color || 'purple'
    };

    const query = subjectId
      ? supabase.from('asignaturas').update(payload).eq('id', subjectId)
      : supabase.from('asignaturas').insert(payload);

    const { error } = await query;
    if (error) {
      if (error.code === '23505' || error.message?.includes('unique') || error.message?.includes('duplicate')) {
        throw new Error(`Ya existe una materia registrada con el nombre "${trimmedName}".`);
      }
      throw error;
    }
    await loadData();
  };

  const saveTeacherSubjects = async (teacherId, subjectIds = []) => {
    if (!teacherId) return;
    try {
      await supabase.from('profesor_materias').delete().eq('teacher_id', teacherId);
      if (subjectIds.length > 0) {
        const rows = subjectIds.map(subId => ({
          teacher_id: teacherId,
          subject_id: subId
        }));
        await supabase.from('profesor_materias').insert(rows);
      }
    } catch (err) {
      console.warn('Advertencia al sincronizar profesor_materias:', err);
    }
    await loadData();
  };

  const saveScheduleBlock = async (blockData, blockId = null) => {
    const {
      classGroupId, cursoId, curso_id,
      subjectId, materiaId, materia_id,
      teacherId, docenteId, docente_id,
      dayOfWeek, dia,
      startTime, horaInicio, hora_inicio,
      endTime, horaFin, hora_fin,
      topic
    } = blockData;

    const resolvedCourseId = classGroupId || cursoId || curso_id;
    const resolvedSubjectId = subjectId || materiaId || materia_id;
    const resolvedTeacherId = teacherId || docenteId || docente_id || null;
    const resolvedDay = Number(dayOfWeek || (dia ? DAY_NAME_TO_NUMBER[dia] : 1));
    const resolvedStart = (startTime || horaInicio || hora_inicio || '').slice(0, 5);
    const resolvedEnd = (endTime || horaFin || hora_fin || '').slice(0, 5);

    if (!resolvedCourseId || !resolvedSubjectId || !resolvedDay || !resolvedStart || !resolvedEnd) {
      throw new Error('Faltan datos obligatorios para guardar la clase en el horario.');
    }

    const payload = {
      class_group_id: resolvedCourseId,
      subject_id: resolvedSubjectId,
      teacher_id: resolvedTeacherId,
      day_of_week: resolvedDay,
      start_time: resolvedStart,
      end_time: resolvedEnd,
      topic: topic || null,
      is_break: false
    };

    const courseObj = grades.find(g => g.id === resolvedCourseId);
    const resolvedBlockId = blockId || `sched-${resolvedCourseId}-${resolvedDay}-${resolvedStart}-${Date.now()}`;
    const canonicalBlock = normalizeScheduleBlock({
      id: resolvedBlockId,
      curso_id: resolvedCourseId,
      materia_id: resolvedSubjectId,
      docente_id: resolvedTeacherId,
      salon_id: courseObj?.salonId || courseObj?.salon || 'Aula',
      dia: DAY_NUMBER_TO_NAME[resolvedDay] || 'LUNES',
      hora_inicio: resolvedStart,
      hora_fin: resolvedEnd,
      topic: topic || null
    }, grades);

    // 1. Inmediata persistencia en Master Schedule compartido y estado reactivo
    const currentBlocks = rawHorariosRef.current || rawHorarios || [];
    const updatedBlocks = blockId
      ? currentBlocks.map(b => (b.id === blockId ? canonicalBlock : b))
      : [...currentBlocks, canonicalBlock];
    saveLocalMasterSchedule(updatedBlocks);
    setRawHorarios(updatedBlocks);

    // 2. Persistencia en Supabase
    if (supabase) {
      try {
        const query = blockId
          ? supabase.from('horarios').update(payload).eq('id', blockId)
          : supabase.from('horarios').insert(payload).select();

        const { data: insertedRows, error } = await query;
        if (error) {
          console.warn('Advertencia al sincronizar con Supabase (mantenido en Master Schedule local):', error.message);
        } else if (insertedRows && insertedRows[0]?.id && !blockId) {
          const remoteId = insertedRows[0].id;
          const remapped = updatedBlocks.map(b => (b.id === resolvedBlockId ? { ...b, id: remoteId } : b));
          saveLocalMasterSchedule(remapped);
          setRawHorarios(remapped);
        }
      } catch (err) {
        console.warn('Error de conexión al persistir horario en Supabase:', err);
      }
    }
  };

  const deleteScheduleBlock = async blockId => {
    if (!blockId) return;
    const currentBlocks = rawHorariosRef.current || rawHorarios || [];
    const remaining = currentBlocks.filter(b => b.id !== blockId);
    saveLocalMasterSchedule(remaining);
    setRawHorarios(remaining);

    if (supabase) {
      try {
        const { error } = await supabase.from('horarios').delete().eq('id', blockId);
        if (error) {
          console.warn('Advertencia al eliminar en Supabase (mantenido en Master Schedule local):', error.message);
        }
      } catch (err) {
        console.warn('Error de conexión al eliminar horario en Supabase:', err);
      }
    }
  };

  const removeSubject = async subjectId => {
    const { error } = await supabase.from('asignaturas').delete().eq('id', subjectId);
    if (error) throw error;
    await loadData();
  };

  const saveStudent = async (studentData, studentId = null) => {
    const payload = { full_name: studentData.name, document_number: studentData.documentNumber || null, student_code: studentData.studentCode, class_group_id: studentData.gradeId, guardian_id: studentData.guardianId, status: studentData.status || 'active' };
    const query = studentId
      ? supabase.from('estudiantes').update(payload).eq('id', studentId)
      : supabase.from('estudiantes').insert(payload);
    const { error } = await query;
    if (error) throw error;
    await loadData();
  };

  const removeStudent = async studentId => {
    const { error } = await supabase.from('estudiantes').delete().eq('id', studentId);
    if (error) throw error;
    await loadData();
  };

  const saveProfile = async (profileData, targetProfileId, role) => {
    const { error: baseError } = await supabase.from('perfiles').update({ full_name: profileData.fullName, email: profileData.email, avatar_url: profileData.avatarUrl || null }).eq('id', targetProfileId);
    if (baseError) throw baseError;
    const { error } = await supabase.from(roleTableFor(role)).update({ document_number: profileData.documentNumber || null, phone: profileData.phone || null }).eq('id', targetProfileId);
    if (error) throw error;
    await loadData();
  };

  const removeProfile = async (targetProfileId, role) => {
    // 1. Intentar borrar en cascada vía RPC si existe
    const { error: rpcError } = await supabase.rpc('eliminar_usuario_por_admin', { p_user_id: targetProfileId });
    if (rpcError) {
      // 2. Si no hay RPC, eliminar el registro del rol específico y de perfiles
      const table = role === 'teacher' ? 'perfiles_profesores' : 'perfiles_acudientes';
      const { error: roleError } = await supabase.from(table).delete().eq('id', targetProfileId);
      if (roleError) throw roleError;
      const { error: profileError } = await supabase.from('perfiles').delete().eq('id', targetProfileId);
      if (profileError) throw profileError;
    }
    await loadData();
  };

  const saveGradingSettings = async settings => {
    const payload = {
      id: true,
      format: settings.format,
      passing_value: Number(settings.passingValue),
      updated_at: new Date().toISOString()
    };
    if (profileId) {
      payload.updated_by = profileId;
    }
    let { error } = await supabase.from('configuracion_calificaciones').upsert(payload);
    if (error && (error.code === '23503' || error.message?.includes('foreign key'))) {
      delete payload.updated_by;
      const retry = await supabase.from('configuracion_calificaciones').upsert(payload);
      error = retry.error;
    }
    if (error) throw error;
    setGradingSettings({
      format: settings.format,
      passingValue: Number(settings.passingValue)
    });
  };

  const replaceCourseScheduleBlocks = async (courseId, generatedBlocks = []) => {
    if (!courseId) throw new Error('Curso requerido para reemplazar el horario.');

    const courseObj = gradesRef.current.find(g => g.id === courseId) || grades.find(g => g.id === courseId);
    const cleanPayloads = (generatedBlocks || []).map(block => ({
      class_group_id: courseId,
      subject_id: block.subject_id || block.subjectId,
      teacher_id: block.teacher_id || block.teacherId || null,
      day_of_week: Number(block.day_of_week ?? block.dayOfWeek),
      start_time: String(block.start_time || block.startTime || '').slice(0, 5),
      end_time: String(block.end_time || block.endTime || '').slice(0, 5),
      topic: block.topic || null,
      is_break: false,
      label: null
    }));

    const canonicalNewBlocks = cleanPayloads.map((p, idx) =>
      normalizeScheduleBlock({
        id: `auto-${courseId}-${p.day_of_week}-${p.start_time}-${Date.now()}-${idx}`,
        curso_id: courseId,
        materia_id: p.subject_id,
        docente_id: p.teacher_id,
        salon_id: courseObj?.salonId || courseObj?.salon || 'Aula',
        dia: DAY_NUMBER_TO_NAME[p.day_of_week] || 'LUNES',
        hora_inicio: p.start_time,
        hora_fin: p.end_time,
        topic: p.topic,
        is_break: false
      }, gradesRef.current)
    );

    const currentBlocks = rawHorariosRef.current || rawHorarios || [];
    const preservedBlocks = currentBlocks.filter(
      b => (b.class_group_id || b.curso_id) !== courseId || Boolean(b.is_break)
    );
    const mergedBlocks = [...preservedBlocks, ...canonicalNewBlocks];
    saveLocalMasterSchedule(mergedBlocks);
    setRawHorarios(mergedBlocks);

    if (supabase) {
      let { error } = await supabase.rpc('reemplazar_horario_curso', {
        p_class_group_id: courseId,
        p_blocks: cleanPayloads
      });

      if (error && isMissingRelationError(error)) {
        const { error: delError } = await supabase
          .from('horarios')
          .delete()
          .eq('class_group_id', courseId)
          .eq('is_break', false);
        if (delError) throw delError;
        if (cleanPayloads.length > 0) {
          const { error: insError } = await supabase.from('horarios').insert(cleanPayloads);
          if (insError) throw insError;
        }
        error = null;
      } else if (error) {
        throw error;
      }

      broadcastChange('SCHEDULE_UPDATED');
      await loadData();
    }
  };

  const saveAcademicPeriods = async periodsInput => {
    const normalized = normalizeAcademicPeriods(periodsInput);
    for (const p of normalized) {
      if (!p.startDate || !p.endDate || p.startDate > p.endDate) {
        throw new Error(`La fecha de inicio de "${p.name}" debe ser menor o igual a su fecha de cierre.`);
      }
    }

    saveLocalJson(ACADEMIC_PERIODS_STORAGE_KEY, normalized);
    setAcademicPeriods(normalized);

    if (supabase) {
      const payload = normalized.map(p => ({
        academic_year: p.academicYear,
        period_number: p.periodNumber,
        name: p.name,
        start_date: p.startDate,
        end_date: p.endDate,
        updated_at: new Date().toISOString()
      }));

      const { error } = await supabase
        .from('periodos_academicos')
        .upsert(payload, { onConflict: 'academic_year,period_number' });
      if (error) {
        if (isMissingRelationError(error)) {
          broadcastChange('ACADEMIC_PERIODS_UPDATED');
          return { persistedRemotely: false };
        }
        throw error;
      }
    }
    broadcastChange('ACADEMIC_PERIODS_UPDATED');
    return { persistedRemotely: true };
  };

  const uploadInstitutionPng = async (file, kind = 'logo') => {
    if (!file) throw new Error('No se seleccionó ningún archivo PNG.');
    const isPng = file.type === 'image/png' || /\.png$/i.test(file.name || '');
    if (!isPng) {
      throw new Error('Solo se permiten imágenes en formato PNG (.png).');
    }
    if (file.size > 2 * 1024 * 1024) {
      throw new Error('El archivo PNG supera el límite de 2 MB.');
    }

    if (supabase) {
      const safeKind = kind === 'signature' ? 'signature' : 'logo';
      const storagePath = `institution/${safeKind}-${Date.now()}.png`;
      const { error: uploadError } = await supabase.storage
        .from('institucion-assets')
        .upload(storagePath, file, {
          contentType: 'image/png',
          upsert: true
        });
      if (!uploadError) {
        const { data: urlData } = supabase.storage
          .from('institucion-assets')
          .getPublicUrl(storagePath);
        if (urlData?.publicUrl) {
          return { url: urlData.publicUrl, storedInBucket: true };
        }
      }
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('No se pudo leer la imagen PNG seleccionada.'));
      reader.readAsDataURL(file);
    });
    return { url: dataUrl, storedInBucket: false };
  };

  const saveReportCardConfig = async nextConfig => {
    const normalized = normalizeReportCardConfig(nextConfig);
    saveLocalJson(REPORT_CARD_CONFIG_STORAGE_KEY, normalized);
    setReportCardConfig(normalized);

    if (supabase) {
      const basePayload = {
        id: 1,
        school_name: normalized.schoolName,
        city: normalized.city,
        phone: normalized.phone,
        subtitle: normalized.subtitle,
        logo_url: normalized.logoUrl || null,
        signature_url: normalized.signatureUrl || null,
        signer_title: normalized.signerTitle,
        show_signature: normalized.showSignature,
        template_style: normalized.templateStyle,
        paper_color: normalized.paperColor,
        header_color: normalized.headerColor,
        header_text_color: normalized.headerTextColor,
        border_color: normalized.borderColor,
        accent_color: normalized.accentColor,
        updated_at: new Date().toISOString()
      };
      const fullPayload = {
        ...basePayload,
        guardian_access_enabled: normalized.guardianAccessEnabled,
        published_term: normalized.publishedTerm
      };
      const { data: savedRow, error } = await supabase
        .from('configuracion_boletin')
        .upsert(fullPayload, { onConflict: 'id' })
        .select('*')
        .maybeSingle();
      if (error) {
        if (isMissingRelationError(error)) {
          // Intentar guardar las columnas base si aún faltan las 2 columnas nuevas en Supabase
          await supabase
            .from('configuracion_boletin')
            .upsert(basePayload, { onConflict: 'id' })
            .catch(() => { });
          broadcastChange('REPORT_CARD_CONFIG_UPDATED');
          return { persistedRemotely: false };
        }
        throw error;
      }
      if (savedRow) {
        applyRemoteReportCardRow(savedRow);
      }
    }
    broadcastChange('REPORT_CARD_CONFIG_UPDATED');
    return { persistedRemotely: true };
  };

  // Expulsión inmediata si el acudiente estaba dentro del boletín y el admin lo deshabilita en vivo
  useEffect(() => {
    if (
      authenticatedRole === 'guardian' &&
      guardianSection === 'boletin' &&
      reportCardConfig?.guardianAccessEnabled === false
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGuardianSection('grades');
      Swal.fire({
        icon: 'info',
        title: 'Boletín cerrado',
        text: 'La consulta de boletines fue deshabilitada temporalmente por la coordinación académica.',
        timer: 3000,
        showConfirmButton: false
      });
    }
  }, [authenticatedRole, guardianSection, reportCardConfig?.guardianAccessEnabled]);

  useEffect(() => {
    preloadRustCore().catch(() => {});
  }, []);

  useEffect(() => {
    if (!isReady || authenticatedRole !== 'guardian' || students.length === 0) {
      return undefined;
    }
    let cancelled = false;
    const targetPeriodNum = resolvePublishedTermNumber(reportCardConfig?.publishedTerm, 1);

    (async () => {
      const entries = await Promise.all(
        students.map(async student => {
          if (supabase) {
            try {
              const rpcArgs = {
                p_student_id: student.id,
                p_period_number: targetPeriodNum
              };
              const { data, error } = await supabase.rpc('obtener_ranking_salon', rpcArgs);
              if (!error && data && typeof data === 'object') {
                return [
                  student.id,
                  {
                    rank: data.rank ?? null,
                    totalStudents: Number(data.total_students || 0),
                    gradedStudents: Number(data.graded_students || 0),
                    average: data.average ?? null
                  }
                ];
              }
            } catch {
              // Fallback local si el RPC aún no está actualizado en Supabase
            }
          }
          const rankPayload = {
            studentId: student.id,
            students,
            tasks,
            academicPeriods,
            selectedTerm: String(targetPeriodNum),
            fallbackYear: new Date().getFullYear()
          };
          try {
            const rustRank = await computeClassroomRankWithRust(rankPayload);
            return [student.id, rustRank];
          } catch {
            const localRank = computeClassroomRankFromData(rankPayload);
            return [student.id, localRank];
          }
        })
      );
      if (!cancelled) {
        setStudentRankings(Object.fromEntries(entries));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isReady, authenticatedRole, students, tasks, academicPeriods, reportCardConfig?.publishedTerm]);

  return <AppContext.Provider value={{ currentRole: authenticatedRole, isLoading, isReady, loadError, salones, grados, grades, subjects, teachers, guardians, students, schedule, rawHorarios, tasks, attendances, teacherAssignments, teacherClassesMap, gradingSettings, academicPeriods, reportCardConfig, studentRankings, activeTeacherId, setActiveTeacherId, activeStudentId, setActiveStudentId, guardianSection, setGuardianSection, teacherSection, setTeacherSection, adminSection, setAdminSection, navigateAdmin, activeTeacher, activeStudent, inAppAlerts, unreadAlertsForActiveStudent, unreadAlertsCount: unreadAlertsForActiveStudent, markAlertAsRead, markAllAlertsAsRead, refreshAlerts, reloadAcademicData, createTask, updateStudentGrade, saveGradesBatch, submitGradeAppeal, resolveGradeAppeal, appeals, activeDeepLink, triggerDeepLink, clearDeepLink, notifyGuardian, confirmReadNotification, saveAttendance, saveAttendanceBatch, assignTeacherToCourse, removeAcademicAssignment, saveSalon, removeSalon, saveGrado, removeGrado, saveCourse, saveCourseScheduleConfig, removeCourse, saveSubject, removeSubject, saveTeacherSubjects, saveScheduleBlock, deleteScheduleBlock, replaceCourseScheduleBlocks, saveStudent, removeStudent, saveProfile, removeProfile, saveGradingSettings, saveAcademicPeriods, saveReportCardConfig, uploadInstitutionPng, loadData }}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
}
