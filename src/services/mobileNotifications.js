import { Capacitor, registerPlugin } from '@capacitor/core';

const NativeNotification = registerPlugin('NativeNotification');

export const SHOWN_OS_NOTIFICATIONS_KEY = 'nataly_shown_os_notification_ids';
export const NOTIFICATION_PROMPT_KEY_PREFIX = 'nataly_notif_prompted_';
export const SAVED_FCM_TOKEN_KEY = 'nataly_fcm_push_token';
export const PENDING_PUSH_DEEPLINK_KEY = 'nataly_pending_push_deeplink';

let permissionRequestedInSession = false;
let pushModulePromise = null;
const attachedPushPlugins = new WeakSet();
const livePushContext = {
  role: null,
  supabaseClient: null,
  onForegroundNotification: null,
  onNotificationTap: null,
  showNotificationFn: null,
  storage: null,
};

function getPushNotificationsModule() {
  if (!pushModulePromise) {
    pushModulePromise = import('@capacitor/push-notifications');
  }
  return pushModulePromise;
}

export function shouldPromptNotificationPermissionForRole(role) {
  return role === 'teacher' || role === 'guardian';
}

export function getNotificationPromptKey(userId = 'device') {
  const cleanId = String(userId || 'device').trim() || 'device';
  return `${NOTIFICATION_PROMPT_KEY_PREFIX}${cleanId}`;
}

export function hasPromptedNotificationPermission(userId = 'device', storage = globalThis?.localStorage) {
  try {
    return storage?.getItem(getNotificationPromptKey(userId)) === 'true';
  } catch {
    return false;
  }
}

export function markNotificationPermissionPrompted(userId = 'device', storage = globalThis?.localStorage) {
  try {
    storage?.setItem(getNotificationPromptKey(userId), 'true');
  } catch {
    // ignorar errores de almacenamiento
  }
}

