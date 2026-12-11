import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import Encabezado from './Encabezado';
import { useScrollLock, activateGhostEventShield } from '../utils/useScrollLock';
import {
  Award,
  BookOpen,
  Building2,
  CalendarDays,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Scale,
  X,
  Briefcase,
  Users
} from 'lucide-react';
import { roleLabel } from '../utils/formatters';
const navigation = {
  admin: [
    { label: 'Panel Principal', icon: LayoutDashboard, section: 'hub', path: '/admin' },
    { label: 'Salones y Cursos', icon: Building2, section: 'salones', path: '/admin/salones' },
    { label: 'Plan de Estudios', icon: BookOpen, section: 'plan-estudios', path: '/admin/plan-estudios' },
    { label: 'Planta Docente', icon: GraduationCap, section: 'docentes', path: '/admin/docentes' },
    { label: 'Asignación Académica', icon: Briefcase, section: 'gestion-academica', path: '/admin/gestion-academica' },
    { label: 'Horario Escolar', icon: CalendarDays, section: 'horarios', path: '/admin/horarios' },
    { label: 'Comunidad Familiar', icon: Users, section: 'familia', path: '/admin/familia' },
    { label: 'Boletines y Períodos', icon: FileText, section: 'boletines', path: '/admin/boletines' }
  ],
  teacher: [
    { label: 'Mis Clases', icon: BookOpen, path: '/docente/clases' },
    { label: 'Horario Semanal', icon: CalendarDays, path: '/docente/horario' },
    { label: 'Notas Apeladas', icon: Scale, path: '/docente/notas-apeladas' }
  ],
  guardian: [
    { label: 'Notas', icon: Award },
    { label: 'Horario semanal', icon: CalendarDays },
    { label: 'Boletín', icon: FileText }
  ]
};

