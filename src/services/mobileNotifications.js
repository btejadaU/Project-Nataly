import { Capacitor, registerPlugin } from '@capacitor/core';

const NativeNotification = registerPlugin('NativeNotification');

export const SHOWN_OS_NOTIFICATIONS_KEY = 'nataly_shown_os_notification_ids';
export const NOTIFICATION_PROMPT_KEY_PREFIX = 'nataly_notif_prompted_';

let permissionRequestedInSession = false;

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

function getShownIds() {
  try {
    const raw = localStorage.getItem(SHOWN_OS_NOTIFICATIONS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveShownIds(idsSet) {
  try {
    // Mantener máximo los últimos 300 IDs para no inflar localStorage
    const list = Array.from(idsSet).slice(-300);
    localStorage.setItem(SHOWN_OS_NOTIFICATIONS_KEY, JSON.stringify(list));
  } catch {
    // ignorar errores de almacenamiento
  }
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
