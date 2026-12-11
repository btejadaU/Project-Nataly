import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Calendar,
  BookOpen,
  Plus,
  Clock,
  ChevronRight,
  ChevronDown,
  ClipboardCheck,
  Users,
  Building2,
  Check
} from 'lucide-react';
import ModalAsistenciaDocente from './ModalAsistenciaDocente';
import ModalNuevaActividadDocente from './ModalNuevaActividadDocente';
import ModalCalificacionDocente from './ModalCalificacionDocente';
import ModalApelacionDocente from './ModalApelacionDocente';
import VistaApelacionesDocente from './VistaApelacionesDocente';
import { APPEAL_STATUS } from '../../utils/appealsStorage';
import useHorarios from '../../hooks/useHorarios';

const dayNamesSpanish = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const card = 'bg-white rounded-[var(--radius-md)] border border-slate-200 shadow-[var(--shadow-sm)] p-5';

/**
 * Normaliza la nomenclatura del salón evitando duplicidades (ej: "7° A - Séptimo").
 */
function formatSalonLabel(salon) {
  if (!salon) return '';
  if (!salon.gradeNum) return salon.gradeName || 'Salón';

  const section = (salon.section || '').trim();
  let baseName = (salon.gradeName || '').trim();
  if (section && baseName.toLowerCase().endsWith(section.toLowerCase())) {
    baseName = baseName.slice(0, -section.length).trim();
  }

  const gradePrefix = `${salon.gradeNum}° ${section}`.trim();
  return baseName ? `${gradePrefix} - ${baseName}` : gradePrefix;
}

/**
 * Formatea fechas de entrega en formato legible en español (ej: "16 de oct, 2026").
 */
