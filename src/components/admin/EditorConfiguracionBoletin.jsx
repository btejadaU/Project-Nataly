import React, { useMemo, useRef, useState } from 'react';
import {
  FileText,
  Palette,
  CalendarRange,
  Save,
  Upload,
  RotateCcw,
  Download,
  Loader2,
  Eye,
  EyeOff,
  Trash2,
  AlertCircle
} from 'lucide-react';
import Swal from '../../utils/swal';
import { useApp } from '../../context/AppContext';
import BannerAdmin, { PestanasBanner } from './BannerAdmin';
import VistaPreviaBoletin, { NEUTRAL_REPORT_CARD_PRESETS } from '../comunes/VistaPreviaBoletin';
import {
  DEFAULT_REPORT_CARD_CONFIG,
  PUBLISHED_TERM_OPTIONS,
  buildDefaultAcademicPeriods,
  buildStudentReportCardModel,
  computeClassroomRankFromData,
  exportReportCardPdf,
  normalizeAcademicPeriods,
  normalizeReportCardConfig,
  resolvePublishedTermNumber
} from '../../utils/reportCardEngine';

const TEMPLATE_OPTIONS = [
  { id: 'classic', label: 'Clásico con marco', hint: 'Recuadro fino y encabezado completo.' },
  { id: 'sober', label: 'Sobrio sin marco', hint: 'Líneas limpias estilo informe formal.' },
  { id: 'compact', label: 'Compacto ejecutivo', hint: 'Franja superior acentuada y márgenes compactos.' }
];

const SAMPLE_PREVIEW_SUBJECTS = [
  { id: 'sample-1', name: 'Matemáticas' },
  { id: 'sample-2', name: 'Lengua Castellana' },
  { id: 'sample-3', name: 'Ciencias Naturales' },
  { id: 'sample-4', name: 'Historia y Geografía' }
];

