import React, { useState } from 'react';
import {
  CheckCircle2,
  Calculator,
  Percent,
  GraduationCap,
  Info,
  Save,
  Check
} from 'lucide-react';
import Swal from 'sweetalert2';
import { useApp } from '../../context/AppContext';

const METHODOLOGIES = [
  {
    id: 'one_five',
    title: 'Escala 0.0 a 5.0',
    badge: 'Estándar Nacional',
    description: 'Calificación decimal tradicional de Colombia y Latinoamérica. Permite evaluar con precisión decimal.',
    icon: Calculator,
    defaultPassing: 3.0,
    min: 0,
    max: 5,
    step: 0.1,
    samplePassing: '4.5',
    sampleFailing: '2.5',
    passingLabel: 'Aprobado (≥ {val})',
    failingLabel: 'Reprobado (< {val})'
  },
  {
    id: 'zero_hundred',
    title: 'Escala 0 a 100',
    badge: 'Porcentual / Puntos',
    description: 'Escala en base a 100 puntos comúnmente utilizada en bachillerato internacional y áreas técnicas.',
    icon: Percent,
    defaultPassing: 60,
    min: 0,
    max: 100,
    step: 1,
    samplePassing: '85',
    sampleFailing: '50',
    passingLabel: 'Aprobado (≥ {val} pts)',
    failingLabel: 'Reprobado (< {val} pts)'
  },
  {
    id: 'a_f',
    title: 'Letras (A a F)',
    badge: 'Cualitativa / Anglo',
    description: 'Evaluación formativa por escalas de letras: A (Excelente), B (Bueno), C (Aceptable), D y F.',
    icon: GraduationCap,
    defaultPassing: 3.0,
    min: 1,
    max: 5,
    step: 0.1,
    samplePassing: 'A (Excelente)',
    sampleFailing: 'D (Insuficiente)',
    passingLabel: 'Aceptable o superior (A, B, C)',
    failingLabel: 'Insuficiente (D, F)'
  }
];

