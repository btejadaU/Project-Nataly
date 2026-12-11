/**
 * Vincula el ciclo de vida modal de un elemento <dialog> nativo (apertura con showModal,
 * sincronización de cancel/close y limpieza segura frente a StrictMode de React).
 */
export function bindDialogModalLifecycle({
  dialog,
  closedByRef,
  closeOnEscapeRef,
  onCancelRef,
  onCloseRef,
  openDialog,
  onBeforeClose,
}) {
  if (!dialog) return () => {};

  const initialClosedBy = closedByRef?.current;
  if (initialClosedBy && typeof dialog.setAttribute === 'function') {
    dialog.setAttribute('closedby', initialClosedBy);
  }

  if (typeof openDialog === 'function') {
    openDialog(dialog);
  } else if (!dialog.open && typeof dialog.showModal === 'function') {
    try {
      dialog.showModal();
    } catch {
      // Ignorar si ya fue abierto por otro ciclo de render
    }
  }

  const handleCancel = (event) => {
    const shouldCloseOnEscape = closeOnEscapeRef ? Boolean(closeOnEscapeRef.current) : true;
    onCancelRef?.current?.(event);
    if (!shouldCloseOnEscape || event.defaultPrevented) {
      event.preventDefault();
    }
  };

  const handleClose = (event) => {
    if (event?.target && event.target !== dialog) return;
    // Invariante crítico: si dialog.open sigue siendo true, este evento 'close' proviene
    // de un dialog.close() previo (p. ej. cleanup simulado de React StrictMode) antes de
    // que setup volviera a abrirlo con showModal(). Ignorarlo por completo.
    if (dialog.open) return;
    onBeforeClose?.();
    onCloseRef?.current?.();
  };

  dialog.addEventListener('cancel', handleCancel);
  dialog.addEventListener('close', handleClose);

  return () => {
    dialog.removeEventListener('cancel', handleCancel);
    dialog.removeEventListener('close', handleClose);
    if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  };
}
