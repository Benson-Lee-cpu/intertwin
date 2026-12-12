use crate::calibration::TimeCalibration;
use crate::export_gcode::{
    effective_segment_feed_mm_min, effective_segment_feed_with_explicit, stadium_bead_area,
    CoolingConfig, PrintQualityConfig,
};
use crate::toolpath_ir::ToolpathIR;
use crate::types::{SliceLayer, X2D_MAX_X_MM, X2D_MAX_Y_MM, X2D_MAX_Z_MM};
use serde::{Deserialize, Serialize};
use std::f32::consts::FRAC_PI_4;

pub const SLOW_NONE: u8 = 0;
pub const SLOW_LAYER_TIME: u8 = 1;
pub const SLOW_OVERHANG: u8 = 2;
pub const SLOW_VOLUMETRIC: u8 = 3;
pub const SLOW_POST_SWAP: u8 = 4;

/// Per-segment diagnostic speed and slowdown attribution aligned 1-to-1 with `ToolpathIR::segments`.
#[derive(Debug, Clone, Copy, Default)]
pub struct SegmentDiagnostic {
    pub actual_speed_mm_s: f32,
    #[allow(dead_code)]
    pub nominal_speed_mm_s: f32,
    /// `0.0` = nominal cruise speed, `1.0` = maximum slowdown.
    pub slowdown_ratio: f32,
    /// Primary slowdown cause: `0=None`, `1=LayerTime`, `2=Overhang`, `3=Volumetric`, `4=PostSwap`.
    pub reason: u8,
}

/// Summary metrics + per-layer scrubber metadata returned to the frontend for Phase A diagnostics.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DiagnosticsSummary {
    pub min_speed_mm_s: f32,
    pub max_speed_mm_s: f32,
    pub avg_speed_mm_s: f32,
    pub pct_overhang_slow: f32,
    pub pct_volumetric_slow: f32,
    pub pct_layer_time_slow: f32,
    pub pct_post_swap_slow: f32,
    pub total_layers: u32,
    pub min_layer_time_sec: f32,
    pub layer_z_mm: Vec<f32>,
    pub layer_tool_id: Vec<u8>,
    pub layer_has_toolchange: Vec<u8>,
    /// Flat `[x, y, z, ...]` active nozzle endpoint for each layer (`len == total_layers * 3`).
    pub layer_head_xyz: Vec<f32>,
}

#[derive(Debug, Clone, Default)]
pub struct ToolpathDiagnostics {
    pub segments: Vec<SegmentDiagnostic>,
    pub summary: DiagnosticsSummary,
}

/// Physics-based X2D print recipe recommendation computed locally in WASM (`Suggest ideal`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IdealPrintSuggestion {
    pub nozzle_mm: f32,
    pub layer_height_mm: f32,
    pub speed_preset: u8,
    pub base_speed_mm_s: f32,
    pub print_accel_mm_s2: f32,
    pub turbo_mode: bool,
    pub part_fan_pct: u8,
    pub aux_fan_pct: u8,
    pub overhang_slowdown_pct: u8,
    pub suggest_flip: bool,
    pub current_overhang_deg: f32,
    pub flipped_overhang_deg: f32,
    pub reason_code: String,
}

/// Unified print telemetry structure returned to the frontend for Phase 8.7/8.8 and the upcoming TAOI UI redesign.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PrintTelemetry {
    /// Model bounding box `[width_x, depth_y, height_z]` in millimeters.
    pub bbox_mm: [f32; 3],
    /// True if all three axes fit inside Bambu Lab X2D (`256 × 256 × 260 mm`).
    pub fits_build_volume: bool,
    /// Human-readable fit summary or explicit axis-by-axis out-of-bounds message.
    pub out_of_bounds_msg: String,
    pub total_layers: u32,
    pub total_time_sec: u32,
    pub tool_a_grams: f32,
    pub tool_a_meters: f32,
    pub tool_a_time_sec: u32,
    pub tool_b_grams: f32,
    pub tool_b_meters: f32,
    pub tool_b_time_sec: u32,
    pub toolchange_count: u32,
    pub max_overhang_deg: f32,
}

/// Maps frontend filament material keys to standard densities (g/cm³).
pub fn filament_density_g_cm3(material_key: &str) -> f32 {
    match material_key.trim().to_ascii_lowercase().as_str() {
        "pla_basic" | "basic_pla" | "matte_pla" | "silk_pla" | "pla" => 1.24,
        "pla_cf" => 1.22,
        "pla_wood" | "wood_pla" => 1.15,
        "petg_translucent" | "translucent_petg" | "petg" | "frosted_glass" | "glass" => 1.27,
        "pa6_cf" | "pa_cf" => 1.16,
        "ceramic_glaze" | "ceramic" => 1.38,
        "brushed_brass" | "brass" => 1.45,
        _ => 1.24,
    }
}

/// Evaluates X2D build-volume fit (`256 × 256 × 260 mm`) and formats an explicit status message.
pub fn check_x2d_bounds(bbox_mm: [f32; 3]) -> (bool, String) {
    let [w, d, h] = bbox_mm;
    let mut exceeded = Vec::new();
    if w > X2D_MAX_X_MM + 0.05 {
        exceeded.push(format!("Width {w:.1} mm > 256 mm"));
    }
    if d > X2D_MAX_Y_MM + 0.05 {
        exceeded.push(format!("Depth {d:.1} mm > 256 mm"));
    }
    if h > X2D_MAX_Z_MM + 0.05 {
        exceeded.push(format!("Height {h:.1} mm > 260 mm"));
    }

    if exceeded.is_empty() {
        (
            true,
            format!("Footprint {w:.1} × {d:.1} × {h:.1} mm — fits 256×256×260 mm bed"),
        )
    } else {
        (false, format!("OUT OF BOUNDS: {}", exceeded.join(", ")))
    }
}

