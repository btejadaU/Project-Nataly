import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANDROID_LIFECYCLE_EVENT,
  INACTIVITY_TIME,
  LAST_ACTIVITY_STORAGE_KEY,
  clearLastActivityTimestamp,
  createInactivityController,
  evaluateColdStartSession,
  evaluateEmailChangeRateLimit,
  isSessionExpiredByInactivity,
  readLastActivityTimestamp,
  recordEmailChangeAttempt,
  writeLastActivityTimestamp
} from '../src/utils/sessionInactivity.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear()
  };
}

describe('Unified Android & Web Session Inactivity Engine (5-minute policy)', () => {
  it('1. Storage helpers read, write, and clear the last activity timestamp accurately', () => {
    const storage = createMockStorage();
    assert.equal(readLastActivityTimestamp(storage), null);

    const written = writeLastActivityTimestamp(1700000000123.9, storage);
    assert.equal(written, 1700000000123);
    assert.equal(readLastActivityTimestamp(storage), 1700000000123);

    clearLastActivityTimestamp(storage);
    assert.equal(readLastActivityTimestamp(storage), null);
  });

  it('2. Cold start after closing app: expires session if 5 minutes or more elapsed while closed', () => {
    const storage = createMockStorage();
    const baseTime = 1_700_000_000_000;

    // Usuario interactuó por última vez antes de cerrar la app
    writeLastActivityTimestamp(baseTime, storage);

    // Reabre la app 2 minutos después -> sesión sigue válida
    const withinWindow = evaluateColdStartSession({
      storage,
      now: baseTime + 2 * 60 * 1000,
      timeoutMs: INACTIVITY_TIME
    });
    assert.equal(withinWindow.expired, false);
    assert.equal(withinWindow.lastActivity, baseTime);

    // Reabre la app 5 minutos después -> sesión expirada
    const expiredAtFiveMin = evaluateColdStartSession({
      storage,
      now: baseTime + INACTIVITY_TIME,
      timeoutMs: INACTIVITY_TIME
    });
    assert.equal(expiredAtFiveMin.expired, true);
  });

  it('3. Background lifecycle: does NOT discount time spent in background and expires on resume after 5 minutes', async () => {
    const storage = createMockStorage();
    let currentNow = 1_700_000_000_000;
    let expiredCount = 0;

    const controller = createInactivityController({
      storage,
      timeoutMs: INACTIVITY_TIME,
      nowFn: () => currentNow,
      onExpire: () => {
        expiredCount += 1;
      }
    });

    // Usuario interactúa y luego minimiza la app tras 1 minuto
    currentNow += 60 * 1000;
    controller.recordActivity();
    controller.handlePauseOrBackground();

    assert.equal(readLastActivityTimestamp(storage), currentNow);

    // Pasan 3 minutos en segundo plano (< 5 min): al volver NO debe cerrar sesión
    currentNow += 3 * 60 * 1000;
    const expiredEarly = await controller.handleResumeOrForeground();
    assert.equal(expiredEarly, false);
    assert.equal(expiredCount, 0);

    // Pasan otros 2 minutos más en segundo plano (total 5 minutos sin actividad): al volver DEBE cerrar sesión
    controller.handlePauseOrBackground();
    currentNow += 2 * 60 * 1000;
    const expiredNow = await controller.handleResumeOrForeground();
    assert.equal(expiredNow, true);
    assert.equal(expiredCount, 1);
    assert.equal(readLastActivityTimestamp(storage), null);
  });

  it('4. Race-condition guard: touch/scroll event on wake-up after 5 minutes triggers sign-out instead of resetting timer', async () => {
    const storage = createMockStorage();
    let currentNow = 1_700_000_000_000;
    let expiredCount = 0;

    const controller = createInactivityController({
      storage,
      timeoutMs: INACTIVITY_TIME,
      nowFn: () => currentNow,
      onExpire: () => {
        expiredCount += 1;
      }
    });

    // App queda en segundo plano 6 minutos y al despertar llega un evento touchstart antes que visibilitychange
    controller.handlePauseOrBackground();
    currentNow += 6 * 60 * 1000;

    const recorded = controller.recordActivity();
    assert.equal(recorded, false, 'recordActivity no debe reiniciar el contador cuando la sesión ya expiró');
    assert.equal(expiredCount, 1, 'Debe disparar el cierre de sesión inmediatamente');
    assert.equal(readLastActivityTimestamp(storage), null);
  });

  it('5. Throttled persistence writes to storage and flushes unconditionally on background/pause', () => {
    const storage = createMockStorage();
    let currentNow = 1_700_000_000_000;

    const controller = createInactivityController({
      storage,
      timeoutMs: INACTIVITY_TIME,
      throttleMs: 5000,
      nowFn: () => currentNow
    });

    // Actividad inicial guardada al crear el controlador
    assert.equal(storage.getItem(LAST_ACTIVITY_STORAGE_KEY), String(currentNow));

    // Actividad 2 segundos después: actualiza en memoria pero respeta el throttle de disco
    currentNow += 2000;
    controller.recordActivity();
    assert.equal(controller.getLastActivity(), currentNow);
    assert.equal(storage.getItem(LAST_ACTIVITY_STORAGE_KEY), String(currentNow - 2000));

    // Al pasar a segundo plano (onPause / hidden), vuelca a disco inmediatamente aunque no hayan pasado 5s
    controller.handlePauseOrBackground();
    assert.equal(storage.getItem(LAST_ACTIVITY_STORAGE_KEY), String(currentNow));
  });

  it('6. AuthContext and MainActivity integrate native Android lifecycle and unified inactivity without background discounting', () => {
    const authContextSource = fs.readFileSync(
      path.resolve('src/context/AuthContext.jsx'),
      'utf8'
    );
    const mainActivitySource = fs.readFileSync(
      path.resolve('android/app/src/main/java/com/example/app/MainActivity.java'),
      'utf8'
    );

    // Verificar que se eliminó el descuento de tiempo en segundo plano
    assert.equal(
      authContextSource.includes('lastActivity += timeInBackground'),
      false,
      'AuthContext no debe descontar el tiempo que la app pasa en segundo plano'
    );

    // Verificar evaluación en arranque en frío y eventos nativos de Android
    assert.ok(
      authContextSource.includes('evaluateColdStartSession'),
      'AuthContext debe validar si la sesión expiró mientras la app estuvo cerrada'
    );
    assert.ok(
      authContextSource.includes('ANDROID_LIFECYCLE_EVENT'),
      'AuthContext debe escuchar el evento nativo de ciclo de vida de Android'
    );
    assert.ok(
      authContextSource.includes('setCancelledBiometricInSession(false)'),
      'AuthContext debe restablecer el estado de biometría al cerrar sesión para permitir reingreso rápido con huella'
    );

    // Verificar hooks nativos en MainActivity.java
    assert.ok(
      mainActivitySource.includes('public void onPause()'),
      'MainActivity debe implementar onPause() para notificar paso a segundo plano'
    );
    assert.ok(
      mainActivitySource.includes('public void onStop()'),
      'MainActivity debe implementar onStop() para notificar detención de actividad'
    );
    assert.ok(
      mainActivitySource.includes('public void onResume()'),
      'MainActivity debe implementar onResume() para evaluar inactividad al reanudar'
    );
    assert.ok(
      mainActivitySource.includes(ANDROID_LIFECYCLE_EVENT),
      'MainActivity debe despachar el evento nataly:app-state-change al WebView'
    );
  });

  it('7. Boundary check for isSessionExpiredByInactivity', () => {
    const start = 1_000_000;
    assert.equal(isSessionExpiredByInactivity({ lastActivity: start, now: start + INACTIVITY_TIME - 1 }), false);
    assert.equal(isSessionExpiredByInactivity({ lastActivity: start, now: start + INACTIVITY_TIME }), true);
    assert.equal(isSessionExpiredByInactivity({ lastActivity: null, now: start + INACTIVITY_TIME }), false);
  });

  it('8. Email update bypasses Supabase Auth SMTP rate limit (HTTP 429) via actualizar_correo_usuario RPC and direct profile fallback', () => {
    const authContextSource = fs.readFileSync(
      path.resolve('src/context/AuthContext.jsx'),
      'utf8'
    );
    const migrationSource = fs.readFileSync(
      path.resolve('supabase/migration_optimizacion_consolidada.sql'),
      'utf8'
    );

    assert.equal(
      authContextSource.includes('supabase.auth.updateUser({ email:'),
      false,
      'updateEmail no debe invocar supabase.auth.updateUser({ email }) para evitar bloqueo HTTP 429 por límite SMTP'
    );
    assert.ok(
      authContextSource.includes("supabase.rpc('actualizar_correo_usuario'"),
      'updateEmail debe invocar la RPC actualizar_correo_usuario'
    );
    assert.ok(
      migrationSource.includes('create or replace function public.actualizar_correo_usuario'),
      'La migración SQL consolidada debe incluir la función SECURITY DEFINER actualizar_correo_usuario'
    );
  });

  it('9. Email change rate limit allows up to 2 changes per hour and blocks the 3rd with remaining minutes', () => {
    const storage = createMockStorage();
    const userId = 'teacher-nataly-01';
    const baseNow = 1_700_000_000_000;

    // Primer cambio permitido
    const firstCheck = evaluateEmailChangeRateLimit({ userId, now: baseNow, storage });
    assert.equal(firstCheck.allowed, true);
    recordEmailChangeAttempt({ userId, now: baseNow, storage });

    // Segundo cambio 10 minutos después permitido
    const secondNow = baseNow + 10 * 60 * 1000;
    const secondCheck = evaluateEmailChangeRateLimit({ userId, now: secondNow, storage });
    assert.equal(secondCheck.allowed, true);
    recordEmailChangeAttempt({ userId, now: secondNow, storage });

    // Tercer intento a los 15 minutos es bloqueado (faltan 45 min para que venza el primero)
    const thirdNow = baseNow + 15 * 60 * 1000;
    const thirdCheck = evaluateEmailChangeRateLimit({ userId, now: thirdNow, storage });
    assert.equal(thirdCheck.allowed, false);
    assert.equal(thirdCheck.remainingMinutes, 45);
    assert.ok(thirdCheck.message.includes('máximo de 2 veces por hora'));
    assert.ok(thirdCheck.message.includes('45 min'));

    // Otro usuario en el mismo dispositivo no se ve afectado
    const otherUserCheck = evaluateEmailChangeRateLimit({ userId: 'other-user-02', now: thirdNow, storage });
    assert.equal(otherUserCheck.allowed, true);

    // Tras cumplirse 60 minutos desde el primer cambio, vuelve a permitirse un cambio
    const afterOneHour = baseNow + 60 * 60 * 1000 + 1000;
    const afterWindowCheck = evaluateEmailChangeRateLimit({ userId, now: afterOneHour, storage });
    assert.equal(afterWindowCheck.allowed, true);
  });
});

