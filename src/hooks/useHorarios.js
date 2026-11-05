import { useMemo, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  filterScheduleBlocks,
  buildWeeklyScheduleGrid,
  loadLocalMasterSchedule
} from '../services/masterScheduleService';

const EMPTY_ARRAY = [];

/**
 * Hook unificado y reactivo para consultar y sincronizar horarios.
 * 
 * @param {Object} options
 * @param {string|null} options.cursoId - Filtra estrictamente por ID de curso (ej. "septimo-a")
 * @param {string|null} options.docenteId - Filtra estrictamente por ID de profesor
 * @param {boolean} options.includeSaturday - Si se incluye el sábado en la semana
 */
export function useHorarios({ cursoId = null, docenteId = null, includeSaturday = false } = {}) {
  const appContext = useApp();
  const rawHorarios = appContext?.rawHorarios || EMPTY_ARRAY;
  const grades = appContext?.grades || EMPTY_ARRAY;
  const subjects = appContext?.subjects || EMPTY_ARRAY;
  const teachers = appContext?.teachers || EMPTY_ARRAY;
  const saveScheduleBlock = appContext?.saveScheduleBlock;
  const deleteScheduleBlock = appContext?.deleteScheduleBlock;

  // Escuchar eventos en caso de actualización local entre componentes
  const [localFallbackBlocks, setLocalFallbackBlocks] = useState(() => loadLocalMasterSchedule());

  useEffect(() => {
    const handleScheduleChanged = () => {
      setLocalFallbackBlocks(loadLocalMasterSchedule());
    };

    window.addEventListener('nataly_master_schedule_changed', handleScheduleChanged);
    return () => {
      window.removeEventListener('nataly_master_schedule_changed', handleScheduleChanged);
    };
  }, []);

  // La fuente de verdad principal es el estado centralizado en AppContext, con fallback local
  const masterBlocks = rawHorarios.length > 0 ? rawHorarios : localFallbackBlocks;

  // Filtrado reactivo estricto según rol y parámetros
  const filteredBlocks = useMemo(() => {
    return filterScheduleBlocks(masterBlocks, { cursoId, docenteId });
  }, [masterBlocks, cursoId, docenteId]);

  // Cuadrícula semanal calculada (5 o 6 días)
  const scheduleByDay = useMemo(() => {
    return buildWeeklyScheduleGrid({
      blocks: filteredBlocks,
      includeSaturday,
      grades,
      subjects,
      teachers
    });
  }, [filteredBlocks, includeSaturday, grades, subjects, teachers]);

  const totalClasses = useMemo(() => {
    return filteredBlocks.filter(b => !b.is_break).length;
  }, [filteredBlocks]);

  const isDayEmpty = (dayOfWeekId) => {
    const day = scheduleByDay.find(d => d.dayOfWeek === dayOfWeekId);
    return !day || day.periods.length === 0;
  };

  return {
    blocks: filteredBlocks,
    allBlocks: masterBlocks,
    schedule: scheduleByDay,
    scheduleByDay,
    totalClasses,
    isDayEmpty,
    saveBlock: saveScheduleBlock,
    deleteBlock: deleteScheduleBlock
  };
}

export default useHorarios;
