use crate::error::StudioError;
use crate::toolpath_ir::ToolpathIR;
use crate::types::{SliceLayer, X2D_MAX_X_MM, X2D_MAX_Y_MM, X2D_MAX_Z_MM};
use std::fmt::Write as _;

const STUDIO_PHASE_LABEL: &str = "Phase 8.7";
const FILAMENT_DIAMETER_MM: f32 = 1.75;
const X2D_BOUNDS_TOL_MM: f32 = 0.5;
const OVERHANG_FAN_FLOW_THRESH: f32 = 1.20;

/// Active dual-fan cooling configuration for Bambu Lab X2D (`M106 P1` part cooling fan +
/// `M106 P2` auxiliary side blower), with automatic overhang boost, feedrate slowdown,
/// and first-layer bed-adhesion protection.
#[derive(Debug, Clone, Copy)]
pub struct CoolingConfig {
    /// One-click Turbo Fan master switch (forces P1 = 100% and boosts P2 aux fan).
    pub turbo_mode: bool,
    /// Part cooling fan P1 baseline percentage (`0..=100`).
    pub part_fan_pct: u8,
    /// Auxiliary side blower P2 percentage (`0..=100`).
    pub aux_fan_pct: u8,
    /// Automatically ramp P1/P2 and slow down on steep overhangs or high-flow weave crests.
    pub overhang_boost: bool,
    /// Overhang angle threshold in degrees triggering dynamic boost & slowdown (default `40.0°`).
    pub overhang_threshold_deg: f32,
    /// Feedrate percentage on overhang segments (`25..=100`, default `70%`).
    pub overhang_slowdown_pct: u8,
    /// Number of bottom layers where both P1 and P2 stay off to prevent warping (default `3`).
    pub disable_first_layers: u8,
}

impl Default for CoolingConfig {
    fn default() -> Self {
        Self {
            turbo_mode: false,
            part_fan_pct: 70,
            aux_fan_pct: 0,
            overhang_boost: true,
            overhang_threshold_deg: 40.0,
            overhang_slowdown_pct: 70,
            disable_first_layers: 3,
        }
    }
}

fn pct_to_pwm(pct: u8) -> u8 {
    let clamped = pct.min(100) as u32;
    ((clamped * 255 + 50) / 100) as u8
}

#[derive(Debug, Clone, Copy)]
pub struct GcodeConfig {
    pub nozzle_mm: f32,
    pub layer_height_mm: f32,
    pub print_speed_mm_s: f32,
    pub travel_speed_mm_s: f32,
    pub nozzle_temp_c: u16,
    pub bed_temp_c: u16,
    pub flow_multiplier: f32,
    pub cooling: CoolingConfig,
}

impl GcodeConfig {
    pub fn default_for(nozzle_mm: f32, layer_height_mm: f32) -> Self {
        Self {
            nozzle_mm,
            layer_height_mm,
            print_speed_mm_s: 45.0,
            travel_speed_mm_s: 180.0,
            nozzle_temp_c: 215,
            bed_temp_c: 55,
            flow_multiplier: 1.0,
            cooling: CoolingConfig::default(),
        }
    }
}

/// User-editable machine G-code templates (Bambu Lab X2D defaults).
#[derive(Debug, Clone)]
pub struct GcodeTemplates {
    pub start_gcode: String,
    pub toolchange_gcode: String,
    pub end_gcode: String,
}

impl Default for GcodeTemplates {
    fn default() -> Self {
        Self {
            start_gcode: "\
G21 ; millimeter units
G90 ; absolute XYZ positioning
M83 ; relative extrusion mode
M140 S{BED_TEMP} ; set bed temp
M104 S{NOZZLE_TEMP} ; set nozzle temp
M190 S{BED_TEMP} ; wait for bed
M109 S{NOZZLE_TEMP} ; wait for nozzle
G28 ; home all axes
M106 P1 S0 ; part fan off for first layers
M106 P2 S0 ; aux fan off for first layers"
                .to_string(),
            toolchange_gcode: "T{TOOL} ; X2D switch extruder".to_string(),
            end_gcode: "\
G1 E-1.2000 F2400 ; final retract
G91
G0 Z10.0 F3000 ; lift nozzle
G90
M106 P1 S0 ; part fan off
M106 P2 S0 ; aux fan off
M104 S0 ; nozzle off
M140 S0 ; bed off
M84 ; disable motors"
                .to_string(),
        }
    }
}

