use miniz_oxide::deflate::compress_to_vec_zlib;
use png::{ColorType, Decoder, Transformations};
use serde::Deserialize;
use std::fmt::Write as _;
use std::io::Cursor;

#[derive(Debug, Clone, Deserialize)]
pub struct ReportSubjectRow {
    pub subject_name: String,
    #[serde(default)]
    pub teacher_name: String,
    #[serde(default = "default_dash")]
    pub p1: String,
    #[serde(default = "default_dash")]
    pub p2: String,
    #[serde(default = "default_dash")]
    pub p3: String,
    #[serde(default = "default_dash")]
    pub p4: String,
    #[serde(default = "default_dash")]
    pub final_grade: String,
}

fn default_dash() -> String {
    "-".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReportCardTheme {
    #[serde(default = "default_classic")]
    pub template_style: String,
    #[serde(default = "default_paper")]
    pub paper_color: String,
    #[serde(default = "default_header_bg")]
    pub header_color: String,
    #[serde(default = "default_header_fg")]
    pub header_text_color: String,
    #[serde(default = "default_border")]
    pub border_color: String,
    #[serde(default = "default_accent")]
    pub accent_color: String,
}

fn default_classic() -> String { "classic".into() }
fn default_paper() -> String { "#FAF8F0".into() }
fn default_header_bg() -> String { "#2F3542".into() }
fn default_header_fg() -> String { "#FFFFFF".into() }
fn default_border() -> String { "#475569".into() }
fn default_accent() -> String { "#334155".into() }

impl Default for ReportCardTheme {
    fn default() -> Self {
        Self {
            template_style: default_classic(),
            paper_color: default_paper(),
            header_color: default_header_bg(),
            header_text_color: default_header_fg(),
            border_color: default_border(),
            accent_color: default_accent(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReportCardPayload {
    pub title: String,
    pub subtitle: String,
    pub school_name: String,
    pub city: String,
    pub phone: String,
    pub student_name: String,
    pub grade_name: String,
    pub classroom_rank: String,
    pub academic_year: String,
    pub term_label: String,
    pub dates_label: String,
    #[serde(default = "default_dash")]
    pub period_average: String,
    #[serde(default)]
    pub period_absences: u32,
    #[serde(default)]
    pub period_tardies: u32,
    pub overall_average: String,
    pub absences: u32,
    pub tardies: u32,
    #[serde(default)]
    pub show_signature: bool,
    #[serde(default)]
    pub signer_title: String,
    #[serde(default)]
    pub subjects: Vec<ReportSubjectRow>,
    #[serde(default)]
    pub theme: ReportCardTheme,
}

struct DecodedImage {
    width: u32,
    height: u32,
    rgb_zlib: Vec<u8>,
    alpha_zlib: Option<Vec<u8>>,
}

struct PdfImageRef {
    name: String,
    width: u32,
    height: u32,
    obj_id: usize,
}

#[derive(Clone, Copy)]
struct Rgb(f32, f32, f32);

impl Rgb {
    fn from_hex(hex: &str, fallback: Rgb) -> Rgb {
        let clean = hex.trim().trim_start_matches('#');
        if clean.len() != 6 {
            return fallback;
        }
        let Ok(r) = u8::from_str_radix(&clean[0..2], 16) else { return fallback; };
        let Ok(g) = u8::from_str_radix(&clean[2..4], 16) else { return fallback; };
        let Ok(b) = u8::from_str_radix(&clean[4..6], 16) else { return fallback; };
        Rgb(r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0)
    }

    fn blend(self, other: Rgb, t: f32) -> Rgb {
        Rgb(
            self.0 + (other.0 - self.0) * t,
            self.1 + (other.1 - self.1) * t,
            self.2 + (other.2 - self.2) * t,
        )
    }

    fn luminance(self) -> f32 {
        0.2126 * self.0 + 0.7152 * self.1 + 0.0722 * self.2
    }
}

fn decode_png(bytes: &[u8]) -> Result<DecodedImage, String> {
    if bytes.len() < 8 || &bytes[0..8] != b"\x89PNG\r\n\x1a\n" {
        return Err("El archivo no es un PNG válido.".to_string());
    }
    let mut decoder = Decoder::new(Cursor::new(bytes));
    decoder.set_transformations(Transformations::EXPAND | Transformations::STRIP_16);
    let mut reader = decoder
        .read_info()
        .map_err(|e| format!("Error al leer cabecera PNG: {e}"))?;
    let mut buf = vec![0u8; reader.output_buffer_size()];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| format!("Error al decodificar píxeles PNG: {e}"))?;
    let data = &buf[..info.buffer_size()];
    let pixel_count = (info.width as usize) * (info.height as usize);
    let mut rgb = Vec::with_capacity(pixel_count * 3);
    let mut alpha = Vec::with_capacity(pixel_count);
    let mut has_transparency = false;

    match info.color_type {
        ColorType::Rgb => {
            rgb.extend_from_slice(data);
        }
        ColorType::Rgba => {
            for px in data.chunks_exact(4) {
                rgb.extend_from_slice(&px[0..3]);
                alpha.push(px[3]);
                if px[3] < 255 {
                    has_transparency = true;
                }
            }
        }
        ColorType::Grayscale => {
            for &g in data {
                rgb.push(g);
                rgb.push(g);
                rgb.push(g);
            }
        }
        ColorType::GrayscaleAlpha => {
            for px in data.chunks_exact(2) {
                rgb.push(px[0]);
                rgb.push(px[0]);
                rgb.push(px[0]);
                alpha.push(px[1]);
                if px[1] < 255 {
                    has_transparency = true;
                }
            }
        }
        other => {
            return Err(format!("Formato PNG no soportado tras expansión: {other:?}"));
        }
    }

    let rgb_zlib = compress_to_vec_zlib(&rgb, 6);
    let alpha_zlib = if has_transparency {
        Some(compress_to_vec_zlib(&alpha, 6))
    } else {
        None
    };

    Ok(DecodedImage {
        width: info.width,
        height: info.height,
        rgb_zlib,
        alpha_zlib,
    })
}

fn char_to_winansi(ch: char) -> u8 {
    let code = ch as u32;
    if (0x20..=0x7E).contains(&code) {
        return code as u8;
    }
    if (0xA0..=0xFF).contains(&code) {
        return code as u8;
    }
    match ch {
        '€' => 0x80,
        '‘' => 0x91,
        '’' => 0x92,
        '“' => 0x93,
        '”' => 0x94,
        '•' => 0x95,
        '–' => 0x96,
        '—' => 0x97,
        '™' => 0x99,
        _ => b'?',
    }
}

fn pdf_literal(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 4);
    out.push('(');
    for ch in text.chars() {
        let byte = char_to_winansi(ch);
        match byte {
            b'(' => out.push_str("\\("),
            b')' => out.push_str("\\)"),
            b'\\' => out.push_str("\\\\"),
            0x20..=0x7E => out.push(byte as char),
            other => {
                let _ = write!(out, "\\{:03o}", other);
            }
        }
    }
    out.push(')');
    out
}

fn approx_char_units(ch: char, bold: bool) -> f32 {
    let b = if bold { 1.07 } else { 1.0 };
    let base = match ch {
        'i' | 'l' | 'I' | '.' | ',' | ':' | ';' | '!' | '|' | '\'' | 'í' | 'Í' => 0.28,
        'j' | 't' | 'f' | 'r' | '-' | '/' | '(' | ')' | ' ' => 0.34,
        'c' | 'e' | 's' | 'k' | 'v' | 'x' | 'y' | 'z' | 'é' | 'a' | 'o' | 'u' | 'n' | 'á'
        | 'ó' | 'ú' | 'ñ' | 'ü' | '0'..='9' => 0.54,
        'm' | 'w' | 'M' | 'W' | 'Q' | 'O' | 'G' | 'D' | 'H' | 'U' | 'Ñ' => 0.78,
        c if c.is_uppercase() => 0.66,
        _ => 0.55,
    };
    base * b
}

fn approx_text_width(text: &str, font_size: f32, bold: bool) -> f32 {
    let units: f32 = text.chars().map(|ch| approx_char_units(ch, bold)).sum();
    units * font_size
}

fn truncate_to_width(text: &str, max_width: f32, font_size: f32, bold: bool) -> String {
    let trimmed = text.trim();
    if approx_text_width(trimmed, font_size, bold) <= max_width {
        return trimmed.to_string();
    }
    let ellipsis_w = approx_text_width("...", font_size, bold);
    let mut out = String::new();
    let mut acc = 0.0;
    for ch in trimmed.chars() {
        let cw = approx_char_units(ch, bold) * font_size;
        if acc + cw + ellipsis_w > max_width {
            break;
        }
        out.push(ch);
        acc += cw;
    }
    out.trim_end().to_string() + "..."
}

const PAGE_W: f32 = 595.28;
const PAGE_H: f32 = 841.89;
const MARGIN: f32 = 36.0;
const CONTENT_W: f32 = PAGE_W - 2.0 * MARGIN;

fn set_fill(s: &mut String, c: Rgb) {
    let _ = writeln!(s, "{:.3} {:.3} {:.3} rg", c.0, c.1, c.2);
}

fn set_stroke(s: &mut String, c: Rgb) {
    let _ = writeln!(s, "{:.3} {:.3} {:.3} RG", c.0, c.1, c.2);
}

fn fill_rect(s: &mut String, x: f32, y_bottom: f32, w: f32, h: f32, c: Rgb) {
    set_fill(s, c);
    let _ = writeln!(s, "{:.2} {:.2} {:.2} {:.2} re f", x, y_bottom, w, h);
}

fn stroke_rect(s: &mut String, x: f32, y_bottom: f32, w: f32, h: f32, c: Rgb, lw: f32) {
    set_stroke(s, c);
    let _ = writeln!(s, "{:.2} w {:.2} {:.2} {:.2} {:.2} re S", lw, x, y_bottom, w, h);
}

fn draw_line(s: &mut String, x1: f32, y1: f32, x2: f32, y2: f32, c: Rgb, lw: f32) {
    set_stroke(s, c);
    let _ = writeln!(s, "{:.2} w {:.2} {:.2} m {:.2} {:.2} l S", lw, x1, y1, x2, y2);
}

fn draw_text(
    s: &mut String,
    x: f32,
    baseline_y: f32,
    text: &str,
    font_alias: &str,
    size: f32,
    color: Rgb,
) {
    set_fill(s, color);
    let _ = writeln!(
        s,
        "BT /{} {:.2} Tf 1 0 0 1 {:.2} {:.2} Tm {} Tj ET",
        font_alias,
        size,
        x,
        baseline_y,
        pdf_literal(text)
    );
}

fn draw_centered_text(
    s: &mut String,
    center_x: f32,
    baseline_y: f32,
    text: &str,
    font_alias: &str,
    size: f32,
    color: Rgb,
    bold: bool,
) {
    let w = approx_text_width(text, size, bold);
    draw_text(s, center_x - w * 0.5, baseline_y, text, font_alias, size, color);
}

fn draw_image_fit(
    s: &mut String,
    img: &PdfImageRef,
    box_x: f32,
    box_y_bottom: f32,
    box_w: f32,
    box_h: f32,
    align_center: bool,
) {
    let iw = img.width.max(1) as f32;
    let ih = img.height.max(1) as f32;
    let scale = (box_w / iw).min(box_h / ih);
    let draw_w = iw * scale;
    let draw_h = ih * scale;
    let x = if align_center {
        box_x + (box_w - draw_w) * 0.5
    } else {
        box_x + (box_w - draw_w)
    };
    let y = box_y_bottom + (box_h - draw_h) * 0.5;
    let _ = writeln!(
        s,
        "q {:.2} 0 0 {:.2} {:.2} {:.2} cm /{} Do Q",
        draw_w, draw_h, x, y, img.name
    );
}

fn draw_page_backdrop(s: &mut String, paper: Rgb, border: Rgb, accent: Rgb, style: &str) {
    fill_rect(s, 0.0, 0.0, PAGE_W, PAGE_H, paper);
    match style {
        "classic" => {
            stroke_rect(s, 20.0, 20.0, PAGE_W - 40.0, PAGE_H - 40.0, border, 0.75);
        }
        "compact" => {
            fill_rect(s, MARGIN, PAGE_H - 22.0, CONTENT_W, 4.0, accent);
        }
        _ => {
            // "sober": limpio sin marco externo
        }
    }
}

fn draw_table_header(
    s: &mut String,
    y_top: f32,
    header_bg: Rgb,
    header_fg: Rgb,
    border: Rgb,
    col_widths: &[f32; 7],
) -> f32 {
    let row_h = 26.0;
    let y_bot = y_top - row_h;
    fill_rect(s, MARGIN, y_bot, CONTENT_W, row_h, header_bg);
    stroke_rect(s, MARGIN, y_bot, CONTENT_W, row_h, border, 0.85);

    let labels = [
        "TEMA",
        "PROFESOR",
        "PERIODO 1",
        "PERIODO 2",
        "PERIODO 3",
        "PERIODO 4",
        "PROM. GENERAL",
    ];

    let mut x = MARGIN;
    for (idx, &w) in col_widths.iter().enumerate() {
        if idx > 0 {
            draw_line(s, x, y_bot, x, y_top, header_fg.blend(header_bg, 0.55), 0.5);
        }
        let baseline = y_bot + 9.5;
        if idx <= 1 {
            draw_text(s, x + 7.0, baseline, labels[idx], "F2", 8.2, header_fg);
        } else {
            draw_centered_text(s, x + w * 0.5, baseline, labels[idx], "F2", 7.2, header_fg, true);
        }
        x += w;
    }
    y_bot
}

#[allow(clippy::too_many_arguments)]
fn draw_summary_section_box(
    s: &mut String,
    x: f32,
    y_top: f32,
    box_w: f32,
    title: &str,
    avg_label: &str,
    avg_val: &str,
    absences: u32,
    tardies: u32,
    header_fill: Rgb,
    border: Rgb,
    accent: Rgb,
    ink: Rgb,
) -> f32 {
    let header_h = 20.0;
    let avg_h = 22.0;
    let att_h = 20.0;
    let total_h = header_h + avg_h + att_h;
    let box_bot = y_top - total_h;
    let y_mid1 = y_top - header_h;
    let y_mid2 = y_mid1 - avg_h;
    let half_w = box_w * 0.5;

    fill_rect(s, x, y_mid1, box_w, header_h, header_fill);
    stroke_rect(s, x, box_bot, box_w, total_h, border, 0.85);
    draw_line(s, x, y_mid1, x + box_w, y_mid1, border, 0.7);
    draw_line(s, x, y_mid2, x + box_w, y_mid2, border, 0.7);
    draw_line(s, x + half_w, box_bot, x + half_w, y_mid2, border, 0.65);

    let title_txt = truncate_to_width(title, box_w - 14.0, 8.2, true);
    draw_text(s, x + 7.0, y_mid1 + 6.5, &title_txt, "F2", 8.2, accent);

    draw_text(s, x + 7.0, y_mid2 + 7.0, avg_label, "F2", 8.0, accent);
    let avg_clean = truncate_to_width(avg_val, 64.0, 9.5, true);
    let avg_w = approx_text_width(&avg_clean, 9.5, true);
    draw_text(
        s,
        x + box_w - 8.0 - avg_w,
        y_mid2 + 6.8,
        &avg_clean,
        "F2",
        9.5,
        accent,
    );

    let abs_lbl = "AUSENCIAS:";
    let abs_lbl_w = approx_text_width(abs_lbl, 8.0, true);
    draw_text(s, x + 7.0, box_bot + 6.5, abs_lbl, "F2", 8.0, accent);
    draw_text(
        s,
        x + 12.0 + abs_lbl_w,
        box_bot + 6.5,
        &absences.to_string(),
        "F2",
        8.6,
        ink,
    );

    let tard_lbl = "TARDÍAS:";
    let tard_lbl_w = approx_text_width(tard_lbl, 8.0, true);
    draw_text(s, x + half_w + 7.0, box_bot + 6.5, tard_lbl, "F2", 8.0, accent);
    draw_text(
        s,
        x + half_w + 12.0 + tard_lbl_w,
        box_bot + 6.5,
        &tardies.to_string(),
        "F2",
        8.6,
        ink,
    );

    box_bot
}

pub fn generate_report_card_pdf(
    payload: &ReportCardPayload,
    logo_png: Option<&[u8]>,
    signature_png: Option<&[u8]>,
) -> Result<Vec<u8>, String> {
    let theme = &payload.theme;
    let paper = Rgb::from_hex(&theme.paper_color, Rgb(0.98, 0.973, 0.941));
    let header_bg = Rgb::from_hex(&theme.header_color, Rgb(0.184, 0.208, 0.259));
    let header_fg = Rgb::from_hex(&theme.header_text_color, Rgb(1.0, 1.0, 1.0));
    let border = Rgb::from_hex(&theme.border_color, Rgb(0.278, 0.333, 0.412));
    let accent = Rgb::from_hex(&theme.accent_color, Rgb(0.2, 0.255, 0.333));

    let ink = if paper.luminance() < 0.35 {
        Rgb(0.96, 0.96, 0.97)
    } else {
        Rgb(0.10, 0.12, 0.16)
    };
    let muted_ink = ink.blend(paper, 0.38);
    let zebra_fill = paper.blend(border, 0.055);
    let avg_row_fill = paper.blend(accent, 0.12);

    // 1. Decodificar imágenes PNG opcionales (logo y firma)
    let mut decoded_images: Vec<(&str, DecodedImage)> = Vec::new();
    if let Some(bytes) = logo_png.filter(|b| !b.is_empty()) {
        if let Ok(img) = decode_png(bytes) {
            decoded_images.push(("ImLogo", img));
        }
    }
    if payload.show_signature {
        if let Some(bytes) = signature_png.filter(|b| !b.is_empty()) {
            if let Ok(img) = decode_png(bytes) {
                decoded_images.push(("ImSig", img));
            }
        }
    }

    // Asignación previa de IDs de objetos PDF
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Helvetica-Oblique
    let mut next_obj_id = 6usize;
    let mut image_refs: Vec<(&str, PdfImageRef, &DecodedImage, Option<usize>)> = Vec::new();
    for (name, img) in &decoded_images {
        let img_obj_id = next_obj_id;
        next_obj_id += 1;
        let smask_obj_id = if img.alpha_zlib.is_some() {
            let id = next_obj_id;
            next_obj_id += 1;
            Some(id)
        } else {
            None
        };
        image_refs.push((
            *name,
            PdfImageRef {
                name: (*name).to_string(),
                width: img.width,
                height: img.height,
                obj_id: img_obj_id,
            },
            img,
            smask_obj_id,
        ));
    }

    let logo_ref = image_refs.iter().find(|x| x.0 == "ImLogo").map(|x| &x.1);
    let sig_ref = image_refs.iter().find(|x| x.0 == "ImSig").map(|x| &x.1);

    // 2. Construir content streams por página
    let mut page_streams: Vec<String> = Vec::new();
    let mut s = String::with_capacity(8192);
    draw_page_backdrop(&mut s, paper, border, accent, &theme.template_style);

    // Encabezado principal
    let title = if payload.title.trim().is_empty() {
        "BOLETÍN DE NOTAS"
    } else {
        payload.title.trim()
    };
    let school_upper = payload.school_name.trim().to_uppercase();
    let subtitle_line = if payload.subtitle.trim().is_empty() {
        school_upper.clone()
    } else {
        format!("{} · {}", payload.school_name.trim(), payload.subtitle.trim())
    };

    let mut y = PAGE_H - 58.0;
    draw_centered_text(&mut s, PAGE_W * 0.5, y, title, "F2", 22.0, accent, true);
    y -= 17.0;
    draw_centered_text(
        &mut s,
        PAGE_W * 0.5,
        y,
        &truncate_to_width(&subtitle_line, CONTENT_W, 9.5, false),
        "F1",
        9.5,
        muted_ink,
        false,
    );
    y -= 18.0;

    // Bloque superior de datos (2 columnas x 3 filas — Profesor reemplazado por Puesto en el salón)
    let info_rows = [
        (
            ("NOMBRE:", payload.student_name.as_str()),
            ("AÑO ESCOLAR:", payload.academic_year.as_str()),
        ),
        (
            ("GRADO:", payload.grade_name.as_str()),
            ("PLAZO:", payload.term_label.as_str()),
        ),
        (
            ("PUESTO EN EL SALÓN:", payload.classroom_rank.as_str()),
            ("FECHAS:", payload.dates_label.as_str()),
        ),
    ];

    let info_row_h = 22.0;
    let info_total_h = info_row_h * 3.0;
    let col_w = CONTENT_W * 0.5;
    let info_bottom = y - info_total_h;
    stroke_rect(&mut s, MARGIN, info_bottom, CONTENT_W, info_total_h, border, 0.85);
    draw_line(&mut s, MARGIN + col_w, info_bottom, MARGIN + col_w, y, border, 0.75);

    for (r_idx, ((l_lbl, l_val), (r_lbl, r_val))) in info_rows.iter().enumerate() {
        let row_bot = y - ((r_idx + 1) as f32) * info_row_h;
        if r_idx < 2 {
            draw_line(&mut s, MARGIN, row_bot, MARGIN + CONTENT_W, row_bot, border, 0.65);
        }
        let base_y = row_bot + 7.5;
        let lw = approx_text_width(l_lbl, 8.2, true);
        draw_text(&mut s, MARGIN + 8.0, base_y, l_lbl, "F2", 8.2, accent);
        let l_val_trunc = truncate_to_width(l_val, col_w - lw - 18.0, 8.8, false);
        draw_text(&mut s, MARGIN + 12.0 + lw, base_y, &l_val_trunc, "F1", 8.8, ink);

        let rw = approx_text_width(r_lbl, 8.2, true);
        draw_text(&mut s, MARGIN + col_w + 8.0, base_y, r_lbl, "F2", 8.2, accent);
        let r_val_trunc = truncate_to_width(r_val, col_w - rw - 18.0, 8.8, false);
        draw_text(&mut s, MARGIN + col_w + 12.0 + rw, base_y, &r_val_trunc, "F1", 8.8, ink);
    }

    y = info_bottom - 18.0;

    // Tabla principal: TEMA | PROFESOR | PERIODO 1 | PERIODO 2 | PERIODO 3 | PERIODO 4 | PROM. GENERAL
    let col_widths: [f32; 7] = [131.28, 114.0, 50.0, 50.0, 50.0, 50.0, 78.0];
    let header_bg_ref = header_bg;
    let header_fg_ref = header_fg;
    y = draw_table_header(&mut s, y, header_bg_ref, header_fg_ref, border, &col_widths);

    let row_h = 22.0;
    let min_bottom_before_break = 185.0;

    if payload.subjects.is_empty() {
        let row_bot = y - row_h;
        fill_rect(&mut s, MARGIN, row_bot, CONTENT_W, row_h, paper);
        stroke_rect(&mut s, MARGIN, row_bot, CONTENT_W, row_h, border, 0.65);
        draw_centered_text(
            &mut s,
            PAGE_W * 0.5,
            row_bot + 7.5,
            "Sin asignaturas o calificaciones registradas en este período.",
            "F3",
            8.5,
            muted_ink,
            false,
        );
        y = row_bot;
    } else {
        for (idx, row) in payload.subjects.iter().enumerate() {
            if y - row_h < min_bottom_before_break {
                page_streams.push(s);
                s = String::with_capacity(4096);
                draw_page_backdrop(&mut s, paper, border, accent, &theme.template_style);
                y = PAGE_H - 54.0;
                draw_text(
                    &mut s,
                    MARGIN,
                    y,
                    &truncate_to_width(
                        &format!("BOLETÍN DE NOTAS (Continuación) — {}", payload.student_name),
                        CONTENT_W,
                        9.5,
                        true,
                    ),
                    "F2",
                    9.5,
                    accent,
                );
                y -= 14.0;
                y = draw_table_header(&mut s, y, header_bg_ref, header_fg_ref, border, &col_widths);
            }

            let row_bot = y - row_h;
            let row_bg = if idx % 2 == 1 { zebra_fill } else { paper };
            fill_rect(&mut s, MARGIN, row_bot, CONTENT_W, row_h, row_bg);
            stroke_rect(&mut s, MARGIN, row_bot, CONTENT_W, row_h, border, 0.6);

            let base_y = row_bot + 7.5;
            let mut x = MARGIN;

            // Columna 0: TEMA
            let subj_txt = truncate_to_width(&row.subject_name, col_widths[0] - 12.0, 8.6, true);
            draw_text(&mut s, x + 6.0, base_y, &subj_txt, "F2", 8.6, ink);
            x += col_widths[0];

            // Columna 1: PROFESOR
            draw_line(&mut s, x, row_bot, x, y, border, 0.5);
            let prof_txt = truncate_to_width(&row.teacher_name, col_widths[1] - 12.0, 8.2, false);
            draw_text(&mut s, x + 6.0, base_y, &prof_txt, "F1", 8.2, muted_ink);
            x += col_widths[1];

            // Columnas 2..5: Periodos 1..4 y Columna 6: Promedio Final
            let period_vals = [&row.p1, &row.p2, &row.p3, &row.p4, &row.final_grade];
            for (p_idx, val) in period_vals.iter().enumerate() {
                draw_line(&mut s, x, row_bot, x, y, border, 0.5);
                let w = col_widths[p_idx + 2];
                let is_final = p_idx == 4;
                let font_alias = if is_final { "F2" } else { "F1" };
                let color = if is_final { accent } else { ink };
                let cleaned = truncate_to_width(val, w - 8.0, 8.6, is_final);
                draw_centered_text(&mut s, x + w * 0.5, base_y, &cleaned, font_alias, 8.6, color, is_final);
                x += w;
            }
            y = row_bot;
        }
    }

    // Dos secciones de resumen: Período actual vs General acumulado
    y -= 12.0;
    let sec_h = 62.0;
    if y - sec_h < 182.0 {
        page_streams.push(s);
        s = String::with_capacity(4096);
        draw_page_backdrop(&mut s, paper, border, accent, &theme.template_style);
        y = PAGE_H - 60.0;
    }

    let gap = 10.0;
    let box_w = (CONTENT_W - gap) * 0.5;
    let term_summary_title = if payload.term_label.trim().is_empty() {
        "RESUMEN PERIODO".to_string()
    } else {
        format!("RESUMEN {}", payload.term_label.trim().to_uppercase())
    };
    draw_summary_section_box(
        &mut s,
        MARGIN,
        y,
        box_w,
        &term_summary_title,
        "PROMEDIO DEL PERÍODO:",
        &payload.period_average,
        payload.period_absences,
        payload.period_tardies,
        avg_row_fill,
        border,
        accent,
        ink,
    );
    draw_summary_section_box(
        &mut s,
        MARGIN + box_w + gap,
        y,
        box_w,
        "RESUMEN GENERAL ACUMULADO",
        "PROMEDIO GENERAL:",
        &payload.overall_average,
        payload.absences,
        payload.tardies,
        avg_row_fill,
        border,
        accent,
        ink,
    );

    // Firma institucional (si está habilitada)
    if payload.show_signature {
        let sig_line_y = 128.0;
        if let Some(sig) = sig_ref {
            draw_image_fit(&mut s, sig, PAGE_W * 0.5 - 70.0, sig_line_y + 4.0, 140.0, 46.0, true);
        }
        draw_line(&mut s, PAGE_W * 0.5 - 95.0, sig_line_y, PAGE_W * 0.5 + 95.0, sig_line_y, border, 0.85);
        let signer_txt = if payload.signer_title.trim().is_empty() {
            "Rectoría / Coordinación Académica"
        } else {
            payload.signer_title.trim()
        };
        draw_centered_text(
            &mut s,
            PAGE_W * 0.5,
            sig_line_y - 12.0,
            &truncate_to_width(signer_txt, 220.0, 8.2, false),
            "F2",
            8.2,
            muted_ink,
            true,
        );
    }

    // Pie de página: Ciudad/Dirección + Teléfono + Logo PNG
    let footer_top = 92.0;
    draw_line(&mut s, MARGIN, footer_top, MARGIN + CONTENT_W, footer_top, border.blend(paper, 0.5), 0.6);

    draw_text(
        &mut s,
        MARGIN,
        74.0,
        &truncate_to_width(&payload.school_name, 380.0, 9.5, true),
        "F2",
        9.5,
        accent,
    );
    draw_text(
        &mut s,
        MARGIN,
        60.0,
        &truncate_to_width(&format!("Ciudad / Dirección: {}", payload.city), 380.0, 8.5, false),
        "F1",
        8.5,
        muted_ink,
    );
    draw_text(
        &mut s,
        MARGIN,
        47.0,
        &truncate_to_width(&format!("Teléfono: {}", payload.phone), 380.0, 8.5, false),
        "F1",
        8.5,
        muted_ink,
    );

    let logo_box_x = MARGIN + CONTENT_W - 60.0;
    let logo_box_y = 38.0;
    if let Some(logo) = logo_ref {
        draw_image_fit(&mut s, logo, logo_box_x, logo_box_y, 56.0, 48.0, false);
    } else {
        stroke_rect(&mut s, logo_box_x, logo_box_y, 54.0, 46.0, border, 0.7);
        draw_centered_text(&mut s, logo_box_x + 27.0, logo_box_y + 20.0, "LOGO", "F2", 8.0, muted_ink, true);
    }

    page_streams.push(s);

    // 3. Ensamblar objetos PDF 1.4 válidos con tabla xref exacta
    let mut objects: Vec<(usize, Vec<u8>)> = Vec::new();
    let num_pages = page_streams.len();
    let content_base_id = next_obj_id;
    let page_base_id = content_base_id + num_pages;

    let kids_refs: String = (0..num_pages)
        .map(|i| format!("{} 0 R", page_base_id + i))
        .collect::<Vec<_>>()
        .join(" ");

    objects.push((1, b"<< /Type /Catalog /Pages 2 0 R >>".to_vec()));
    objects.push((
        2,
        format!("<< /Type /Pages /Count {} /Kids [{}] >>", num_pages, kids_refs).into_bytes(),
    ));
    objects.push((
        3,
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".to_vec(),
    ));
    objects.push((
        4,
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>".to_vec(),
    ));
    objects.push((
        5,
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>".to_vec(),
    ));

    // Objetos de imagen XObject + SMask
    let mut xobject_entries = String::new();
    for (_name, iref, img, smask_id_opt) in &image_refs {
        let _ = write!(xobject_entries, "/{} {} 0 R ", iref.name, iref.obj_id);
        let smask_clause = smask_id_opt
            .map(|sid| format!("/SMask {} 0 R ", sid))
            .unwrap_or_default();

        let mut img_obj = format!(
            "<< /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode {}/Length {} >>\nstream\n",
            img.width,
            img.height,
            smask_clause,
            img.rgb_zlib.len()
        )
        .into_bytes();
        img_obj.extend_from_slice(&img.rgb_zlib);
        img_obj.extend_from_slice(b"\nendstream");
        objects.push((iref.obj_id, img_obj));

        if let (Some(sid), Some(alpha_bytes)) = (smask_id_opt, &img.alpha_zlib) {
            let mut smask_obj = format!(
                "<< /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length {} >>\nstream\n",
                img.width,
                img.height,
                alpha_bytes.len()
            )
            .into_bytes();
            smask_obj.extend_from_slice(alpha_bytes);
            smask_obj.extend_from_slice(b"\nendstream");
            objects.push((*sid, smask_obj));
        }
    }

    let xobject_dict = if xobject_entries.is_empty() {
        String::new()
    } else {
        format!(" /XObject << {}>>", xobject_entries)
    };

    for (i, stream_str) in page_streams.iter().enumerate() {
        let content_id = content_base_id + i;
        let compressed = compress_to_vec_zlib(stream_str.as_bytes(), 6);
        let mut c_obj = format!(
            "<< /Filter /FlateDecode /Length {} >>\nstream\n",
            compressed.len()
        )
        .into_bytes();
        c_obj.extend_from_slice(&compressed);
        c_obj.extend_from_slice(b"\nendstream");
        objects.push((content_id, c_obj));

        let page_id = page_base_id + i;
        let page_obj = format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {:.2} {:.2}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>{} >> /Contents {} 0 R >>",
            PAGE_W, PAGE_H, xobject_dict, content_id
        );
        objects.push((page_id, page_obj.into_bytes()));
    }

    objects.sort_by_key(|(id, _)| *id);
    let max_id = objects.last().map(|(id, _)| *id).unwrap_or(0);
    let mut pdf: Vec<u8> = Vec::with_capacity(16384);
    pdf.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    let mut offsets = vec![0usize; max_id + 1];
    for (id, body) in &objects {
        offsets[*id] = pdf.len();
        pdf.extend_from_slice(format!("{id} 0 obj\n").as_bytes());
        pdf.extend_from_slice(body);
        pdf.extend_from_slice(b"\nendobj\n");
    }

    let xref_offset = pdf.len();
    pdf.extend_from_slice(format!("xref\n0 {}\n", max_id + 1).as_bytes());
    pdf.extend_from_slice(b"0000000000 65535 f \n");
    for offset in offsets.iter().skip(1) {
        pdf.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    pdf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            max_id + 1,
            xref_offset
        )
        .as_bytes(),
    );

    Ok(pdf)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_2x2_rgba_png() -> Vec<u8> {
        let mut out = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut out, 2, 2);
            encoder.set_color(ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().unwrap();
            let pixels = [
                255, 0, 0, 255, 0, 255, 0, 128,
                0, 0, 255, 255, 255, 255, 255, 0,
            ];
            writer.write_image_data(&pixels).unwrap();
        }
        out
    }

    #[test]
    fn generates_valid_pdf_with_embedded_rgba_images_and_spanish_text() {
        let sample_png = make_2x2_rgba_png();
        let payload = ReportCardPayload {
            title: "BOLETÍN DE NOTAS".into(),
            subtitle: "Informe Académico".into(),
            school_name: "Gimnasio Moderno Americano".into(),
            city: "Melgar, Tolima".into(),
            phone: "3102303897".into(),
            student_name: "Sofía Ñáñez".into(),
            grade_name: "Quinto A".into(),
            classroom_rank: "#1 de 24".into(),
            academic_year: "2026".into(),
            term_label: "Periodo 4".into(),
            dates_label: "2026-09-21 al 2026-11-30".into(),
            period_average: "4.8".into(),
            period_absences: 0,
            period_tardies: 1,
            overall_average: "4.6".into(),
            absences: 1,
            tardies: 2,
            show_signature: true,
            signer_title: "Rectoría / Coordinación Académica".into(),
            subjects: vec![
                ReportSubjectRow {
                    subject_name: "Matemáticas".into(),
                    teacher_name: "Carlos Gómez".into(),
                    p1: "4.5".into(),
                    p2: "4.7".into(),
                    p3: "4.6".into(),
                    p4: "4.8".into(),
                    final_grade: "4.7".into(),
                },
            ],
            theme: ReportCardTheme::default(),
        };

        let pdf_bytes = generate_report_card_pdf(&payload, Some(&sample_png), Some(&sample_png)).unwrap();
        let ascii = String::from_utf8_lossy(&pdf_bytes);
        assert!(ascii.starts_with("%PDF-1.4"));
        assert!(ascii.trim_end().ends_with("%%EOF"));
        assert!(ascii.contains("/Subtype /Image"));
        assert!(ascii.contains("/SMask"));
        assert!(ascii.contains("/Encoding /WinAnsiEncoding"));
    }
}
