import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/**
 * Banner morado estandarizado para los módulos de administración.
 *
 * Layout:
 * - Fila superior: botón compacto "Volver" (glassmorphism).
 * - Cuerpo: título + subtítulo a la izquierda; cápsula de categoría a la derecha en desktop
 *   y debajo del subtítulo en móvil.
 * - Dock inferior (opcional): `children` (pestañas / selectores) y `actions`.
 */
export default function BannerAdmin({
  icon: Icon,
  category,
  title,
  subtitle,
  onBack,
  actions,
  children
}) {
  const { navigateAdmin } = useApp();
  const handleBack = onBack || (() => navigateAdmin('hub'));
  const hasDock = Boolean(children || actions);

  return (
    <div className="rounded-3xl bg-gradient-to-br from-purple-900 via-indigo-900 to-slate-900 text-white p-4 sm:p-7 shadow-md relative overflow-hidden">
      <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 rounded-full bg-purple-500/10 blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-8">
        <div className="space-y-2 min-w-0 max-w-2xl">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-purple-100 hover:text-white border border-white/15 text-xs font-semibold backdrop-blur-xs transition-all cursor-pointer"
            aria-label="Volver al panel principal"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver</span>
          </button>

          <h2 className="text-xl sm:text-3xl font-black tracking-tight">{title}</h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-purple-200/80 leading-relaxed">{subtitle}</p>
          )}

          {category && (
            <div className="lg:hidden pt-1 flex">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/30 text-[10px] font-bold uppercase tracking-wider">
                {Icon && <Icon className="w-3 h-3 shrink-0" />}
                <span className="truncate">{category}</span>
              </span>
            </div>
          )}
        </div>

        {category && (
          <div className="hidden lg:flex items-center gap-3 shrink-0 pl-2 pr-5 py-2 rounded-2xl bg-white/[0.07] border border-white/15 backdrop-blur-md shadow-inner">
            {Icon && (
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-fuchsia-400/30 to-purple-500/30 ring-1 ring-white/20 flex items-center justify-center">
                <Icon className="w-5 h-5 text-fuchsia-100" />
              </span>
            )}
            <div className="leading-tight">
              <p className="text-[10px] uppercase tracking-[0.2em] text-purple-300/80 font-semibold">Módulo</p>
              <p className="text-xs font-black uppercase tracking-wider text-white">{category}</p>
            </div>
          </div>
        )}
      </div>

      {hasDock && (
        <div className="relative z-10 mt-4 sm:mt-5 pt-3.5 sm:pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {children && <div className="w-full sm:w-auto min-w-0">{children}</div>}
          {actions && <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">{actions}</div>}
        </div>
      )}
    </div>
  );
}

/** Contenedor de pestañas oscuro translúcido optimizado para móvil (1 sola fila fluida) y escritorio. */
export function PestanasBanner({ tabs, active, onChange }) {
  return (
    <div className="flex sm:inline-flex items-center gap-1 p-1 rounded-2xl bg-black/30 border border-white/15 w-full sm:w-auto overflow-x-auto no-scrollbar">
      {tabs.map(({ id, label, icon: TabIcon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={`flex-1 sm:flex-initial justify-center px-2.5 sm:px-4 py-2 sm:py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${active === id
            ? 'bg-white text-purple-950 shadow-sm'
            : 'text-purple-200 hover:text-white'
            }`}
        >
          {TabIcon && <TabIcon className="w-3.5 h-3.5 shrink-0" />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
