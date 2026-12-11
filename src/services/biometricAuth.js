import { Capacitor, registerPlugin } from '@capacitor/core';

const NativeBiometric = registerPlugin('NativeBiometric');

export const BIOMETRIC_OPTOUT_KEY = 'nataly_biometric_optout';
export const BIOMETRIC_SESSION_CANCELLED_KEY = 'nataly_bio_cancelled_session';

// Cola efímera en memoria para preservar las credenciales ingresadas en LoginPage
// cuando la sesión se establece y el componente se desmonta hacia el Dashboard o cambio de clave.
let pendingBiometricCredentials = null;

export function isNativeAndroidPlatform() {
  try {
    return Boolean(Capacitor.isNativePlatform());
  } catch {
    return false;
  }
}

/**
 * Consulta si el dispositivo soporta biometría (huella/rostro) y si existen
 * credenciales cifradas guardadas en el Android Keystore.
 */
export async function checkBiometricStatus() {
  const isNative = isNativeAndroidPlatform();
  if (!isNative) {
    return {
      isNative: false,
      available: false,
      hasCredentials: false,
      hasHardware: false,
      isEnrolled: false,
      statusReason: 'web',
      savedRole: '',
      savedIdentifier: '',
    };
  }

  try {
    const res = await NativeBiometric.isAvailable();
    return {
      isNative: true,
      available: Boolean(res?.available),
      hasCredentials: Boolean(res?.hasCredentials),
      hasHardware: res?.hasHardware !== false,
      isEnrolled: res?.isEnrolled !== false,
      authCode: res?.authCode ?? null,
      statusReason: res?.statusReason || (res?.available ? 'ready' : 'unavailable'),
      savedRole: res?.savedRole || '',
      savedIdentifier: res?.savedIdentifier || '',
    };
  } catch (err) {
    console.warn('Error consultando estado biométrico:', err);
    return {
      isNative: true,
      available: false,
      hasCredentials: false,
      hasHardware: false,
      isEnrolled: false,
      authCode: -1,
      statusReason: 'error',
      errorMessage: err?.message || String(err),
      savedRole: '',
      savedIdentifier: '',
    };
  }
}

/**
 * Abre la pantalla nativa de configuración/registro de huella dactilar de Android.
 */
export async function openBiometricSettings() {
  if (!isNativeAndroidPlatform()) return false;
  try {
    if (typeof NativeBiometric.openBiometricSettings === 'function') {
      await NativeBiometric.openBiometricSettings();
      return true;
    }
  } catch (err) {
    console.warn('No se pudo abrir la configuración biométrica:', err);
  }
  return false;
}

/**
 * Guarda de forma cifrada (AES-256-GCM en Android Keystore) el rol, identificador y clave.
 */
export async function saveBiometricCredentials({ role, identifier, password }) {
  if (!isNativeAndroidPlatform()) return false;
  const cleanRole = String(role || '').trim();
  const cleanIdentifier = String(identifier || '').trim();
  const cleanPassword = String(password || '');
  if (!cleanRole || !cleanIdentifier || !cleanPassword) return false;

  try {
    await NativeBiometric.saveCredentials({
      role: cleanRole,
      identifier: cleanIdentifier,
      password: cleanPassword,
    });
    setDeclinedBiometricPrompt(false);
    setCancelledBiometricInSession(false);
    return true;
  } catch (err) {
    console.warn('No se pudieron guardar las credenciales biométricas:', err);
    return false;
  }
}

/**
 * Elimina las credenciales biométricas guardadas del dispositivo.
 */
export async function clearBiometricCredentials() {
  if (!isNativeAndroidPlatform()) return;
  try {
    await NativeBiometric.clearCredentials();
  } catch (err) {
    console.warn('Error limpiando credenciales biométricas:', err);
  }
}

/**
 * Muestra el diálogo nativo de Android (BiometricPrompt) para huella o rostro
 * y retorna las credenciales descifradas si la verificación es exitosa.
 */
export async function authenticateWithBiometrics({
  title = 'Ingresar a Project Nataly',
  subtitle = 'Pon tu huella dactilar para iniciar sesión',
} = {}) {
  if (!isNativeAndroidPlatform()) {
    throw new Error('Autenticación biométrica disponible solo en la app Android.');
  }

  const credentials = await NativeBiometric.authenticateAndGetCredentials({
    title,
    subtitle,
  });
  return credentials;
}

/**
 * Solicita verificación biométrica real del propietario del dispositivo sin exponer credenciales.
 */
