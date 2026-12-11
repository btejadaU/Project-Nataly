pub mod academics;
pub mod pdf_report;
pub mod scheduler;

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn solve_schedule_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: scheduler::ScheduleRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer solicitud de horario: {err}")))?;
    let response = scheduler::solve_schedule(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar resultado de horario: {err}")))
}

#[wasm_bindgen]
pub fn generate_report_card_pdf_wasm(
    payload_json: &str,
    logo_png: Option<Vec<u8>>,
    signature_png: Option<Vec<u8>>,
) -> Result<Vec<u8>, JsValue> {
    let payload: pdf_report::ReportCardPayload = serde_json::from_str(payload_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer datos del boletín: {err}")))?;
    pdf_report::generate_report_card_pdf(
        &payload,
        logo_png.as_deref(),
        signature_png.as_deref(),
    )
    .map_err(|err| JsValue::from_str(&format!("Error al generar el PDF del boletín: {err}")))
}

#[wasm_bindgen]
pub fn score_to_letter_grade_wasm(score: Option<f64>, letter_grade: Option<String>) -> String {
    academics::score_to_letter_grade(score, letter_grade.as_deref())
}

#[wasm_bindgen]
pub fn format_institutional_grade_wasm(
    score: Option<f64>,
    settings_json: Option<String>,
    letter_grade: Option<String>,
) -> Result<String, JsValue> {
    let settings: Option<academics::GradingSettingsInput> = match settings_json.as_deref() {
        Some(raw) if !raw.trim().is_empty() && raw.trim() != "null" => {
            Some(serde_json::from_str(raw).map_err(|err| {
                JsValue::from_str(&format!("Error al leer configuración de escala: {err}"))
            })?)
        }
        _ => None,
    };
    Ok(academics::format_institutional_grade(
        score,
        settings.as_ref(),
        letter_grade.as_deref(),
    ))
}

#[wasm_bindgen]
pub fn is_passing_institutional_grade_wasm(
    score: Option<f64>,
    settings_json: Option<String>,
    letter_grade: Option<String>,
) -> Result<bool, JsValue> {
    let settings: Option<academics::GradingSettingsInput> = match settings_json.as_deref() {
        Some(raw) if !raw.trim().is_empty() && raw.trim() != "null" => {
            Some(serde_json::from_str(raw).map_err(|err| {
                JsValue::from_str(&format!("Error al leer configuración de escala: {err}"))
            })?)
        }
        _ => None,
    };
    Ok(academics::is_passing_institutional_grade(
        score,
        settings.as_ref(),
        letter_grade.as_deref(),
    ))
}

#[wasm_bindgen]
pub fn compute_classroom_rank_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: academics::ClassroomRankRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer solicitud de ranking: {err}")))?;
    let response = academics::compute_classroom_rank(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar ranking: {err}")))
}

#[wasm_bindgen]
pub fn build_report_card_model_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: academics::BuildReportCardRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer datos del boletín: {err}")))?;
    let response = academics::build_student_report_card_model(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar modelo del boletín: {err}")))
}

#[wasm_bindgen]
pub fn compute_course_report_cards_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: academics::CourseBatchReportCardsRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer lote de boletines: {err}")))?;
    let response = academics::compute_course_report_cards(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar lote de boletines: {err}")))
}

#[wasm_bindgen]
pub fn generate_schedule_timeline_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: scheduler::TimelineRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer configuración de línea de tiempo: {err}")))?;
    let response = scheduler::generate_schedule_timeline(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar línea de tiempo: {err}")))
}

#[wasm_bindgen]
pub fn check_schedule_collision_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: scheduler::CollisionCheckRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer solicitud de colisión: {err}")))?;
    let response = scheduler::check_schedule_collision(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar colisión: {err}")))
}

#[wasm_bindgen]
pub fn audit_master_schedule_wasm(request_json: &str) -> Result<String, JsValue> {
    let request: scheduler::MasterScheduleAuditRequest = serde_json::from_str(request_json)
        .map_err(|err| JsValue::from_str(&format!("Error al leer auditoría de horario: {err}")))?;
    let response = scheduler::audit_master_schedule(&request);
    serde_json::to_string(&response)
        .map_err(|err| JsValue::from_str(&format!("Error al serializar auditoría de horario: {err}")))
}
