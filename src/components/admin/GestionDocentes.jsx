import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  BookOpen,
  Plus,
  Trash2,
  Edit3,
  Search,
  UserPlus,
  Mail,
  Phone,
  CreditCard,
  Check,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';
import Swal from '../../utils/swal';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../context/AppContext';
import BannerAdmin from './BannerAdmin';
import { ModalBase, EncabezadoModalBase } from '../comunes/ModalBase';

export default function GestionDocentes() {
  const {
    teachers,
    subjects,
    grades,
    teacherAssignments,
    saveProfile,
    removeProfile,
    saveTeacherSubjects,
    loadData,
    navigateAdmin
  } = useApp();

  const [selectedTeacherId, setSelectedTeacherId] = useState(() => teachers[0]?.id || '');
  const [teacherSearch, setTeacherSearch] = useState('');

  const [isCreateTeacherOpen, setIsCreateTeacherOpen] = useState(false);
  const [isEditTeacherOpen, setIsEditTeacherOpen] = useState(false);
  const [teacherFormData, setTeacherFormData] = useState({
    fullName: '',
    email: '',
    documentNumber: '',
    phone: '',
    selectedSubjectIds: []
  });
  const [isSavingTeacher, setIsSavingTeacher] = useState(false);

  const activeTeacher = useMemo(() => {
    return teachers.find(t => t.id === selectedTeacherId) || teachers[0] || null;
  }, [teachers, selectedTeacherId]);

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

  const teacherAssignmentsList = useMemo(() => {
    if (!activeTeacher) return [];
    return teacherAssignments.filter(a => a.teacher_id === activeTeacher.id);
  }, [teacherAssignments, activeTeacher]);

  const handleOpenCreateTeacher = () => {
    setTeacherFormData({
      fullName: '',
      email: '',
      documentNumber: '',
      phone: '',
      selectedSubjectIds: []
    });
    setIsCreateTeacherOpen(true);
  };

  const handleOpenEditTeacher = (t) => {
    setTeacherFormData({
      fullName: t.name || '',
      email: t.email || '',
      documentNumber: t.documentNumber || '',
      phone: t.phone || '',
      selectedSubjectIds: t.subjectIds || []
    });
    setIsEditTeacherOpen(true);
  };

  const handleSaveNewTeacher = async (e) => {
    e.preventDefault();
    if (!teacherFormData.fullName.trim()) {
      Swal.fire({ title: 'Campo requerido', text: 'El nombre completo es obligatorio.', icon: 'warning' });
      return;
    }
    if (!teacherFormData.documentNumber.trim() || teacherFormData.documentNumber.trim().length < 6) {
      Swal.fire({
        title: 'Cédula obligatoria',
        text: 'El documento (CC) debe tener al menos 6 dígitos para la contraseña inicial.',
        icon: 'warning'
      });
      return;
    }

    setIsSavingTeacher(true);
    try {
      const generatedEmail = teacherFormData.email.trim()
        ? teacherFormData.email.trim().toLowerCase()
        : `profesor.${teacherFormData.documentNumber.trim()}@colegioejemplo.edu.co`;

      const { data: createdTeacherId, error: rpcError } = await supabase.rpc('crear_usuario_por_admin', {
        p_full_name: teacherFormData.fullName.trim(),
        p_email: generatedEmail,
        p_document_number: teacherFormData.documentNumber.trim(),
        p_phone: teacherFormData.phone.trim() || null,
        p_role: 'teacher'
      });

      if (rpcError) throw rpcError;

      // Usar el UUID devuelto por el RPC: `teachers` en este closure aún no incluye al nuevo docente
      if (createdTeacherId && teacherFormData.selectedSubjectIds?.length > 0) {
        await saveTeacherSubjects(createdTeacherId, teacherFormData.selectedSubjectIds);
      }

      await loadData();
      if (createdTeacherId) {
        setSelectedTeacherId(createdTeacherId);
      }
      setIsCreateTeacherOpen(false);
      Swal.fire({
        title: '¡Docente Registrado!',
        text: `El profesor "${teacherFormData.fullName.trim()}" ha sido registrado correctamente en la planta docente.`,
        icon: 'success',
        timer: 2200,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al registrar',
        text: err.message || 'No se pudo crear el profesor.',
        icon: 'error'
      });
    } finally {
      setIsSavingTeacher(false);
    }
  };

  const handleSaveEditTeacher = async (e) => {
    e.preventDefault();
    if (!activeTeacher) return;
    if (!teacherFormData.fullName.trim()) {
      Swal.fire({ title: 'Campo requerido', text: 'El nombre es obligatorio.', icon: 'warning' });
      return;
    }

    setIsSavingTeacher(true);
    try {
      await saveProfile(
        {
          fullName: teacherFormData.fullName.trim(),
          email: teacherFormData.email?.trim() || null,
          documentNumber: teacherFormData.documentNumber?.trim() || null,
          phone: teacherFormData.phone?.trim() || null
        },
        activeTeacher.id,
        'teacher'
      );
      await saveTeacherSubjects(activeTeacher.id, teacherFormData.selectedSubjectIds || []);
      await loadData();
      setIsEditTeacherOpen(false);
      Swal.fire({
        title: '¡Docente Actualizado!',
        text: 'La información del profesor y sus competencias curriculares fueron actualizadas.',
        icon: 'success',
        timer: 1900,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al actualizar',
        text: err.message || 'No se pudieron guardar los cambios del docente.',
        icon: 'error'
      });
    } finally {
      setIsSavingTeacher(false);
    }
  };

  const handleDeleteTeacher = async (t) => {
    if (!t) return;
    const directed = grades.filter(g => g.directorId === t.id || g.director_id === t.id);
    if (directed.length > 0) {
      Swal.fire({
        title: 'No se puede eliminar',
        text: `El docente es director del curso ${directed.map(d => d.name).join(', ')}. Asigna otro director antes de darlo de baja.`,
        icon: 'warning'
      });
      return;
    }

    const tAssignments = teacherAssignments.filter(a => a.teacher_id === t.id);
    const result = await Swal.fire({
      title: `¿Eliminar a ${t.name}?`,
      text: tAssignments.length > 0
        ? `Tiene ${tAssignments.length} clase(s) asignadas. Estas asignaciones serán desvinculadas.`
        : 'Esta acción cancelará su cuenta y credenciales de acceso.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar docente',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48'
    });

    if (!result.isConfirmed) return;

    try {
      await removeProfile(t.id, 'teacher');
      await loadData();
      Swal.fire({
        title: 'Docente Eliminado',
        text: 'El perfil fue retirado de la planta docente.',
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al eliminar',
        text: err.message || 'No se pudo retirar el docente.',
        icon: 'error'
      });
    }
  };

  const renderSubjectSelector = () => (
    <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-100 space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-purple-600" />
          Materias de Competencia / Especialidad:
        </label>
        <span className="text-[11px] font-bold text-purple-700">
          {teacherFormData.selectedSubjectIds.length} seleccionada(s)
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5 pt-1 max-h-40 overflow-y-auto">
        {subjects.map(s => {
          const isSelected = teacherFormData.selectedSubjectIds.includes(s.id);
          return (
            <button
              type="button"
              key={s.id}
              onClick={() => {
                const cur = teacherFormData.selectedSubjectIds;
                const next = isSelected ? cur.filter(id => id !== s.id) : [...cur, s.id];
                setTeacherFormData(prev => ({ ...prev, selectedSubjectIds: next }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                isSelected
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:border-purple-300'
              }`}
            >
              {isSelected ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5 text-slate-400" />}
              {s.name}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full animate-in fade-in duration-150">
      <BannerAdmin
        icon={GraduationCap}
        category="Talento Humano y Especialidades"
        title="Planta Docente"
        subtitle="Registra profesores, administra sus datos de acceso y asigna sus áreas curriculares de competencia."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Selector de Profesores con Buscador y Botón de Registro */}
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
                onClick={handleOpenCreateTeacher}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Nuevo</span>
              </button>
            </div>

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
                    onClick={() => setSelectedTeacherId(t.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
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
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        isSelected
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

        {/* Ficha del Docente Seleccionado y Resumen de Carga */}
        <div className="lg:col-span-8 space-y-6">
          {activeTeacher ? (
            <>
              <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-3 border-b border-purple-50">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                        <GraduationCap className="w-5 h-5 text-purple-600" />
                        {activeTeacher.name}
                      </h3>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                        {teacherAssignmentsList.length} {teacherAssignmentsList.length === 1 ? 'clase' : 'clases'}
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
                      onClick={() => handleOpenEditTeacher(activeTeacher)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs border border-purple-200 transition-colors cursor-pointer"
                      title="Modificar datos y asignaturas de competencia del docente"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTeacher(activeTeacher)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition-colors cursor-pointer"
                      title="Dar de baja a este profesor"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>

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
                        Sin especialidades vinculadas (puede editar para asignar áreas).
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Resumen de solo lectura de carga actual */}
              <div className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className="font-black text-slate-900 text-sm">
                    Carga Académica Actual ({teacherAssignmentsList.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => navigateAdmin('gestion-academica')}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-700 hover:text-purple-900 cursor-pointer self-start sm:self-auto"
                  >
                    <span>Gestionar carga en Asignación Académica</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {teacherAssignmentsList.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {teacherAssignmentsList.map(a => {
                      const courseObj = grades.find(g => g.id === a.class_group_id);
                      const subjectObj = subjects.find(s => s.id === a.subject_id);

                      return (
                        <div
                          key={a.id || `${a.class_group_id}-${a.subject_id}`}
                          className="p-4 rounded-2xl border border-purple-100 bg-purple-50/40 space-y-1 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-200/80 text-purple-900">
                              {courseObj?.name || 'Curso'}
                            </span>
                            <span className="text-[11px] font-bold text-purple-700">
                              {Number(a.weekly_hours || 2)}h/sem
                            </span>
                          </div>
                          <h5 className="font-bold text-sm text-slate-900 truncate">
                            {subjectObj?.name || 'Materia'}
                          </h5>
                          <p className="text-[11px] text-slate-500">
                            Aula: {courseObj?.salon || 'Sin aula'} · {courseObj?.totalStudents || 0} estudiantes
                          </p>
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
            <div className="bg-white rounded-3xl border border-purple-100 p-8 shadow-xs text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
                <GraduationCap className="w-6 h-6" />
              </div>
              <h3 className="font-black text-slate-900 text-base">Aún no hay docentes registrados</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Registra al primer profesor para asignarle sus especialidades y habilitarlo en Asignación Académica.
              </p>
              <button
                type="button"
                onClick={handleOpenCreateTeacher}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Registrar Primer Profesor</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: REGISTRAR NUEVO DOCENTE */}
      <ModalBase
        isOpen={Boolean(isCreateTeacherOpen)}
        onClose={() => setIsCreateTeacherOpen(false)}
        size="lg"
        labelledBy="create-teacher-modal-title"
        preventClose={isSavingTeacher}
      >
        <EncabezadoModalBase
          titleId="create-teacher-modal-title"
          title="Registrar Nuevo Profesor"
          subtitle="Añade un nuevo docente a la planta institucional."
          icon={<UserPlus className="w-5 h-5" />}
          onClose={() => setIsCreateTeacherOpen(false)}
          closeDisabled={isSavingTeacher}
          className="px-6 py-5"
        />

        <form onSubmit={handleSaveNewTeacher} className="flex flex-col flex-1 overflow-hidden">
          <div className="modal-scrollable-content p-6 space-y-4 overflow-y-auto">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nombre completo <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="text"
                value={teacherFormData.fullName}
                onChange={e => setTeacherFormData(prev => ({ ...prev, fullName: e.target.value }))}
                placeholder="Ej. Profesor Carlos Ruiz"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Cédula / Documento (CC) <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="text"
                value={teacherFormData.documentNumber}
                onChange={e => setTeacherFormData(prev => ({ ...prev, documentNumber: e.target.value }))}
                placeholder="Número de cédula (mínimo 6 dígitos)"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
              <p className="text-[11px] text-purple-700 mt-1">
                ℹ️ La cédula será la contraseña inicial de acceso del docente.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Correo electrónico <span className="text-slate-400 font-normal">(opcional)</span>
              </label>
              <input
                type="email"
                value={teacherFormData.email}
                onChange={e => setTeacherFormData(prev => ({ ...prev, email: e.target.value }))}
                placeholder="carlos.ruiz@colegio.edu.co"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Teléfono
              </label>
              <input
                type="tel"
                value={teacherFormData.phone}
                onChange={e => setTeacherFormData(prev => ({ ...prev, phone: e.target.value }))}
                placeholder="Ej. +57 310 123 4567"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            {renderSubjectSelector()}
          </div>

          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsCreateTeacherOpen(false)}
              disabled={isSavingTeacher}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSavingTeacher}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
            >
              {isSavingTeacher ? 'Registrando...' : 'Registrar Docente'}
            </button>
          </div>
        </form>
      </ModalBase>

      {/* MODAL: EDITAR DOCENTE */}
      <ModalBase
        isOpen={Boolean(isEditTeacherOpen)}
        onClose={() => setIsEditTeacherOpen(false)}
        size="lg"
        labelledBy="edit-teacher-modal-title"
        preventClose={isSavingTeacher}
      >
        <EncabezadoModalBase
          titleId="edit-teacher-modal-title"
          title="Editar Información del Profesor"
          subtitle="Actualiza los datos y materias de competencia."
          icon={<Edit3 className="w-5 h-5" />}
          onClose={() => setIsEditTeacherOpen(false)}
          closeDisabled={isSavingTeacher}
          className="px-6 py-5"
        />

        <form onSubmit={handleSaveEditTeacher} className="flex flex-col flex-1 overflow-hidden">
          <div className="modal-scrollable-content p-6 space-y-4 overflow-y-auto">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nombre completo <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="text"
                value={teacherFormData.fullName}
                onChange={e => setTeacherFormData(prev => ({ ...prev, fullName: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Cédula / Documento (CC)
              </label>
              <input
                type="text"
                value={teacherFormData.documentNumber}
                onChange={e => setTeacherFormData(prev => ({ ...prev, documentNumber: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                value={teacherFormData.email}
                onChange={e => setTeacherFormData(prev => ({ ...prev, email: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Teléfono
              </label>
              <input
                type="tel"
                value={teacherFormData.phone}
                onChange={e => setTeacherFormData(prev => ({ ...prev, phone: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
            </div>

            {renderSubjectSelector()}
          </div>

          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsEditTeacherOpen(false)}
              disabled={isSavingTeacher}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSavingTeacher}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
            >
              {isSavingTeacher ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </form>
      </ModalBase>
    </div>
  );
}
