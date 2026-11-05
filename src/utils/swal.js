let swalInstance = null;
let swalPromise = null;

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
    return s.fire(...args);
  },

  mixin(options) {
    return {
      async fire(...args) {
        const s = await getSwal();
        return s.mixin(options).fire(...args);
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
    if (swalInstance) {
      return swalInstance.close(...args);
    }
    return undefined;
  },
};

export default Swal;