/// Computes exact trapezoidal or triangular move duration (seconds) given distance `dist_mm`,
/// entrance speed `v0`, exit speed `v1`, cruise target `v_cruise`, and acceleration `accel`.
fn trapezoid_move_time(dist_mm: f32, v0: f32, v1: f32, v_cruise: f32, accel: f32) -> f32 {
    if dist_mm <= 1e-5 {
        return 0.0;
    }
    let a = accel.max(100.0);
    let vc = v_cruise.max(1.0);
    let v_start = v0.clamp(0.0, vc);
    let v_end = v1.clamp(0.0, vc);

    let d_acc = ((vc * vc - v_start * v_start) / (2.0 * a)).max(0.0);
    let d_dec = ((vc * vc - v_end * v_end) / (2.0 * a)).max(0.0);

    if d_acc + d_dec <= dist_mm {
        let t_acc = (vc - v_start) / a;
        let t_dec = (vc - v_end) / a;
        let t_cruise = (dist_mm - d_acc - d_dec) / vc;
        t_acc + t_cruise + t_dec
    } else {
        let v_peak_sq = (0.5 * (v_start * v_start + v_end * v_end) + a * dist_mm).max(0.0);
        let v_peak = v_peak_sq.sqrt().max(v_start.max(v_end));
        let t_acc = (v_peak - v_start).max(0.0) / a;
        let t_dec = (v_peak - v_end).max(0.0) / a;
        t_acc + t_dec
    }
}

/// Computes maximum safe cornering speed between two unit segment directions using
/// a Bambu/Marlin-style junction velocity limit (`2 * v * sin(alpha/2) <= v_j`).
fn junction_speed(
    dir_prev: [f32; 3],
    dir_curr: [f32; 3],
    v_prev: f32,
    v_curr: f32,
    junction_speed_mm_s: f32,
) -> f32 {
    let dot = (dir_prev[0] * dir_curr[0]
        + dir_prev[1] * dir_curr[1]
        + dir_prev[2] * dir_curr[2])
        .clamp(-1.0, 1.0);
    let max_pair = v_prev.min(v_curr);
    if dot > 0.999 {
        return max_pair;
    }
    let sin_half = ((1.0 - dot) * 0.5).max(0.0).sqrt();
    if sin_half < 1e-4 {
        return max_pair;
    }
    let v_junc = junction_speed_mm_s.max(1.0) / (2.0 * sin_half);
    max_pair.min(v_junc)
}

struct ChainMove {
    dist: f32,
    dir: [f32; 3],
    v_cruise: f32,
}

/// Evaluates a continuous chain of connected extrusion segments with forward + backward
/// kinematic lookahead so short halftone/weave segments never overestimate peak velocity.
fn estimate_chain_time_sec(
    chain: &[ChainMove],
    print_accel_mm_s2: f32,
    junction_speed_mm_s: f32,
) -> f32 {
    let n = chain.len();
    if n == 0 {
        return 0.0;
    }
    let accel = print_accel_mm_s2.clamp(500.0, 15_000.0);

    let mut v_j = vec![0.0f32; n + 1];
    for i in 1..n {
        v_j[i] = junction_speed(
            chain[i - 1].dir,
            chain[i].dir,
            chain[i - 1].v_cruise,
            chain[i].v_cruise,
            junction_speed_mm_s,
        );
    }

    for i in 0..n {
        let v_reach = (v_j[i] * v_j[i] + 2.0 * accel * chain[i].dist).sqrt();
        if v_j[i + 1] > v_reach {
            v_j[i + 1] = v_reach;
        }
    }

    for i in (0..n).rev() {
        let v_reach = (v_j[i + 1] * v_j[i + 1] + 2.0 * accel * chain[i].dist).sqrt();
        if v_j[i] > v_reach {
            v_j[i] = v_reach;
        }
    }

    let mut total = 0.0f32;
    for i in 0..n {
        total += trapezoid_move_time(
            chain[i].dist,
            v_j[i],
            v_j[i + 1],
            chain[i].v_cruise,
            accel,
        );
    }
    total
}

/// Estimates filament mass/length per tool, trapezoidal+junction print time, X2D dual-nozzle
/// toolchange overhead, and build-volume fit from the unified `ToolpathIR` using baseline X2D calibration.
#[allow(clippy::too_many_arguments)]
pub fn estimate_print_telemetry(
    ir: &ToolpathIR,
    bbox_mm: [f32; 3],
    total_layers: usize,
    max_macro_overhang_deg: f32,
    material_a: &str,
    material_b: &str,
    cooling: CoolingConfig,
    quality: PrintQualityConfig,
) -> PrintTelemetry {
    estimate_print_telemetry_with_calibration(
        ir,
        bbox_mm,
        total_layers,
        max_macro_overhang_deg,
        material_a,
        material_b,
        cooling,
        quality,
        &TimeCalibration::default(),
    )
}

