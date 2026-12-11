import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, FileText, Loader2 } from 'lucide-react';
import Swal from '../../utils/swal';
import { useApp } from '../../context/AppContext';
import VistaPreviaBoletin from '../comunes/VistaPreviaBoletin';
import {
  buildStudentReportCardModel,
  exportReportCardPdf
} from '../../utils/reportCardEngine';

export default function VistaBoletinAcudiente({ onBackToGrades }) {
  const {
    activeStudent,
    subjects,
    teachers,
    teacherAssignments,
    tasks,
    attendances,
    academicPeriods,
    gradingSettings,
    studentRankings,
    reportCardConfig
  } = useApp();

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const publishedTerm = reportCardConfig?.publishedTerm || '1';
  const rankingInfo = activeStudent ? studentRankings?.[activeStudent.id] || null : null;

  const model = useMemo(
    () =>
      buildStudentReportCardModel({
        student: activeStudent,
        subjects,
        teachers,
        teacherAssignments,
        tasks,
        attendances,
        academicPeriods,
        gradingSettings,
        rankingInfo,
        reportCardConfig,
        selectedTerm: publishedTerm
      }),
    [
      activeStudent,
      subjects,
      teachers,
      teacherAssignments,
      tasks,
      attendances,
      academicPeriods,
      gradingSettings,
      rankingInfo,
      reportCardConfig,
      publishedTerm
    ]
  );

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const result = await exportReportCardPdf({
        model,
        reportCardConfig
      });
      await Swal.fire({
        icon: 'success',
        title: result.platform === 'android' ? 'Boletín listo en tu dispositivo' : 'Boletín descargado',
        text:
          result.platform === 'android'
            ? `Se generó el PDF (${result.fileName}) y se abrió en tu visor.`
            : `Se descargó "${result.fileName}" correctamente.`,
        timer: 2400,
        showConfirmButton: false
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'No se pudo generar el PDF',
        text: err?.message || 'Ocurrió un problema inesperado al generar el boletín PDF.'
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  if (!activeStudent) return null;

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Encabezado de navegación y descarga */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-purple-100">
        <div className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-purple-600 shrink-0" />
            <span>Boletín Oficial de Calificaciones</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="h-10 inline-flex items-center gap-2 px-4 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer shadow-xs"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isGeneratingPdf ? 'Generando PDF...' : 'Descargar boletín (PDF)'}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToGrades}
          className="self-start sm:self-auto h-10 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Panel de Notas</span>
        </button>
      </div>

      {/* Vista previa neutra del boletín tal como lo publicó Coordinación */}
      <VistaPreviaBoletin model={model} reportCardConfig={reportCardConfig} />
    </div>
  );
}
