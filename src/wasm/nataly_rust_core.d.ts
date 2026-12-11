/* tslint:disable */
/* eslint-disable */

export function audit_master_schedule_wasm(request_json: string): string;

export function build_report_card_model_wasm(request_json: string): string;

export function check_schedule_collision_wasm(request_json: string): string;

export function compute_classroom_rank_wasm(request_json: string): string;

export function compute_course_report_cards_wasm(request_json: string): string;

export function format_institutional_grade_wasm(score?: number | null, settings_json?: string | null, letter_grade?: string | null): string;

export function generate_report_card_pdf_wasm(payload_json: string, logo_png?: Uint8Array | number[] | null, signature_png?: Uint8Array | number[] | null): Uint8Array;

export function generate_schedule_timeline_wasm(request_json: string): string;

export function is_passing_institutional_grade_wasm(score?: number | null, settings_json?: string | null, letter_grade?: string | null): boolean;

export function score_to_letter_grade_wasm(score?: number | null, letter_grade?: string | null): string;

export function solve_schedule_wasm(request_json: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly audit_master_schedule_wasm: (a: number, b: number) => [number, number, number, number];
    readonly build_report_card_model_wasm: (a: number, b: number) => [number, number, number, number];
    readonly check_schedule_collision_wasm: (a: number, b: number) => [number, number, number, number];
    readonly compute_classroom_rank_wasm: (a: number, b: number) => [number, number, number, number];
    readonly compute_course_report_cards_wasm: (a: number, b: number) => [number, number, number, number];
    readonly format_institutional_grade_wasm: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly generate_report_card_pdf_wasm: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly generate_schedule_timeline_wasm: (a: number, b: number) => [number, number, number, number];
    readonly is_passing_institutional_grade_wasm: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly score_to_letter_grade_wasm: (a: number, b: number, c: number, d: number) => [number, number];
    readonly solve_schedule_wasm: (a: number, b: number) => [number, number, number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