fn stadium_bead_area(width_mm: f32, height_mm: f32) -> f32 {
    let w = width_mm.max(0.15);
    let h = height_mm.max(0.08);
    if w > h {
        (w - h) * h + std::f32::consts::FRAC_PI_4 * h * h
    } else {
        std::f32::consts::FRAC_PI_4 * w * h
    }
}

fn render_template(tpl: &str, cfg: &GcodeConfig, tool: Option<u8>) -> String {
    let mut rendered = tpl
        .replace("{NOZZLE_TEMP}", &cfg.nozzle_temp_c.to_string())
        .replace("{BED_TEMP}", &cfg.bed_temp_c.to_string())
        .replace("{NOZZLE_MM}", &format!("{:.2}", cfg.nozzle_mm))
        .replace("{LAYER_HEIGHT}", &format!("{:.2}", cfg.layer_height_mm));
    if let Some(t) = tool {
        let t_str = t.to_string();
        rendered = rendered
            .replace("{TOOL}", &t_str)
            .replace("{NEXT_TOOL}", &t_str);
    }
    rendered
}

/// Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`.
///
/// Features:
/// - Strict X2D build-volume bounds validation (`256 × 256 × 260 mm` bed-centered).
/// - Stadium cross-section volumetric `ΔE` using each segment's actual dynamic `width` and `height`.
/// - Layer-top Z output (`p.z + 0.5 * seg.height`) matching physical nozzle placement.
/// - Active dual-fan cooling (`M106 P1` part fan + `M106 P2` aux fan) with first-layer off protection,
///   Turbo Mode, and automatic overhang/weave boost + feedrate slowdown.
/// - User-editable `Start`, `Toolchange`, and `End` G-code templates.
pub fn export_ir_gcode(
    ir: &ToolpathIR,
    cfg: &GcodeConfig,
    templates: &GcodeTemplates,
) -> Result<String, StudioError> {
    if ir.segments.is_empty() {
        return Err(StudioError::NoMeshLoaded);
    }

    let bed_cx = 0.5 * X2D_MAX_X_MM;
    let bed_cy = 0.5 * X2D_MAX_Y_MM;
    let filament_area = std::f32::consts::FRAC_PI_4 * FILAMENT_DIAMETER_MM * FILAMENT_DIAMETER_MM;
    let travel_f = (cfg.travel_speed_mm_s.clamp(40.0, 400.0) * 60.0).round() as u32;
    let cooling = cfg.cooling;
    let base_p1_pct = if cooling.turbo_mode {
        100
    } else {
        cooling.part_fan_pct.min(100)
    };
    let base_p2_pct = if cooling.turbo_mode {
        cooling.aux_fan_pct.max(85).min(100)
    } else {
        cooling.aux_fan_pct.min(100)
    };
    let slowdown_ratio = (cooling.overhang_slowdown_pct.clamp(25, 100) as f32) / 100.0;
    let overhang_thresh = cooling.overhang_threshold_deg.clamp(15.0, 75.0);

    // 1. Pre-validate every segment endpoint against Bambu Lab X2D build volume.
    for seg in &ir.segments {
        let half_h = 0.5 * seg.height.max(0.08);
        for p in [seg.p0, seg.p1] {
            let bx = p[0] + bed_cx;
            let by = p[1] + bed_cy;
            let bz = p[2] + half_h;
            if bx < -X2D_BOUNDS_TOL_MM
                || bx > X2D_MAX_X_MM + X2D_BOUNDS_TOL_MM
                || by < -X2D_BOUNDS_TOL_MM
                || by > X2D_MAX_Y_MM + X2D_BOUNDS_TOL_MM
                || bz < -X2D_BOUNDS_TOL_MM
                || bz > X2D_MAX_Z_MM + X2D_BOUNDS_TOL_MM
            {
                return Err(StudioError::BuildVolumeExceeded(format!(
                    "point ({bx:.1}, {by:.1}, {bz:.1}) mm exceeds Bambu Lab X2D (256 × 256 × 260 mm)"
                )));
            }
        }
    }

    let mut out = String::with_capacity(ir.segments.len() * 48 + 1024);
    let _ = writeln!(
        out,
        "; ==========================================================\n\
         ; Generated by Halftone Sculpt Studio ({} ToolpathIR v{})\n\
         ; Target Printer : Bambu Lab X2D (256 x 256 x 260 mm)\n\
         ; Nozzle / Layer : {:.2} mm / {:.2} mm\n\
         ; IR Segments    : {}\n\
         ; Active Cooling : Turbo={} | P1={}%% | P2={}%% | Overhang>{:.0}deg->{}%% spd | OffLayers={}\n\
         ; NOTE: Verify in Bambu Studio / OrcaSlicer G-code preview before printing.\n\
         ; ==========================================================",
        STUDIO_PHASE_LABEL,
        env!("CARGO_PKG_VERSION"),
        cfg.nozzle_mm,
        cfg.layer_height_mm,
        ir.segments.len(),
        if cooling.turbo_mode { "ON" } else { "OFF" },
        base_p1_pct,
        base_p2_pct,
        overhang_thresh,
        cooling.overhang_slowdown_pct.clamp(25, 100),
        cooling.disable_first_layers,
    );

    let start_block = render_template(&templates.start_gcode, cfg, None);
    if !start_block.trim().is_empty() {
        out.push_str(start_block.trim());
        out.push('\n');
    }
    // Unconditionally enforce metric, absolute XYZ, and relative extrusion after user Start G-code
    // so custom templates omitting M83 (or using M82 in a purge line) cannot misinterpret relative E.
    out.push_str(
        "; --- Enforce ToolpathIR motion & relative extrusion ---\n\
         G21 ; millimeter units\n\
         G90 ; absolute XYZ positioning\n\
         M83 ; enforce relative extrusion mode\n\
         G92 E0 ; reset extruder position\n",
    );

    let mut active_tool: Option<u8> = None;
    let mut last_pos: Option<[f32; 3]> = None;
    let mut last_feed: Option<f32> = None;
    let mut current_p1_pwm: Option<u8> = None;
    let mut current_p2_pwm: Option<u8> = None;
    let mut layer_counter: usize = 0;
    let mut last_layer_z: Option<f32> = None;

    for seg in &ir.segments {
        let h = seg.height.max(0.08);
        let half_h = 0.5 * h;
        let min_top_z = h;

        let x0 = (seg.p0[0] + bed_cx).clamp(0.0, X2D_MAX_X_MM);
        let y0 = (seg.p0[1] + bed_cy).clamp(0.0, X2D_MAX_Y_MM);
        let z0 = (seg.p0[2] + half_h).clamp(min_top_z, X2D_MAX_Z_MM);

        let x1 = (seg.p1[0] + bed_cx).clamp(0.0, X2D_MAX_X_MM);
        let y1 = (seg.p1[1] + bed_cy).clamp(0.0, X2D_MAX_Y_MM);
        let z1 = (seg.p1[2] + half_h).clamp(min_top_z, X2D_MAX_Z_MM);

        let tool_changed = active_tool != Some(seg.tool_id);
        let z_jumped = last_layer_z
            .map(|lz| (z0 - lz).abs() > h * 0.45)
            .unwrap_or(true);

        if tool_changed || z_jumped {
            let _ = writeln!(
                out,
                "\n; LAYER:{} Z:{:.3} COLOR:{}",
                layer_counter,
                z0,
                if seg.tool_id == 0 { "A_T0" } else { "B_T1" }
            );
            layer_counter += 1;
            last_layer_z = Some(z0);
        }

        let cur_layer_idx = layer_counter.saturating_sub(1);

        if tool_changed {
            let tc_block = render_template(&templates.toolchange_gcode, cfg, Some(seg.tool_id));
            if !tc_block.trim().is_empty() {
                out.push_str(tc_block.trim());
                out.push('\n');
            }
            active_tool = Some(seg.tool_id);
        }

        let need_travel = tool_changed
            || last_pos
                .map(|lp| {
                    let dx = lp[0] - x0;
                    let dy = lp[1] - y0;
                    let dz = lp[2] - z0;
                    dx * dx + dy * dy + dz * dz > 0.0025
                })
                .unwrap_or(true);

        if need_travel {
            let z_hop = (z0 + 0.6).min(X2D_MAX_Z_MM);
            let _ = writeln!(out, "G1 E-0.8000 F2400 ; retract");
            let _ = writeln!(out, "G0 X{x0:.3} Y{y0:.3} Z{z_hop:.3} F{travel_f}");
            let _ = writeln!(out, "G0 Z{z0:.3} F{travel_f}");
            let _ = writeln!(out, "G1 E0.8000 F2400 ; unretract");
            last_feed = None;
        }

        // Active X2D dual-fan cooling control (P1 part fan + P2 aux side fan)
        let in_first_layers = cur_layer_idx < cooling.disable_first_layers as usize;
        let is_overhang_seg = !in_first_layers
            && cooling.overhang_boost
            && (seg.local_overhang_deg >= overhang_thresh
                || seg.flow_mult > OVERHANG_FAN_FLOW_THRESH);

        let (target_p1, target_p2, fan_note) = if in_first_layers {
            (0u8, 0u8, "first-layer adhesion protection")
        } else if is_overhang_seg {
            (
                255u8,
                pct_to_pwm(base_p2_pct.max(85)),
                "overhang/weave cooling boost",
            )
        } else {
            (
                pct_to_pwm(base_p1_pct),
                pct_to_pwm(base_p2_pct),
                if cooling.turbo_mode {
                    "turbo cooling"
                } else {
                    "baseline cooling"
                },
            )
        };

        if current_p1_pwm != Some(target_p1) {
            let _ = writeln!(out, "M106 P1 S{target_p1} ; part fan ({fan_note})");
            current_p1_pwm = Some(target_p1);
        }
        if current_p2_pwm != Some(target_p2) {
            let _ = writeln!(out, "M106 P2 S{target_p2} ; aux fan ({fan_note})");
            current_p2_pwm = Some(target_p2);
        }

        let dx = x1 - x0;
        let dy = y1 - y0;
        let dz = z1 - z0;
        let dist = (dx * dx + dy * dy + dz * dz).sqrt();
        if dist > 1e-4 {
            let bead_area = stadium_bead_area(seg.width, h);
            let de = (bead_area * dist / filament_area) * cfg.flow_multiplier;
            let raw_feed = if is_overhang_seg {
                seg.feedrate * slowdown_ratio
            } else {
                seg.feedrate
            };
            let feed = raw_feed.clamp(300.0, 12_000.0);
            let emit_f = last_feed
                .map(|lf| (lf - feed).abs() > 15.0)
                .unwrap_or(true);
            if emit_f {
                let f_int = feed.round() as u32;
                let _ = writeln!(out, "G1 X{x1:.3} Y{y1:.3} Z{z1:.3} E{de:.5} F{f_int}");
                last_feed = Some(feed);
            } else {
                let _ = writeln!(out, "G1 X{x1:.3} Y{y1:.3} Z{z1:.3} E{de:.5}");
            }
            last_pos = Some([x1, y1, z1]);
        }
    }

    let end_block = render_template(&templates.end_gcode, cfg, None);
    if !end_block.trim().is_empty() {
        out.push_str("\n; --- End G-code ---\n");
        out.push_str(end_block.trim());
        out.push('\n');
    }

    Ok(out)
}

