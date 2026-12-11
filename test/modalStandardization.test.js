import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildNatalySwalOptions } from '../src/utils/swal.js';
import { bindDialogModalLifecycle } from '../src/utils/dialogLifecycle.js';

function createMockDialog() {
  const listeners = new Map();
  const attributes = new Map();
  const dialog = {
    open: false,
    showModalCalls: 0,
    closeCalls: 0,
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      if (!event.target) event.target = dialog;
      for (const fn of [...(listeners.get(event.type) || [])]) {
        fn(event);
      }
      return !event.defaultPrevented;
    },
    showModal() {
      dialog.showModalCalls += 1;
      dialog.open = true;
    },
    close() {
      if (!dialog.open) return;
      dialog.closeCalls += 1;
      dialog.open = false;
      // Según el estándar HTML, dialog.close() encola el evento 'close' de forma asíncrona
      setTimeout(() => {
        dialog.dispatchEvent({ type: 'close', target: dialog });
      }, 0);
    },
  };
  return dialog;
}

function walkSrcFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSrcFiles(fullPath));
    } else if (/\.(js|jsx|css)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

const MIGRATED_MODAL_FILES = [
  'src/components/admin/modales/ModalesEntidadesAdmin.jsx',
  'src/components/admin/GestionDocentes.jsx',
  'src/components/admin/ModalMatriculaEstudiante.jsx',
  'src/components/admin/ModalMetodologiaCalificacion.jsx',
  'src/components/admin/EditorHorarioSemanal.jsx',
  'src/components/acudiente/ModalDetalleActividad.jsx',
  'src/components/perfil/ModalConfiguracionPerfil.jsx',
  'src/components/docente/ModalAsistenciaDocente.jsx',
  'src/components/docente/ModalNuevaActividadDocente.jsx',
  'src/components/docente/ModalCalificacionDocente.jsx',
  'src/components/docente/ModalApelacionDocente.jsx',
  'src/components/acudiente/ModalCalendarioAsistencia.jsx',
  'src/components/acudiente/ModalTodasLasNotas.jsx',
  'src/components/acudiente/ModalApelacionAcudiente.jsx',
  'src/components/acudiente/ModalResolucionApelacion.jsx',
  'src/components/acudiente/ModalDetalleNota.jsx',
];

describe('Modal & SweetAlert2 Light-Theme Standardization', () => {
  it('buildNatalySwalOptions applies light-theme .nataly-swal defaults and strips inline colors', () => {
    const opts = buildNatalySwalOptions({
      title: 'Guardado',
      text: 'Operación exitosa',
      icon: 'success',
      confirmButtonColor: '#7c3aed',
      cancelButtonColor: '#94a3b8',
    });

    assert.equal(opts.buttonsStyling, false);
    assert.equal(opts.customClass.popup, 'nataly-swal');
    assert.equal(opts.customClass.title, 'nataly-swal-title');
    assert.equal(opts.customClass.htmlContainer, 'nataly-swal-content');
    assert.equal(opts.customClass.confirmButton, 'nataly-swal-confirm');
    assert.equal(opts.customClass.cancelButton, 'nataly-swal-cancel');
    assert.equal(opts.confirmButtonColor, undefined);
    assert.equal(opts.cancelButtonColor, undefined);
    assert.equal(opts.backdrop, 'rgba(15, 23, 42, 0.5)');
  });

  it('buildNatalySwalOptions applies destructive danger class for red confirmButtonColor or variant="danger"', () => {
    const byColor = buildNatalySwalOptions({
      title: '¿Eliminar?',
      confirmButtonColor: '#e11d48',
    });
    assert.equal(byColor.customClass.confirmButton, 'nataly-swal-confirm nataly-swal-confirm--danger');

    const byVariant = buildNatalySwalOptions({
      title: '¿Eliminar?',
      variant: 'danger',
    });
    assert.equal(byVariant.customClass.confirmButton, 'nataly-swal-confirm nataly-swal-confirm--danger');
    assert.equal(byVariant.variant, undefined);
  });

  it('buildNatalySwalOptions configures compact light toast styling when toast is true', () => {
    const toastOpts = buildNatalySwalOptions({
      toast: true,
      title: 'Franja removida',
      icon: 'success',
    });

    assert.equal(toastOpts.customClass.popup, 'nataly-swal-toast');
    assert.equal(toastOpts.customClass.title, 'nataly-swal-toast-title');
    assert.equal(toastOpts.customClass.htmlContainer, 'nataly-swal-toast-content');
    assert.equal(toastOpts.backdrop, undefined);
  });

  it('has zero occurrences of dark-swal anywhere in src/', () => {
    const files = walkSrcFiles(path.resolve('src'));
    const matches = files.filter((file) => fs.readFileSync(file, 'utf8').includes('dark-swal'));
    assert.deepEqual(matches, []);
  });

  it('index.css enforces native <dialog> scroll containment and light .nataly-swal theme', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');

    assert.ok(css.includes('dialog:modal'));
    assert.ok(css.includes('overscroll-behavior: contain'));
    assert.ok(css.includes('dialog::backdrop'));
    assert.ok(css.includes('overflow: hidden'));
    assert.ok(css.includes('.nataly-modal-dialog[open]'));
    assert.ok(css.includes('.nataly-swal'));
    assert.ok(css.includes('.nataly-swal-confirm--danger'));
    assert.ok(css.includes('.nataly-swal-toast'));
  });

  it('BaseModal uses native <dialog>, showModal(), closedby fallback, and avoids redundant ARIA roles', () => {
    const baseModalSrc = fs.readFileSync(path.resolve('src/components/comunes/ModalBase.jsx'), 'utf8');

    assert.ok(baseModalSrc.includes('<dialog'));
    assert.ok(baseModalSrc.includes('dialog.showModal()'));
    assert.ok(baseModalSrc.includes('closedby'));
    assert.ok(baseModalSrc.includes('getBoundingClientRect()'));
    assert.ok(baseModalSrc.includes('activateGhostEventShield'));
    assert.equal(baseModalSrc.includes('role="dialog"'), false);
    assert.equal(baseModalSrc.includes('aria-modal'), false);
    assert.equal(baseModalSrc.includes('useScrollLock('), false);
  });

  it('all 16 migrated modal files use BaseModal and have zero legacy fixed inset-0 overlays', () => {
    for (const relPath of MIGRATED_MODAL_FILES) {
      const content = fs.readFileSync(path.resolve(relPath), 'utf8');
      assert.ok(
        content.includes('ModalBase'),
        `${relPath} debe importar y usar ModalBase`
      );
      assert.equal(
        content.includes('fixed inset-0'),
        false,
        `${relPath} no debe conservar overlays legacy con fixed inset-0`
      );
    }
  });

  it('StrictMode setup -> cleanup -> setup keeps <dialog> open despite queued async close event', async () => {
    const dialog = createMockDialog();
    let onCloseCalls = 0;
    let beforeCloseCalls = 0;

    const closedByRef = { current: 'any' };
    const closeOnEscapeRef = { current: true };
    const onCancelRef = { current: null };
    const onCloseRef = {
      current: () => {
        onCloseCalls += 1;
      },
    };

    const cleanup1 = bindDialogModalLifecycle({
      dialog,
      closedByRef,
      closeOnEscapeRef,
      onCancelRef,
      onCloseRef,
      onBeforeClose: () => {
        beforeCloseCalls += 1;
      },
    });
    assert.equal(dialog.open, true);

    // Simula el cleanup de React StrictMode seguido inmediatamente del segundo setup en el mismo tick
    cleanup1();
    assert.equal(dialog.open, false);

    const cleanup2 = bindDialogModalLifecycle({
      dialog,
      closedByRef,
      closeOnEscapeRef,
      onCancelRef,
      onCloseRef,
      onBeforeClose: () => {
        beforeCloseCalls += 1;
      },
    });
    assert.equal(dialog.open, true);

    // Esperar a que se drene el evento 'close' asíncrono encolado por cleanup1
    await new Promise((resolve) => setTimeout(resolve, 15));

    assert.equal(dialog.open, true, 'El modal debe permanecer abierto tras StrictMode');
    assert.equal(onCloseCalls, 0, 'No debe dispararse onClose por el evento close atrasado');
    assert.equal(beforeCloseCalls, 0);

    cleanup2();
  });

  it('updating closeOnEscape / closedBy refs while open handles cancel without closing <dialog>', async () => {
    const dialog = createMockDialog();
    let onCloseCalls = 0;
    let onCancelCalls = 0;

    const closedByRef = { current: 'any' };
    const closeOnEscapeRef = { current: true };
    const onCancelRef = {
      current: () => {
        onCancelCalls += 1;
      },
    };
    const onCloseRef = {
      current: () => {
        onCloseCalls += 1;
      },
    };

    const cleanup = bindDialogModalLifecycle({
      dialog,
      closedByRef,
      closeOnEscapeRef,
      onCancelRef,
      onCloseRef,
    });

    assert.equal(dialog.showModalCalls, 1);
    assert.equal(dialog.getAttribute('closedby'), 'any');

    // Simula cambio de prop closeOnEscape=false (p. ej. al abrir popover/subvista en AttendanceCalendarModal)
    closeOnEscapeRef.current = false;
    closedByRef.current = 'closerequest';
    dialog.setAttribute('closedby', closedByRef.current);

    let defaultPrevented = false;
    const cancelEvent = {
      type: 'cancel',
      target: dialog,
      get defaultPrevented() {
        return defaultPrevented;
      },
      preventDefault() {
        defaultPrevented = true;
      },
    };
    dialog.dispatchEvent(cancelEvent);

    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(onCancelCalls, 1);
    assert.equal(defaultPrevented, true, 'cancel debe ser prevenido cuando closeOnEscape es false');
    assert.equal(dialog.closeCalls, 0, 'No debe llamarse dialog.close() al cambiar props');
    assert.equal(onCloseCalls, 0);
    assert.equal(dialog.open, true);

    cleanup();
  });

  it('invokes onClose exactly once when the user legitimately dismisses the <dialog>', async () => {
    const dialog = createMockDialog();
    let onCloseCalls = 0;
    let beforeCloseCalls = 0;

    const cleanup = bindDialogModalLifecycle({
      dialog,
      closedByRef: { current: 'any' },
      closeOnEscapeRef: { current: true },
      onCancelRef: { current: null },
      onCloseRef: {
        current: () => {
          onCloseCalls += 1;
        },
      },
      onBeforeClose: () => {
        beforeCloseCalls += 1;
      },
    });

    // Simula cierre nativo del navegador (clic en backdrop o Esc sin preventDefault)
    dialog.close();
    await new Promise((resolve) => setTimeout(resolve, 15));

    assert.equal(dialog.open, false);
    assert.equal(beforeCloseCalls, 1);
    assert.equal(onCloseCalls, 1);

    cleanup();
  });
});
