import React from 'react';
import { ChevronDown, Settings, LogOut, Check, User, Trophy } from 'lucide-react';
import { formatRankingLabel } from '../../utils/reportCardEngine';

/**
 * Avatar estandarizado de rol. Misma forma y paleta para todos los roles;
 * solo cambia el icono semántico.
 */
export function AvatarRol({ Icon, size = 'sm' }) {
  const sizes = size === 'lg'
    ? 'w-10 h-10 rounded-xl [&>svg]:w-5 [&>svg]:h-5'
    : 'w-8 h-8 sm:w-9 sm:h-9 rounded-xl [&>svg]:w-4 [&>svg]:h-4';

  return (
    <div className={`${sizes} flex items-center justify-center shrink-0 bg-purple-600 text-white`}>
      <Icon />
    </div>
  );
}

/**
 * Botón (pill) del usuario en la barra superior.
 */
export function BotonPerfilEncabezado({ name, roleLabel, Icon, isOpen, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`group flex items-center gap-2.5 p-1 sm:pl-3 sm:pr-2 sm:py-1.5 rounded-xl border transition-colors cursor-pointer ${
        isOpen ? 'bg-slate-50 border-slate-200' : 'border-transparent hover:bg-slate-50 hover:border-slate-200'
      }`}
      title="Ver perfil y opciones de cuenta"
      aria-expanded={isOpen}
      aria-haspopup="menu"
    >
      <div className="hidden sm:block text-right min-w-0 max-w-[14rem]">
        <div className="text-sm font-semibold text-slate-800 truncate">{name}</div>
        <div className="text-[11px] text-slate-500 truncate">{roleLabel}</div>
      </div>
      <AvatarRol Icon={Icon} />
      <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
    </button>
  );
}

/**
 * Selector de estudiante a cargo (exclusivo del rol acudiente).
 */
function StudentSelector({ students, studentRankings, activeStudentId, onSelect }) {
  return (
    <div className="pt-3">
      <p className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        Estudiantes a cargo ({students.length})
      </p>
      <div className="space-y-1 max-h-64 overflow-y-auto" role="radiogroup" aria-label="Estudiante activo">
        {students.map(student => {
          const isCurrent = student.id === activeStudentId;
          const rankInfo = studentRankings?.[student.id] || null;
          const hasRank = Boolean(rankInfo?.rank && rankInfo?.totalStudents);
          const isTopThree = hasRank && rankInfo.rank <= 3;

          return (
            <button
              key={student.id}
              type="button"
              role="radio"
              aria-checked={isCurrent}
              onClick={() => onSelect(student.id)}
              className={`w-full flex items-center gap-2.5 p-2 rounded-xl text-left border transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-purple-50/70 border-purple-200'
                  : 'border-transparent hover:bg-slate-50'
              }`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isCurrent ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-500'
              }`}>
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-800 truncate">{student.name}</div>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <span className="text-[11px] text-slate-500 truncate">Grado {student.gradeName}</span>
                  {rankInfo && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isTopThree
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                      title="Puesto acumulado privado dentro del salón"
                    >
                      {isTopThree && <Trophy className="w-2.5 h-2.5 text-amber-600 shrink-0" />}
                      <span>Puesto {formatRankingLabel(rankInfo)}</span>
                    </span>
                  )}
                </div>
              </div>
              {isCurrent && <Check className="w-4 h-4 text-purple-600 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Menú desplegable de perfil, idéntico en estructura para todos los roles.
 * Solo el acudiente recibe `students` para mostrar el selector de estudiante.
 */
export default function MenuPerfil({
  name,
  email,
  roleLabel,
  Icon,
  students,
  studentRankings,
  activeStudentId,
  onSelectStudent,
  onOpenSettings,
  onSignOut
}) {
  const showStudentSelector = Array.isArray(students) && students.length > 0;

  return (
    <div
      className="fixed inset-x-3 top-16 mt-2 sm:absolute sm:top-full sm:inset-x-auto sm:right-0 sm:mt-2 sm:w-80 max-w-md mx-auto sm:mx-0 bg-white rounded-2xl shadow-xl border border-slate-100 p-3 z-50 animate-in fade-in zoom-in-95 duration-150 max-h-[85vh] overflow-y-auto"
      role="menu"
    >
      {/* Identidad del usuario */}
      <div className="flex items-center gap-3 p-2">
        <AvatarRol Icon={Icon} size="lg" />
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-bold text-slate-900 truncate">{name}</h4>
          {email && <p className="text-xs text-slate-500 truncate">{email}</p>}
          <span className="inline-block mt-1 text-[10px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">
            {roleLabel}
          </span>
        </div>
      </div>

      {/* Selector exclusivo del acudiente */}
      {showStudentSelector && (
        <div className="mt-1 border-t border-slate-100">
          <StudentSelector
            students={students}
            studentRankings={studentRankings}
            activeStudentId={activeStudentId}
            onSelect={onSelectStudent}
          />
        </div>
      )}

      {/* Acciones de cuenta */}
      <div className="mt-2 pt-2 border-t border-slate-100 space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={onOpenSettings}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 text-slate-400" />
          <span>Mi Perfil y Configuración</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </div>
  );
}

