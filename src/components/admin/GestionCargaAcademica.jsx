import React, { useState, useMemo } from 'react';
import {
  Briefcase,
  Building2,
  BookOpen,
  GraduationCap,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Search,
  Mail,
  Phone,
  CreditCard,
  ArrowRight
} from 'lucide-react';
import Swal from '../../utils/swal';
import { useApp } from '../../context/AppContext';
import BannerAdmin, { PestanasBanner } from './BannerAdmin';

export default function GestionCargaAcademica() {
  const {
    grades,
    subjects,
    teachers,
    teacherAssignments,
    assignTeacherToCourse,
    removeAcademicAssignment,
    navigateAdmin
  } = useApp();

  // Modo de visualización: 'byCourse' (Por Salón / Curso) | 'byTeacher' (Por Docente)
  const [viewMode, setViewMode] = useState('byCourse');

  // Curso seleccionado
  const [selectedCourseId, setSelectedCourseId] = useState(() => grades[0]?.id || '');
  // Docente seleccionado en vista por docente
  const [selectedTeacherId, setSelectedTeacherId] = useState(() => teachers[0]?.id || '');

  // Formulario de nueva asignación en vista por curso
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formWeeklyHours, setFormWeeklyHours] = useState(2);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Buscador de docentes en pestaña "Por Docente"
  const [teacherSearch, setTeacherSearch] = useState('');

  // Formulario de asignación rápida desde la ficha del docente
  const [assignFromTeacherCourseId, setAssignFromTeacherCourseId] = useState('');
  const [assignFromTeacherSubjectId, setAssignFromTeacherSubjectId] = useState('');
  const [assignFromTeacherWeeklyHours, setAssignFromTeacherWeeklyHours] = useState(2);
  const [isAssigningFromTeacher, setIsAssigningFromTeacher] = useState(false);

  // Filtro de búsqueda en la lista de cursos
  const [courseSearch, setCourseSearch] = useState('');

  // Resolver curso activo
  const activeCourse = useMemo(() => {
    return grades.find(g => g.id === selectedCourseId) || grades[0] || null;
  }, [grades, selectedCourseId]);

  // Cursos filtrados por buscador
  const filteredCourses = useMemo(() => {
    if (!courseSearch.trim()) return grades;
    const q = courseSearch.toLowerCase();
    return grades.filter(
      g => g.name.toLowerCase().includes(q) || (g.salon && g.salon.toLowerCase().includes(q))
    );
  }, [grades, courseSearch]);

  // Asignaciones del curso activo
  const courseAssignments = useMemo(() => {
    if (!activeCourse) return [];
    return teacherAssignments.filter(a => a.class_group_id === activeCourse.id);
  }, [teacherAssignments, activeCourse]);

  // IDs de materias ya asignadas a este curso
  const assignedSubjectIds = useMemo(() => {
    return new Set(courseAssignments.map(a => a.subject_id));
  }, [courseAssignments]);

  // Materias aún disponibles para agregar al curso
  const availableSubjectsForCourse = useMemo(() => {
    return subjects.filter(s => !assignedSubjectIds.has(s.id));
  }, [subjects, assignedSubjectIds]);

  // Docente activo para vista por profesor
  const activeTeacher = useMemo(() => {
    return teachers.find(t => t.id === selectedTeacherId) || teachers[0] || null;
  }, [teachers, selectedTeacherId]);

  // Profesores filtrados por buscador en la lista de docentes
  const filteredTeachers = useMemo(() => {
    if (!teacherSearch.trim()) return teachers;
    const q = teacherSearch.toLowerCase();
    return teachers.filter(
      t =>
        t.name.toLowerCase().includes(q) ||
        (t.documentNumber && t.documentNumber.includes(q)) ||
        (t.email && t.email.toLowerCase().includes(q))
    );
  }, [teachers, teacherSearch]);

  // Docentes con competencia / especialidad para la materia seleccionada
  const competentTeachers = useMemo(() => {
    if (!formSubjectId) return teachers;
    return teachers.filter(t => t.subjectIds && t.subjectIds.includes(formSubjectId));
  }, [teachers, formSubjectId]);

  const otherTeachers = useMemo(() => {
    if (!formSubjectId) return [];
    return teachers.filter(t => !t.subjectIds || !t.subjectIds.includes(formSubjectId));
  }, [teachers, formSubjectId]);

  // Materias disponibles en el curso seleccionado en la vista por docente
  const availableSubjectsForTeacherAssign = useMemo(() => {
    if (!assignFromTeacherCourseId) return [];
    const assignedInThatCourse = new Set(
      teacherAssignments
        .filter(a => a.class_group_id === assignFromTeacherCourseId)
        .map(a => a.subject_id)
    );
    return subjects.filter(s => !assignedInThatCourse.has(s.id));
  }, [subjects, teacherAssignments, assignFromTeacherCourseId]);

  // Asignaciones del docente activo
  const teacherAssignmentsList = useMemo(() => {
    if (!activeTeacher) return [];
    return teacherAssignments.filter(a => a.teacher_id === activeTeacher.id);
  }, [teacherAssignments, activeTeacher]);

  const handleAssignFromTeacher = async (e) => {
    e.preventDefault();
    if (!activeTeacher || !assignFromTeacherCourseId || !assignFromTeacherSubjectId) return;
    setIsAssigningFromTeacher(true);
    try {
      await assignTeacherToCourse({
        courseId: assignFromTeacherCourseId,
        subjectId: assignFromTeacherSubjectId,
        teacherId: activeTeacher.id,
        weeklyHours: assignFromTeacherWeeklyHours
      });
      setAssignFromTeacherSubjectId('');
      setAssignFromTeacherWeeklyHours(2);
      Swal.fire({
        title: 'Clase Asignada',
        text: `Se vinculó la materia con el docente ${activeTeacher.name}.`,
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al vincular clase',
        text: err.message || 'No se pudo completar la asignación.',
        icon: 'error'
      });
    } finally {
      setIsAssigningFromTeacher(false);
    }
  };

  // Manejar asignación académica
  const handleAssign = async (e) => {
    e.preventDefault();
    if (!activeCourse) {
      setFormError('Por favor selecciona un curso válido.');
      return;
    }
    if (!formSubjectId) {
      setFormError('Debes seleccionar una materia.');
      return;
    }
    if (!formTeacherId) {
      setFormError('Debes seleccionar el docente responsable.');
      return;
    }

    setIsSubmitting(true);
    setFormError('');

    try {
      await assignTeacherToCourse({
        courseId: activeCourse.id,
        subjectId: formSubjectId,
        teacherId: formTeacherId,
        weeklyHours: formWeeklyHours
      });

      const subjectObj = subjects.find(s => s.id === formSubjectId);
      const teacherObj = teachers.find(t => t.id === formTeacherId);

      setFormSubjectId('');
      setFormTeacherId('');
      setFormWeeklyHours(2);

      Swal.fire({
        title: 'Materia y Docente Asignados',
        html: `Se vinculó exitosamente <strong>${subjectObj?.name || 'la materia'}</strong> con el docente <strong>${teacherObj?.name || 'profesor'}</strong> en <strong>${activeCourse.name}</strong>.`,
        icon: 'success',
        timer: 2300,
        showConfirmButton: false
      });
    } catch (err) {
      setFormError(err.message || 'Error al guardar la asignación académica.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reasignar docente en línea
  const handleReassignTeacher = async (assignment, newTeacherId) => {
    if (!newTeacherId || newTeacherId === assignment.teacher_id) return;
    try {
      await assignTeacherToCourse({
        courseId: assignment.class_group_id,
        subjectId: assignment.subject_id,
        teacherId: newTeacherId,
        weeklyHours: assignment.weekly_hours
      });

      const teacherObj = teachers.find(t => t.id === newTeacherId);
      Swal.fire({
        title: 'Docente Actualizado',
        text: `La materia fue reasignada a ${teacherObj?.name || 'nuevo docente'}.`,
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al reasignar',
        text: err.message || 'No se pudo actualizar el docente.',
        icon: 'error',
        confirmButtonColor: '#7c3aed'
      });
    }
  };

  // Actualizar intensidad horaria semanal en línea
  const handleChangeWeeklyHours = async (assignment, nextHoursRaw) => {
    const nextHours = Math.max(1, Math.min(20, Number(nextHoursRaw) || 2));
    if (nextHours === Number(assignment.weekly_hours || 2)) return;
    try {
      await assignTeacherToCourse({
        courseId: assignment.class_group_id,
        subjectId: assignment.subject_id,
        teacherId: assignment.teacher_id,
        weeklyHours: nextHours
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al actualizar horas',
        text: err.message || 'No se pudo guardar la intensidad horaria.',
        icon: 'error'
      });
    }
  };

  // Remover asignación académica
  const handleRemoveAssignment = async (assignment) => {
    const subjectObj = subjects.find(s => s.id === assignment.subject_id);
    const teacherObj = teachers.find(t => t.id === assignment.teacher_id);
    const courseObj = grades.find(g => g.id === assignment.class_group_id);

    const result = await Swal.fire({
      title: '¿Remover materia del curso?',
      html: `
        <div class="text-left space-y-2 text-sm text-slate-600">
          <p>Estás a punto de retirar <strong>${subjectObj?.name || 'esta materia'}</strong> del plan de estudios de <strong>${courseObj?.name || 'este curso'}</strong>.</p>
          <p class="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
            ⚠️ El docente <strong>${teacherObj?.name || 'asignado'}</strong> dejará de tener acceso a este salón para calificar y pasar asistencia en esta asignatura.
          </p>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, remover asignación',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (!result.isConfirmed) return;

    try {
      await removeAcademicAssignment({
        courseId: assignment.class_group_id,
        subjectId: assignment.subject_id,
        assignmentId: assignment.id
      });

      Swal.fire({
        title: 'Asignación Removida',
        text: 'La materia fue desvinculada del curso.',
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al retirar materia',
        text: err.message || 'No se pudo retirar la asignación.',
        icon: 'error',
        confirmButtonColor: '#7c3aed'
      });
    }
  };

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full animate-in fade-in duration-150">
      {/* 1. Banner estandarizado del módulo */}
      <BannerAdmin
        icon={Briefcase}
        category="Gestión Curricular y Carga Docente"
        title="Asignación Académica"
        subtitle="Configura las materias de cada curso y asigna al profesor."
      >
        <PestanasBanner
          tabs={[
            { id: 'byCourse', label: 'Por Salón / Curso', icon: Building2 },
            { id: 'byTeacher', label: 'Por Docente', icon: GraduationCap }
          ]}
          active={viewMode}
          onChange={setViewMode}
        />
      </BannerAdmin>

      {/* ========================================================================= */}
      {/* VISTA 1: POR SALÓN / CURSO                                                */}
      {/* ========================================================================= */}
      {viewMode === 'byCourse' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna Izquierda (4 cols): Selector de Cursos */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-3xl border border-purple-100 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-purple-600" />
                  Salones y Cursos
                </h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700">
                  {grades.length} activos
                </span>
              </div>

              {/* Buscador de cursos */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar curso o aula..."
                  value={courseSearch}
                  onChange={e => setCourseSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Lista interactiva de cursos */}
              <div className="space-y-1.5 max-h-[480px] overflow-y-auto pr-1 scrollbar-thin">
                {filteredCourses.map(c => {
                  const isSelected = c.id === activeCourse?.id;
                  const cCount = teacherAssignments.filter(a => a.class_group_id === c.id).length;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(c.id);
                        setFormSubjectId('');
                        setFormTeacherId('');
                        setFormError('');
                      }}
                      className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${isSelected
                        ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                        : 'bg-white hover:bg-purple-50/60 border-slate-200/80 text-slate-800'
                        }`}
                    >
                      <div className="min-w-0">
                        <div className="font-black text-sm truncate">{c.name}</div>
                        <div className={`text-[11px] truncate flex items-center gap-1.5 mt-0.5 ${isSelected ? 'text-purple-200' : 'text-slate-500'}`}>
                          <span>Aula: {c.salon || 'Sin aula'}</span>
                          <span>·</span>
                          <span>{c.totalStudents} est.</span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${isSelected
                            ? 'bg-white/20 text-white'
                            : cCount > 0
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-slate-100 text-slate-500'
                            }`}
                        >
                          {cCount} {cCount === 1 ? 'materia' : 'materias'}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {filteredCourses.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No se encontraron cursos que coincidan con la búsqueda.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Columna Derecha (8 cols): Plan de Estudios y Asignaciones del Curso */}
          <div className="lg:col-span-8 space-y-6">
            {activeCourse ? (
              <>
                {/* Ficha Resumen del Curso Seleccionado */}
                <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-black text-slate-900 tracking-tight">
                        {activeCourse.name}
                      </h3>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                        Sección {activeCourse.section}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                      <span>Aula física: <strong className="text-slate-800">{activeCourse.salon}</strong></span>
                      <span>·</span>
                      <span>Estudiantes matriculados: <strong className="text-slate-800">{activeCourse.totalStudents}</strong></span>
                    </p>
                  </div>


                </div>

                {/* Formulario: Asignar Nueva Materia y Docente al Curso */}
                <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                        <Plus className="w-4 h-4 text-purple-600" />
                        Agregar Asignatura y Asignar Docente
                      </h4>

                    </div>
                  </div>

                  {formError && (
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 font-semibold flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <form onSubmit={handleAssign} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    {/* Materia */}
                    <div className="sm:col-span-4 space-y-1">
                      <label htmlFor="assign-subject" className="block text-xs font-bold text-slate-700">Materia</label>
                      <select
                        id="assign-subject"
                        required
                        value={formSubjectId}
                        onChange={e => {
                          setFormSubjectId(e.target.value);
                          setFormError('');
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 ${
                          formSubjectId ? 'font-bold text-slate-800' : 'font-normal text-slate-400/75'
                        }`}
                      >
                        <option value="" className="text-slate-400 font-normal">-- Seleccionar Asignatura --</option>
                        {availableSubjectsForCourse.map(s => (
                          <option key={s.id} value={s.id} className="text-slate-800 font-semibold">
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Docente */}
                    <div className="sm:col-span-4 space-y-1">
                      <label htmlFor="assign-teacher" className="block text-xs font-bold text-slate-700">Docente Responsable</label>
                      <select
                        id="assign-teacher"
                        required
                        value={formTeacherId}
                        onChange={e => {
                          setFormTeacherId(e.target.value);
                          setFormError('');
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 ${
                          formTeacherId ? 'font-bold text-slate-800' : 'font-normal text-slate-400/75'
                        }`}
                      >
                        <option value="" className="text-slate-400 font-normal">-- Seleccionar Docente --</option>
                        {formSubjectId && competentTeachers.length > 0 && (
                          <optgroup label="Docentes con Especialidad / Competencia" className="text-slate-800 font-semibold">
                            {competentTeachers.map(t => (
                              <option key={t.id} value={t.id} className="text-slate-800 font-semibold">
                                {t.name} ★ (Especialista)
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup
                          label={formSubjectId && competentTeachers.length > 0 ? "Otros Docentes Disponibles" : "Docentes Disponibles"}
                          className="text-slate-800 font-semibold"
                        >
                          {(formSubjectId && competentTeachers.length > 0 ? otherTeachers : teachers).map(t => (
                            <option key={t.id} value={t.id} className="text-slate-800 font-semibold">
                              {t.name}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    {/* Horas semanales */}
                    <div className="sm:col-span-2 space-y-1">
                      <label htmlFor="assign-hours" className="block text-xs font-bold text-slate-700">Horas/sem</label>
                      <select
                        id="assign-hours"
                        value={formWeeklyHours}
                        onChange={e => setFormWeeklyHours(Number(e.target.value))}
                        className="w-full px-2.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                        title="Bloques semanales para el generador automático de horarios"
                      >
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map(hr => (
                          <option key={hr} value={hr}>
                            {hr} {hr === 1 ? 'hora' : 'horas'}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Botón */}
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={isSubmitting || !formSubjectId || !formTeacherId}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition-all shadow-xs cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isSubmitting ? 'Vinculando...' : 'Asignar'}</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Lista de Materias y Profesores Asignados al Curso */}
                <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-purple-50 pb-3">
                    <div>
                      <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-purple-600" />
                        Plan de Estudios Asignado ({courseAssignments.length} materias)
                      </h4>

                    </div>
                  </div>

                  {courseAssignments.length > 0 ? (
                    <div className="divide-y divide-purple-50/70">
                      {courseAssignments.map(assignment => {
                        const subjectObj = subjects.find(s => s.id === assignment.subject_id);

                        return (
                          <div
                            key={assignment.id || `${assignment.class_group_id}-${assignment.subject_id}`}
                            className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 rounded-2xl px-2 transition-colors"
                          >
                            {/* Información de la Materia con Icono Limpio (Sin colisión de texto) */}
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-2xl bg-purple-100 flex items-center justify-center text-purple-700 shrink-0">
                                <BookOpen className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <h5 className="font-bold text-sm text-slate-900 truncate">
                                  {subjectObj?.name || 'Materia desconocida'}
                                </h5>
                                <p className="text-[11px] text-slate-500">
                                  Plan curricular · {activeCourse.name}
                                </p>
                              </div>
                            </div>

                            {/* Docente Asignado + intensidad horaria semanal con edición rápida */}
                            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-between sm:justify-end">
                              <select
                                aria-label={`Horas semanales de ${subjectObj?.name || 'materia'}`}
                                value={Number(assignment.weekly_hours || 2)}
                                onChange={e => handleChangeWeeklyHours(assignment, e.target.value)}
                                className="bg-purple-50 px-2.5 py-1.5 rounded-xl border border-purple-200/80 text-[11px] font-bold text-purple-900 focus:outline-hidden cursor-pointer"
                                title="Intensidad horaria semanal (para generación automática de horarios)"
                              >
                                {Array.from({ length: 12 }, (_, idx) => idx + 1).map(hr => (
                                  <option key={hr} value={hr}>
                                    {hr}h/sem
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200/80">
                                <GraduationCap className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <select
                                  value={assignment.teacher_id}
                                  onChange={e => handleReassignTeacher(assignment, e.target.value)}
                                  className="bg-transparent text-xs font-bold text-slate-800 focus:outline-hidden cursor-pointer"
                                  title="Cambiar docente responsable de esta materia"
                                >
                                  {teachers.map(t => (
                                    <option key={t.id} value={t.id}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Botón para remover */}
                              <button
                                type="button"
                                onClick={() => handleRemoveAssignment(assignment)}
                                className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                                title="Desvincular materia de este curso"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-10 text-center space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
                        <BookOpen className="w-6 h-6" />
                      </div>
                      <p className="font-bold text-slate-800 text-sm">Este curso aún no tiene materias asignadas</p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Utiliza el formulario superior para agregar asignaturas y vincular a los profesores responsables.
                      </p>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-center py-10 text-slate-500 text-sm">Selecciona un curso para gestionar su carga académica.</p>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 2: POR DOCENTE (CONSULTA Y ASIGNACIÓN DE CARGA HORARIA)            */}
      {/* ========================================================================= */}
      {viewMode === 'byTeacher' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Selector de Profesores con Buscador y Enlace a Planta Docente */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-3xl border border-purple-100 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-purple-600" />
                    Planta Docente
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    {teachers.length} profesores registrados
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigateAdmin('docentes')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-[11px] transition-colors cursor-pointer shrink-0"
                >
                  <span>Ir a Planta Docente</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {/* Buscador de docentes */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar docente o cédula..."
                  value={teacherSearch}
                  onChange={e => setTeacherSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="space-y-1.5 max-h-[480px] overflow-y-auto pr-1 scrollbar-thin">
                {filteredTeachers.map(t => {
                  const isSelected = t.id === activeTeacher?.id;
                  const tCount = teacherAssignments.filter(a => a.teacher_id === t.id).length;

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTeacherId(t.id);
                        setAssignFromTeacherSubjectId('');
                      }}
                      className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${isSelected
                        ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                        : 'bg-white hover:bg-purple-50/60 border-slate-200/80 text-slate-800'
                        }`}
                    >
                      <div className="min-w-0">
                        <div className="font-black text-sm truncate">{t.name}</div>
                        <div className={`text-[11px] truncate mt-0.5 ${isSelected ? 'text-purple-200' : 'text-slate-500'}`}>
                          {t.email || (t.documentNumber ? `CC: ${t.documentNumber}` : 'Docente')}
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${isSelected
                          ? 'bg-white/20 text-white'
                          : tCount > 0
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-slate-100 text-slate-500'
                          }`}
                      >
                        {tCount} {tCount === 1 ? 'grupo' : 'grupos'}
                      </span>
                    </button>
                  );
                })}

                {filteredTeachers.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No se encontraron docentes con ese criterio.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Carga Académica y Ficha del Docente Seleccionado */}
          <div className="lg:col-span-8 space-y-6">
            {activeTeacher ? (
              <>
                {/* Ficha Completa del Docente con Acciones de Edición y Eliminación */}
                <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-3 border-b border-purple-50">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                          <GraduationCap className="w-5 h-5 text-purple-600" />
                          {activeTeacher.name}
                        </h3>
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                          {teacherAssignmentsList.length} clases
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <span className="flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-purple-500" />
                          {activeTeacher.email || 'Sin correo registrado'}
                        </span>
                        <span>·</span>
                        <span className="flex items-center gap-1 font-mono text-[11px]">
                          <CreditCard className="w-3.5 h-3.5 text-purple-500" />
                          CC: {activeTeacher.documentNumber || 'No registrada'}
                        </span>
                        {activeTeacher.phone && (
                          <>
                            <span>·</span>
                            <span className="flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5 text-purple-500" />
                              {activeTeacher.phone}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigateAdmin('docentes')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs border border-purple-200 transition-colors cursor-pointer"
                        title="Administrar perfil y especialidades en Planta Docente"
                      >
                        <span>Editar en Planta Docente</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Especialidades / Competencias Curriculares del Docente */}
                  <div>
                    <h5 className="text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-purple-600" />
                      Especialidades y Áreas Curriculares Habilitadas:
                    </h5>
                    <div className="flex flex-wrap gap-1.5">
                      {activeTeacher.subjectIds && activeTeacher.subjectIds.length > 0 ? (
                        activeTeacher.subjectIds.map(sId => {
                          const sObj = subjects.find(s => s.id === sId);
                          return (
                            <span
                              key={sId}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-purple-100 text-purple-800 text-xs font-bold"
                            >
                              <CheckCircle2 className="w-3 h-3 text-purple-600" />
                              {sObj?.name || 'Materia'}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-xs text-amber-700 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200 font-medium">
                          Sin especialidades vinculadas (puedes asignarlas en Planta Docente).
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Formulario de Asignación Rápida a este Docente */}
                <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-3">
                  <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                    <Plus className="w-4 h-4 text-purple-600" />
                    Asignar Nueva Clase a {activeTeacher.name}
                  </h4>
                  <p className="text-xs text-slate-500">
                    Selecciona el curso y la materia disponible para vincular a este profesor.
                  </p>

                  <form onSubmit={handleAssignFromTeacher} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
                    <div className="sm:col-span-4 space-y-1">
                      <label htmlFor="teacher-assign-course" className="block text-xs font-bold text-slate-700">Curso / Salón</label>
                      <select
                        id="teacher-assign-course"
                        required
                        value={assignFromTeacherCourseId}
                        onChange={e => {
                          setAssignFromTeacherCourseId(e.target.value);
                          setAssignFromTeacherSubjectId('');
                        }}
                        className={`w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 ${
                          assignFromTeacherCourseId ? 'font-bold text-slate-800' : 'font-normal text-slate-400/75'
                        }`}
                      >
                        <option value="" className="text-slate-400 font-normal">-- Seleccionar Curso --</option>
                        {grades.map(g => (
                          <option key={g.id} value={g.id} className="text-slate-800 font-semibold">
                            {g.name} (Aula: {g.salon || 'N/A'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4 space-y-1">
                      <label htmlFor="teacher-assign-subject" className="block text-xs font-bold text-slate-700">Materia por Dictar</label>
                      <select
                        id="teacher-assign-subject"
                        required
                        disabled={!assignFromTeacherCourseId}
                        value={assignFromTeacherSubjectId}
                        onChange={e => setAssignFromTeacherSubjectId(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 disabled:bg-slate-100 disabled:text-slate-400 ${
                          assignFromTeacherSubjectId ? 'font-bold text-slate-800' : 'font-normal text-slate-400/75'
                        }`}
                      >
                        <option value="" className="text-slate-400 font-normal">-- Seleccionar Materia --</option>
                        {availableSubjectsForTeacherAssign.map(s => {
                          const isCompetent = activeTeacher.subjectIds?.includes(s.id);
                          return (
                            <option key={s.id} value={s.id} className="text-slate-800 font-semibold">
                              {s.name} {isCompetent ? '★ (Especialidad)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="sm:col-span-2 space-y-1">
                      <label htmlFor="teacher-assign-hours" className="block text-xs font-bold text-slate-700">Horas/sem</label>
                      <select
                        id="teacher-assign-hours"
                        value={assignFromTeacherWeeklyHours}
                        onChange={e => setAssignFromTeacherWeeklyHours(Number(e.target.value))}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      >
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map(hr => (
                          <option key={hr} value={hr}>
                            {hr}h/sem
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={isAssigningFromTeacher || !assignFromTeacherCourseId || !assignFromTeacherSubjectId}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition-all shadow-xs cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isAssigningFromTeacher ? 'Guardando...' : 'Asignar'}</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Lista de Grupos y Materias que Imparte este Docente */}
                <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4">
                  <h4 className="font-black text-slate-900 text-sm">
                    Clases Asignadas a este Docente ({teacherAssignmentsList.length})
                  </h4>

                  {teacherAssignmentsList.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {teacherAssignmentsList.map(a => {
                        const courseObj = grades.find(g => g.id === a.class_group_id);
                        const subjectObj = subjects.find(s => s.id === a.subject_id);

                        return (
                          <div
                            key={a.id || `${a.class_group_id}-${a.subject_id}`}
                            className="p-4 rounded-2xl border border-purple-100 bg-purple-50/40 hover:bg-purple-50/80 transition-all flex items-start justify-between gap-2"
                          >
                            <div className="space-y-1 min-w-0">
                              <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-200/80 text-purple-900">
                                {courseObj?.name || 'Curso'}
                              </span>
                              <h5 className="font-bold text-sm text-slate-900 truncate">
                                {subjectObj?.name || 'Materia'}
                              </h5>
                              <p className="text-[11px] text-slate-500">
                                Aula: {courseObj?.salon || 'Sin aula'} · {courseObj?.totalStudents || 0} estudiantes
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveAssignment(a)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
                              title="Retirar asignación"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500">
                      Este docente aún no tiene salones ni materias asignadas.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-center py-10 text-slate-500 text-sm">Selecciona un docente para ver su carga académica.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
