import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { setCancelledBiometricInSession } from '../services/biometricAuth';
import { deactivateCurrentPushDevice } from '../services/mobileNotifications';
import {
  ANDROID_LIFECYCLE_EVENT,
  INACTIVITY_CHECK_INTERVAL,
  INACTIVITY_TIME,
  clearLastActivityTimestamp,
  createInactivityController,
  evaluateColdStartSession,
  evaluateEmailChangeRateLimit,
  recordEmailChangeAttempt,
  writeLastActivityTimestamp
} from '../utils/sessionInactivity';
import Swal from '../utils/swal';

const AuthContext = createContext(null);
const roleTables = {
  admin: 'perfiles_administradores',
  teacher: 'perfiles_profesores',
  guardian: 'perfiles_acudientes'
};

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll', 'mousemove', 'pointerdown'];
const ACTIVITY_LISTENER_OPTIONS = { passive: true, capture: true };
const PROFILE_MISSING_MESSAGE = 'La cuenta no tiene un perfil institucional asignado.';
const PROFILE_LOAD_ERROR_MESSAGE = 'No se pudo cargar tu perfil institucional. Verifica tu conexión e intenta de nuevo.';
const notConfiguredError = () => ({ error: new Error('Supabase no está configurado.') });

async function getRoleProfile(userId) {
  const { data: baseProfile, error: baseError } = await supabase
    .from('perfiles')
    .select('id, full_name, email, avatar_url, must_change_password')
    .eq('id', userId)
    .single();
  if (baseError) return { error: baseError };

  const roleResults = await Promise.all(Object.entries(roleTables).map(async ([role, table]) => {
    const { data, error } = await supabase.from(table).select('*').eq('id', userId).maybeSingle();
    return { role, data, error };
  }));
  const failed = roleResults.find(result => result.error);
  if (failed) return { error: failed.error };
  const roleEntry = roleResults.find(result => result.data);
  return { data: roleEntry ? { ...baseProfile, ...roleEntry.data, role: roleEntry.role } : null };
}

