import React, { useState, useMemo, useRef } from 'react';
import {
  Calendar,
  Clock,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  BookOpen,
  User,
  Building,
  Coffee,
  Minus,
  Wand2,
  RefreshCw,
  CheckCircle2,
  Loader2
} from 'lucide-react';
import Swal from '../../utils/swal';
import { useApp } from '../../context/AppContext';
import BannerAdmin from './BannerAdmin';
import { ModalBase, EncabezadoModalBase } from '../comunes/ModalBase';
import { solveScheduleWithRust } from '../../services/rustCoreBridge';
import {
  START_HOUR_OPTIONS,
  timeToMinutes,
  minutesToTime,
  doTimeRangesOverlap,
  generateScheduleTimeline,
  checkScheduleCollision
} from '../../utils/scheduleTimeline';

// Días escolares estándar (1: Lunes ... 6: Sábado)
const DAYS_CONFIG = [
  { id: 1, name: 'Lunes', short: 'Lun' },
  { id: 2, name: 'Martes', short: 'Mar' },
  { id: 3, name: 'Miércoles', short: 'Mié' },
  { id: 4, name: 'Jueves', short: 'Jue' },
  { id: 5, name: 'Viernes', short: 'Vie' },
  { id: 6, name: 'Sábado', short: 'Sáb' }
];

function readSavedCourseConfig(courseId, courses = []) {
  if (!courseId) return null;
  const remoteCourse = Array.isArray(courses) ? courses.find(c => c.id === courseId) : null;
  if (remoteCourse?.scheduleConfig && typeof remoteCourse.scheduleConfig === 'object') {
    return remoteCourse.scheduleConfig;
  }
  if (typeof localStorage === 'undefined') return null;
  try {
    const saved = localStorage.getItem(`schedule_config_${courseId}`);
    return saved ? JSON.parse(saved) : null;
  } catch (e) {
    console.error('Error al cargar configuración de horario:', e);
    return null;
  }
}

