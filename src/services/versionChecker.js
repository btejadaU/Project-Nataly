import { useEffect, useState } from 'react';
import Swal from '../utils/swal';
import { supabase } from '../lib/supabase';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import { Capacitor, registerPlugin } from '@capacitor/core';

// 1. Re-exportar versión actual y comparador desde utilidades compartidas
export { CURRENT_VERSION, isUpdateRequired } from '../utils/version';
import { CURRENT_VERSION, isUpdateRequired } from '../utils/version';

// Plugin nativo registrado en MainActivity.java (usa DownloadManager del sistema en Android)
const NativeInstaller = registerPlugin('NativeInstaller');

function updateProgressUI({ percent, downloadedBytes, totalBytes, customText }) {
  const bar = document.getElementById('swal-progress-bar');
  const txt = document.getElementById('swal-progress-text');
  const pct = document.getElementById('swal-progress-percent');

  if (typeof percent === 'number' && percent >= 0) {
    const safePercent = Math.min(100, Math.max(0, Math.round(percent)));
    if (bar) bar.style.width = `${safePercent}%`;
    if (pct) pct.textContent = `${safePercent}%`;
  }

  if (txt) {
    if (customText) {
      txt.textContent = customText;
    } else if (totalBytes > 0) {
      const mbReceived = (downloadedBytes / (1024 * 1024)).toFixed(1);
      const mbTotal = (totalBytes / (1024 * 1024)).toFixed(1);
      txt.textContent = `${mbReceived} MB de ${mbTotal} MB`;
    } else if (downloadedBytes > 0) {
      const mbReceived = (downloadedBytes / (1024 * 1024)).toFixed(1);
      txt.textContent = `Descargados ${mbReceived} MB...`;
    }
  }
}

async function promptInstallReadyModal(filePath) {
  const res = await Swal.fire({
    title: 'Instalando actualización',
    text: 'Se ha enviado la orden al instalador de Android. Si el sistema te solicita autorizar "Instalar aplicaciones desconocidas" para Project Nataly, actívalo en los ajustes de tu teléfono para continuar.',
    icon: 'info',
    confirmButtonText: 'Volver a abrir instalador',
    allowOutsideClick: false,
    allowEscapeKey: false,
    customClass: {
      popup: 'dark-swal',
      title: 'dark-swal-title',
      htmlContainer: 'dark-swal-content',
      confirmButton: 'primary-btn dark-swal-confirm',
    },
    buttonsStyling: false,
  });

  if (res.isConfirmed) {
    try {
      await NativeInstaller.installApk({ filePath });
    } catch {
      try {
        await FileOpener.open({
          filePath,
          contentType: 'application/vnd.android.package-archive',
          mimeType: 'application/vnd.android.package-archive',
          openWithDefault: true,
        });
      } catch (openErr) {
        console.error('Error al reabrir instalador:', openErr);
      }
    }
    return promptInstallReadyModal(filePath);
  }
}

/**
 * Descarga nativa resiliente mediante Android DownloadManager.
 * No se cancela al apagar la pantalla ni al enviar la app a segundo plano.
 */
async function downloadWithNativeManager(urlActualizacion) {
  // Verificar permiso de fuentes desconocidas en Android 8+ antes de iniciar o informar amablemente
  try {
    const perm = await NativeInstaller.canInstallUnknownApps();
    if (perm && perm.canInstall === false) {
      const askPerm = await Swal.fire({
        title: 'Permiso de instalación requerido',
        text: 'Para instalar la actualización de Project Nataly, debes autorizar "Instalar aplicaciones desconocidas" en la siguiente pantalla de ajustes y luego regresar a la app.',
        icon: 'info',
        confirmButtonText: 'Abrir ajustes',
        allowOutsideClick: false,
        allowEscapeKey: false,
        customClass: {
          popup: 'dark-swal',
          title: 'dark-swal-title',
          htmlContainer: 'dark-swal-content',
          confirmButton: 'primary-btn dark-swal-confirm',
        },
        buttonsStyling: false,
      });

      if (askPerm.isConfirmed) {
        await NativeInstaller.openInstallPermissionSettings();
      }
    }
  } catch (permErr) {
    console.warn('No se pudo verificar permiso de fuentes desconocidas:', permErr);
  }

  return new Promise((resolve, reject) => {
    let listenerHandle = null;
    let settled = false;

    const cleanup = () => {
      if (listenerHandle && typeof listenerHandle.remove === 'function') {
        listenerHandle.remove();
        listenerHandle = null;
      }
    };

    NativeInstaller.addListener('downloadProgress', async (event) => {
      if (settled) return;

      if (event.status === 'downloading') {
        updateProgressUI({
          percent: event.percent,
          downloadedBytes: event.downloadedBytes || 0,
          totalBytes: event.totalBytes || 0,
        });
      } else if (event.status === 'completed') {
        settled = true;
        cleanup();
        updateProgressUI({
          percent: 100,
          customText: 'Descarga completada. Abriendo instalador...',
        });
        await promptInstallReadyModal(event.filePath);
        resolve();
      } else if (event.status === 'failed') {
        settled = true;
        cleanup();
        reject(new Error('La descarga fue interrumpida o falló en el gestor del sistema.'));
      }
    })
      .then(async (handle) => {
        listenerHandle = handle;
        updateProgressUI({
          percent: 0,
          customText: 'Descargando en segundo plano (puedes apagar la pantalla)...',
        });
        await NativeInstaller.startDownloadAndInstall({ url: urlActualizacion });
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      });
  });
}