function formatTaskDueDate(dateStr) {
  if (!dateStr) return 'Sin fecha límite';
  try {
    const [yearStr, monthStr, dayStr] = String(dateStr).split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10) - 1;
    const day = parseInt(dayStr, 10);

    if (isNaN(year) || isNaN(month) || isNaN(day)) {
      const parsed = new Date(dateStr);
      if (isNaN(parsed.getTime())) return dateStr;
      return parsed.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${day} de ${months[month]}, ${year}`;
  } catch {
    return dateStr;
  }
}

export default function PanelDocente() {
  const {
    activeTeacher,
    activeTeacherId,
    tasks,
    students,
    subjects,
    grades,
    attendances,
    saveAttendance,
    saveAttendanceBatch,
    teacherClassesMap: databaseTeacherClassesMap,
    createTask,
    updateStudentGrade,
    saveGradesBatch,
    notifyGuardian,
    teacherSection,
    setTeacherSection,
    appeals,
    resolveGradeAppeal,
    activeDeepLink,
    clearDeepLink
  } = useApp();

  // Pestaña activa principal: 'classes' (Clases y Tareas) | 'schedule' (Calendario) | 'appeals' (Notas Apeladas)
  const [activeTab, setActiveTab] = useState(() => teacherSection || 'classes');
  const [selectedAppeal, setSelectedAppeal] = useState(null);

  useEffect(() => {
    if (teacherSection && teacherSection !== activeTab) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab(teacherSection);
    }
  }, [teacherSection, activeTab]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (setTeacherSection) setTeacherSection(tab);
  };

  const teacherIdToFilter = activeTeacher?.id || activeTeacherId;
  const { schedule: teacherWeeklySchedule } = useHorarios({
    docenteId: teacherIdToFilter
  });

  // Modales y selección
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [showNewTaskModal, setShowNewTaskModal] = useState(false);
  const [gradingTaskId, setGradingTaskId] = useState(null);
  const [highlightedStudentId, setHighlightedStudentId] = useState(null);
  const [selectedGradeId, setSelectedGradeId] = useState(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState(null);

  // Deep-linking directo desde notificaciones para el docente
  useEffect(() => {
    if (!activeDeepLink) return;

    if (activeDeepLink.tipo === 'APELACION_NOTA') {
      const match = (appeals || []).find(
        a =>
          a.id === activeDeepLink.referenciaId ||
          (a.taskId === activeDeepLink.taskId && a.studentId === activeDeepLink.studentId) ||
          (a.assignment_id === activeDeepLink.taskId && a.student_id === activeDeepLink.studentId)
      );

      if (match) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedAppeal(match);
      } else {
        setSelectedAppeal({
          id: activeDeepLink.referenciaId || 'appeal-deep-link',
          taskId: activeDeepLink.taskId,
          studentId: activeDeepLink.studentId,
          motivo_acudiente: activeDeepLink.alert?.message,
          estado: APPEAL_STATUS.EN_REVISION
        });
      }
      clearDeepLink();
    } else if (
      activeDeepLink.tipo === 'LECTURA_CONFIRMADA' ||
      activeDeepLink.tipo === 'NOTA' ||
      activeDeepLink.tipo === 'CALIFICACION' ||
      activeDeepLink.tipo === 'TAREA' ||
      activeDeepLink.taskId
    ) {
      const targetTask = tasks.find(t => t.id === activeDeepLink.taskId);
      if (targetTask) {
        if (targetTask.gradeId) setSelectedGradeId(targetTask.gradeId);
        if (targetTask.subjectId) setSelectedSubjectId(targetTask.subjectId);
        setActiveTab('classes');
        if (setTeacherSection) setTeacherSection('classes');
        setGradingTaskId(targetTask.id);
        setHighlightedStudentId(activeDeepLink.studentId || null);
      }
      clearDeepLink();
    }
  }, [activeDeepLink, appeals, tasks, clearDeepLink, setTeacherSection]);

  // Selector desplegable de materias en la cabecera activa
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false);
  const subjectDropdownRef = useRef(null);

  useEffect(() => {
    if (!subjectDropdownOpen) return;
    const handleClickOutside = (event) => {
      if (subjectDropdownRef.current && !subjectDropdownRef.current.contains(event.target)) {
        setSubjectDropdownOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setSubjectDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [subjectDropdownOpen]);

  // Resolver estudiante y tarea asociados a la apelación seleccionada
  const appealStudent = useMemo(() => {
    if (!selectedAppeal) return null;
    const sId = selectedAppeal.student_id || selectedAppeal.studentId;
    return students.find(s => s.id === sId) || selectedAppeal.rawStudent || null;
  }, [selectedAppeal, students]);

  const appealTask = useMemo(() => {
    if (!selectedAppeal) return null;
    const tId = selectedAppeal.assignment_id || selectedAppeal.taskId;
    return tasks.find(t => t.id === tId) || selectedAppeal.rawTask || null;
  }, [selectedAppeal, tasks]);

  // Agrupar clases por Salón / Curso (Nivel 1 de la jerarquía)
  const teacherClasses = useMemo(
    () => databaseTeacherClassesMap[activeTeacherId] || [],
    [databaseTeacherClassesMap, activeTeacherId]
  );

  const assignedSalones = useMemo(() => {
    const map = new Map();
    for (const cls of teacherClasses) {
      if (!map.has(cls.gradeId)) {
        map.set(cls.gradeId, {
          gradeId: cls.gradeId,
          gradeName: cls.gradeName,
          gradeNum: cls.gradeNum,
          section: cls.section,
          salon: cls.salon || 'Aula regular',
          studentsCount: cls.studentsCount || 0,
          subjects: []
        });
      }
      map.get(cls.gradeId).subjects.push({
        classId: cls.id,
        subjectId: cls.subjectId,
        subjectName: cls.subjectName,
        isToday: cls.isToday,
        cls
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      const numA = parseInt(a.gradeNum, 10) || 0;
      const numB = parseInt(b.gradeNum, 10) || 0;
      if (numA !== numB) return numA - numB;
      return (a.section || '').localeCompare(b.section || '');
    });
  }, [teacherClasses]);

  // Sincronización al cambiar docente activo: reajusta estado y cierra modales
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedGradeId(null);
    setSelectedSubjectId(null);
    setGradingTaskId(null);
    setHighlightedStudentId(null);
    setShowAttendanceModal(false);
    setShowNewTaskModal(false);
  }, [activeTeacherId]);

  // Día actual para resaltar en horario semanal
  const todayName = useMemo(() => dayNamesSpanish[new Date().getDay()] || 'Lunes', []);

  // Salón activo resuelto
  const activeSalón = useMemo(() => {
    if (selectedGradeId) {
      const match = assignedSalones.find(s => s.gradeId === selectedGradeId);
      if (match) return match;
    }
    return assignedSalones[0] || null;
  }, [selectedGradeId, assignedSalones]);

  // Materia activa resuelta dentro del salón seleccionado
  const activeSubject = useMemo(() => {
    if (!activeSalón || activeSalón.subjects.length === 0) return null;
    if (selectedSubjectId) {
      const match = activeSalón.subjects.find(s => s.subjectId === selectedSubjectId);
      if (match) return match;
    }
    return activeSalón.subjects[0] || null;
  }, [activeSalón, selectedSubjectId]);

  // Objeto de la clase actualmente activa (combinación Salón + Materia)
  const currentClass = useMemo(() => {
    return activeSubject?.cls || null;
  }, [activeSubject]);

  // Índice O(1) de asistencias para no iterar todo el array por estudiante
  const attendanceLookup = useMemo(() => {
    const map = new Map();
    for (const a of attendances || []) {
      map.set(`${a.student_id}:${a.class_group_id}:${a.subject_id ?? ''}:${a.date}`, a);
    }
    return map;
  }, [attendances]);

  // Tareas correspondientes exclusivamente a la combinación de salón y materia seleccionadas
  const classTasks = useMemo(() => {
    if (!currentClass) return [];
    return tasks.filter(t => {
      const matchesGrade = t.gradeId === currentClass.gradeId;
      if (!matchesGrade) return false;
      const matchesSubject = !t.subjectId || t.subjectId === currentClass.subjectId;
      if (!matchesSubject) return false;
      if (t.teacherId && t.teacherId !== activeTeacherId) {
        return false;
      }
      return true;
    });
  }, [tasks, currentClass, activeTeacherId]);

  // Tarea en proceso de calificación
  const currentGradingTask = useMemo(
    () => tasks.find(t => t.id === gradingTaskId) || null,
    [tasks, gradingTaskId]
  );

  // Alumnos del curso de la tarea
  const courseStudents = useMemo(() => {
    if (!currentGradingTask) return [];
    return students.filter(s => s.gradeId === currentGradingTask.gradeId);
  }, [students, currentGradingTask]);

  // Alumnos de la clase actualmente seleccionada
  const currentClassStudents = useMemo(() => {
    if (!currentClass) return [];
    return students.filter(s => s.gradeId === currentClass.gradeId);
  }, [students, currentClass]);

  // Manejo de crear tarea: permanece en la vista general del curso/materia sin abrir automáticamente el modal de calificación
  const handleCreateTask = async (taskPayload) => {
    const created = await createTask(taskPayload);
    return created;
  };

  // Guard de verificación de rol activo (consistente con el panel de acudiente)
  if (!activeTeacher) {
    return (
      <div className={`${card} text-sm text-slate-600`}>
        No hay un perfil docente asignado o vinculado a esta cuenta. Comuníquese con la coordinación del colegio.
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">

      {/* ============================================================ */}
      {/* VISTA 1: HORARIO SEMANAL */}
      {/* ============================================================ */}
      {activeTab === 'schedule' && (
        <div className="bg-white p-5 sm:p-7 rounded-3xl border border-purple-100 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-purple-50">
            <div>
              <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-purple-600" />
                Calendario Escolar Semanal
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                El día de hoy se encuentra ampliado y resaltado en morado.
              </p>
            </div>
            <span className="self-start sm:self-auto px-3 py-1 bg-purple-100 text-purple-800 text-xs font-extrabold rounded-full border border-purple-200">
              Hoy es {todayName}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-start">
            {teacherWeeklySchedule.map((dayPlan) => {
              const isCurrentDay = dayPlan.day.toLowerCase() === todayName.toLowerCase();
              const teacherPeriods = dayPlan.periods || [];

              return (
                <div
                  key={dayPlan.day}
                  className={`rounded-3xl transition-all duration-200 text-left ${isCurrentDay
                    ? 'bg-purple-50/90 border-2 border-purple-500 shadow-lg shadow-purple-200/50 p-5 ring-4 ring-purple-100 md:-translate-y-1'
                    : 'bg-slate-50/70 border border-slate-200/70 p-4 opacity-85 hover:opacity-100'
                    }`}
                >
                  {/* Cabecera del día */}
                  <div className="flex items-center justify-between pb-2 mb-3 border-b border-purple-200/60">
                    <span
                      className={`font-black text-sm uppercase tracking-wide ${isCurrentDay ? 'text-purple-900 text-base' : 'text-slate-600'
                        }`}
                    >
                      {dayPlan.day}
                    </span>
                    {isCurrentDay && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-600 text-white shadow-xs">
                        HOY
                      </span>
                    )}
                  </div>

                  {/* Clases asignadas al docente */}
                  <div className="space-y-3">
                    {teacherPeriods.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-white/70 border border-slate-200/70 text-center text-xs text-slate-400 font-medium">
                        Sin clases este día
                      </div>
                    ) : (
                      teacherPeriods.map((period, idx) => (
                        <div
                          key={period.id || idx}
                          className="p-3.5 rounded-2xl border bg-white border-purple-200/80 shadow-xs space-y-1"
                        >
                          <span className="text-[10px] font-mono text-purple-700 font-extrabold block">
                            {period.time}
                          </span>
                          <h5 className="font-extrabold text-xs text-slate-800 leading-snug">
                            {period.subject || period.subjectName}
                          </h5>
                          <div className="text-[11px] font-semibold text-slate-600">
                            {period.courseName || 'Curso'} {period.room ? `• ${period.room}` : ''}
                          </div>
                          {period.topic && (
                            <p className="text-[11px] text-slate-500 line-clamp-2">
                              {period.topic}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* VISTA 2: NAVEGACIÓN Y GESTIÓN DE CLASES / TAREAS */}
      {/* ============================================================ */}
      {activeTab === 'classes' && (
        <div className="space-y-3.5 sm:space-y-4 text-left">
          {/* ============================================================ */}
          {/* NIVEL 1: SALONES ASIGNADOS (FICHAS COMPACTAS Y HORIZONTALES) */}
          {/* ============================================================ */}
          <section className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-3.5 shadow-2xs">
            <div className="flex items-center justify-between gap-3 mb-2.5">
              <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-purple-600" />
                <span>Salones Asignados</span>
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200/70 shrink-0">
                {assignedSalones.length} {assignedSalones.length === 1 ? 'salón' : 'salones'}
              </span>
            </div>

            {assignedSalones.length === 0 ? (
              <div className="text-center py-6 px-4 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                <BookOpen className="w-8 h-8 text-purple-400 mx-auto mb-1.5 opacity-50" />
                <h4 className="text-sm font-bold text-slate-800">No tienes salones asignados</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-0.5">
                  Aún no tienes salones o asignaturas asociadas en el sistema para este período escolar. Comunícate con la coordinación académica.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5 sm:gap-3">
                {assignedSalones.map((salon) => {
                  const isSelected = activeSalón?.gradeId === salon.gradeId;
                  const subjectsCount = salon.subjects.length;
                  return (
                    <button
                      key={salon.gradeId}
                      type="button"
                      onClick={() => {
                        setSelectedGradeId(salon.gradeId);
                        setSelectedSubjectId(salon.subjects[0]?.subjectId || null);
                      }}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer group flex items-center justify-between gap-3 relative min-w-[210px] sm:min-w-[230px] flex-1 sm:flex-initial max-w-sm ${isSelected
                          ? 'border-purple-600 ring-2 ring-purple-200/90 bg-gradient-to-r from-purple-50/90 via-white to-purple-50/40 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-purple-300 hover:bg-purple-50/20 shadow-2xs hover:shadow-xs'
                        }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-sm font-black truncate leading-tight ${isSelected ? 'text-purple-950' : 'text-slate-900 group-hover:text-purple-800'
                              }`}
                          >
                            {formatSalonLabel(salon)}
                          </span>
                          {isSelected && (
                            <span className="flex items-center justify-center w-4 h-4 rounded-full bg-purple-600 text-white shrink-0 shadow-2xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 text-xs text-slate-500 font-medium">
                          <span className="text-purple-700 font-bold shrink-0">
                            {subjectsCount} {subjectsCount === 1 ? 'materia' : 'materias'}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="flex items-center gap-1 text-slate-600 shrink-0">
                            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{salon.studentsCount}</span>
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="text-slate-600 truncate">
                            {salon.salon}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* ============================================================ */}
          {/* CABECERA UNIFICADA DE LA MATERIA ACTIVA Y LISTADO DE TAREAS */}
          {/* ============================================================ */}
          {currentClass && (
            <div className="space-y-3.5 sm:space-y-4 animate-in fade-in slide-in-from-top-2 duration-150">
              {/* Barra de Título, Selector Desplegable de Materia y Acciones */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
                {/* Lado izquierdo: Selector continuo acoplado de materia con badge integrado */}
                <div ref={subjectDropdownRef} className="relative w-full sm:w-auto min-w-[280px] sm:min-w-[340px] md:min-w-[380px] min-w-0">
                  {activeSalón && activeSalón.subjects.length > 1 ? (
                    <>
                      {/* Botón principal disparador */}
                      <button
                        type="button"
                        onClick={() => setSubjectDropdownOpen(prev => !prev)}
                        aria-expanded={subjectDropdownOpen}
                        aria-haspopup="menu"
                        aria-label="Cambiar materia de la clase activa"
                        className={`group w-full flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3 bg-white border border-purple-200/80 text-left transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500/20 ${
                          subjectDropdownOpen
                            ? 'rounded-t-2xl rounded-b-none border-b-0 relative z-50'
                            : 'rounded-2xl hover:border-purple-300 shadow-2xs hover:shadow-xs'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center shrink-0 border border-purple-200/60 shadow-2xs">
                            <BookOpen className="w-4 h-4" />
                          </div>
                          <span className="text-xl sm:text-2xl font-bold text-slate-900 group-hover:text-purple-950 transition-colors tracking-tight truncate">
                            {currentClass.subjectName}
                          </span>
                          {activeSubject?.isToday && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                              Hoy
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="bg-purple-50 text-purple-700 text-xs font-semibold px-2 py-0.5 rounded-full border border-purple-200/60 shrink-0">
                            {classTasks.length} {classTasks.length === 1 ? 'tarea' : 'tareas'}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-slate-400 group-hover:text-purple-700 transition-transform duration-200 shrink-0 ${
                              subjectDropdownOpen ? 'rotate-180 text-purple-600' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </div>
                      </button>

                      {/* Menú acoplado y pegado directamente a la base del botón */}
                      {subjectDropdownOpen && (
                        <div
                          role="menu"
                          aria-orientation="vertical"
                          aria-label="Materias secundarias del salón"
                          className="absolute left-0 top-full -mt-px w-full bg-white border border-purple-200/80 border-t border-t-slate-100 rounded-b-2xl shadow-2xl shadow-slate-300/40 z-50 overflow-hidden divide-y divide-slate-100 animate-in fade-in duration-150"
                        >
                          {activeSalón.subjects
                            .filter((subj) => subj.subjectId !== activeSubject?.subjectId)
                            .map((subj) => (
                              <button
                                key={subj.subjectId}
                                role="menuitem"
                                type="button"
                                onClick={() => {
                                  setSelectedSubjectId(subj.subjectId);
                                  setSubjectDropdownOpen(false);
                                }}
                                className="group/item w-full flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-purple-50/60 transition-colors cursor-pointer focus:outline-none focus:bg-purple-50/60"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 group-hover/item:bg-purple-100 group-hover/item:text-purple-700 flex items-center justify-center shrink-0 border border-slate-200/60 group-hover/item:border-purple-200/60 transition-colors shadow-2xs">
                                    <BookOpen className="w-4 h-4" />
                                  </div>
                                  <span className="text-xl sm:text-2xl font-bold text-slate-800 group-hover/item:text-purple-950 transition-colors tracking-tight truncate">
                                    {subj.subjectName}
                                  </span>
                                  {subj.isToday && (
                                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                      Hoy
                                    </span>
                                  )}
                                </div>
                              </button>
                            ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl bg-white border border-purple-200/80 shadow-2xs text-left">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center shrink-0 border border-purple-200/60 shadow-2xs">
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                          {currentClass.subjectName}
                        </h3>
                        {activeSubject?.isToday && (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            Hoy
                          </span>
                        )}
                      </div>
                      <span className="bg-purple-50 text-purple-700 text-xs font-semibold px-2 py-0.5 rounded-full border border-purple-200/60 shrink-0">
                        {classTasks.length} {classTasks.length === 1 ? 'tarea' : 'tareas'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Lado derecho: Acciones principales */}
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowAttendanceModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-purple-200 text-purple-700 text-xs font-bold hover:bg-purple-50 transition-colors cursor-pointer shadow-2xs active:scale-[0.99]"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-purple-600" />
                    <span>Tomar Asistencia</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewTaskModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 transition-colors cursor-pointer shadow-xs active:scale-[0.99]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nueva tarea</span>
                  </button>
                </div>
              </div>

              {/* Grid de Tareas de la Clase */}
              {classTasks.length === 0 ? (
                <div className={`${card} text-center py-10 space-y-3`}>
                  <BookOpen className="w-9 h-9 text-purple-300 mx-auto" />
                  <p className="text-slate-700 text-sm font-bold">
                    Aún no hay tareas creadas para {currentClass.subjectName} ({currentClass.gradeName}).
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Crea una tarea para asignar calificaciones numéricas, redactar retroalimentaciones y notificar a los acudientes.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowNewTaskModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 text-white font-bold text-xs shadow-xs hover:bg-purple-700 cursor-pointer transition-all active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                    Crear la primera tarea
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-3.5">
                  {classTasks.map((task) => {
                    const gradedCount = Object.keys(task.studentGrades || {}).filter(
                      (k) => task.studentGrades[k].score !== null && task.studentGrades[k].score !== undefined
                    ).length;
                    const isFullyNotified = task.status === 'Calificada y Notificada' || task.status === 'notified';
                    const isGraded = isFullyNotified || task.status === 'Calificada' || task.status === 'graded' || gradedCount > 0;

                    const statusLabel = isGraded
                      ? (isFullyNotified ? 'Calificada y notificada' : 'Calificada')
                      : 'Sin calificar';
                    const statusBadgeClass = isGraded
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                      : 'bg-amber-50 text-amber-800 border-amber-200/80';

                    return (
                      <div
                        key={task.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setGradingTaskId(task.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setGradingTaskId(task.id);
                          }
                        }}
                        className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-2xs hover:border-purple-300 hover:shadow-xs transition-all duration-200 cursor-pointer group text-left flex flex-col h-full justify-between focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                      >
                        <div className="space-y-2">
                          {/* Cabecera: Estado y fecha de vencimiento */}
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 border ${statusBadgeClass}`}
                            >
                              {statusLabel}
                            </span>

                            <span className="text-xs text-slate-500 flex items-center gap-1.5 font-medium">
                              <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                              <span>{task.dueDate ? `Vence el ${formatTaskDueDate(task.dueDate)}` : 'Sin fecha límite'}</span>
                            </span>
                          </div>

                          {/* Bloque central: Título y descripción secundaria */}
                          <div className="min-h-[44px] flex flex-col justify-center">
                            <h4 className="text-sm sm:text-base font-semibold text-slate-900 group-hover:text-purple-900 transition-colors tracking-tight line-clamp-1">
                              {task.title}
                            </h4>
                            {task.description && (
                              <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                {task.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Pie de tarjeta: Enlace de acción alineado con jerarquía visual */}
                        <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-end text-xs">
                          {isGraded ? (
                            <span className="text-slate-500 font-medium flex items-center gap-1 group-hover:text-slate-800 group-hover:translate-x-0.5 transition-all">
                              <span>Ver calificaciones</span>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition-colors" aria-hidden="true" />
                            </span>
                          ) : (
                            <span className="text-purple-700 font-semibold flex items-center gap-1 group-hover:text-purple-900 group-hover:translate-x-0.5 transition-all">
                              <span>Calificar alumnos</span>
                              <ChevronRight className="w-3.5 h-3.5 text-purple-600 group-hover:text-purple-800 transition-colors" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* VISTA 3: NOTAS APELADAS */}
      {/* ============================================================ */}
      {activeTab === 'appeals' && (
        <VistaApelacionesDocente
          appeals={appeals}
          students={students}
          tasks={tasks}
          subjects={subjects}
          grades={grades}
          teacherClasses={teacherClasses}
          activeTeacherId={activeTeacherId}
          onOpenAppealModal={(appeal) => setSelectedAppeal(appeal)}
          onBackToClasses={() => handleTabChange('classes')}
        />
      )}

      {/* ============================================================ */}
      {/* MODAL 1: CALIFICACIÓN DE ALUMNOS */}
      {/* ============================================================ */}
      <ModalCalificacionDocente
        isOpen={Boolean(gradingTaskId && currentGradingTask)}
        onClose={() => {
          setGradingTaskId(null);
          setHighlightedStudentId(null);
        }}
        task={currentGradingTask}
        courseStudents={courseStudents}
        highlightedStudentId={highlightedStudentId}
        onSaveBatch={saveGradesBatch}
        onUpdateStudentGrade={updateStudentGrade}
        onNotifyGuardian={notifyGuardian}
      />

      {/* ============================================================ */}
      {/* MODAL 2: CREAR NUEVA TAREA */}
      {/* ============================================================ */}
      <ModalNuevaActividadDocente
        isOpen={showNewTaskModal && Boolean(currentClass)}
        onClose={() => setShowNewTaskModal(false)}
        currentClass={currentClass}
        onCreateTask={handleCreateTask}
      />

      {/* ============================================================ */}
      {/* MODAL 3: CONTROL DE ASISTENCIA */}
      {/* ============================================================ */}
      <ModalAsistenciaDocente
        isOpen={showAttendanceModal && Boolean(currentClass)}
        onClose={() => setShowAttendanceModal(false)}
        currentClass={currentClass}
        students={currentClassStudents}
        attendanceLookup={attendanceLookup}
        activeTeacherId={activeTeacherId}
        saveAttendance={saveAttendance}
        saveAttendanceBatch={saveAttendanceBatch}
      />

      {/* ============================================================ */}
      {/* MODAL 4: GESTIÓN DE APELACIÓN DE NOTA */}
      {/* ============================================================ */}
      <ModalApelacionDocente
        isOpen={Boolean(selectedAppeal)}
        onClose={() => setSelectedAppeal(null)}
        appeal={selectedAppeal}
        student={appealStudent}
        task={appealTask}
        onResolve={resolveGradeAppeal}
      />
    </div>
  );
}
