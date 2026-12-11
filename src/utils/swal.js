let swalInstance = null;
let swalPromise = null;

const DESTRUCTIVE_CONFIRM_COLORS = new Set(['#e11d48', '#dc2626', '#ef4444']);
const SWAL_HOST_ID = 'nataly-swal-host';

async function getSwal() {
  if (swalInstance) return swalInstance;
  if (!swalPromise) {
    swalPromise = import('sweetalert2').then((mod) => {
      swalInstance = mod.default || mod;
      return swalInstance;
    });
  }
  return swalPromise;
}

function normalizeSwalInput(rawArgs) {
  if (rawArgs.length === 0) return {};
  if (rawArgs.length === 1 && rawArgs[0] && typeof rawArgs[0] === 'object' && !Array.isArray(rawArgs[0])) {
    return { ...rawArgs[0] };
  }
  const [title, html, icon] = rawArgs;
  const opts = {};
  if (title !== undefined) opts.title = title;
  if (html !== undefined) opts.html = html;
  if (icon !== undefined) opts.icon = icon;
  return opts;
}

/**
 * Construye las opciones estandarizadas en tema claro para SweetAlert2 en Project Nataly.
 * Exportada como función pura para facilitar pruebas unitarias.
 */
export function buildNatalySwalOptions(...rawArgs) {
  const opts = normalizeSwalInput(rawArgs);
  const isToast = Boolean(opts.toast);
  const confirmColor = String(opts.confirmButtonColor || '').trim().toLowerCase();
  const isDanger = opts.variant === 'danger' || DESTRUCTIVE_CONFIRM_COLORS.has(confirmColor);

  const userCustomClass = opts.customClass && typeof opts.customClass === 'object' ? opts.customClass : {};

  // Limpiar clases de botón primario heredadas si algún caller las pasara
  const cleanClass = (cls, fallback) => {
    const str = String(cls || '').trim();
    if (!str) return fallback;
    const filtered = str
      .split(/\s+/)
      .filter((token) => token && token !== 'primary-btn')
      .join(' ');
    return filtered || fallback;
  };

  const baseCustomClass = isToast
    ? {
        popup: cleanClass(userCustomClass.popup, 'nataly-swal-toast'),
        title: cleanClass(userCustomClass.title, 'nataly-swal-toast-title'),
        htmlContainer: cleanClass(userCustomClass.htmlContainer, 'nataly-swal-toast-content'),
      }
    : {
        popup: cleanClass(userCustomClass.popup, 'nataly-swal'),
        title: cleanClass(userCustomClass.title, 'nataly-swal-title'),
        htmlContainer: cleanClass(userCustomClass.htmlContainer, 'nataly-swal-content'),
        confirmButton: cleanClass(
          userCustomClass.confirmButton,
          isDanger ? 'nataly-swal-confirm nataly-swal-confirm--danger' : 'nataly-swal-confirm'
        ),
        cancelButton: cleanClass(userCustomClass.cancelButton, 'nataly-swal-cancel'),
      };

  const mergedCustomClass = {
    ...userCustomClass,
    ...baseCustomClass,
  };

  const {
    variant: _variant,
    preserveBackground,
    confirmButtonColor: _confirmColor,
    cancelButtonColor: _cancelColor,
    background: userBackground,
    ...restOpts
  } = opts;

  const finalOptions = {
    ...restOpts,
    buttonsStyling: false,
    customClass: mergedCustomClass,
  };

  if (preserveBackground && userBackground !== undefined) {
    finalOptions.background = userBackground;
  }

  if (!isToast && finalOptions.backdrop === undefined) {
    finalOptions.backdrop = 'rgba(15, 23, 42, 0.5)';
  }

  return finalOptions;
}

function getSwalHostElement() {
  if (
    typeof document === 'undefined' ||
    typeof HTMLDialogElement === 'undefined' ||
    typeof HTMLDialogElement.prototype?.showModal !== 'function'
  ) {
    return null;
  }

  let host = document.getElementById(SWAL_HOST_ID);
  if (!host) {
    host = document.createElement('dialog');
    host.id = SWAL_HOST_ID;
    host.className = 'nataly-swal-host';
    host.addEventListener('cancel', (event) => {
      // Permitir que SweetAlert2 gestione allowEscapeKey internamente sin que el <dialog> cierre por fuera
      event.preventDefault();
    });
    document.body.appendChild(host);
  }
  return host;
}

function scheduleSwalHostCleanup(host) {
  if (!host) return;
  queueMicrotask(() => {
    if (host.open && !host.querySelector('.swal2-container')) {
      host.close();
    }
  });
}

function prepareSwalInvocationOptions(rawArgs, baseOptions = null) {
  const normalized = normalizeSwalInput(rawArgs);
  const combined = baseOptions ? { ...baseOptions, ...normalized } : normalized;
  const built = buildNatalySwalOptions(combined);

  if (built.toast || built.target) {
    return built;
  }

  const host = getSwalHostElement();
  if (!host) {
    return built;
  }

  try {
    if (!host.open) {
      host.showModal();
    }
    const userDidDestroy = built.didDestroy;
    return {
      ...built,
      target: host,
      didDestroy: (...destroyArgs) => {
        if (typeof userDidDestroy === 'function') {
          userDidDestroy(...destroyArgs);
        }
        scheduleSwalHostCleanup(host);
      },
    };
  } catch {
    return built;
  }
}

const Swal = {
  DismissReason: Object.freeze({
    cancel: 'cancel',
    backdrop: 'backdrop',
    close: 'close',
    esc: 'esc',
    timer: 'timer',
  }),

  async fire(...args) {
    const s = await getSwal();
    const options = prepareSwalInvocationOptions(args);
    return s.fire(options);
  },

  mixin(baseOptions = {}) {
    return {
      async fire(...args) {
        const s = await getSwal();
        const options = prepareSwalInvocationOptions(args, baseOptions);
        return s.fire(options);
      },
    };
  },

  showLoading(...args) {
    if (swalInstance) {
      return swalInstance.showLoading(...args);
    }
    return getSwal().then((s) => s.showLoading(...args));
  },

  close(...args) {
    const res = swalInstance ? swalInstance.close(...args) : undefined;
    if (typeof document !== 'undefined') {
      scheduleSwalHostCleanup(document.getElementById(SWAL_HOST_ID));
    }
    return res;
  },
};

export default Swal;
