import { useMemo, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  filterScheduleBlocks,
  buildWeeklyScheduleGrid,
  loadLocalMasterSchedule
} from '../services/masterScheduleService';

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
  const rawHorarios = appContext?.rawHorarios || [];
  const grades = appContext?.grades || [];
  const subjects = appContext?.subjects || [];
  const teachers = appContext?.teachers || [];
  const saveScheduleBlock = appContext?.saveScheduleBlock;
  const deleteScheduleBlock = appContext?.deleteScheduleBlock;

  // Escuchar eventos en caso de actualización local entre componentes
  const [localVersion, setLocalVersion] = useState(0);

  useEffect(() => {
    const handleScheduleChanged = () => {
      setLocalVersion(v => v + 1);
    };

    window.addEventListener('nataly_master_schedule_changed', handleScheduleChanged);
    return () => {
      window.removeEventListener('nataly_master_schedule_changed', handleScheduleChanged);
    };
  }, []);

  // La fuente de verdad principal es el estado centralizado en AppContext, con fallback local
  const masterBlocks = useMemo(() => {
    if (rawHorarios && rawHorarios.length > 0) {
      return rawHorarios;
    }
    return loadLocalMasterSchedule();
  }, [rawHorarios, localVersion]);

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
