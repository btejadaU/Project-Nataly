export const INACTIVITY_TIME = 5 * 60 * 1000; // 5 minutos
export const INACTIVITY_CHECK_INTERVAL = 15 * 1000; // 15 segundos
export const ACTIVITY_STORAGE_THROTTLE_MS = 5 * 1000; // 5 segundos entre escrituras continuas a disco
export const LAST_ACTIVITY_STORAGE_KEY = 'nataly_last_activity_at';
export const ANDROID_LIFECYCLE_EVENT = 'nataly:app-state-change';
export const EMAIL_CHANGE_MAX_PER_HOUR = 2;
export const EMAIL_CHANGE_WINDOW_MS = 60 * 60 * 1000; // 1 hora
export const EMAIL_CHANGE_STORAGE_PREFIX = 'nataly_email_changes_';

export function getEmailChangeHistoryKey(userId) {
  return `${EMAIL_CHANGE_STORAGE_PREFIX}${String(userId || 'default').trim()}`;
}

export function readEmailChangeTimestamps({
  userId,
  now = Date.now(),
  windowMs = EMAIL_CHANGE_WINDOW_MS,
  storage = globalThis?.localStorage
} = {}) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  try {
    const raw = storage.getItem(getEmailChangeHistoryKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(item => Number(item))
      .filter(ts => Number.isFinite(ts) && ts > 0 && now - ts < windowMs)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export function evaluateEmailChangeRateLimit({
  userId,
  now = Date.now(),
  maxChanges = EMAIL_CHANGE_MAX_PER_HOUR,
  windowMs = EMAIL_CHANGE_WINDOW_MS,
  storage = globalThis?.localStorage
} = {}) {
  const recent = readEmailChangeTimestamps({ userId, now, windowMs, storage });
  if (recent.length >= maxChanges) {
    const oldest = recent[0];
    const remainingMs = Math.max(0, windowMs - (now - oldest));
    const remainingMinutes = Math.max(1, Math.ceil(remainingMs / 60000));
    return {
      allowed: false,
      remainingMinutes,
      recentCount: recent.length,
      message: `Por seguridad, solo puedes cambiar tu correo electrónico un máximo de ${maxChanges} veces por hora. Intenta de nuevo en ${remainingMinutes} min.`
    };
  }

  return {
    allowed: true,
    remainingMinutes: 0,
    recentCount: recent.length,
    message: ''
  };
}

export function recordEmailChangeAttempt({
  userId,
  now = Date.now(),
  windowMs = EMAIL_CHANGE_WINDOW_MS,
  storage = globalThis?.localStorage
} = {}) {
  const recent = readEmailChangeTimestamps({ userId, now, windowMs, storage });
  const updated = [...recent, Math.floor(Number(now))];
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(getEmailChangeHistoryKey(userId), JSON.stringify(updated));
    } catch {
      // Ignorar si el almacenamiento local está restringido
    }
  }
  return updated;
}

export function readLastActivityTimestamp(storage = globalThis?.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(LAST_ACTIVITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLastActivityTimestamp(timestamp = Date.now(), storage = globalThis?.localStorage) {
  const numeric = Number(timestamp);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const normalized = Math.floor(numeric);
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(normalized));
    } catch {
      // Ignorar si el almacenamiento local está restringido
    }
  }
  return normalized;
}

export function clearLastActivityTimestamp(storage = globalThis?.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function isSessionExpiredByInactivity({
  lastActivity,
  now = Date.now(),
  timeoutMs = INACTIVITY_TIME
} = {}) {
  const numericLast = Number(lastActivity);
  const numericNow = Number(now);
  if (!Number.isFinite(numericLast) || numericLast <= 0) return false;
  if (!Number.isFinite(numericNow) || numericNow <= 0) return false;
  return numericNow - numericLast >= timeoutMs;
}

/**
 * Evalúa en el arranque en frío (p. ej. tras cerrar la app en Android y volver a abrirla)
 * si la sesión persistida en Supabase ya superó el tiempo máximo de inactividad.
 */
export function evaluateColdStartSession({
  storage = globalThis?.localStorage,
  now = Date.now(),
  timeoutMs = INACTIVITY_TIME
} = {}) {
  const savedLastActivity = readLastActivityTimestamp(storage);
  if (savedLastActivity === null) {
    const initialized = writeLastActivityTimestamp(now, storage);
    return { expired: false, lastActivity: initialized };
  }

  if (isSessionExpiredByInactivity({ lastActivity: savedLastActivity, now, timeoutMs })) {
    return { expired: true, lastActivity: savedLastActivity };
  }

  return { expired: false, lastActivity: savedLastActivity };
}

/**
 * Crea un controlador de inactividad unificado (primer plano + segundo plano + cierre de app).
 * No descuenta el tiempo en segundo plano: si transcurren >= timeoutMs ya sea con pantalla
 * encendida, minimizada, bloqueada o cerrada, expira la sesión.
 */
export function createInactivityController({
  storage = globalThis?.localStorage,
  timeoutMs = INACTIVITY_TIME,
  throttleMs = ACTIVITY_STORAGE_THROTTLE_MS,
  nowFn = () => Date.now(),
  onExpire = () => {}
} = {}) {
  const initialNow = nowFn();
  const saved = readLastActivityTimestamp(storage);
  let lastActivity = saved !== null ? saved : initialNow;
  let lastPersistedAt = saved !== null ? initialNow : 0;
  let isSigningOut = false;

  if (saved === null) {
    writeLastActivityTimestamp(lastActivity, storage);
    lastPersistedAt = initialNow;
  }

  const persistNow = (timestamp = lastActivity) => {
    writeLastActivityTimestamp(timestamp, storage);
    lastPersistedAt = nowFn();
  };

  const checkInactivity = async () => {
    if (isSigningOut) return false;
    const now = nowFn();
    const stored = readLastActivityTimestamp(storage);
    if (stored !== null && stored > lastActivity && !isSessionExpiredByInactivity({ lastActivity, now, timeoutMs })) {
      lastActivity = stored;
    }

    if (!isSessionExpiredByInactivity({ lastActivity, now, timeoutMs })) {
      return false;
    }

    isSigningOut = true;
    clearLastActivityTimestamp(storage);
    await onExpire();
    return true;
  };

  const recordActivity = () => {
    if (isSigningOut) return false;
    const now = nowFn();
    // Si ya expiró (ej. al tocar la pantalla tras volver de segundo plano prolongado),
    // NO reiniciar el contador: disparar el cierre de sesión inmediatamente.
    if (isSessionExpiredByInactivity({ lastActivity, now, timeoutMs })) {
      checkInactivity();
      return false;
    }

    lastActivity = now;
    if (now - lastPersistedAt >= throttleMs) {
      persistNow(lastActivity);
    }
    return true;
  };

  const handlePauseOrBackground = () => {
    if (isSigningOut) return;
    persistNow(lastActivity);
  };

  const handleResumeOrForeground = () => {
    if (isSigningOut) return Promise.resolve(false);
    return checkInactivity();
  };

  return {
    getLastActivity: () => lastActivity,
    isSigningOut: () => isSigningOut,
    recordActivity,
    checkInactivity,
    handlePauseOrBackground,
    handleResumeOrForeground,
    persistNow
  };
}