export async function verifyBiometricIdentity({
  title = 'Confirmar huella dactilar',
  subtitle = 'Verifica tu huella para activar el ingreso biométrico',
  negativeButtonText = 'Cancelar',
} = {}) {
  if (!isNativeAndroidPlatform()) {
    return {
      verified: false,
      cancelled: false,
      lockedOut: false,
      reason: 'not_native',
    };
  }

  try {
    const res = await NativeBiometric.verifyIdentity({
      title,
      subtitle,
      negativeButtonText,
    });
    if (res?.verified) {
      return {
        verified: true,
        cancelled: false,
        lockedOut: false,
      };
    }
    return {
      verified: false,
      cancelled: false,
      lockedOut: false,
      reason: 'verification_failed',
    };
  } catch (err) {
    const code = String(err?.code ?? '');
    const message = String(err?.message || err || '');
    const cancelled = code === '10' || code === '13' || /cancel|negative/i.test(message);
    const lockedOut =
      code === '7' || code === '9' || /lock|demasiados intentos|too many attempts/i.test(message);
    return {
      verified: false,
      cancelled,
      lockedOut,
      code,
      message,
    };
  }
}

/**
 * Verifica primero la identidad biométrica del propietario y solo entonces
 * guarda las credenciales cifradas en Android Keystore.
 */
export async function verifyAndSaveBiometricCredentials(credentials, promptOptions = {}, deps = {}) {
  const cleanRole = String(credentials?.role || '').trim();
  const cleanIdentifier = String(credentials?.identifier || '').trim();
  const cleanPassword = String(credentials?.password || '');

  if (!cleanRole || !cleanIdentifier || !cleanPassword) {
    return {
      activated: false,
      verified: false,
      cancelled: false,
      lockedOut: false,
      reason: 'invalid_credentials',
    };
  }

  const verifyFn = deps.verifyFn || verifyBiometricIdentity;
  const saveFn = deps.saveFn || saveBiometricCredentials;

  const verification = await verifyFn(promptOptions);
  if (!verification?.verified) {
    return {
      activated: false,
      verified: false,
      cancelled: Boolean(verification?.cancelled),
      lockedOut: Boolean(verification?.lockedOut),
      reason: verification?.cancelled ? 'cancelled' : 'verification_failed',
      message: verification?.message || '',
    };
  }

  const saved = await saveFn({
    role: cleanRole,
    identifier: cleanIdentifier,
    password: cleanPassword,
  });

  if (saved) {
    return {
      activated: true,
      verified: true,
      cancelled: false,
      lockedOut: false,
    };
  }

  return {
    activated: false,
    verified: true,
    cancelled: false,
    lockedOut: false,
    reason: 'save_failed',
  };
}

export function hasDeclinedBiometricPrompt(storage = globalThis?.localStorage) {
  try {
    return storage?.getItem(BIOMETRIC_OPTOUT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setDeclinedBiometricPrompt(declined = true, storage = globalThis?.localStorage) {
  try {
    if (declined) {
      storage?.setItem(BIOMETRIC_OPTOUT_KEY, 'true');
    } else {
      storage?.removeItem(BIOMETRIC_OPTOUT_KEY);
    }
  } catch {
    // ignorar
  }
}

export function hasCancelledBiometricInSession(storage = globalThis?.sessionStorage) {
  try {
    return storage?.getItem(BIOMETRIC_SESSION_CANCELLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setCancelledBiometricInSession(cancelled = true, storage = globalThis?.sessionStorage) {
  try {
    if (cancelled) {
      storage?.setItem(BIOMETRIC_SESSION_CANCELLED_KEY, 'true');
    } else {
      storage?.removeItem(BIOMETRIC_SESSION_CANCELLED_KEY);
    }
  } catch {
    // ignorar
  }
}

/**
 * Determina si el diálogo de huella debe desplegarse automáticamente al abrir el Login.
 */
export function shouldAutoOpenBiometricPrompt(biometricStatus, sessionStore = globalThis?.sessionStorage) {
  return Boolean(
    biometricStatus?.available &&
    biometricStatus?.hasCredentials &&
    !hasCancelledBiometricInSession(sessionStore)
  );
}

/**
 * Determina si se debe preguntar al usuario si desea activar la huella en su primer inicio.
 */
export function shouldOfferBiometricEnrollment(biometricStatus, localStore = globalThis?.localStorage) {
  return Boolean(
    biometricStatus?.available &&
    !biometricStatus?.hasCredentials &&
    !hasDeclinedBiometricPrompt(localStore)
  );
}

/**
 * Almacena temporalmente en memoria las credenciales recién validadas en el login
 * para ofrecer el registro de huella una vez cargada la sesión definitiva (y nunca
 * si la contraseña era temporal con must_change_password = true).
 */
export function setPendingBiometricCredentials({ role, identifier, password }) {
  if (!role || !identifier || !password) {
    pendingBiometricCredentials = null;
    return;
  }
  pendingBiometricCredentials = {
    role: String(role).trim(),
    identifier: String(identifier).trim(),
    password: String(password),
  };
}

export function consumePendingBiometricCredentials() {
  const creds = pendingBiometricCredentials;
  pendingBiometricCredentials = null;
  return creds;
}

export function clearPendingBiometricCredentials() {
  pendingBiometricCredentials = null;
}
