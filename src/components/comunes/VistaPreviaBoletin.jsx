import React, { useId } from 'react';
import { NEUTRAL_REPORT_CARD_PRESETS, normalizeReportCardConfig } from '../../utils/reportCardEngine';

export default function VistaPreviaBoletin({ model, reportCardConfig }) {
  const captionId = useId();
  const cfg = normalizeReportCardConfig(reportCardConfig || model?.config);
  const subjects = model?.subjects || [];
  const isCompact = cfg.templateStyle === 'compact';
  const showOuterFrame = cfg.templateStyle === 'classic';

  const cssVars = {
    '--rc-paper': cfg.paperColor,
    '--rc-header': cfg.headerColor,
    '--rc-header-text': cfg.headerTextColor,
    '--rc-border': cfg.borderColor,
    '--rc-accent': cfg.accentColor,
    backgroundColor: 'var(--rc-paper)',
    borderColor: 'var(--rc-border)',
    fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif"
  };

  return (
    <article
      style={cssVars}
      className={`rounded-2xl border shadow-sm overflow-hidden text-slate-900 transition-colors ${
        isCompact ? 'p-4 sm:p-5' : 'p-5 sm:p-8'
      }`}
    >
      <div
        style={{ borderColor: 'var(--rc-border)' }}
        className={showOuterFrame ? 'border p-4 sm:p-6 space-y-5' : 'space-y-5'}
      >
        {isCompact && (
          <div
            style={{ backgroundColor: 'var(--rc-accent)' }}
            className="h-1.5 w-full rounded-full"
            aria-hidden="true"
          />
        )}

        {/* Encabezado Principal */}
        <header className="text-center space-y-1">
          <h3
            style={{ color: 'var(--rc-accent)' }}
            className="text-xl sm:text-2xl font-black tracking-wide uppercase"
          >
            BOLETÍN DE NOTAS
          </h3>
          <p className="text-xs sm:text-sm font-semibold text-slate-600">
            {cfg.schoolName}
            {cfg.subtitle ? ` · ${cfg.subtitle}` : ''}
          </p>
        </header>

        {/* Bloque de Información Superior (2 columnas — Puesto en el salón reemplaza Profesor) */}
        <div
          style={{ borderColor: 'var(--rc-border)' }}
          className="grid grid-cols-1 sm:grid-cols-2 border text-xs"
        >
          <div
            style={{ borderColor: 'var(--rc-border)' }}
            className="sm:border-r divide-y"
          >
            <div style={{ borderColor: 'var(--rc-border)' }} className="px-3 py-2 flex gap-2 border-b sm:border-b">
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase shrink-0">
                NOMBRE:
              </span>
              <span className="font-semibold text-slate-900 truncate">{model?.studentName || 'Estudiante'}</span>
            </div>
            <div style={{ borderColor: 'var(--rc-border)' }} className="px-3 py-2 flex gap-2 border-b">
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase shrink-0">
                GRADO:
              </span>
              <span className="font-semibold text-slate-900 truncate">{model?.gradeName || 'Curso'}</span>
            </div>
            <div className="px-3 py-2 flex gap-2 border-b sm:border-b-0" style={{ borderColor: 'var(--rc-border)' }}>
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase shrink-0">
                PUESTO EN EL SALÓN:
              </span>
              <span className="font-bold text-slate-900 truncate">{model?.classroomRank || 'Sin calcular'}</span>
            </div>
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--rc-border)' }}>
            <div style={{ borderColor: 'var(--rc-border)' }} className="px-3 py-2 flex gap-2 border-b">
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase shrink-0">
                AÑO ESCOLAR:
              </span>
              <span className="font-semibold text-slate-900 truncate">{model?.academicYear || '2026'}</span>
            </div>
            <div style={{ borderColor: 'var(--rc-border)' }} className="px-3 py-2 flex gap-2 border-b">
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase shrink-0">
                PLAZO:
              </span>
              <span className="font-semibold text-slate-900 truncate">{model?.termLabel || 'Periodo 1'}</span>
            </div>
            <div className="px-3 py-2 flex gap-2">
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase shrink-0">
                FECHAS:
              </span>
              <span className="font-semibold text-slate-900 truncate">{model?.datesLabel || '—'}</span>
            </div>
          </div>
        </div>

        {/* Tabla Principal de Asignaturas y Calificaciones */}
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={captionId}
          style={{ borderColor: 'var(--rc-border)' }}
          className="overflow-x-auto max-w-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
        >
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-xs">
            <caption id={captionId} className="sr-only">
              Boletín de calificaciones por asignatura para {model?.studentName || 'estudiante'}
            </caption>
            <thead>
              <tr
                style={{
                  backgroundColor: 'var(--rc-header)',
                  color: 'var(--rc-header-text)'
                }}
              >
                <th scope="col" className="py-2.5 px-3 text-left font-bold uppercase tracking-wider sticky left-0 z-10" style={{ backgroundColor: 'var(--rc-header)' }}>
                  Tema
                </th>
                <th scope="col" className="py-2.5 px-3 text-left font-bold uppercase tracking-wider">
                  Profesor
                </th>
                <th scope="col" className="py-2.5 px-2 text-center font-bold uppercase tracking-wider">
                  Periodo 1
                </th>
                <th scope="col" className="py-2.5 px-2 text-center font-bold uppercase tracking-wider">
                  Periodo 2
                </th>
                <th scope="col" className="py-2.5 px-2 text-center font-bold uppercase tracking-wider">
                  Periodo 3
                </th>
                <th scope="col" className="py-2.5 px-2 text-center font-bold uppercase tracking-wider">
                  Periodo 4
                </th>
                <th scope="col" className="py-2.5 px-3 text-center font-bold uppercase tracking-wider">
                  Prom. General
                </th>
              </tr>
            </thead>
            <tbody>
              {subjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 px-3 text-center text-slate-500 italic">
                    Sin asignaturas o notas registradas para mostrar en este período.
                  </td>
                </tr>
              ) : (
                subjects.map((row, index) => (
                  <tr
                    key={row.subjectId || row.subjectName || index}
                    className={index % 2 === 1 ? 'bg-black/[0.03]' : ''}
                  >
                    <th
                      scope="row"
                      style={{
                        borderColor: 'var(--rc-border)',
                        backgroundColor: index % 2 === 1 ? 'var(--rc-paper)' : 'var(--rc-paper)'
                      }}
                      className="py-2 px-3 text-left font-bold text-slate-900 border-t sticky left-0"
                    >
                      {row.subjectName}
                    </th>
                    <td style={{ borderColor: 'var(--rc-border)' }} className="py-2 px-3 text-slate-700 border-t">
                      {row.teacherName}
                    </td>
                    <td style={{ borderColor: 'var(--rc-border)' }} className="py-2 px-2 text-center font-medium text-slate-800 border-t tabular-nums">
                      {row.p1}
                    </td>
                    <td style={{ borderColor: 'var(--rc-border)' }} className="py-2 px-2 text-center font-medium text-slate-800 border-t tabular-nums">
                      {row.p2}
                    </td>
                    <td style={{ borderColor: 'var(--rc-border)' }} className="py-2 px-2 text-center font-medium text-slate-800 border-t tabular-nums">
                      {row.p3}
                    </td>
                    <td style={{ borderColor: 'var(--rc-border)' }} className="py-2 px-2 text-center font-medium text-slate-800 border-t tabular-nums">
                      {row.p4}
                    </td>
                    <td
                      style={{ borderColor: 'var(--rc-border)', color: 'var(--rc-accent)' }}
                      className="py-2 px-3 text-center font-black border-t tabular-nums"
                    >
                      {row.finalGrade}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Dos secciones de resumen: Período actual vs General acumulado */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {/* Sección 1: Resumen del Período Actual */}
          <section
            aria-label={`Resumen ${model?.termLabel || 'Periodo'}`}
            style={{ borderColor: 'var(--rc-border)' }}
            className="border"
          >
            <div
              style={{ borderColor: 'var(--rc-border)', color: 'var(--rc-accent)' }}
              className="bg-black/[0.06] px-3 py-2 font-black uppercase tracking-wide border-b"
            >
              Resumen {model?.termLabel || 'Periodo'}
            </div>
            <div
              style={{ borderColor: 'var(--rc-border)' }}
              className="px-3 py-2 flex items-center justify-between gap-2 border-b"
            >
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase">
                PROMEDIO DEL PERÍODO:
              </span>
              <span
                style={{ color: 'var(--rc-accent)' }}
                className="text-sm font-black tabular-nums"
              >
                {model?.periodAverage || '—'}
              </span>
            </div>
            <div className="grid grid-cols-2">
              <div style={{ borderColor: 'var(--rc-border)' }} className="px-3 py-2 flex items-center gap-2 border-r">
                <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase">
                  AUSENCIAS:
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{model?.periodAbsences ?? 0}</span>
              </div>
              <div className="px-3 py-2 flex items-center gap-2">
                <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase">
                  TARDÍAS:
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{model?.periodTardies ?? 0}</span>
              </div>
            </div>
          </section>

          {/* Sección 2: Resumen General Acumulado */}
          <section
            aria-label="Resumen General Acumulado"
            style={{ borderColor: 'var(--rc-border)' }}
            className="border"
          >
            <div
              style={{ borderColor: 'var(--rc-border)', color: 'var(--rc-accent)' }}
              className="bg-black/[0.06] px-3 py-2 font-black uppercase tracking-wide border-b"
            >
              Resumen General Acumulado
            </div>
            <div
              style={{ borderColor: 'var(--rc-border)' }}
              className="px-3 py-2 flex items-center justify-between gap-2 border-b"
            >
              <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase">
                PROMEDIO GENERAL:
              </span>
              <span
                style={{ color: 'var(--rc-accent)' }}
                className="text-sm font-black tabular-nums"
              >
                {model?.overallAverage || '—'}
              </span>
            </div>
            <div className="grid grid-cols-2">
              <div style={{ borderColor: 'var(--rc-border)' }} className="px-3 py-2 flex items-center gap-2 border-r">
                <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase">
                  AUSENCIAS:
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{model?.absences ?? 0}</span>
              </div>
              <div className="px-3 py-2 flex items-center gap-2">
                <span style={{ color: 'var(--rc-accent)' }} className="font-extrabold uppercase">
                  TARDÍAS:
                </span>
                <span className="font-bold text-slate-900 tabular-nums">{model?.tardies ?? 0}</span>
              </div>
            </div>
          </section>
        </div>

        {/* Espacio de Firma */}
        {cfg.showSignature && (
          <div className="pt-4 flex flex-col items-center justify-center">
            <div className="h-14 flex items-end justify-center mb-1">
              {cfg.signatureUrl ? (
                <img
                  src={cfg.signatureUrl}
                  alt="Firma institucional"
                  className="max-h-14 max-w-[180px] object-contain"
                />
              ) : null}
            </div>
            <div
              style={{ borderColor: 'var(--rc-border)' }}
              className="w-56 border-t pt-1.5 text-center"
            >
              <p className="text-[11px] font-bold text-slate-700">
                {cfg.signerTitle || 'Rectoría / Coordinación Académica'}
              </p>
            </div>
          </div>
        )}

        {/* Pie de Página: Ciudad, Teléfono y Logo */}
        <footer
          style={{ borderColor: 'var(--rc-border)' }}
          className="pt-3 border-t flex items-end justify-between gap-4 text-xs"
        >
          <div className="space-y-0.5 text-slate-700 min-w-0">
            <p style={{ color: 'var(--rc-accent)' }} className="font-bold truncate">
              {cfg.schoolName}
            </p>
            <p className="truncate">Ciudad / Dirección: {cfg.city}</p>
            <p className="truncate">Teléfono: {cfg.phone}</p>
          </div>
          <div className="shrink-0">
            {cfg.logoUrl ? (
              <img
                src={cfg.logoUrl}
                alt={`Logo ${cfg.schoolName}`}
                className="w-14 h-14 object-contain"
              />
            ) : (
              <div
                style={{ borderColor: 'var(--rc-border)' }}
                className="w-14 h-14 border border-dashed flex items-center justify-center text-[10px] font-bold text-slate-500"
              >
                LOGO
              </div>
            )}
          </div>
        </footer>
      </div>
    </article>
  );
}

export { NEUTRAL_REPORT_CARD_PRESETS };
