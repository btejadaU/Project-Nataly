use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    let opt = Option::deserialize(deserializer)?;
    Ok(opt.unwrap_or_default())
}

fn non_empty(opt: Option<&str>) -> Option<&str> {
    opt.map(str::trim).filter(|s| !s.is_empty())
}

fn non_empty_raw(opt: Option<&str>) -> Option<&str> {
    opt.filter(|s| !s.is_empty())
}

fn js_round_half_up(x: f64) -> f64 {
    // JS Math.round(x) === Math.floor(x + 0.5)
    (x + 0.5).floor()
}

fn round_one_decimal(x: f64) -> f64 {
    let r = js_round_half_up(x * 10.0) / 10.0;
    if r == 0.0 { 0.0 } else { r }
}

fn round_two_decimals(x: f64) -> f64 {
    let r = js_round_half_up(x * 100.0) / 100.0;
    if r == 0.0 { 0.0 } else { r }
}

fn letter_to_score(letter: &str) -> Option<f64> {
    match letter.trim().to_ascii_uppercase().as_str() {
        "A" => Some(5.0),
        "B" => Some(4.0),
        "C" => Some(3.0),
        "D" => Some(2.0),
        "F" => Some(1.0),
        _ => None,
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GradingSettingsInput {
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default, alias = "passing_value")]
    pub passing_value: Option<f64>,
}

pub fn score_to_letter_grade(score: Option<f64>, letter_grade: Option<&str>) -> String {
    if let Some(lg) = letter_grade {
        let clean = lg.trim().to_ascii_uppercase();
        if letter_to_score(&clean).is_some() {
            return clean;
        }
    }
    let Some(num) = score else {
        return "—".to_string();
    };
    if !num.is_finite() {
        return "—".to_string();
    }
    if num >= 4.5 {
        "A".to_string()
    } else if num >= 3.5 {
        "B".to_string()
    } else if num >= 3.0 {
        "C".to_string()
    } else if num >= 2.0 {
        "D".to_string()
    } else {
        "F".to_string()
    }
}

pub fn format_institutional_grade(
    score: Option<f64>,
    settings: Option<&GradingSettingsInput>,
    letter_grade: Option<&str>,
) -> String {
    let format = settings
        .and_then(|s| non_empty(s.format.as_deref()))
        .unwrap_or("one_five");

    if format == "a_f" {
        return score_to_letter_grade(score, letter_grade);
    }

    let Some(num) = score else {
        return "—".to_string();
    };
    if !num.is_finite() {
        return "—".to_string();
    }

    if format == "zero_hundred" {
        return format!("{}", js_round_half_up(num) as i64);
    }

    format!("{:.1}", round_one_decimal(num))
}

pub fn is_passing_institutional_grade(
    score: Option<f64>,
    settings: Option<&GradingSettingsInput>,
    letter_grade: Option<&str>,
) -> bool {
    let format = settings
        .and_then(|s| non_empty(s.format.as_deref()))
        .unwrap_or("one_five");
    let default_passing = if format == "zero_hundred" { 60.0 } else { 3.0 };
    let passing_value = settings
        .and_then(|s| s.passing_value)
        .filter(|v| v.is_finite())
        .unwrap_or(default_passing);

    if let Some(num) = score {
        if num.is_finite() {
            return num >= passing_value;
        }
        return false;
    }

    if format == "a_f" {
        if let Some(lg) = letter_grade {
            if let Some(mapped) = letter_to_score(lg) {
                return mapped >= passing_value;
            }
        }
    }
    false
}

