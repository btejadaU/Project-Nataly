/**
 * Utilidades algorítmicas y de formato para la vista semanal de asistencia por clases.
 */

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export const WEEK_DAY_NAMES = [
  { id: 1, name: 'Lunes', short: 'Lun' },
  { id: 2, name: 'Martes', short: 'Mar' },
  { id: 3, name: 'Miércoles', short: 'Mié' },
  { id: 4, name: 'Jueves', short: 'Jue' },
  { id: 5, name: 'Viernes', short: 'Vie' }
];

export const MONTH_PICKER_HEADER_DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/**
 * Devuelve el Lunes a las 00:00:00 local de la semana correspondiente a cualquier fecha.
 */
export function getMonday(date) {
  if (!date) return new Date();
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Domingo, 1 = Lunes, ..., 6 = Sábado
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Formatea el rango de la semana: ej. "12 - 16 de Octubre, 2026"
 */
export function formatWeekRange(monday) {
  if (!monday || isNaN(monday.getTime())) return '';
  const friday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 4);
  const mDay = monday.getDate();
  const fDay = friday.getDate();
  const mMonth = monday.getMonth();
  const fMonth = friday.getMonth();
  const mYear = monday.getFullYear();
  const fYear = friday.getFullYear();

  if (mMonth === fMonth && mYear === fYear) {
    return `${mDay} - ${fDay} de ${MONTH_NAMES[mMonth]}, ${mYear}`;
  }
  if (mYear === fYear) {
    return `${mDay} de ${MONTH_NAMES[mMonth]} - ${fDay} de ${MONTH_NAMES[fMonth]}, ${mYear}`;
  }
  return `${mDay} de ${MONTH_NAMES[mMonth]}, ${mYear} - ${fDay} de ${MONTH_NAMES[fMonth]}, ${fYear}`;
}

/**
 * Determina si una semana es posterior a la semana real actual.
 */
export function isWeekInFuture(monday, referenceDate = new Date()) {
  const currentRealMonday = getMonday(referenceDate);
  return monday.getTime() > currentRealMonday.getTime();
}

/**
 * Configuración visual y semántica del estado de asistencia.
 */
export function getAttendanceStatusInfo(status, isFuture = false) {
  switch (status) {
    case 'presente':
      return {
        key: 'presente',
        label: 'A tiempo',
        fullLabel: 'Asistió a tiempo (Presente)',
        lightClass: 'bg-emerald-500',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-bold',
        cardBorder: 'border-emerald-200 bg-emerald-50/20 hover:border-emerald-300',
        dotColor: 'bg-emerald-500',
        icon: 'check'
      };
    case 'tardanza':
      return {
        key: 'tardanza',
        label: 'Retraso',
        fullLabel: 'Llegada con retraso',
        lightClass: 'bg-amber-500',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200 font-bold',
        cardBorder: 'border-amber-200 bg-amber-50/25 hover:border-amber-300',
        dotColor: 'bg-amber-500',
        icon: 'clock'
      };
    case 'justificada':
      return {
        key: 'justificada',
        label: 'Justificada',
        fullLabel: 'Retraso / Falta justificada',
        lightClass: 'bg-amber-500',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200 font-bold',
        cardBorder: 'border-amber-200 bg-amber-50/25 hover:border-amber-300',
        dotColor: 'bg-amber-500',
        icon: 'clock'
      };
    case 'ausente':
      return {
        key: 'ausente',
        label: 'Inasistencia',
        fullLabel: 'Inasistencia registrada',
        lightClass: 'bg-rose-500',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200 font-bold',
        cardBorder: 'border-rose-200 bg-rose-50/25 hover:border-rose-300',
        dotColor: 'bg-rose-500',
        icon: 'alert'
      };
    default:
      if (isFuture) {
        return {
          key: 'future',
          label: 'Programada',
          fullLabel: 'Clase programada',
          lightClass: 'bg-slate-300',
          badgeClass: 'bg-slate-50 text-slate-400 border-slate-200/60 font-medium',
          cardBorder: 'border-slate-200/70 bg-white hover:border-slate-300',
          dotColor: 'bg-slate-300',
          icon: 'empty'
        };
      }
      return {
        key: 'unrecorded',
        label: 'Sin registro',
        fullLabel: 'Sin registro de asistencia',
        lightClass: 'bg-slate-300',
        badgeClass: 'bg-slate-50 text-slate-400 border-slate-200/60 font-medium',
        cardBorder: 'border-slate-200/70 bg-white hover:border-slate-300',
        dotColor: 'bg-slate-300',
        icon: 'empty'
      };
  }
}

/**
 * Franjas base estándar de 6 clases con 1 receso matutino.
 */
export const DEFAULT_SCHOOL_PERIODS = [
  { slotIndex: 0, startTime: '07:00', endTime: '08:00', time: '07:00 - 08:00', isBreak: false, slotNumber: 1 },
  { slotIndex: 1, startTime: '08:00', endTime: '09:00', time: '08:00 - 09:00', isBreak: false, slotNumber: 2 },
  { slotIndex: 2, startTime: '09:00', endTime: '10:00', time: '09:00 - 10:00', isBreak: false, slotNumber: 3 },
  { slotIndex: 3, startTime: '10:00', endTime: '10:30', time: '10:00 - 10:30', isBreak: true, label: 'Receso escolar' },
  { slotIndex: 4, startTime: '10:30', endTime: '11:30', time: '10:30 - 11:30', isBreak: false, slotNumber: 4 },
  { slotIndex: 5, startTime: '11:30', endTime: '12:30', time: '11:30 - 12:30', isBreak: false, slotNumber: 5 },
  { slotIndex: 6, startTime: '12:30', endTime: '13:30', time: '12:30 - 13:30', isBreak: false, slotNumber: 6 }
];
