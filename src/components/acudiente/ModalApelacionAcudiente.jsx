import React, { useState, useEffect } from 'react';
import { AlertCircle, Send, BookOpen, User } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatInstitutionalGrade,
  isPassingInstitutionalGrade,
  getInstitutionalScaleLabel
} from '../../utils/gradeMask';
import { ModalBase, EncabezadoModalBase } from '../comunes/ModalBase';

export default function ModalApelacionAcudiente({
  isOpen,
  onClose,
  task,
  student,
  onSubmit
}) {
  const { gradingSettings } = useApp();

  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReason('');
      setErrorMsg('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen || !task) return null;

  const studentGrade = task.studentGrade || task.studentGrades?.[student?.id] || {};
  const currentScore = formatInstitutionalGrade(
    studentGrade.score,
    gradingSettings,
    studentGrade.letterGrade
  );
  const isPassing = isPassingInstitutionalGrade(
    studentGrade.score,
    gradingSettings,
    studentGrade.letterGrade
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      setErrorMsg('Por favor describe el motivo de tu desacuerdo con la calificación.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      await onSubmit({
        taskId: task.id,
        studentId: student?.id,
        reason: reason.trim()
      });
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Ocurrió un error al enviar la solicitud.');
      setIsSubmitting(false);
    }
  };

  return (
    <ModalBase
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      labelledBy="appeal-modal-title"
      preventClose={isSubmitting}
    >
      <EncabezadoModalBase
        titleId="appeal-modal-title"
        title="Solicitud de Revisión de Calificación"
        subtitle="Manifiesta tu desacuerdo formal ante el docente"
        icon={<AlertCircle className="w-5 h-5" />}
        iconBoxClassName="bg-amber-50 border border-amber-200/80 text-amber-600"
        onClose={onClose}
        closeLabel="Cerrar ventana"
        closeDisabled={isSubmitting}
      />

      {/* Resumen de la nota y materia */}
      <div className="p-5 bg-purple-50/60 border-b border-purple-100 space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-purple-100 text-purple-900">
                <BookOpen className="w-3.5 h-3.5" />
                {task.subjectName || 'Materia'}
              </span>
              <h4 className="text-sm font-black text-slate-900 leading-snug truncate">
                {task.title}
              </h4>
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>Docente: <strong>{task.teacherName && task.teacherName !== 'Docente' ? task.teacherName : 'No asignado'}</strong></span>
              </p>
            </div>

            <div className="text-right shrink-0 bg-white px-3.5 py-2 rounded-2xl border border-purple-200/80 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Nota Actual</span>
              <div className="flex items-baseline gap-1 justify-end">
                <span className={`text-2xl font-black ${!isPassing ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {currentScore}
                </span>
                <span className="text-xs font-semibold text-slate-400">
                  {getInstitutionalScaleLabel(gradingSettings, 'slash')}
                </span>
              </div>
            </div>
          </div>

          {studentGrade.teacherNote && (
            <div className="p-2.5 bg-white rounded-xl border border-purple-100 text-xs text-slate-700">
              <span className="font-bold text-purple-900 block mb-0.5">Observación registrada por el docente:</span>
              <p className="italic text-slate-600">"{studentGrade.teacherNote}"</p>
            </div>
          )}
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="modal-scrollable-content p-5 space-y-4 overflow-y-auto flex-1">
          <div>
            <label htmlFor="appeal-reason" className="block text-xs font-bold text-slate-800 mb-1.5">
              Motivo del desacuerdo <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="appeal-reason"
              rows="4"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Explica detalladamente por qué consideras que la calificación debe ser revisada (ej. pautas acordadas, desarrollo de la actividad, etc.)..."
              className="w-full p-3 text-xs rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all resize-none shadow-2xs"
              required
            />
            {errorMsg && (
              <p className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {errorMsg}
              </p>
            )}

          </div>

          {/* Botones de acción */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !reason.trim()}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-linear-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Enviando...' : 'Enviar solicitud de revisión'}</span>
            </button>
          </div>
        </form>
    </ModalBase>
  );
}
