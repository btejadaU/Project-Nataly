import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { ShieldCheck, Menu, HeartHandshake, GraduationCap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import UserProfileSettingsModal from './profile/UserProfileSettingsModal';
import { useScrollLock } from '../utils/useScrollLock';
import HeaderNotificationsDropdown, { HeaderNotificationsButton } from './header/HeaderNotificationsDropdown';
import HeaderProfileDropdown, { HeaderProfileButton } from './header/HeaderProfileDropdown';

export default function Header({ onMenuClick }) {
  const {
    currentRole,
    adminSection,
    activeTeacher,
    activeTeacherId,
    students,
    activeStudent,
    activeStudentId,
    setActiveStudentId,
    inAppAlerts,
    markAlertAsRead,
    markAllAlertsAsRead,
    triggerDeepLink
  } = useApp();
  const { signOut, profile } = useAuth();

  const [showAlertsDropdown, setShowAlertsDropdown] = useState(false);
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const alertsRef = useRef(null);
  const profileRef = useRef(null);
  const isDismissingRef = useRef(false);
  const dismissTimerRef = useRef(null);

  // Coordinación (admin) no utiliza notificaciones dentro de la app
  const notificationsEnabled = currentRole === 'teacher' || currentRole === 'guardian';

  const isAnyDropdownOpen = showAlertsDropdown || showProfileDropdown;

  const closeDropdowns = (event) => {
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
    isDismissingRef.current = true;
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = setTimeout(() => {
      isDismissingRef.current = false;
    }, 400);

    setShowAlertsDropdown(false);
    setShowProfileDropdown(false);
  };

  // Escudo global permanente en fase de captura para devorar clics fantasma que el SO móvil despacha tras touchend
  useEffect(() => {
    const killGhostEvents = (e) => {
      if (isDismissingRef.current) {
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.cancelable && typeof e.preventDefault === 'function') {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('click', killGhostEvents, true);
    window.addEventListener('pointerup', killGhostEvents, true);
    window.addEventListener('touchend', killGhostEvents, true);

    return () => {
      window.removeEventListener('click', killGhostEvents, true);
      window.removeEventListener('pointerup', killGhostEvents, true);
      window.removeEventListener('touchend', killGhostEvents, true);
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  // Bloquear el scroll del fondo mientras esté visible un menú flotante o dropdown
  useScrollLock(isAnyDropdownOpen);

  // Manejo de eventos globales cuando los menús están abiertos (Escape y clics exteriores)
  useEffect(() => {
    if (!isAnyDropdownOpen) return;

    function handleClickOutside(event) {
      if (isDismissingRef.current) return;
      if (alertsRef.current && !alertsRef.current.contains(event.target)) {
        setShowAlertsDropdown(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileDropdown(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeDropdowns();
      }
    }

    // Escuchar 'click' en lugar de 'pointerdown' para evitar desmontar la interfaz antes de que el usuario levante el dedo en móvil
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAnyDropdownOpen]);

  const handleMenuClick = (event) => {
    closeDropdowns(event);
    if (onMenuClick) {
      onMenuClick();
    }
  };

  // Identidad estandarizada por rol: nombre, etiqueta e icono
  const identity = useMemo(() => {
    if (currentRole === 'teacher') {
      return {
        name: activeTeacher?.name || profile?.full_name || 'Docente',
        roleLabel: 'Docente Titular',
        Icon: GraduationCap
      };
    }
    if (currentRole === 'guardian') {
      return {
        name: activeStudent?.guardianName || profile?.full_name || 'Acudiente',
        roleLabel: 'Acudiente',
        Icon: HeartHandshake
      };
    }
    return {
      name: profile?.full_name || 'Coordinación',
      roleLabel: 'Coordinación General',
      Icon: ShieldCheck
    };
  }, [currentRole, activeTeacher, activeStudent, profile]);

  const relevantAlerts = useMemo(() => {
    if (!notificationsEnabled) return [];
    if (currentRole === 'guardian') {
      return inAppAlerts.filter(alert => {
        if (alert.studentId && activeStudentId && alert.studentId !== activeStudentId) {
          return false;
        }
        return true;
      });
    }
    return inAppAlerts.filter(alert => {
      // Docente no debe recibir alertas virtuales de nuevas tareas destinadas a padres
      if (alert.isVirtual) return false;
      // Si la notificación va dirigida a un docente específico (ej: solicitudes de revisión formal)
      if (alert.recipientId && activeTeacherId && alert.recipientId !== activeTeacherId) {
        return false;
      }
      return true;
    });
  }, [notificationsEnabled, inAppAlerts, currentRole, activeStudentId, activeTeacherId]);

  const unreadCount = useMemo(
    () => relevantAlerts.filter(alert => !alert.read).length,
    [relevantAlerts]
  );

  const handleAlertClick = (alert) => {
    setShowAlertsDropdown(false);
    if (triggerDeepLink) {
      triggerDeepLink(alert);
    } else if (!alert.read && markAlertAsRead) {
      markAlertAsRead(alert.id);
    }
  };

  return (
    <>
      {/* Backdrop / Overlay para interceptar interacciones y bloquear toques accidentales al fondo */}
      {isAnyDropdownOpen && (
        <div
          className="fixed inset-0 w-screen h-screen z-40 bg-slate-950/25 backdrop-blur-xs transition-opacity animate-in fade-in duration-150 select-none touch-none"
          onClick={closeDropdowns}
          onTouchStart={(e) => {
            e.stopPropagation();
          }}
          onTouchEnd={(e) => {
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
            closeDropdowns(e);
          }}
          onTouchCancel={(e) => {
            e.stopPropagation();
            closeDropdowns(e);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          aria-hidden="true"
        />
      )}

      <header className={`sticky top-0 ${isAnyDropdownOpen ? 'z-50' : 'z-30'} bg-white/90 backdrop-blur-md border-b border-slate-200/70`}>
        <div className={`${currentRole === 'admin' && adminSection === 'horarios' ? 'w-full' : 'max-w-7xl mx-auto'} px-3 sm:px-6 lg:px-8`}>
          <div className="flex items-center justify-between h-16 sm:h-20 gap-2">

            {/* Menú lateral y branding */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
              <button
                type="button"
                onClick={handleMenuClick}
                className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-purple-700 transition-colors cursor-pointer"
                aria-label="Abrir navegación lateral"
                title="Abrir menú de navegación"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="font-extrabold text-lg sm:text-2xl text-slate-800 tracking-tight">
                Project <span className="text-purple-600">Nataly</span>
              </span>
            </div>

            {/* Notificaciones y perfil */}
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              {notificationsEnabled && (
                <div className="relative" ref={alertsRef}>
                  <HeaderNotificationsButton
                    isOpen={showAlertsDropdown}
                    unreadCount={unreadCount}
                    onToggle={() => {
                      setShowAlertsDropdown(!showAlertsDropdown);
                      setShowProfileDropdown(false);
                    }}
                  />
                  {showAlertsDropdown && (
                    <HeaderNotificationsDropdown
                      alerts={relevantAlerts}
                      unreadCount={unreadCount}
                      footerText={
                        currentRole === 'teacher'
                          ? 'Avisos, solicitudes de revisión y comunicados docentes.'
                          : 'Notificaciones internas para estudiantes y acudientes.'
                      }
                      onAlertClick={handleAlertClick}
                      onMarkAllRead={() => markAllAlertsAsRead && markAllAlertsAsRead()}
                    />
                  )}
                </div>
              )}

              <div
                className={`relative ${notificationsEnabled ? 'pl-1 sm:pl-3 sm:border-l sm:border-slate-200' : ''}`}
                ref={profileRef}
              >
                <HeaderProfileButton
                  name={identity.name}
                  roleLabel={identity.roleLabel}
                  Icon={identity.Icon}
                  isOpen={showProfileDropdown}
                  onToggle={() => {
                    setShowProfileDropdown(!showProfileDropdown);
                    setShowAlertsDropdown(false);
                  }}
                />
                {showProfileDropdown && (
                  <HeaderProfileDropdown
                    name={identity.name}
                    email={profile?.email}
                    roleLabel={identity.roleLabel}
                    Icon={identity.Icon}
                    students={currentRole === 'guardian' ? students : null}
                    activeStudentId={activeStudentId}
                    onSelectStudent={(id) => {
                      setActiveStudentId(id);
                      setShowProfileDropdown(false);
                    }}
                    onOpenSettings={() => {
                      setShowSettingsModal(true);
                      setShowProfileDropdown(false);
                    }}
                    onSignOut={() => {
                      signOut();
                      setShowProfileDropdown(false);
                    }}
                  />
                )}
              </div>
            </div>

          </div>
        </div>
      </header>

      {/* Ventana de visualización de perfil y cambio de contraseña */}
      <UserProfileSettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
      />
    </>
  );
}
