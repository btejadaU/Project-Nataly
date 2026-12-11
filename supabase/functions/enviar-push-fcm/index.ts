import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
};

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ANDROID_CHANNEL_ID = 'project_nataly_academic_alerts';

let cachedAccessToken = null;
let cachedAccessTokenExpiresAt = 0;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function base64UrlEncodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return base64UrlEncodeBytes(bytes);
}

function pemToArrayBuffer(pem) {
  const clean = String(pem || '')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function resolveFirebaseServiceAccount() {
  const rawJson = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON');
  if (rawJson) {
    const parsed = JSON.parse(rawJson);
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON incompleto (project_id, client_email, private_key requeridos).');
    }
    return {
      projectId: String(parsed.project_id),
      clientEmail: String(parsed.client_email),
      privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
    };
  }

  const projectId = Deno.env.get('FIREBASE_PROJECT_ID');
  const clientEmail = Deno.env.get('FIREBASE_CLIENT_EMAIL');
  const privateKey = Deno.env.get('FIREBASE_PRIVATE_KEY');

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Credenciales de Firebase no configuradas (FIREBASE_SERVICE_ACCOUNT_JSON o variables individuales).');
  }

  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, '\n'),
  };
}

async function getFirebaseAccessToken(serviceAccount) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && nowSeconds < cachedAccessTokenExpiresAt - 60) {
    return cachedAccessToken;
  }

  const headerSegment = base64UrlEncodeJson({ alg: 'RS256', typ: 'JWT' });
  const claimSegment = base64UrlEncodeJson({
    iss: serviceAccount.clientEmail,
    scope: FCM_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  });

  const signingInput = `${headerSegment}.${claimSegment}`;
  const keyBuffer = pemToArrayBuffer(serviceAccount.privateKey);
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyBuffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(signatureBuffer))}`;

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Error obteniendo token OAuth2 de Firebase (${tokenRes.status}): ${errText}`);
  }

  const tokenJson = await tokenRes.json();
  cachedAccessToken = tokenJson.access_token;
  cachedAccessTokenExpiresAt = nowSeconds + Number(tokenJson.expires_in || 3600);
  return cachedAccessToken;
}

function isAuthorizedWebhookRequest(request, serviceKey) {
  const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  const headerSecret = request.headers.get('x-webhook-secret') || '';
  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (webhookSecret && headerSecret === webhookSecret) {
    return true;
  }
  if (webhookSecret && bearerToken === webhookSecret) {
    return true;
  }
  if (serviceKey && bearerToken === serviceKey) {
    return true;
  }
  return false;
}

function isInvalidFcmTokenResponse(status, bodyText) {
  if (status === 404) return true;
  const upper = String(bodyText || '').toUpperCase();
  return upper.includes('UNREGISTERED') || upper.includes('INVALID_ARGUMENT');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!isAuthorizedWebhookRequest(request, serviceKey)) {
      return jsonResponse({ error: 'No autorizado' }, 401);
    }

    const payload = await request.json();
    const record = payload?.record ?? payload?.new ?? payload;
    const recipientId = record?.recipient_id;

    if (!recipientId) {
      return jsonResponse({ sent: 0, skipped: 'missing_recipient' });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: devices, error: devicesError } = await adminClient
      .from('dispositivos_push')
      .select('id, token, platform')
      .eq('user_id', recipientId)
      .eq('enabled', true);

    if (devicesError) {
      throw devicesError;
    }

    if (!devices || devices.length === 0) {
      return jsonResponse({ sent: 0, skipped: 'no_registered_devices' });
    }

    const serviceAccount = resolveFirebaseServiceAccount();
    const accessToken = await getFirebaseAccessToken(serviceAccount);
    const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${serviceAccount.projectId}/messages:send`;

    const title = String(record.title || 'Project Nataly');
    const messageBody = String(record.message || 'Tienes una nueva notificación escolar.');

    // Todos los valores en data deben ser strings para FCM HTTP v1.
    // No se define click_action para que Android abra MainActivity y dispare pushNotificationActionPerformed.
    const dataPayload = {
      notificationId: String(record.id || ''),
      recipientId: String(recipientId),
      studentId: String(record.student_id || ''),
      assignmentId: String(record.assignment_id || ''),
      title,
      message: messageBody,
      createdAt: String(record.created_at || ''),
    };

    let sent = 0;
    let failed = 0;
    const invalidDeviceIds = [];

    await Promise.all(
      devices.map(async (device) => {
        try {
          const fcmRes = await fetch(fcmEndpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: device.token,
                notification: {
                  title,
                  body: messageBody,
                },
                data: dataPayload,
                android: {
                  priority: 'HIGH',
                  notification: {
                    channel_id: ANDROID_CHANNEL_ID,
                    sound: 'default',
                    default_vibrate_timings: true,
                  },
                },
              },
            }),
          });

          if (fcmRes.ok) {
            sent++;
          } else {
            failed++;
            const errBody = await fcmRes.text();
            if (isInvalidFcmTokenResponse(fcmRes.status, errBody)) {
              invalidDeviceIds.push(device.id);
            } else {
              console.warn(`Fallo enviando FCM a dispositivo ${device.id} (${fcmRes.status}):`, errBody);
            }
          }
        } catch (sendErr) {
          failed++;
          console.warn(`Error de red enviando FCM a dispositivo ${device.id}:`, sendErr);
        }
      })
    );

    if (invalidDeviceIds.length > 0) {
      await adminClient.from('dispositivos_push').delete().in('id', invalidDeviceIds);
    }

    return jsonResponse({
      sent,
      failed,
      removedInvalidTokens: invalidDeviceIds.length,
    });
  } catch (error) {
    console.error('Error en enviar-push-fcm:', error);
    return jsonResponse({ error: error?.message || 'Error interno enviando notificación push' }, 500);
  }
});
