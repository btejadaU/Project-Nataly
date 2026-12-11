use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Deserialize)]
pub struct TimeSlot {
    pub slot_index: i32,
    pub start_time: String,
    pub end_time: String,
    #[serde(default)]
    pub is_break: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SubjectAssignment {
    pub subject_id: String,
    #[serde(default)]
    pub subject_name: String,
    #[serde(default)]
    pub teacher_id: Option<String>,
    pub weekly_hours: u16,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ExistingBlock {
    pub class_group_id: String,
    #[serde(default)]
    pub salon_id: Option<String>,
    #[serde(default)]
    pub teacher_id: Option<String>,
    #[serde(default)]
    pub subject_id: Option<String>,
    pub day_of_week: u8,
    pub start_time: String,
    pub end_time: String,
    #[serde(default)]
    pub is_break: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ScheduleRequest {
    pub target_course_id: String,
    #[serde(default)]
    pub salon_id: Option<String>,
    pub days: Vec<u8>,
    pub slots: Vec<TimeSlot>,
    pub assignments: Vec<SubjectAssignment>,
    #[serde(default)]
    pub fixed_blocks: Vec<ExistingBlock>,
    #[serde(default)]
    pub seed: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct PlacedBlock {
    pub class_group_id: String,
    pub salon_id: Option<String>,
    pub subject_id: String,
    pub teacher_id: Option<String>,
    pub day_of_week: u8,
    pub slot_index: i32,
    pub start_time: String,
    pub end_time: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct UnplacedSubject {
    pub subject_id: String,
    pub subject_name: String,
    pub missing_hours: u16,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScheduleResponse {
    pub placed_blocks: Vec<PlacedBlock>,
    pub unplaced: Vec<UnplacedSubject>,
    pub total_requested_hours: u16,
    pub total_placed_hours: u16,
    pub complete: bool,
}

fn parse_minutes(raw: &str) -> Option<i32> {
    let trimmed = raw.trim();
    if trimmed.len() < 4 {
        return None;
    }
    let hhmm = if trimmed.len() >= 5 { &trimmed[..5] } else { trimmed };
    let mut parts = hhmm.split(':');
    let hours: i32 = parts.next()?.parse().ok()?;
    let minutes: i32 = parts.next()?.parse().ok()?;
    Some(hours * 60 + minutes)
}

fn ranges_overlap(s_a: i32, e_a: i32, s_b: i32, e_b: i32) -> bool {
    s_a < e_b && e_a > s_b
}

fn norm_opt(value: &Option<String>) -> Option<&str> {
    value.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

fn xorshift32(mut state: u32) -> u32 {
    if state == 0 {
        state = 0x9E37_79B9;
    }
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    state
}

#[derive(Clone)]
struct SlotCell {
    day: u8,
    day_idx: usize,
    slot_pos: usize,
    slot_index: i32,
    start_time: String,
    end_time: String,
    start_min: i32,
    end_min: i32,
}

#[derive(Clone)]
struct UnitDemand {
    assignment_idx: usize,
    weekly_hours: u16,
    teacher_idx: Option<usize>,
    allowed_cells: Vec<usize>,
}

struct SolverContext<'a> {
    cells: &'a [SlotCell],
    units: &'a [UnitDemand],
    assignments: &'a [SubjectAssignment],
    num_days: usize,
    num_slots: usize,
    seed: u32,
    base_day_load: &'a [usize],
    base_subj_day_count: &'a [Vec<usize>],
    max_nodes: usize,
    nodes_visited: usize,
    best_placed: Vec<Option<usize>>,
    best_count: usize,
}

impl<'a> SolverContext<'a> {
    fn is_cell_compatible(
        &self,
        cell_idx: usize,
        teacher_idx: Option<usize>,
        placed: &[Option<usize>],
    ) -> bool {
        let cand_cell = &self.cells[cell_idx];
        for (u_idx, assigned) in placed.iter().enumerate() {
            let Some(other_cell_idx) = assigned else {
                continue;
            };
            if *other_cell_idx == cell_idx {
                return false;
            }
            let other_cell = &self.cells[*other_cell_idx];
            if other_cell.day != cand_cell.day {
                continue;
            }
            if ranges_overlap(
                cand_cell.start_min,
                cand_cell.end_min,
                other_cell.start_min,
                other_cell.end_min,
            ) {
                if teacher_idx.is_some() && self.units[u_idx].teacher_idx == teacher_idx {
                    return false;
                }
                return false;
            }
        }
        true
    }

    fn count_day_stats(
        &self,
        assignment_idx: usize,
        day_idx: usize,
        placed: &[Option<usize>],
    ) -> (usize, usize, Vec<usize>) {
        let mut day_load = self.base_day_load[day_idx];
        let mut subj_count = self.base_subj_day_count[assignment_idx][day_idx];
        let mut subj_slot_positions = Vec::new();
        for (u_idx, assigned) in placed.iter().enumerate() {
            let Some(c_idx) = assigned else {
                continue;
            };
            let c = &self.cells[*c_idx];
            if c.day_idx == day_idx {
                day_load += 1;
                if self.units[u_idx].assignment_idx == assignment_idx {
                    subj_count += 1;
                    subj_slot_positions.push(c.slot_pos);
                }
            }
        }
        (day_load, subj_count, subj_slot_positions)
    }

    fn candidate_cells_ordered(&self, unit_idx: usize, placed: &[Option<usize>]) -> Vec<usize> {
        let unit = &self.units[unit_idx];
        let weekly = self.assignments[unit.assignment_idx].weekly_hours as usize;
        let prefer_max_one_per_day = weekly <= self.num_days;

        let mut scored: Vec<(i32, u32, usize)> = Vec::new();
        for &cell_idx in &unit.allowed_cells {
            if !self.is_cell_compatible(cell_idx, unit.teacher_idx, placed) {
                continue;
            }
            let cell = &self.cells[cell_idx];
            let (day_load, subj_count, subj_positions) =
                self.count_day_stats(unit.assignment_idx, cell.day_idx, placed);

            let mut penalty: i32 = (day_load as i32) * 14;
            if subj_count == 0 {
                penalty += 0;
            } else if subj_count == 1 {
                penalty += if prefer_max_one_per_day { 220 } else { 70 };
                let is_adjacent = subj_positions
                    .iter()
                    .any(|&pos| pos.abs_diff(cell.slot_pos) == 1);
                if is_adjacent {
                    penalty -= 20;
                }
            } else {
                penalty += 900 * (subj_count as i32);
            }

            // Ligero ajuste según distancia al ideal por franja para evitar huecos raros en el día
            let slot_bias = ((cell.slot_pos % self.num_slots.max(1)) as i32) * 2;
            penalty += slot_bias;

            let noise = xorshift32(
                self.seed
                    .wrapping_add((unit_idx as u32).wrapping_mul(131))
                    .wrapping_add((cell_idx as u32).wrapping_mul(977)),
            ) % 9;

            scored.push((penalty, noise, cell_idx));
        }

        scored.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)).then_with(|| a.2.cmp(&b.2)));
        scored.into_iter().map(|entry| entry.2).collect()
    }

    fn pick_next_unit(&self, placed: &[Option<usize>]) -> Option<(usize, Vec<usize>)> {
        let mut best_choice: Option<(usize, usize, u16, Vec<usize>)> = None;
        for (u_idx, assigned) in placed.iter().enumerate() {
            if assigned.is_some() {
                continue;
            }
            let cands = self.candidate_cells_ordered(u_idx, placed);
            if cands.is_empty() {
                return Some((u_idx, cands));
            }
            let cand_len = cands.len();
            let weekly = self.units[u_idx].weekly_hours;
            let replace = match &best_choice {
                None => true,
                Some((_, best_len, best_weekly, _)) => {
                    cand_len < *best_len || (cand_len == *best_len && weekly > *best_weekly)
                }
            };
            if replace {
                best_choice = Some((u_idx, cand_len, weekly, cands));
            }
        }
        best_choice.map(|(idx, _, _, cands)| (idx, cands))
    }

    fn backtrack(&mut self, placed: &mut Vec<Option<usize>>, depth: usize) -> bool {
        if depth > self.best_count {
            self.best_count = depth;
            self.best_placed = placed.clone();
        }
        if depth == self.units.len() {
            return true;
        }
        if self.nodes_visited >= self.max_nodes {
            return false;
        }
        self.nodes_visited += 1;

        let Some((next_unit, candidates)) = self.pick_next_unit(placed) else {
            return true;
        };
        if candidates.is_empty() {
            return false;
        }

        for cell_idx in candidates {
            placed[next_unit] = Some(cell_idx);
            if self.backtrack(placed, depth + 1) {
                return true;
            }
            placed[next_unit] = None;
            if self.nodes_visited >= self.max_nodes {
                return false;
            }
        }
        false
    }
}

pub fn solve_schedule(req: &ScheduleRequest) -> ScheduleResponse {
    let mut days: Vec<u8> = Vec::new();
    let mut seen_days: HashSet<u8> = HashSet::new();
    for &d in &req.days {
        if (1..=7).contains(&d) && seen_days.insert(d) {
            days.push(d);
        }
    }

    let mut active_slots: Vec<(usize, &TimeSlot, i32, i32)> = Vec::new();
    for (idx, slot) in req.slots.iter().enumerate() {
        if slot.is_break {
            continue;
        }
        if let (Some(s_min), Some(e_min)) = (parse_minutes(&slot.start_time), parse_minutes(&slot.end_time)) {
            if s_min < e_min {
                active_slots.push((idx, slot, s_min, e_min));
            }
        }
    }

    let valid_assignments: Vec<SubjectAssignment> = req
        .assignments
        .iter()
        .filter(|a| a.weekly_hours > 0 && !a.subject_id.trim().is_empty())
        .cloned()
        .collect();

    let total_requested_hours: u16 = valid_assignments.iter().map(|a| a.weekly_hours).sum();

    if days.is_empty() || active_slots.is_empty() || valid_assignments.is_empty() {
        let unplaced = valid_assignments
            .into_iter()
            .map(|a| UnplacedSubject {
                subject_id: a.subject_id,
                subject_name: a.subject_name,
                missing_hours: a.weekly_hours,
                reason: "No hay días o franjas horarias de clase disponibles.".to_string(),
            })
            .collect();
        return ScheduleResponse {
            placed_blocks: Vec::new(),
            unplaced,
            total_requested_hours,
            total_placed_hours: 0,
            complete: total_requested_hours == 0,
        };
    }

    let target_salon = norm_opt(&req.salon_id);
    let mut cells: Vec<SlotCell> = Vec::with_capacity(days.len() * active_slots.len());
    for (day_idx, &day) in days.iter().enumerate() {
        for (slot_pos, (_, slot, s_min, e_min)) in active_slots.iter().enumerate() {
            cells.push(SlotCell {
                day,
                day_idx,
                slot_pos,
                slot_index: slot.slot_index,
                start_time: slot.start_time.clone(),
                end_time: slot.end_time.clone(),
                start_min: *s_min,
                end_min: *e_min,
            });
        }
    }

    let mut base_day_load = vec![0usize; days.len()];
    let mut base_subj_day_count = vec![vec![0usize; days.len()]; valid_assignments.len()];
    for fb in &req.fixed_blocks {
        if fb.class_group_id != req.target_course_id || fb.is_break {
            continue;
        }
        if let Some(d_idx) = days.iter().position(|&d| d == fb.day_of_week) {
            base_day_load[d_idx] += 1;
            if let Some(ref sid) = fb.subject_id {
                for (a_idx, a) in valid_assignments.iter().enumerate() {
                    if a.subject_id == *sid {
                        base_subj_day_count[a_idx][d_idx] += 1;
                    }
                }
            }
        }
    }

    let mut teacher_map: HashMap<String, usize> = HashMap::new();
    let mut units: Vec<UnitDemand> = Vec::new();
    for (a_idx, assignment) in valid_assignments.iter().enumerate() {
        let teacher_key = norm_opt(&assignment.teacher_id);
        let teacher_idx = teacher_key.map(|tid| {
            if let Some(&existing) = teacher_map.get(tid) {
                existing
            } else {
                let next = teacher_map.len();
                teacher_map.insert(tid.to_string(), next);
                next
            }
        });

        let mut allowed_cells = Vec::new();
        for (c_idx, cell) in cells.iter().enumerate() {
            let mut blocked = false;
            for fb in &req.fixed_blocks {
                if fb.day_of_week != cell.day {
                    continue;
                }
                let (Some(fb_start), Some(fb_end)) =
                    (parse_minutes(&fb.start_time), parse_minutes(&fb.end_time))
                else {
                    continue;
                };
                if !ranges_overlap(cell.start_min, cell.end_min, fb_start, fb_end) {
                    continue;
                }

                // 1. El curso destino ya tiene clase o receso en esa franja
                if fb.class_group_id == req.target_course_id {
                    blocked = true;
                    break;
                }
                // 2. El docente asignado ya dicta en otro curso a esa misma hora
                if let (Some(req_tid), Some(fb_tid)) = (teacher_key, norm_opt(&fb.teacher_id)) {
                    if req_tid == fb_tid && !fb.is_break {
                        blocked = true;
                        break;
                    }
                }
                // 3. El mismo salón físico está ocupado por otro curso a esa hora
                if let (Some(req_sal), Some(fb_sal)) = (target_salon, norm_opt(&fb.salon_id)) {
                    if req_sal == fb_sal && fb.class_group_id != req.target_course_id && !fb.is_break {
                        blocked = true;
                        break;
                    }
                }
            }
            if !blocked {
                allowed_cells.push(c_idx);
            }
        }

        for _ in 0..assignment.weekly_hours {
            units.push(UnitDemand {
                assignment_idx: a_idx,
                weekly_hours: assignment.weekly_hours,
                teacher_idx,
                allowed_cells: allowed_cells.clone(),
            });
        }
    }

    let mut ctx = SolverContext {
        cells: &cells,
        units: &units,
        assignments: &valid_assignments,
        num_days: days.len(),
        num_slots: active_slots.len(),
        seed: req.seed,
        base_day_load: &base_day_load,
        base_subj_day_count: &base_subj_day_count,
        max_nodes: 40_000,
        nodes_visited: 0,
        best_placed: vec![None; units.len()],
        best_count: 0,
    };

    let mut working = vec![None; units.len()];
    let solved = ctx.backtrack(&mut working, 0);

    let final_assignment = if solved {
        working
    } else {
        // Fallback voraz con descarte selectivo para maximizar las materias que sí caben sin cruces
        let mut greedy = vec![None; units.len()];
        let mut skipped = vec![false; units.len()];
        loop {
            let mut next_u: Option<(usize, usize, u16, Vec<usize>)> = None;
            for u_idx in 0..units.len() {
                if greedy[u_idx].is_some() || skipped[u_idx] {
                    continue;
                }
                let cands = ctx.candidate_cells_ordered(u_idx, &greedy);
                if cands.is_empty() {
                    skipped[u_idx] = true;
                    continue;
                }
                let cand_len = cands.len();
                let weekly = units[u_idx].weekly_hours;
                let replace = match &next_u {
                    None => true,
                    Some((_, b_len, b_week, _)) => {
                        cand_len < *b_len || (cand_len == *b_len && weekly > *b_week)
                    }
                };
                if replace {
                    next_u = Some((u_idx, cand_len, weekly, cands));
                }
            }
            match next_u {
                Some((u_idx, _, _, cands)) => {
                    greedy[u_idx] = Some(cands[0]);
                }
                None => break,
            }
        }
        let greedy_count = greedy.iter().filter(|x| x.is_some()).count();
        if greedy_count >= ctx.best_count {
            greedy
        } else {
            ctx.best_placed
        }
    };

    let mut placed_blocks: Vec<PlacedBlock> = Vec::new();
    let mut placed_by_assignment: Vec<u16> = vec![0; valid_assignments.len()];

    for (u_idx, cell_opt) in final_assignment.iter().enumerate() {
        let a_idx = units[u_idx].assignment_idx;
        let Some(c_idx) = cell_opt else {
            continue;
        };
        placed_by_assignment[a_idx] += 1;
        let cell = &cells[*c_idx];
        let a = &valid_assignments[a_idx];
        placed_blocks.push(PlacedBlock {
            class_group_id: req.target_course_id.clone(),
            salon_id: req.salon_id.clone(),
            subject_id: a.subject_id.clone(),
            teacher_id: a.teacher_id.clone(),
            day_of_week: cell.day,
            slot_index: cell.slot_index,
            start_time: cell.start_time.clone(),
            end_time: cell.end_time.clone(),
        });
    }

    placed_blocks.sort_by(|a, b| {
        a.day_of_week
            .cmp(&b.day_of_week)
            .then_with(|| a.slot_index.cmp(&b.slot_index))
    });

    let mut unplaced: Vec<UnplacedSubject> = Vec::new();
    for (a_idx, a) in valid_assignments.iter().enumerate() {
        if placed_by_assignment[a_idx] < a.weekly_hours {
            let missing = a.weekly_hours - placed_by_assignment[a_idx];
            let has_zero_allowed = units
                .iter()
                .find(|u| u.assignment_idx == a_idx)
                .map(|u| u.allowed_cells.is_empty())
                .unwrap_or(false);
            let reason = if has_zero_allowed {
                "El docente o el salón físico ya ocupan todas las franjas habilitadas en otros cursos.".to_string()
            } else {
                "No quedan franjas libres sin cruce de docente, salón o receso en la jornada.".to_string()
            };
            unplaced.push(UnplacedSubject {
                subject_id: a.subject_id.clone(),
                subject_name: a.subject_name.clone(),
                missing_hours: missing,
                reason,
            });
        }
    }

    let total_placed_hours = placed_blocks.len() as u16;
    ScheduleResponse {
        placed_blocks,
        complete: unplaced.is_empty() && total_placed_hours == total_requested_hours,
        unplaced,
        total_requested_hours,
        total_placed_hours,
    }
}

fn minutes_to_time(total_minutes: i32) -> String {
    let norm = total_minutes.rem_euclid(24 * 60);
    format!("{:02}:{:02}", norm / 60, norm % 60)
}

fn parse_json_i32(val: Option<&serde_json::Value>) -> Option<i32> {
    match val? {
        serde_json::Value::Number(n) => n.as_i64().map(|v| v as i32).or_else(|| n.as_f64().map(|v| v as i32)),
        serde_json::Value::String(s) => s.trim().parse::<i32>().ok(),
        _ => None,
    }
}

fn parse_json_str(val: Option<&serde_json::Value>) -> Option<String> {
    match val? {
        serde_json::Value::String(s) => {
            let t = s.trim();
            if t.is_empty() { None } else { Some(t.to_string()) }
        }
        serde_json::Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    let opt = Option::deserialize(deserializer)?;
    Ok(opt.unwrap_or_default())
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TimelineRequest {
    #[serde(default)]
    pub start_hour: Option<String>,
    #[serde(default)]
    pub total_slots: Option<usize>,
    #[serde(default)]
    pub breaks: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TimelineSlotOutput {
    pub id: String,
    pub slot_index: usize,
    pub is_break: bool,
    pub start_time: String,
    pub end_time: String,
    pub duration_minutes: i32,
    pub label: String,
}

pub fn generate_schedule_timeline(req: &TimelineRequest) -> Vec<TimelineSlotOutput> {
    let start_hour = req
        .start_hour
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("07:00");
    let total_slots = req.total_slots.unwrap_or(6);
    let start_minutes = parse_minutes(start_hour).unwrap_or(0);

    let mut breaks_by_slot: HashMap<usize, i32> = HashMap::new();
    if let Some(breaks_val) = &req.breaks {
        match breaks_val {
            serde_json::Value::Array(arr) => {
                for b in arr {
                    if let Some(obj) = b.as_object() {
                        if let Some(slot_idx) = obj.get("slotIndex").and_then(|v| v.as_i64()) {
                            if slot_idx >= 0 {
                                let dur = obj
                                    .get("duration")
                                    .and_then(|v| v.as_i64())
                                    .filter(|&d| d != 0)
                                    .or_else(|| {
                                        obj.get("durationMinutes")
                                            .and_then(|v| v.as_i64())
                                            .filter(|&d| d != 0)
                                    })
                                    .unwrap_or(20) as i32;
                                breaks_by_slot.insert(slot_idx as usize, dur);
                            }
                        }
                    }
                }
            }
            serde_json::Value::Object(map) => {
                for (k, v) in map {
                    if let Ok(slot_idx) = k.trim().parse::<usize>() {
                        if let Some(dur) = parse_json_i32(Some(v)) {
                            breaks_by_slot.insert(slot_idx, dur);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    let mut timeline = Vec::with_capacity(total_slots + breaks_by_slot.len());
    let mut class_slot_counter: usize = 1;

    for slot_idx in 0..total_slots {
        let base_hour_start = start_minutes + (slot_idx as i32) * 60;
        let base_hour_end = base_hour_start + 60;
        let break_duration = breaks_by_slot.get(&slot_idx).copied().unwrap_or(0);

        if break_duration >= 60 {
            timeline.push(TimelineSlotOutput {
                id: format!("break-{slot_idx}"),
                slot_index: slot_idx,
                is_break: true,
                start_time: minutes_to_time(base_hour_start),
                end_time: minutes_to_time(base_hour_end),
                duration_minutes: 60,
                label: "Receso escolar (60 min)".to_string(),
            });
        } else if break_duration > 0 {
            let break_start = base_hour_start;
            let break_end = base_hour_start + break_duration;

            timeline.push(TimelineSlotOutput {
                id: format!("break-{slot_idx}"),
                slot_index: slot_idx,
                is_break: true,
                start_time: minutes_to_time(break_start),
                end_time: minutes_to_time(break_end),
                duration_minutes: break_duration,
                label: format!("Receso escolar ({break_duration} min)"),
            });

            let class_start = break_end;
            let class_end = base_hour_end;
            let class_duration = 60 - break_duration;

            timeline.push(TimelineSlotOutput {
                id: format!("slot-{slot_idx}"),
                slot_index: slot_idx,
                is_break: false,
                start_time: minutes_to_time(class_start),
                end_time: minutes_to_time(class_end),
                duration_minutes: class_duration,
                label: format!("{class_slot_counter}ª Franja"),
            });
            class_slot_counter += 1;
        } else {
            timeline.push(TimelineSlotOutput {
                id: format!("slot-{slot_idx}"),
                slot_index: slot_idx,
                is_break: false,
                start_time: minutes_to_time(base_hour_start),
                end_time: minutes_to_time(base_hour_end),
                duration_minutes: 60,
                label: format!("{class_slot_counter}ª Franja"),
            });
            class_slot_counter += 1;
        }
    }

    timeline
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CollisionBlockDataInput {
    #[serde(default)]
    pub block_type: Option<String>,
    #[serde(default, alias = "day_of_week")]
    pub day_of_week: Option<serde_json::Value>,
    #[serde(default, alias = "start_time")]
    pub start_time: Option<String>,
    #[serde(default, alias = "end_time")]
    pub end_time: Option<String>,
    #[serde(default, alias = "teacher_id")]
    pub teacher_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct CollisionExistingBlockInput {
    #[serde(default)]
    pub id: Option<serde_json::Value>,
    #[serde(default, alias = "curso_id", alias = "classGroupId")]
    pub class_group_id: Option<String>,
    #[serde(default, alias = "materia_id", alias = "subjectId")]
    pub subject_id: Option<String>,
    #[serde(default, alias = "docente_id", alias = "teacherId")]
    pub teacher_id: Option<String>,
    #[serde(default, alias = "dia", alias = "dayOfWeek")]
    pub day_of_week: Option<serde_json::Value>,
    #[serde(default, alias = "hora_inicio", alias = "startTime")]
    pub start_time: Option<String>,
    #[serde(default, alias = "hora_fin", alias = "endTime")]
    pub end_time: Option<String>,
    #[serde(default, alias = "isBreak")]
    pub is_break: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CourseRefInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default, alias = "salon_id")]
    pub salon_id: Option<String>,
    #[serde(default)]
    pub salon: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NamedRefInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CollisionCheckRequest {
    #[serde(default)]
    pub block_data: Option<CollisionBlockDataInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub all_blocks: Vec<CollisionExistingBlockInput>,
    #[serde(default)]
    pub active_course: Option<CourseRefInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub courses: Vec<CourseRefInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subjects: Vec<NamedRefInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub salones: Vec<NamedRefInput>,
    #[serde(default)]
    pub editing_block_id: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ScheduleCollisionOutput {
    #[serde(rename = "type")]
    pub conflict_type: String,
    pub message: String,
}

fn fmt_hhmm(raw: &str) -> &str {
    let trimmed = raw.trim();
    if trimmed.len() >= 5 {
        &trimmed[..5]
    } else {
        trimmed
    }
}

pub fn check_schedule_collision(req: &CollisionCheckRequest) -> Option<ScheduleCollisionOutput> {
    let block_data = req.block_data.as_ref()?;
    if block_data.block_type.as_deref() == Some("break") {
        return None;
    }

    let target_day = parse_json_i32(block_data.day_of_week.as_ref()).filter(|&d| d != 0)?;
    let start_str = block_data
        .start_time
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())?;
    let end_str = block_data
        .end_time
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())?;

    let start_min = parse_minutes(start_str).unwrap_or(0);
    let end_min = parse_minutes(end_str).unwrap_or(0);

    if start_min >= end_min {
        return Some(ScheduleCollisionOutput {
            conflict_type: "invalid_range".to_string(),
            message: "La hora de inicio debe ser anterior a la hora de fin.".to_string(),
        });
    }

    let editing_id = parse_json_str(req.editing_block_id.as_ref());
    let courses_map: HashMap<&str, &CourseRefInput> =
        req.courses.iter().map(|c| (c.id.as_str(), c)).collect();
    let subjects_map: HashMap<&str, &NamedRefInput> =
        req.subjects.iter().map(|s| (s.id.as_str(), s)).collect();
    let salones_map: HashMap<&str, &NamedRefInput> =
        req.salones.iter().map(|s| (s.id.as_str(), s)).collect();

    let req_teacher = norm_opt(&block_data.teacher_id);
    let active_course = req.active_course.as_ref();

    for b in &req.all_blocks {
        if let Some(ref edit_id) = editing_id {
            if parse_json_str(b.id.as_ref()).as_deref() == Some(edit_id.as_str()) {
                continue;
            }
        }
        let Some(b_day) = parse_json_i32(b.day_of_week.as_ref()) else {
            continue;
        };
        if b_day != target_day {
            continue;
        }

        let b_start = b.start_time.as_deref().unwrap_or("");
        let b_end = b.end_time.as_deref().unwrap_or("");
        let b_start_min = parse_minutes(b_start).unwrap_or(0);
        let b_end_min = parse_minutes(b_end).unwrap_or(0);
        if !ranges_overlap(start_min, end_min, b_start_min, b_end_min) {
            continue;
        }

        let b_time_fmt = format!("{} - {}", fmt_hhmm(b_start), fmt_hhmm(b_end));
        let b_course_id = b.class_group_id.as_deref().unwrap_or("");
        let b_course = courses_map.get(b_course_id).copied();
        let b_subject = b
            .subject_id
            .as_deref()
            .and_then(|sid| subjects_map.get(sid).copied());

        if let Some(tid) = req_teacher {
            if norm_opt(&b.teacher_id) == Some(tid) {
                let other_course = b_course
                    .and_then(|c| norm_opt(&c.name))
                    .unwrap_or("otro curso");
                return Some(ScheduleCollisionOutput {
                    conflict_type: "teacher".to_string(),
                    message: format!(
                        "El docente ya tiene una clase asignada en {other_course} a esta hora ({b_time_fmt})."
                    ),
                });
            }
        }

        if let Some(ac) = active_course {
            if let Some(ac_salon_id) = norm_opt(&ac.salon_id) {
                let b_salon_id = b_course.and_then(|c| norm_opt(&c.salon_id));
                if b_salon_id == Some(ac_salon_id) && b_course_id != ac.id {
                    let salon_name = salones_map
                        .get(ac_salon_id)
                        .and_then(|s| norm_opt(&s.name))
                        .or_else(|| norm_opt(&ac.salon))
                        .unwrap_or("el aula");
                    let other_course = b_course
                        .and_then(|c| norm_opt(&c.name))
                        .unwrap_or("otro curso");
                    return Some(ScheduleCollisionOutput {
                        conflict_type: "salon".to_string(),
                        message: format!(
                            "El salón \"{salon_name}\" ya se encuentra ocupado por {other_course} en esta franja horaria ({b_time_fmt})."
                        ),
                    });
                }
            }

            if b_course_id == ac.id {
                let ac_name = ac.name.as_deref().unwrap_or("");
                let subj_name = b_subject
                    .and_then(|s| norm_opt(&s.name))
                    .unwrap_or("otra asignatura");
                return Some(ScheduleCollisionOutput {
                    conflict_type: "course".to_string(),
                    message: format!(
                        "El curso {ac_name} ya tiene asignada la materia \"{subj_name}\" a esta misma hora ({b_time_fmt})."
                    ),
                });
            }
        }
    }

    None
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MasterScheduleAuditRequest {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub blocks: Vec<CollisionExistingBlockInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub courses: Vec<CourseRefInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subjects: Vec<NamedRefInput>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub salones: Vec<NamedRefInput>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MasterScheduleConflict {
    pub conflict_type: String,
    pub day_of_week: i32,
    pub time_range: String,
    pub block_a_id: Option<String>,
    pub block_b_id: Option<String>,
    pub message: String,
}

pub fn audit_master_schedule(req: &MasterScheduleAuditRequest) -> Vec<MasterScheduleConflict> {
    let courses_map: HashMap<&str, &CourseRefInput> =
        req.courses.iter().map(|c| (c.id.as_str(), c)).collect();
    let subjects_map: HashMap<&str, &NamedRefInput> =
        req.subjects.iter().map(|s| (s.id.as_str(), s)).collect();
    let salones_map: HashMap<&str, &NamedRefInput> =
        req.salones.iter().map(|s| (s.id.as_str(), s)).collect();

    struct ParsedBlock<'a> {
        raw: &'a CollisionExistingBlockInput,
        id: Option<String>,
        day: i32,
        start_min: i32,
        end_min: i32,
        time_range: String,
        course_id: &'a str,
        teacher_id: Option<&'a str>,
        salon_id: Option<&'a str>,
    }

    let parsed: Vec<ParsedBlock> = req
        .blocks
        .iter()
        .filter(|b| !b.is_break.unwrap_or(false))
        .filter_map(|b| {
            let day = parse_json_i32(b.day_of_week.as_ref()).filter(|&d| d > 0)?;
            let start_s = b.start_time.as_deref().map(str::trim).filter(|s| !s.is_empty())?;
            let end_s = b.end_time.as_deref().map(str::trim).filter(|s| !s.is_empty())?;
            let start_min = parse_minutes(start_s)?;
            let end_min = parse_minutes(end_s)?;
            if start_min >= end_min {
                return None;
            }
            let course_id = b.class_group_id.as_deref().unwrap_or("");
            let salon_id = courses_map.get(course_id).and_then(|c| norm_opt(&c.salon_id));
            Some(ParsedBlock {
                raw: b,
                id: parse_json_str(b.id.as_ref()),
                day,
                start_min,
                end_min,
                time_range: format!("{} - {}", fmt_hhmm(start_s), fmt_hhmm(end_s)),
                course_id,
                teacher_id: norm_opt(&b.teacher_id),
                salon_id,
            })
        })
        .collect();

    let mut conflicts = Vec::new();
    for i in 0..parsed.len() {
        let a = &parsed[i];
        for b in &parsed[(i + 1)..] {
            if a.day != b.day || !ranges_overlap(a.start_min, a.end_min, b.start_min, b.end_min) {
                continue;
            }

            let a_course_name = courses_map
                .get(a.course_id)
                .and_then(|c| norm_opt(&c.name))
                .unwrap_or("curso");
            let b_course_name = courses_map
                .get(b.course_id)
                .and_then(|c| norm_opt(&c.name))
                .unwrap_or("curso");

            if let (Some(ta), Some(tb)) = (a.teacher_id, b.teacher_id) {
                if ta == tb {
                    conflicts.push(MasterScheduleConflict {
                        conflict_type: "teacher".to_string(),
                        day_of_week: a.day,
                        time_range: a.time_range.clone(),
                        block_a_id: a.id.clone(),
                        block_b_id: b.id.clone(),
                        message: format!(
                            "Cruce de docente entre {a_course_name} y {b_course_name} ({}).",
                            a.time_range
                        ),
                    });
                }
            }

            if let (Some(sa), Some(sb)) = (a.salon_id, b.salon_id) {
                if sa == sb && a.course_id != b.course_id {
                    let salon_name = salones_map
                        .get(sa)
                        .and_then(|s| norm_opt(&s.name))
                        .unwrap_or("el aula");
                    conflicts.push(MasterScheduleConflict {
                        conflict_type: "salon".to_string(),
                        day_of_week: a.day,
                        time_range: a.time_range.clone(),
                        block_a_id: a.id.clone(),
                        block_b_id: b.id.clone(),
                        message: format!(
                            "Cruce de salón \"{salon_name}\" entre {a_course_name} y {b_course_name} ({}).",
                            a.time_range
                        ),
                    });
                }
            }

            if !a.course_id.is_empty() && a.course_id == b.course_id {
                let subj_a = a
                    .raw
                    .subject_id
                    .as_deref()
                    .and_then(|sid| subjects_map.get(sid))
                    .and_then(|s| norm_opt(&s.name))
                    .unwrap_or("asignatura");
                let subj_b = b
                    .raw
                    .subject_id
                    .as_deref()
                    .and_then(|sid| subjects_map.get(sid))
                    .and_then(|s| norm_opt(&s.name))
                    .unwrap_or("asignatura");
                conflicts.push(MasterScheduleConflict {
                    conflict_type: "course".to_string(),
                    day_of_week: a.day,
                    time_range: a.time_range.clone(),
                    block_a_id: a.id.clone(),
                    block_b_id: b.id.clone(),
                    message: format!(
                        "Cruce en {a_course_name} entre \"{subj_a}\" y \"{subj_b}\" ({}).",
                        a.time_range
                    ),
                });
            }
        }
    }

    conflicts
}

#[cfg(test)]
mod tests {
    use super::*;

    fn standard_slots() -> Vec<TimeSlot> {
        vec![
            TimeSlot { slot_index: 0, start_time: "07:00".into(), end_time: "08:00".into(), is_break: false },
            TimeSlot { slot_index: 1, start_time: "08:00".into(), end_time: "09:00".into(), is_break: false },
            TimeSlot { slot_index: 2, start_time: "09:00".into(), end_time: "09:30".into(), is_break: true },
            TimeSlot { slot_index: 2, start_time: "09:30".into(), end_time: "10:00".into(), is_break: false },
            TimeSlot { slot_index: 3, start_time: "10:00".into(), end_time: "11:00".into(), is_break: false },
            TimeSlot { slot_index: 4, start_time: "11:00".into(), end_time: "12:00".into(), is_break: false },
        ]
    }

    #[test]
    fn generates_complete_collision_free_schedule_respecting_breaks_and_constraints() {
        let req = ScheduleRequest {
            target_course_id: "curso-6a".into(),
            salon_id: Some("salon-101".into()),
            days: vec![1, 2, 3, 4, 5],
            slots: standard_slots(),
            assignments: vec![
                SubjectAssignment { subject_id: "mat".into(), subject_name: "Matemáticas".into(), teacher_id: Some("prof-1".into()), weekly_hours: 4 },
                SubjectAssignment { subject_id: "esp".into(), subject_name: "Español".into(), teacher_id: Some("prof-2".into()), weekly_hours: 4 },
                SubjectAssignment { subject_id: "cie".into(), subject_name: "Ciencias".into(), teacher_id: Some("prof-1".into()), weekly_hours: 3 },
                SubjectAssignment { subject_id: "his".into(), subject_name: "Historia".into(), teacher_id: Some("prof-3".into()), weekly_hours: 3 },
            ],
            fixed_blocks: vec![
                // Prof-1 ya dicta los días 1 y 2 en la primera hora en curso-7a
                ExistingBlock {
                    class_group_id: "curso-7a".into(),
                    salon_id: Some("salon-202".into()),
                    teacher_id: Some("prof-1".into()),
                    subject_id: Some("mat".into()),
                    day_of_week: 1,
                    start_time: "07:00".into(),
                    end_time: "08:00".into(),
                    is_break: false,
                },
                ExistingBlock {
                    class_group_id: "curso-7a".into(),
                    salon_id: Some("salon-202".into()),
                    teacher_id: Some("prof-1".into()),
                    subject_id: Some("mat".into()),
                    day_of_week: 2,
                    start_time: "07:00".into(),
                    end_time: "08:00".into(),
                    is_break: false,
                },
                // El salón-101 está ocupado por curso-6b el miércoles de 10:00 a 11:00
                ExistingBlock {
                    class_group_id: "curso-6b".into(),
                    salon_id: Some("salon-101".into()),
                    teacher_id: Some("prof-9".into()),
                    subject_id: Some("art".into()),
                    day_of_week: 3,
                    start_time: "10:00".into(),
                    end_time: "11:00".into(),
                    is_break: false,
                },
            ],
            seed: 42,
        };

        let res = solve_schedule(&req);
        assert!(res.complete, "Expected complete schedule, got unplaced: {:?}", res.unplaced);
        assert_eq!(res.total_placed_hours, 14);
        assert_eq!(res.total_requested_hours, 14);

        // Verificar ningún bloque en franja de receso 09:00-09:30 ni en franjas prohibidas
        let mut occupied_course: HashSet<(u8, String)> = HashSet::new();
        for b in &res.placed_blocks {
            assert_ne!(b.start_time, "09:00", "Never place a class during break");
            assert!(occupied_course.insert((b.day_of_week, b.start_time.clone())));

            if b.teacher_id.as_deref() == Some("prof-1") && (b.day_of_week == 1 || b.day_of_week == 2) {
                assert_ne!(b.start_time, "07:00", "Teacher collision detected!");
            }
            if b.day_of_week == 3 {
                assert_ne!(b.start_time, "10:00", "Physical room collision detected!");
            }
        }
    }

    #[test]
    fn reports_unplaced_hours_cleanly_when_capacity_is_exceeded() {
        let req = ScheduleRequest {
            target_course_id: "curso-tiny".into(),
            salon_id: None,
            days: vec![1, 2],
            slots: vec![
                TimeSlot { slot_index: 0, start_time: "07:00".into(), end_time: "08:00".into(), is_break: false },
                TimeSlot { slot_index: 1, start_time: "08:00".into(), end_time: "09:00".into(), is_break: true },
            ],
            assignments: vec![
                SubjectAssignment { subject_id: "mat".into(), subject_name: "Matemáticas".into(), teacher_id: Some("prof-1".into()), weekly_hours: 4 },
            ],
            fixed_blocks: vec![],
            seed: 1,
        };

        let res = solve_schedule(&req);
        assert!(!res.complete);
        assert_eq!(res.total_placed_hours, 2);
        assert_eq!(res.unplaced.len(), 1);
        assert_eq!(res.unplaced[0].missing_hours, 2);
    }

    #[test]
    fn generates_timeline_with_absorbed_breaks_and_detects_collisions() {
        let timeline = generate_schedule_timeline(&TimelineRequest {
            start_hour: Some("07:00".into()),
            total_slots: Some(6),
            breaks: Some(serde_json::json!([{ "slotIndex": 2, "duration": 15 }])),
        });
        assert_eq!(timeline.len(), 7);
        assert!(timeline[2].is_break);
        assert_eq!(timeline[2].start_time, "09:00");
        assert_eq!(timeline[2].end_time, "09:15");
        assert_eq!(timeline[3].start_time, "09:15");
        assert_eq!(timeline[3].end_time, "10:00");
        assert_eq!(timeline[3].duration_minutes, 45);
        assert_eq!(timeline[3].label, "3ª Franja");

        let courses = vec![
            CourseRefInput {
                id: "c-7a".into(),
                name: Some("7° A".into()),
                salon_id: Some("s-101".into()),
                salon: Some("Salón 101".into()),
            },
            CourseRefInput {
                id: "c-8a".into(),
                name: Some("8° A".into()),
                salon_id: Some("s-101".into()),
                salon: Some("Salón 101".into()),
            },
        ];
        let existing = vec![
            CollisionExistingBlockInput {
                id: Some(serde_json::json!("b1")),
                class_group_id: Some("c-7a".into()),
                subject_id: Some("mat".into()),
                teacher_id: Some("p1".into()),
                day_of_week: Some(serde_json::json!(1)),
                start_time: Some("08:00:00".into()),
                end_time: Some("09:00:00".into()),
                is_break: Some(false),
            },
            CollisionExistingBlockInput {
                id: Some(serde_json::json!("b2")),
                class_group_id: Some("c-8a".into()),
                subject_id: Some("esp".into()),
                teacher_id: Some("p2".into()),
                day_of_week: Some(serde_json::json!(1)),
                start_time: Some("08:30:00".into()),
                end_time: Some("09:30:00".into()),
                is_break: Some(false),
            },
        ];

        let teacher_conflict = check_schedule_collision(&CollisionCheckRequest {
            block_data: Some(CollisionBlockDataInput {
                block_type: None,
                day_of_week: Some(serde_json::json!(1)),
                start_time: Some("08:00".into()),
                end_time: Some("09:00".into()),
                teacher_id: Some("p1".into()),
            }),
            all_blocks: existing.clone(),
            active_course: Some(courses[1].clone()),
            courses: courses.clone(),
            subjects: vec![NamedRefInput { id: "mat".into(), name: Some("Matemáticas".into()) }],
            salones: vec![NamedRefInput { id: "s-101".into(), name: Some("Salón 101".into()) }],
            editing_block_id: None,
        });
        assert_eq!(teacher_conflict.as_ref().map(|c| c.conflict_type.as_str()), Some("teacher"));

        let audit = audit_master_schedule(&MasterScheduleAuditRequest {
            blocks: existing,
            courses,
            subjects: vec![
                NamedRefInput { id: "mat".into(), name: Some("Matemáticas".into()) },
                NamedRefInput { id: "esp".into(), name: Some("Español".into()) },
            ],
            salones: vec![NamedRefInput { id: "s-101".into(), name: Some("Salón 101".into()) }],
        });
        assert_eq!(audit.len(), 1);
        assert_eq!(audit[0].conflict_type, "salon");
    }
}
