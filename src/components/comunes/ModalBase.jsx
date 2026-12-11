import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { activateGhostEventShield } from '../../utils/useScrollLock';
import { bindDialogModalLifecycle } from '../../utils/dialogLifecycle';

const SIZE_CLASSES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
};

function isPointerOutsideRect(event, rect) {
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/**
 * Componente base unificado para todos los modales de Project Nataly.
 * Usa el elemento nativo <dialog> en top layer (showModal), manejo nativo de Esc/foco,
 * cierre por clic exterior (closedby="any" + fallback) y contención de scroll.
 */
export function ModalBase({
  isOpen,
  onClose,
  onCancel,
  size = 'lg',
  labelledBy,
  ariaLabel,
  closeOnBackdrop = true,
  closeOnEscape = true,
  preventClose = false,
  panelClassName = '',
  children,
}) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const onCancelRef = useRef(onCancel);
  const fallbackId = useId();

  const effectiveCloseOnBackdrop = !preventClose && closeOnBackdrop;
  const effectiveCloseOnEscape = !preventClose && closeOnEscape;
  const closedByValue =
    preventClose || (!closeOnBackdrop && !closeOnEscape)
      ? 'none'
      : effectiveCloseOnBackdrop
        ? 'any'
        : 'closerequest';

  const closeOnEscapeRef = useRef(effectiveCloseOnEscape);
  const closedByValueRef = useRef(closedByValue);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    closeOnEscapeRef.current = effectiveCloseOnEscape;
  }, [effectiveCloseOnEscape]);

  useEffect(() => {
    closedByValueRef.current = closedByValue;
  }, [closedByValue]);

  // Efecto 1: ciclo de vida de apertura/cierre dependiente únicamente de isOpen
  useEffect(() => {
    if (!isOpen) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    return bindDialogModalLifecycle({
      dialog,
      closedByRef: closedByValueRef,
      closeOnEscapeRef,
      onCancelRef,
      onCloseRef,
      openDialog: () => {
        if (!dialog.open && typeof dialog.showModal === 'function') {
          try {
            dialog.showModal();
          } catch {
            // Ignorar si ya fue abierto por otro ciclo de render
          }
        }
      },
      onBeforeClose: () => activateGhostEventShield(350),
    });
  }, [isOpen]);

  // Efecto 2: sincronización in-place de closedby sin cerrar ni reabrir el <dialog>
  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.setAttribute('closedby', closedByValue);
    }
  }, [isOpen, closedByValue]);

  // Efecto 3: fallback obligatorio para navegadores sin soporte nativo de <dialog closedby>
  useEffect(() => {
    if (!isOpen || !effectiveCloseOnBackdrop) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
    if (supportsClosedBy) return undefined;

    let pressedOutside = false;

    const handlePointerDown = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) {
        pressedOutside = false;
        return;
      }
      pressedOutside = isPointerOutsideRect(event, dialog.getBoundingClientRect());
    };

    const handlePointerUp = (event) => {
      if (
        pressedOutside &&
        isPointerOutsideRect(event, dialog.getBoundingClientRect()) &&
        dialog.open
      ) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);

    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isOpen, effectiveCloseOnBackdrop]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.lg;

  return createPortal(
    <dialog
      ref={dialogRef}
      id={`nataly-modal-${fallbackId}`}
      aria-labelledby={labelledBy || undefined}
      aria-label={!labelledBy ? ariaLabel : undefined}
      className={`nataly-modal-dialog w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-3rem)] ${sizeClass} animate-in zoom-in-95 duration-150 ${panelClassName}`.trim()}
    >
      {children}
    </dialog>,
    document.body
  );
}

/**
 * Cabecera estándar blanca para los modales de Project Nataly.
 */
export function EncabezadoModalBase({
  title,
  titleId,
  subtitle,
  badge,
  icon,
  iconBoxClassName = 'bg-slate-100 border border-slate-200/80 text-slate-700',
  onClose,
  closeLabel = 'Cerrar modal',
  closeDisabled = false,
  actions,
  className = '',
}) {
  return (
    <div
      className={`p-5 bg-white border-b border-gray-100 flex items-center justify-between gap-3 shrink-0 ${className}`.trim()}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${iconBoxClassName}`.trim()}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {badge && <div className="mb-1">{badge}</div>}
          <h1
            id={titleId}
            className="text-base sm:text-lg font-black text-slate-900 tracking-tight leading-snug break-words"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-slate-500 font-medium mt-0.5 break-words">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {actions}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
            aria-label={closeLabel}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export default ModalBase;