fn value_to_clean_str(val: &Value) -> String {
    match val {
        Value::Null => String::new(),
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

pub fn resolve_published_term_number(raw_term: Option<&Value>, fallback: u8) -> u8 {
    if let Some(v) = raw_term {
        let clean = value_to_clean_str(v);
        match clean.as_str() {
            "all" | "4" => return 4,
            "1" => return 1,
            "2" => return 2,
            "3" => return 3,
            _ => {}
        }
    }
    match fallback {
        1..=4 => fallback,
        _ => 1,
    }
}

pub fn to_iso_date_only(raw: Option<&str>) -> Option<String> {
    let trimmed = raw?.trim();
    if trimmed.is_empty() {
        return None;
    }
    let bytes = trimmed.as_bytes();
    if bytes.len() >= 10
        && bytes[0..4].iter().all(u8::is_ascii_digit)
        && bytes[4] == b'-'
        && bytes[5..7].iter().all(u8::is_ascii_digit)
        && bytes[7] == b'-'
        && bytes[8..10].iter().all(u8::is_ascii_digit)
    {
        return Some(trimmed[0..10].to_string());
    }
    None
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AcademicPeriodInput {
    #[serde(default)]
    pub id: Option<Value>,
    #[serde(default, alias = "period_number")]
    pub period_number: Option<Value>,
    #[serde(default, alias = "academic_year")]
    pub academic_year: Option<i32>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default, alias = "start_date")]
    pub start_date: Option<String>,
    #[serde(default, alias = "end_date")]
    pub end_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedAcademicPeriod {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<Value>,
    pub period_number: u8,
    pub academic_year: i32,
    pub name: String,
    pub start_date: String,
    pub end_date: String,
}

pub fn build_default_academic_periods(year: i32) -> Vec<NormalizedAcademicPeriod> {
    let yr = if year > 0 { year } else { 2026 };
    vec![
        NormalizedAcademicPeriod {
            id: None,
            period_number: 1,
            academic_year: yr,
            name: "Periodo 1".to_string(),
            start_date: format!("{yr}-01-15"),
            end_date: format!("{yr}-04-05"),
        },
        NormalizedAcademicPeriod {
            id: None,
            period_number: 2,
            academic_year: yr,
            name: "Periodo 2".to_string(),
            start_date: format!("{yr}-04-06"),
            end_date: format!("{yr}-06-25"),
        },
        NormalizedAcademicPeriod {
            id: None,
            period_number: 3,
            academic_year: yr,
            name: "Periodo 3".to_string(),
            start_date: format!("{yr}-07-01"),
            end_date: format!("{yr}-09-20"),
        },
        NormalizedAcademicPeriod {
            id: None,
            period_number: 4,
            academic_year: yr,
            name: "Periodo 4".to_string(),
            start_date: format!("{yr}-09-21"),
            end_date: format!("{yr}-11-30"),
        },
    ]
}

fn parse_period_number(v: Option<&Value>) -> Option<u8> {
    let val = v?;
    let n = match val {
        Value::Number(num) => num.as_u64()? as i64,
        Value::String(s) => s.trim().parse::<i64>().ok()?,
        _ => return None,
    };
    if (1..=4).contains(&n) {
        Some(n as u8)
    } else {
        None
    }
}

pub fn normalize_academic_periods(
    raw_list: Option<&[AcademicPeriodInput]>,
    fallback_year: i32,
) -> Vec<NormalizedAcademicPeriod> {
    let defaults = build_default_academic_periods(fallback_year);
    let Some(list) = raw_list else {
        return defaults;
    };
    if list.is_empty() {
        return defaults;
    }

    let yr_default = if fallback_year > 0 { fallback_year } else { 2026 };
    let mut by_number: HashMap<u8, NormalizedAcademicPeriod> = HashMap::new();

    for item in list {
        if let Some(num) = parse_period_number(item.period_number.as_ref()) {
            let ac_year = item
                .academic_year
                .filter(|&y| y > 0)
                .unwrap_or(yr_default);
            let name = item
                .name
                .as_deref()
                .filter(|s| !s.is_empty())
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|| format!("Periodo {num}"));
            let start_date: String = item
                .start_date
                .as_deref()
                .unwrap_or("")
                .chars()
                .take(10)
                .collect();
            let end_date: String = item
                .end_date
                .as_deref()
                .unwrap_or("")
                .chars()
                .take(10)
                .collect();
            let id = match &item.id {
                Some(Value::Null) | None => None,
                Some(other) => Some(other.clone()),
            };
            by_number.insert(
                num,
                NormalizedAcademicPeriod {
                    id,
                    period_number: num,
                    academic_year: ac_year,
                    name,
                    start_date,
                    end_date,
                },
            );
        }
    }

    defaults
        .into_iter()
        .map(|def| {
            if let Some(custom) = by_number.get(&def.period_number) {
                if !custom.start_date.is_empty() && !custom.end_date.is_empty() {
                    return custom.clone();
                }
            }
            def
        })
        .collect()
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReportCardConfigInput {
    #[serde(default, alias = "school_name")]
    pub school_name: Option<String>,
    #[serde(default)]
    pub city: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default, alias = "logo_url")]
    pub logo_url: Option<String>,
    #[serde(default, alias = "signature_url")]
    pub signature_url: Option<String>,
    #[serde(default, alias = "signer_title")]
    pub signer_title: Option<String>,
    #[serde(default, alias = "show_signature")]
    pub show_signature: Option<bool>,
    #[serde(default, alias = "guardian_access_enabled")]
    pub guardian_access_enabled: Option<bool>,
    #[serde(default, alias = "published_term")]
    pub published_term: Option<Value>,
    #[serde(default, alias = "template_style")]
    pub template_style: Option<String>,
    #[serde(default, alias = "paper_color")]
    pub paper_color: Option<String>,
    #[serde(default, alias = "header_color")]
    pub header_color: Option<String>,
    #[serde(default, alias = "header_text_color")]
    pub header_text_color: Option<String>,
    #[serde(default, alias = "border_color")]
    pub border_color: Option<String>,
    #[serde(default, alias = "accent_color")]
    pub accent_color: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedReportCardConfig {
    pub school_name: String,
    pub city: String,
    pub phone: String,
    pub subtitle: String,
    pub logo_url: String,
    pub signature_url: String,
    pub signer_title: String,
    pub show_signature: bool,
    pub guardian_access_enabled: bool,
    pub published_term: String,
    pub template_style: String,
    pub paper_color: String,
    pub header_color: String,
    pub header_text_color: String,
    pub border_color: String,
    pub accent_color: String,
}

impl Default for NormalizedReportCardConfig {
    fn default() -> Self {
        Self {
            school_name: "Gimnasio Moderno Americano".to_string(),
            city: "Melgar, Tolima".to_string(),
            phone: "3102303897".to_string(),
            subtitle: "Informe Periódico de Evaluación Académica".to_string(),
            logo_url: "/logo.png".to_string(),
            signature_url: "".to_string(),
            signer_title: "Rectoría / Coordinación Académica".to_string(),
            show_signature: true,
            guardian_access_enabled: true,
            published_term: "1".to_string(),
            template_style: "classic".to_string(),
            paper_color: "#FAF8F0".to_string(),
            header_color: "#2F3542".to_string(),
            header_text_color: "#FFFFFF".to_string(),
            border_color: "#475569".to_string(),
            accent_color: "#334155".to_string(),
        }
    }
}

pub fn normalize_report_card_config(
    raw: Option<&ReportCardConfigInput>,
) -> NormalizedReportCardConfig {
    let def = NormalizedReportCardConfig::default();
    let Some(r) = raw else {
        return def;
    };

    let school_name = non_empty(r.school_name.as_deref())
        .map(str::to_string)
        .unwrap_or(def.school_name);
    let city = non_empty(r.city.as_deref())
        .map(str::to_string)
        .unwrap_or(def.city);
    let phone = non_empty(r.phone.as_deref())
        .map(str::to_string)
        .unwrap_or(def.phone);
    let subtitle = r.subtitle.clone().unwrap_or(def.subtitle);
    let logo_url = r.logo_url.clone().unwrap_or(def.logo_url);
    let signature_url = r.signature_url.clone().unwrap_or(def.signature_url);
    let signer_title = non_empty(r.signer_title.as_deref())
        .map(str::to_string)
        .unwrap_or(def.signer_title);
    let show_signature = r.show_signature.unwrap_or(def.show_signature);
    let guardian_access_enabled = r
        .guardian_access_enabled
        .unwrap_or(def.guardian_access_enabled);
    let published_term = resolve_published_term_number(r.published_term.as_ref(), 1).to_string();
    let template_style = match r.template_style.as_deref() {
        Some("classic") | Some("sober") | Some("compact") => r.template_style.clone().unwrap(),
        _ => def.template_style,
    };

    NormalizedReportCardConfig {
        school_name,
        city,
        phone,
        subtitle,
        logo_url,
        signature_url,
        signer_title,
        show_signature,
        guardian_access_enabled,
        published_term,
        template_style,
        paper_color: r.paper_color.clone().unwrap_or(def.paper_color),
        header_color: r.header_color.clone().unwrap_or(def.header_color),
        header_text_color: r.header_text_color.clone().unwrap_or(def.header_text_color),
        border_color: r.border_color.clone().unwrap_or(def.border_color),
        accent_color: r.accent_color.clone().unwrap_or(def.accent_color),
    }
}

pub fn extract_numeric_grade(grade_val: Option<&Value>) -> Option<f64> {
    let obj = grade_val?.as_object()?;
    if let Some(raw_score) = obj.get("score") {
        match raw_score {
            Value::Number(n) => {
                if let Some(f) = n.as_f64().filter(|v| v.is_finite()) {
                    return Some(f);
                }
            }
            Value::String(s) => {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    if let Ok(f) = trimmed.parse::<f64>() {
                        if f.is_finite() {
                            return Some(f);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    let letter = obj
        .get("letterGrade")
        .or_else(|| obj.get("letter_grade"))
        .and_then(|v| v.as_str());
    if let Some(l) = letter {
        return letter_to_score(l);
    }

    None
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StudentInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub grade_id: Option<String>,
    #[serde(default, alias = "class_group_id")]
    pub class_group_id: Option<String>,
    #[serde(default)]
    pub grade_name: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
}

impl StudentInput {
    fn resolved_course_id(&self) -> &str {
        non_empty_raw(self.grade_id.as_deref())
            .or_else(|| non_empty_raw(self.class_group_id.as_deref()))
            .unwrap_or("")
    }

    fn is_active(&self) -> bool {
        matches!(self.status.as_deref(), Some("Activo") | Some("active"))
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SubjectInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TeacherInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct TeacherAssignmentInput {
    #[serde(default)]
    pub class_group_id: Option<String>,
    #[serde(default)]
    pub subject_id: Option<String>,
    #[serde(default)]
    pub teacher_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    #[serde(default)]
    pub grade_id: Option<String>,
    #[serde(default, alias = "class_group_id")]
    pub class_group_id: Option<String>,
    #[serde(default)]
    pub subject_id: Option<String>,
    #[serde(default, alias = "subject_id")]
    pub snake_subject_id: Option<String>,
    #[serde(default)]
    pub teacher_id: Option<String>,
    #[serde(default)]
    pub teacher_name: Option<String>,
    #[serde(default, alias = "due_date")]
    pub due_date: Option<String>,
    #[serde(default)]
    pub assigned_date: Option<String>,
    #[serde(default, alias = "assigned_at")]
    pub assigned_at: Option<String>,
    #[serde(default)]
    pub student_grades: Option<HashMap<String, Value>>,
}

impl TaskInput {
    fn resolved_course_id(&self) -> &str {
        non_empty_raw(self.grade_id.as_deref())
            .or_else(|| non_empty_raw(self.class_group_id.as_deref()))
            .unwrap_or("")
    }

    fn resolved_subject_id(&self) -> &str {
        non_empty_raw(self.subject_id.as_deref())
            .or_else(|| non_empty_raw(self.snake_subject_id.as_deref()))
            .unwrap_or("")
    }

    fn resolved_effective_date(&self) -> Option<String> {
        let candidate = non_empty_raw(self.due_date.as_deref())
            .or_else(|| non_empty_raw(self.assigned_date.as_deref()))
            .or_else(|| non_empty_raw(self.assigned_at.as_deref()));
        to_iso_date_only(candidate)
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct AttendanceInput {
    #[serde(default)]
    pub student_id: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub date: Option<String>,
}

pub fn resolve_task_period_number(
    task: &TaskInput,
    periods: &[NormalizedAcademicPeriod],
) -> Option<u8> {
    let effective_date = task.resolved_effective_date()?;
    for period in periods {
        if !period.start_date.is_empty()
            && !period.end_date.is_empty()
            && effective_date >= period.start_date
            && effective_date <= period.end_date
        {
            return Some(period.period_number);
        }
    }
    None
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ClassroomRankRequest {
    #[serde(default)]
    pub student_id: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub students: Vec<StudentInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub tasks: Vec<TaskInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub academic_periods: Vec<AcademicPeriodInput>,
    #[serde(default)]
    pub selected_term: Option<Value>,
    #[serde(default)]
    pub fallback_year: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClassroomRankOutput {
    pub rank: Option<usize>,
    pub total_students: usize,
    pub graded_students: usize,
    pub average: Option<f64>,
}

pub fn format_ranking_label(ranking_info: Option<&ClassroomRankOutput>) -> String {
    let Some(info) = ranking_info else {
        return "Sin calcular".to_string();
    };
    if info.total_students == 0 {
        return "Sin calcular".to_string();
    }
    let Some(rank) = info.rank else {
        return format!("En cálculo ({} est.)", info.total_students);
    };
    format!("#{} de {}", rank, info.total_students)
}

struct SubjectScoreBuckets {
    periods: [Vec<f64>; 4],
    unperioded: Vec<f64>,
}

impl SubjectScoreBuckets {
    fn new() -> Self {
        Self {
            periods: [Vec::new(), Vec::new(), Vec::new(), Vec::new()],
            unperioded: Vec::new(),
        }
    }
}

fn compute_course_ranks_map(
    course_id: &str,
    include_student_id: Option<&str>,
    students: &[StudentInput],
    tasks: &[TaskInput],
    periods: &[NormalizedAcademicPeriod],
    active_term_num: u8,
) -> HashMap<String, ClassroomRankOutput> {
    let classmates: Vec<&StudentInput> = students
        .iter()
        .filter(|s| {
            s.resolved_course_id() == course_id
                && (include_student_id.is_some_and(|id| s.id == id) || s.is_active())
        })
        .collect();

    let course_tasks: Vec<(&TaskInput, Option<u8>)> = tasks
        .iter()
        .filter(|t| t.resolved_course_id() == course_id)
        .filter_map(|t| {
            let p_num = resolve_task_period_number(t, periods);
            let is_included = match p_num {
                Some(p) => (1..=active_term_num).contains(&p),
                None => active_term_num == 4,
            };
            if is_included {
                Some((t, p_num))
            } else {
                None
            }
        })
        .collect();

    let mut overalls: Vec<(&str, Option<f64>)> = Vec::with_capacity(classmates.len());

    for student in &classmates {
        let mut by_subject: HashMap<&str, SubjectScoreBuckets> = HashMap::new();
        for &(task, p_num) in &course_tasks {
            let Some(grades_map) = &task.student_grades else {
                continue;
            };
            let Some(numeric) = extract_numeric_grade(grades_map.get(&student.id)) else {
                continue;
            };
            let subject_id = task.resolved_subject_id();
            let bucket = by_subject
                .entry(subject_id)
                .or_insert_with(SubjectScoreBuckets::new);
            if let Some(p) = p_num {
                if (1..=4).contains(&p) {
                    bucket.periods[(p - 1) as usize].push(numeric);
                } else {
                    bucket.unperioded.push(numeric);
                }
            } else {
                bucket.unperioded.push(numeric);
            }
        }

        let mut subject_averages: Vec<f64> = Vec::with_capacity(by_subject.len());
        for bucket in by_subject.values() {
            let mut period_avgs: Vec<f64> = Vec::new();
            for scores in &bucket.periods {
                if !scores.is_empty() {
                    let avg = scores.iter().sum::<f64>() / (scores.len() as f64);
                    period_avgs.push(avg);
                }
            }
            if !period_avgs.is_empty() {
                let subj_avg = period_avgs.iter().sum::<f64>() / (period_avgs.len() as f64);
                subject_averages.push(subj_avg);
            } else if !bucket.unperioded.is_empty() {
                let subj_avg =
                    bucket.unperioded.iter().sum::<f64>() / (bucket.unperioded.len() as f64);
                subject_averages.push(subj_avg);
            }
        }

        let overall = if subject_averages.is_empty() {
            None
        } else {
            Some(subject_averages.iter().sum::<f64>() / (subject_averages.len() as f64))
        };
        overalls.push((student.id.as_str(), overall));
    }

    let graded: Vec<(&str, f64, i64)> = overalls
        .iter()
        .filter_map(|&(id, overall)| {
            overall.map(|val| (id, val, js_round_half_up(val * 10000.0) as i64))
        })
        .collect();

    let total_students = classmates.len();
    let graded_students = graded.len();
    let mut results: HashMap<String, ClassroomRankOutput> = HashMap::with_capacity(total_students);

    for (id, overall) in overalls {
        let output = match overall {
            None => ClassroomRankOutput {
                rank: None,
                total_students,
                graded_students,
                average: None,
            },
            Some(val) => {
                let target_rounded = js_round_half_up(val * 10000.0) as i64;
                let higher_count = graded
                    .iter()
                    .filter(|&&(_, _, r)| r > target_rounded)
                    .count();
                ClassroomRankOutput {
                    rank: Some(higher_count + 1),
                    total_students,
                    graded_students,
                    average: Some(round_two_decimals(val)),
                }
            }
        };
        results.insert(id.to_string(), output);
    }

    results
}

pub fn compute_classroom_rank(req: &ClassroomRankRequest) -> ClassroomRankOutput {
    let Some(target_student) = req.students.iter().find(|s| s.id == req.student_id) else {
        return ClassroomRankOutput {
            rank: None,
            total_students: 0,
            graded_students: 0,
            average: None,
        };
    };

    let active_term_num = resolve_published_term_number(req.selected_term.as_ref(), 4);
    let fallback_year = req.fallback_year.unwrap_or(2026);
    let periods = normalize_academic_periods(Some(&req.academic_periods), fallback_year);
    let course_id = target_student.resolved_course_id();

    let mut ranks = compute_course_ranks_map(
        course_id,
        Some(&req.student_id),
        &req.students,
        &req.tasks,
        &periods,
        active_term_num,
    );

    ranks.remove(&req.student_id).unwrap_or(ClassroomRankOutput {
        rank: None,
        total_students: 0,
        graded_students: 0,
        average: None,
    })
}

fn spanish_char_weight(ch: char) -> (u16, u16) {
    match ch {
        'a' => (100, 0),
        'A' => (100, 1),
        'á' => (100, 2),
        'Á' => (100, 3),
        'b' => (110, 0),
        'B' => (110, 1),
        'c' => (120, 0),
        'C' => (120, 1),
        'd' => (130, 0),
        'D' => (130, 1),
        'e' => (140, 0),
        'E' => (140, 1),
        'é' => (140, 2),
        'É' => (140, 3),
        'f' => (150, 0),
        'F' => (150, 1),
        'g' => (160, 0),
        'G' => (160, 1),
        'h' => (170, 0),
        'H' => (170, 1),
        'i' => (180, 0),
        'I' => (180, 1),
        'í' => (180, 2),
        'Í' => (180, 3),
        'j' => (190, 0),
        'J' => (190, 1),
        'k' => (200, 0),
        'K' => (200, 1),
        'l' => (210, 0),
        'L' => (210, 1),
        'm' => (220, 0),
        'M' => (220, 1),
        'n' => (230, 0),
        'N' => (230, 1),
        'ñ' => (235, 0),
        'Ñ' => (235, 1),
        'o' => (240, 0),
        'O' => (240, 1),
        'ó' => (240, 2),
        'Ó' => (240, 3),
        'p' => (250, 0),
        'P' => (250, 1),
        'q' => (260, 0),
        'Q' => (260, 1),
        'r' => (270, 0),
        'R' => (270, 1),
        's' => (280, 0),
        'S' => (280, 1),
        't' => (290, 0),
        'T' => (290, 1),
        'u' => (300, 0),
        'U' => (300, 1),
        'ú' => (300, 2),
        'Ú' => (300, 3),
        'ü' => (300, 4),
        'Ü' => (300, 5),
        'v' => (310, 0),
        'V' => (310, 1),
        'w' => (320, 0),
        'W' => (320, 1),
        'x' => (330, 0),
        'X' => (330, 1),
        'y' => (340, 0),
        'Y' => (340, 1),
        'z' => (350, 0),
        'Z' => (350, 1),
        '0'..='9' => (50 + (ch as u16 - '0' as u16), 0),
        other if !other.is_alphanumeric() => (10, (other as u32).min(60000) as u16),
        other => (400 + (other as u32).min(60000) as u16, 0),
    }
}

fn cmp_spanish(a: &str, b: &str) -> std::cmp::Ordering {
    let mut it_a = a.chars().map(spanish_char_weight);
    let mut it_b = b.chars().map(spanish_char_weight);
    let mut sec_cmp = std::cmp::Ordering::Equal;

    loop {
        match (it_a.next(), it_b.next()) {
            (Some((pa, sa)), Some((pb, sb))) => {
                if pa != pb {
                    return pa.cmp(&pb);
                }
                if sec_cmp == std::cmp::Ordering::Equal && sa != sb {
                    sec_cmp = sa.cmp(&sb);
                }
            }
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (None, None) => return sec_cmp,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildReportCardRequest {
    #[serde(default)]
    pub student: Option<StudentInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subjects: Vec<SubjectInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub teachers: Vec<TeacherInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub teacher_assignments: Vec<TeacherAssignmentInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub tasks: Vec<TaskInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub attendances: Vec<AttendanceInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub academic_periods: Vec<AcademicPeriodInput>,
    #[serde(default)]
    pub grading_settings: Option<GradingSettingsInput>,
    #[serde(default)]
    pub ranking_info: Option<ClassroomRankOutput>,
    #[serde(default)]
    pub report_card_config: Option<ReportCardConfigInput>,
    #[serde(default)]
    pub selected_term: Option<Value>,
    #[serde(default)]
    pub fallback_year: Option<i32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReportCardSubjectRow {
    pub subject_id: String,
    pub subject_name: String,
    pub teacher_name: String,
    pub period_averages: [Option<f64>; 4],
    pub p1: String,
    pub p2: String,
    pub p3: String,
    pub p4: String,
    pub current_period_numeric: Option<f64>,
    pub current_period_grade: String,
    pub final_numeric: Option<f64>,
    pub final_grade: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StudentReportCardModel {
    pub config: NormalizedReportCardConfig,
    pub periods: Vec<NormalizedAcademicPeriod>,
    pub selected_term: String,
    pub academic_year: String,
    pub term_label: String,
    pub dates_label: String,
    pub student_name: String,
    pub grade_name: String,
    pub classroom_rank: String,
    pub subjects: Vec<ReportCardSubjectRow>,
    pub period_average_numeric: Option<f64>,
    pub period_average: String,
    pub period_absences: usize,
    pub period_tardies: usize,
    pub overall_average_numeric: Option<f64>,
    pub overall_average: String,
    pub absences: usize,
    pub tardies: usize,
}

pub fn build_student_report_card_model(req: &BuildReportCardRequest) -> StudentReportCardModel {
    let cfg = normalize_report_card_config(req.report_card_config.as_ref());
    let fallback_term = resolve_published_term_number(
        Some(&Value::String(cfg.published_term.clone())),
        1,
    );
    let active_term_num = resolve_published_term_number(req.selected_term.as_ref(), fallback_term);
    let effective_term = active_term_num.to_string();
    let fallback_year = req.fallback_year.unwrap_or(2026);
    let periods = normalize_academic_periods(Some(&req.academic_periods), fallback_year);
    let academic_year = periods
        .first()
        .map(|p| p.academic_year.to_string())
        .unwrap_or_else(|| fallback_year.to_string());
    let active_period_obj = periods
        .iter()
        .find(|p| p.period_number == active_term_num)
        .or_else(|| periods.get((active_term_num.saturating_sub(1)) as usize))
        .or_else(|| periods.first());

    let period_dates_label = match active_period_obj {
        Some(p) if !p.start_date.is_empty() && !p.end_date.is_empty() => {
            format!("{} al {}", p.start_date, p.end_date)
        }
        _ => academic_year.clone(),
    };
    let term_label = active_period_obj
        .map(|p| p.name.clone())
        .unwrap_or_else(|| format!("Periodo {active_term_num}"));

    let Some(student) = &req.student else {
        return StudentReportCardModel {
            config: cfg,
            periods,
            selected_term: effective_term,
            academic_year,
            term_label,
            dates_label: period_dates_label,
            student_name: "Estudiante".to_string(),
            grade_name: "Sin asignar".to_string(),
            classroom_rank: "Sin calcular".to_string(),
            subjects: Vec::new(),
            period_average_numeric: None,
            period_average: "—".to_string(),
            period_absences: 0,
            period_tardies: 0,
            overall_average_numeric: None,
            overall_average: "—".to_string(),
            absences: 0,
            tardies: 0,
        };
    };

    let course_id = student.resolved_course_id();
    let student_tasks: Vec<&TaskInput> = req
        .tasks
        .iter()
        .filter(|t| t.resolved_course_id() == course_id)
        .collect();
    let course_assignments: Vec<&TeacherAssignmentInput> = req
        .teacher_assignments
        .iter()
        .filter(|a| a.class_group_id.as_deref().unwrap_or("") == course_id)
        .collect();

    let teachers_by_id: HashMap<&str, &TeacherInput> =
        req.teachers.iter().map(|t| (t.id.as_str(), t)).collect();
    let subjects_by_id: HashMap<&str, &SubjectInput> =
        req.subjects.iter().map(|s| (s.id.as_str(), s)).collect();

    let mut subject_ids_ordered: Vec<&str> = Vec::new();
    let mut seen_subject_ids: HashSet<&str> = HashSet::new();

    for a in &course_assignments {
        if let Some(sid) = non_empty_raw(a.subject_id.as_deref()) {
            if seen_subject_ids.insert(sid) {
                subject_ids_ordered.push(sid);
            }
        }
    }
    for t in &student_tasks {
        let sid = t.resolved_subject_id();
        if !sid.is_empty() && seen_subject_ids.insert(sid) {
            subject_ids_ordered.push(sid);
        }
    }
    if subject_ids_ordered.is_empty() {
        for s in &req.subjects {
            if seen_subject_ids.insert(s.id.as_str()) {
                subject_ids_ordered.push(s.id.as_str());
            }
        }
    }

    let grading_settings = req.grading_settings.as_ref();

    let mut subject_rows: Vec<ReportCardSubjectRow> = subject_ids_ordered
        .into_iter()
        .map(|subject_id| {
            let subject_obj = subjects_by_id.get(subject_id).copied();
            let assignment = course_assignments
                .iter()
                .copied()
                .find(|a| a.subject_id.as_deref() == Some(subject_id));
            let subj_tasks: Vec<&TaskInput> = student_tasks
                .iter()
                .copied()
                .filter(|t| t.resolved_subject_id() == subject_id)
                .collect();

            let teacher_from_assignment = assignment
                .and_then(|a| non_empty_raw(a.teacher_id.as_deref()))
                .and_then(|tid| teachers_by_id.get(tid).copied());
            let teacher_from_task = subj_tasks
                .first()
                .and_then(|t| non_empty_raw(t.teacher_id.as_deref()))
                .and_then(|tid| teachers_by_id.get(tid).copied());

            let teacher_name = teacher_from_assignment
                .and_then(|t| non_empty_raw(t.name.as_deref()))
                .or_else(|| teacher_from_task.and_then(|t| non_empty_raw(t.name.as_deref())))
                .or_else(|| {
                    subj_tasks
                        .first()
                        .and_then(|t| non_empty_raw(t.teacher_name.as_deref()))
                })
                .unwrap_or("Por asignar")
                .to_string();

            let mut by_period: [Vec<f64>; 4] = [Vec::new(), Vec::new(), Vec::new(), Vec::new()];
            let mut unperioded: Vec<f64> = Vec::new();

            for t in &subj_tasks {
                let Some(grades_map) = &t.student_grades else {
                    continue;
                };
                let Some(numeric) = extract_numeric_grade(grades_map.get(&student.id)) else {
                    continue;
                };
                if let Some(p_num) = resolve_task_period_number(t, &periods) {
                    if (1..=4).contains(&p_num) {
                        by_period[(p_num - 1) as usize].push(numeric);
                    } else {
                        unperioded.push(numeric);
                    }
                } else {
                    unperioded.push(numeric);
                }
            }

            let period_averages: [Option<f64>; 4] = [0, 1, 2, 3].map(|idx| {
                let scores = &by_period[idx];
                if scores.is_empty() {
                    None
                } else {
                    Some(scores.iter().sum::<f64>() / (scores.len() as f64))
                }
            });

            let visible_period_averages: [Option<f64>; 4] = [0, 1, 2, 3].map(|idx| {
                let p_num = (idx + 1) as u8;
                if p_num <= active_term_num {
                    period_averages[idx]
                } else {
                    None
                }
            });

            let current_period_numeric = period_averages[(active_term_num - 1) as usize];
            let graded_visible: Vec<f64> = visible_period_averages
                .iter()
                .filter_map(|&v| v)
                .collect();

            let final_numeric = if !graded_visible.is_empty() {
                Some(graded_visible.iter().sum::<f64>() / (graded_visible.len() as f64))
            } else if active_term_num == 4 && !unperioded.is_empty() {
                Some(unperioded.iter().sum::<f64>() / (unperioded.len() as f64))
            } else {
                None
            };

            let fmt = |v: Option<f64>| format_institutional_grade(v, grading_settings, None);

            ReportCardSubjectRow {
                subject_id: subject_id.to_string(),
                subject_name: subject_obj
                    .and_then(|s| non_empty_raw(s.name.as_deref()))
                    .unwrap_or("Asignatura")
                    .to_string(),
                teacher_name,
                period_averages: visible_period_averages,
                p1: fmt(visible_period_averages[0]),
                p2: fmt(visible_period_averages[1]),
                p3: fmt(visible_period_averages[2]),
                p4: fmt(visible_period_averages[3]),
                current_period_numeric,
                current_period_grade: fmt(current_period_numeric),
                final_numeric,
                final_grade: fmt(final_numeric),
            }
        })
        .collect();

    subject_rows.sort_by(|a, b| cmp_spanish(&a.subject_name, &b.subject_name));

    let current_period_scores: Vec<f64> = subject_rows
        .iter()
        .filter_map(|r| r.current_period_numeric)
        .collect();
    let period_average_numeric = if current_period_scores.is_empty() {
        None
    } else {
        Some(current_period_scores.iter().sum::<f64>() / (current_period_scores.len() as f64))
    };
    let period_average =
        format_institutional_grade(period_average_numeric, grading_settings, None);

    let overall_scores: Vec<f64> = subject_rows.iter().filter_map(|r| r.final_numeric).collect();
    let overall_average_numeric = if overall_scores.is_empty() {
        None
    } else {
        Some(overall_scores.iter().sum::<f64>() / (overall_scores.len() as f64))
    };
    let overall_average =
        format_institutional_grade(overall_average_numeric, grading_settings, None);

    let current_start = active_period_obj
        .map(|p| p.start_date.as_str())
        .unwrap_or("");
    let current_end = active_period_obj
        .map(|p| p.end_date.as_str())
        .unwrap_or("");
    let cumulative_start = periods
        .first()
        .map(|p| p.start_date.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(current_start);
    let cumulative_end = if !current_end.is_empty() {
        current_end
    } else {
        periods
            .get(3)
            .map(|p| p.end_date.as_str())
            .unwrap_or("")
    };

    let mut period_absences = 0usize;
    let mut period_tardies = 0usize;
    let mut absences = 0usize;
    let mut tardies = 0usize;

    for a in &req.attendances {
        if a.student_id.as_deref() != Some(student.id.as_str()) {
            continue;
        }
        let status = a.status.as_deref().unwrap_or("");
        let iso_d = to_iso_date_only(a.date.as_deref());

        if !current_start.is_empty() && !current_end.is_empty() {
            if let Some(d) = &iso_d {
                if d.as_str() >= current_start && d.as_str() <= current_end {
                    if status == "ausente" {
                        period_absences += 1;
                    } else if status == "tardanza" {
                        period_tardies += 1;
                    }
                }
            }
        }

        let in_cumulative = if cumulative_start.is_empty() || cumulative_end.is_empty() {
            true
        } else if let Some(d) = &iso_d {
            d.as_str() >= cumulative_start && d.as_str() <= cumulative_end
        } else {
            false
        };

        if in_cumulative {
            if status == "ausente" {
                absences += 1;
            } else if status == "tardanza" {
                tardies += 1;
            }
        }
    }

    StudentReportCardModel {
        config: cfg,
        periods,
        selected_term: effective_term,
        academic_year,
        term_label,
        dates_label: period_dates_label,
        student_name: non_empty_raw(student.name.as_deref())
            .unwrap_or("Estudiante")
            .to_string(),
        grade_name: non_empty_raw(student.grade_name.as_deref())
            .unwrap_or("Curso")
            .to_string(),
        classroom_rank: format_ranking_label(req.ranking_info.as_ref()),
        subjects: subject_rows,
        period_average_numeric,
        period_average,
        period_absences,
        period_tardies,
        overall_average_numeric,
        overall_average,
        absences,
        tardies,
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CourseBatchReportCardsRequest {
    #[serde(default)]
    pub course_id: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub students: Vec<StudentInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subjects: Vec<SubjectInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub teachers: Vec<TeacherInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub teacher_assignments: Vec<TeacherAssignmentInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub tasks: Vec<TaskInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub attendances: Vec<AttendanceInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub academic_periods: Vec<AcademicPeriodInput>,
    #[serde(default)]
    pub grading_settings: Option<GradingSettingsInput>,
    #[serde(default)]
    pub report_card_config: Option<ReportCardConfigInput>,
    #[serde(default)]
    pub selected_term: Option<Value>,
    #[serde(default)]
    pub fallback_year: Option<i32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CourseBatchReportCardItem {
    pub student_id: String,
    pub ranking_info: ClassroomRankOutput,
    pub model: StudentReportCardModel,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CourseBatchReportCardsResponse {
    pub rankings: HashMap<String, ClassroomRankOutput>,
    pub items: Vec<CourseBatchReportCardItem>,
}

pub fn compute_course_report_cards(
    req: &CourseBatchReportCardsRequest,
) -> CourseBatchReportCardsResponse {
    let cfg = normalize_report_card_config(req.report_card_config.as_ref());
    let fallback_term = resolve_published_term_number(
        Some(&Value::String(cfg.published_term.clone())),
        1,
    );
    let active_term_num = resolve_published_term_number(req.selected_term.as_ref(), fallback_term);
    let fallback_year = req.fallback_year.unwrap_or(2026);
    let periods = normalize_academic_periods(Some(&req.academic_periods), fallback_year);

    let target_course = non_empty_raw(req.course_id.as_deref());
    let mut course_ids: Vec<&str> = Vec::new();
    let mut seen_courses: HashSet<&str> = HashSet::new();

    if let Some(cid) = target_course {
        course_ids.push(cid);
    } else {
        for s in &req.students {
            let cid = s.resolved_course_id();
            if !cid.is_empty() && seen_courses.insert(cid) {
                course_ids.push(cid);
            }
        }
    }

    let mut all_rankings: HashMap<String, ClassroomRankOutput> = HashMap::new();
    for cid in &course_ids {
        let course_ranks = compute_course_ranks_map(
            cid,
            None,
            &req.students,
            &req.tasks,
            &periods,
            active_term_num,
        );
        all_rankings.extend(course_ranks);
    }

    let target_students: Vec<&StudentInput> = req
        .students
        .iter()
        .filter(|s| {
            let course_ok = match target_course {
                Some(cid) => s.resolved_course_id() == cid,
                None => true,
            };
            course_ok && s.is_active()
        })
        .collect();

    let mut items: Vec<CourseBatchReportCardItem> = Vec::with_capacity(target_students.len());
    for student in target_students {
        let rank_info = all_rankings
            .get(&student.id)
            .cloned()
            .unwrap_or(ClassroomRankOutput {
                rank: None,
                total_students: 0,
                graded_students: 0,
                average: None,
            });
        let single_req = BuildReportCardRequest {
            student: Some(student.clone()),
            subjects: req.subjects.clone(),
            teachers: req.teachers.clone(),
            teacher_assignments: req.teacher_assignments.clone(),
            tasks: req.tasks.clone(),
            attendances: req.attendances.clone(),
            academic_periods: req.academic_periods.clone(),
            grading_settings: req.grading_settings.clone(),
            ranking_info: Some(rank_info.clone()),
            report_card_config: req.report_card_config.clone(),
            selected_term: Some(Value::String(active_term_num.to_string())),
            fallback_year: Some(fallback_year),
        };
        let model = build_student_report_card_model(&single_req);
        items.push(CourseBatchReportCardItem {
            student_id: student.id.clone(),
            ranking_info: rank_info,
            model,
        });
    }

    CourseBatchReportCardsResponse {
        rankings: all_rankings,
        items,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn institutional_scales_and_rounding_match_js_rules() {
        let one_five = GradingSettingsInput {
            format: Some("one_five".into()),
            passing_value: Some(3.0),
        };
        assert_eq!(format_institutional_grade(Some(4.25), Some(&one_five), None), "4.3");
        assert_eq!(format_institutional_grade(None, Some(&one_five), None), "—");
        assert!(is_passing_institutional_grade(Some(3.0), Some(&one_five), None));
        assert!(!is_passing_institutional_grade(Some(2.9), Some(&one_five), None));

        let zero_hundred = GradingSettingsInput {
            format: Some("zero_hundred".into()),
            passing_value: Some(60.0),
        };
        assert_eq!(format_institutional_grade(Some(59.6), Some(&zero_hundred), None), "60");
        assert!(!is_passing_institutional_grade(Some(59.0), Some(&zero_hundred), None));
        assert!(is_passing_institutional_grade(Some(60.0), Some(&zero_hundred), None));

        let af = GradingSettingsInput {
            format: Some("a_f".into()),
            passing_value: Some(3.0),
        };
        assert_eq!(format_institutional_grade(Some(4.6), Some(&af), None), "A");
        assert_eq!(format_institutional_grade(None, Some(&af), Some("b")), "B");
        assert!(is_passing_institutional_grade(None, Some(&af), Some("C")));
        assert!(!is_passing_institutional_grade(None, Some(&af), Some("D")));
    }

    #[test]
    fn computes_classroom_rank_with_ties_and_report_card_model_in_spanish_order() {
        let periods = vec![
            AcademicPeriodInput {
                period_number: Some(json!(1)),
                academic_year: Some(2026),
                name: Some("Periodo 1".into()),
                start_date: Some("2026-01-15".into()),
                end_date: Some("2026-04-05".into()),
                ..Default::default()
            },
            AcademicPeriodInput {
                period_number: Some(json!(2)),
                academic_year: Some(2026),
                name: Some("Periodo 2".into()),
                start_date: Some("2026-04-06".into()),
                end_date: Some("2026-06-25".into()),
                ..Default::default()
            },
        ];

        let students = vec![
            StudentInput {
                id: "est-1".into(),
                name: Some("Ana".into()),
                grade_id: Some("c1".into()),
                grade_name: Some("6A".into()),
                status: Some("Activo".into()),
                ..Default::default()
            },
            StudentInput {
                id: "est-2".into(),
                name: Some("Luis".into()),
                grade_id: Some("c1".into()),
                grade_name: Some("6A".into()),
                status: Some("Activo".into()),
                ..Default::default()
            },
            StudentInput {
                id: "est-3".into(),
                name: Some("Sofía".into()),
                grade_id: Some("c1".into()),
                grade_name: Some("6A".into()),
                status: Some("Activo".into()),
                ..Default::default()
            },
        ];

        let mut g1 = HashMap::new();
        g1.insert("est-1".into(), json!({ "score": 4.8 }));
        g1.insert("est-2".into(), json!({ "score": 3.5 }));
        g1.insert("est-3".into(), json!({ "score": 4.8 }));

        let tasks = vec![TaskInput {
            grade_id: Some("c1".into()),
            subject_id: Some("etica".into()),
            due_date: Some("2026-02-10".into()),
            student_grades: Some(g1),
            ..Default::default()
        }];

        let rank1 = compute_classroom_rank(&ClassroomRankRequest {
            student_id: "est-1".into(),
            students: students.clone(),
            tasks: tasks.clone(),
            academic_periods: periods.clone(),
            selected_term: Some(json!("1")),
            fallback_year: Some(2026),
        });
        let rank2 = compute_classroom_rank(&ClassroomRankRequest {
            student_id: "est-2".into(),
            students: students.clone(),
            tasks: tasks.clone(),
            academic_periods: periods.clone(),
            selected_term: Some(json!("1")),
            fallback_year: Some(2026),
        });

        assert_eq!(rank1.rank, Some(1));
        assert_eq!(rank1.average, Some(4.8));
        assert_eq!(rank2.rank, Some(3));

        let batch = compute_course_report_cards(&CourseBatchReportCardsRequest {
            course_id: Some("c1".into()),
            students,
            subjects: vec![
                SubjectInput { id: "mat".into(), name: Some("Matemáticas".into()) },
                SubjectInput { id: "etica".into(), name: Some("Ética".into()) },
                SubjectInput { id: "alg".into(), name: Some("Álgebra".into()) },
            ],
            teachers: vec![TeacherInput { id: "p1".into(), name: Some("Prof. Ana".into()) }],
            teacher_assignments: vec![
                TeacherAssignmentInput {
                    class_group_id: Some("c1".into()),
                    subject_id: Some("mat".into()),
                    teacher_id: Some("p1".into()),
                },
                TeacherAssignmentInput {
                    class_group_id: Some("c1".into()),
                    subject_id: Some("etica".into()),
                    teacher_id: Some("p1".into()),
                },
                TeacherAssignmentInput {
                    class_group_id: Some("c1".into()),
                    subject_id: Some("alg".into()),
                    teacher_id: Some("p1".into()),
                },
            ],
            tasks,
            attendances: vec![AttendanceInput {
                student_id: Some("est-1".into()),
                status: Some("ausente".into()),
                date: Some("2026-03-01".into()),
            }],
            academic_periods: periods,
            grading_settings: None,
            report_card_config: None,
            selected_term: Some(json!("1")),
            fallback_year: Some(2026),
        });

        assert_eq!(batch.items.len(), 3);
        let names: Vec<&str> = batch.items[0]
            .model
            .subjects
            .iter()
            .map(|s| s.subject_name.as_str())
            .collect();
        assert_eq!(names, vec!["Álgebra", "Ética", "Matemáticas"]);
        assert_eq!(batch.items[0].model.period_absences, 1);
    }
}