/// Estimates print telemetry using an explicit `TimeCalibration` parameter table.
#[allow(clippy::too_many_arguments)]
pub fn estimate_print_telemetry_with_calibration(
    ir: &ToolpathIR,
    bbox_mm: [f32; 3],
    total_layers: usize,
    max_macro_overhang_deg: f32,
    material_a: &str,
    material_b: &str,
    cooling: CoolingConfig,
    quality: PrintQualityConfig,
    calibration: &TimeCalibration,
) -> PrintTelemetry {
    let (fits_build_volume, out_of_bounds_msg) = check_x2d_bounds(bbox_mm);

    if ir.segments.is_empty() {
        return PrintTelemetry {
            bbox_mm,
            fits_build_volume,
            out_of_bounds_msg,
            total_layers: total_layers as u32,
            max_overhang_deg: max_macro_overhang_deg,
            ..PrintTelemetry::default()
        };
    }

    let cal = calibration.sanitized();
    let filament_area = FRAC_PI_4 * cal.filament_diameter_mm * cal.filament_diameter_mm;
    let density_a = filament_density_g_cm3(material_a);
    let density_b = filament_density_g_cm3(material_b);
    let slowdown_ratio = (cooling.overhang_slowdown_pct.clamp(25, 100) as f32) / 100.0;
    let overhang_thresh = cooling.overhang_threshold_deg.clamp(15.0, 75.0);
    let print_accel = if quality.print_accel_mm_s2.is_finite() && quality.print_accel_mm_s2 > 0.0 {
        quality.print_accel_mm_s2.clamp(500.0, 15_000.0)
    } else {
        cal.default_print_accel_mm_s2
    };
    let travel_speed = quality.travel_speed_mm_s.clamp(200.0, 400.0);
    let prime_tail_len = quality.internal_prime_tail_mm.clamp(0.0, 12.0);
    let post_swap_dist = quality.post_swap_slowdown_mm.clamp(0.0, 15.0);

    let mut vol_a_mm3 = 0.0f64;
    let mut vol_b_mm3 = 0.0f64;
    let mut time_a_sec = 0.0f64;
    let mut time_b_sec = 0.0f64;
    let mut toolchange_count: u32 = 0;
    let mut max_seg_overhang_deg = max_macro_overhang_deg;

    let mut prev_tool: Option<u8> = None;
    let mut last_pos: Option<[f32; 3]> = None;
    let mut cur_chain: Vec<ChainMove> = Vec::with_capacity(256);
    let mut cur_chain_tool: u8 = 0;
    let mut post_swap_rem_mm: f32 = 0.0;

    let flush_chain = |chain: &mut Vec<ChainMove>,
                       tool_id: u8,
                       ta: &mut f64,
                       tb: &mut f64| {
        if chain.is_empty() {
            return;
        }
        let dt = estimate_chain_time_sec(chain, print_accel, cal.junction_speed_mm_s) as f64;
        if tool_id == 0 {
            *ta += dt;
        } else {
            *tb += dt;
        }
        chain.clear();
    };

    for seg in &ir.segments {
        let dx = seg.p1[0] - seg.p0[0];
        let dy = seg.p1[1] - seg.p0[1];
        let dz = seg.p1[2] - seg.p0[2];
        let dist = (dx * dx + dy * dy + dz * dz).sqrt();
        if dist <= 1e-4 {
            continue;
        }

        if seg.local_overhang_deg > max_seg_overhang_deg {
            max_seg_overhang_deg = seg.local_overhang_deg;
        }

        let vol_mm3 = (stadium_bead_area(seg.width, seg.height) * dist) as f64;
        if seg.tool_id == 0 {
            vol_a_mm3 += vol_mm3;
        } else {
            vol_b_mm3 += vol_mm3;
        }

        let tool_changed = prev_tool.map(|pt| pt != seg.tool_id).unwrap_or(false);
        if tool_changed {
            toolchange_count += 1;
            post_swap_rem_mm = post_swap_dist;

            // Account for internal prime tail extrusion volume & time (when R > 4mm)
            let r_local = seg.p0[0].hypot(seg.p0[1]);
            let eff_tail = prime_tail_len.min((r_local - 4.0).max(0.0));
            if eff_tail >= 0.5 {
                let tail_vol = (stadium_bead_area(seg.width, seg.height) * eff_tail) as f64;
                let tail_v = (effective_segment_feed_mm_min(
                    2700.0,
                    seg.width,
                    seg.height,
                    false,
                    1.0,
                    true,
                    &quality,
                ) / 60.0)
                    .max(1.0);
                let tail_t = trapezoid_move_time(eff_tail, 0.0, 0.0, tail_v, print_accel) as f64;
                if seg.tool_id == 0 {
                    vol_a_mm3 += tail_vol;
                    time_a_sec += tail_t;
                } else {
                    vol_b_mm3 += tail_vol;
                    time_b_sec += tail_t;
                }
            }
        }

        let travel_dist = last_pos
            .map(|lp| {
                let tx = seg.p0[0] - lp[0];
                let ty = seg.p0[1] - lp[1];
                let tz = seg.p0[2] - lp[2];
                (tx * tx + ty * ty + tz * tz).sqrt()
            })
            .unwrap_or(0.0);

        let disconnected = prev_tool.is_none() || tool_changed || travel_dist > 0.05;
        if disconnected {
            flush_chain(&mut cur_chain, cur_chain_tool, &mut time_a_sec, &mut time_b_sec);
            cur_chain_tool = seg.tool_id;

            if last_pos.is_some() && (tool_changed || travel_dist > 0.05) {
                let travel_t = trapezoid_move_time(
                    travel_dist,
                    0.0,
                    0.0,
                    travel_speed,
                    cal.travel_accel_mm_s2,
                ) as f64
                    + cal.retract_time_sec as f64;
                if seg.tool_id == 0 {
                    time_a_sec += travel_t;
                } else {
                    time_b_sec += travel_t;
                }
            }
        }

        let is_overhang = cooling.overhang_boost
            && (seg.local_overhang_deg >= overhang_thresh
                || seg.flow_mult > cal.overhang_flow_thresh);
        let in_post_swap = post_swap_rem_mm > 0.0;
        let eff_feed_mm_min = effective_segment_feed_with_explicit(
            seg.feedrate,
            seg.width,
            seg.height,
            is_overhang,
            slowdown_ratio,
            in_post_swap,
            &quality,
            seg.explicit_speed,
        );
        if in_post_swap {
            post_swap_rem_mm = (post_swap_rem_mm - dist).max(0.0);
        }
        let v_cruise = eff_feed_mm_min / 60.0;

        cur_chain.push(ChainMove {
            dist,
            dir: [dx / dist, dy / dist, dz / dist],
            v_cruise,
        });

        prev_tool = Some(seg.tool_id);
        last_pos = Some(seg.p1);
    }

    flush_chain(&mut cur_chain, cur_chain_tool, &mut time_a_sec, &mut time_b_sec);

    let tool_a_meters = (vol_a_mm3 / filament_area as f64 / 1000.0) as f32;
    let tool_b_meters = (vol_b_mm3 / filament_area as f64 / 1000.0) as f32;
    let tool_a_grams = ((vol_a_mm3 / 1000.0) * density_a as f64) as f32;
    let tool_b_grams = ((vol_b_mm3 / 1000.0) * density_b as f64) as f32;

    let scale = cal.time_scale_factor as f64;
    let tool_a_time_sec = (time_a_sec * scale).round() as u32;
    let tool_b_time_sec = (time_b_sec * scale).round() as u32;
    let total_time_sec = (cal.prep_time_sec as f64
        + (time_a_sec + time_b_sec + (toolchange_count as f64) * (cal.toolchange_time_sec as f64))
            * scale)
        .round() as u32;

    PrintTelemetry {
        bbox_mm,
        fits_build_volume,
        out_of_bounds_msg,
        total_layers: total_layers as u32,
        total_time_sec,
        tool_a_grams,
        tool_a_meters,
        tool_a_time_sec,
        tool_b_grams,
        tool_b_meters,
        tool_b_time_sec,
        toolchange_count,
        max_overhang_deg: max_seg_overhang_deg,
    }
}

