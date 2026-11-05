import React, { useEffect, useRef, useState } from 'react';
import {
  GraduationCap,
  HeartHandshake,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
  ArrowLeft,
  ChevronRight,
  Info,
  X,
  CheckCircle2,
  Fingerprint
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  checkBiometricStatus,
  saveBiometricCredentials,
  authenticateWithBiometrics,
  clearBiometricCredentials,
  setCancelledBiometricInSession,
  shouldAutoOpenBiometricPrompt,
  setPendingBiometricCredentials,
  clearPendingBiometricCredentials
} from '../../services/biometricAuth';

const SAVED_ROLE_KEY = 'nataly_selected_role';
const SAVED_IDENTIFIER_KEY = 'nataly_saved_identifier';
const HAS_LOGGED_IN_KEY = 'nataly_has_logged_in';
const FIRST_LOGIN_NOTICE_DISMISSED_KEY = 'nataly_notice_dismissed';

const roles = [
  {
    id: 'admin',
    label: 'Administrador',
    description: 'Coordinación y gestión escolar',
    icon: ShieldCheck,
    lightColor: 'bg-purple-50 text-purple-700 border-purple-200'
  },
  {
    id: 'teacher',
    label: 'Docente',
    description: 'Calificaciones y asistencia',
    icon: GraduationCap,
    lightColor: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  {
    id: 'guardian',
    label: 'Acudiente',
    description: 'Seguimiento de estudiantes',
    icon: HeartHandshake,
    lightColor: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
  }
];

export default function LoginPage() {
  const { signIn, isSupabaseConfigured, authError } = useAuth();

  const [role, setRole] = useState(() => {
    const saved = localStorage.getItem(SAVED_ROLE_KEY);
    return roles.some(r => r.id === saved) ? saved : null;
  });

  const [identifier, setIdentifier] = useState(() => {
    return localStorage.getItem(SAVED_IDENTIFIER_KEY) || '';
  });
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [biometricStatus, setBiometricStatus] = useState({
    available: false,
    hasCredentials: false,
    savedRole: '',
    savedIdentifier: ''
  });

  const [successNotice, setSuccessNotice] = useState(() => {
    try {
      const hasNotice = sessionStorage.getItem('nataly_password_updated_notice') === 'true';
      if (hasNotice) {
        sessionStorage.removeItem('nataly_password_updated_notice');
        return '¡Contraseña actualizada exitosamente! Ingresa tu nueva contraseña para continuar.';
      }
    } catch {
      // ignorar
    }
    return '';
  });

  const [hasLoggedInBefore, setHasLoggedInBefore] = useState(() => {
    return localStorage.getItem(HAS_LOGGED_IN_KEY) === 'true';
  });
  const [isNoticeDismissed, setIsNoticeDismissed] = useState(() => {
    return localStorage.getItem(FIRST_LOGIN_NOTICE_DISMISSED_KEY) === 'true';
  });

  const autoPromptTriggeredRef = useRef(false);

  const handleBiometricLogin = async ({ isAuto = false, statusOverride = null } = {}) => {
    setError('');
    setIsSubmitting(true);
    const activeStatus = statusOverride || biometricStatus;
    const roleObj = roles.find(item => item.id === (activeStatus?.savedRole || role));

    try {
      const creds = await authenticateWithBiometrics({
        title: 'Ingresar a Project Nataly',
        subtitle: `Pon tu huella dactilar (${roleObj?.label || 'Usuario'})`
      });

      const targetRole = creds?.role || activeStatus?.savedRole || role;
      const targetIdentifier = creds?.identifier || activeStatus?.savedIdentifier || identifier;
      const targetPassword = creds?.password;

      if (!targetRole || !targetIdentifier || !targetPassword) {
        setError('No se encontraron credenciales válidas. Por favor ingresa con tu contraseña.');
        setIsSubmitting(false);
        return;
      }

      clearPendingBiometricCredentials();
      const { error: signInError } = await signIn({
        role: targetRole,
        identifier: targetIdentifier,
        password: targetPassword
      });

      if (signInError) {
        await clearBiometricCredentials();
        setBiometricStatus(prev => ({ ...prev, hasCredentials: false }));
        setError('Tus credenciales cambiaron. Por favor ingresa tu contraseña para actualizar el acceso biométrico.');
      } else {
        setCancelledBiometricInSession(false);
        localStorage.setItem(HAS_LOGGED_IN_KEY, 'true');
        localStorage.setItem(SAVED_ROLE_KEY, targetRole);
        localStorage.setItem(SAVED_IDENTIFIER_KEY, targetIdentifier.trim());
        setHasLoggedInBefore(true);
      }
    } catch (bioErr) {
      // Si el usuario cancela el diálogo o elige "Usar contraseña", memorizar en sesión para no volver a abrir en bucle
      setCancelledBiometricInSession(true);
      const msg = String(bioErr?.message || '');
      if (
        !isAuto &&
        !msg.toLowerCase().includes('cancel') &&
        !msg.toLowerCase().includes('contraseña') &&
        !msg.toLowerCase().includes('user') &&
        !msg.includes('10') &&
        !msg.includes('13')
      ) {
        setError('No se pudo verificar la huella dactilar. Puedes ingresar con tu contraseña.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    let autoTimer = null;

    checkBiometricStatus().then((status) => {
      if (!isMounted) return;
      setBiometricStatus(status);
      if (status.hasCredentials && status.savedRole) {
        if (roles.some(r => r.id === status.savedRole)) {
          setRole(status.savedRole);
          localStorage.setItem(SAVED_ROLE_KEY, status.savedRole);
        }
      }
      if (status.hasCredentials && status.savedIdentifier) {
        setIdentifier(status.savedIdentifier);
        localStorage.setItem(SAVED_IDENTIFIER_KEY, status.savedIdentifier);
      }

      // Apertura automática del lector de huella al abrir la pantalla de Login en Android
      if (!autoPromptTriggeredRef.current && shouldAutoOpenBiometricPrompt(status)) {
        autoPromptTriggeredRef.current = true;
        autoTimer = setTimeout(() => {
          if (isMounted) {
            handleBiometricLogin({ isAuto: true, statusOverride: status });
          }
        }, 350);
      }
    });

    return () => {
      isMounted = false;
      if (autoTimer) clearTimeout(autoTimer);
    };
    // Solo se ejecuta una vez al montar LoginPage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.__handleAndroidBackButton = () => {
      if (role) {
        setRole(null);
        setError('');
        return true;
      }
      return false;
    };
    return () => {
      delete window.__handleAndroidBackButton;
    };
  }, [role]);

  const handleDismissNotice = () => {
    setIsNoticeDismissed(true);
    localStorage.setItem(FIRST_LOGIN_NOTICE_DISMISSED_KEY, 'true');
  };

  const selectedRole = roles.find(item => item.id === role);
  const IdentifierIcon = role === 'guardian' && !identifier.includes('@') ? LockKeyhole : Mail;

  const handleSelectRole = (roleId) => {
    setRole(roleId);
    localStorage.setItem(SAVED_ROLE_KEY, roleId);
    setError('');
  };

  const handleResetRole = () => {
    setRole(null);
    localStorage.removeItem(SAVED_ROLE_KEY);
    localStorage.removeItem(SAVED_IDENTIFIER_KEY);
    setIdentifier('');
    setPassword('');
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    const cleanIdentifier = identifier.trim();

    // Encolar credenciales para ofrecer activación de huella una vez validado que no sea clave temporal
    setPendingBiometricCredentials({ role, identifier: cleanIdentifier, password });

    const { error: signInError } = await signIn({ role, identifier: cleanIdentifier, password });
    if (signInError) {
      clearPendingBiometricCredentials();
      if (signInError.message?.includes('No encontramos una cuenta')) {
        setError(signInError.message);
      } else if (signInError.message?.includes('El rol elegido no coincide')) {
        setError(signInError.message);
      } else {
        setError('Credenciales incorrectas o tu cuenta no pertenece al rol seleccionado.');
      }
    } else {
      localStorage.setItem(HAS_LOGGED_IN_KEY, 'true');
      localStorage.setItem(SAVED_IDENTIFIER_KEY, cleanIdentifier);
      setHasLoggedInBefore(true);

      // Si ya tenía huella activa en el dispositivo, sincronizar silenciosamente la contraseña
      if (biometricStatus.available && biometricStatus.hasCredentials) {
        clearPendingBiometricCredentials();
        await saveBiometricCredentials({ role, identifier: cleanIdentifier, password });
      }
    }
    setIsSubmitting(false);
  };

  const canUseBiometricForCurrentRole =
    biometricStatus.available &&
    biometricStatus.hasCredentials &&
    (!biometricStatus.savedRole || biometricStatus.savedRole === role);

  return (
    <main className="min-h-screen bg-[var(--color-canvas)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-sm sm:max-w-md">

        {/* Tarjeta Central */}
        <section className="bg-white rounded-3xl border border-purple-100/90 shadow-xl shadow-purple-900/5 p-6 sm:p-8 animate-in fade-in duration-200">

          {/* Encabezado */}
          <div className="text-center mb-6">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-800 tracking-tight">
              Project <span className="text-purple-600">Nataly</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">
              Gestión Académica Escolar
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
              Falta configurar la conexión a Supabase.
            </div>
          )}

          {successNotice && (
            <div className="mb-4 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2 animate-in fade-in duration-150">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessNotice('')}
                className="text-emerald-700/60 hover:text-emerald-900 p-0.5 rounded-lg hover:bg-emerald-200/40 transition-colors shrink-0 cursor-pointer"
                title="Cerrar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {(error || authError) && (
            <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700 animate-in fade-in duration-150">
              {error || authError}
            </div>
          )}

          {/* PASO 1: Selector de Rol (única cosa mostrada si no hay rol elegido) */}
          {!role ? (
            <div className="space-y-4">
              <div className="text-center pb-1">
                <p className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-50 inline-block px-3 py-1 rounded-full border border-purple-100">
                  Selecciona tu rol para ingresar
                </p>
              </div>

              <div className="space-y-2.5">
                {roles.map(({ id, label, description, icon: Icon, lightColor }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectRole(id)}
                    className="w-full flex items-center justify-between p-3.5 rounded-2xl border border-slate-200/90 hover:border-purple-300 hover:bg-purple-50/50 transition-all cursor-pointer group text-left shadow-xs hover:shadow-md hover:scale-[1.01] active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${lightColor} group-hover:bg-purple-600 group-hover:text-white group-hover:border-purple-600 transition-colors`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-black text-slate-800 group-hover:text-purple-900 transition-colors">
                          {label}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {description}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* PASO 2: Formulario de credenciales para el rol elegido */
            <div className="space-y-5 animate-in fade-in zoom-in-95 duration-150">

              {/* Barra superior con rol actual y opción para volver al selector */}
              <div className="flex items-center justify-between bg-purple-50/70 border border-purple-100 p-2.5 rounded-2xl">
                <div className="flex items-center gap-2 min-w-0">
                  {selectedRole?.icon && (
                    <selectedRole.icon className="w-4 h-4 text-purple-700 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-purple-950 truncate">
                    Rol: {selectedRole?.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleResetRole}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 hover:text-purple-900 bg-white hover:bg-purple-100/60 px-2.5 py-1 rounded-xl border border-purple-200 transition-colors cursor-pointer"
                  title="Cambiar de rol"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Cambiar
                </button>
              </div>

              {/* Aviso para primer ingreso con Cédula (solo si nunca ha iniciado sesión) */}
              {!hasLoggedInBefore && !isNoticeDismissed && (
                <div className="flex items-start justify-between gap-2.5 p-3 rounded-2xl bg-amber-50/90 border border-amber-200/90 text-amber-950 text-xs animate-in fade-in">
                  <div className="flex items-start gap-2 min-w-0">
                    <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-snug">
                      <strong className="font-bold">¿Primer ingreso?</strong> Si es tu primera vez ingresando, tu usuario y contraseña son tu <strong>número de documento (CC)</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissNotice}
                    className="text-amber-800/60 hover:text-amber-900 p-0.5 rounded-lg hover:bg-amber-200/40 transition-colors shrink-0 cursor-pointer"
                    title="Ocultar aviso"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Botón de acceso rápido con Huella / Biometría si está configurado */}
              {canUseBiometricForCurrentRole && (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={isSubmitting || !isSupabaseConfigured}
                    onClick={() => handleBiometricLogin({ isAuto: false })}
                    className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 active:scale-[0.99] py-3.5 px-4 text-sm font-bold text-white shadow-md shadow-purple-600/20 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Fingerprint className="h-5 w-5" />
                    <span>Ingresar con Huella Dactilar</span>
                  </button>
                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="flex-shrink mx-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      o usa tu contraseña
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>
                </div>
              )}

              {/* Formulario */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {role === 'guardian'
                      ? 'Correo, Cédula o código de estudiante'
                      : role === 'teacher'
                        ? 'Correo electrónico o Cédula (CC)'
                        : 'Correo electrónico institucional'}
                  </label>
                  <div className="relative">
                    <IdentifierIcon className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                    <input
                      required
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      placeholder={
                        role === 'guardian'
                          ? 'correo@ejemplo.com o documento'
                          : role === 'teacher'
                            ? 'correo@colegio.edu.co o cédula'
                            : 'admin@colegio.edu.co'
                      }
                      className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-purple-500 focus:ring-4 focus:ring-purple-100 bg-slate-50/50 focus:bg-white"
                      autoComplete="username"
                      autoFocus={!canUseBiometricForCurrentRole}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Contraseña
                  </label>
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-purple-500 focus:ring-4 focus:ring-purple-100 bg-slate-50/50 focus:bg-white"
                    autoComplete="current-password"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !isSupabaseConfigured}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-[0.99] py-3.5 px-4 text-sm font-bold text-white shadow-md shadow-purple-600/20 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  Entrar como {selectedRole?.label}
                </button>
              </form>

            </div>
          )}

        </section>

      </div>
    </main>
  );
}
