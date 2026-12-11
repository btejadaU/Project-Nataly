package com.example.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "NativeNotification",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class NativeNotificationPlugin extends Plugin {

    private static final String CHANNEL_ID = "project_nataly_academic_alerts";
    private static final String CHANNEL_NAME = "Alertas Académicas Project Nataly";
    private static final String CHANNEL_DESC = "Notificaciones de calificaciones, tareas, asistencias y revisiones.";
    private static final int REQ_CODE_POST_NOTIFICATIONS = 9101;

    public NativeNotificationPlugin() {
        super();
    }

    @Override
    public void load() {
        super.load();
        createNotificationChannel();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getContext() != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription(CHANNEL_DESC);
            channel.enableVibration(true);
            channel.setShowBadge(true);

            NotificationManager manager = getContext().getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    @PluginMethod
    public void isPushConfigured(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        if (context == null) {
            ret.put("configured", false);
            call.resolve(ret);
            return;
        }
        int resId = context.getResources().getIdentifier("google_app_id", "string", context.getPackageName());
        ret.put("configured", resId != 0);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        boolean requiresRuntime = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
        ret.put("requiresRuntimePermission", requiresRuntime);

        if (context == null) {
            ret.put("granted", false);
            call.resolve(ret);
            return;
        }

        if (requiresRuntime) {
            boolean granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
            ret.put("granted", granted);
        } else {
            boolean enabled = NotificationManagerCompat.from(context).areNotificationsEnabled();
            ret.put("granted", enabled);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(final PluginCall call) {
        final Context context = getContext();
        final FragmentActivity activity = getActivity();
        if (context == null || activity == null) {
            call.reject("Contexto o actividad no disponible");
            return;
        }

        createNotificationChannel();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
                JSObject ret = new JSObject();
                ret.put("granted", true);
                ret.put("alreadyGranted", true);
                call.resolve(ret);
                return;
            }

            activity.runOnUiThread(() -> {
                try {
                    if (getPermissionState("notifications") != PermissionState.GRANTED) {
                        requestPermissionForAlias("notifications", call, "notificationsCallback");
                    } else {
                        JSObject ret = new JSObject();
                        ret.put("granted", true);
                        call.resolve(ret);
                    }
                } catch (Exception e) {
                    try {
                        ActivityCompat.requestPermissions(
                            activity,
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            REQ_CODE_POST_NOTIFICATIONS
                        );
                    } catch (Exception ignored) {
                        openAppNotificationSettings(context);
                    }
                    JSObject ret = new JSObject();
                    ret.put("granted", false);
                    ret.put("requested", true);
                    call.resolve(ret);
                }
            });
        } else {
            boolean enabled = NotificationManagerCompat.from(context).areNotificationsEnabled();
            if (!enabled) {
                openAppNotificationSettings(context);
            }
            JSObject ret = new JSObject();
            ret.put("granted", enabled);
            ret.put("requiresRuntimePermission", false);
            ret.put("openedSettings", !enabled);
            call.resolve(ret);
        }
    }

    @PermissionCallback
    private void notificationsCallback(PluginCall call) {
        Context context = getContext();
        boolean granted = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && context != null) {
            granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        }
        if (!granted && context != null) {
            // Si el diálogo del sistema fue bloqueado previamente, abrir los Ajustes de Notificaciones de Android
            openAppNotificationSettings(context);
        }
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            openAppNotificationSettings(context);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } else {
            call.reject("Contexto no disponible");
        }
    }

    private void openAppNotificationSettings(Context context) {
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", context.getPackageName(), null));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        String title = call.getString("title", "Nueva notificación");
        String body = call.getString("body", "Tienes una nueva actualización en Project Nataly.");
        String alertId = call.getString("id", String.valueOf(System.currentTimeMillis()));

        Context context = getContext();
        if (context == null) {
            call.reject("Contexto no disponible");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                JSObject ret = new JSObject();
                ret.put("shown", false);
                ret.put("reason", "permission_denied");
                call.resolve(ret);
                return;
            }
        }

        createNotificationChannel();

        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        tapIntent.putExtra("alertId", alertId);

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        int notificationId = alertId != null ? Math.abs(alertId.hashCode()) : 1001;
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            notificationId,
            tapIntent,
            pendingFlags
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent);

        NotificationManagerCompat.from(context).notify(notificationId, builder.build());

        JSObject ret = new JSObject();
        ret.put("shown", true);
        call.resolve(ret);
    }
}

