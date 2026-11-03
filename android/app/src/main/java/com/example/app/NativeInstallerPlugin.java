package com.example.app;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

@CapacitorPlugin(name = "NativeInstaller")
public class NativeInstallerPlugin extends Plugin {

    private long activeDownloadId = -1;
    private File currentApkFile = null;
    private BroadcastReceiver downloadReceiver = null;
    private final Handler progressHandler = new Handler(Looper.getMainLooper());
    private Runnable progressRunnable = null;

    public NativeInstallerPlugin() {
        super();
    }

    @Override
    public void load() {
        super.load();
        registerDownloadReceiver();
    }

    @Override
    protected void handleOnDestroy() {
        stopProgressPolling();
        if (downloadReceiver != null && getContext() != null) {
            try {
                getContext().unregisterReceiver(downloadReceiver);
            } catch (Exception ignored) {
            }
            downloadReceiver = null;
        }
        super.handleOnDestroy();
    }

    private void registerDownloadReceiver() {
        if (downloadReceiver != null || getContext() == null) return;

        downloadReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id != -1 && id == activeDownloadId) {
                    checkDownloadStatus(id);
                }
            }
        };

        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        ContextCompat.registerReceiver(
            getContext(),
            downloadReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED
        );
    }

    @PluginMethod
    public void canInstallUnknownApps(PluginCall call) {
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            boolean canInstall = getActivity().getPackageManager().canRequestPackageInstalls();
            ret.put("canInstall", canInstall);
        } else {
            ret.put("canInstall", true);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + getActivity().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void startDownloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL de actualización inválida");
            return;
        }

        try {
            Context context = getContext();
            DownloadManager dm = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) {
                call.reject("DownloadManager no disponible en este dispositivo");
                return;
            }

            if (activeDownloadId != -1) {
                try {
                    dm.remove(activeDownloadId);
                } catch (Exception ignored) {
                }
                activeDownloadId = -1;
            }

            File downloadsDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (downloadsDir != null && !downloadsDir.exists()) {
                downloadsDir.mkdirs();
            }

            currentApkFile = new File(downloadsDir, "project_nataly_update.apk");
            if (currentApkFile.exists()) {
                currentApkFile.delete();
            }

            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url.trim()));
            request.setTitle("Actualización de Project Nataly");
            request.setDescription("Descargando nueva versión en segundo plano...");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            request.setDestinationUri(Uri.fromFile(currentApkFile));

            activeDownloadId = dm.enqueue(request);
            startProgressPolling(dm, activeDownloadId);

            JSObject ret = new JSObject();
            ret.put("downloadId", String.valueOf(activeDownloadId));
            ret.put("filePath", currentApkFile.getAbsolutePath());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("No se pudo iniciar la descarga nativa: " + e.getMessage(), e);
        }
    }

    private void startProgressPolling(final DownloadManager dm, final long downloadId) {
        stopProgressPolling();
        progressRunnable = new Runnable() {
            @Override
            public void run() {
                if (activeDownloadId != downloadId) return;

                DownloadManager.Query query = new DownloadManager.Query();
                query.setFilterById(downloadId);
                try (Cursor cursor = dm.query(query)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int statusIndex = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
                        int downloadedIndex = cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR);
                        int totalIndex = cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES);

                        int status = statusIndex != -1 ? cursor.getInt(statusIndex) : -1;
                        long downloaded = downloadedIndex != -1 ? cursor.getLong(downloadedIndex) : 0;
                        long total = totalIndex != -1 ? cursor.getLong(totalIndex) : -1;

                        JSObject progressEvent = new JSObject();
                        progressEvent.put("downloadedBytes", downloaded);
                        progressEvent.put("totalBytes", total);
                        if (total > 0) {
                            int percent = (int) Math.min(100, Math.round((downloaded * 100.0) / total));
                            progressEvent.put("percent", percent);
                        } else {
                            progressEvent.put("percent", -1);
                        }

                        if (status == DownloadManager.STATUS_SUCCESSFUL) {
                            progressEvent.put("status", "completed");
                            progressEvent.put("percent", 100);
                            if (currentApkFile != null) {
                                progressEvent.put("filePath", currentApkFile.getAbsolutePath());
                            }
                            notifyListeners("downloadProgress", progressEvent);
                            stopProgressPolling();
                            return;
                        } else if (status == DownloadManager.STATUS_FAILED) {
                            int reasonIndex = cursor.getColumnIndex(DownloadManager.COLUMN_REASON);
                            int reason = reasonIndex != -1 ? cursor.getInt(reasonIndex) : -1;
                            progressEvent.put("status", "failed");
                            progressEvent.put("reason", reason);
                            notifyListeners("downloadProgress", progressEvent);
                            stopProgressPolling();
                            return;
                        } else {
                            progressEvent.put("status", "downloading");
                            notifyListeners("downloadProgress", progressEvent);
                        }
                    } else {
                        JSObject cancelEvent = new JSObject();
                        cancelEvent.put("status", "failed");
                        cancelEvent.put("reason", "cancelled");
                        notifyListeners("downloadProgress", cancelEvent);
                        stopProgressPolling();
                        return;
                    }
                } catch (Exception ignored) {
                }

                progressHandler.postDelayed(this, 400);
            }
        };
        progressHandler.post(progressRunnable);
    }

    private void stopProgressPolling() {
        if (progressRunnable != null) {
            progressHandler.removeCallbacks(progressRunnable);
            progressRunnable = null;
        }
    }

    private void checkDownloadStatus(long downloadId) {
        Context context = getContext();
        if (context == null) return;
        DownloadManager dm = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) return;

        DownloadManager.Query query = new DownloadManager.Query();
        query.setFilterById(downloadId);
        try (Cursor cursor = dm.query(query)) {
            if (cursor != null && cursor.moveToFirst()) {
                int statusIndex = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
                int status = statusIndex != -1 ? cursor.getInt(statusIndex) : -1;
                if (status == DownloadManager.STATUS_SUCCESSFUL) {
                    stopProgressPolling();
                    JSObject event = new JSObject();
                    event.put("status", "completed");
                    event.put("percent", 100);
                    if (currentApkFile != null) {
                        event.put("filePath", currentApkFile.getAbsolutePath());
                        launchPackageInstaller(currentApkFile);
                    }
                    notifyListeners("downloadProgress", event);
                } else if (status == DownloadManager.STATUS_FAILED) {
                    stopProgressPolling();
                    JSObject event = new JSObject();
                    event.put("status", "failed");
                    notifyListeners("downloadProgress", event);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void launchPackageInstaller(File apkFile) {
        if (apkFile == null || !apkFile.exists() || getActivity() == null) return;
        Context context = getActivity().getApplicationContext();
        Uri contentUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            apkFile
        );

        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(intent);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String filePath = call.getString("filePath");
        File fileToInstall = null;

        if (filePath != null && !filePath.trim().isEmpty()) {
            Uri fileUri = Uri.parse(filePath);
            String localPath = fileUri.getPath();
            if (localPath == null) {
                localPath = filePath;
            }
            fileToInstall = new File(localPath);
        } else if (currentApkFile != null) {
            fileToInstall = currentApkFile;
        }

        if (fileToInstall == null || !fileToInstall.exists()) {
            call.reject("El archivo APK no existe o aún no ha terminado de descargarse.");
            return;
        }

        try {
            launchPackageInstaller(fileToInstall);
            call.resolve();
        } catch (Exception e) {
            call.reject("Error al iniciar el instalador: " + e.getMessage(), e);
        }
    }
}