/**
 * Descarga y ejecuta el APK mostrando barra de progreso en SweetAlert2
 */
export async function downloadAndInstallApk(urlActualizacion) {
  if (!urlActualizacion) {
    await Swal.fire({
      title: 'Enlace no disponible',
      text: 'Se requiere una actualización obligatoria, pero el enlace de descarga aún no está configurado en el sistema.',
      icon: 'error',
      confirmButtonText: 'Entendido',
      allowOutsideClick: false,
      allowEscapeKey: false,
      customClass: {
        popup: 'dark-swal',
        title: 'dark-swal-title',
        htmlContainer: 'dark-swal-content',
        confirmButton: 'primary-btn dark-swal-confirm',
      },
      buttonsStyling: false,
    });
    return;
  }

  // Modal de descarga con barra de progreso interactiva
  Swal.fire({
    title: 'Descargando actualización...',
    html: `
      <div style="margin-top: 14px; text-align: left;">
        <div style="background: rgba(148, 163, 184, 0.18); height: 12px; border-radius: 999px; overflow: hidden; position: relative;">
          <div id="swal-progress-bar" style="height: 100%; width: 0%; background: linear-gradient(135deg, #7c3aed, #ec4899); border-radius: 999px; transition: width 0.15s ease;"></div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px;">
          <p id="swal-progress-text" style="font-size: 13px; color: #94a3b8; font-weight: 500; margin: 0;">Iniciando descarga...</p>
          <span id="swal-progress-percent" style="font-size: 13px; color: #a78bfa; font-weight: 700; margin: 0;">0%</span>
        </div>
      </div>
    `,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => {
      Swal.showLoading();
    },
    customClass: {
      popup: 'dark-swal',
      title: 'dark-swal-title',
      htmlContainer: 'dark-swal-content',
    },
    buttonsStyling: false,
  });

  try {
    // 1. En Android nativo: usar el DownloadManager del sistema operativo (soporta pantalla apagada y segundo plano)
    if (Capacitor.isNativePlatform()) {
      try {
        await downloadWithNativeManager(urlActualizacion);
        return;
      } catch (nativeErr) {
        console.warn('Fallo en DownloadManager nativo, intentando descarga directa como respaldo:', nativeErr);
      }
    }

    // 2. Fallback / Web: descarga por stream en navegador
    const response = await fetch(urlActualizacion);
    if (!response.ok) {
      throw new Error(`Error en servidor (${response.status}: ${response.statusText})`);
    }

    const contentLength = response.headers.get('content-length');
    const totalBytes = contentLength ? parseInt(contentLength, 10) : 0;
    const reader = response.body?.getReader();
    let receivedBytes = 0;
    const chunks = [];

    let lastPercent = -1;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        receivedBytes += value.length;

        if (totalBytes > 0) {
          const percent = Math.min(100, Math.round((receivedBytes / totalBytes) * 100));
          if (percent !== lastPercent) {
            lastPercent = percent;
            updateProgressUI({
              percent,
              downloadedBytes: receivedBytes,
              totalBytes,
            });
          }
        } else {
          updateProgressUI({
            percent: -1,
            downloadedBytes: receivedBytes,
            totalBytes: 0,
          });
        }
      }
    } else {
      const blobFallback = await response.blob();
      chunks.push(blobFallback);
    }

    updateProgressUI({
      percent: 100,
      customText: 'Preparando instalador...',
    });

    const apkBlob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });

    if (Capacitor.isNativePlatform()) {
      const base64Data = await new Promise((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.onloadend = () => {
          const resultStr = fileReader.result;
          if (typeof resultStr === 'string') {
            resolve(resultStr.split(',')[1]);
          } else {
            reject(new Error('No se pudo codificar el paquete en Base64'));
          }
        };
        fileReader.onerror = () => reject(new Error('Error al leer el archivo descargado'));
        fileReader.readAsDataURL(apkBlob);
      });

      const fileName = 'update.apk';
      await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache,
      });

      const fileUri = await Filesystem.getUri({
        directory: Directory.Cache,
        path: fileName,
      });

      try {
        await NativeInstaller.installApk({ filePath: fileUri.uri });
      } catch {
        const cleanPath = fileUri.uri.replace(/^file:\/\//, '');
        await FileOpener.open({
          filePath: cleanPath,
          contentType: 'application/vnd.android.package-archive',
          mimeType: 'application/vnd.android.package-archive',
          openWithDefault: true,
        });
      }

      await promptInstallReadyModal(fileUri.uri);
    } else {
      // Descarga normal para navegadores web durante desarrollo
      const downloadUrl = window.URL.createObjectURL(apkBlob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'update.apk';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);

      await Swal.fire({
        title: 'Descarga finalizada',
        text: 'Se ha descargado el paquete APK en tu navegador para pruebas.',
        icon: 'success',
        confirmButtonText: 'Aceptar',
        allowOutsideClick: false,
        allowEscapeKey: false,
        customClass: {
          popup: 'dark-swal',
          title: 'dark-swal-title',
          htmlContainer: 'dark-swal-content',
          confirmButton: 'primary-btn dark-swal-confirm',
        },
        buttonsStyling: false,
      });
    }
  } catch (err) {
    console.error('Error durante la actualización del APK:', err);
    const retry = await Swal.fire({
      title: 'Error de descarga',
      text: `No se pudo descargar la actualización: ${err.message || 'Error de conexión'}. ¿Deseas reintentar?`,
      icon: 'error',
      confirmButtonText: 'Reintentar',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showCancelButton: false,
      customClass: {
        popup: 'dark-swal',
        title: 'dark-swal-title',
        htmlContainer: 'dark-swal-content',
        confirmButton: 'primary-btn dark-swal-confirm',
      },
      buttonsStyling: false,
    });

    if (retry.isConfirmed) {
      return downloadAndInstallApk(urlActualizacion);
    }
  }
}

