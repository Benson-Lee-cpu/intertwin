use crate::calibration::TimeCalibration;
use crate::export_gcode::{
    effective_segment_feed_mm_min, stadium_bead_area, CoolingConfig, PrintQualityConfig,
};
use crate::toolpath_ir::ToolpathIR;
use crate::types::{X2D_MAX_X_MM, X2D_MAX_Y_MM, X2D_MAX_Z_MM};
use serde::{Deserialize, Serialize};
use std::f32::consts::FRAC_PI_4;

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
        "petg_translucent" | "translucent_petg" | "petg" => 1.27,
        "pa6_cf" | "pa_cf" => 1.16,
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
        let eff_feed_mm_min = effective_segment_feed_mm_min(
            seg.feedrate,
            seg.width,
            seg.height,
            is_overhang,
            slowdown_ratio,
            in_post_swap,
            &quality,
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
        };
    }
}