export default function EditorConfiguracionBoletin() {
  const {
    students,
    subjects,
    teachers,
    teacherAssignments,
    tasks,
    attendances,
    academicPeriods,
    gradingSettings,
    reportCardConfig,
    saveAcademicPeriods,
    saveReportCardConfig,
    uploadInstitutionPng
  } = useApp();

  const [activeTab, setActiveTab] = useState('design');
  const [configEdits, setConfigEdits] = useState(null);
  const [periodsEdits, setPeriodsEdits] = useState(null);
  const [selectedPreviewStudentId, setSelectedPreviewStudentId] = useState(() => students[0]?.id || '');
  const [isSavingDesign, setIsSavingDesign] = useState(false);
  const [isSavingPeriods, setIsSavingPeriods] = useState(false);
  const [isUpdatingPublication, setIsUpdatingPublication] = useState(false);
  const [isTestingPdf, setIsTestingPdf] = useState(false);
  const [uploadingField, setUploadingField] = useState('');
  const [periodValidationError, setPeriodValidationError] = useState('');

  const periodInputRefs = useRef({});
  const draftConfig = useMemo(
    () => normalizeReportCardConfig(configEdits || reportCardConfig),
    [configEdits, reportCardConfig]
  );
  const draftPeriods = useMemo(
    () => normalizeAcademicPeriods(periodsEdits || academicPeriods),
    [periodsEdits, academicPeriods]
  );

  const patchConfig = patch => {
    setConfigEdits(prev => normalizeReportCardConfig({ ...(prev || reportCardConfig), ...patch }));
  };

  const handleQuickPublicationChange = async patch => {
    const nextConfig = normalizeReportCardConfig({
      ...(configEdits || reportCardConfig),
      ...patch
    });
    if (configEdits) {
      setConfigEdits(nextConfig);
    }
    setIsUpdatingPublication(true);
    try {
      const res = await saveReportCardConfig(nextConfig);
      if (!res.persistedRemotely) {
        await Swal.fire({
          icon: 'info',
          title: 'Cambio aplicado localmente',
          text: 'Ejecuta migration_boletin_acceso_periodo.sql en Supabase para sincronizar el control de acceso y período con todos los dispositivos.',
          timer: 3200,
          showConfirmButton: false
        });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'No se pudo actualizar la publicación',
        text: err?.message || 'Ocurrió un error al guardar el estado de publicación del boletín.'
      });
    } finally {
      setIsUpdatingPublication(false);
    }
  };

  const previewData = useMemo(() => {
    const activeTermNum = resolvePublishedTermNumber(draftConfig.publishedTerm, 1);
    const activePublishedTerm = String(activeTermNum);
    const realStudent = students.find(s => s.id === selectedPreviewStudentId) || students[0] || null;
    if (realStudent) {
      const rankInfo = computeClassroomRankFromData({
        studentId: realStudent.id,
        students,
        tasks,
        academicPeriods: draftPeriods,
        selectedTerm: activePublishedTerm
      });
      return buildStudentReportCardModel({
        student: realStudent,
        subjects,
        teachers,
        teacherAssignments,
        tasks,
        attendances,
        academicPeriods: draftPeriods,
        gradingSettings,
        rankingInfo: rankInfo,
        reportCardConfig: draftConfig,
        selectedTerm: activePublishedTerm
      });
    }

    const samplePeriodObj =
      draftPeriods.find(p => p.periodNumber === activeTermNum) || draftPeriods[0];
    const sampleScoresNum = [4.5, 4.6, 4.4, 4.8];
    const sampleScores = sampleScoresNum.map(v => v.toFixed(1));
    const visibleSample = sampleScoresNum.slice(0, activeTermNum);
    const sampleOverall = (
      visibleSample.reduce((sum, val) => sum + val, 0) / visibleSample.length
    ).toFixed(1);

    return {
      config: draftConfig,
      periods: draftPeriods,
      selectedTerm: activePublishedTerm,
      academicYear: String(draftPeriods[0]?.academicYear || new Date().getFullYear()),
      termLabel: samplePeriodObj ? samplePeriodObj.name : `Periodo ${activeTermNum}`,
      datesLabel: samplePeriodObj
        ? `${samplePeriodObj.startDate} al ${samplePeriodObj.endDate}`
        : `${draftPeriods[0]?.startDate || '2026-01-15'} al ${draftPeriods[0]?.endDate || '2026-04-05'}`,
      studentName: 'Sofía Martínez (Ejemplo)',
      gradeName: 'Quinto A',
      classroomRank: '#1 de 24',
      subjects: SAMPLE_PREVIEW_SUBJECTS.map((s, idx) => ({
        subjectId: s.id,
        subjectName: s.name,
        teacherName: idx % 2 === 0 ? 'Carlos Gómez' : 'Laura Mendoza',
        p1: activeTermNum >= 1 ? sampleScores[0] : '—',
        p2: activeTermNum >= 2 ? sampleScores[1] : '—',
        p3: activeTermNum >= 3 ? sampleScores[2] : '—',
        p4: activeTermNum >= 4 ? sampleScores[3] : '—',
        finalGrade: sampleOverall
      })),
      periodAverage: sampleScores[activeTermNum - 1],
      periodAbsences: 0,
      periodTardies: 0,
      overallAverage: sampleOverall,
      absences: 1,
      tardies: 0
    };
  }, [
    students,
    selectedPreviewStudentId,
    tasks,
    draftPeriods,
    subjects,
    teachers,
    teacherAssignments,
    attendances,
    gradingSettings,
    draftConfig
  ]);

  const handlePngUpload = async (event, kind) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadingField(kind);
    try {
      const result = await uploadInstitutionPng(file, kind);
      if (kind === 'logo') {
        patchConfig({ logoUrl: result.url });
      } else {
        patchConfig({ signatureUrl: result.url, showSignature: true });
      }
      await Swal.fire({
        icon: 'success',
        title: kind === 'logo' ? 'Logo PNG cargado' : 'Firma PNG cargada',
        text: result.storedInBucket
          ? 'Imagen subida al almacenamiento institucional. Recuerda guardar el diseño.'
          : 'Imagen preparada en formato PNG. Recuerda pulsar "Guardar diseño".',
        timer: 2000,
        showConfirmButton: false
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'Archivo no válido',
        text: err?.message || 'Selecciona una imagen PNG válida menor a 2 MB.'
      });
    } finally {
      setUploadingField('');
    }
  };

  const handleSaveDesign = async e => {
    e.preventDefault();
    setIsSavingDesign(true);
    try {
      const res = await saveReportCardConfig(draftConfig);
      setConfigEdits(null);
      await Swal.fire({
        icon: res.persistedRemotely ? 'success' : 'info',
        title: res.persistedRemotely ? 'Diseño guardado' : 'Diseño guardado localmente',
        text: res.persistedRemotely
          ? 'Los boletines institucionales y su exportación PDF ya usan esta configuración.'
          : 'Se aplicó la vista previa. Ejecuta la migración SQL de Fase 4 en Supabase para sincronizarla con todos los acudientes.',
        timer: res.persistedRemotely ? 2200 : 3500,
        showConfirmButton: !res.persistedRemotely
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'Error al guardar diseño',
        text: err?.message || 'No se pudo guardar la configuración del boletín.'
      });
    } finally {
      setIsSavingDesign(false);
    }
  };

  const handleTestPdf = async () => {
    setIsTestingPdf(true);
    try {
      await exportReportCardPdf({
        model: previewData,
        reportCardConfig: draftConfig,
        fileName: 'boletin-prueba-gimnasio.pdf'
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'Error al generar PDF de prueba',
        text: err?.message || 'No se pudo generar el PDF de prueba.'
      });
    } finally {
      setIsTestingPdf(false);
    }
  };

  const handleChangePeriodField = (periodNumber, field, value) => {
    setPeriodValidationError('');
    setPeriodsEdits(prev => {
      const base = normalizeAcademicPeriods(prev || academicPeriods);
      return base.map(p => (p.periodNumber === periodNumber ? { ...p, [field]: value } : p));
    });
  };

  const handleChangeAcademicYear = newYearRaw => {
    const yr = Number(newYearRaw);
    setPeriodValidationError('');
    setPeriodsEdits(prev => {
      const base = normalizeAcademicPeriods(prev || academicPeriods);
      if (!yr || yr < 2000 || yr > 2100) return base;
      return base.map(p => ({
        ...p,
        academicYear: yr,
        startDate: `${yr}-${String(p.startDate || '2026-01-15').slice(5)}`,
        endDate: `${yr}-${String(p.endDate || '2026-11-30').slice(5)}`
      }));
    });
  };

  const handleSavePeriods = async e => {
    e.preventDefault();
    for (const p of draftPeriods) {
      if (!p.startDate || !p.endDate || p.startDate > p.endDate) {
        const msg = `En "${p.name}", la fecha de inicio (${p.startDate || '—'}) debe ser anterior o igual a la de cierre (${p.endDate || '—'}).`;
        setPeriodValidationError(msg);
        periodInputRefs.current[`start-${p.periodNumber}`]?.focus();
        return;
      }
    }

    setIsSavingPeriods(true);
    try {
      const res = await saveAcademicPeriods(draftPeriods);
      setPeriodsEdits(null);
      await Swal.fire({
        icon: res.persistedRemotely ? 'success' : 'info',
        title: res.persistedRemotely ? 'Períodos académicos guardados' : 'Períodos aplicados localmente',
        text: res.persistedRemotely
          ? 'Las notas y tareas se agrupan desde ahora en Periodo 1–4 según estas fechas.'
          : 'Guardado localmente. Ejecuta la migración SQL de Fase 4 en Supabase para sincronizar los períodos y el ranking en servidor.',
        timer: res.persistedRemotely ? 2200 : 3500,
        showConfirmButton: !res.persistedRemotely
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'Error al guardar períodos',
        text: err?.message || 'No se pudieron guardar las fechas de períodos.'
      });
    } finally {
      setIsSavingPeriods(false);
    }
  };

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full animate-in fade-in duration-150">
      <BannerAdmin
        icon={FileText}
        category="Evaluación e Informes"
        title="Boletines y Períodos"
        subtitle="Personaliza la plantilla oficial del boletín escolar (paleta neutra, logo PNG, firma) y define las fechas de los 4 períodos."
      >
        <PestanasBanner
          tabs={[
            { id: 'design', label: 'Diseño del Boletín', icon: Palette },
            { id: 'periods', label: 'Períodos Académicos (P1 - P4)', icon: CalendarRange }
          ]}
          active={activeTab}
          onChange={setActiveTab}
        />
      </BannerAdmin>

      {/* Panel rápido: Visibilidad en Acudientes y Período Publicado */}
      <section
        aria-label="Publicación de boletines para acudientes"
        className="bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Publicación Oficial para Acudientes
              </h3>

            </div>
            <p className="text-xs text-slate-600">
              Decide si los acudientes pueden abrir la sección <strong>Boletín</strong> en su menú lateral y qué período verán con sus notas correspondientes.
            </p>
          </div>

          <button
            type="button"
            disabled={isUpdatingPublication}
            onClick={() =>
              handleQuickPublicationChange({
                guardianAccessEnabled: !draftConfig.guardianAccessEnabled
              })
            }
            className={`h-10 inline-flex items-center justify-center gap-2 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${draftConfig.guardianAccessEnabled
              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
              }`}
          >
            {isUpdatingPublication ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : draftConfig.guardianAccessEnabled ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
            <span>
              {draftConfig.guardianAccessEnabled
                ? 'Ocultar Boletín a acudientes'
                : 'Habilitar Boletín a acudientes'}
            </span>
          </button>
        </div>

        <fieldset className="space-y-2" disabled={isUpdatingPublication}>
          <legend className="text-xs font-bold text-slate-700">
            Boletín que verán los acudientes (y vista previa activa):
          </legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PUBLISHED_TERM_OPTIONS.map(opt => {
              const isSelected = draftConfig.publishedTerm === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors flex items-center gap-2 ${isSelected
                    ? 'border-purple-500 bg-purple-50/80 text-slate-900 font-bold shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold'
                    }`}
                >
                  <input
                    type="radio"
                    name="publishedTermControl"
                    value={opt.id}
                    checked={isSelected}
                    onChange={() => handleQuickPublicationChange({ publishedTerm: opt.id })}
                    className="accent-purple-600 cursor-pointer shrink-0"
                  />
                  <span className="truncate">{opt.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </section>

      {activeTab === 'design' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Formulario de personalización */}
          <form
            onSubmit={handleSaveDesign}
            aria-label="Personalización institucional y visual del boletín"
            className="xl:col-span-5 bg-white rounded-3xl border border-purple-100 p-5 shadow-xs space-y-5"
          >
            <div className="space-y-3">
              <h3 className="text-base font-black text-slate-900">Datos del Colegio</h3>

              <div className="space-y-1">
                <label htmlFor="rc-school-name" className="block text-xs font-bold text-slate-700">
                  Nombre de la institución <span aria-hidden="true" className="text-rose-600">*</span>
                </label>
                <input
                  id="rc-school-name"
                  name="schoolName"
                  type="text"
                  required
                  value={draftConfig.schoolName}
                  onChange={e => patchConfig({ schoolName: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="rc-subtitle" className="block text-xs font-bold text-slate-700">
                  Subtítulo del boletín
                </label>
                <input
                  id="rc-subtitle"
                  name="subtitle"
                  type="text"
                  value={draftConfig.subtitle}
                  onChange={e => patchConfig({ subtitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="rc-city" className="block text-xs font-bold text-slate-700">
                    Ciudad / Dirección <span aria-hidden="true" className="text-rose-600">*</span>
                  </label>
                  <input
                    id="rc-city"
                    name="city"
                    type="text"
                    required
                    value={draftConfig.city}
                    onChange={e => patchConfig({ city: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="rc-phone" className="block text-xs font-bold text-slate-700">
                    Teléfono <span aria-hidden="true" className="text-rose-600">*</span>
                  </label>
                  <input
                    id="rc-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={draftConfig.phone}
                    onChange={e => patchConfig({ phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>
            </div>

            {/* Logo y Firma en PNG */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <h3 className="text-base font-black text-slate-900">Logo y Firma (.PNG)</h3>

              <div className="space-y-2">
                <label htmlFor="rc-logo-file" className="block text-xs font-bold text-slate-700">
                  Logo institucional (PNG)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id="rc-logo-file"
                    name="logoFile"
                    type="file"
                    accept="image/png"
                    disabled={uploadingField === 'logo'}
                    onChange={e => handlePngUpload(e, 'logo')}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border file:border-slate-300 file:text-xs file:font-bold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100 file:cursor-pointer cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => patchConfig({ logoUrl: '/logo.png' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Usar logo Nataly por defecto</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    id="rc-show-signature"
                    name="showSignature"
                    type="checkbox"
                    checked={draftConfig.showSignature}
                    onChange={e => patchConfig({ showSignature: e.target.checked })}
                    className="w-4 h-4 accent-purple-600 rounded cursor-pointer"
                  />
                  <label htmlFor="rc-show-signature" className="text-xs font-bold text-slate-800 cursor-pointer">
                    Incluir espacio de firma en el boletín
                  </label>
                </div>

                {draftConfig.showSignature && (
                  <div className="space-y-3 pl-1 pt-1">
                    <div className="space-y-1">
                      <label htmlFor="rc-signer-title" className="block text-xs font-bold text-slate-700">
                        Cargo / pie de firma
                      </label>
                      <input
                        id="rc-signer-title"
                        name="signerTitle"
                        type="text"
                        value={draftConfig.signerTitle}
                        onChange={e => patchConfig({ signerTitle: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="rc-signature-file" className="block text-xs font-bold text-slate-700">
                        Cargar firma en PNG transparente (opcional)
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          id="rc-signature-file"
                          name="signatureFile"
                          type="file"
                          accept="image/png"
                          disabled={uploadingField === 'signature'}
                          onChange={e => handlePngUpload(e, 'signature')}
                          className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border file:border-slate-300 file:text-xs file:font-bold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100 file:cursor-pointer cursor-pointer"
                        />
                        {draftConfig.signatureUrl && (
                          <button
                            type="button"
                            onClick={() => patchConfig({ signatureUrl: '' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Quitar firma</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Diseño y Colores Neutros */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-slate-900">Diseño y Paleta Neutra</h3>
                <button
                  type="button"
                  onClick={() =>
                    patchConfig({
                      templateStyle: DEFAULT_REPORT_CARD_CONFIG.templateStyle,
                      paperColor: DEFAULT_REPORT_CARD_CONFIG.paperColor,
                      headerColor: DEFAULT_REPORT_CARD_CONFIG.headerColor,
                      headerTextColor: DEFAULT_REPORT_CARD_CONFIG.headerTextColor,
                      borderColor: DEFAULT_REPORT_CARD_CONFIG.borderColor,
                      accentColor: DEFAULT_REPORT_CARD_CONFIG.accentColor
                    })
                  }
                  className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Restablecer neutros
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {NEUTRAL_REPORT_CARD_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      patchConfig({
                        templateStyle: preset.templateStyle,
                        paperColor: preset.paperColor,
                        headerColor: preset.headerColor,
                        headerTextColor: preset.headerTextColor,
                        borderColor: preset.borderColor,
                        accentColor: preset.accentColor
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-800 cursor-pointer"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-400"
                      style={{ background: `linear-gradient(135deg, ${preset.paperColor} 50%, ${preset.headerColor} 50%)` }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-slate-700">Estilo de plantilla</legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {TEMPLATE_OPTIONS.map(opt => (
                    <label
                      key={opt.id}
                      className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${draftConfig.templateStyle === opt.id
                        ? 'border-purple-500 bg-purple-50/70 font-bold text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="templateStyle"
                          value={opt.id}
                          checked={draftConfig.templateStyle === opt.id}
                          onChange={() => patchConfig({ templateStyle: opt.id })}
                          className="accent-purple-600 cursor-pointer"
                        />
                        <span>{opt.label}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { id: 'paperColor', label: 'Papel' },
                  { id: 'headerColor', label: 'Cabecera tabla' },
                  { id: 'headerTextColor', label: 'Texto cabecera' },
                  { id: 'borderColor', label: 'Bordes' },
                  { id: 'accentColor', label: 'Títulos y promedios' }
                ].map(item => (
                  <div key={item.id} className="space-y-1">
                    <label htmlFor={`rc-color-${item.id}`} className="block text-[11px] font-bold text-slate-700">
                      {item.label}
                    </label>
                    <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-2 py-1.5 bg-slate-50/50">
                      <input
                        id={`rc-color-${item.id}`}
                        name={item.id}
                        type="color"
                        value={draftConfig[item.id]}
                        onChange={e => patchConfig({ [item.id]: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span className="text-[11px] font-mono text-slate-600 uppercase">{draftConfig[item.id]}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              {uploadingField && (
                <span className="text-xs font-semibold text-purple-700 inline-flex items-center gap-1.5 mr-auto">
                  <Upload className="w-3.5 h-3.5 animate-pulse" />
                  Procesando PNG...
                </span>
              )}
              <button
                type="submit"
                disabled={isSavingDesign || Boolean(uploadingField)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSavingDesign ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{isSavingDesign ? 'Guardando...' : 'Guardar diseño del boletín'}</span>
              </button>
            </div>
          </form>

          {/* Vista previa en vivo y prueba PDF */}
          <div className="xl:col-span-7 space-y-4">
            <div className="bg-white rounded-3xl border border-purple-100 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-purple-600" />
                <span className="text-xs font-black text-slate-900">Vista previa en vivo</span>
                {students.length > 0 && (
                  <div className="flex items-center gap-1.5 ml-2">
                    <label htmlFor="rc-preview-student" className="text-[11px] font-bold text-slate-600">
                      Alumno:
                    </label>
                    <select
                      id="rc-preview-student"
                      value={selectedPreviewStudentId}
                      onChange={e => setSelectedPreviewStudentId(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      {students.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.gradeName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleTestPdf}
                disabled={isTestingPdf}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isTestingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>{isTestingPdf ? 'Generando...' : 'Probar PDF'}</span>
              </button>
            </div>

            <VistaPreviaBoletin model={previewData} reportCardConfig={draftConfig} />
          </div>
        </div>
      )}

      {activeTab === 'periods' && (
        <form
          onSubmit={handleSavePeriods}
          aria-label="Configuración de los cuatro períodos académicos"
          className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-xs space-y-5 max-w-4xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                Calendario Oficial de Períodos Académicos
              </h3>
              <p className="text-xs text-slate-600">
                Cada actividad o calificación registrada se asigna automáticamente a <strong>Periodo 1 – 4</strong> según su fecha límite (o fecha de creación). El ranking acumulado usa el promedio general de las materias calificadas.
              </p>
            </div>

            <div className="flex items-end gap-2 shrink-0">
              <div className="space-y-1">
                <label htmlFor="periods-year" className="block text-xs font-bold text-slate-700">
                  Año lectivo
                </label>
                <input
                  id="periods-year"
                  name="academicYear"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{4}"
                  value={draftPeriods[0]?.academicYear || new Date().getFullYear()}
                  onChange={e => handleChangeAcademicYear(e.target.value)}
                  className="w-24 px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900 text-center focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  const yr = draftPeriods[0]?.academicYear || new Date().getFullYear();
                  setPeriodsEdits(buildDefaultAcademicPeriods(yr));
                  setPeriodValidationError('');
                }}
                className="h-10 px-3 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Fechas sugeridas
              </button>
            </div>
          </div>

          {periodValidationError && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{periodValidationError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {draftPeriods.map(period => {
              const hasRangeError = period.startDate && period.endDate && period.startDate > period.endDate;
              return (
                <fieldset
                  key={period.periodNumber}
                  className={`rounded-2xl border p-4 space-y-3 ${hasRangeError ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-slate-50/50'
                    }`}
                >
                  <legend className="px-2 text-xs font-black uppercase tracking-wider text-purple-800">
                    Periodo {period.periodNumber}
                  </legend>

                  <div className="space-y-1">
                    <label htmlFor={`p-name-${period.periodNumber}`} className="block text-xs font-bold text-slate-700">
                      Nombre visible
                    </label>
                    <input
                      id={`p-name-${period.periodNumber}`}
                      name={`periodName${period.periodNumber}`}
                      type="text"
                      required
                      value={period.name}
                      onChange={e => handleChangePeriodField(period.periodNumber, 'name', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor={`p-start-${period.periodNumber}`} className="block text-xs font-bold text-slate-700">
                        Fecha de inicio
                      </label>
                      <input
                        ref={el => {
                          periodInputRefs.current[`start-${period.periodNumber}`] = el;
                        }}
                        id={`p-start-${period.periodNumber}`}
                        name={`periodStart${period.periodNumber}`}
                        type="date"
                        required
                        aria-invalid={hasRangeError ? 'true' : undefined}
                        value={period.startDate}
                        onChange={e => handleChangePeriodField(period.periodNumber, 'startDate', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`p-end-${period.periodNumber}`} className="block text-xs font-bold text-slate-700">
                        Fecha de cierre
                      </label>
                      <input
                        id={`p-end-${period.periodNumber}`}
                        name={`periodEnd${period.periodNumber}`}
                        type="date"
                        required
                        aria-invalid={hasRangeError ? 'true' : undefined}
                        value={period.endDate}
                        onChange={e => handleChangePeriodField(period.periodNumber, 'endDate', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSavingPeriods}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSavingPeriods ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSavingPeriods ? 'Guardando períodos...' : 'Guardar períodos académicos'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