/**
 * 3. Muestra el modal bloqueante de actualización obligatoria con SweetAlert2
 */
export async function showMandatoryUpdateModal(config) {
  const result = await Swal.fire({
    title: 'Nueva versión disponible',
    text: `Es obligatorio actualizar a la versión ${config.version_minima} para continuar utilizando Project Nataly.`,
    icon: 'warning',
    confirmButtonText: 'Actualizar ahora',
    allowOutsideClick: false,
    allowEscapeKey: false,
    showCancelButton: false,
    customClass: {
      popup: 'dark-swal',
      title: 'dark-swal-title',
      htmlContainer: 'dark-swal-content',
      confirmButton: 'primary-btn dark-swal-confirm',
    },
    buttonsStyling: false,
  });

  if (result.isConfirmed) {
    await downloadAndInstallApk(config.url_actualizacion);
  } else {
    // Si por alguna razón se cierra, volver a mostrar
    showMandatoryUpdateModal(config);
  }
}

/**
 * Hook para implementar la actualización obligatoria in-app en componentes React
 */
export function useAppUpdate() {
  const [updateRequired, setUpdateRequired] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [config, setConfig] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const run = async () => {
      if (!supabase) {
        if (isMounted) setIsChecking(false);
        return;
      }

      try {
        // Consulta a la tabla configuracion con .select('version_minima, url_actualizacion').maybeSingle()
        const { data, error } = await supabase
          .from('configuracion')
          .select('version_minima, url_actualizacion')
          .eq('id', 1)
          .maybeSingle();

        if (error) {
          console.warn('No se pudo verificar la versión en Supabase:', error.message);
          return;
        }

        if (data?.version_minima && isUpdateRequired(data.version_minima, CURRENT_VERSION)) {
          if (isMounted) {
            setUpdateRequired(true);
            setConfig(data);
          }
          showMandatoryUpdateModal(data);
        }
      } catch (err) {
        console.error('Error al consultar configuracion en Supabase:', err);
      } finally {
        if (isMounted) {
          setIsChecking(false);
        }
      }
    };

    run();

    return () => {
      isMounted = false;
    };
  }, []);

  return {
    updateRequired,
    isChecking,
    config,
    triggerUpdate: () => config && downloadAndInstallApk(config.url_actualizacion),
  };
}

/**
 * Exportación para compatibilidad hacia atrás
 */
export async function checkAppVersion() {
  try {
    const { data, error } = await supabase
      .from('configuracion')
      .select('version_minima, url_actualizacion')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) return;

    if (data.version_minima && isUpdateRequired(data.version_minima, CURRENT_VERSION)) {
      showMandatoryUpdateModal(data);
    }
  } catch (err) {
    console.error('Error al comprobar versión:', err);
  }
}
