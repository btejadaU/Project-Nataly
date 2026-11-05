import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Calendar as CalendarIcon,
  CalendarDays,
  Clock,
  AlertCircle,
  BookOpen,
  User,
  Building2,
  Table,
  CalendarRange
} from 'lucide-react';

import { useScrollLock } from '../../utils/useScrollLock';
import { useApp } from '../../context/AppContext';
import {
  MONTH_NAMES,
  WEEK_DAY_NAMES,
  MONTH_PICKER_HEADER_DAYS,
  getMonday,
  formatWeekRange,
  getAttendanceStatusInfo
} from '../../utils/attendanceSchedule';
import { normalizeDayToNumber } from '../../services/masterScheduleService';

const EMPTY_ARRAY = [];

export default function AttendanceCalendarModal({
  isOpen,
  onClose,
  attendances = EMPTY_ARRAY,
  studentName = 'Estudiante',
  gradeName = '',
  attendanceStats = null,
  initialDate = null,
  student = null,
  rawHorarios: propRawHorarios,
  schedule: _propSchedule,
  subjects: propSubjects,
  teachers: propTeachers,
  grades: propGrades
}) {
  useScrollLock(isOpen);

  const appContext = useApp();

  const rawHorarios = propRawHorarios || appContext?.rawHorarios || EMPTY_ARRAY;
  const subjects = propSubjects || appContext?.subjects || EMPTY_ARRAY;
  const teachers = propTeachers || appContext?.teachers || EMPTY_ARRAY;
  const gradesList = propGrades || appContext?.grades || EMPTY_ARRAY;
  const activeStudent = student || appContext?.activeStudent || null;

  const resolvedGradeName = gradeName || activeStudent?.gradeName || 'Grado Escolar';
  const resolvedStudentName = studentName || activeStudent?.name || 'Estudiante';
  const studentGradeId = activeStudent?.gradeId;

  // Fecha de referencia actual del sistema
  const today = useMemo(() => new Date(), []);
  const realCurrentMonday = useMemo(() => getMonday(today), [today]);

  // Lunes de la semana actualmente visible
  const [currentMonday, setCurrentMonday] = useState(() => {
    return initialDate ? getMonday(new Date(initialDate)) : getMonday(new Date());
  });

  // Estado del selector mensual rápido (popover desplegable)
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const [pickerDate, setPickerDate] = useState(() => new Date(currentMonday));
  const popoverRef = useRef(null);
  const dateButtonRef = useRef(null);

  const handleToggleMonthPicker = () => {
    if (!isMonthPickerOpen) {
      setPickerDate(new Date(currentMonday));
    }
    setIsMonthPickerOpen(prev => !prev);
  };

  // Bloque actualmente seleccionado para inspeccionar en tarjeta flotante
  const [selectedBlock, setSelectedBlock] = useState(null);

  // Vista de detalle al tocar una pill: null | 'asistencias' | 'tardanzas' | 'inasistencias'
  const [activeDetailView, setActiveDetailView] = useState(null);

  // Modo de visualización en móvil: 'day' (pestañas por día) o 'table' (desplazamiento horizontal)
  const [mobileViewMode, setMobileViewMode] = useState('day');
  const [mobileSelectedDayIndex, setMobileSelectedDayIndex] = useState(() => {
    const todayDay = today.getDay(); // 0 = Dom, 1 = Lun, ..., 6 = Sáb
    if (todayDay >= 1 && todayDay <= 5) return todayDay - 1;
    return 0; // Por defecto Lunes
  });

  // Sincronizar fecha inicial al abrir desde deep-link y limpiar vistas secundarias
  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveDetailView(null);
      if (initialDate) {
        const d = new Date(initialDate);
        if (!isNaN(d.getTime())) {
          const mon = getMonday(d);
          setCurrentMonday(mon);
          const dayIdx = d.getDay() === 0 ? 4 : Math.max(0, Math.min(4, d.getDay() - 1));
          setMobileSelectedDayIndex(dayIdx);
        }
      }
    }
  }, [isOpen, initialDate]);

  // Cierre al presionar ESC (cierra popover, bloque o vista detalle antes de cerrar modal)
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isMonthPickerOpen) {
          setIsMonthPickerOpen(false);
        } else if (selectedBlock) {
          setSelectedBlock(null);
        } else if (activeDetailView) {
          setActiveDetailView(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isMonthPickerOpen, selectedBlock, activeDetailView, onClose]);

  // Cierre por clic fuera del popover del calendario mensual
  useEffect(() => {
    if (!isMonthPickerOpen) return undefined;
    const handleClickOutside = (e) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target) &&
        dateButtonRef.current &&
        !dateButtonRef.current.contains(e.target)
      ) {
        setIsMonthPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isMonthPickerOpen]);

  // Navegación de semana
  const isNextWeekDisabled = currentMonday.getTime() >= realCurrentMonday.getTime();

  const handlePrevWeek = () => {
    setCurrentMonday(prev => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7));
    setSelectedBlock(null);
  };

  const handleNextWeek = () => {
    if (isNextWeekDisabled) return;
    setCurrentMonday(prev => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7));
    setSelectedBlock(null);
  };

  const handleJumpToDate = (dateObj) => {
    if (!dateObj || isNaN(dateObj.getTime())) return;
    const mon = getMonday(dateObj);
    setCurrentMonday(mon);
    const dDay = dateObj.getDay();
    const mobileIdx = dDay === 0 ? 4 : Math.max(0, Math.min(4, dDay - 1));
    setMobileSelectedDayIndex(mobileIdx);
    setActiveDetailView(null);
    setSelectedBlock(null);
  };

  // Métricas acumuladas del historial del estudiante
  const stats = useMemo(() => {
    const absences = attendances.filter(a => a.status === 'ausente').length;
    const tardies = attendances.filter(a => a.status === 'tardanza' || a.status === 'justificada').length;
    const attendedCount = attendances.filter(a => a.status === 'presente').length;
    const total = attendances.length;
    const attendedTotal = attendedCount + tardies;
    const pct = total ? Math.round((attendedTotal / total) * 100) : 100;
    return {
      percentage: attendanceStats?.percentage || `${pct}%`,
      absences: attendanceStats?.absences ?? absences,
      tardies: attendanceStats?.tardies ?? tardies,
      attendedCount,
      total,
      hasRecurrentTardies: attendanceStats?.hasRecurrentTardies ?? (tardies >= 3)
    };
  }, [attendanceStats, attendances]);

  // Historial enriquecido para las vistas de resumen al tocar una pill
  const enrichedAttendances = useMemo(() => {
    const studentCourseId = studentGradeId || activeStudent?.gradeId || activeStudent?.class_group_id || activeStudent?.curso_id;
    const courseHorarios = studentCourseId
      ? rawHorarios.filter(h => String(h.class_group_id || h.curso_id) === String(studentCourseId))
      : rawHorarios;

    return [...attendances]
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
      .map((a, idx) => {
        const rawDateStr = (a.date || '').split('T')[0];
        const parts = rawDateStr.split('-').map(Number);
        const dateObj = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(a.date);
        const isValidDate = !isNaN(dateObj.getTime());
        const jsDay = isValidDate ? dateObj.getDay() : 1;
        const dayOfWeekId = jsDay >= 1 && jsDay <= 5 ? jsDay : 1;
        const dayInfo = WEEK_DAY_NAMES.find(w => w.id === dayOfWeekId) || WEEK_DAY_NAMES[0];

        const subjId = a.subject_id || a.materia_id;
        const subj = subjects.find(s => String(s.id) === String(subjId));

        const scheduleBlock = courseHorarios.find(h =>
          String(h.subject_id || h.materia_id) === String(subjId) &&
          normalizeDayToNumber(h.day_of_week || h.dia) === dayOfWeekId
        ) || courseHorarios.find(h => String(h.subject_id || h.materia_id) === String(subjId));

        const teacher = scheduleBlock
          ? teachers.find(t => String(t.id) === String(scheduleBlock.teacher_id || scheduleBlock.docente_id))
          : null;

        const startFmt = scheduleBlock ? (scheduleBlock.hora_inicio || scheduleBlock.start_time || '').slice(0, 5) : '';
        const endFmt = scheduleBlock ? (scheduleBlock.hora_fin || scheduleBlock.end_time || '').slice(0, 5) : '';
        const timeStr = startFmt && endFmt ? `${startFmt} - ${endFmt}` : 'Horario escolar';

        const formattedDate = isValidDate
          ? `${dayInfo.name}, ${dateObj.getDate()} de ${MONTH_NAMES[dateObj.getMonth()]} de ${dateObj.getFullYear()}`
          : rawDateStr || 'Fecha registrada';

        return {
          id: a.id || `att-${idx}`,
          status: a.status,
          dateObj: isValidDate ? dateObj : new Date(),
          dateKey: rawDateStr,
          formattedDate,
          subjectName: subj?.name || a.subject_name || 'Clase registrada',
          teacherName: teacher?.name || a.teacher_name || 'Docente asignado',
          time: timeStr
        };
      });
  }, [attendances, subjects, teachers, rawHorarios, studentGradeId, activeStudent]);

  const filteredDetailRecords = useMemo(() => {
    if (activeDetailView === 'asistencias') {
      return enrichedAttendances.filter(r => r.status === 'presente');
    }
    if (activeDetailView === 'tardanzas') {
      return enrichedAttendances.filter(r => r.status === 'tardanza' || r.status === 'justificada');
    }
    if (activeDetailView === 'inasistencias') {
      return enrichedAttendances.filter(r => r.status === 'ausente');
    }
    return [];
  }, [activeDetailView, enrichedAttendances]);

  // Generación de los 5 días lectivos de la semana activa (Lunes a Viernes)
  const weekDays = useMemo(() => {
    const days = [];
    const studentCourseId = studentGradeId || activeStudent?.gradeId || activeStudent?.class_group_id || activeStudent?.curso_id;
    const gradeCourse = gradesList.find(g => String(g.id) === String(studentCourseId));
    const gradeSalon = gradeCourse?.salon || 'Aula principal';

    // Bloques en base de datos configurados para este curso desde el Master Schedule
    const courseHorarios = studentCourseId
      ? rawHorarios.filter(h => String(h.class_group_id || h.curso_id) === String(studentCourseId))
      : rawHorarios;

    for (let i = 0; i < 5; i++) {
      const d = new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() + i);
      const mStr = String(d.getMonth() + 1).padStart(2, '0');
      const dayStr = String(d.getDate()).padStart(2, '0');
      const dateKey = `${d.getFullYear()}-${mStr}-${dayStr}`;
      const dayOfWeekId = i + 1; // 1 = Lunes, ..., 5 = Viernes

      const isToday = d.toDateString() === today.toDateString();
      const isFuture = d > today && !isToday;

      // 1. Obtener clases para este día desde el Master Schedule (Single Source of Truth)
      const dayRawBlocks = courseHorarios
        .filter(h => normalizeDayToNumber(h.day_of_week || h.dia) === dayOfWeekId)
        .sort((a, b) => (a.hora_inicio || a.start_time || '').localeCompare(b.hora_inicio || b.start_time || ''));

      let periods = [];

      if (dayRawBlocks.length > 0) {
        // Horario explícito configurado en BD / Master Schedule
        periods = dayRawBlocks.map((b, idx) => {
          const subj = subjects.find(s => String(s.id) === String(b.subject_id || b.materia_id));
          const teacher = teachers.find(t => String(t.id) === String(b.teacher_id || b.docente_id));
          const startFmt = (b.hora_inicio || b.start_time || '').slice(0, 5);
          const endFmt = (b.hora_fin || b.end_time || '').slice(0, 5);
          return {
            id: b.id || `raw-${dayOfWeekId}-${idx}`,
            subjectId: b.subject_id || b.materia_id,
            subjectName: subj?.name || (b.is_break ? (b.label || 'Receso escolar') : 'Clase'),
            teacherName: teacher?.name || 'Docente asignado',
            room: gradeSalon,
            time: startFmt && endFmt ? `${startFmt} - ${endFmt}` : '07:00 - 08:00',
            startTime: startFmt || '07:00',
            endTime: endFmt || '08:00',
            isBreak: Boolean(b.is_break),
            label: b.label || '',
            slotIndex: idx,
            slotNumber: idx + 1
          };
        });
      }

      // 2. Asociar el registro histórico de asistencias de ese estudiante (cruce reactivo)
      const dayAttendances = attendances.filter(a => a.date?.split('T')[0] === dateKey);

      const resolvedPeriods = periods.map(period => {
        if (period.isBreak) {
          return {
            ...period,
            status: 'break',
            attendance: null
          };
        }

        // Buscar coincidencia directa por fecha y materia
        const directMatch = dayAttendances.find(a => {
          if (!a.subject_id || !period.subjectId) return false;
          return String(a.subject_id) === String(period.subjectId);
        });

        // Coincidencia de respaldo por fecha sin materia (asistencia general del día)
        const generalMatch = !directMatch ? dayAttendances.find(a => !a.subject_id) : null;
        const matchedRecord = directMatch || generalMatch || null;

        let statusKey = null;
        if (matchedRecord) {
          statusKey = matchedRecord.status || 'presente';
        } else if (isFuture) {
          statusKey = 'future';
        } else {
          statusKey = null; // Sin registro
        }

        return {
          ...period,
          status: statusKey,
          attendance: matchedRecord
        };
      });

      // Resumen del día
      const dayAbsencesCount = dayAttendances.filter(a => a.status === 'ausente').length;
      const dayTardiesCount = dayAttendances.filter(a => a.status === 'tardanza' || a.status === 'justificada').length;

      days.push({
        date: d,
        dateKey,
        dayOfWeekId,
        shortName: WEEK_DAY_NAMES[i].short,
        fullName: WEEK_DAY_NAMES[i].name,
        dayNumber: d.getDate(),
        isToday,
        isFuture,
        periods: resolvedPeriods,
        dayAbsencesCount,
        dayTardiesCount
      });
    }

    return days;
  }, [currentMonday, rawHorarios, subjects, teachers, gradesList, studentGradeId, activeStudent, attendances, today]);

  // Configuración de la cuadrícula del Selector Mensual Rápido (popover)
  const pickerCalendarDays = useMemo(() => {
    const year = pickerDate.getFullYear();
    const month = pickerDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const totalDays = lastDay.getDate();

    let startingDayOfWeek = firstDay.getDay() - 1; // 0 = Lunes, ..., 6 = Domingo
    if (startingDayOfWeek === -1) startingDayOfWeek = 6;

    const days = [];
    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push({ empty: true, key: `empty-${i}` });
    }

    const activeMondayTime = currentMonday.getTime();
    const activeFridayTime = new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() + 4).getTime();

    for (let d = 1; d <= totalDays; d++) {
      const dayObj = new Date(year, month, d);
      const dayTime = dayObj.getTime();
      const isInActiveWeek = dayTime >= activeMondayTime && dayTime <= activeFridayTime;
      const isDayToday = dayObj.toDateString() === today.toDateString();

      const mStr = String(month + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      const dateKey = `${year}-${mStr}-${dStr}`;

      const dayRecords = attendances.filter(a => a.date?.split('T')[0] === dateKey);
      let dayStatusIndicator = null;
      if (dayRecords.some(r => r.status === 'ausente')) {
        dayStatusIndicator = 'ausente';
      } else if (dayRecords.some(r => r.status === 'tardanza' || r.status === 'justificada')) {
        dayStatusIndicator = 'tardanza';
      } else if (dayRecords.some(r => r.status === 'presente')) {
        dayStatusIndicator = 'presente';
      }

      days.push({
        day: d,
        date: dayObj,
        dateKey,
        isInActiveWeek,
        isToday: isDayToday,
        dayStatusIndicator,
        key: `day-${d}`
      });
    }

    return days;
  }, [pickerDate, currentMonday, attendances, today]);

  // Selección de día en el popover mensual
  const handleSelectDayFromPicker = (dayDate) => {
    const newMon = getMonday(dayDate);
    setCurrentMonday(newMon);
    setIsMonthPickerOpen(false);
    setSelectedBlock(null);

    const dDay = dayDate.getDay();
    const mobileIdx = dDay === 0 ? 4 : Math.max(0, Math.min(4, dDay - 1));
    setMobileSelectedDayIndex(mobileIdx);
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-modal-title"
      >
        {/* Cabecera institucional */}
        <div className="p-4 sm:p-5 bg-white border-b border-gray-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5 text-slate-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="calendar-modal-title" className="text-base sm:text-lg font-black text-slate-900 tracking-tight leading-snug">
                  Historial de Asistencia por Clases
                </h3>
                <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                  {resolvedGradeName}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {resolvedStudentName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Cerrar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {activeDetailView ? (
          /* VISTA DE RESUMEN HISTÓRICO AL TOCAR UNA PILL */
          <div className="flex flex-col flex-1 min-h-0">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-slate-100 bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    activeDetailView === 'asistencias'
                      ? 'bg-emerald-500'
                      : activeDetailView === 'tardanzas'
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                  }`}
                />
                <h4 className="font-black text-xs sm:text-sm text-slate-800">
                  {activeDetailView === 'asistencias' && `Resumen de Asistencias (${filteredDetailRecords.length})`}
                  {activeDetailView === 'tardanzas' && `Resumen de Tardanzas (${filteredDetailRecords.length})`}
                  {activeDetailView === 'inasistencias' && `Resumen de Inasistencias (${filteredDetailRecords.length})`}
                </h4>
              </div>

              <button
                type="button"
                onClick={() => setActiveDetailView(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-purple-800 hover:bg-purple-100 border border-purple-200 bg-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5 text-purple-700" />
                <span>Volver al horario general</span>
              </button>
            </div>

            <div className="modal-scrollable-content p-4 sm:p-6 overflow-y-auto flex-1 space-y-2.5">
              {filteredDetailRecords.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/40">
                  <p className="text-sm font-bold text-slate-600">
                    {activeDetailView === 'asistencias' && 'Aún no hay asistencias registradas en el historial.'}
                    {activeDetailView === 'tardanzas' && 'Sin registros de llegadas tarde en el historial.'}
                    {activeDetailView === 'inasistencias' && '¡Excelente! No se registran inasistencias en el historial.'}
                  </p>
                </div>
              ) : (
                filteredDetailRecords.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 bg-white hover:border-purple-200 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                          item.status === 'ausente'
                            ? 'bg-rose-500'
                            : item.status === 'tardanza' || item.status === 'justificada'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className="font-extrabold text-xs sm:text-sm text-slate-900">
                            {item.subjectName}
                          </h5>
                          <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                            {item.time}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-0.5">
                          <span className="font-semibold text-slate-700">{item.formattedDate}</span>
                          {' • '}
                          <span>{item.teacherName}</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleJumpToDate(item.dateObj)}
                      className="self-end sm:self-center inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200/80 transition-colors cursor-pointer shrink-0"
                    >
                      <CalendarIcon className="w-3.5 h-3.5" />
                      <span>Ver en calendario</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Barra de navegación de semana con Selector Mensual Rápido (popover) */}
            <div className="flex items-center justify-between px-3 sm:px-6 py-2.5 border-b border-purple-100 bg-slate-50/50 relative shrink-0">
              <button
                type="button"
                onClick={handlePrevWeek}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-purple-800 hover:bg-purple-100 border border-purple-200/80 bg-white transition-all cursor-pointer"
                aria-label="Semana anterior"
                title="Semana anterior"
              >
                <ChevronLeft className="w-4 h-4 text-purple-700" />
                <span className="hidden sm:inline">Semana ant.</span>
              </button>

              {/* Botón central interactivo con popover */}
              <div className="relative">
                <button
                  ref={dateButtonRef}
                  type="button"
                  onClick={handleToggleMonthPicker}
                  className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-black text-slate-800 hover:text-purple-900 bg-white hover:bg-purple-50 border border-purple-200 transition-all cursor-pointer group"
                  aria-expanded={isMonthPickerOpen}
                  aria-haspopup="dialog"
                  title="Haz clic para seleccionar cualquier mes o semana del año"
                >
                  <CalendarIcon className="w-4 h-4 text-purple-600 group-hover:scale-110 transition-transform" />
                  <span className="capitalize">{formatWeekRange(currentMonday)}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-purple-600 transition-transform duration-200 ${isMonthPickerOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Selector Mensual Rápido (Popover estilo mini-picker) */}
                {isMonthPickerOpen && (
                  <div
                    ref={popoverRef}
                    className="absolute top-full mt-2 left-1/2 -translate-x-1/2 z-50 w-72 sm:w-80 bg-white rounded-3xl shadow-2xl border border-purple-200 p-4 ring-1 ring-black/5 animate-in fade-in zoom-in-95 duration-150"
                    role="dialog"
                    aria-label="Selector de mes y semana"
                  >
                    {/* Navegación del mes del popover */}
                    <div className="flex items-center justify-between pb-3 mb-2 border-b border-purple-100">
                      <button
                        type="button"
                        onClick={() => setPickerDate(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                        className="p-1.5 rounded-xl hover:bg-purple-100 text-purple-800 transition-colors cursor-pointer"
                        aria-label="Mes anterior"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="font-black text-xs sm:text-sm text-slate-800 capitalize">
                        {MONTH_NAMES[pickerDate.getMonth()]} {pickerDate.getFullYear()}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPickerDate(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                        className="p-1.5 rounded-xl hover:bg-purple-100 text-purple-800 transition-colors cursor-pointer"
                        aria-label="Mes siguiente"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Días de la semana en el mini picker */}
                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black text-slate-400 mb-1">
                      {MONTH_PICKER_HEADER_DAYS.map(dayName => (
                        <span key={dayName} className="py-0.5">{dayName}</span>
                      ))}
                    </div>

                    {/* Grilla de días del mes */}
                    <div className="grid grid-cols-7 gap-1">
                      {pickerCalendarDays.map((item) => {
                        if (item.empty) {
                          return <div key={item.key} className="h-7 sm:h-8 rounded-lg" />;
                        }

                        const isCurrentWeekDay = item.isInActiveWeek;

                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => handleSelectDayFromPicker(item.date)}
                            className={`h-7 sm:h-8 rounded-xl flex flex-col items-center justify-center relative text-xs transition-all cursor-pointer ${
                              isCurrentWeekDay
                                ? 'bg-purple-600 text-white font-black'
                                : item.isToday
                                ? 'border border-purple-500 font-bold text-purple-900 bg-purple-50/70 hover:bg-purple-100'
                                : 'hover:bg-slate-100 text-slate-700 font-semibold'
                            }`}
                            title={`Ir a la semana del ${item.day} de ${MONTH_NAMES[pickerDate.getMonth()]}`}
                          >
                            <span>{item.day}</span>
                            {item.dayStatusIndicator && (
                              <span
                                className={`w-1.5 h-1.5 rounded-full absolute bottom-0.5 ${
                                  isCurrentWeekDay ? 'bg-white' : (
                                    item.dayStatusIndicator === 'ausente' ? 'bg-rose-500' :
                                    item.dayStatusIndicator === 'tardanza' ? 'bg-amber-500' :
                                    'bg-emerald-500'
                                  )
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 text-[10px] text-center text-slate-500 font-medium">
                      Toca cualquier día para enfocar su semana completa.
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleNextWeek}
                disabled={isNextWeekDisabled}
                className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  isNextWeekDisabled
                    ? 'text-slate-300 border-slate-200 bg-slate-100/70 cursor-not-allowed opacity-60'
                    : 'text-purple-800 hover:bg-purple-100 border-purple-200/80 bg-white cursor-pointer'
                }`}
                aria-label="Semana siguiente"
                title={isNextWeekDisabled ? 'No disponible para semanas futuras' : 'Semana siguiente'}
              >
                <span className="hidden sm:inline">Semana sig.</span>
                <ChevronRight className="w-4 h-4 text-purple-700" />
              </button>
            </div>

            {/* Selector de modo móvil (Ver por día / Ver cuadrícula completa) */}
            <div className="md:hidden px-3 pt-2.5 pb-1 flex items-center justify-between gap-2 border-b border-purple-50 bg-slate-50/60 shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto py-1 scrollbar-none flex-1">
                {weekDays.map((day, idx) => {
                  const isSelected = mobileSelectedDayIndex === idx;
                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      onClick={() => {
                        setMobileSelectedDayIndex(idx);
                        setMobileViewMode('day');
                      }}
                      className={`px-2.5 py-1 rounded-xl text-xs font-black transition-all shrink-0 flex items-center gap-1 cursor-pointer ${
                        isSelected && mobileViewMode === 'day'
                          ? 'bg-purple-700 text-white'
                          : 'bg-white text-slate-700 border border-slate-200/80 hover:bg-purple-50'
                      }`}
                    >
                      <span>{day.shortName} {day.dayNumber}</span>
                      {day.dayAbsencesCount > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      )}
                      {day.dayTardiesCount > 0 && day.dayAbsencesCount === 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setMobileViewMode(prev => prev === 'day' ? 'table' : 'day')}
                className="p-1.5 rounded-xl border border-purple-200 bg-white text-purple-700 text-xs font-bold shrink-0 cursor-pointer hover:bg-purple-50"
                title={mobileViewMode === 'day' ? 'Ver cuadrícula completa' : 'Ver por día'}
              >
                {mobileViewMode === 'day' ? <Table className="w-4 h-4" /> : <CalendarRange className="w-4 h-4" />}
              </button>
            </div>

            {/* Tarjeta flotante / Inspector de bloque de clase seleccionado */}
            {selectedBlock && (
              <div className="mx-3 sm:mx-6 mt-3 p-3.5 sm:p-4 rounded-2xl bg-purple-50/70 border border-purple-200 animate-in fade-in slide-in-from-top-2 duration-150 shrink-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-black text-sm text-slate-900">
                          {selectedBlock.period.subjectName}
                        </h4>
                        {(() => {
                          const statusInfo = getAttendanceStatusInfo(selectedBlock.period.status, selectedBlock.day.isFuture);
                          return (
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-black border ${statusInfo.badgeClass}`}>
                              <span className={`w-2 h-2 rounded-full ${statusInfo.dotColor}`} />
                              {statusInfo.label}
                            </span>
                          );
                        })()}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-800">
                          {selectedBlock.day.fullName} {selectedBlock.day.dayNumber} de {MONTH_NAMES[selectedBlock.day.date.getMonth()]}
                        </span>
                        <span>•</span>
                        <Clock className="w-3.5 h-3.5 text-purple-600" />
                        <span className="font-mono font-bold text-purple-900">{selectedBlock.period.time}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBlock(null)}
                    className="w-7 h-7 rounded-full bg-slate-200/80 hover:bg-slate-300 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                    aria-label="Cerrar detalle"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Docente y aula */}
                <div className="mt-2.5 pt-2 border-t border-purple-200/60 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Docente: <strong className="text-slate-800">{selectedBlock.period.teacherName}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span>Aula: <strong className="text-slate-800">{selectedBlock.period.room}</strong></span>
                  </div>
                </div>
              </div>
            )}

            {/* Contenido principal: Cuadrícula semanal detallada */}
            <div className="modal-scrollable-content p-3 sm:p-5 overflow-y-auto flex-1 space-y-4">
              {/* VISTA MÓVIL EN PESTAÑAS (Por Día) */}
              <div className={`md:hidden ${mobileViewMode === 'day' ? 'block' : 'hidden'} space-y-2.5`}>
                {(() => {
                  const activeDay = weekDays[mobileSelectedDayIndex] || weekDays[0];
                  if (!activeDay) return null;

                  return (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between pb-1.5 border-b border-purple-100">
                        <span className="font-black text-sm text-purple-900">
                          {activeDay.fullName} {activeDay.dayNumber} de {MONTH_NAMES[activeDay.date.getMonth()]}
                        </span>
                        {activeDay.isToday && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-600 text-white">
                            HOY
                          </span>
                        )}
                      </div>

                      <div className="space-y-2">
                        {activeDay.periods.length === 0 ? (
                          <div className="py-6 px-3 rounded-2xl bg-slate-50/50 border border-dashed border-slate-200 text-center text-xs text-slate-400 font-medium">
                            Sin clases programadas
                          </div>
                        ) : activeDay.periods.map((period) => {
                          if (period.isBreak) {
                            return (
                              <div
                                key={period.id}
                                className="p-2 bg-amber-50/70 rounded-xl text-center border border-amber-200/60 text-xs font-bold text-amber-900 flex items-center justify-center gap-2"
                              >
                                <span>☕</span>
                                <span>{period.label || 'Receso escolar'} ({period.time})</span>
                              </div>
                            );
                          }

                          const statusInfo = getAttendanceStatusInfo(period.status, activeDay.isFuture);
                          const isSelected = selectedBlock?.period.id === period.id && selectedBlock?.dateKey === activeDay.dateKey;

                          return (
                            <div
                              key={period.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedBlock({ day: activeDay, period, attendance: period.attendance, dateKey: activeDay.dateKey })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedBlock({ day: activeDay, period, attendance: period.attendance, dateKey: activeDay.dateKey });
                                }
                              }}
                              className={`p-3 rounded-2xl border transition-all text-left cursor-pointer ${
                                isSelected
                                  ? 'border-purple-600 ring-1 ring-purple-500 bg-purple-50/60'
                                  : statusInfo.cardBorder
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[10px] font-mono font-bold text-slate-500">
                                  {period.time}
                                </span>
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusInfo.dotColor}`}
                                  title={statusInfo.fullLabel}
                                />
                              </div>

                              <h5 className="font-extrabold text-xs sm:text-sm text-slate-900 leading-snug">
                                {period.subjectName}
                              </h5>

                              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                                <span>{period.teacherName}</span>
                                <span>{period.room}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* VISTA EN CUADRÍCULA COMPLETA (Desktop y Móvil modo table con scroll horizontal suave) */}
              <div className={`${mobileViewMode === 'day' ? 'hidden md:block' : 'block'} overflow-x-auto pb-1 scroll-smooth`}>
                <div className="grid grid-cols-5 gap-2.5 min-w-[720px] md:min-w-0 items-start">
                  {weekDays.map((day) => (
                    <div
                      key={day.dateKey}
                      className={`rounded-2xl border p-2.5 flex flex-col transition-all ${
                        day.isToday
                          ? 'bg-purple-50/50 border-purple-300'
                          : 'bg-slate-50/40 border-slate-200/70'
                      }`}
                    >
                      {/* Cabecera del día */}
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/60">
                        <span className="font-black text-xs uppercase tracking-wide text-slate-700">
                          {day.shortName} <span className="text-purple-700 font-extrabold">{day.dayNumber}</span>
                        </span>
                        {day.isToday ? (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-purple-600 text-white">
                            HOY
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-bold">
                            {MONTH_NAMES[day.date.getMonth()].slice(0, 3)}
                          </span>
                        )}
                      </div>

                      {/* Bloques de materias del día */}
                      <div className="space-y-2 flex-1">
                        {day.periods.length === 0 ? (
                          <div className="py-6 px-2 text-center text-[11px] text-slate-400 font-medium bg-white/50 rounded-xl border border-dashed border-slate-200/70">
                            Sin clases programadas
                          </div>
                        ) : day.periods.map((period) => {
                          if (period.isBreak) {
                            return (
                              <div
                                key={period.id}
                                className="p-1.5 bg-amber-50/80 rounded-xl text-center border border-amber-200/60 text-[10px] font-bold text-amber-900"
                              >
                                ☕ {period.label || 'Receso'}
                              </div>
                            );
                          }

                          const statusInfo = getAttendanceStatusInfo(period.status, day.isFuture);
                          const isSelected = selectedBlock?.period.id === period.id && selectedBlock?.dateKey === day.dateKey;

                          return (
                            <div
                              key={period.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedBlock({ day, period, attendance: period.attendance, dateKey: day.dateKey })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedBlock({ day, period, attendance: period.attendance, dateKey: day.dateKey });
                                }
                              }}
                              className={`p-2.5 rounded-xl border transition-all text-left cursor-pointer relative ${
                                isSelected
                                  ? 'border-purple-600 ring-1 ring-purple-500 bg-purple-50/70'
                                  : statusInfo.cardBorder
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-[9px] font-mono font-bold text-slate-500 block">
                                  {period.time}
                                </span>
                                {/* Bolita de color plano sin efectos luminosos */}
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusInfo.dotColor}`}
                                  title={statusInfo.fullLabel}
                                />
                              </div>

                              <h5 className="font-extrabold text-[11px] text-slate-900 leading-snug line-clamp-2">
                                {period.subjectName}
                              </h5>

                              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 font-medium truncate">
                                <span className="truncate">{period.teacherName}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Pie minimalista con las 3 pills interactivas de asistencia */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-100 flex flex-wrap items-center justify-center sm:justify-end gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setActiveDetailView(prev => prev === 'asistencias' ? null : 'asistencias')}
            title="Toca para ver el resumen de clases asistidas"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border font-bold text-xs transition-all cursor-pointer hover:scale-[1.02] active:scale-95 ${
              activeDetailView === 'asistencias'
                ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
            <span>{stats.attendedCount} {stats.attendedCount === 1 ? 'Asistencia' : 'Asistencias'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDetailView(prev => prev === 'tardanzas' ? null : 'tardanzas')}
            title={stats.hasRecurrentTardies ? 'Alerta: Tardanzas recurrentes. Toca para ver el resumen' : 'Toca para ver el resumen de tardanzas'}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border font-bold text-xs transition-all cursor-pointer hover:scale-[1.02] active:scale-95 ${
              activeDetailView === 'tardanzas'
                ? 'bg-amber-100 text-amber-950 border-amber-400'
                : stats.hasRecurrentTardies
                ? 'bg-amber-100 text-amber-950 border-amber-400 animate-bounce'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100/70'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
            <span>{stats.tardies} {stats.tardies === 1 ? 'Tardanza' : 'Tardanzas'}</span>
            {stats.hasRecurrentTardies && (
              <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveDetailView(prev => prev === 'inasistencias' ? null : 'inasistencias')}
            title="Toca para ver el resumen de inasistencias"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border font-bold text-xs transition-all cursor-pointer hover:scale-[1.02] active:scale-95 ${
              activeDetailView === 'inasistencias'
                ? 'bg-rose-100 text-rose-900 border-rose-400'
                : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100/70'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
            <span>{stats.absences} {stats.absences === 1 ? 'Inasistencia' : 'Inasistencias'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