export default function ContenedorPrincipal({ children }) {
  const {
    currentRole,
    guardianSection,
    setGuardianSection,
    teacherSection,
    setTeacherSection,
    adminSection,
    navigateAdmin,
    reportCardConfig
  } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const rawItems = navigation[currentRole] || [];
  const items =
    currentRole === 'guardian' && reportCardConfig?.guardianAccessEnabled === false
      ? rawItems.filter(item => item.label !== 'Boletín')
      : rawItems;

  const closeSidebar = useCallback((event) => {
    if (event) {
      if (typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
      if (event.cancelable && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
    }

    // Activar escudo global durante 400ms para interceptar y aniquilar cualquier ghost-click en móvil
    activateGhostEventShield(400);

    setSidebarOpen(false);
  }, []);

  const handleNavigation = (label, path, section) => {
    if (currentRole === 'admin') {
      if (navigateAdmin) {
        navigateAdmin(section || 'hub');
      }
    } else if (currentRole === 'guardian') {
      if (label === 'Notas') {
        setGuardianSection('grades');
      } else if (label === 'Boletín') {
        if (reportCardConfig?.guardianAccessEnabled === false) {
          setGuardianSection('grades');
        } else {
          setGuardianSection('boletin');
        }
      } else {
        setGuardianSection('schedule');
      }
    } else if (currentRole === 'teacher') {
      if (label === 'Mis Clases' || label === 'Tus clases') {
        setTeacherSection('classes');
        if (typeof window !== 'undefined' && window.location.pathname !== '/docente/clases') {
          window.history.pushState(null, '', '/docente/clases');
        }
      } else if (label === 'Horario Semanal' || label === 'Horario semanal') {
        setTeacherSection('schedule');
        if (typeof window !== 'undefined' && window.location.pathname !== '/docente/horario') {
          window.history.pushState(null, '', '/docente/horario');
        }
      } else if (label === 'Notas Apeladas' || label === 'Notas apeladas') {
        setTeacherSection('appeals');
        if (typeof window !== 'undefined' && window.location.pathname !== '/docente/notas-apeladas') {
          window.history.pushState(null, '', '/docente/notas-apeladas');
        }
      }
    }
    closeSidebar();
  };

  useEffect(() => {
    const handlePopState = () => {
      if (currentRole === 'teacher' && typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (path.includes('/docente/horario')) setTeacherSection('schedule');
        else if (path.includes('/docente/notas-apeladas')) setTeacherSection('appeals');
        else if (path.includes('/docente/clases')) setTeacherSection('classes');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentRole, setTeacherSection]);

  // Bloquear el scroll del fondo mientras esté visible el drawer lateral
  useScrollLock(sidebarOpen);

  // Cierre con la tecla Escape y registro del botón/gesto Atrás de Android
  useEffect(() => {
    if (!sidebarOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeSidebar(e);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sidebarOpen, closeSidebar]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    window.__handleAndroidBackButton = () => {
      // 1. Si hay un modal de SweetAlert2 visible (y no es bloqueante de actualización obligatoria), cerrarlo primero
      const swalContainer = document.querySelector('.swal2-container');
      if (swalContainer) {
        const cancelBtn = swalContainer.querySelector('.swal2-cancel');
        if (cancelBtn && getComputedStyle(cancelBtn).display !== 'none') {
          cancelBtn.click();
          return true;
        }
        return true; // Consumir el botón atrás en modales bloqueantes para no cerrar la app
      }

      // 2. Si hay un BaseModal (<dialog>) abierto en el top layer, delegar Escape / cancel / close
      const openDialogs = document.querySelectorAll('dialog.nataly-modal-dialog[open]');
      const openDialog = openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : null;
      if (openDialog) {
        const escEvent = new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true
        });
        window.dispatchEvent(escEvent);
        if (!escEvent.defaultPrevented) {
          const cancelEvent = new Event('cancel', { bubbles: false, cancelable: true });
          openDialog.dispatchEvent(cancelEvent);
          if (!cancelEvent.defaultPrevented && openDialog.getAttribute('closedby') !== 'none') {
            openDialog.close();
          }
        }
        return true;
      }

      // 3. Si hay un drawer o dropdown abierto (scroll bloqueado), disparar Escape para cerrarlo
      if (
        sidebarOpen ||
        document.body.classList.contains('modal-open-scroll-locked')
      ) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return true;
      }

      // 4. Si está en una sub-sección del panel, volver a la sección principal del rol
      if (currentRole === 'admin' && adminSection && adminSection !== 'hub') {
        if (navigateAdmin) navigateAdmin('hub');
        return true;
      }
      if (currentRole === 'teacher' && teacherSection && teacherSection !== 'classes') {
        setTeacherSection('classes');
        return true;
      }
      if (currentRole === 'guardian' && guardianSection && guardianSection !== 'grades') {
        setGuardianSection('grades');
        return true;
      }

      // 4. Si ya está en la pantalla raíz sin modales, permitir que Android minimice la app
      return false;
    };

    return () => {
      delete window.__handleAndroidBackButton;
    };
  }, [
    sidebarOpen,
    currentRole,
    adminSection,
    navigateAdmin,
    teacherSection,
    setTeacherSection,
    guardianSection,
    setGuardianSection
  ]);

  const isFullWidth = currentRole === 'admin' && adminSection === 'horarios';

  return (
    <div className="min-h-screen bg-[var(--color-canvas)] text-slate-900 flex flex-col font-sans">
      <Encabezado onMenuClick={() => setSidebarOpen(value => !value)} />
      <div className="flex flex-1 w-full">
        {/* Backdrop / Overlay para interceptar interacciones y bloquear toques accidentales al fondo */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 w-screen h-screen z-40 bg-black/40 backdrop-blur-xs transition-opacity animate-in fade-in duration-200 select-none touch-none"
            onClick={closeSidebar}
            onTouchStart={(e) => {
              e.stopPropagation();
            }}
            onTouchEnd={(e) => {
              if (e.cancelable) e.preventDefault();
              e.stopPropagation();
              closeSidebar(e);
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              closeSidebar(e);
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            role="presentation"
            aria-hidden="true"
          />
        )}

        <aside
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200/80 pt-20 transition-transform duration-200 shadow-2xl flex flex-col select-text touch-auto ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
          aria-label="Navegación lateral"
          aria-hidden={!sidebarOpen}
        >
          <div className="px-4 pb-4 flex justify-end shrink-0">
            <button
              type="button"
              onClick={closeSidebar}
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              aria-label="Cerrar navegación"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="px-4 mb-4 shrink-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Espacio de trabajo</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">{roleLabel(currentRole)}</p>
          </div>
          <nav className="px-3 space-y-1 overflow-y-auto overscroll-contain flex-1 max-h-[calc(100vh-140px)] touch-pan-y" aria-label="Navegación principal">
            {items.map(({ label, icon: Icon, path, section }) => {
              const active =
                (currentRole === 'admin' && (
                  adminSection === section ||
                  (section === 'plan-estudios' && (adminSection === 'materias' || adminSection === 'metodologia')) ||
                  (section === 'docentes' && (adminSection === 'profesores' || adminSection === 'teachers')) ||
                  (section === 'gestion-academica' && adminSection === 'carga-academica') ||
                  (section === 'familia' && (adminSection === 'estudiantes' || adminSection === 'acudientes')) ||
                  (section === 'boletines' && adminSection === 'periodos')
                )) ||
                (currentRole === 'guardian' && (
                  (label === 'Notas' && guardianSection === 'grades') ||
                  (label === 'Boletín' && guardianSection === 'boletin') ||
                  (label === 'Horario semanal' && guardianSection === 'schedule')
                )) ||
                (currentRole === 'teacher' && (
                  ((label === 'Mis Clases' || label === 'Tus clases') && teacherSection === 'classes') ||
                  ((label === 'Horario Semanal' || label === 'Horario semanal') && teacherSection === 'schedule') ||
                  ((label === 'Notas Apeladas' || label === 'Notas apeladas') && teacherSection === 'appeals')
                ));
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => handleNavigation(label, path, section)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-sm)] text-sm font-semibold text-left transition-colors cursor-pointer ${
                    active ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary-strong)]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 min-w-0">
          <div className={`${isFullWidth ? 'w-full px-2 sm:px-4 lg:px-6' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8'} py-5 sm:py-8`}>{children}</div>
        </main>
      </div>
    </div>
  );
}