/// Evaluates per-segment actual speed and slowdown cause (`LayerTime`, `Overhang`, `Volumetric`,
/// `PostSwap`) across the unified `ToolpathIR`, plus per-layer scrubber metadata (`Z`, tool, head XYZ).
pub fn analyze_toolpath_diagnostics(
    ir: &ToolpathIR,
    total_layers_hint: usize,
    cooling: CoolingConfig,
    quality: PrintQualityConfig,
    calibration: &TimeCalibration,
    min_layer_time_sec: f32,
) -> ToolpathDiagnostics {
    let seg_count = ir.segments.len();
    if seg_count == 0 {
        return ToolpathDiagnostics::default();
    }

    let max_layer_in_ir = ir
        .segments
        .iter()
        .map(|s| s.layer_idx as usize)
        .max()
        .unwrap_or(0);
    let total_layers = total_layers_hint.max(max_layer_in_ir + 1).max(1);

    let cal = calibration.sanitized();
    let speed_scale = quality.base_print_speed_mm_s.clamp(15.0, 180.0) / 45.0;
    let slowdown_ratio = (cooling.overhang_slowdown_pct.clamp(25, 100) as f32) / 100.0;
    let overhang_thresh = cooling.overhang_threshold_deg.clamp(15.0, 75.0);
    let post_swap_dist = quality.post_swap_slowdown_mm.clamp(0.0, 15.0);
    let post_swap_mult = quality.post_swap_speed_mult.clamp(0.3, 1.0);
    let min_floor = quality.min_speed_floor_mm_s.clamp(8.0, 40.0);
    let target_layer_sec = min_layer_time_sec.clamp(0.0, 30.0);

    let mut pre_speed = vec![0.0f32; seg_count];
    let mut nom_speed = vec![0.0f32; seg_count];
    let mut pre_reason = vec![SLOW_NONE; seg_count];
    let mut layer_dur_sec = vec![0.0f32; total_layers];
    let mut layer_z_mm = vec![0.0f32; total_layers];
    let mut layer_tool_id = vec![0u8; total_layers];
    let mut layer_has_toolchange = vec![0u8; total_layers];
    let mut layer_head_xyz = vec![0.0f32; total_layers * 3];

    let mut prev_tool: Option<u8> = None;
    let mut post_swap_rem_mm = 0.0f32;
    let max_explicit_speed_mm_s = ir
        .segments
        .iter()
        .filter(|s| s.explicit_speed)
        .map(|s| s.feedrate / 60.0)
        .fold(0.0f32, f32::max);

    for (idx, seg) in ir.segments.iter().enumerate() {
        let l = (seg.layer_idx as usize).min(total_layers - 1);
        let dx = seg.p1[0] - seg.p0[0];
        let dy = seg.p1[1] - seg.p0[1];
        let dz = seg.p1[2] - seg.p0[2];
        let dist = (dx * dx + dy * dy + dz * dz).sqrt();

        let tool_changed = prev_tool.map(|pt| pt != seg.tool_id).unwrap_or(false);
        if tool_changed {
            post_swap_rem_mm = post_swap_dist;
            layer_has_toolchange[l] = 1;
        }
        prev_tool = Some(seg.tool_id);

        layer_z_mm[l] = layer_z_mm[l].max(seg.p1[2] + 0.5 * seg.height);
        layer_tool_id[l] = seg.tool_id;
        layer_head_xyz[l * 3] = seg.p1[0];
        layer_head_xyz[l * 3 + 1] = seg.p1[1];
        layer_head_xyz[l * 3 + 2] = seg.p1[2] + 0.5 * seg.height;

        let (base_nom, mut speed) = if seg.explicit_speed {
            let s_cur = (seg.feedrate / 60.0).clamp(min_floor, 300.0);
            let s_nom = max_explicit_speed_mm_s.max(s_cur).clamp(min_floor, 300.0);
            (s_nom, s_cur)
        } else {
            let s_nom = ((seg.feedrate * speed_scale) / 60.0).clamp(min_floor, 300.0);
            (s_nom, s_nom)
        };
        let mut reason = SLOW_NONE;

        let is_overhang = cooling.overhang_boost
            && (seg.local_overhang_deg >= overhang_thresh
                || seg.flow_mult > cal.overhang_flow_thresh);
        if is_overhang && !seg.explicit_speed && slowdown_ratio < 0.99 {
            speed *= slowdown_ratio;
            reason = SLOW_OVERHANG;
        } else if seg.explicit_speed && (is_overhang || speed < base_nom * 0.95) {
            reason = SLOW_OVERHANG;
        }

        let in_post_swap = post_swap_rem_mm > 0.0;
        if in_post_swap && post_swap_mult < 0.99 {
            speed *= post_swap_mult;
            if reason == SLOW_NONE {
                reason = SLOW_POST_SWAP;
            }
        }
        if in_post_swap {
            post_swap_rem_mm = (post_swap_rem_mm - dist).max(0.0);
        }

        if quality.max_volumetric_speed_mm3_s > 0.1 {
            let area = stadium_bead_area(seg.width, seg.height);
            let vol_limit_speed = quality.max_volumetric_speed_mm3_s / area;
            if vol_limit_speed < speed - 0.25 {
                speed = vol_limit_speed;
                reason = SLOW_VOLUMETRIC;
            }
        }

        let eff = speed.clamp(min_floor, 300.0);
        pre_speed[idx] = eff;
        nom_speed[idx] = base_nom;
        pre_reason[idx] = reason;

        if dist > 1e-4 {
            layer_dur_sec[l] += dist / eff.max(1.0);
        }
    }

    // Second pass: minimum layer cooling time slowdown (typical thin-neck / top-tip thermal protection)
    let mut segments = Vec::with_capacity(seg_count);
    let mut min_s = f32::INFINITY;
    let mut max_s = 0.0f32;
    let mut sum_s_dist = 0.0f64;
    let mut total_dist = 0.0f64;
    let mut cnt_overhang = 0usize;
    let mut cnt_vol = 0usize;
    let mut cnt_layer = 0usize;
    let mut cnt_swap = 0usize;

    for (idx, seg) in ir.segments.iter().enumerate() {
        let l = (seg.layer_idx as usize).min(total_layers - 1);
        let mut speed = pre_speed[idx];
        let mut reason = pre_reason[idx];

        if target_layer_sec > 0.5 && l > 0 && layer_dur_sec[l] > 0.05 && layer_dur_sec[l] < target_layer_sec {
            let lt_scale = (layer_dur_sec[l] / target_layer_sec).clamp(0.25, 1.0);
            let lt_speed = (speed * lt_scale).max(min_floor);
            if lt_speed < speed - 0.5 {
                speed = lt_speed;
                if reason == SLOW_NONE {
                    reason = SLOW_LAYER_TIME;
                }
            }
        }

        let nom = nom_speed[idx].max(1.0);
        let ratio = (1.0 - (speed / nom)).clamp(0.0, 1.0);
        if ratio < 0.04 {
            reason = SLOW_NONE;
        }

        match reason {
            SLOW_OVERHANG => cnt_overhang += 1,
            SLOW_VOLUMETRIC => cnt_vol += 1,
            SLOW_LAYER_TIME => cnt_layer += 1,
            SLOW_POST_SWAP => cnt_swap += 1,
            _ => {}
        }

        min_s = min_s.min(speed);
        max_s = max_s.max(speed);
        let dx = seg.p1[0] - seg.p0[0];
        let dy = seg.p1[1] - seg.p0[1];
        let dz = seg.p1[2] - seg.p0[2];
        let dist = (dx * dx + dy * dy + dz * dz).sqrt() as f64;
        sum_s_dist += (speed as f64) * dist;
        total_dist += dist;

        segments.push(SegmentDiagnostic {
            actual_speed_mm_s: speed,
            nominal_speed_mm_s: nom,
            slowdown_ratio: ratio,
            reason,
        });
    }

    let inv_n = 100.0 / (seg_count.max(1) as f32);
    let summary = DiagnosticsSummary {
        min_speed_mm_s: if min_s.is_finite() { min_s } else { 0.0 },
        max_speed_mm_s: max_s,
        avg_speed_mm_s: if total_dist > 1e-4 {
            (sum_s_dist / total_dist) as f32
        } else {
            0.0
        },
        pct_overhang_slow: cnt_overhang as f32 * inv_n,
        pct_volumetric_slow: cnt_vol as f32 * inv_n,
        pct_layer_time_slow: cnt_layer as f32 * inv_n,
        pct_post_swap_slow: cnt_swap as f32 * inv_n,
        total_layers: total_layers as u32,
        min_layer_time_sec: target_layer_sec,
        layer_z_mm,
        layer_tool_id,
        layer_has_toolchange,
        layer_head_xyz,
    };

    ToolpathDiagnostics { segments, summary }
}

