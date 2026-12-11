import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SAVED_FCM_TOKEN_KEY,
  SHOWN_OS_NOTIFICATIONS_KEY,
  extractDeepLinkAlertFromPushData,
  storePendingPushDeepLink,
  consumePendingPushDeepLink,
  syncPushTokenWithSupabase,
  deactivateCurrentPushDevice,
  initializePushNotifications,
} from '../src/services/mobileNotifications.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

function createMockPushPlugin() {
  const listeners = new Map();
  let registerCalls = 0;

  return {
    get registerCalls() {
      return registerCalls;
    },
    async addListener(eventName, cb) {
      if (!listeners.has(eventName)) listeners.set(eventName, []);
      listeners.get(eventName).push(cb);
      return { remove: () => {} };
    },
    async register() {
      registerCalls++;
    },
    async emit(eventName, payload) {
      const cbs = listeners.get(eventName) || [];
      for (const cb of cbs) {
        await cb(payload);
      }
    },
  };
}

describe('Background Push Notifications (FCM + Supabase)', () => {
  it('1. extractDeepLinkAlertFromPushData normalizes FCM data payload for triggerDeepLink', () => {
    const alert = extractDeepLinkAlertFromPushData({
      notificationId: 'notif-uuid-1',
      studentId: 'student-10',
      assignmentId: 'task-44',
      title: 'Nueva Calificación: Matemáticas',
      message: 'Nota obtenida: 4.8 / 5.0.',
      createdAt: '2026-11-29T19:00:00Z',
    });

    assert.deepEqual(alert, {
      id: 'notif-uuid-1',
      title: 'Nueva Calificación: Matemáticas',
      message: 'Nota obtenida: 4.8 / 5.0.',
      studentId: 'student-10',
      student_id: 'student-10',
      taskId: 'task-44',
      assignment_id: 'task-44',
      referencia_id: null,
      tipo: null,
      createdAt: '2026-11-29T19:00:00Z',
      read: false,
    });

    assert.equal(extractDeepLinkAlertFromPushData({}), null);
    assert.equal(extractDeepLinkAlertFromPushData(null), null);
  });

  it('2. storePendingPushDeepLink and consumePendingPushDeepLink store and consume once', () => {
    const sessionStore = createMockStorage();
    const alert = { id: 'n-1', studentId: 's-1', taskId: 't-1', title: 'Nueva Nota' };

    storePendingPushDeepLink(alert, sessionStore);
    const first = consumePendingPushDeepLink(sessionStore);
    assert.deepEqual(first, alert);
    assert.equal(consumePendingPushDeepLink(sessionStore), null);
  });

  it('3. syncPushTokenWithSupabase invokes registrar_dispositivo_push for teacher/guardian and rejects admin', async () => {
    const rpcCalls = [];
    const mockSupabase = {
      async rpc(fnName, params) {
        rpcCalls.push({ fnName, params });
        return { error: null };
      },
    };

    const guardianRes = await syncPushTokenWithSupabase({
      token: '  fcm-token-abc  ',
      role: 'guardian',
      supabaseClient: mockSupabase,
    });
    assert.equal(guardianRes.synced, true);
    assert.deepEqual(rpcCalls[0], {
      fnName: 'registrar_dispositivo_push',
      params: {
        p_token: 'fcm-token-abc',
        p_role: 'guardian',
        p_platform: 'android',
      },
    });

    const adminRes = await syncPushTokenWithSupabase({
      token: 'fcm-token-admin',
      role: 'admin',
      supabaseClient: mockSupabase,
    });
    assert.equal(adminRes.synced, false);
    assert.equal(rpcCalls.length, 1);

    const emptyRes = await syncPushTokenWithSupabase({
      token: '   ',
      role: 'teacher',
      supabaseClient: mockSupabase,
    });
    assert.equal(emptyRes.synced, false);
    assert.equal(rpcCalls.length, 1);
  });

  it('4. deactivateCurrentPushDevice invokes desactivar_dispositivo_push and swallows offline errors', async () => {
    const storage = createMockStorage();
    storage.setItem(SAVED_FCM_TOKEN_KEY, 'fcm-token-device-1');
    const calls = [];

    const resOk = await deactivateCurrentPushDevice({
      storage,
      supabaseClient: {
        async rpc(fnName, params) {
          calls.push({ fnName, params });
          return { error: null };
        },
      },
    });
    assert.equal(resOk.deactivated, true);
    assert.deepEqual(calls[0], {
      fnName: 'desactivar_dispositivo_push',
      params: { p_token: 'fcm-token-device-1' },
    });

    const resOffline = await deactivateCurrentPushDevice({
      storage,
      supabaseClient: {
        async rpc() {
          throw new Error('Network offline');
        },
      },
    });
    assert.equal(resOffline.deactivated, false);
  });

  it('5. initializePushNotifications skips admin and safely aborts when google-services.json is absent', async () => {
    const adminRes = await initializePushNotifications({ role: 'admin' });
    assert.deepEqual(adminRes, { registered: false, reason: 'role_excluded' });

    const mockPlugin = createMockPushPlugin();
    const unconfiguredRes = await initializePushNotifications({
      role: 'guardian',
      deps: {
        isNative: true,
        isPushConfiguredFn: async () => ({ configured: false }),
        pushPlugin: mockPlugin,
      },
    });
    assert.deepEqual(unconfiguredRes, { registered: false, reason: 'fcm_not_configured' });
    assert.equal(mockPlugin.registerCalls, 0);
  });

  it('6. initializePushNotifications registers token, deduplicates foreground alerts, and fires deep-links on tap', async () => {
    const storage = createMockStorage();
    const sessionStorage = createMockStorage();
    const mockPlugin = createMockPushPlugin();
    const shownNotifications = [];
    const rpcCalls = [];
    const tappedAlerts = [];
    let foregroundCount = 0;

    const mockSupabase = {
      async rpc(fnName, params) {
        rpcCalls.push({ fnName, params });
        return { error: null };
      },
    };

    const initRes = await initializePushNotifications({
      role: 'guardian',
      supabaseClient: mockSupabase,
      onForegroundNotification: () => {
        foregroundCount++;
      },
      onNotificationTap: (alert) => {
        tappedAlerts.push(alert);
      },
      deps: {
        isNative: true,
        storage,
        sessionStorage,
        pushPlugin: mockPlugin,
        isPushConfiguredFn: async () => ({ configured: true }),
        checkPermissionFn: async () => ({ granted: true, requiresRuntimePermission: true }),
        showNotificationFn: async (payload) => {
          shownNotifications.push(payload);
        },
      },
    });

    assert.deepEqual(initRes, { registered: true });
    assert.equal(mockPlugin.registerCalls, 1);

    // Simular token recibido de FCM
    await mockPlugin.emit('registration', { value: 'fcm-live-token-99' });
    assert.equal(storage.getItem(SAVED_FCM_TOKEN_KEY), 'fcm-live-token-99');
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].params.p_token, 'fcm-live-token-99');

    // Simular push recibido en primer plano dos veces con el mismo notificationId -> solo muestra 1 OS notification
    await mockPlugin.emit('pushNotificationReceived', {
      id: 'fcm-msg-1',
      title: 'Nueva Tarea',
      body: 'Taller de Geometría',
      data: { notificationId: 'notif-uuid-77', title: 'Nueva Tarea', message: 'Taller de Geometría' },
    });
    await mockPlugin.emit('pushNotificationReceived', {
      id: 'fcm-msg-2',
      title: 'Nueva Tarea',
      body: 'Taller de Geometría',
      data: { notificationId: 'notif-uuid-77', title: 'Nueva Tarea', message: 'Taller de Geometría' },
    });

    assert.equal(shownNotifications.length, 1);
    assert.equal(shownNotifications[0].id, 'notif-uuid-77');
    assert.equal(foregroundCount, 2);
    assert.ok(JSON.parse(storage.getItem(SHOWN_OS_NOTIFICATIONS_KEY)).includes('notif-uuid-77'));

    // Simular tap del usuario sobre una notificación recibida en segundo plano
    await mockPlugin.emit('pushNotificationActionPerformed', {
      notification: {
        title: 'Nueva Calificación',
        body: 'Nota: 5.0',
        data: {
          notificationId: 'notif-uuid-88',
          studentId: 'stu-123',
          assignmentId: 'task-456',
          title: 'Nueva Calificación',
          message: 'Nota: 5.0',
        },
      },
    });

    assert.equal(tappedAlerts.length, 1);
    assert.equal(tappedAlerts[0].id, 'notif-uuid-88');
    assert.equal(tappedAlerts[0].studentId, 'stu-123');
    assert.equal(tappedAlerts[0].taskId, 'task-456');
  });

  it('7. Static verification of SQL migration, Edge Function FCM v1, AndroidManifest, and AuthContext logout policy', () => {
    const migrationSql = fs.readFileSync(
      path.resolve('supabase/migration_dispositivos_push.sql'),
      'utf8'
    );
    assert.ok(migrationSql.includes('create table if not exists public.dispositivos_push'));
    assert.ok(migrationSql.includes('create or replace function public.registrar_dispositivo_push'));
    assert.ok(migrationSql.includes('create or replace function public.desactivar_dispositivo_push'));

    const edgeFn = fs.readFileSync(
      path.resolve('supabase/functions/enviar-push-fcm/index.ts'),
      'utf8'
    );
    assert.ok(edgeFn.includes('https://fcm.googleapis.com/v1/projects/'));
    assert.ok(edgeFn.includes('project_nataly_academic_alerts'));
    assert.ok(edgeFn.includes('UNREGISTERED'));
    assert.equal(edgeFn.includes('FCM_PLUGIN_ACTIVITY'), false);

    const manifest = fs.readFileSync(
      path.resolve('android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    assert.ok(manifest.includes('com.google.firebase.messaging.default_notification_channel_id'));
    assert.ok(manifest.includes('project_nataly_academic_alerts'));

    const authContext = fs.readFileSync(path.resolve('src/context/AuthContext.jsx'), 'utf8');
    assert.ok(authContext.includes('deactivateCurrentPushDevice'));
    const signOutIdx = authContext.indexOf('const signOut');
    const deactivateIdx = authContext.indexOf('deactivateCurrentPushDevice(', signOutIdx);
    assert.ok(signOutIdx !== -1 && deactivateIdx > signOutIdx, 'deactivateCurrentPushDevice solo debe invocarse en signOut explícito');
  });
});