export default function GradingMethodologyView() {
  const { gradingSettings, saveGradingSettings } = useApp();

  const initialFormat = gradingSettings?.format || 'one_five';
  const [selectedFormat, setSelectedFormat] = useState(initialFormat);
  const [passingValue, setPassingValue] = useState(
    gradingSettings?.passingValue ?? (initialFormat === 'zero_hundred' ? 60 : 3.0)
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [prevGradingSettings, setPrevGradingSettings] = useState(gradingSettings);

  if (prevGradingSettings !== gradingSettings) {
    setPrevGradingSettings(gradingSettings);
    const currentFormat = gradingSettings?.format || 'one_five';
    const currentPassing = gradingSettings?.passingValue ?? (currentFormat === 'zero_hundred' ? 60 : 3.0);
    setSelectedFormat(currentFormat);
    setPassingValue(currentPassing);
  }

  const currentMethodology = METHODOLOGIES.find(m => m.id === selectedFormat) || METHODOLOGIES[0];

  const handleSelectFormat = (formatId) => {
    setSelectedFormat(formatId);
    const meth = METHODOLOGIES.find(m => m.id === formatId);
    if (meth) {
      if (formatId === 'zero_hundred' && passingValue < 10) {
        setPassingValue(meth.defaultPassing);
      } else if (formatId !== 'zero_hundred' && passingValue > 10) {
        setPassingValue(meth.defaultPassing);
      }
    }
    setErrorMessage('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const numericPass = Number(passingValue);
    if (isNaN(numericPass)) {
      setErrorMessage('La nota de aprobación debe ser un número válido.');
      return;
    }

    if (numericPass < currentMethodology.min || numericPass > currentMethodology.max) {
      setErrorMessage(`La nota mínima aprobatoria debe estar entre ${currentMethodology.min} y ${currentMethodology.max}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      await saveGradingSettings({
        format: selectedFormat,
        passingValue: numericPass
      });

      Swal.fire({
        title: 'Metodología Actualizada',
        text: 'La configuración institucional de calificaciones se ha guardado exitosamente.',
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
    } catch (err) {
      setErrorMessage(err.message || 'Error al guardar la metodología.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 w-full min-w-0 max-w-4xl mx-auto animate-in fade-in duration-150">
      {/* Banner Explicativo */}
      <div className="rounded-3xl bg-white border border-purple-100 p-6 shadow-xs space-y-2">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-purple-600"></span>
          <h3 className="text-lg font-black text-slate-800">Sistema de Notas y Criterios Institucionales</h3>
        </div>
        <p className="text-xs sm:text-sm text-slate-600">
          Define la escala con la que todos los docentes calificarán tareas, exámenes y reportes académicos.
          El cambio se aplicará a los paneles de docentes, estudiantes y acudientes.
        </p>
      </div>

      {errorMessage && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800">
          {errorMessage}
        </div>
      )}

      {/* Tarjetas de Selección de Escala */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {METHODOLOGIES.map(methodology => {
          const isSelected = selectedFormat === methodology.id;
          const Icon = methodology.icon;

          return (
            <div
              key={methodology.id}
              onClick={() => handleSelectFormat(methodology.id)}
              className={`p-5 rounded-3xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left relative ${
                isSelected
                  ? 'border-purple-600 bg-purple-50/50 shadow-md ring-2 ring-purple-500/20'
                  : 'border-slate-200/90 bg-white hover:border-purple-300 hover:bg-slate-50/60'
              }`}
            >
              {isSelected && (
                <div className="absolute top-4 right-4 w-6 h-6 rounded-full bg-purple-600 text-white flex items-center justify-center shadow-xs">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      isSelected ? 'bg-purple-600 text-white' : 'bg-purple-100 text-purple-700'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700">
                      {methodology.badge}
                    </span>
                    <h4 className="font-black text-sm text-slate-900">{methodology.title}</h4>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  {methodology.description}
                </p>
              </div>

              {/* Muestras visuales */}
              <div className="mt-4 pt-3 border-t border-purple-100/80 flex items-center justify-between text-[11px]">
                <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                  {methodology.samplePassing}
                </span>
                <span className="text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                  {methodology.sampleFailing}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Ajuste de Umbral de Aprobación */}
      <form onSubmit={handleSave} className="bg-white rounded-3xl border border-purple-100 p-6 shadow-xs space-y-6">
        <div className="space-y-2">
          <label className="block text-sm font-black text-slate-900">
            Nota Mínima para Aprobar
          </label>
          <p className="text-xs text-slate-500">
            Los estudiantes con una calificación igual o superior se considerarán aprobados.
          </p>

          <div className="flex items-center gap-4 pt-2">
            <input
              type="number"
              step={currentMethodology.step}
              min={currentMethodology.min}
              max={currentMethodology.max}
              value={passingValue}
              onChange={e => setPassingValue(e.target.value)}
              className="w-32 px-4 py-2.5 rounded-2xl border border-slate-200 bg-white text-base font-black text-purple-950 focus:outline-hidden focus:ring-2 focus:ring-purple-500 text-center"
            />
            <span className="text-xs font-semibold text-slate-600">
              Rango permitido: {currentMethodology.min} a {currentMethodology.max}
            </span>
          </div>
        </div>

        {/* Criterios de Aprobación Informativos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-emerald-950">
                {currentMethodology.passingLabel.replace('{val}', passingValue)}
              </div>
              <div className="text-[11px] text-emerald-700">Estado de aprobación satisfactorio</div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 flex items-center gap-3">
            <Info className="w-5 h-5 text-rose-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-rose-950">
                {currentMethodology.failingLabel.replace('{val}', passingValue)}
              </div>
              <div className="text-[11px] text-rose-700">Requiere plan de mejoramiento</div>
            </div>
          </div>
        </div>

        {/* Botón de Guardado */}
        <div className="flex justify-end pt-4 border-t border-slate-100">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-md transition-all cursor-pointer disabled:bg-slate-300"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Guardando cambios...' : 'Guardar Configuración'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