/// Maps an extrusion speed (`mm/s`) into a perceptual slicer heatmap RGB `[0..1, 0..1, 0..1]`
/// (Blue = slow → Cyan → Green → Amber → Red = fast).
pub fn speed_to_rgb(speed_mm_s: f32, min_speed: f32, max_speed: f32) -> [f32; 3] {
    let span = (max_speed - min_speed).max(4.0);
    let t = ((speed_mm_s - min_speed) / span).clamp(0.0, 1.0);
    // 5-stop perceptual ramp matching classic 3D slicer speed heatmaps
    const STOPS: [[f32; 3]; 5] = [
        [0.145, 0.388, 0.922], // 0.00: deep blue (#2563eb)
        [0.024, 0.714, 0.831], // 0.25: cyan (#06b6d4)
        [0.133, 0.773, 0.369], // 0.50: green (#22c55e)
        [0.961, 0.620, 0.043], // 0.75: amber (#f59e0b)
        [0.937, 0.267, 0.267], // 1.00: red (#ef4444)
    ];
    let scaled = t * 4.0;
    let idx = (scaled.floor() as usize).min(3);
    let f = scaled - idx as f32;
    let a = STOPS[idx];
    let b = STOPS[idx + 1];
    [
        a[0] + (b[0] - a[0]) * f,
        a[1] + (b[1] - a[1]) * f,
        a[2] + (b[2] - a[2]) * f,
    ]
}

