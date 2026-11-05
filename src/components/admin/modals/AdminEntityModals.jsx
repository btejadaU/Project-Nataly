import React from 'react';
import {
  Edit3,
  Save,
  Check,
  Plus,
  BookOpen,
  X,
  User,
  GraduationCap,
  Lock,
  CreditCard,
  Building2,
  Users,
  Search,
  UserPlus,
  Link2,
  Unlink
} from 'lucide-react';

export default function AdminEntityModals({
  // 1. Edit User Modal (Guardian / Teacher)
  isEditModalOpen,
  editingUser,
  handleCloseEditModal,
  isSubmittingEdit,
  handleSaveEditUser,
  editFormData,
  setEditFormData,
  subjects,

  // 2. Edit Student Modal
  isEditStudentModalOpen,
  editingStudent,
  handleCloseEditStudentModal,
  isSubmittingStudentEdit,
  handleSaveEditStudent,
  editStudentData,
  setEditStudentData,
  grades,
  guardianDisplayNameForStudentEdit,
  linkedGuardianForStudentEdit,
  setFamilySubTab,

  // 3. Link Student Modal
  linkingGuardian,
  handleCloseLinkStudentModal,
  isLinkingStudent,
  linkStudentSearch,
  setLinkStudentSearch,
  linkStudentFilter,
  setLinkStudentFilter,
  modalCounts,
  modalFilteredStudents,
  handleUnlinkStudent,
  handleConfirmLinkStudent,
  students,

  // 4. Salon Modal
  isSalonModalOpen,
  handleCloseSalonModal,
  editingSalon,
  isSubmittingSalon,
  handleSaveSalon,
  salonFormData,
  setSalonFormData,

  // 5. Grado Modal
  isGradoModalOpen,
  handleCloseGradoModal,
  editingGrado,
  isSubmittingGrado,
  handleSaveGrado,
  gradoFormData,
  setGradoFormData,

  // 6. Course Modal
  isCourseModalOpen,
  handleCloseCourseModal,
  editingCourse,
  isSubmittingCourse,
  handleSaveCourse,
  courseFormData,
  setCourseFormData,
  grados,
  salones,
  teachers
}) {
  return (
    <>
      {/* ============================================================ */}
      {/* MODAL DE EDICIÓN DE ACUDIENTE / DOCENTE */}
      {/* ============================================================ */}
      {isEditModalOpen && editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-modal-title"
          onClick={handleCloseEditModal}
        >
          <div
            className="relative w-full max-w-lg my-auto bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-6 py-5 border-b border-gray-100 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="edit-user-modal-title" className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    {editingUser.role === 'guardian' ? 'Editar Acudiente' : 'Editar Profesor'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {editingUser.role === 'guardian'
                      ? 'Actualiza los datos personales y de contacto del acudiente.'
                      : 'Actualiza la información y materias impartidas del docente.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseEditModal}
                disabled={isSubmittingEdit}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulario de edición */}
            <form onSubmit={handleSaveEditUser} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                {/* Nombre completo */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Nombre completo <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={editFormData.fullName}
                    onChange={e => setEditFormData(prev => ({ ...prev, fullName: e.target.value }))}
                    placeholder="Ej. Adriana Martínez"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                {/* Correo electrónico */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Correo electrónico <span className="text-slate-400 font-normal">(opcional)</span>
                  </label>
                  <input
                    type="email"
                    value={editFormData.email}
                    onChange={e => setEditFormData(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="ejemplo@colegio.edu.co"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                {/* CC / Cédula */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    CC / Cédula <span className="text-slate-400 font-normal">(identificación)</span>
                  </label>
                  <input
                    type="text"
                    value={editFormData.documentNumber}
                    onChange={e => setEditFormData(prev => ({ ...prev, documentNumber: e.target.value }))}
                    placeholder="Número de cédula (CC)"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                {/* Teléfono */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Teléfono
                  </label>
                  <input
                    type="tel"
                    value={editFormData.phone}
                    onChange={e => setEditFormData(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="Ej. +57 310 200 2003"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                {/* Asignación de materias si es profesor */}
                {editingUser.role === 'teacher' && (
                  <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-100 space-y-2 mt-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <BookOpen className="w-4 h-4 text-purple-600" />
                        Materias impartidas:
                      </label>
                      <span className="text-[11px] font-bold text-purple-700">
                        {(editFormData.selectedSubjectIds || []).length} seleccionada(s)
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1 max-h-40 overflow-y-auto">
                      {subjects.length === 0 && (
                        <p className="text-xs text-slate-400 italic">No hay materias registradas en el sistema.</p>
                      )}
                      {subjects.map(s => {
                        const isSelected = (editFormData.selectedSubjectIds || []).includes(s.id);
                        return (
                          <button
                            type="button"
                            key={s.id}
                            onClick={() => {
                              const current = editFormData.selectedSubjectIds || [];
                              const next = isSelected ? current.filter(id => id !== s.id) : [...current, s.id];
                              setEditFormData(prev => ({ ...prev, selectedSubjectIds: next }));
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${isSelected
                              ? 'bg-purple-600 text-white shadow-xs'
                              : 'bg-white text-slate-700 border border-slate-200 hover:border-purple-300'
                              }`}
                          >
                            {isSelected ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Acciones en el footer del modal */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseEditModal}
                  disabled={isSubmittingEdit}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
                >
                  {isSubmittingEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL DE EDICIÓN DE ESTUDIANTE */}
      {/* ============================================================ */}
      {isEditStudentModalOpen && editingStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-student-modal-title"
          onClick={handleCloseEditStudentModal}
        >
          <div
            className="relative w-full max-w-lg my-auto bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-6 py-5 border-b border-gray-100 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="edit-student-modal-title" className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    Editar Estudiante
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Actualiza los datos del alumno y curso asignado.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseEditStudentModal}
                disabled={isSubmittingStudentEdit}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulario de edición */}
            <form onSubmit={handleSaveEditStudent} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                {/* Nombre completo */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Nombre completo <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={editStudentData.name}
                    onChange={e => setEditStudentData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Nombre del alumno"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                {/* Código escolar (INEDIBLE) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                      Código escolar
                    </label>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                      🔒 Ineditable
                    </span>
                  </div>
                  <input
                    readOnly
                    disabled
                    type="text"
                    value={editStudentData.studentCode}
                    className="w-full rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm text-slate-600 font-mono cursor-not-allowed select-none focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    El código institucional de estudiante es permanente y no se puede modificar.
                  </p>
                </div>

                {/* Documento de Identidad / CC / DNI (OBLIGATORIO) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    CC / Tarjeta de Identidad / Documento (DNI) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={editStudentData.documentNumber}
                    onChange={e => setEditStudentData(prev => ({ ...prev, documentNumber: e.target.value }))}
                    placeholder="Número de documento de identidad"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                {/* Curso / Salón */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Curso asignado <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={editStudentData.gradeId}
                    onChange={e => setEditStudentData(prev => ({ ...prev, gradeId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  >
                    <option value="">Selecciona un curso</option>
                    {grades.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Acudiente vinculado (INEDIBLE - se gestiona desde el panel de Acudientes) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                      Acudiente vinculado
                    </label>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                      🔒 Ineditable
                    </span>
                  </div>

                  <div className="w-full rounded-xl border border-slate-200 bg-slate-100/80 p-3 text-sm text-slate-700 select-none">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          guardianDisplayNameForStudentEdit ? 'bg-purple-100 text-purple-700' : 'bg-slate-200 text-slate-500'
                        }`}>
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className={`font-bold text-sm truncate ${
                            guardianDisplayNameForStudentEdit ? 'text-slate-900' : 'text-slate-500 italic font-normal'
                          }`}>
                            {guardianDisplayNameForStudentEdit || 'Sin acudiente vinculado'}
                          </p>
                          {(linkedGuardianForStudentEdit?.phone || linkedGuardianForStudentEdit?.document_number || linkedGuardianForStudentEdit?.documentNumber) && (
                            <p className="text-[11px] text-slate-500 truncate flex items-center gap-2">
                              {linkedGuardianForStudentEdit.phone && (
                                <span>Tel: {linkedGuardianForStudentEdit.phone}</span>
                              )}
                              {(linkedGuardianForStudentEdit.document_number || linkedGuardianForStudentEdit.documentNumber) && (
                                <span>· CC: {linkedGuardianForStudentEdit.document_number || linkedGuardianForStudentEdit.documentNumber}</span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          handleCloseEditStudentModal();
                          setFamilySubTab('guardians');
                        }}
                        className="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-bold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100/80 px-2.5 py-1.5 rounded-lg border border-purple-200/60 transition-colors cursor-pointer"
                        title="Ir al panel de Acudientes para cambiar o gestionar la vinculación"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Panel Acudientes</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400 mt-1">
                    El acudiente no se puede editar aquí. Solo se puede vincular, cambiar o desvincular desde el <strong>panel de Acudientes</strong>.
                  </p>
                </div>

                {/* Estado del estudiante */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Estado del estudiante
                  </label>
                  <select
                    value={editStudentData.status}
                    onChange={e => setEditStudentData(prev => ({ ...prev, status: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  >
                    <option value="active">Activo</option>
                    <option value="inactive">Inactivo</option>
                  </select>
                </div>
              </div>

              {/* Footer del Modal */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseEditStudentModal}
                  disabled={isSubmittingStudentEdit}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingStudentEdit}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
                >
                  {isSubmittingStudentEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL PARA BUSCAR Y VINCULAR ESTUDIANTE A ACUDIENTE          */}
      {/* ============================================================ */}
      {linkingGuardian && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-student-modal-title"
          onClick={handleCloseLinkStudentModal}
        >
          <div
            className="relative w-full max-w-2xl my-auto bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] animate-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-6 py-5 border-b border-gray-100 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="link-student-modal-title" className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
                    Vincular Alumnos
                  </h3>
                  <p className="text-xs text-slate-500 truncate font-medium">
                    Acudiente: <strong className="text-slate-800 font-bold">{linkingGuardian.name || linkingGuardian.full_name}</strong>
                    {(linkingGuardian.documentNumber || linkingGuardian.document_number) && (
                      <span> · CC: {linkingGuardian.documentNumber || linkingGuardian.document_number}</span>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseLinkStudentModal}
                disabled={isLinkingStudent}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer shrink-0 ml-2"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Barra de búsqueda interactiva y filtros */}
            <div className="p-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 bg-slate-50/50 space-y-3 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-purple-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Buscar alumno por nombre, DNI / documento, código o curso..."
                  value={linkStudentSearch}
                  onChange={e => setLinkStudentSearch(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all font-medium text-slate-800 shadow-2xs"
                />
                {linkStudentSearch && (
                  <button
                    type="button"
                    onClick={() => setLinkStudentSearch('')}
                    className="w-6 h-6 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-600 flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                    title="Borrar búsqueda"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                <button
                  type="button"
                  onClick={() => setLinkStudentFilter('all')}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer shrink-0 ${linkStudentFilter === 'all'
                    ? 'bg-purple-600 text-white shadow-2xs'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'
                    }`}
                >
                  Todos ({modalCounts.all})
                </button>
                <button
                  type="button"
                  onClick={() => setLinkStudentFilter('unassigned')}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer shrink-0 ${linkStudentFilter === 'unassigned'
                    ? 'bg-purple-600 text-white shadow-2xs'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'
                    }`}
                >
                  Sin acudiente ({modalCounts.unassigned})
                </button>
                <button
                  type="button"
                  onClick={() => setLinkStudentFilter('linked')}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer shrink-0 ${linkStudentFilter === 'linked'
                    ? 'bg-purple-600 text-white shadow-2xs'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'
                    }`}
                >
                  Vinculados a este acudiente ({modalCounts.linked})
                </button>
              </div>
            </div>

            {/* Lista desplazable de estudiantes */}
            <div className="p-4 sm:p-6 space-y-2.5 overflow-y-auto flex-1">
              {modalFilteredStudents.length > 0 ? (
                modalFilteredStudents.map(studentItem => {
                  const isLinkedHere = studentItem.guardianId === linkingGuardian.id;
                  const hasOtherGuardian =
                    studentItem.guardianId &&
                    studentItem.guardianId !== linkingGuardian.id &&
                    studentItem.guardianName &&
                    studentItem.guardianName !== 'Sin acudiente';

                  return (
                    <div
                      key={studentItem.id}
                      className={`p-3 sm:p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isLinkedHere
                        ? 'bg-emerald-50/40 border-emerald-200/90 shadow-2xs'
                        : 'bg-slate-50/70 border-slate-200/80 hover:bg-white hover:border-purple-300 shadow-2xs'
                        }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${isLinkedHere
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-purple-100 text-purple-700'
                            }`}
                        >
                          <GraduationCap className="w-5 h-5" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <h5 className="text-sm font-black text-slate-900 truncate" title={studentItem.name}>
                              {studentItem.name}
                            </h5>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${studentItem.status === 'inactive' || studentItem.status === 'Inactivo'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-800'
                                }`}
                            >
                              {studentItem.status === 'inactive' || studentItem.status === 'Inactivo' ? 'Inactivo' : 'Activo'}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 min-w-0">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold bg-white px-2 py-0.5 rounded-md border border-slate-200 text-slate-700 shrink-0">
                              <CreditCard className="w-3 h-3 text-purple-600 shrink-0" />
                              <span>DNI: {studentItem.documentNumber || studentItem.document_number || 'Sin DNI'}</span>
                            </span>
                            {studentItem.studentCode && (
                              <span className="font-mono text-purple-900 bg-purple-100/80 px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0">
                                Cód: {studentItem.studentCode}
                              </span>
                            )}
                            <span className="font-semibold text-slate-600 truncate">
                              · {studentItem.gradeName || 'Sin curso asignado'}
                            </span>
                          </div>

                          <div className="mt-1 text-xs min-w-0">
                            {isLinkedHere ? (
                              <p className="text-emerald-700 font-bold flex items-center gap-1">
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span>Vinculado actualmente a este acudiente</span>
                              </p>
                            ) : hasOtherGuardian ? (
                              <p className="text-amber-800 font-medium flex items-center gap-1 truncate" title={studentItem.guardianName}>
                                <User className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>Acudiente actual: <strong>{studentItem.guardianName}</strong></span>
                              </p>
                            ) : (
                              <p className="text-slate-400 font-medium flex items-center gap-1">
                                <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>Sin acudiente asignado</span>
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60">
                        {isLinkedHere ? (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold">
                              <Check className="w-3.5 h-3.5" />
                              <span>Vinculado</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUnlinkStudent(studentItem.id)}
                              className="p-1.5 rounded-xl text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Desvincular este estudiante"
                              aria-label="Desvincular"
                            >
                              <Unlink className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isLinkingStudent}
                            onClick={() => handleConfirmLinkStudent(studentItem)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50 ${hasOtherGuardian
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-purple-600 hover:bg-purple-700 text-white'
                              }`}
                            title={hasOtherGuardian ? `Reasignar (actualmente con ${studentItem.guardianName})` : 'Vincular a este acudiente'}
                          >
                            <Link2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{hasOtherGuardian ? 'Reasignar' : 'Vincular'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                  <User className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="font-bold text-slate-700">No se encontraron estudiantes</p>
                  <p className="text-slate-400">
                    {linkStudentSearch
                      ? `No hay alumnos que coincidan con "${linkStudentSearch}". Prueba con otro nombre o DNI.`
                      : 'No hay alumnos disponibles con el filtro seleccionado.'}
                  </p>
                </div>
              )}
            </div>

            {/* Pie del modal */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs font-bold text-slate-500">
                Mostrando {modalFilteredStudents.length} de {students.length} alumnos
              </span>
              <button
                type="button"
                onClick={handleCloseLinkStudentModal}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL PARA CREAR / EDITAR SALÓN FÍSICO                       */}
      {/* ============================================================ */}
      {isSalonModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
          onClick={handleCloseSalonModal}
        >
          <div
            className="relative w-full max-w-lg my-auto bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-6 py-5 border-b border-gray-100 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    {editingSalon ? 'Editar Salón Físico' : 'Nuevo Salón Físico'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {editingSalon
                      ? 'Modifica los datos del aula y su ubicación física.'
                      : 'Registra un aula, laboratorio o espacio para asignación.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseSalonModal}
                disabled={isSubmittingSalon}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulario */}
            <form onSubmit={handleSaveSalon} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Nombre del Salón / Aula <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={salonFormData.name}
                    onChange={e => setSalonFormData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Ej. Aula 102, Lab de Ciencias, Auditorio..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Bloque / Piso / Ubicación Física <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={salonFormData.building}
                    onChange={e => setSalonFormData(prev => ({ ...prev, building: e.target.value }))}
                    placeholder="Ej. Bloque A - Piso 1, Bloque B - Piso 2..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Esta ubicación permite categorizar los salones y filtrarlos mediante píldoras interactivas.
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseSalonModal}
                  disabled={isSubmittingSalon}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingSalon}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSubmittingSalon ? 'Guardando...' : editingSalon ? 'Actualizar Salón' : 'Guardar Salón'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL PARA CREAR / EDITAR GRADO ACADÉMICO                    */}
      {/* ============================================================ */}
      {isGradoModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
          onClick={handleCloseGradoModal}
        >
          <div
            className="relative w-full max-w-lg my-auto bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-6 py-5 border-b border-gray-100 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    {editingGrado ? 'Editar Grado Académico' : 'Nuevo Grado Académico'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {editingGrado
                      ? 'Modifica el nombre o nivel de orden del grado escolar.'
                      : 'Añade un nuevo nivel de escolaridad al plantel.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseGradoModal}
                disabled={isSubmittingGrado}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulario */}
            <form onSubmit={handleSaveGrado} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Nombre del Grado <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={gradoFormData.name}
                    onChange={e => setGradoFormData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Ej. Séptimo, Octavo, Noveno..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Nivel Numérico (1 al 12) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    max="12"
                    value={gradoFormData.numericLevel}
                    onChange={e => setGradoFormData(prev => ({ ...prev, numericLevel: e.target.value }))}
                    placeholder="Ej. 7"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Permite organizar y ordenar jerárquicamente los cursos y el plan de estudios.
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseGradoModal}
                  disabled={isSubmittingGrado}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingGrado}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSubmittingGrado ? 'Guardando...' : editingGrado ? 'Actualizar Grado' : 'Guardar Grado'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL PARA CREAR / EDITAR CURSO                              */}
      {/* ============================================================ */}
      {isCourseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
          onClick={handleCloseCourseModal}
        >
          <div
            className="relative w-full max-w-lg my-auto bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-6 py-5 border-b border-gray-100 bg-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    {editingCourse ? 'Editar Curso' : 'Nuevo Curso'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {editingCourse
                      ? 'Modifica los datos del curso, sección, aula y director.'
                      : 'Abre un nuevo curso asignando grado, sección y aula física.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseCourseModal}
                disabled={isSubmittingCourse}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulario */}
            <form onSubmit={handleSaveCourse} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Grado Escolar <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={courseFormData.gradoId}
                      onChange={e => setCourseFormData(prev => ({ ...prev, gradoId: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                    >
                      <option value="">Selecciona el Grado</option>
                      {grados.map(item => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Sección (A, B, C...) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="Ej. A"
                      value={courseFormData.section}
                      onChange={e => setCourseFormData(prev => ({ ...prev, section: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Salón Físico / Aula <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={courseFormData.salonId}
                    onChange={e => setCourseFormData(prev => ({ ...prev, salonId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  >
                    <option value="">Seleccionar salón físico</option>
                    {salones.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.building || 'Sin bloque'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Director de Curso <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <select
                    value={courseFormData.directorId}
                    onChange={e => setCourseFormData(prev => ({ ...prev, directorId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all"
                  >
                    <option value="">Sin director asignado</option>
                    {teachers.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseCourseModal}
                  disabled={isSubmittingCourse}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCourse}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSubmittingCourse ? 'Guardando...' : editingCourse ? 'Actualizar Curso' : 'Guardar Curso'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

