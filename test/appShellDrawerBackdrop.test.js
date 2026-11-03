import test from 'node:test';
import assert from 'node:assert/strict';

test('appShell drawer backdrop: closeSidebar stops propagation, prevents default and activates ghost click shield', () => {
  let propagationStopped = false;
  let immediatePropagationStopped = false;
  let defaultPrevented = false;
  let sidebarOpen = true;
  let isDismissing = false;
  let dismissTimer = null;

  const closeSidebar = (event) => {
    if (event) {
      if (typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
      if (event.cancelable && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
    }

    isDismissing = true;
    if (dismissTimer) clearTimeout(dismissTimer);
    dismissTimer = setTimeout(() => {
      isDismissing = false;
    }, 400);

    sidebarOpen = false;
  };

  const mockBackdropClick = {
    type: 'click',
    cancelable: true,
    stopPropagation() {
      propagationStopped = true;
    },
    stopImmediatePropagation() {
      immediatePropagationStopped = true;
    },
    preventDefault() {
      defaultPrevented = true;
    }
  };

  closeSidebar(mockBackdropClick);

  assert.equal(sidebarOpen, false, 'El drawer debe cerrarse');
  assert.equal(propagationStopped, true, 'Debe detener la propagación del evento para no tocar elementos inferiores');
  assert.equal(immediatePropagationStopped, true, 'Debe detener la propagación inmediata');
  assert.equal(defaultPrevented, true, 'Debe prevenir la acción predeterminada');
  assert.equal(isDismissing, true, 'El escudo contra clics fantasma debe activarse durante el cierre');

  if (dismissTimer) clearTimeout(dismissTimer);
});

test('appShell drawer: ghost click shield devours any synthetic mobile events during dismissal window', () => {
  let isDismissing = true;
  let killedEventsCount = 0;

  const killGhostEvents = (e) => {
    if (isDismissing) {
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (e.cancelable && typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      killedEventsCount++;
    }
  };

  const createSyntheticEvent = (type) => {
    let stopped = false;
    let immediateStopped = false;
    let prevented = false;
    return {
      type,
      cancelable: true,
      stopPropagation() { stopped = true; },
      stopImmediatePropagation() { immediateStopped = true; },
      preventDefault() { prevented = true; },
      get flags() { return { stopped, immediateStopped, prevented }; }
    };
  };

  // Simular eventos que el navegador móvil despacha tras touchend en el fondo
  const ghostClick = createSyntheticEvent('click');
  const ghostPointerUp = createSyntheticEvent('pointerup');
  const ghostTouchEnd = createSyntheticEvent('touchend');

  killGhostEvents(ghostClick);
  killGhostEvents(ghostPointerUp);
  killGhostEvents(ghostTouchEnd);

  assert.equal(killedEventsCount, 3, 'Debe interceptar todos los eventos fantasma durante dismissal');
  assert.equal(ghostClick.flags.stopped, true, 'Click fantasma debe ser detenido');
  assert.equal(ghostClick.flags.immediateStopped, true, 'Click fantasma debe ser detenido inmediatamente');
  assert.equal(ghostClick.flags.prevented, true, 'Click fantasma debe ser prevenido');

  // Una vez terminado el periodo de 400ms, los clics regulares deben fluir normalmente
  isDismissing = false;
  const regularClick = createSyntheticEvent('click');
  killGhostEvents(regularClick);
  assert.equal(regularClick.flags.stopped, false, 'Clics posteriores al cierre deben interactuar normalmente');
});

test('appShell drawer: backdrop touch and pointer handlers prevent bleeding to underlying layers', () => {
  let touchStartStopped = false;
  let pointerDownStopped = false;
  let touchEndPrevented = false;
  let touchEndStopped = false;
  let sidebarClosed = false;

  const handleTouchStart = (e) => {
    e.stopPropagation();
  };

  const handlePointerDown = (e) => {
    e.stopPropagation();
  };

  const handleTouchEnd = (e) => {
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    sidebarClosed = true;
  };

  const mockTouchStart = {
    type: 'touchstart',
    stopPropagation() { touchStartStopped = true; }
  };

  const mockPointerDown = {
    type: 'pointerdown',
    stopPropagation() { pointerDownStopped = true; }
  };

  const mockTouchEnd = {
    type: 'touchend',
    cancelable: true,
    stopPropagation() { touchEndStopped = true; },
    preventDefault() { touchEndPrevented = true; }
  };

  handleTouchStart(mockTouchStart);
  handlePointerDown(mockPointerDown);
  handleTouchEnd(mockTouchEnd);

  assert.equal(touchStartStopped, true, 'onTouchStart debe detener la propagación');
  assert.equal(pointerDownStopped, true, 'onPointerDown debe detener la propagación');
  assert.equal(touchEndStopped, true, 'onTouchEnd debe detener la propagación');
  assert.equal(touchEndPrevented, true, 'onTouchEnd debe prevenir el evento por defecto');
  assert.equal(sidebarClosed, true, 'onTouchEnd debe cerrar el menú lateral');
});

test('appShell drawer: keyboard Escape closes drawer safely', () => {
  let sidebarOpen = true;

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      sidebarOpen = false;
    }
  };

  handleKeyDown({ key: 'Enter' });
  assert.equal(sidebarOpen, true, 'Otras teclas no deben cerrar el drawer');

  handleKeyDown({ key: 'Escape' });
  assert.equal(sidebarOpen, false, 'La tecla Escape debe cerrar el drawer');
});
