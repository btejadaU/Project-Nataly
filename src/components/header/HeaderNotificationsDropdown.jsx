import React from 'react';
import {
  Bell,
  CheckCheck,
  CalendarX,
  BookOpen,
  Award,
  AlertCircle,
  FileCheck
} from 'lucide-react';
import { formatNotificationDate } from '../../utils/formatters';

/**
 * Clasifica una alerta según su título para asignarle icono y color semántico.
 */
function getAlertVisual(title = '') {
  const lowerTitle = title.toLowerCase();
  const isAbsence = lowerTitle.includes('inasistencia') || lowerTitle.includes('falta') || lowerTitle.includes('llegada tarde');
  const isDispute = lowerTitle.includes('revisión') || lowerTitle.includes('disputa') || lowerTitle.includes('inconformidad') || lowerTitle.includes('acuerdo');
  const isReadConfirmation = lowerTitle.includes('lectura') || lowerTitle.includes('firma') || lowerTitle.includes('enterado');
  const isTask = !isDispute && !isReadConfirmation && lowerTitle.includes('tarea');
  const isGrade = !isDispute && !isReadConfirmation && (lowerTitle.includes('calificación') || lowerTitle.includes('nota'));

  if (isDispute) return { Icon: AlertCircle, tone: 'bg-rose-50 text-rose-600' };
  if (isReadConfirmation) return { Icon: FileCheck, tone: 'bg-emerald-50 text-emerald-600' };
  if (isAbsence) return { Icon: CalendarX, tone: 'bg-rose-50 text-rose-600' };
  if (isTask) return { Icon: BookOpen, tone: 'bg-purple-50 text-purple-600' };
  if (isGrade) return { Icon: Award, tone: 'bg-emerald-50 text-emerald-600' };
  return { Icon: Bell, tone: 'bg-slate-100 text-slate-600' };
}

export function HeaderNotificationsButton({ isOpen, unreadCount, onToggle }) {
  const hasUnread = unreadCount > 0;

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`relative p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer ${
        hasUnread
          ? 'text-amber-600 bg-amber-50/90 border-amber-200 animate-bell-glow'
          : isOpen
          ? 'text-purple-700 bg-purple-50 border-purple-100'
          : 'text-slate-500 hover:text-purple-700 hover:bg-slate-50 border-slate-200/70'
      }`}
      title={hasUnread ? `${unreadCount} notificaciones pendientes` : 'Notificaciones internas del colegio'}
      aria-label="Notificaciones"
      aria-expanded={isOpen}
    >
      <Bell
        className={`w-4 h-4 sm:w-5 sm:h-5 transition-transform ${
          hasUnread && !isOpen ? 'animate-bell-ring' : ''
        }`}
      />
      {hasUnread && (
        <span className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-4.5 px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white ring-2 ring-white">
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  );
}

export default function HeaderNotificationsDropdown({
  alerts,
  unreadCount,
  footerText,
  onAlertClick,
  onMarkAllRead
}) {
  const hasUnread = unreadCount > 0;

  return (
    <div className="fixed inset-x-3 top-16 mt-2 sm:absolute sm:top-full sm:inset-x-auto sm:right-0 sm:mt-2 sm:w-96 max-w-md mx-auto sm:mx-0 bg-white rounded-2xl shadow-xl border border-slate-100 p-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
      {/* Cabecera */}
      <div className="flex items-center justify-between px-1 pb-2.5 border-b border-slate-100 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h4 className="text-sm font-bold text-slate-800 truncate">Notificaciones</h4>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
            hasUnread ? 'text-amber-700 bg-amber-50' : 'text-slate-500 bg-slate-100'
          }`}>
            {hasUnread ? `${unreadCount} pendientes` : `${alerts.length} total`}
          </span>
        </div>
        {hasUnread && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="text-[11px] font-semibold text-purple-700 hover:bg-purple-50 px-2 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer shrink-0"
            title="Marcar todas como leídas"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Leer todas</span>
          </button>
        )}
      </div>

      {/* Lista */}
      <div className="modal-scrollable-content max-h-[60vh] sm:max-h-80 overflow-y-auto my-2 space-y-1">
        {alerts.length === 0 ? (
          <div className="py-8 text-center text-slate-400">
            <Bell className="w-7 h-7 mx-auto mb-2 opacity-30" />
            <p className="text-xs font-medium">No hay notificaciones registradas.</p>
          </div>
        ) : (
          alerts.map(alert => {
            const { Icon, tone } = getAlertVisual(alert.title);
            return (
              <div
                key={alert.id}
                onClick={() => onAlertClick(alert)}
                className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
                  !alert.read ? 'bg-amber-50/50 hover:bg-amber-50' : 'hover:bg-slate-50 opacity-80'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${tone}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-800 leading-snug line-clamp-2">
                        {!alert.read && (
                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-rose-500 mr-1.5 align-middle" aria-label="Nueva" />
                        )}
                        {alert.title}
                      </p>
                      <span className="text-[10px] text-slate-400 shrink-0 whitespace-nowrap mt-0.5">
                        {formatNotificationDate(alert.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed break-words">
                      {alert.message}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pie */}
      <div className="pt-2 px-1 border-t border-slate-100">
        <p className="text-[11px] text-slate-400">{footerText}</p>
      </div>
    </div>
  );
}

