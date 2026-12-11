/**
 * Puente único entre JavaScript (React / Capacitor / Node tests) y el núcleo Rust/WASM.
 * Carga de manera perezosa el binario `nataly_rust_core_bg.wasm` una sola vez.
 */
import initWasm, {
  solve_schedule_wasm,
  generate_report_card_pdf_wasm,
  compute_classroom_rank_wasm,
  build_report_card_model_wasm,
  compute_course_report_cards_wasm,
  generate_schedule_timeline_wasm,
  check_schedule_collision_wasm,
  audit_master_schedule_wasm
} from '../wasm/nataly_rust_core.js';

let initPromise = null;
let wasmReady = false;

export function isRustCoreReady() {
  return wasmReady;
}

async function ensureRustCore() {
  if (wasmReady) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const isBrowserLike =
      typeof window !== 'undefined' && typeof document !== 'undefined';

    if (isBrowserLike) {
      const wasmUrl = new URL('../wasm/nataly_rust_core_bg.wasm', import.meta.url);
      await initWasm({ module_or_path: wasmUrl });
      wasmReady = true;
      return;
    }

    // Ejecución en Node.js (`node --test`): leer binario .wasm desde disco sin usar fetch sobre file://
    const fsSpecifier = 'node:fs/promises';
    const urlSpecifier = 'node:url';
    const [{ readFile }, { fileURLToPath }] = await Promise.all([
      import(/* @vite-ignore */ fsSpecifier),
      import(/* @vite-ignore */ urlSpecifier)
    ]);
    const wasmFileUrl = new URL('../wasm/nataly_rust_core_bg.wasm', import.meta.url);
    const wasmBytes = await readFile(fileURLToPath(wasmFileUrl));
    await initWasm({ module_or_path: wasmBytes });
    wasmReady = true;
  })();

  try {
    await initPromise;
  } catch (err) {
    wasmReady = false;
    initPromise = null;
    throw err;
  }
}

export function preloadRustCore() {
  return ensureRustCore();
}

/**
 * Resuelve en Rust/WASM el horario semanal libre de colisiones de curso, docente y aula.
 * @param {Object} request
 * @returns {Promise<Object>}
 */
export async function solveScheduleWithRust(request) {
  await ensureRustCore();
  const rawJson = solve_schedule_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}

/**
 * Genera en Rust/WASM el PDF vectorial del boletín de notas con logo y firma PNG incrustados.
 * @param {Object} payload
 * @param {Uint8Array|null} logoPngBytes
 * @param {Uint8Array|null} signaturePngBytes
 * @returns {Promise<Uint8Array>}
 */
export async function generateReportCardPdfWithRust(
  payload,
  logoPngBytes = null,
  signaturePngBytes = null
) {
  await ensureRustCore();
  const logoArg = logoPngBytes instanceof Uint8Array && logoPngBytes.length > 0 ? logoPngBytes : null;
  const sigArg = signaturePngBytes instanceof Uint8Array && signaturePngBytes.length > 0 ? signaturePngBytes : null;
  const raw = generate_report_card_pdf_wasm(JSON.stringify(payload), logoArg, sigArg);
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

/**
 * Calcula en Rust/WASM el puesto en el salón de un estudiante.
 */
export async function computeClassroomRankWithRust(request) {
  await ensureRustCore();
  const rawJson = compute_classroom_rank_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}

export function tryComputeClassroomRankWithRustSync(request) {
  if (!wasmReady) return undefined;
  try {
    const rawJson = compute_classroom_rank_wasm(JSON.stringify(request));
    return JSON.parse(rawJson);
  } catch {
    return undefined;
  }
}

/**
 * Construye en Rust/WASM el modelo completo del boletín académico.
 */
export async function buildReportCardModelWithRust(request) {
  await ensureRustCore();
  const rawJson = build_report_card_model_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}

export function tryBuildReportCardModelWithRustSync(request) {
  if (!wasmReady) return undefined;
  try {
    const rawJson = build_report_card_model_wasm(JSON.stringify(request));
    return JSON.parse(rawJson);
  } catch {
    return undefined;
  }
}

/**
 * Calcula en Rust/WASM los rankings y boletines de todo un curso (o varios) en una sola pasada.
 */
export async function computeCourseReportCardsWithRust(request) {
  await ensureRustCore();
  const rawJson = compute_course_report_cards_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}

/**
 * Genera en Rust/WASM la línea de tiempo de franjas horarias y recesos.
 */
export async function generateScheduleTimelineWithRust(request) {
  await ensureRustCore();
  const rawJson = generate_schedule_timeline_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}

export function tryGenerateScheduleTimelineWithRustSync(request) {
  if (!wasmReady) return undefined;
  try {
    const rawJson = generate_schedule_timeline_wasm(JSON.stringify(request));
    return JSON.parse(rawJson);
  } catch {
    return undefined;
  }
}

/**
 * Valida en Rust/WASM conflictos de docente, aula física o curso para un bloque horario.
 */
export async function checkScheduleCollisionWithRust(request) {
  await ensureRustCore();
  const rawJson = check_schedule_collision_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}

export function tryCheckScheduleCollisionWithRustSync(request) {
  if (!wasmReady) return undefined;
  try {
    const rawJson = check_schedule_collision_wasm(JSON.stringify(request));
    return JSON.parse(rawJson);
  } catch {
    return undefined;
  }
}

/**
 * Audita en Rust/WASM todo el horario maestro buscando cruces globales de docente, salón o curso.
 */
export async function auditMasterScheduleWithRust(request) {
  await ensureRustCore();
  const rawJson = audit_master_schedule_wasm(JSON.stringify(request));
  return JSON.parse(rawJson);
}
