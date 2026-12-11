import React, { useState, useEffect } from 'react';
import { BookOpen, Plus, Calendar, FileText, LoaderCircle } from 'lucide-react';
import { toLocalISODate } from '../../utils/formatters';
import { ModalBase, EncabezadoModalBase } from '../comunes/ModalBase';

export default function ModalNuevaActividadDocente({
  isOpen,
  onClose,
  currentClass,
  onCreateTask
}) {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTitle('');
      setDueDate('');
      setDescription('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen || !currentClass) return null;

  const todayStr = toLocalISODate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !dueDate || dueDate < todayStr) return;

    setIsSubmitting(true);
    try {
      await onCreateTask({
        title: title.trim(),
        subjectId: currentClass.subjectId,
        gradeId: currentClass.gradeId,
        dueDate,
        description: description.trim()
      });
      onClose();
    } catch (err) {
      console.error('Error al crear tarea:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalBase
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      labelledBy="new-task-modal-title"
      preventClose={isSubmitting}
    >
      <EncabezadoModalBase
        titleId="new-task-modal-title"
        title="Nueva Tarea Escolar"
        subtitle={
          <>
            Para: <strong className="text-slate-800">{currentClass.subjectName} ({currentClass.gradeName})</strong>
          </>
        }
        icon={<Plus className="w-5 h-5" />}
        onClose={onClose}
        closeLabel="Cerrar modal de creación"
        closeDisabled={isSubmitting}
        className="sm:p-6"
      />

      {/* Formulario */}
      <form onSubmit={handleSubmit} className="modal-scrollable-content p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <div>
            <label htmlFor="task-title-input" className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-purple-600" />
              Nombre de la Tarea / Actividad
            </label>
            <input
              id="task-title-input"
              type="text"
              required
              placeholder="Ej: Taller Práctico de Funciones Lineales"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-sm text-slate-900 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500 shadow-2xs transition-all"
            />
          </div>

          <div>
            <label htmlFor="task-due-date-input" className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-purple-600" />
              Fecha Límite de Entrega
            </label>
            <input
              id="task-due-date-input"
              type="date"
              required
              min={todayStr}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-sm text-slate-900 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500 shadow-2xs transition-all"
            />
          </div>

          <div>
            <label htmlFor="task-desc-input" className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-purple-600" />
              Descripción e Instrucciones (opcional)
            </label>
            <textarea
              id="task-desc-input"
              rows="3"
              placeholder="Puntos a resolver, rúbrica o criterios de presentación..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-sm text-slate-900 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500 shadow-2xs transition-all resize-none"
            ></textarea>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !title.trim() || !dueDate}
              className="px-5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold shadow-md hover:bg-purple-700 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 active:scale-[0.99]"
            >
              {isSubmitting && <LoaderCircle className="w-4 h-4 animate-spin" />}
              <span>{isSubmitting ? 'Creando...' : 'Crear Tarea'}</span>
            </button>
          </div>
        </form>
    </ModalBase>
  );
}