/// Maps slowdown cause and ratio (`0..1`) into high-contrast diagnostic RGB `[0..1, 0..1, 0..1]`.
pub fn slowdown_to_rgb(reason: u8, ratio: f32) -> [f32; 3] {
    let base = [0.62, 0.66, 0.72]; // neutral cool slate for non-slowed segments
    if reason == SLOW_NONE || ratio < 0.04 {
        return base;
    }
    let target = match reason {
        SLOW_LAYER_TIME => [0.055, 0.647, 0.914], // sky cyan (#0ea5e9)
        SLOW_OVERHANG => [0.976, 0.451, 0.086],   // vivid orange (#f97316)
        SLOW_VOLUMETRIC => [0.882, 0.114, 0.282], // rose magenta (#e11d48)
        SLOW_POST_SWAP => [0.545, 0.361, 0.965],  // violet (#8b5cf6)
        _ => base,
    };
    let k = (0.45 + 0.55 * (ratio * 1.4).clamp(0.0, 1.0)).clamp(0.45, 1.0);
    [
        base[0] + (target[0] - base[0]) * k,
        base[1] + (target[1] - base[1]) * k,
        base[2] + (target[2] - base[2]) * k,
    ]
}

/// Estimates worst-case outward overhang angle from `layers` in both upright and upside-down directions.
pub fn estimate_upright_vs_flipped_overhang(layers: &[SliceLayer]) -> (f32, f32) {
    if layers.len() < 2 {
        return (0.0, 0.0);
    }
    let avg_r: Vec<(f32, f32)> = layers
        .iter()
        .filter_map(|l| {
            let mut sum = 0.0f32;
            let mut cnt = 0usize;
            for c in &l.contours {
                for p in &c.points {
                    sum += p.x.hypot(p.y);
                    cnt += 1;
                }
            }
            if cnt > 0 {
                Some((l.z_mm, sum / cnt as f32))
            } else {
                None
            }
        })
        .collect();
    if avg_r.len() < 2 {
        return (0.0, 0.0);
    }

    let mut max_up = 0.0f32;
    let mut max_flip = 0.0f32;
    for w in avg_r.windows(2) {
        let dz = (w[1].0 - w[0].0).abs();
        if dz < 1e-4 {
            continue;
        }
        let dr = w[1].1 - w[0].1;
        if dr > 0.0 {
            max_up = max_up.max((dr / dz).atan().to_degrees().clamp(0.0, 89.0));
        } else if dr < 0.0 {
            max_flip = max_flip.max(((-dr) / dz).atan().to_degrees().clamp(0.0, 89.0));
        }
    }
    (max_up, max_flip)
}