export default function EditorHorarioSemanal({ onNavigateToTeachers }) {
  const {
    grades,
    subjects,
    teachers,
    salones,
    rawHorarios,
    teacherAssignments,
    saveScheduleBlock,
    deleteScheduleBlock,
    replaceCourseScheduleBlocks,
    saveCourseScheduleConfig,
    navigateAdmin
  } = useApp();

  // Curso seleccionado actualmente para ver/editar su horario
  const initialCourseId = grades[0]?.id || '';
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [includeSaturday, setIncludeSaturday] = useState(false);

  // 1. Configuración dinámica de jornada: Hora de inicio y número de franjas base
  const [startHour, setStartHour] = useState(() => readSavedCourseConfig(initialCourseId, grades)?.startHour || '07:00');
  const [totalSlots, setTotalSlots] = useState(() => readSavedCourseConfig(initialCourseId, grades)?.totalSlots || 6);
  // Lista de recesos flexibles: [{ slotIndex: number, duration: number }]
  const [breaks, setBreaks] = useState(() => {
    const savedBreaks = readSavedCourseConfig(initialCourseId, grades)?.breaks;
    return Array.isArray(savedBreaks) ? savedBreaks : [];
  });

  const handleSelectCourse = (newCourseId) => {
    setSelectedCourseId(newCourseId);
    const parsed = readSavedCourseConfig(newCourseId, grades);
    if (parsed) {
      if (parsed.startHour) setStartHour(parsed.startHour);
      if (parsed.totalSlots) setTotalSlots(parsed.totalSlots);
      if (Array.isArray(parsed.breaks)) setBreaks(parsed.breaks);
    }
  };

  // Modales de interacción
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState(null); // null para nuevo bloque, o bloque existente
  const [viewingBlock, setViewingBlock] = useState(null); // bloque seleccionado para inspeccionar

  // Modal para configurar receso
  const [isBreakModalOpen, setIsBreakModalOpen] = useState(false);
  const [breakModalTargetSlot, setBreakModalTargetSlot] = useState(2);
  const [breakModalDuration, setBreakModalDuration] = useState(20);

  // Modal del generador automático en Rust/WASM
  const [isAutoModalOpen, setIsAutoModalOpen] = useState(false);
  const [keepExistingBlocks, setKeepExistingBlocks] = useState(false);
  const [autoSeed, setAutoSeed] = useState(1);
  const [isGeneratingAuto, setIsGeneratingAuto] = useState(false);
  const [isApplyingAuto, setIsApplyingAuto] = useState(false);
  const [autoProposal, setAutoProposal] = useState(null);
  const [autoError, setAutoError] = useState('');

  // Estado del formulario de bloque
  const [formData, setFormData] = useState({
    blockType: 'class', // 'class' | 'break'
    breakDuration: 20,
    slotIndex: 0,
    dayOfWeek: 1,
    startTime: '07:00',
    endTime: '08:00',
    subjectId: '',
    teacherId: '',
    topic: ''
  });

  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const persistConfig = (newStartHour, newTotalSlots, newBreaks) => {
    if (!selectedCourseId) return;
    const nextConfig = {
      startHour: newStartHour,
      totalSlots: newTotalSlots,
      breaks: newBreaks
    };
    const configKey = `schedule_config_${selectedCourseId}`;
    localStorage.setItem(configKey, JSON.stringify(nextConfig));
    saveCourseScheduleConfig?.(selectedCourseId, nextConfig);
  };

  const scrollContainerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0, hasMoved: false });

  // Manejo de arrastre (pan con el mouse sobre el fondo de la tabla)
  const handlePointerDown = e => {
    // Si no es el botón primario del mouse, ignorar
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Si el usuario toca o hace clic en un elemento interactivo (bloque de clase, botón, enlace, etc.),
    // NO iniciamos arrastre de contenedor ni capturamos el puntero para que el clic/tap se ejecute de inmediato
    if (e.target.closest('button, [role="button"], a, input, select, [data-interactive="true"], [data-schedule-block="true"]')) {
      isDraggingRef.current = false;
      if (dragStartRef.current) {
        dragStartRef.current.hasMoved = false;
      }
      return;
    }

    // En dispositivos táctiles el desplazamiento es manejado fluidamente por el navegador con touchAction: 'pan-x pan-y'
    if (e.pointerType !== 'mouse') return;

    const container = scrollContainerRef.current;
    if (!container) return;

    isDraggingRef.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
      hasMoved: false,
      pointerId: e.pointerId
    };
  };

  const handlePointerMove = e => {
    if (!isDraggingRef.current || e.pointerType !== 'mouse') return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (!dragStartRef.current.hasMoved && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      dragStartRef.current.hasMoved = true;
      try {
        if (!container.hasPointerCapture(dragStartRef.current.pointerId)) {
          container.setPointerCapture(dragStartRef.current.pointerId);
        }
      } catch {
        // ignore
      }
    }

    if (dragStartRef.current.hasMoved) {
      container.scrollLeft = dragStartRef.current.scrollLeft - dx;
      container.scrollTop = dragStartRef.current.scrollTop - dy;
    }
  };

  const handlePointerUp = e => {
    if (e && e.pointerType === 'mouse' && scrollContainerRef.current) {
      try {
        if (scrollContainerRef.current.hasPointerCapture(e.pointerId)) {
          scrollContainerRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    isDraggingRef.current = false;
    setTimeout(() => {
      if (dragStartRef.current) {
        dragStartRef.current.hasMoved = false;
      }
    }, 50);
  };

  const handlePointerCancel = () => {
    isDraggingRef.current = false;
    if (dragStartRef.current) {
      dragStartRef.current.hasMoved = false;
    }
  };

  const activeCourse = useMemo(() => {
    return grades.find(g => g.id === selectedCourseId) || grades[0] || null;
  }, [grades, selectedCourseId]);

  const activeDays = useMemo(() => {
    return includeSaturday ? DAYS_CONFIG : DAYS_CONFIG.slice(0, 5);
  }, [includeSaturday]);

  // Lista de todos los bloques de horario existentes
  const allBlocks = useMemo(() => {
    return rawHorarios || [];
  }, [rawHorarios]);

  // Línea de tiempo recalculada automáticamente en cascada
  const timeline = useMemo(() => {
    return generateScheduleTimeline(startHour, totalSlots, breaks);
  }, [startHour, totalSlots, breaks]);

  // Mapeo estable de bloques a índices de franjas (slotIndex)
  const courseBlocksWithSlot = useMemo(() => {
    if (!activeCourse) return [];
    const blocks = allBlocks.filter(b => (b.class_group_id || b.curso_id) === activeCourse.id);

    return blocks.map(b => {
      let sIdx = b.slot_index;
      if (sIdx === undefined || sIdx === null) {
        const bStart = b.hora_inicio || b.start_time;
        const bEnd = b.hora_fin || b.end_time;
        const foundSlot = timeline.find(
          s => !s.isBreak && doTimeRangesOverlap(s.startTime, s.endTime, bStart, bEnd)
        );
        if (foundSlot) {
          sIdx = foundSlot.slotIndex;
        } else {
          // Si el bloque está fuera del rango horario activo, no pertenece a ninguna franja visible
          sIdx = -1;
        }
      }
      return {
        ...b,
        slotIndex: sIdx
      };
    });
  }, [allBlocks, activeCourse, timeline]);

  // Verifica si la última franja tiene clases asignadas para permitir eliminarla
  const isLastSlotOccupied = useMemo(() => {
    const lastSlotIndex = totalSlots - 1;
    return courseBlocksWithSlot.some(b => b.slotIndex === lastSlotIndex);
  }, [courseBlocksWithSlot, totalSlots]);

  // Carga académica asignada específicamente a este salón / curso
  const courseAssignments = useMemo(() => {
    if (!activeCourse) return [];
    return (teacherAssignments || []).filter(a => a.class_group_id === activeCourse.id);
  }, [teacherAssignments, activeCourse]);

  const assignedSubjectIds = useMemo(() => {
    return new Set(courseAssignments.map(a => a.subject_id));
  }, [courseAssignments]);

  // Si el salón ya tiene materias asignadas en Carga Académica, limitamos el catálogo a esas materias
  const availableSubjectsForCourse = useMemo(() => {
    if (courseAssignments.length > 0) {
      return subjects.filter(s => assignedSubjectIds.has(s.id));
    }
    return subjects;
  }, [subjects, courseAssignments, assignedSubjectIds]);

  // Docentes filtrados para la materia seleccionada en el formulario
  const availableTeachersForSubject = useMemo(() => {
    if (!formData.subjectId) return [];
    // Priorizar el docente asignado en la carga académica de este curso
    const courseAssignment = courseAssignments.find(a => a.subject_id === formData.subjectId);
    if (courseAssignment?.teacher_id) {
      const assignedTeacher = teachers.find(t => t.id === courseAssignment.teacher_id);
      if (assignedTeacher) {
        // Devolver el docente asignado primero, luego otros con la especialidad
        const others = teachers.filter(
          t => t.id !== assignedTeacher.id && t.subjectIds && t.subjectIds.includes(formData.subjectId)
        );
        return [assignedTeacher, ...others];
      }
    }
    return teachers.filter(t => t.subjectIds && t.subjectIds.includes(formData.subjectId));
  }, [teachers, formData.subjectId, courseAssignments]);

  // Verificación de colisiones y cruces en tiempo real
  const collisionAlert = useMemo(() => {
    return checkScheduleCollision({
      blockData: formData,
      allBlocks,
      activeCourse,
      courses: grades,
      subjects,
      salones,
      editingBlockId: editingBlock?.id || null
    });
  }, [formData, editingBlock, allBlocks, activeCourse, grades, subjects, salones]);

  // Manejadores de línea de tiempo y jornada
  const handleChangeStartHour = (newHour) => {
    setStartHour(newHour);
    persistConfig(newHour, totalSlots, breaks);
  };

  const handleAddSlot = () => {
    const next = totalSlots + 1;
    setTotalSlots(next);
    persistConfig(startHour, next, breaks);
  };

  const handleRemoveLastSlot = async () => {
    if (totalSlots <= 1) return;

    const lastSlotIndex = totalSlots - 1;
    const blocksInLastSlot = courseBlocksWithSlot.filter(b => b.slotIndex === lastSlotIndex);
    const lastSlotInfo = timeline.find(s => !s.isBreak && s.slotIndex === lastSlotIndex);
    const slotLabel = lastSlotInfo?.timeLabel || `Franja ${totalSlots}`;

    if (blocksInLastSlot.length > 0) {
      const classListHtml = blocksInLastSlot
        .map(b => {
          const sName = subjects.find(s => s.id === b.subject_id)?.name || 'Materia';
          const dayName = DAYS_CONFIG.find(d => d.id === Number(b.day_of_week))?.name || 'Día';
          return `<li><strong>${sName}</strong> (${dayName} ${b.start_time.slice(0, 5)})</li>`;
        })
        .join('');

      const result = await Swal.fire({
        title: '¿Remover última franja?',
        html: `
          <div class="space-y-3 text-left">
            <p class="text-sm text-slate-600">
              La última franja (<strong>${slotLabel}</strong>) contiene <strong>${blocksInLastSlot.length} clase(s) asignada(s)</strong>:
            </p>
            <ul class="text-xs bg-purple-50 p-3 rounded-xl border border-purple-200 list-disc list-inside text-purple-900 space-y-1">
              ${classListHtml}
            </ul>
            <p class="text-xs text-slate-500">
              Al remover la franja, estas clases se retirarán de la programación semanal de este curso. ¿Deseas continuar?
            </p>
          </div>
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, remover franja y clases',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#e11d48',
        cancelButtonColor: '#94a3b8'
      });

      if (!result.isConfirmed) return;

      try {
        for (const b of blocksInLastSlot) {
          await deleteScheduleBlock(b.id);
        }
      } catch (err) {
        console.error('Error al retirar clases de la franja:', err);
        Swal.fire({
          title: 'Error al retirar clases',
          text: err.message || 'No se pudieron eliminar algunas clases de la última franja.',
          icon: 'error',
          confirmButtonColor: '#7c3aed'
        });
        return;
      }
    }

    const next = totalSlots - 1;
    const newBreaks = breaks.filter(b => b.slotIndex < next);
    setTotalSlots(next);
    setBreaks(newBreaks);
    persistConfig(startHour, next, newBreaks);

    if (blocksInLastSlot.length === 0) {
      const Toast = Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 1600,
        timerProgressBar: true
      });
      Toast.fire({
        icon: 'success',
        title: `Franja removida (${next} franjas en la jornada)`
      });
    } else {
      Swal.fire({
        title: 'Franja y clases removidas',
        text: `La jornada ahora tiene ${next} franjas.`,
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
    }
  };

  const handleSetBreak = (slotIndex, duration) => {
    let newBreaks;
    if (!duration) {
      newBreaks = breaks.filter(b => b.slotIndex !== slotIndex);
    } else {
      const existingIdx = breaks.findIndex(b => b.slotIndex === slotIndex);
      if (existingIdx >= 0) {
        newBreaks = breaks.map((b, i) => i === existingIdx ? { ...b, duration: Number(duration) } : b);
      } else {
        newBreaks = [...breaks, { slotIndex, duration: Number(duration) }];
      }
    }
    setBreaks(newBreaks);
    persistConfig(startHour, totalSlots, newBreaks);
  };

  const handleRemoveBreak = (slotIndex) => {
    handleSetBreak(slotIndex, 0);
  };

  // Abrir modal para crear en una celda vacía
  const handleOpenCreateModal = (dayId, slot) => {
    setEditingBlock(null);
    setViewingBlock(null);
    setFormError('');
    setFormData({
      blockType: 'class',
      breakDuration: 20,
      slotIndex: slot.slotIndex,
      dayOfWeek: dayId,
      startTime: slot.startTime,
      endTime: slot.endTime,
      subjectId: '',
      teacherId: '',
      topic: ''
    });
    setIsModalOpen(true);
  };

  // Abrir modal para inspeccionar un bloque existente
  const handleOpenViewModal = (block) => {
    setViewingBlock(block);
  };

  // Pasar de ver a editar
  const handleStartEditFromView = (block) => {
    setViewingBlock(null);
    setEditingBlock(block);
    setFormError('');
    setFormData({
      blockType: 'class',
      breakDuration: 20,
      slotIndex: block.slotIndex ?? 0,
      dayOfWeek: Number(block.day_of_week),
      startTime: block.start_time?.slice(0, 5) || '07:00',
      endTime: block.end_time?.slice(0, 5) || '08:00',
      subjectId: block.subject_id || '',
      teacherId: block.teacher_id || '',
      topic: block.topic || ''
    });
    setIsModalOpen(true);
  };

  // Eliminar un bloque de horario
  const handleDeleteBlock = async (block) => {
    const subjectName = subjects.find(s => s.id === block.subject_id)?.name || 'esta clase';
    const bStart = block.start_time?.slice(0, 5) || '';
    const bEnd = block.end_time?.slice(0, 5) || '';
    const result = await Swal.fire({
      title: '¿Eliminar horario?',
      html: `¿Estás seguro de que deseas retirar la clase de <strong>${subjectName}</strong> (${bStart} - ${bEnd}) del horario de este curso?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar horario',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#94a3b8'
    });

    if (result.isConfirmed) {
      try {
        await deleteScheduleBlock(block.id);
        setViewingBlock(null);
        setIsModalOpen(false);
        Swal.fire({
          title: 'Horario eliminado',
          text: 'La clase fue retirada de la programación semanal.',
          icon: 'success',
          timer: 2000,
          showConfirmButton: false
        });
      } catch (err) {
        Swal.fire({
          title: 'Error al eliminar',
          text: err.message || 'No se pudo eliminar el bloque de horario.',
          icon: 'error',
          confirmButtonColor: '#7c3aed'
        });
      }
    }
  };

  // Guardar (crear o actualizar) bloque de horario o receso
  const handleSubmitForm = async (e) => {
    e.preventDefault();

    // Caso 1: Asignar receso desde el modal
    if (formData.blockType === 'break') {
      handleSetBreak(formData.slotIndex, formData.breakDuration);
      setIsModalOpen(false);
      Swal.fire({
        title: 'Receso configurado',
        text: `Se programó un receso de ${formData.breakDuration} minutos para esta franja.`,
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
      return;
    }

    // Caso 2: Asignar clase
    if (collisionAlert) {
      setFormError(collisionAlert.message);
      Swal.fire({
        title: 'Cruce de Horario Detectado',
        text: collisionAlert.message,
        icon: 'warning',
        confirmButtonText: 'Entendido',
        confirmButtonColor: '#7c3aed'
      });
      return;
    }
    if (!formData.subjectId) {
      setFormError('Debes seleccionar una materia.');
      return;
    }
    if (!activeCourse) {
      setFormError('Debes seleccionar un curso activo.');
      return;
    }

    setIsSubmitting(true);
    setFormError('');

    try {
      await saveScheduleBlock(
        {
          curso_id: activeCourse.id,
          classGroupId: activeCourse.id,
          materia_id: formData.subjectId,
          subjectId: formData.subjectId,
          docente_id: formData.teacherId || null,
          teacherId: formData.teacherId || null,
          salon_id: activeCourse.salonId || activeCourse.salon || 'Aula',
          dia: DAYS_CONFIG.find(d => d.id === Number(formData.dayOfWeek))?.name?.toUpperCase() || 'LUNES',
          dayOfWeek: Number(formData.dayOfWeek),
          hora_inicio: formData.startTime,
          startTime: formData.startTime,
          hora_fin: formData.endTime,
          endTime: formData.endTime,
          topic: formData.topic?.trim() || null
        },
        editingBlock?.id || null
      );

      setIsModalOpen(false);
      setEditingBlock(null);
      Swal.fire({
        title: editingBlock ? 'Clase actualizada' : 'Clase programada',
        text: 'El horario semanal se ha actualizado correctamente.',
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
    } catch (err) {
      setFormError(err.message || 'Error al guardar el bloque de horario.');
    } finally {
      setIsSubmitting(false);
    }
  };


  // Cálculos reactivos de tiempos para el modal de receso escolar (Añadir / Editar Receso)
  const breakTargetBaseMin = useMemo(() => {
    return timeToMinutes(startHour) + (breakModalTargetSlot || 0) * 60;
  }, [startHour, breakModalTargetSlot]);

  const breakTargetStartFmt = useMemo(() => {
    return minutesToTime(breakTargetBaseMin);
  }, [breakTargetBaseMin]);

  const breakTargetEndFmt = useMemo(() => {
    return minutesToTime(breakTargetBaseMin + 60);
  }, [breakTargetBaseMin]);

  const clampedBreakModalDuration = Math.max(5, Math.min(60, Number(breakModalDuration) || 20));

  const breakTargetBreakEndFmt = useMemo(() => {
    return minutesToTime(breakTargetBaseMin + clampedBreakModalDuration);
  }, [breakTargetBaseMin, clampedBreakModalDuration]);

  // Cálculos reactivos para el modal de bloques cuando se elige tipo "break"
  const formBreakSlotBaseMin = useMemo(() => {
    return timeToMinutes(startHour) + (formData.slotIndex || 0) * 60;
  }, [startHour, formData.slotIndex]);

  const formBreakStartFmt = useMemo(() => {
    return minutesToTime(formBreakSlotBaseMin);
  }, [formBreakSlotBaseMin]);

  const formBreakEndFmt = useMemo(() => {
    return minutesToTime(formBreakSlotBaseMin + 60);
  }, [formBreakSlotBaseMin]);

  const clampedFormBreakDuration = Math.max(5, Math.min(60, Number(formData.breakDuration) || 20));

  const formBreakTimeEndFmt = useMemo(() => {
    return minutesToTime(formBreakSlotBaseMin + clampedFormBreakDuration);
  }, [formBreakSlotBaseMin, clampedFormBreakDuration]);

  const runRustAutoSchedule = async (nextSeed = autoSeed, keepExistingOverride = keepExistingBlocks) => {
    if (!activeCourse) return;
    setIsGeneratingAuto(true);
    setAutoError('');

    try {
      const coursesById = new Map(grades.map(g => [g.id, g]));
      const existingCourseClassBlocks = allBlocks.filter(
        b => (b.class_group_id || b.curso_id) === activeCourse.id && !b.is_break
      );

      const assignmentsForSolver = courseAssignments
        .map(a => {
          const subjectObj = subjects.find(s => s.id === a.subject_id);
          const totalWeekly = Math.max(1, Math.min(20, Number(a.weekly_hours || 2) || 2));
          const alreadyScheduledCount = keepExistingOverride
            ? existingCourseClassBlocks.filter(b => (b.subject_id || b.materia_id) === a.subject_id).length
            : 0;
          const missingHours = Math.max(0, totalWeekly - alreadyScheduledCount);
          return {
            subject_id: a.subject_id,
            subject_name: subjectObj?.name || 'Asignatura',
            teacher_id: a.teacher_id || null,
            weekly_hours: missingHours
          };
        })
        .filter(a => a.weekly_hours > 0);

      const fixedBlocksForSolver = allBlocks
        .filter(b => {
          const bCourseId = b.class_group_id || b.curso_id;
          if (bCourseId !== activeCourse.id) return true;
          if (b.is_break) return true;
          return Boolean(keepExistingOverride);
        })
        .map(b => {
          const bCourseId = b.class_group_id || b.curso_id;
          const bCourse = coursesById.get(bCourseId);
          return {
            class_group_id: bCourseId,
            salon_id: bCourse?.salonId || b.salon_id || bCourse?.salon || null,
            teacher_id: b.teacher_id || b.docente_id || null,
            subject_id: b.subject_id || b.materia_id || null,
            day_of_week: Number(b.day_of_week || 1),
            start_time: String(b.start_time || b.hora_inicio || '').slice(0, 5),
            end_time: String(b.end_time || b.hora_fin || '').slice(0, 5),
            is_break: Boolean(b.is_break)
          };
        });

      const request = {
        target_course_id: activeCourse.id,
        salon_id: activeCourse.salonId || activeCourse.salon || null,
        days: activeDays.map(d => d.id),
        slots: timeline.map(slot => ({
          slot_index: slot.slotIndex,
          start_time: slot.startTime,
          end_time: slot.endTime,
          is_break: Boolean(slot.isBreak)
        })),
        assignments: assignmentsForSolver,
        fixed_blocks: fixedBlocksForSolver,
        seed: Number(nextSeed) || 1
      };

      const response = await solveScheduleWithRust(request);
      setAutoProposal({
        ...response,
        keepExisting: Boolean(keepExistingOverride),
        keptBlocks: keepExistingOverride ? existingCourseClassBlocks : []
      });
    } catch (err) {
      setAutoError(err?.message || 'No se pudo generar la propuesta automática de horario.');
    } finally {
      setIsGeneratingAuto(false);
    }
  };

  const handleOpenAutoScheduleModal = () => {
    const initialSeed = 1;
    setAutoSeed(initialSeed);
    setAutoProposal(null);
    setAutoError('');
    setIsAutoModalOpen(true);
    if (courseAssignments.length > 0) {
      runRustAutoSchedule(initialSeed, keepExistingBlocks);
    }
  };

  const handleApplyAutoSchedule = async () => {
    if (!activeCourse || !autoProposal) return;
    setIsApplyingAuto(true);
    try {
      const mergedCourseBlocks = [
        ...(autoProposal.keepExisting ? autoProposal.keptBlocks : []),
        ...(autoProposal.placed_blocks || [])
      ];
      await replaceCourseScheduleBlocks(activeCourse.id, mergedCourseBlocks);
      setIsAutoModalOpen(false);
      await Swal.fire({
        icon: 'success',
        title: 'Horario generado y guardado',
        text: `Se programaron ${mergedCourseBlocks.length} bloque(s) para ${activeCourse.name} sin cruces de docente ni aula.`,
        timer: 2300,
        showConfirmButton: false
      });
    } catch (err) {
      setAutoError(err?.message || 'Error al guardar el horario generado.');
    } finally {
      setIsApplyingAuto(false);
    }
  };

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full">
      {/* Banner estandarizado con controles de jornada en el dock */}
      <BannerAdmin
        icon={Calendar}
        category="Jornada y Cronograma"
        title="Horario Escolar"
        subtitle="Programación semanal interactiva con validación anti-cruces de docente y aula."
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full">
          {/* Selector de curso */}
          <label className="flex items-center gap-2 w-full sm:w-auto min-w-0">
            <span className="text-xs font-semibold text-purple-200 shrink-0">Curso:</span>
            <select
              id="course-select"
              value={selectedCourseId}
              onChange={e => handleSelectCourse(e.target.value)}
              className="flex-1 sm:flex-initial min-w-0 h-9 px-3 rounded-xl border border-white/15 bg-black/30 hover:bg-black/40 text-xs font-semibold text-white focus:outline-hidden focus:ring-2 focus:ring-purple-300/40 cursor-pointer transition-colors"
            >
              {grades.map(g => (
                <option key={g.id} value={g.id} className="text-slate-900">
                  {g.name} {g.salon ? `· Salón: ${g.salon}` : ''}
                </option>
              ))}
            </select>
          </label>

          {/* Fila unificada en móvil: Hora de Inicio + Toggle Sábado */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-0">
              <span className="text-xs font-semibold text-purple-200 shrink-0 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Hora de inicio:</span>
                <span className="sm:hidden">Inicio:</span>
              </span>
              <select
                id="start-hour-select"
                value={startHour}
                onChange={e => handleChangeStartHour(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 h-9 px-2.5 sm:px-3 rounded-xl border border-white/15 bg-black/30 hover:bg-black/40 text-xs font-semibold text-white focus:outline-hidden focus:ring-2 focus:ring-purple-300/40 cursor-pointer transition-colors"
              >
                {START_HOUR_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value} className="text-slate-900">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Toggle Sábado */}
            <button
              type="button"
              onClick={() => setIncludeSaturday(!includeSaturday)}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center justify-center shrink-0 ${includeSaturday
                ? 'bg-white text-purple-950 border-white shadow-sm'
                : 'bg-black/30 text-purple-200 border-white/15 hover:text-white'
                }`}
            >
              {includeSaturday ? '✓ Con Sáb' : '+ Sábado'}
            </button>

            {/* Botón Generador Automático Rust/WASM */}
            <button
              type="button"
              onClick={handleOpenAutoScheduleModal}
              className="h-9 px-3.5 rounded-xl text-xs font-bold bg-white text-purple-900 hover:bg-purple-50 border border-white shadow-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
              title="Generar horario semanal sin cruces automáticamente"
            >
              <Wand2 className="w-3.5 h-3.5 text-purple-700" />
              <span>Generar automáticamente</span>
            </button>
          </div>
        </div>
      </BannerAdmin>

      {/* Grilla Semanal Dinámica */}
      <div className="bg-white rounded-3xl border border-purple-100 shadow-xs overflow-hidden w-full min-w-0 max-w-full flex flex-col">
        {/* Contenedor con Desplazamiento Bidireccional (X e Y) y Arrastre Fluido */}
        <div
          ref={scrollContainerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          className="relative overflow-x-auto overflow-y-auto max-h-[70vh] sm:max-h-none w-full min-w-0 max-w-full overscroll-auto select-none cursor-grab active:cursor-grabbing"
          style={{
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'thin',
            touchAction: 'pan-x pan-y',
            overscrollBehavior: 'auto',
            overscrollBehaviorX: 'auto',
            overscrollBehaviorY: 'auto'
          }}
        >
          <table className="border-separate border-spacing-0 table-fixed w-full min-w-[700px] sm:min-w-full">
            <colgroup>
              <col style={{ width: '105px' }} />
              {activeDays.map(day => (
                <col key={day.id} style={{ width: `${100 / activeDays.length}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-xs">
                {/* Columna Horario fija arriba y a la izquierda */}
                <th
                  style={{ width: '105px', minWidth: '105px', maxWidth: '105px' }}
                  className="sticky top-0 left-0 z-20 bg-slate-100/95 backdrop-blur-xs py-3 px-2 text-center font-bold uppercase tracking-wider text-slate-500 border-b border-r border-slate-200/80 shadow-[2px_2px_4px_rgba(0,0,0,0.04)]"
                >
                  <div className="flex items-center justify-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-purple-600" />
                    <span>Horario</span>
                  </div>
                </th>
                {activeDays.map(day => (
                  <th
                    key={day.id}
                    id={`th-day-${day.id}`}
                    className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs py-3 px-2 text-center font-bold uppercase tracking-wider text-slate-700 border-b border-r border-slate-200/80 shadow-[0_2px_4px_rgba(0,0,0,0.04)]"
                  >
                    <div className="flex flex-col items-center justify-center">
                      <span className="text-xs">{day.name}</span>
                      <span className="text-[10px] text-purple-700 font-semibold sm:hidden">({day.short})</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y-0">
              {timeline.map(slot => {
                // 3. Renderizado de Receso Escolar Flexible
                if (slot.isBreak) {
                  return (
                    <tr key={slot.id} className="bg-amber-50/50 hover:bg-amber-50/70 transition-colors">
                      <td
                        style={{ width: '105px', minWidth: '105px', maxWidth: '105px' }}
                        className="sticky left-0 z-10 py-3 px-2 align-middle bg-amber-100/95 backdrop-blur-xs border-b border-r border-amber-200/80 shadow-[2px_0_4px_rgba(0,0,0,0.04)]"
                      >
                        <div className="flex flex-col items-center justify-center gap-1 text-center">
                          <span className="font-semibold text-xs text-amber-950 tabular-nums">
                            {slot.startTime} - {slot.endTime}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-200/80 px-2 py-0.5 rounded-full border border-amber-300/80">
                            <Coffee className="w-2.5 h-2.5 text-amber-700" />
                            {slot.durationMinutes} min
                          </span>
                        </div>
                      </td>
                      <td
                        colSpan={activeDays.length}
                        className="py-2.5 px-3 align-middle border-b border-r border-amber-200/80 bg-amber-50/40 w-full"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5 p-2 rounded-2xl bg-white/90 border border-amber-200/70 shadow-2xs max-w-full overflow-hidden">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center text-xs shadow-2xs shrink-0">
                              <Coffee className="w-3.5 h-3.5 text-amber-700" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-amber-950 truncate">
                                Receso Escolar ({slot.startTime} a {slot.endTime})
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {slot.durationMinutes >= 60
                                  ? 'Receso escolar de hora completa. No habrá clase en esta franja.'
                                  : `La clase siguiente absorbe los ${60 - slot.durationMinutes} min restantes.`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              data-interactive="true"
                              onClick={() => {
                                setBreakModalTargetSlot(slot.slotIndex);
                                setBreakModalDuration(slot.durationMinutes);
                                setIsBreakModalOpen(true);
                              }}
                              className="h-8 px-2.5 rounded-xl text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                              title="Cambiar duración y tiempo del receso a voluntad"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                              <span>Ajustar tiempo</span>
                            </button>

                            <button
                              type="button"
                              data-interactive="true"
                              onClick={() => {
                                handleRemoveBreak(slot.slotIndex);
                              }}
                              className="h-8 w-8 rounded-xl text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
                              title="Quitar receso y restaurar clase de 60 min"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                }

                // Renderizado de Franja de Clase
                return (
                  <tr key={slot.id} className="hover:bg-slate-50/40 transition-colors">
                    {/* Columna de Horario fija a la izquierda */}
                    <td
                      style={{ width: '105px', minWidth: '105px', maxWidth: '105px' }}
                      className="sticky left-0 z-10 py-3.5 px-2 align-middle bg-slate-50/95 backdrop-blur-xs border-b border-r border-slate-200/80 shadow-[2px_0_4px_rgba(0,0,0,0.04)]"
                    >
                      <div className="flex flex-col items-center justify-center gap-1.5 text-center">
                        <span className="font-bold text-xs tracking-tight text-slate-800 tabular-nums select-none">
                          {slot.startTime} - {slot.endTime}
                        </span>

                        {/* Botón para añadir receso */}
                        {!breaks.some(b => b.slotIndex === slot.slotIndex) && (
                          <button
                            type="button"
                            data-interactive="true"
                            onClick={() => {
                              setBreakModalTargetSlot(slot.slotIndex);
                              setBreakModalDuration(20);
                              setIsBreakModalOpen(true);
                            }}
                            className="inline-flex items-center justify-center gap-1 py-0.5 px-2 rounded-full text-[10px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100/90 border border-amber-200/70 hover:border-amber-300 transition-all cursor-pointer shadow-2xs group"
                            title="Añadir receso escolar a esta hora"
                          >
                            <Coffee className="w-3 h-3 text-amber-600 group-hover:scale-110 transition-transform" />
                            <span>+ Receso</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Celdas por día */}
                    {activeDays.map(day => {
                      // Vinculación por índice de slot
                      const matchingBlocks = courseBlocksWithSlot.filter(b => {
                        if (Number(b.day_of_week) !== day.id) return false;
                        return b.slotIndex === slot.slotIndex;
                      });

                      const hasBlock = matchingBlocks.length > 0;

                      return (
                        <td
                          key={day.id}
                          className="py-2 px-2 align-top border-b border-r border-slate-100 min-h-28 bg-white hover:bg-slate-50/30 transition-colors"
                        >
                          {hasBlock ? (
                            <div className="space-y-1.5 h-full">
                              {matchingBlocks.map(block => {
                                const subjectObj = subjects.find(s => s.id === block.subject_id);
                                const teacherObj = teachers.find(t => t.id === block.teacher_id);

                                return (
                                  <div
                                    key={block.id}
                                    data-schedule-block="true"
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => handleOpenViewModal(block)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        handleOpenViewModal(block);
                                      }
                                    }}
                                    className="p-2.5 sm:p-3 rounded-2xl border border-purple-200/90 bg-purple-50/70 hover:bg-purple-100/90 hover:border-purple-300 hover:shadow-xs transition-all cursor-pointer text-left space-y-1.5 group w-full focus:outline-hidden focus:ring-2 focus:ring-purple-500/30 active:scale-[0.99]"
                                    title="Haz clic para ver detalles, editar o eliminar"
                                  >
                                    <div className="font-extrabold text-xs sm:text-sm text-purple-950 group-hover:text-purple-900 leading-snug break-words">
                                      {subjectObj?.name || 'Materia'}
                                    </div>

                                    {teacherObj && (
                                      <p className="text-[11px] sm:text-xs text-slate-700 font-medium flex items-center gap-1.5 break-words">
                                        <User className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                        <span>{teacherObj.name}</span>
                                      </p>
                                    )}

                                    {activeCourse?.salon && (
                                      <p className="text-[10px] sm:text-[11px] text-slate-500 font-semibold flex items-center gap-1">
                                        <Building className="w-3 h-3 text-slate-400 shrink-0" />
                                        <span>{activeCourse.salon}</span>
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-interactive="true"
                              onClick={() => handleOpenCreateModal(day.id, slot)}
                              className="w-full h-full min-h-[70px] rounded-2xl border border-dashed border-slate-200 hover:border-purple-300 hover:bg-purple-50/30 transition-all flex flex-col items-center justify-center gap-1 text-slate-300 hover:text-purple-600 cursor-pointer group focus:outline-hidden focus:ring-2 focus:ring-purple-500/30 active:scale-[0.98]"
                              title={`Asignar clase el ${day.name} a las ${slot.startTime}`}
                            >
                              <Plus className="w-4 h-4 group-hover:scale-110 transition-transform" />
                              <span className="text-[10px] font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                                Asignar
                              </span>
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 2. Barra inferior: Expansión de franjas (+ Añadir franja y remover última) */}
        <div className="p-3 sm:p-3.5 bg-slate-50/80 border-t border-purple-100/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Clock className="w-4 h-4 text-purple-600 shrink-0" />
            <span>
              Jornada escolar de <strong>{totalSlots} franjas</strong> ({timeline[0]?.startTime} a {timeline[timeline.length - 1]?.endTime})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {totalSlots > 1 && (
              <button
                type="button"
                onClick={handleRemoveLastSlot}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${isLastSlotOccupied
                  ? 'text-amber-800 bg-amber-50 border-amber-300 hover:bg-amber-100'
                  : 'text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100'
                  }`}
                title={
                  isLastSlotOccupied
                    ? 'Remover la última franja (contiene clases programadas)'
                    : 'Remover la última franja de la jornada'
                }
              >
                <Minus className="w-3.5 h-3.5 shrink-0" />
                <span>Remover última franja</span>
                {isLastSlotOccupied && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0"
                    title="Contiene clases programadas"
                  />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleAddSlot}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-purple-600 text-white hover:bg-purple-700 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Añadir franja (+1 hora)</span>
            </button>
          </div>
        </div>
      </div>

      {/* MODAL 1: INSPECCIONAR BLOQUE EXISTENTE (DETALLE / EDITAR / ELIMINAR) */}
      <ModalBase
        isOpen={Boolean(viewingBlock)}
        onClose={() => setViewingBlock(null)}
        size="md"
        labelledBy="block-detail-title"
      >
        {viewingBlock && (
          <>
            <EncabezadoModalBase
              titleId="block-detail-title"
              title={subjects.find(s => s.id === viewingBlock.subject_id)?.name || 'Materia'}
              badge={
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
                  Detalle de la Clase
                </span>
              }
              icon={<BookOpen className="w-5 h-5" />}
              iconBoxClassName="bg-purple-50 border border-purple-200/80 text-purple-700"
              onClose={() => setViewingBlock(null)}
              closeLabel="Cerrar"
            />

            <div className="modal-scrollable-content p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="space-y-2.5">
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <User className="w-4 h-4 text-purple-600 shrink-0" />
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">Docente Titular</span>
                    <p className="font-bold text-slate-800">
                      {teachers.find(t => t.id === viewingBlock.teacher_id)?.name || 'Sin docente asignado'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <Clock className="w-4 h-4 text-purple-600 shrink-0" />
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">Día y Horario</span>
                    <p className="font-bold text-slate-800">
                      {DAYS_CONFIG.find(d => d.id === Number(viewingBlock.day_of_week))?.name} ·{' '}
                      {timeline.find(s => !s.isBreak && s.slotIndex === viewingBlock.slotIndex)?.startTime || viewingBlock.start_time?.slice(0, 5) || ''} a{' '}
                      {timeline.find(s => !s.isBreak && s.slotIndex === viewingBlock.slotIndex)?.endTime || viewingBlock.end_time?.slice(0, 5) || ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <Building className="w-4 h-4 text-purple-600 shrink-0" />
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">Curso y Salón</span>
                    <p className="font-bold text-slate-800">
                      {activeCourse?.name} {activeCourse?.salon ? `· ${activeCourse.salon}` : ''}
                    </p>
                  </div>
                </div>

                {viewingBlock.topic && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                      Tema / Observaciones
                    </span>
                    <p className="text-slate-700">{viewingBlock.topic}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Acciones directas: Editar y Eliminar */}
            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleDeleteBlock(viewingBlock)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Eliminar horario
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setViewingBlock(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => handleStartEditFromView(viewingBlock)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 transition-colors shadow-xs cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  Editar clase
                </button>
              </div>
            </div>
          </>
        )}
      </ModalBase>

      {/* MODAL 2: CREAR O EDITAR BLOQUE (CLASE O RECESO) */}
      <ModalBase
        isOpen={Boolean(isModalOpen)}
        onClose={() => setIsModalOpen(false)}
        size="lg"
        labelledBy="block-form-title"
        preventClose={isSubmitting}
      >
        <EncabezadoModalBase
          titleId="block-form-title"
          title={`Curso: ${activeCourse?.name || ''}`}
          subtitle={editingBlock ? 'Editar bloque de horario' : 'Programar clase o receso'}
          icon={<Calendar className="w-5 h-5" />}
          iconBoxClassName="bg-purple-50 border border-purple-200/80 text-purple-700"
          onClose={() => setIsModalOpen(false)}
          closeDisabled={isSubmitting}
          closeLabel="Cerrar"
        />

        <form onSubmit={handleSubmitForm} className="modal-scrollable-content p-5 space-y-4 overflow-y-auto flex-1">
              {/* Selector de Tipo de Bloque: Clase vs Receso */}
              {!editingBlock && (
                <div className="flex rounded-2xl bg-slate-100 p-1 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, blockType: 'class' })}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 ${formData.blockType === 'class'
                      ? 'bg-white text-purple-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                      }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 text-purple-600" />
                    Asignar Clase
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, blockType: 'break' })}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 ${formData.blockType === 'break'
                      ? 'bg-white text-amber-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                      }`}
                  >
                    <Coffee className="w-3.5 h-3.5 text-amber-600" />
                    Programar Receso
                  </button>
                </div>
              )}

              {/* Si es tipo Receso */}
              {formData.blockType === 'break' ? (
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                    <Coffee className="w-4 h-4 text-amber-600" />
                    <span>Configurar receso escolar para la {formData.slotIndex + 1}ª Franja</span>
                  </div>


                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-amber-900">
                          Duración del receso:
                        </label>
                        <span className="text-xs font-mono font-bold text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded-md border border-amber-300">
                          {clampedFormBreakDuration} minutos
                        </span>
                      </div>

                      {/* Stepper y entrada de texto libre */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({ ...formData, breakDuration: Math.max(5, clampedFormBreakDuration - 5) });
                          }}
                          className="w-9 h-9 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold flex items-center justify-center transition-colors cursor-pointer"
                          title="Restar 5 minutos"
                        >
                          -5
                        </button>
                        <div className="relative flex-1">
                          <input
                            type="number"
                            min="5"
                            max="60"
                            step="1"
                            value={formData.breakDuration}
                            onChange={(e) => {
                              const val = e.target.value === '' ? '' : Number(e.target.value);
                              setFormData({ ...formData, breakDuration: val });
                            }}
                            onBlur={() => {
                              const val = Number(formData.breakDuration);
                              if (isNaN(val) || val < 5) setFormData({ ...formData, breakDuration: 5 });
                              else if (val > 60) setFormData({ ...formData, breakDuration: 60 });
                            }}
                            className="w-full text-center font-mono font-black text-sm py-1.5 px-3 rounded-xl border border-amber-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none bg-white text-amber-950"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                            min
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({ ...formData, breakDuration: Math.min(60, clampedFormBreakDuration + 5) });
                          }}
                          className="w-9 h-9 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold flex items-center justify-center transition-colors cursor-pointer"
                          title="Sumar 5 minutos"
                        >
                          +5
                        </button>
                      </div>

                      {/* Slider continuo de 5 a 60 min */}
                      <div className="mt-2.5">
                        <input
                          type="range"
                          min="5"
                          max="60"
                          step="1"
                          value={clampedFormBreakDuration}
                          onChange={(e) => setFormData({ ...formData, breakDuration: Number(e.target.value) })}
                          className="w-full accent-amber-600 cursor-pointer"
                        />
                        <div className="flex justify-between text-[10px] font-bold text-amber-800/60 mt-0.5">
                          <span>5 min</span>
                          <span>15 min</span>
                          <span>30 min</span>
                          <span>45 min</span>
                          <span>60 min</span>
                        </div>
                      </div>
                    </div>

                    {/* Previsualización de horario de receso y clase */}
                    <div className="p-2.5 rounded-xl bg-white border border-amber-200/80 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-900 flex items-center gap-1">
                          <Coffee className="w-3.5 h-3.5 text-amber-600" />
                          Receso:
                        </span>
                        <span className="font-mono font-bold text-amber-800">
                          {formBreakStartFmt} - {formBreakTimeEndFmt} ({clampedFormBreakDuration}m)
                        </span>
                      </div>
                      {60 - clampedFormBreakDuration > 0 ? (
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-purple-900 flex items-center gap-1">
                            <BookOpen className="w-3.5 h-3.5 text-purple-600" />
                            Clase restante:
                          </span>
                          <span className="font-mono font-bold text-purple-800">
                            {formBreakTimeEndFmt} - {formBreakEndFmt} ({60 - clampedFormBreakDuration}m)
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-700 italic">
                          * Receso completo de 60 min (sin clase en esta franja).
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-amber-200/70 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-xs cursor-pointer"
                    >
                      Guardar Receso
                    </button>
                  </div>
                </div>
              ) : (
                /* Si es tipo Clase */
                <>
                  {formError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {/* Banner de colisión en tiempo real */}
                  {collisionAlert && (
                    <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-start gap-2.5 animate-pulse">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-black text-amber-950">Alerta de Colisión en Tiempo Real</p>
                        <p className="font-semibold text-amber-800 mt-0.5 leading-relaxed">
                          {collisionAlert.message}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Selección de Día y Horas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Día de la semana</label>
                      <select
                        value={formData.dayOfWeek}
                        onChange={e => setFormData({ ...formData, dayOfWeek: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      >
                        {activeDays.map(d => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Hora Inicio</label>
                      <input
                        type="time"
                        required
                        value={formData.startTime}
                        onChange={e => setFormData({ ...formData, startTime: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Hora Fin</label>
                      <input
                        type="time"
                        required
                        value={formData.endTime}
                        onChange={e => setFormData({ ...formData, endTime: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>

                  {/* Materia y Docente con filtro de vinculación */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Materia</label>
                      <select
                        required
                        value={formData.subjectId}
                        onChange={e => {
                          const newSubId = e.target.value;
                          const assignmentMatch = courseAssignments.find(a => a.subject_id === newSubId);
                          const preassignedTeacherId = assignmentMatch?.teacher_id || '';
                          const teachesNew = teachers
                            .find(t => t.id === formData.teacherId)
                            ?.subjectIds?.includes(newSubId);
                          setFormData({
                            ...formData,
                            subjectId: newSubId,
                            teacherId: preassignedTeacherId || (teachesNew ? formData.teacherId : '')
                          });
                        }}
                        className={`w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 ${
                          formData.subjectId ? 'font-bold text-slate-800' : 'font-normal text-slate-400/75'
                        }`}
                      >
                        <option value="" className="text-slate-400 font-normal">-- Seleccionar materia --</option>
                        {availableSubjectsForCourse.map(s => {
                          const isAssigned = assignedSubjectIds.has(s.id);
                          return (
                            <option key={s.id} value={s.id} className="text-slate-800 font-semibold">
                              {s.name} {isAssigned ? '✓ (Plan de estudios)' : ''}
                            </option>
                          );
                        })}
                      </select>
                      {courseAssignments.length > 0 ? (
                        <p className="mt-1 text-[10px] font-semibold text-purple-700 flex items-center gap-1">
                        </p>
                      ) : (
                        <div className="mt-1.5 p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center justify-between">
                          <span>ℹ️ Este salón aún no tiene materias vinculadas en Carga Académica.</span>
                          {navigateAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsModalOpen(false);
                                navigateAdmin('carga-academica');
                              }}
                              className="font-bold underline text-purple-700 hover:text-purple-900 ml-2 shrink-0 cursor-pointer"
                            >
                              Configurar Carga →
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700">
                          Docente (Titular asignado)
                        </label>
                        {onNavigateToTeachers && (
                          <button
                            type="button"
                            onClick={onNavigateToTeachers}
                            className="text-[10px] font-bold text-purple-600 hover:underline"
                          >
                            Gestionar profesores →
                          </button>
                        )}
                      </div>

                      <select
                        value={formData.teacherId}
                        onChange={e => setFormData({ ...formData, teacherId: e.target.value })}
                        disabled={!formData.subjectId}
                        className={`w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 disabled:bg-slate-100 disabled:text-slate-400 ${
                          formData.teacherId ? 'font-bold text-slate-800' : 'font-normal text-slate-400/75'
                        }`}
                      >
                        <option value="" className="text-slate-400 font-normal">
                          {!formData.subjectId
                            ? '-- Primero selecciona una materia --'
                            : availableTeachersForSubject.length === 0
                              ? '-- Sin docentes vinculados a esta materia --'
                              : '-- Seleccionar docente --'}
                        </option>
                        {availableTeachersForSubject.map(t => {
                          const isAssignedToThis = courseAssignments.some(
                            a => a.subject_id === formData.subjectId && a.teacher_id === t.id
                          );
                          return (
                            <option key={t.id} value={t.id} className="text-slate-800 font-semibold">
                              {t.name} {isAssignedToThis ? '★ (Asignado en Carga Académica)' : ''}
                            </option>
                          );
                        })}
                      </select>

                      {formData.subjectId && availableTeachersForSubject.length === 0 && (
                        <p className="mt-1 text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 font-semibold">
                          ℹ️ Ningún docente tiene vinculada esta materia en Carga Académica ni especialidad. Puedes asignársela en el módulo de Carga Académica.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Botones de acción */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || Boolean(collisionAlert)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isSubmitting ? 'Guardando...' : editingBlock ? 'Guardar Cambios' : 'Asignar Clase'}
                    </button>
                  </div>
                </>
              )}
            </form>
      </ModalBase>

      {/* MODAL 3: MODAL DEDICADO PARA AÑADIR RECESO */}
      <ModalBase
        isOpen={Boolean(isBreakModalOpen)}
        onClose={() => setIsBreakModalOpen(false)}
        size="sm"
        labelledBy="break-modal-title"
      >
        <EncabezadoModalBase
          titleId="break-modal-title"
          title="Añadir Receso Escolar"
          icon={<Coffee className="w-5 h-5" />}
          iconBoxClassName="bg-amber-50 border border-amber-200/80 text-amber-600"
          onClose={() => setIsBreakModalOpen(false)}
          closeLabel="Cerrar"
        />

        <div className="modal-scrollable-content p-5 space-y-4 text-xs overflow-y-auto flex-1">


              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-800">
                    Duración del receso:
                  </label>
                  <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                    {clampedBreakModalDuration} minutos
                  </span>
                </div>

                {/* Controles de entrada libre y ajuste */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBreakModalDuration(Math.max(5, clampedBreakModalDuration - 5))}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    title="Restar 5 minutos"
                  >
                    -5
                  </button>

                  <div className="relative flex-1">
                    <input
                      type="number"
                      min="5"
                      max="60"
                      step="1"
                      value={breakModalDuration}
                      onChange={(e) => {
                        const val = e.target.value === '' ? '' : Number(e.target.value);
                        setBreakModalDuration(val);
                      }}
                      onBlur={() => {
                        const val = Number(breakModalDuration);
                        if (isNaN(val) || val < 5) setBreakModalDuration(5);
                        else if (val > 60) setBreakModalDuration(60);
                      }}
                      className="w-full text-center font-mono font-black text-base py-1.5 px-3 rounded-xl border border-amber-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none bg-amber-50/30 text-amber-950"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                      min
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setBreakModalDuration(Math.min(60, clampedBreakModalDuration + 5))}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    title="Sumar 5 minutos"
                  >
                    +5
                  </button>
                </div>

                {/* Control deslizante continuo para elegir cualquier tiempo libremente */}
                <div className="mt-3">
                  <input
                    type="range"
                    min="5"
                    max="60"
                    step="1"
                    value={clampedBreakModalDuration}
                    onChange={(e) => setBreakModalDuration(Number(e.target.value))}
                    className="w-full accent-amber-600 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-bold text-slate-400 mt-0.5">
                    <span>5 min</span>
                    <span>15 min</span>
                    <span>30 min</span>
                    <span>45 min</span>
                    <span>60 min</span>
                  </div>
                </div>
              </div>

              {/* Selector de horario directo: Hora de inicio y Hora de fin editable */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 block uppercase font-mono">Inicia</span>
                  <span className="font-mono text-sm font-bold text-slate-800">{breakTargetStartFmt}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] font-bold text-amber-800 block uppercase font-mono">Termina</span>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="font-mono text-sm font-black text-amber-900">{breakTargetBreakEndFmt}</span>

                  </div>
                </div>
              </div>

              {/* Resumen dinámico en tiempo real */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-bold text-amber-900">
                    <Coffee className="w-3.5 h-3.5 text-amber-600" />
                    Receso escolar:
                  </span>
                  <span className="font-mono font-bold text-amber-800">
                    {breakTargetStartFmt} - {breakTargetBreakEndFmt} ({clampedBreakModalDuration} min)
                  </span>
                </div>

                {60 - clampedBreakModalDuration > 0 ? (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold text-purple-900">
                      <BookOpen className="w-3.5 h-3.5 text-purple-600" />
                      Clase restante:
                    </span>
                    <span className="font-mono font-bold text-purple-800">
                      {breakTargetBreakEndFmt} - {breakTargetEndFmt} ({60 - clampedBreakModalDuration} min)
                    </span>
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-700 italic">
                    * Receso escolar de hora completa. No habrá clase en esta franja.
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBreakModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSetBreak(breakModalTargetSlot, clampedBreakModalDuration);
                    setIsBreakModalOpen(false);
                    Swal.fire({
                      title: 'Receso guardado',
                      text: `Receso escolar de ${clampedBreakModalDuration} min (${breakTargetStartFmt} a ${breakTargetBreakEndFmt}) programado exitosamente.`,
                      icon: 'success',
                      timer: 1800,
                      showConfirmButton: false
                    });
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-xs cursor-pointer transition-colors"
                >
                  Guardar Receso
                </button>
              </div>
            </div>
      </ModalBase>

      {/* MODAL 4: GENERADOR AUTOMÁTICO DE HORARIOS (RUST/WASM) */}
      <ModalBase
        isOpen={Boolean(isAutoModalOpen)}
        onClose={() => !isApplyingAuto && setIsAutoModalOpen(false)}
        size="xl"
        labelledBy="auto-schedule-modal-title"
      >
        <EncabezadoModalBase
          titleId="auto-schedule-modal-title"
          title={`Generar Horario Automático · ${activeCourse?.name || ''}`}
          icon={<Wand2 className="w-5 h-5" />}
          onClose={() => !isApplyingAuto && setIsAutoModalOpen(false)}
          closeLabel="Cerrar"
        />

        <div className="modal-scrollable-content p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {courseAssignments.length === 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-amber-900">
              <p className="font-bold text-sm">
                Este curso aún no tiene materias e intensidad horaria configuradas en Asignación Académica.
              </p>
              <p className="text-xs text-amber-800">
                Asigna las materias, docentes responsables y horas semanales para que el motor pueda calcular el horario sin cruces.
              </p>
              {navigateAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setIsAutoModalOpen(false);
                    navigateAdmin('gestion-academica');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs cursor-pointer"
                >
                  Ir a Asignación Académica →
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepExistingBlocks}
                    onChange={e => {
                      const nextKeep = e.target.checked;
                      setKeepExistingBlocks(nextKeep);
                      runRustAutoSchedule(autoSeed, nextKeep);
                    }}
                    className="w-4 h-4 accent-purple-600 rounded cursor-pointer"
                  />
                  <span>Conservar bloques ya asignados y solo completar las horas faltantes</span>
                </label>

                <button
                  type="button"
                  disabled={isGeneratingAuto || isApplyingAuto}
                  onClick={() => {
                    const nextSeed = autoSeed + 1;
                    setAutoSeed(nextSeed);
                    runRustAutoSchedule(nextSeed, keepExistingBlocks);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingAuto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Otra distribución</span>
                </button>
              </div>

              {autoError && (
                <div className="p-3 rounded-2xl border border-rose-200 bg-rose-50 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{autoError}</span>
                </div>
              )}

              {autoProposal && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-900">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        {autoProposal.total_placed_hours} de {autoProposal.total_requested_hours} hora(s) ubicadas · 0 cruces de docente · 0 cruces de aula · Recesos respetados
                      </span>
                    </div>
                  </div>

                  {autoProposal.unplaced?.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 space-y-1.5 text-amber-900">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        No alcanzaron todas las franjas libres para:
                      </p>
                      <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                        {autoProposal.unplaced.map(u => (
                          <li key={u.subject_id}>
                            <strong>{u.subject_name}</strong>: faltaron {u.missing_hours} h ({u.reason})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Vista previa compacta de la semana propuesta */}
                  <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                    <table className="w-full min-w-[540px] border-separate border-spacing-0 text-[11px]">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="py-2 px-2.5 text-left font-bold border-b border-r border-slate-200">Franja</th>
                          {activeDays.map(day => (
                            <th key={day.id} className="py-2 px-2 text-center font-bold border-b border-r border-slate-200 last:border-r-0">
                              {day.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {timeline.map(slot => {
                          if (slot.isBreak) {
                            return (
                              <tr key={`prev-${slot.id}`} className="bg-amber-50/70">
                                <td className="py-1.5 px-2.5 font-mono font-bold text-amber-900 border-b border-r border-amber-200">
                                  {slot.startTime}-{slot.endTime}
                                </td>
                                <td colSpan={activeDays.length} className="py-1.5 px-2 text-center font-bold text-amber-800 border-b border-amber-200">
                                  Receso escolar ({slot.durationMinutes} min)
                                </td>
                              </tr>
                            );
                          }
                          const combinedPreviewBlocks = [
                            ...(autoProposal.keepExisting ? autoProposal.keptBlocks : []),
                            ...(autoProposal.placed_blocks || [])
                          ];
                          return (
                            <tr key={`prev-${slot.id}`} className="bg-white">
                              <td className="py-2 px-2.5 font-mono font-semibold text-slate-700 border-b border-r border-slate-200">
                                {slot.startTime}-{slot.endTime}
                              </td>
                              {activeDays.map(day => {
                                const blk = combinedPreviewBlocks.find(
                                  b =>
                                    Number(b.day_of_week) === day.id &&
                                    String(b.start_time || b.hora_inicio || '').slice(0, 5) === slot.startTime
                                );
                                if (!blk) {
                                  return (
                                    <td key={day.id} className="py-2 px-2 text-center text-slate-300 border-b border-r border-slate-100 last:border-r-0">
                                      —
                                    </td>
                                  );
                                }
                                const subj = subjects.find(s => s.id === (blk.subject_id || blk.materia_id));
                                const prof = teachers.find(t => t.id === (blk.teacher_id || blk.docente_id));
                                return (
                                  <td key={day.id} className="py-1.5 px-2 border-b border-r border-slate-100 last:border-r-0">
                                    <div className="p-1.5 rounded-xl bg-purple-50 border border-purple-200/70">
                                      <div className="font-bold text-purple-950 truncate">{subj?.name || 'Materia'}</div>
                                      {prof?.name && (
                                        <div className="text-[10px] text-purple-700 truncate">{prof.name}</div>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isApplyingAuto}
                  onClick={() => setIsAutoModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isGeneratingAuto || isApplyingAuto || !autoProposal}
                  onClick={handleApplyAutoSchedule}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isApplyingAuto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{isApplyingAuto ? 'Guardando...' : 'Aplicar y guardar horario'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </ModalBase>
    </div>
  );
}
