import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BIOMETRIC_OPTOUT_KEY,
  BIOMETRIC_SESSION_CANCELLED_KEY,
  hasDeclinedBiometricPrompt,
  setDeclinedBiometricPrompt,
  hasCancelledBiometricInSession,
  setCancelledBiometricInSession,
  shouldAutoOpenBiometricPrompt,
  shouldOfferBiometricEnrollment,
  setPendingBiometricCredentials,
  consumePendingBiometricCredentials,
  clearPendingBiometricCredentials
} from '../src/services/biometricAuth.js';
import {
  shouldPromptNotificationPermissionForRole,
  getNotificationPromptKey,
  hasPromptedNotificationPermission,
  markNotificationPermissionPrompted
} from '../src/services/mobileNotifications.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear()
  };
}

describe('Android Hybrid Biometrics & Notification Permissions Engine', () => {
  it('1. Notification permissions: allows only teacher and guardian roles, excluding admin', () => {
    assert.equal(shouldPromptNotificationPermissionForRole('teacher'), true);
    assert.equal(shouldPromptNotificationPermissionForRole('guardian'), true);
    assert.equal(shouldPromptNotificationPermissionForRole('admin'), false);
    assert.equal(shouldPromptNotificationPermissionForRole(null), false);
    assert.equal(shouldPromptNotificationPermissionForRole(''), false);
  });

  it('2. Notification permissions: tracks first-time prompt status per user in storage', () => {
    const storage = createMockStorage();
    const userId = 'guardian-uuid-101';

    assert.equal(getNotificationPromptKey(userId), 'nataly_notif_prompted_guardian-uuid-101');
    assert.equal(hasPromptedNotificationPermission(userId, storage), false);

    markNotificationPermissionPrompted(userId, storage);
    assert.equal(hasPromptedNotificationPermission(userId, storage), true);
    // Otro usuario en el mismo dispositivo aún no ha sido consultado
    assert.equal(hasPromptedNotificationPermission('teacher-uuid-202', storage), false);
  });

  it('3. Biometric auto-open: opens automatically when credentials exist and stops if cancelled in session', () => {
    const sessionStore = createMockStorage();
    const activeBioStatus = {
      isNative: true,
      available: true,
      hasCredentials: true,
      savedRole: 'guardian',
      savedIdentifier: '1020304050'
    };

    // Debe abrirse automáticamente al iniciar la pantalla de Login
    assert.equal(shouldAutoOpenBiometricPrompt(activeBioStatus, sessionStore), true);

    // Si el usuario pulsa "Usar contraseña" o cancela, se registra en la sesión para no ciclar
    setCancelledBiometricInSession(true, sessionStore);
    assert.equal(hasCancelledBiometricInSession(sessionStore), true);
    assert.equal(sessionStore.getItem(BIOMETRIC_SESSION_CANCELLED_KEY), 'true');
    assert.equal(shouldAutoOpenBiometricPrompt(activeBioStatus, sessionStore), false);

    // Al autenticarse o restablecer, vuelve a estar habilitado
    setCancelledBiometricInSession(false, sessionStore);
    assert.equal(shouldAutoOpenBiometricPrompt(activeBioStatus, sessionStore), true);
  });

  it('4. Biometric first-time enrollment: offers activation only when hardware is available, no credentials saved, and not declined', () => {
    const localStore = createMockStorage();
    const freshAndroidStatus = {
      isNative: true,
      available: true,
      hasCredentials: false
    };

    assert.equal(shouldOfferBiometricEnrollment(freshAndroidStatus, localStore), true);

    // Si el usuario elige "Ahora no", se guarda opt-out y no vuelve a insistir en login
    setDeclinedBiometricPrompt(true, localStore);
    assert.equal(hasDeclinedBiometricPrompt(localStore), true);
    assert.equal(localStore.getItem(BIOMETRIC_OPTOUT_KEY), 'true');
    assert.equal(shouldOfferBiometricEnrollment(freshAndroidStatus, localStore), false);

    // Si ya tiene credenciales guardadas, no ofrece inscripción nueva
    setDeclinedBiometricPrompt(false, localStore);
    assert.equal(
      shouldOfferBiometricEnrollment({ ...freshAndroidStatus, hasCredentials: true }, localStore),
      false
    );
  });

  it('5. Temporary password safety (must_change_password): discards temporary credentials and only enrolls definitive password', () => {
    clearPendingBiometricCredentials();

    // Paso 1: LoginPage encola las credenciales ingresadas
    setPendingBiometricCredentials({
      role: 'teacher',
      identifier: '10987654',
      password: '10987654_temp'
    });

    // Paso 2: Si el usuario es nuevo y entra a FirstTimePasswordModal, se descarta la clave temporal
    clearPendingBiometricCredentials();
    assert.equal(consumePendingBiometricCredentials(), null);

    // Caso normal (sin cambio forzoso de clave): AppContext consume una única vez las credenciales válidas
    setPendingBiometricCredentials({
      role: 'guardian',
      identifier: 'acudiente@colegio.com',
      password: 'MiClaveDefinitiva2026'
    });
    const consumed = consumePendingBiometricCredentials();
    assert.deepEqual(consumed, {
      role: 'guardian',
      identifier: 'acudiente@colegio.com',
      password: 'MiClaveDefinitiva2026'
    });
    // Segunda lectura devuelve null para evitar dobles diálogos
    assert.equal(consumePendingBiometricCredentials(), null);
  });

  it('6. Security Modal UI: includes interactive biometric switch for Android and Exclusivo de la App badge for Web', () => {
    const modalSource = fs.readFileSync(
      path.resolve('src/components/profile/UserProfileSettingsModal.jsx'),
      'utf8'
    );

    assert.ok(
      modalSource.includes('role="switch"'),
      'UserProfileSettingsModal debe incluir el interruptor switch interactivo para Android'
    );
    assert.ok(
      modalSource.includes('Exclusivo de la App'),
      'UserProfileSettingsModal debe mostrar el badge "Exclusivo de la App" cuando se abre en navegador web'
    );
    assert.ok(
      modalSource.includes('Inicio con Huella Dactilar'),
      'UserProfileSettingsModal debe mostrar el título "Inicio con Huella Dactilar" en la pestaña de Seguridad'
    );
  });

  it('7. Capacitor Java Reflection Safety: all native plugins are standalone public classes with public constructors', () => {
    const javaDir = path.resolve('android/app/src/main/java/com/example/app');
    const biometricJava = fs.readFileSync(path.join(javaDir, 'NativeBiometricPlugin.java'), 'utf8');
    const notificationJava = fs.readFileSync(path.join(javaDir, 'NativeNotificationPlugin.java'), 'utf8');
    const installerJava = fs.readFileSync(path.join(javaDir, 'NativeInstallerPlugin.java'), 'utf8');
    const mainActivityJava = fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8');

    assert.ok(biometricJava.includes('public class NativeBiometricPlugin extends Plugin'));
    assert.ok(biometricJava.includes('public NativeBiometricPlugin()'));

    assert.ok(notificationJava.includes('public class NativeNotificationPlugin extends Plugin'));
    assert.ok(notificationJava.includes('public NativeNotificationPlugin()'));

    assert.ok(installerJava.includes('public class NativeInstallerPlugin extends Plugin'));
    assert.ok(installerJava.includes('public NativeInstallerPlugin()'));

    assert.ok(mainActivityJava.includes('registerPlugin(NativeNotificationPlugin.class)'));
    assert.ok(mainActivityJava.includes('registerPlugin(NativeBiometricPlugin.class)'));
  });
});