/// Computes physics-based Bambu Lab X2D print recipe recommendations (`Suggest ideal`).
#[allow(clippy::too_many_arguments)]
pub fn suggest_ideal_print_settings(
    bbox_mm: [f32; 3],
    max_overhang_deg: f32,
    wall_thickness_mm: f32,
    weave_enabled: bool,
    perforation_enabled: bool,
    max_bridge_span_mm: f32,
    layers: &[SliceLayer],
) -> IdealPrintSuggestion {
    let diam = bbox_mm[0].max(bbox_mm[1]);
    let height = bbox_mm[2];
    let (prof_up, prof_flip) = estimate_upright_vs_flipped_overhang(layers);
    let current_ov = max_overhang_deg.max(prof_up);
    let suggest_flip = prof_up > 45.0 && (prof_up - prof_flip) >= 10.0 && prof_flip < 48.0;

    let prefer_08 = (weave_enabled && current_ov <= 52.0)
        || (!perforation_enabled
            && wall_thickness_mm >= 1.55
            && current_ov <= 46.0
            && height >= 145.0
            && diam >= 105.0);

    let nozzle_mm = if prefer_08 { 0.8 } else { 0.4 };

    let layer_height_mm = if nozzle_mm >= 0.7 {
        if current_ov > 45.0 {
            0.28
        } else if current_ov > 32.0 {
            0.36
        } else {
            0.44
        }
    } else if current_ov > 50.0 || max_bridge_span_mm > 8.0 {
        0.16
    } else if current_ov > 36.0 || perforation_enabled {
        0.20
    } else {
        0.24
    };

    let fine_needed =
        current_ov > 40.0 || weave_enabled || perforation_enabled || height > 140.0;
    let speed_preset = if fine_needed { 1u8 } else { 0u8 };
    let base_speed_mm_s = if current_ov > 54.0 {
        30.0
    } else if fine_needed {
        35.0
    } else {
        70.0
    };
    let print_accel_mm_s2 = if fine_needed { 2500.0 } else { 4500.0 };

    let (turbo_mode, part_fan_pct, aux_fan_pct, overhang_slowdown_pct) =
        if current_ov > 48.0 || max_bridge_span_mm > 8.0 {
            (true, 100u8, 85u8, 55u8)
        } else if current_ov > 36.0 || weave_enabled {
            (false, 85u8, 30u8, 65u8)
        } else {
            (false, 70u8, 0u8, 75u8)
        };

    let reason_code = if suggest_flip {
        "flip_recommended"
    } else if current_ov > 48.0 {
        "steep_overhang"
    } else if weave_enabled {
        "weave_mode"
    } else if perforation_enabled {
        "kumiko_detail"
    } else if prefer_08 {
        "large_lampshade"
    } else {
        "balanced_fine"
    }
    .to_string();

    IdealPrintSuggestion {
        nozzle_mm,
        layer_height_mm,
        speed_preset,
        base_speed_mm_s,
        print_accel_mm_s2,
        turbo_mode,
        part_fan_pct,
        aux_fan_pct,
        overhang_slowdown_pct,
        suggest_flip,
        current_overhang_deg: current_ov,
        flipped_overhang_deg: prof_flip,
        reason_code,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::toolpath_ir::{build_toolpath_ir, ExtrusionSegment, WeaveParams};
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn trapezoidal_profile_penalizes_short_zigzag_segments_vs_straight_line() {
        let cal = TimeCalibration::default();
        let straight = vec![ChainMove {
            dist: 100.0,
            dir: [1.0, 0.0, 0.0],
            v_cruise: 100.0,
        }];
        let t_straight = estimate_chain_time_sec(
            &straight,
            cal.default_print_accel_mm_s2,
            cal.junction_speed_mm_s,
        );

        let mut zigzag = Vec::with_capacity(100);
        for i in 0..100 {
            let dir = if i % 2 == 0 {
                [1.0, 0.0, 0.0]
            } else {
                [0.0, 1.0, 0.0]
            };
            zigzag.push(ChainMove {
                dist: 1.0,
                dir,
                v_cruise: 100.0,
            });
        }
        let t_zigzag = estimate_chain_time_sec(
            &zigzag,
            cal.default_print_accel_mm_s2,
            cal.junction_speed_mm_s,
        );

        assert!(
            t_zigzag > t_straight * 2.0,
            "90-deg short zigzag ({t_zigzag:.2}s) must be much slower than straight 100mm ({t_straight:.2}s)"
        );
    }

    #[test]
    fn calibration_profile_adjusts_toolchange_and_scale_predictably() {
        let profile = [40.0, 0.0, 40.0, 10.0];
        let mesh = build_vessel_mesh(&profile, 32, 8).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.20, 2.0, 0.40).expect("slice ok");
        let ir = build_toolpath_ir(&layers, 0.20, WeaveParams::default());

        let base = estimate_print_telemetry_with_calibration(
            &ir,
            mesh.bounds_mm,
            layers.len(),
            0.0,
            "matte_pla",
            "matte_pla",
            CoolingConfig::default(),
            PrintQualityConfig::standard(),
            &TimeCalibration::default(),
        );
        let slower_cal = TimeCalibration {
            toolchange_time_sec: 18.0,
            time_scale_factor: 1.10,
            ..TimeCalibration::default()
        };
        let slower = estimate_print_telemetry_with_calibration(
            &ir,
            mesh.bounds_mm,
            layers.len(),
            0.0,
            "matte_pla",
            "matte_pla",
            CoolingConfig::default(),
            PrintQualityConfig::standard(),
            &slower_cal,
        );

        assert!(slower.total_time_sec > base.total_time_sec + 300);
    }

    #[test]
    fn dual_color_cylinder_estimates_split_grams_meters_and_x2d_toolchanges() {
        let profile = [40.0, 0.0, 40.0, 20.0];
        let mesh = build_vessel_mesh(&profile, 64, 16).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.20, 1.8, 0.40).expect("slice ok");
        let ir = build_toolpath_ir(&layers, 0.20, WeaveParams::default());

        let tel = estimate_print_telemetry(
            &ir,
            mesh.bounds_mm,
            layers.len(),
            0.0,
            "matte_pla",
            "translucent_petg",
            CoolingConfig::default(),
            PrintQualityConfig::standard(),
        );
        let tel_fine = estimate_print_telemetry(
            &ir,
            mesh.bounds_mm,
            layers.len(),
            0.0,
            "matte_pla",
            "translucent_petg",
            CoolingConfig::default(),
            PrintQualityConfig::lampshade_fine(),
        );

        assert!(tel.fits_build_volume);
        assert!(tel.out_of_bounds_msg.contains("fits 256×256×260 mm bed"));
        assert_eq!(tel.total_layers, 100);
        assert_eq!(tel.toolchange_count, 99);
        assert!(tel.tool_a_grams > 0.5 && tel.tool_b_grams > 0.5);
        assert!(tel.tool_a_meters > 0.2 && tel.tool_b_meters > 0.2);
        assert!(tel.tool_b_grams > tel.tool_a_grams);
        assert!(tel.total_time_sec > 360 + 99 * 12);
        assert!(tel_fine.total_time_sec > tel.total_time_sec);
    }

    #[test]
    fn out_of_bounds_reports_exact_exceeded_axes() {
        let (fits, msg) = check_x2d_bounds([262.4, 180.0, 272.5]);
        assert!(!fits);
        assert!(msg.contains("OUT OF BOUNDS"));
        assert!(msg.contains("Width 262.4 mm > 256 mm"));
        assert!(msg.contains("Height 272.5 mm > 260 mm"));
        assert!(!msg.contains("Depth"));
    }

    #[test]
    fn filament_density_table_matches_phase_8_7_spec() {
        assert!((filament_density_g_cm3("matte_pla") - 1.24).abs() < 1e-4);
        assert!((filament_density_g_cm3("silk_pla") - 1.24).abs() < 1e-4);
        assert!((filament_density_g_cm3("pla_cf") - 1.22).abs() < 1e-4);
        assert!((filament_density_g_cm3("pla_wood") - 1.15).abs() < 1e-4);
        assert!((filament_density_g_cm3("translucent_petg") - 1.27).abs() < 1e-4);
        assert!((filament_density_g_cm3("pa6_cf") - 1.16).abs() < 1e-4);
    }

    #[test]
    fn empty_ir_returns_zero_time_and_grams() {
        let tel = estimate_print_telemetry(
            &ToolpathIR::default(),
            [100.0, 100.0, 150.0],
            0,
            0.0,
            "matte_pla",
            "matte_pla",
            CoolingConfig::default(),
            PrintQualityConfig::default(),
        );
        assert_eq!(tel.total_time_sec, 0);
        assert_eq!(tel.tool_a_grams, 0.0);
        assert!(tel.fits_build_volume);
        let _ = ExtrusionSegment {
            p0: [0.0; 3],
            p1: [1.0, 0.0, 0.0],
            width: 0.4,
            height: 0.2,
            tool_id: 0,
            flow_mult: 1.0,
            feedrate: 2700.0,
            droop: 0.0,
            local_overhang_deg: 0.0,
            layer_idx: 0,
            explicit_speed: false,
        };
    }

    #[test]
    fn diagnostics_identifies_overhang_and_volumetric_slowdowns() {
        let ir = ToolpathIR {
            segments: vec![
                ExtrusionSegment {
                    p0: [0.0, 0.0, 0.1],
                    p1: [40.0, 0.0, 0.1],
                    width: 0.4,
                    height: 0.2,
                    tool_id: 0,
                    flow_mult: 1.0,
                    feedrate: 2700.0,
                    droop: 0.0,
                    local_overhang_deg: 10.0,
                    layer_idx: 0,
                    explicit_speed: false,
                },
                ExtrusionSegment {
                    p0: [0.0, 0.0, 0.3],
                    p1: [40.0, 0.0, 0.3],
                    width: 0.4,
                    height: 0.2,
                    tool_id: 0,
                    flow_mult: 1.0,
                    feedrate: 2700.0,
                    droop: 0.0,
                    local_overhang_deg: 55.0,
                    layer_idx: 1,
                    explicit_speed: false,
                },
                ExtrusionSegment {
                    p0: [0.0, 0.0, 0.5],
                    p1: [40.0, 0.0, 0.5],
                    width: 1.6,
                    height: 0.6,
                    tool_id: 1,
                    flow_mult: 1.0,
                    feedrate: 2700.0,
                    droop: 0.0,
                    local_overhang_deg: 0.0,
                    layer_idx: 2,
                    explicit_speed: false,
                },
            ],
        };
        let diag = analyze_toolpath_diagnostics(
            &ir,
            3,
            CoolingConfig::default(),
            PrintQualityConfig::standard(),
            &TimeCalibration::default(),
            0.0,
        );
        assert_eq!(diag.segments.len(), 3);
        assert_eq!(diag.segments[0].reason, SLOW_NONE);
        assert_eq!(diag.segments[1].reason, SLOW_OVERHANG);
        assert_eq!(diag.segments[2].reason, SLOW_VOLUMETRIC);
        assert!(diag.summary.max_speed_mm_s > diag.summary.min_speed_mm_s);
        assert_eq!(diag.summary.layer_has_toolchange[2], 1);
    }

    #[test]
    fn suggest_ideal_detects_flared_funnel_flip_advantage() {
        let profile = [20.0, 0.0, 80.0, 40.0]; // outward flare > 56° upright, 0° overhang when flipped!
        let mesh = build_vessel_mesh(&profile, 36, 16).expect("valid funnel");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 3.0, 0.4).expect("slice ok");
        let sug = suggest_ideal_print_settings(mesh.bounds_mm, 56.0, 1.2, false, false, 0.0, &layers);
        assert!(sug.suggest_flip);
        assert_eq!(sug.reason_code, "flip_recommended");
        assert_eq!(sug.nozzle_mm, 0.4);
    }
}