function getShownIds(storage = globalThis?.localStorage) {
  try {
    const raw = storage?.getItem(SHOWN_OS_NOTIFICATIONS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveShownIds(idsSet, storage = globalThis?.localStorage) {
  try {
    // Mantener máximo los últimos 300 IDs para no inflar localStorage
    const list = Array.from(idsSet).slice(-300);
    storage?.setItem(SHOWN_OS_NOTIFICATIONS_KEY, JSON.stringify(list));
  } catch {
    // ignorar errores de almacenamiento
  }
}

function markNotificationIdAsShown(notifId, storage = globalThis?.localStorage) {
  if (!notifId) return false;
  const key = String(notifId);
  const shown = getShownIds(storage);
  if (shown.has(key)) return false;
  shown.add(key);
  saveShownIds(shown, storage);
  return true;
}

/**
 * Normaliza los datos recibidos en un payload FCM hacia el formato de alerta
 * consumido por triggerDeepLink en AppContext.
 */
export function extractDeepLinkAlertFromPushData(data = {}) {
  if (!data || typeof data !== 'object') return null;

  const id = String(data.notificationId || data.id || '').trim();
  const title = String(data.title || '').trim();
  const message = String(data.message || data.body || '').trim();
  const studentId = String(data.studentId || data.student_id || '').trim() || null;
  const taskId = String(data.assignmentId || data.assignment_id || data.taskId || '').trim() || null;
  const referenciaId = String(data.referenciaId || data.referencia_id || '').trim() || null;
  const tipo = String(data.tipo || '').trim() || null;
  const createdAt = String(data.createdAt || data.created_at || '').trim() || null;

  if (!id && !title && !message && !studentId && !taskId) {
    return null;
  }

  return {
    id: id || `push-${Date.now()}`,
    title: title || 'Notificación escolar',
    message,
    studentId,
    student_id: studentId,
    taskId,
    assignment_id: taskId,
    referencia_id: referenciaId,
    tipo,
    createdAt,
    read: false,
  };
}

export function storePendingPushDeepLink(alert, storage = globalThis?.sessionStorage) {
  if (!alert || !storage) return;
  try {
    storage.setItem(PENDING_PUSH_DEEPLINK_KEY, JSON.stringify(alert));
  } catch {
    // ignorar errores de almacenamiento
  }
}

export function consumePendingPushDeepLink(storage = globalThis?.sessionStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_PUSH_DEEPLINK_KEY);
    if (!raw) return null;
    storage.removeItem(PENDING_PUSH_DEEPLINK_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Registra o reasigna el token FCM en Supabase para el usuario autenticado actual.
 */
export async function syncPushTokenWithSupabase({ token, role, supabaseClient, platform = 'android' } = {}) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken || !shouldPromptNotificationPermissionForRole(role) || !supabaseClient) {
    return { synced: false, reason: 'invalid_input' };
  }

  try {
    const { error } = await supabaseClient.rpc('registrar_dispositivo_push', {
      p_token: cleanToken,
      p_role: role,
      p_platform: platform,
    });
    if (error) {
      console.warn('No se pudo sincronizar el token push en Supabase:', error.message);
      return { synced: false, error };
    }
    return { synced: true };
  } catch (err) {
    console.warn('Error sincronizando token push:', err);
    return { synced: false, error: err };
  }
}

/**
 * Desactiva el token FCM del dispositivo actual en Supabase (solo en logout explícito).
 */
export async function deactivateCurrentPushDevice({
  supabaseClient,
  storage = globalThis?.localStorage,
} = {}) {
  try {
    const token = String(storage?.getItem(SAVED_FCM_TOKEN_KEY) || '').trim();
    if (!token || !supabaseClient) {
      return { deactivated: false, reason: 'missing_token_or_client' };
    }
    const { error } = await supabaseClient.rpc('desactivar_dispositivo_push', {
      p_token: token,
    });
    if (error) {
      console.warn('No se pudo desactivar el dispositivo push:', error.message);
      return { deactivated: false, error };
    }
    return { deactivated: true };
  } catch (err) {
    console.warn('Error al desactivar dispositivo push:', err);
    return { deactivated: false, error: err };
  }
}

/**
 * Consulta si google-services.json fue compilado dentro del APK Android.
 */
export async function checkPushConfigured() {
  if (!Capacitor.isNativePlatform()) {
    return { configured: false };
  }
  try {
    if (typeof NativeNotification.isPushConfigured === 'function') {
      const res = await NativeNotification.isPushConfigured();
      return { configured: Boolean(res?.configured) };
    }
  } catch {
    // ignorar si el plugin aún no expone el método
  }
  return { configured: false };
}

/**
 * Abre la pantalla de ajustes de notificaciones del sistema Android para esta aplicación.
 */
export async function openNotificationSettings() {
  if (Capacitor.isNativePlatform()) {
    try {
      if (typeof NativeNotification.openSettings === 'function') {
        await NativeNotification.openSettings();
        return true;
      }
    } catch (err) {
      console.warn('No se pudieron abrir los ajustes de notificación:', err);
    }
  }
  return false;
}

/**
 * Consulta el estado actual del permiso de notificaciones en Android (13+ y 12-).
 */
export async function checkMobileNotificationPermission() {
  try {
    if (Capacitor.isNativePlatform()) {
      if (typeof NativeNotification.checkPermission === 'function') {
        const res = await NativeNotification.checkPermission();
        return {
          granted: Boolean(res?.granted),
          requiresRuntimePermission: res?.requiresRuntimePermission !== false,
        };
      }
      return { granted: false, requiresRuntimePermission: true };
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return {
        granted: Notification.permission === 'granted',
        requiresRuntimePermission: Notification.permission === 'default',
      };
    }
  } catch {
    // fallback seguro
  }
  return { granted: false, requiresRuntimePermission: true };
}

/**
 * Solicita permisos de notificación en el primer inicio de sesión en Android
 * (exclusivamente para Docentes y Acudientes).
 * En Android 12 e inferiores las notificaciones vienen activadas por defecto al instalar.
 */
export async function requestMobileNotificationPermission({
  role,
  userId = 'device',
  onShowContextModal,
} = {}) {
  if (role && !shouldPromptNotificationPermissionForRole(role)) {
    return { skipped: true, reason: 'role_excluded' };
  }

  try {
    if (Capacitor.isNativePlatform()) {
      const status = await checkMobileNotificationPermission();

      // En Android 12 o anterior, el sistema operativo otorga el permiso al instalar
      if (!status.requiresRuntimePermission) {
        markNotificationPermissionPrompted(userId);
        await NativeNotification.requestPermission();
        return { granted: status.granted, requiresRuntimePermission: false };
      }

      if (status.granted) {
        markNotificationPermissionPrompted(userId);
        return { granted: true, alreadyGranted: true };
      }

      const alreadyPrompted = hasPromptedNotificationPermission(userId);
      if (!alreadyPrompted) {
        if (typeof onShowContextModal === 'function') {
          await onShowContextModal();
        }
        const permRes = await NativeNotification.requestPermission();
        markNotificationPermissionPrompted(userId);
        permissionRequestedInSession = true;
        return { granted: Boolean(permRes?.granted), requested: true };
      }

      if (!permissionRequestedInSession) {
        permissionRequestedInSession = true;
        const permRes = await NativeNotification.requestPermission();
        return { granted: Boolean(permRes?.granted), alreadyPrompted: true };
      }
      return { granted: false, alreadyPrompted: true };
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      if (!permissionRequestedInSession) {
        permissionRequestedInSession = true;
        await Notification.requestPermission();
      }
    }
  } catch (err) {
    console.warn('No se pudo solicitar permiso de notificaciones:', err);
  }
  return { granted: false };
}

/**
 * Inicializa el registro FCM y listeners de notificaciones push en segundo plano / primer plano.
 * Protegido ante ausencia de google-services.json y con deduplicación frente a Supabase Realtime.
 */
export async function initializePushNotifications({
  role,
  supabaseClient,
  onForegroundNotification,
  onNotificationTap,
  deps = {},
} = {}) {
  if (!shouldPromptNotificationPermissionForRole(role)) {
    return { registered: false, reason: 'role_excluded' };
  }

  const isNative = deps.isNative !== undefined ? Boolean(deps.isNative) : Capacitor.isNativePlatform();
  if (!isNative) {
    return { registered: false, reason: 'not_native' };
  }

  const storage = deps.storage || globalThis?.localStorage;
  const sessionStore = deps.sessionStorage || globalThis?.sessionStorage;

  const checkConfiguredFn = deps.isPushConfiguredFn || checkPushConfigured;
  const configStatus = await checkConfiguredFn();
  if (!configStatus?.configured) {
    return { registered: false, reason: 'fcm_not_configured' };
  }

  const checkPermFn = deps.checkPermissionFn || checkMobileNotificationPermission;
  const permStatus = await checkPermFn();
  if (!permStatus?.granted) {
    return { registered: false, reason: 'permission_denied' };
  }

  livePushContext.role = role;
  livePushContext.supabaseClient = supabaseClient;
  livePushContext.onForegroundNotification = onForegroundNotification || null;
  livePushContext.onNotificationTap = onNotificationTap || null;
  livePushContext.storage = storage;
  livePushContext.showNotificationFn =
    deps.showNotificationFn ||
    ((payload) => NativeNotification.showNotification(payload));

  try {
    const pushPlugin = deps.pushPlugin || (await getPushNotificationsModule())?.PushNotifications;
    if (!pushPlugin) {
      return { registered: false, reason: 'plugin_unavailable' };
    }

    if (!attachedPushPlugins.has(pushPlugin)) {
      attachedPushPlugins.add(pushPlugin);

      await pushPlugin.addListener('registration', async (tokenObj) => {
        const tokenValue = String(tokenObj?.value || '').trim();
        if (!tokenValue) return;
        try {
          livePushContext.storage?.setItem(SAVED_FCM_TOKEN_KEY, tokenValue);
        } catch {
          // ignorar
        }
        await syncPushTokenWithSupabase({
          token: tokenValue,
          role: livePushContext.role,
          supabaseClient: livePushContext.supabaseClient,
        });
      });

      await pushPlugin.addListener('registrationError', (err) => {
        console.warn('Error registrando dispositivo en FCM:', err);
      });

      await pushPlugin.addListener('pushNotificationReceived', async (notification) => {
        const data = notification?.data || {};
        const notifKey = String(data.notificationId || notification?.id || '').trim();
        const shouldShow = notifKey ? markNotificationIdAsShown(notifKey, livePushContext.storage) : true;

        if (shouldShow && typeof livePushContext.showNotificationFn === 'function') {
          try {
            await livePushContext.showNotificationFn({
              id: notifKey || String(Date.now()),
              title: notification?.title || data.title || 'Project Nataly',
              body: notification?.body || data.message || 'Tienes una nueva notificación escolar.',
            });
          } catch (err) {
            console.warn('Error mostrando push recibido en primer plano:', err);
          }
        }

        if (typeof livePushContext.onForegroundNotification === 'function') {
          livePushContext.onForegroundNotification(notification);
        }
      });

      await pushPlugin.addListener('pushNotificationActionPerformed', (action) => {
        const notification = action?.notification || {};
        const data = notification.data || {};
        const notifKey = String(data.notificationId || notification.id || '').trim();
        if (notifKey) {
          markNotificationIdAsShown(notifKey, livePushContext.storage);
        }

        const alert = extractDeepLinkAlertFromPushData({
          ...data,
          title: data.title || notification.title,
          message: data.message || notification.body,
        });

        if (alert) {
          if (typeof livePushContext.onNotificationTap === 'function') {
            livePushContext.onNotificationTap(alert);
          } else {
            storePendingPushDeepLink(alert, sessionStore);
          }
        }
      });
    }

    await pushPlugin.register();

    const cachedToken = String(storage?.getItem(SAVED_FCM_TOKEN_KEY) || '').trim();
    if (cachedToken) {
      await syncPushTokenWithSupabase({
        token: cachedToken,
        role,
        supabaseClient,
      });
    }

    return { registered: true };
  } catch (err) {
    console.warn('No se pudieron inicializar las notificaciones push FCM:', err);
    return { registered: false, reason: 'registration_error', error: err };
  }
}

/**
 * Sincroniza la lista inicial de alertas al abrir la app para no disparar como "nuevas"
 * notificaciones antiguas que ya estaban en la base de datos antes de iniciar sesión.
 */
export function seedExistingAlertsAsShown(alerts = []) {
  if (!Array.isArray(alerts) || alerts.length === 0) return;
  const shown = getShownIds();
  let changed = false;

  for (const alert of alerts) {
    if (alert?.id) {
      const key = String(alert.id);
      if (!shown.has(key)) {
        shown.add(key);
        changed = true;
      }
    }
  }

  if (changed) {
    saveShownIds(shown);
  }
}

/**
 * Dispara notificaciones del sistema operativo (Android / Web) únicamente para alertas
 * nuevas, no leídas y pertinentes al usuario actual.
 */
export async function dispatchNewMobileNotifications({
  alerts = [],
  role,
  profileId,
  studentIds = [],
}) {
  if (!shouldPromptNotificationPermissionForRole(role) || !Array.isArray(alerts) || alerts.length === 0) {
    return;
  }

  const shown = getShownIds();
  const studentIdSet = new Set((studentIds || []).map(String));
  let updatedShown = false;

  for (const alert of alerts) {
    if (!alert?.id || alert.read) continue;

    const alertKey = String(alert.id);
    if (shown.has(alertKey)) continue;

    // Filtrar relevancia según el rol autenticado
    if (role === 'teacher') {
      // El docente no recibe las alertas virtuales de "Nueva Tarea" dirigidas a los acudientes
      if (alert.isVirtual) continue;
      if (alert.recipientId && profileId && String(alert.recipientId) !== String(profileId)) {
        continue;
      }
    } else if (role === 'guardian') {
      if (alert.recipientId && profileId && String(alert.recipientId) !== String(profileId)) {
        continue;
      }
      if (alert.studentId && studentIdSet.size > 0 && !studentIdSet.has(String(alert.studentId))) {
        continue;
      }
    }

    shown.add(alertKey);
    updatedShown = true;

    const title = alert.title || 'Project Nataly';
    const body = alert.message || 'Tienes una nueva notificación escolar.';

    try {
      if (Capacitor.isNativePlatform()) {
        await NativeNotification.showNotification({
          id: alertKey,
          title,
          body,
        });
      } else if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/logo.png' });
      }
    } catch (err) {
      console.warn('Error mostrando notificación en el dispositivo:', err);
    }
  }

  if (updatedShown) {
    saveShownIds(shown);
  }
}