async function showInactivityNotice() {
  // Carga diferida: SweetAlert2 no forma parte del bundle inicial.
  Swal.fire({
    title: 'Sesión cerrada',
    text: 'La sesión se cerró automáticamente por inactividad.',
    icon: 'warning',
    timer: 4000,
    showConfirmButton: false,
  });
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(supabase));
  const [authError, setAuthError] = useState('');
  const profileRequestRef = useRef(0);
  const loadedUserIdRef = useRef(null);
  const sessionUserId = session?.user?.id;

  useEffect(() => {
    if (!supabase) return undefined;

    let isMounted = true;
    const loadProfile = async nextSession => {
      // Solo la carga más reciente aplica estado: evita que un perfil viejo reaparezca tras cerrar sesión.
      const requestId = ++profileRequestRef.current;
      const isStale = () => !isMounted || requestId !== profileRequestRef.current;

      if (!nextSession?.user) {
        loadedUserIdRef.current = null;
        setProfile(null);
        setIsLoading(false);
        return;
      }
      try {
        localStorage.setItem('nataly_has_logged_in', 'true');
      } catch {
        // Ignorar si el almacenamiento local está restringido
      }

      try {
        const { data, error } = await getRoleProfile(nextSession.user.id);
        if (isStale()) return;
        if (error) {
          console.warn('Error al cargar el perfil:', error.message);
          setProfile(null);
          setAuthError(PROFILE_LOAD_ERROR_MESSAGE);
        } else if (!data) {
          setProfile(null);
          setAuthError(PROFILE_MISSING_MESSAGE);
          // Una sesión sin perfil no sirve: se cierra para no dejarla activa detrás del login.
          supabase.auth.signOut().catch(() => undefined);
        } else {
          loadedUserIdRef.current = nextSession.user.id;
          setProfile(data);
          setAuthError('');
        }
      } catch (err) {
        if (isStale()) return;
        console.warn('Error al cargar el perfil:', err);
        setProfile(null);
        setAuthError(PROFILE_LOAD_ERROR_MESSAGE);
      } finally {
        if (!isStale()) setIsLoading(false);
      }
    };

    // onAuthStateChange emite INITIAL_SESSION al suscribirse, por lo que no hace falta getSession().
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!nextSession?.user) {
        clearLastActivityTimestamp();
        setSession(null);
        setTimeout(() => { loadProfile(null); }, 0);
        return;
      }

      // Al arrancar la app (p. ej. tras cerrarla en Android), verificar si la sesión ya expiró por inactividad
      if (event === 'INITIAL_SESSION') {
        const { expired } = evaluateColdStartSession({ now: Date.now(), timeoutMs: INACTIVITY_TIME });
        if (expired) {
          clearLastActivityTimestamp();
          setCancelledBiometricInSession(false);
          loadedUserIdRef.current = null;
          setSession(null);
          setProfile(null);
          setIsLoading(false);
          setTimeout(() => {
            supabase.auth.signOut().catch(() => undefined);
            showInactivityNotice().catch(() => undefined);
          }, 0);
          return;
        }
      } else if (event === 'SIGNED_IN') {
        writeLastActivityTimestamp(Date.now());
      }

      setSession(nextSession);
      // Refrescos de token del mismo usuario no requieren volver a consultar el perfil.
      const sameUser = nextSession?.user && nextSession.user.id === loadedUserIdRef.current;
      if (sameUser && event !== 'USER_UPDATED') return;
      // Diferido: hacer await de otros métodos de Supabase dentro de este callback puede causar un deadlock.
      setTimeout(() => { loadProfile(nextSession); }, 0);
    });
    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const reloadProfile = useCallback(async () => {
    if (sessionUserId) {
      const { data } = await getRoleProfile(sessionUserId);
      if (data) setProfile(data);
    }
  }, [sessionUserId]);

  // Sincronización en tiempo real para cambios en el perfil institucional
  useEffect(() => {
    if (!supabase || !sessionUserId) return undefined;

    const channel = supabase
      .channel(`profile-sync-${sessionUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'perfiles', filter: `id=eq.${sessionUserId}` }, () => {
        reloadProfile();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'perfiles_profesores', filter: `id=eq.${sessionUserId}` }, () => {
        reloadProfile();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'perfiles_acudientes', filter: `id=eq.${sessionUserId}` }, () => {
        reloadProfile();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'perfiles_administradores', filter: `id=eq.${sessionUserId}` }, () => {
        reloadProfile();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionUserId, reloadProfile]);

  // Lógica de inactividad unificada: Cierre de sesión automático tras 5 minutos de inactividad
  // acumulada tanto en primer plano como en segundo plano, con pantalla apagada o con la app cerrada.
  useEffect(() => {
    if (!sessionUserId) return undefined;

    const controller = createInactivityController({
      timeoutMs: INACTIVITY_TIME,
      onExpire: async () => {
        setCancelledBiometricInSession(false);
        try {
          await supabase?.auth.signOut();
        } catch (err) {
          console.error('Error al cerrar sesión por inactividad:', err);
        }
        showInactivityNotice().catch(() => undefined);
      }
    });

    const markActivity = () => {
      if (document.visibilityState === 'hidden') return;
      controller.recordActivity();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        controller.handlePauseOrBackground();
        supabase?.auth.stopAutoRefresh?.();
      } else if (document.visibilityState === 'visible') {
        controller.handleResumeOrForeground().then(expired => {
          if (!expired) {
            supabase?.auth.startAutoRefresh?.();
          }
        });
      }
    };

    const handleAndroidLifecycleEvent = event => {
      const isActive = event?.detail?.isActive;
      if (isActive === false) {
        controller.handlePauseOrBackground();
        supabase?.auth.stopAutoRefresh?.();
      } else if (isActive === true) {
        controller.handleResumeOrForeground().then(expired => {
          if (!expired) {
            supabase?.auth.startAutoRefresh?.();
          }
        });
      }
    };

    const handleWindowFocusOrShow = () => {
      controller.handleResumeOrForeground().then(expired => {
        if (!expired) {
          supabase?.auth.startAutoRefresh?.();
        }
      });
    };

    const handleWindowPauseOrHide = () => {
      controller.handlePauseOrBackground();
    };

    if (typeof window !== 'undefined') {
      window.__handleAndroidLifecycleChange = isActive => {
        handleAndroidLifecycleEvent({ detail: { isActive: Boolean(isActive) } });
      };
    }

    ACTIVITY_EVENTS.forEach(event => window.addEventListener(event, markActivity, ACTIVITY_LISTENER_OPTIONS));
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener(ANDROID_LIFECYCLE_EVENT, handleAndroidLifecycleEvent);
    window.addEventListener('focus', handleWindowFocusOrShow);
    window.addEventListener('pageshow', handleWindowFocusOrShow);
    window.addEventListener('pagehide', handleWindowPauseOrHide);
    window.addEventListener('beforeunload', handleWindowPauseOrHide);

    // Evaluar inmediatamente al montar por si el tiempo ya se agotó antes de hidratar
    controller.checkInactivity();
    const intervalId = setInterval(() => {
      controller.checkInactivity();
    }, INACTIVITY_CHECK_INTERVAL);

    return () => {
      ACTIVITY_EVENTS.forEach(event => window.removeEventListener(event, markActivity, ACTIVITY_LISTENER_OPTIONS));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(ANDROID_LIFECYCLE_EVENT, handleAndroidLifecycleEvent);
      window.removeEventListener('focus', handleWindowFocusOrShow);
      window.removeEventListener('pageshow', handleWindowFocusOrShow);
      window.removeEventListener('pagehide', handleWindowPauseOrHide);
      window.removeEventListener('beforeunload', handleWindowPauseOrHide);
      if (typeof window !== 'undefined' && window.__handleAndroidLifecycleChange) {
        delete window.__handleAndroidLifecycleChange;
      }
      clearInterval(intervalId);
    };
  }, [sessionUserId]);

  const signIn = async ({ role, identifier, password }) => {
    if (!supabase) return notConfiguredError();
    setAuthError('');
    const rawIdentifier = (identifier || '').trim();
    let email = rawIdentifier;

    if (!email.includes('@')) {
      // 1. Intentar resolver con la función unificada (docente, acudiente o admin)
      const { data: universalData, error: universalError } = await supabase.rpc('resolver_identificador_login', {
        login_identifier: email,
        login_role: role
      });

      if (!universalError && universalData?.[0]?.email) {
        email = universalData[0].email;
      } else if (role === 'guardian') {
        // Fallback a función de acudiente previa si la función universal aún no estuviera desplegada
        const { data: guardianData, error: guardianError } = await supabase.rpc('resolver_inicio_acudiente', { login_identifier: email });
        if (guardianError) return { error: guardianError };
        email = guardianData?.email || '';
      } else if (universalError) {
        return { error: universalError };
      }
    } else {
      // Si ingresó un correo personalizado, consultar también el resolvedor por si difiere del correo base en auth.users
      const { data: resolvedByEmail } = await supabase.rpc('resolver_identificador_login', {
        login_identifier: email,
        login_role: role
      });
      if (resolvedByEmail?.[0]?.email) {
        email = resolvedByEmail[0].email;
      }
    }
    if (!email) return { error: new Error('No encontramos una cuenta asociada a ese número de documento o correo.') };

    writeLastActivityTimestamp(Date.now());
    let result = await supabase.auth.signInWithPassword({ email, password });

    // Fallback: si el correo en public.perfiles se actualizó sin que la función RPC en BD haya sincronizado auth.users aún
    if (result.error) {
      try {
        const aliasMap = JSON.parse(localStorage.getItem('nataly_auth_email_aliases') || '{}');
        const fallbackAuthEmail =
          aliasMap[rawIdentifier.toLowerCase()] ||
          aliasMap[email.toLowerCase()] ||
          (rawIdentifier.includes('@') ? rawIdentifier.toLowerCase() : null);

        if (fallbackAuthEmail && fallbackAuthEmail.toLowerCase() !== email.toLowerCase()) {
          const retryResult = await supabase.auth.signInWithPassword({ email: fallbackAuthEmail, password });
          if (!retryResult.error) {
            result = retryResult;
          }
        }
      } catch {
        // Ignorar errores de lectura de alias local
      }
    }

    if (result.error) {
      clearLastActivityTimestamp();
      return result;
    }
    const roleResult = await getRoleProfile(result.data.user.id);
    if (roleResult.error || roleResult.data?.role !== role) {
      clearLastActivityTimestamp();
      await supabase.auth.signOut();
      return { error: new Error('El rol elegido no coincide con el perfil de la cuenta.') };
    }
    writeLastActivityTimestamp(Date.now());
    setCancelledBiometricInSession(false);
    return result;
  };

  // Marca en BD que el usuario ya cambió su contraseña temporal.
  const markPasswordUpdated = async (userId = null) => {
    const targetUserId = userId || session?.user?.id || profile?.id;
    setProfile(prev => prev ? { ...prev, must_change_password: false } : prev);

    // 1. Actualizar directamente en la tabla pública perfiles
    if (targetUserId) {
      const { error: directError } = await supabase
        .from('perfiles')
        .update({ must_change_password: false })
        .eq('id', targetUserId);
      if (directError) {
        console.warn('Fallo update directo en perfiles al marcar contraseña:', directError.message);
      }
    }

    // 2. Ejecutar RPC marcar_clave_actualizada
    const { error: rpcError } = await supabase.rpc('marcar_clave_actualizada');
    if (rpcError) {
      console.warn('Fallo RPC marcar_clave_actualizada:', rpcError.message);
    }
  };

  const completePasswordChange = async (newPassword) => {
    if (!supabase) return notConfiguredError();
    const targetUserId = session?.user?.id || profile?.id;

    // 1. Actualizar contraseña en el servicio de Auth
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) return { error: updateError };

    // 2. Marcar como actualizado en la base de datos
    await markPasswordUpdated(targetUserId);
    return { success: true };
  };

  const updatePassword = async (newPassword, currentPassword = null) => {
    if (!supabase) return notConfiguredError();

    if (currentPassword) {
      const email = session?.user?.email || profile?.email;
      if (!email) {
        return { error: new Error('No se pudo identificar la cuenta para validar la contraseña actual.') };
      }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword
      });

      if (verifyError) {
        return { error: new Error('La contraseña actual es incorrecta. Por favor verifícala e intenta de nuevo.') };
      }
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) return { error: updateError };

    if (profile?.must_change_password) {
      await markPasswordUpdated();
    }
    return { success: true };
  };

  const updateEmail = async (newEmail) => {
    if (!supabase) return notConfiguredError();
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { error: new Error('Por favor ingresa un correo electrónico válido.') };
    }

    const targetUserId = session?.user?.id || profile?.id;
    if (cleanEmail === profile?.email?.trim()?.toLowerCase()) {
      return { success: true, user: session?.user };
    }

    // Validar límite de 2 cambios de correo por hora por usuario
    const rateCheck = evaluateEmailChangeRateLimit({ userId: targetUserId });
    if (!rateCheck.allowed) {
      return { error: new Error(rateCheck.message) };
    }

    // 1. Intentar actualizar vía RPC SECURITY DEFINER (actualiza auth.users, auth.identities y public.perfiles
    // de forma atómica con límite de 2 cambios por hora y sin disparar envíos SMTP)
    const { error: rpcError } = await supabase.rpc('actualizar_correo_usuario', { p_email: cleanEmail });

    if (rpcError) {
      const rpcMsg = String(rpcError.message || '');
      const rpcMsgLower = rpcMsg.toLowerCase();
      if (rpcMsgLower.includes('2 veces por hora') || rpcMsgLower.includes('máximo de')) {
        return { error: new Error(rpcMsg) };
      }
      if (rpcMsgLower.includes('ya está registrado') || rpcMsgLower.includes('duplicate') || rpcError.code === '23505') {
        return { error: new Error('Este correo electrónico ya está registrado en otra cuenta.') };
      }

      // 2. Fallback directo en public.perfiles si la función RPC aún no ha sido ejecutada en Supabase
      const { error: profileError } = await supabase
        .from('perfiles')
        .update({ email: cleanEmail })
        .eq('id', session?.user?.id);

      if (profileError) {
        const profMsg = String(profileError.message || '').toLowerCase();
        if (profMsg.includes('duplicate') || profileError.code === '23505') {
          return { error: new Error('Este correo electrónico ya está registrado en otra cuenta.') };
        }
        return { error: new Error('No se pudo actualizar el correo electrónico. Intenta nuevamente.') };
      }

      // Preservar alias hacia el correo base de auth.users por si aún no se ha corrido la migración SQL
      try {
        const currentAuthEmail = session?.user?.email;
        if (currentAuthEmail) {
          const aliasMap = JSON.parse(localStorage.getItem('nataly_auth_email_aliases') || '{}');
          aliasMap[cleanEmail] = currentAuthEmail;
          if (profile?.document_number) {
            aliasMap[String(profile.document_number).trim().toLowerCase()] = currentAuthEmail;
          }
          localStorage.setItem('nataly_auth_email_aliases', JSON.stringify(aliasMap));
        }
      } catch {
        // Ignorar errores de almacenamiento local
      }
    }

    recordEmailChangeAttempt({ userId: targetUserId });
    setProfile(prev => prev ? { ...prev, email: cleanEmail } : prev);
    return { success: true, user: session?.user };
  };

  const updatePhone = async (newPhone) => {
    if (!supabase) return notConfiguredError();
    const cleanPhone = newPhone.trim();

    // 1. Intentar actualizar vía RPC
    const { error: rpcError } = await supabase.rpc('actualizar_telefono_usuario', { p_phone: cleanPhone });

    // 2. Fallback: intentar actualizar en la tabla de rol del usuario
    if (rpcError) {
      const table = roleTables[profile?.role];
      if (table && session?.user?.id) {
        const { error: directError } = await supabase
          .from(table)
          .update({ phone: cleanPhone })
          .eq('id', session.user.id);
        if (directError) return { error: directError };
      }
    }

    setProfile(prev => prev ? { ...prev, phone: cleanPhone } : prev);
    return { success: true };
  };

  const signOut = async () => {
    clearLastActivityTimestamp();
    setCancelledBiometricInSession(false);
    await deactivateCurrentPushDevice({ supabaseClient: supabase });
    return supabase?.auth.signOut();
  };

  return <AuthContext.Provider value={{ session, profile, role: profile?.role || null, isLoading, authError, isSupabaseConfigured, signIn, signOut, completePasswordChange, updatePassword, updateEmail, updatePhone, reloadProfile }}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
