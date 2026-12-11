import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import GestionAdministrativa from './GestionAdministrativa';
import ModalMatriculaEstudiante from './ModalMatriculaEstudiante';
import ModalMetodologiaCalificacion from './ModalMetodologiaCalificacion';
import {
  GraduationCap,
  Users,
  BookOpen,
  Calendar,
  Briefcase,
  ChevronRight,
  Building2,
  FileText
} from 'lucide-react';

export default function PanelAdmin() {
  const { adminSection, navigateAdmin } = useApp();

  const [isEnrollmentOpen, setIsEnrollmentOpen] = useState(false);
  const [isGradingModalOpen, setIsGradingModalOpen] = useState(false);

  const isHub = !adminSection || adminSection === 'hub';

  // Configuración de las 5 Tarjetas Reestructuradas del Hub Central
  const moduleCards = [
    {
      id: 'salones',
      route: 'salones',
      title: 'Salones y Cursos',
      description: 'Grados escolares, cursos asignados y salones físicos.',
      icon: Building2,
      iconBg: 'bg-purple-100 text-purple-700'
    },
    {
      id: 'plan-estudios',
      route: 'plan-estudios',
      title: 'Plan de Estudios',
      description: 'Asignaturas oficiales y metodología evaluativa.',
      icon: BookOpen,
      iconBg: 'bg-blue-100 text-blue-700'
    },
    {
      id: 'docentes',
      route: 'docentes',
      title: 'Planta Docente',
      description: 'Registro de profesores, perfiles y especialidades.',
      icon: GraduationCap,
      iconBg: 'bg-indigo-100 text-indigo-700'
    },
    {
      id: 'gestion-academica',
      route: 'gestion-academica',
      title: 'Asignación Académica',
      description: 'Materias por curso y carga docente.',
      icon: Briefcase,
      iconBg: 'bg-violet-100 text-violet-700'
    },
    {
      id: 'horarios',
      route: 'horarios',
      title: 'Horario Escolar',
      description: 'Programación semanal sin cruces.',
      icon: Calendar,
      iconBg: 'bg-emerald-100 text-emerald-700'
    },
    {
      id: 'familia',
      route: 'familia',
      title: 'Comunidad Familiar',
      description: 'Estudiantes y acudientes vinculados.',
      icon: Users,
      iconBg: 'bg-rose-100 text-rose-700'
    },
    {
      id: 'boletines',
      route: 'boletines',
      title: 'Boletines y Períodos',
      description: 'Fechas P1–P4, ranking, logo, firma y PDF.',
      icon: FileText,
      iconBg: 'bg-amber-100 text-amber-800'
    }
  ];

  return (
    <div className="w-full min-w-0 max-w-full animate-in fade-in duration-150">
      {/* ==================================================================== */}
      {/* 1. VISTA HOME: HUB CENTRAL DE TARJETAS DE GESTIÓN */}
      {/* ==================================================================== */}
      {isHub ? (
        <div className="space-y-5">
          {/* Banner Superior Morado con Marca de Agua del Colibrí Oficial de Project Nataly */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-purple-700 via-indigo-700 to-purple-800 text-white shadow-md relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Silueta decorativa del colibrí oficial de Project Nataly */}
            <img
              src="/logo.png"
              alt=""
              aria-hidden="true"
              className="absolute right-[-10px] sm:right-0 md:right-2 top-1/2 -translate-y-1/2 w-48 sm:w-60 md:w-64 max-w-none object-contain opacity-15 sm:opacity-20 brightness-0 invert pointer-events-none select-none drop-shadow-sm"
              style={{ filter: 'brightness(0) invert(1)' }}
            />
            <div className="relative z-10 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-purple-100 text-xs font-semibold backdrop-blur-xs mb-2">
                <GraduationCap className="w-3.5 h-3.5 text-purple-200" />
                Administración Central
              </span>
              <h2 className="text-lg sm:text-xl font-black text-white">
                Bienvenido al Hub de Coordinación Académica
              </h2>

            </div>

          </div>

          {/* Cuadrícula de Tarjetas: 2 Columnas en Móvil y 3 Columnas balanceadas en Desktop */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
            {moduleCards.map(card => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => navigateAdmin(card.route)}
                  className="bg-white p-3.5 sm:p-4 rounded-3xl border border-purple-100/80 shadow-xs hover:shadow-lg hover:border-purple-300 transition-all duration-200 cursor-pointer text-left flex flex-col group relative focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 h-full min-w-0"
                >
                  {/* Encabezado: Icono suave + Flecha */}
                  <div className="w-full">
                    <div className="flex items-center justify-between mb-2 sm:mb-3">
                      <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-2xl ${card.iconBg} flex items-center justify-center transition-transform group-hover:scale-105 duration-200 shadow-2xs shrink-0`}>
                        <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-slate-50 group-hover:bg-purple-100 group-hover:text-purple-700 text-slate-400 flex items-center justify-center transition-colors shrink-0">
                        <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 transform group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>

                    {/* Título conciso del módulo */}
                    <h3 className="text-xs sm:text-sm font-black text-slate-800 group-hover:text-purple-900 transition-colors truncate">
                      {card.title}
                    </h3>
                    {/* Descripción visible tanto en móvil como en escritorio */}
                    <p className="text-[11px] sm:text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* ==================================================================== */
        /* 2. VISTAS DEDICADAS: cada módulo renderiza su AdminBanner con retorno */
        /* ==================================================================== */
        <GestionAdministrativa
          activeSection={adminSection}
          onTabChange={navigateAdmin}
          onOpenGradingModal={() => setIsGradingModalOpen(true)}
          onOpenEnrollment={() => setIsEnrollmentOpen(true)}
        />
      )}

      {/* Modales de soporte */}
      <ModalMatriculaEstudiante
        isOpen={isEnrollmentOpen}
        onClose={() => setIsEnrollmentOpen(false)}
        onEnrolled={() => navigateAdmin('familia')}
      />

      <ModalMetodologiaCalificacion
        isOpen={isGradingModalOpen}
        onClose={() => setIsGradingModalOpen(false)}
      />
    </div>
  );
}