/// Legacy helper exporting `SliceLayer` directly (retained for unit test compatibility).
pub fn export_toolpath_gcode(
    layers: &[SliceLayer],
    cfg: GcodeConfig,
) -> Result<String, StudioError> {
    if layers.is_empty() {
        return Err(StudioError::NoMeshLoaded);
    }
    let ir = crate::toolpath_ir::build_toolpath_ir(
        layers,
        cfg.layer_height_mm,
        crate::toolpath_ir::WeaveParams {
            enabled: false,
            base_feedrate_mm_min: cfg.print_speed_mm_s * 60.0,
            ..crate::toolpath_ir::WeaveParams::default()
        },
    );
    export_ir_gcode(&ir, &cfg, &GcodeTemplates::default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::toolpath_ir::{build_toolpath_ir, ExtrusionSegment, WeaveParams, WeavePattern};
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn exports_bed_centered_dual_extruder_gcode_with_volumetric_e() {
        let profile = [30.0, 0.0, 30.0, 2.0];
        let mesh = build_vessel_mesh(&profile, 32, 4).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 4.0, 0.4).expect("slice ok");

        let gcode = export_toolpath_gcode(&layers, GcodeConfig::default_for(0.4, 0.4))
            .expect("gcode export ok");
        assert!(gcode.contains("G21"));
        assert!(gcode.contains("M83"));
        assert!(gcode.contains("T0 ; X2D switch extruder"));
        assert!(gcode.contains("T1 ; X2D switch extruder"));
        assert!(gcode.contains("G1 X"));
        assert!(gcode.contains(" E0."));
    }

    #[test]
    fn gcode_z_uses_layer_top_not_midplane() {
        let profile = [20.0, 0.0, 20.0, 10.0];
        let mesh = build_vessel_mesh(&profile, 24, 8).expect("valid 10mm cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.20, 4.0, 0.4).expect("slice ok");
        assert_eq!(layers.len(), 50);

        let gcode = export_toolpath_gcode(&layers, GcodeConfig::default_for(0.4, 0.20))
            .expect("gcode export ok");
        assert!(gcode.contains("; LAYER:0 Z:0.200"), "layer 0 must be at layer top 0.200");
        assert!(gcode.contains("; LAYER:49 Z:10.000"), "final layer must reach full 10.000mm height");
        assert!(!gcode.contains("Z0.100"), "must not emit mid-plane Z0.100");
    }

    #[test]
    fn weave_ir_emits_dual_fan_boost_and_custom_templates() {
        let profile = [30.0, 0.0, 30.0, 2.4];
        let mesh = build_vessel_mesh(&profile, 32, 4).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 3.0, 0.4).expect("slice ok");
        let weave = WeaveParams {
            enabled: true,
            pattern: WeavePattern::Sine,
            frequency: 12,
            amplitude_mm: 1.8,
            crest_flow: 1.60,
            valley_flow: 0.90,
            crest_speed_ratio: 0.55,
            z_amp_mm: 0.4,
            droop_enabled: true,
            droop_strength: 0.7,
            base_feedrate_mm_min: 2700.0,
        };
        let ir = build_toolpath_ir(&layers, 0.4, weave);
        let tpls = GcodeTemplates {
            start_gcode: "; CUSTOM_START_X2D S{NOZZLE_TEMP}".to_string(),
            toolchange_gcode: "T{TOOL} ; CUSTOM_TC".to_string(),
            end_gcode: "; CUSTOM_END_X2D".to_string(),
        };
        let gcode = export_ir_gcode(&ir, &GcodeConfig::default_for(0.4, 0.4), &tpls)
            .expect("weave gcode export ok");
        assert!(gcode.contains("; CUSTOM_START_X2D S215"));
        assert!(gcode.contains("T0 ; CUSTOM_TC"));
        assert!(gcode.contains("T1 ; CUSTOM_TC"));
        assert!(gcode.contains("M106 P1 S0 ; part fan (first-layer adhesion protection)"));
        assert!(gcode.contains("M106 P1 S255 ; part fan (overhang/weave cooling boost)"));
        assert!(gcode.contains("M106 P2 S217 ; aux fan (overhang/weave cooling boost)"));
        assert!(gcode.contains("; CUSTOM_END_X2D"));
    }

    #[test]
    fn rejects_ir_segments_outside_x2d_build_volume() {
        let bad_ir = ToolpathIR {
            segments: vec![ExtrusionSegment {
                p0: [0.0, 0.0, 0.2],
                p1: [140.0, 0.0, 0.2], // +128 = 268 mm > 256 mm X2D limit
                width: 0.4,
                height: 0.2,
                tool_id: 0,
                flow_mult: 1.0,
                feedrate: 2400.0,
                droop: 0.0,
                local_overhang_deg: 0.0,
            }],
        };
        let err = export_ir_gcode(
            &bad_ir,
            &GcodeConfig::default_for(0.4, 0.2),
            &GcodeTemplates::default(),
        )
        .expect_err("must reject out-of-bounds X2D coordinates");
        assert!(err.to_string().contains("X2D build volume exceeded"));
    }

    #[test]
    fn enforces_m83_relative_extrusion_even_when_custom_start_omits_it() {
        let ir = ToolpathIR {
            segments: vec![ExtrusionSegment {
                p0: [0.0, 0.0, 0.1],
                p1: [10.0, 0.0, 0.1],
                width: 0.4,
                height: 0.2,
                tool_id: 0,
                flow_mult: 1.0,
                feedrate: 2400.0,
                droop: 0.0,
                local_overhang_deg: 0.0,
            }],
        };
        let custom_no_m83 = GcodeTemplates {
            start_gcode: "G21\nG90\nM82 ; user purge in absolute E\nG28".to_string(),
            toolchange_gcode: "T{TOOL}".to_string(),
            end_gcode: "M84".to_string(),
        };
        let gcode = export_ir_gcode(&ir, &GcodeConfig::default_for(0.4, 0.2), &custom_no_m83)
            .expect("export ok");
        let m82_pos = gcode.find("M82").expect("user M82 present");
        let m83_pos = gcode
            .find("M83 ; enforce relative extrusion mode")
            .expect("enforced M83 present");
        let g1_pos = gcode.find("G1 X138.000").expect("extrusion move present");
        assert!(m82_pos < m83_pos && m83_pos < g1_pos);
    }

    #[test]
    fn turbo_cooling_respects_first_layers_and_slows_overhangs() {
        let seg = |z: f32, overhang: f32| ExtrusionSegment {
            p0: [0.0, 0.0, z],
            p1: [10.0, 0.0, z],
            width: 0.4,
            height: 0.2,
            tool_id: 0,
            flow_mult: 1.0,
            feedrate: 3000.0,
            droop: 0.0,
            local_overhang_deg: overhang,
        };
        let ir = ToolpathIR {
            segments: vec![
                seg(0.1, 55.0), // layer 0 -> fan OFF despite steep overhang
                seg(0.3, 10.0), // layer 1 -> fan OFF
                seg(0.5, 10.0), // layer 2 -> Turbo ON (disable_first_layers = 2)
                seg(0.7, 52.0), // layer 3 -> Overhang boost + 70% slowdown (F2100)
            ],
        };
        let mut cfg = GcodeConfig::default_for(0.4, 0.2);
        cfg.cooling = CoolingConfig {
            turbo_mode: true,
            part_fan_pct: 100,
            aux_fan_pct: 90,
            overhang_boost: true,
            overhang_threshold_deg: 40.0,
            overhang_slowdown_pct: 70,
            disable_first_layers: 2,
        };
        let gcode = export_ir_gcode(&ir, &cfg, &GcodeTemplates::default()).expect("export ok");
        assert!(gcode.contains("M106 P1 S0 ; part fan (first-layer adhesion protection)"));
        assert!(gcode.contains("M106 P2 S0 ; aux fan (first-layer adhesion protection)"));
        assert!(gcode.contains("M106 P1 S255 ; part fan (turbo cooling)"));
        assert!(gcode.contains("M106 P2 S230 ; aux fan (turbo cooling)"));
        assert!(gcode.contains("F2100"), "expected 70% overhang slowdown from 3000 -> F2100");
    }

    #[test]
    fn gcode_header_matches_current_studio_phase_label() {
        let ir = ToolpathIR {
            segments: vec![ExtrusionSegment {
                p0: [0.0, 0.0, 0.1],
                p1: [10.0, 0.0, 0.1],
                width: 0.4,
                height: 0.2,
                tool_id: 0,
                flow_mult: 1.0,
                feedrate: 2400.0,
                droop: 0.0,
                local_overhang_deg: 0.0,
            }],
        };
        let gcode = export_ir_gcode(
            &ir,
            &GcodeConfig::default_for(0.4, 0.2),
            &GcodeTemplates::default(),
        )
        .expect("export ok");
        assert!(gcode.contains("Phase 8.7 ToolpathIR"));
        assert!(!gcode.contains("Phase 8.2 ToolpathIR"));
        assert!(!gcode.contains("Phase 8.3 ToolpathIR"));
    }
}
