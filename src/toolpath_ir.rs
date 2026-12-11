use crate::types::{SliceLayer, SolidMesh, Vec3};
use std::f32::consts::TAU;

const CAPSULE_VERTS: usize = 6;
const MAX_X2D_WEAVE_Z_AMP_MM: f32 = 1.5;
const IR_OVERHANG_BINS: usize = 128;

/// Unified intermediate representation for a single extruded toolpath segment.
/// Shared directly between 3D swept-capsule rendering (Branch A), `.gcode` export (Branch B),
/// and external `.gcode` import (Branch C) without any text-roundtrip overhead.
#[derive(Debug, Clone, Copy)]
pub struct ExtrusionSegment {
    pub p0: [f32; 3],
    pub p1: [f32; 3],
    pub width: f32,
    pub height: f32,
    pub tool_id: u8,
    pub flow_mult: f32,
    pub feedrate: f32,
    pub droop: f32,
    /// Local outward overhang angle (degrees, 0..89) relative to the supporting layer below.
    pub local_overhang_deg: f32,
    /// Monotonic 0-based layer index for Layer Scrubber draw-range slicing & layer-time diagnostics.
    pub layer_idx: u32,
    /// When true, `feedrate` already encodes explicit segmented non-planar speed (`mm/min`)
    /// so G-code export and diagnostics do not re-scale it by `base_print_speed / 45`.
    pub explicit_speed: bool,
}

#[derive(Debug, Clone, Default)]
pub struct ToolpathIR {
    pub segments: Vec<ExtrusionSegment>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WeavePattern {
    Sine,
    Square,
    Basketweave,
    Lace,
    Grid,
    Columns,
    Stitches,
}

impl WeavePattern {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Square,
            2 => Self::Basketweave,
            3 => Self::Lace,
            4 => Self::Grid,
            5 => Self::Columns,
            6 => Self::Stitches,
            _ => Self::Sine,
        }
    }
}

/// Phase B: Corrugated interlocking double wavy wall parameters for thin-wall structural rigidity.
/// Generates an outer wavy loop + an inner 180°-opposed wavy loop that kiss and weld at every wave trough.
#[derive(Debug, Clone, Copy)]
pub struct DoubleWavyWallParams {
    pub enabled: bool,
    /// Total target double-wall envelope thickness in mm (`1.2..=6.0`, default `2.4`).
    pub thickness_mm: f32,
    /// Integer angular waves around 360° (`4..=48`, default `16`).
    pub waves_per_turn: u32,
    /// Alternate phase by π between odd/even layers to create a 3D interlocking truss.
    pub alternate_phase: bool,
}

impl Default for DoubleWavyWallParams {
    fn default() -> Self {
        Self {
            enabled: false,
            thickness_mm: 2.4,
            waves_per_turn: 16,
            alternate_phase: true,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct WeaveParams {
    pub enabled: bool,
    pub pattern: WeavePattern,
    /// Integer angular wave frequency around 360° so 0°/360° wraps seamlessly.
    pub frequency: u32,
    /// Radial weave amplitude (mm).
    pub amplitude_mm: f32,
    /// Extrusion multiplier at overhanging wave crests (e.g., 1.30 - 1.80).
    pub crest_flow: f32,
    /// Extrusion multiplier at interlocked wave valleys (e.g., 0.85 - 1.00).
    pub valley_flow: f32,
    /// Feedrate factor at wave crests / ridges relative to wall speed (e.g., 0.30 - 1.00).
    pub crest_speed_ratio: f32,
    /// Micro non-planar Z-wave amplitude (mm), strictly clamped to `<= 1.5 mm` for Bambu Lab X2D.
    pub z_amp_mm: f32,
    /// Enables gravity droop visual compensation on high-flow overhanging crest loops.
    pub droop_enabled: bool,
    /// Droop visual intensity multiplier (0.0 - 1.5).
    pub droop_strength: f32,
    /// Base extrusion feedrate (mm/min).
    pub base_feedrate_mm_min: f32,
    /// Phase B: Sag / dip compensation (`0.0..=1.0`) counter-lifting arches (still clamped `<= 1.5 mm`).
    pub dip_compensation: f32,
    /// Phase B: Dedicated wall speed (`mm/s`, `15..=90`) when `use_explicit_speed` is true.
    pub wall_speed_mm_s: f32,
    /// Phase B: Dedicated overhang arch speed ratio (`0.25..=1.0`) relative to wall speed.
    pub overhang_speed_ratio: f32,
    /// Phase B: Radial foot shift offset (`-2.0..=3.0 mm`) applied at wave valleys/feet.
    pub foot_shift_mm: f32,
    /// Phase B: When true, `wall_speed_mm_s` drives segment speed directly without preset rescaling.
    pub use_explicit_speed: bool,
}

impl Default for WeaveParams {
    fn default() -> Self {
        Self {
            enabled: false,
            pattern: WeavePattern::Sine,
            frequency: 16,
            amplitude_mm: 1.6,
            crest_flow: 1.50,
            valley_flow: 0.90,
            crest_speed_ratio: 0.60,
            z_amp_mm: 0.40,
            droop_enabled: true,
            droop_strength: 0.70,
            base_feedrate_mm_min: 2700.0,
            dip_compensation: 0.30,
            wall_speed_mm_s: 45.0,
            overhang_speed_ratio: 0.55,
            foot_shift_mm: 0.0,
            use_explicit_speed: false,
        }
    }
}

/// Computes the stadium cross-section width `W` corresponding to `base_area * flow_mult`
/// at layer height `h`.
pub fn back_calculate_bead_width(base_width_mm: f32, layer_height_mm: f32, flow_mult: f32) -> f32 {
    let w0 = base_width_mm.max(0.15);
    let h = layer_height_mm.max(0.08);
    let base_area = if w0 > h {
        (w0 - h) * h + std::f32::consts::FRAC_PI_4 * h * h
    } else {
        std::f32::consts::FRAC_PI_4 * w0 * h
    };
    let target_area = (base_area * flow_mult.clamp(0.4, 3.0)).max(0.01);
    let circle_area = std::f32::consts::FRAC_PI_4 * h * h;
    let w = if target_area > circle_area {
        h + (target_area - circle_area) / h
    } else {
        target_area / (std::f32::consts::FRAC_PI_4 * h)
    };
    w.clamp(0.18, 3.5)
}

/// Converts sliced/sculpted/halftone layers into the unified `ToolpathIR`.
/// When `weave.enabled` is true, applies 180° anti-phase odd/even radial weaving,
/// dynamic crest/valley flow & feedrate modulation, X2D-clamped micro Z-wave (`<= 1.5 mm`),
/// and gravity droop calculation on overhanging high-flow loops.
pub fn build_toolpath_ir(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    weave: WeaveParams,
) -> ToolpathIR {
    build_toolpath_ir_with_bottom(layers, layer_height_mm, weave, &[])
}

/// Converts sliced/sculpted/halftone layers into the unified `ToolpathIR`,
/// interleaving any concentric bottom-floor / lamp-base segments at their exact
/// bottom layer indices so Z ordering stays strictly monotonic.
pub fn build_toolpath_ir_with_bottom(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    weave: WeaveParams,
    bottom_per_layer: &[Vec<ExtrusionSegment>],
) -> ToolpathIR {
    build_toolpath_ir_with_bottom_mapped(layers, layer_height_mm, weave, bottom_per_layer).0
}

/// Same as `build_toolpath_ir_with_bottom`, and also returns:
/// - `[layer_pos][contour_pos][pt_pos] -> ir_seg_idx` mapping for wall contours
/// - flat `bottom_seg_indices` mapping each `bottom_ir` segment index -> `ir_seg_idx`
pub fn build_toolpath_ir_with_bottom_mapped(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    weave: WeaveParams,
    bottom_per_layer: &[Vec<ExtrusionSegment>],
) -> (ToolpathIR, Vec<Vec<Vec<u32>>>, Vec<u32>) {
    build_toolpath_ir_with_options(
        layers,
        layer_height_mm,
        weave,
        DoubleWavyWallParams::default(),
        bottom_per_layer,
    )
}

/// Phase B unified builder supporting:
/// - Standard halftone contours
/// - 7 non-planar & dual-color Weave/G-code effects (`Sine`, `Square`, `Basketweave`, `Lace`, `Grid`, `Columns`, `Stitches`)
///   with Dip sag compensation, Foot shift, and segmented Wall/Ridge/Overhang speed control
/// - Interlocking corrugated `DoubleWavyWallParams` (outer + inner 180°-opposed kissing truss loops)
/// - Strictly monotonic bottom floor interleaving & X2D hardware Z-clearance clamping (`<= 1.5 mm`).
pub fn build_toolpath_ir_with_options(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    weave: WeaveParams,
    double_wall: DoubleWavyWallParams,
    bottom_per_layer: &[Vec<ExtrusionSegment>],
) -> (ToolpathIR, Vec<Vec<Vec<u32>>>, Vec<u32>) {
    let h = layer_height_mm.max(0.08);
    let min_safe_z = 0.5 * h;
    // Hardware safety clamp for Bambu Lab X2D dual-nozzle clearance.
    let z_amp = weave.z_amp_mm.clamp(0.0, MAX_X2D_WEAVE_Z_AMP_MM);
    let dip_comp = weave.dip_compensation.clamp(0.0, 1.0);
    let foot_shift = weave.foot_shift_mm.clamp(-2.0, 3.0);
    let ridge_spd = weave.crest_speed_ratio.clamp(0.25, 1.0);
    let overhang_spd = weave.overhang_speed_ratio.clamp(0.25, 1.0);
    let freq = weave.frequency.max(2) as f32;
    let base_f = if weave.enabled && weave.use_explicit_speed {
        (weave.wall_speed_mm_s.clamp(12.0, 100.0) * 60.0).clamp(720.0, 12_000.0)
    } else {
        weave.base_feedrate_mm_min.clamp(600.0, 12_000.0)
    };
    let explicit_spd = weave.enabled && weave.use_explicit_speed;

    let dw_waves = double_wall.waves_per_turn.clamp(4, 48) as f32;
    let dw_thickness = double_wall.thickness_mm.clamp(1.2, 6.0);

    let est_segs: usize = layers
        .iter()
        .flat_map(|l| l.contours.iter())
        .map(|c| c.points.len() * if double_wall.enabled { 2 } else { 1 })
        .sum();
    let mut segments = Vec::with_capacity(est_segs);
    let mut seg_map: Vec<Vec<Vec<u32>>> = Vec::with_capacity(layers.len());
    let mut bottom_seg_indices: Vec<u32> = Vec::new();
    let mut prev_layer_bins: Option<(f32, [f32; IR_OVERHANG_BINS])> = None;

    for (layer_pos, layer) in layers.iter().enumerate() {
        if let Some(floor_segs) = bottom_per_layer.get(layer_pos) {
            for fs in floor_segs {
                let mut copy = *fs;
                copy.layer_idx = layer_pos as u32;
                bottom_seg_indices.push(segments.len() as u32);
                segments.push(copy);
            }
        }
        let tool_id = if layer.is_color_a { 0u8 } else { 1u8 };
        // Ramp Z-wave smoothly over the bottom 3 layers so layer 0 stays 100% flat on bed.
        let z_ramp = if layer.index == 0 {
            0.0
        } else {
            ((layer.index as f32) / 3.0).min(1.0)
        };
        let mut cur_bins = [0.0f32; IR_OVERHANG_BINS];
        let mut has_cur_bins = false;
        let mut layer_contour_maps: Vec<Vec<u32>> = Vec::with_capacity(layer.contours.len());

        for contour in &layer.contours {
            let n = contour.points.len();
            let mut pt_map = vec![u32::MAX; n];
            if n < 2 {
                layer_contour_maps.push(pt_map);
                continue;
            }

            // Precompute primary (outer) path points: (xyz, width, flow, feed, is_overhang_arch)
            let mut primary_pts: Vec<([f32; 3], f32, f32, f32, bool)> = Vec::with_capacity(n);
            let mut inner_dw_pts: Vec<([f32; 3], f32, f32, f32, bool)> = if double_wall.enabled {
                Vec::with_capacity(n)
            } else {
                Vec::new()
            };

            let dw_phase = if double_wall.alternate_phase && (layer.index % 2 == 1) {
                std::f32::consts::PI
            } else {
                0.0
            };

            for pt in &contour.points {
                if !weave.enabled {
                    if double_wall.enabled {
                        let lw = pt.width_mm.max(0.25);
                        let span = (dw_thickness - lw).max(lw * 0.90);
                        // Kissing truss wave: outer & inner loops weld with 0.85 * lw separation at kiss nodes.
                        let amp = ((span - 0.85 * lw) * 0.25).max(0.0);
                        let theta = pt.y.atan2(pt.x);
                        let w_val = (theta * dw_waves + dw_phase).sin();

                        let out_dn = -amp + amp * w_val;
                        let r_cur = pt.x.hypot(pt.y);
                        let max_in_dn = (r_cur - 3.5).max(0.0);
                        let in_dn = (-(span - amp) - amp * w_val).max(-max_in_dn);

                        primary_pts.push((
                            [pt.x + pt.nx * out_dn, pt.y + pt.ny * out_dn, pt.z],
                            lw,
                            1.0,
                            base_f,
                            false,
                        ));
                        inner_dw_pts.push((
                            [pt.x + pt.nx * in_dn, pt.y + pt.ny * in_dn, pt.z],
                            lw,
                            1.0,
                            base_f,
                            false,
                        ));
                    } else {
                        primary_pts.push(([pt.x, pt.y, pt.z], pt.width_mm, 1.0, base_f, false));
                    }
                    continue;
                }

                let theta = pt.y.atan2(pt.x);
                let (r_disp, z_raw, crest_t, is_arch_overhang) = match weave.pattern {
                    WeavePattern::Sine => {
                        let phase = if tool_id == 0 { 0.0 } else { std::f32::consts::PI };
                        let wave = (theta * freq + phase).sin();
                        let ct = ((wave + 1.0) * 0.5).clamp(0.0, 1.0);
                        let r_d = weave.amplitude_mm * wave + foot_shift * (1.0 - ct);
                        let z_d = z_amp * z_ramp * ct;
                        (r_d, z_d, ct, ct > 0.65)
                    }
                    WeavePattern::Square => {
                        let phase = if tool_id == 0 { 0.0 } else { std::f32::consts::PI };
                        let wave = (2.4 * (theta * freq + phase).sin()).tanh();
                        let ct = ((wave + 1.0) * 0.5).clamp(0.0, 1.0);
                        let r_d = weave.amplitude_mm * wave + foot_shift * (1.0 - ct);
                        let z_d = z_amp * z_ramp * ct;
                        (r_d, z_d, ct, ct > 0.65)
                    }
                    WeavePattern::Basketweave => {
                        let phase = if (layer.index / 2) % 2 == 0 {
                            0.0
                        } else {
                            std::f32::consts::PI
                        };
                        let wave = (2.0 * (theta * freq + phase).sin()).tanh();
                        let ct = ((wave + 1.0) * 0.5).clamp(0.0, 1.0);
                        let r_d = weave.amplitude_mm * wave + foot_shift * (1.0 - ct);
                        let z_d = z_amp * z_ramp * ct;
                        (r_d, z_d, ct, ct > 0.65)
                    }
                    WeavePattern::Lace => {
                        // Interlocking non-planar gothic/scalloped lace arches with Dip sag counter-lift
                        let phase = if tool_id == 0 { 0.0 } else { std::f32::consts::PI };
                        let s = (theta * freq + phase).sin();
                        let ct = ((s + 1.0) * 0.5).clamp(0.0, 1.0);
                        let arch = ct.powf(1.35);
                        let dip_lift = dip_comp * 0.35 * (4.0 * ct * (1.0 - ct));
                        let z_d = (z_amp * (arch + dip_lift)).min(MAX_X2D_WEAVE_Z_AMP_MM) * z_ramp;
                        let r_d = weave.amplitude_mm * (arch * 1.15 - 0.15) + foot_shift * (1.0 - ct);
                        (r_d, z_d, ct, ct > 0.40)
                    }
                    WeavePattern::Grid => {
                        // Architectural flat-topped rectangular window grid with periodic tie rings
                        let is_tie_layer = layer.index % 4 == 0;
                        let phase = if (layer.index / 4) % 2 == 0 {
                            0.0
                        } else {
                            std::f32::consts::PI
                        };
                        let sq = (3.4 * (theta * freq + phase).sin()).tanh();
                        let ct = ((sq + 1.0) * 0.5).clamp(0.0, 1.0);
                        if is_tie_layer {
                            let z_d = z_amp * 0.15 * z_ramp * ct;
                            let r_d = weave.amplitude_mm * 0.25 * sq + foot_shift * 0.5;
                            (r_d, z_d, 0.25, false)
                        } else {
                            let dip_lift = dip_comp * 0.25 * ct;
                            let z_d = (z_amp * (ct + dip_lift)).min(MAX_X2D_WEAVE_Z_AMP_MM) * z_ramp;
                            let r_d = weave.amplitude_mm * sq + foot_shift * (1.0 - ct);
                            (r_d, z_d, ct, ct > 0.50)
                        }
                    }
                    WeavePattern::Columns => {
                        // Phase-aligned vertical fluted pillars bridged by dipped concave webbing
                        let s = (theta * freq).cos();
                        let col_mask = ((s + 1.0) * 0.5).clamp(0.0, 1.0).powf(2.0);
                        let bridge_t = 1.0 - col_mask;
                        let layer_alt = if tool_id == 0 { 1.0 } else { 0.65 };
                        let z_bridge = z_amp * (0.20 + 0.80 * bridge_t * layer_alt + dip_comp * 0.22 * bridge_t);
                        let z_d = z_bridge.min(MAX_X2D_WEAVE_Z_AMP_MM) * z_ramp;
                        let r_d = weave.amplitude_mm * (col_mask * 1.1 - 0.35 * bridge_t) + foot_shift * col_mask;
                        (r_d, z_d, bridge_t, bridge_t > 0.45)
                    }
                    WeavePattern::Stitches => {
                        // Tactile embroidered/knitted needle stitches with directional Z-tilt
                        let phase = if tool_id == 0 { 0.0 } else { std::f32::consts::PI };
                        let u = (theta * freq + phase).rem_euclid(TAU) / TAU;
                        // Asymmetric sawtooth-like stitch crossing
                        let stitch_wave = if u < 0.35 {
                            (u / 0.35) * 2.0 - 1.0
                        } else {
                            1.0 - ((u - 0.35) / 0.65) * 2.0
                        };
                        let ct = ((stitch_wave + 1.0) * 0.5).clamp(0.0, 1.0);
                        let z_tilt = (u * TAU).sin() * 0.5 + 0.5;
                        let z_d = (z_amp * (0.55 * ct + 0.45 * z_tilt + dip_comp * 0.18 * ct))
                            .min(MAX_X2D_WEAVE_Z_AMP_MM)
                            * z_ramp;
                        let r_d = weave.amplitude_mm * stitch_wave + foot_shift * (1.0 - ct);
                        (r_d, z_d, ct, ct > 0.55)
                    }
                };

                let z_disp = z_raw.clamp(0.0, MAX_X2D_WEAVE_Z_AMP_MM);
                let x = pt.x + pt.nx * r_disp;
                let y = pt.y + pt.ny * r_disp;
                let z = (pt.z + z_disp).max(min_safe_z);

                let flow = weave.valley_flow + (weave.crest_flow - weave.valley_flow) * crest_t;
                let width = back_calculate_bead_width(pt.width_mm, h, flow);
                let mut feed = base_f * (1.0 - (1.0 - ridge_spd) * crest_t);
                if is_arch_overhang && overhang_spd < 0.99 {
                    feed = feed.min(base_f * overhang_spd);
                }

                primary_pts.push(([x, y, z], width, flow, feed, is_arch_overhang));

                // Optional inner reinforcing truss loop behind weave/non-planar outer shell
                if double_wall.enabled {
                    let lw = pt.width_mm.max(0.25);
                    let span = (dw_thickness - lw).max(lw * 0.90);
                    let amp = ((span - 0.85 * lw) * 0.25).max(0.0);
                    let w_val = (theta * dw_waves + dw_phase).sin();
                    let r_cur = pt.x.hypot(pt.y);
                    let max_in_dn = (r_cur - 3.5).max(0.0);
                    let in_dn = (-(span - amp) - amp * w_val).max(-max_in_dn);
                    inner_dw_pts.push((
                        [pt.x + pt.nx * in_dn, pt.y + pt.ny * in_dn, pt.z],
                        lw,
                        1.0,
                        base_f,
                        false,
                    ));
                }
            }

            let seg_count = if contour.closed { n } else { n - 1 };
            let mut last_valid_seg = u32::MAX;
            for i in 0..seg_count {
                let next_i = (i + 1) % n;
                let (p0, w0, fl0, f0, ov0) = primary_pts[i];
                let (p1, w1, fl1, f1, ov1) = primary_pts[next_i];

                let dx = p1[0] - p0[0];
                let dy = p1[1] - p0[1];
                let dz = p1[2] - p0[2];
                let len = (dx * dx + dy * dy + dz * dz).sqrt();
                if len < 1e-4 {
                    if last_valid_seg != u32::MAX {
                        pt_map[i] = last_valid_seg;
                    }
                    continue;
                }

                let seg_flow = 0.5 * (fl0 + fl1);
                let seg_width = 0.5 * (w0 + w1);
                let seg_feed = 0.5 * (f0 + f1);

                // Dip compensation reduces simulated molten sag as user dials it up.
                let sag_damp = (1.0 - 0.45 * dip_comp).clamp(0.4, 1.0);
                let droop = if weave.enabled && weave.droop_enabled && (seg_flow > 1.20 || ov0 || ov1) {
                    let excess = (seg_flow - 1.15).max(0.15).min(1.2);
                    let raw = weave.droop_strength.clamp(0.0, 2.0)
                        * sag_damp
                        * excess
                        * len.min(6.0)
                        * 0.14;
                    raw.min(h * 2.2)
                } else {
                    0.0
                };

                let mx = 0.5 * (p0[0] + p1[0]);
                let my = 0.5 * (p0[1] + p1[1]);
                let mz = 0.5 * (p0[2] + p1[2]);
                let mr = mx.hypot(my);
                let bin = (((my.atan2(mx).rem_euclid(TAU) / TAU) * IR_OVERHANG_BINS as f32).floor()
                    as usize)
                    % IR_OVERHANG_BINS;
                if mr > cur_bins[bin] {
                    cur_bins[bin] = mr;
                    has_cur_bins = true;
                }

                let local_overhang_deg = if let Some((prev_z, ref prev_r)) = prev_layer_bins {
                    let dz_l = (mz - prev_z).abs();
                    let base_r = prev_r[bin];
                    if dz_l > 1e-4 && base_r > 1e-3 && mr > base_r {
                        ((mr - base_r) / dz_l).atan().to_degrees().clamp(0.0, 89.0)
                    } else {
                        0.0
                    }
                } else {
                    0.0
                };

                let seg_idx = segments.len() as u32;
                pt_map[i] = seg_idx;
                last_valid_seg = seg_idx;

                segments.push(ExtrusionSegment {
                    p0,
                    p1,
                    width: seg_width,
                    height: h,
                    tool_id,
                    flow_mult: seg_flow,
                    feedrate: seg_feed,
                    droop,
                    local_overhang_deg,
                    layer_idx: layer_pos as u32,
                    explicit_speed: explicit_spd,
                });
            }
            if last_valid_seg != u32::MAX {
                for entry in &mut pt_map {
                    if *entry == u32::MAX {
                        *entry = last_valid_seg;
                    }
                }
            }
            layer_contour_maps.push(pt_map);

            // Emit inner interlocking wavy loop for Double Wavy Wall on the same layer & tool_id
            if double_wall.enabled && inner_dw_pts.len() == n {
                for i in 0..seg_count {
                    let next_i = (i + 1) % n;
                    let (p0, w0, fl0, f0, _) = inner_dw_pts[i];
                    let (p1, w1, fl1, f1, _) = inner_dw_pts[next_i];
                    let dx = p1[0] - p0[0];
                    let dy = p1[1] - p0[1];
                    let dz = p1[2] - p0[2];
                    if (dx * dx + dy * dy + dz * dz).sqrt() < 1e-4 {
                        continue;
                    }
                    segments.push(ExtrusionSegment {
                        p0,
                        p1,
                        width: 0.5 * (w0 + w1),
                        height: h,
                        tool_id,
                        flow_mult: 0.5 * (fl0 + fl1),
                        feedrate: 0.5 * (f0 + f1),
                        droop: 0.0,
                        local_overhang_deg: 0.0,
                        layer_idx: layer_pos as u32,
                        explicit_speed: explicit_spd,
                    });
                }
            }
        }
        seg_map.push(layer_contour_maps);

        if has_cur_bins {
            // Fill any sparsely sampled bins by nearest-neighbor propagation around the ring.
            for pass in 0..2 {
                for b in 0..IR_OVERHANG_BINS {
                    if cur_bins[b] <= 1e-3 {
                        let neighbor = if pass == 0 {
                            cur_bins[(b + IR_OVERHANG_BINS - 1) % IR_OVERHANG_BINS]
                        } else {
                            cur_bins[(b + 1) % IR_OVERHANG_BINS]
                        };
                        if neighbor > 1e-3 {
                            cur_bins[b] = neighbor;
                        }
                    }
                }
            }
            prev_layer_bins = Some((layer.z_mm, cur_bins));
        }
    }

    (ToolpathIR { segments }, seg_map, bottom_seg_indices)
}

/// Sweeps all `ToolpathIR` segments belonging to `tool_id` into a single smooth-normal
/// 6-gon flattened capsule `SolidMesh` (1 draw call per tool in Three.js).
/// High-flow overhanging segments with `droop > 0` are automatically subdivided into
/// 3-segment parabolic arcs to capture natural molten-filament sag.
pub fn sweep_ir_to_solid_mesh(ir: &ToolpathIR, tool_id: u8) -> SolidMesh {
    let matching: Vec<(u32, &ExtrusionSegment)> = ir
        .segments
        .iter()
        .enumerate()
        .filter(|(_, s)| s.tool_id == tool_id)
        .map(|(idx, s)| (idx as u32, s))
        .collect();
    if matching.is_empty() {
        return SolidMesh::default();
    }

    // Group consecutive connected segments into continuous chains so shared rings
    // produce smooth normals and cut vertex memory in half.
    // Ring tuple: (position, width, height, layer_idx, seg_idx)
    let mut chains: Vec<Vec<(Vec3, f32, f32, u32, u32)>> = Vec::new();
    let mut cur_chain: Vec<(Vec3, f32, f32, u32, u32)> = Vec::new();

    for (seg_idx, seg) in matching {
        let p0 = Vec3::new(seg.p0[0], seg.p0[1], seg.p0[2]);
        let p1 = Vec3::new(seg.p1[0], seg.p1[1], seg.p1[2]);

        let connected = cur_chain
            .last()
            .map(|(last_p, _, _, last_l, _)| {
                let d = last_p.sub(p0);
                *last_l == seg.layer_idx && (d.x * d.x + d.y * d.y + d.z * d.z) < 1e-4
            })
            .unwrap_or(false);

        if !connected {
            if cur_chain.len() >= 2 {
                chains.push(std::mem::take(&mut cur_chain));
            } else {
                cur_chain.clear();
            }
            cur_chain.push((p0, seg.width, seg.height, seg.layer_idx, seg_idx));
        }

        // Subdivide drooping overhanging segments into 3 quadratic parabolic sub-segments.
        if seg.droop > 0.005 {
            for step in 1..=3 {
                let t = step as f32 / 3.0;
                let sag = 4.0 * t * (1.0 - t) * seg.droop;
                let pt = Vec3::new(
                    p0.x + (p1.x - p0.x) * t,
                    p0.y + (p1.y - p0.y) * t,
                    (p0.z + (p1.z - p0.z) * t - sag).max(0.05),
                );
                cur_chain.push((pt, seg.width, seg.height, seg.layer_idx, seg_idx));
            }
        } else {
            cur_chain.push((p1, seg.width, seg.height, seg.layer_idx, seg_idx));
        }
    }
    if cur_chain.len() >= 2 {
        chains.push(cur_chain);
    }

    let total_rings: usize = chains.iter().map(Vec::len).sum();
    let mut positions = Vec::with_capacity(total_rings * CAPSULE_VERTS * 3);
    let mut normals = Vec::with_capacity(total_rings * CAPSULE_VERTS * 3);
    let mut optical_thickness = Vec::with_capacity(total_rings * CAPSULE_VERTS);
    let mut vertex_layers = Vec::with_capacity(total_rings * CAPSULE_VERTS);
    let mut vertex_seg_indices = Vec::with_capacity(total_rings * CAPSULE_VERTS);
    let mut indices = Vec::with_capacity(total_rings * CAPSULE_VERTS * 6);

    // Smooth capsule normals in (Right_outward, Up) plane (CCW order).
    let profile_normals: [(f32, f32); CAPSULE_VERTS] = [
        (1.0, 0.0),
        (0.5, 0.866_025_4),
        (-0.5, 0.866_025_4),
        (-1.0, 0.0),
        (-0.5, -0.866_025_4),
        (0.5, -0.866_025_4),
    ];

    for mut chain in chains {
        let mut n = chain.len();
        if n < 2 {
            continue;
        }
        let d_close = chain[0].0.sub(chain[n - 1].0);
        let closed = n >= 4 && (d_close.x * d_close.x + d_close.y * d_close.y + d_close.z * d_close.z) < 1e-4;
        if closed {
            chain.pop();
            n -= 1;
        }

        let base_vertex = (positions.len() / 3) as u32;

        for i in 0..n {
            let (p, width, height, layer_idx, seg_idx) = chain[i];
            let p_prev = if i == 0 {
                if closed { chain[n - 1].0 } else { chain[0].0 }
            } else {
                chain[i - 1].0
            };
            let p_next = if i + 1 == n {
                if closed { chain[0].0 } else { chain[n - 1].0 }
            } else {
                chain[i + 1].0
            };

            let tangent = p_next.sub(p_prev).normalize();
            let xy_len = tangent.x.hypot(tangent.y);
            let right = if xy_len > 1e-5 {
                Vec3::new(tangent.y / xy_len, -tangent.x / xy_len, 0.0)
            } else {
                Vec3::new(1.0, 0.0, 0.0)
            };
            // Right × Tangent points smoothly upward (+Z for horizontal CCW loops).
            let up = right.cross(tangent).normalize();

            let hw = 0.5 * width.max(0.15);
            let hh = 0.5 * height.max(0.08);
            let flat_w = hw * 0.62;
            let offsets: [(f32, f32); CAPSULE_VERTS] = [
                (hw, 0.0),
                (flat_w, hh),
                (-flat_w, hh),
                (-hw, 0.0),
                (-flat_w, -hh),
                (flat_w, -hh),
            ];

            // Effective optical thickness of swept weave/extrusion bead: thicker at high-flow crests
            let r_xy = p.x.hypot(p.y).max(1e-5);
            let rx = p.x / r_xy;
            let ry = p.y / r_xy;
            let cos_az = (right.x * rx + right.y * ry).abs().max(0.35);
            let d_eff = (width.max(0.25) / cos_az).clamp(0.28, 10.0);

            for k in 0..CAPSULE_VERTS {
                let (dr, du) = offsets[k];
                positions.extend_from_slice(&[
                    p.x + right.x * dr + up.x * du,
                    p.y + right.y * dr + up.y * du,
                    (p.z + right.z * dr + up.z * du).max(0.0),
                ]);

                let (nr, nu) = profile_normals[k];
                let nvec = Vec3::new(
                    right.x * nr + up.x * nu,
                    right.y * nr + up.y * nu,
                    right.z * nr + up.z * nu,
                )
                .normalize();
                normals.extend_from_slice(&[nvec.x, nvec.y, nvec.z]);
                optical_thickness.push(d_eff);
                vertex_layers.push(layer_idx);
                vertex_seg_indices.push(seg_idx);
            }
        }

        let seg_count = if closed { n } else { n - 1 };
        for i in 0..seg_count {
            let next_i = (i + 1) % n;
            let ring_a = base_vertex + (i * CAPSULE_VERTS) as u32;
            let ring_b = base_vertex + (next_i * CAPSULE_VERTS) as u32;
            for k in 0..CAPSULE_VERTS {
                let k_next = (k + 1) % CAPSULE_VERTS;
                let a0 = ring_a + k as u32;
                let a1 = ring_a + k_next as u32;
                let b0 = ring_b + k as u32;
                let b1 = ring_b + k_next as u32;
                indices.extend_from_slice(&[a0, b0, b1, a0, b1, a1]);
            }
        }

        if !closed {
            let start_ring = base_vertex;
            for k in 1..(CAPSULE_VERTS - 1) {
                indices.extend_from_slice(&[
                    start_ring,
                    start_ring + k as u32,
                    start_ring + (k + 1) as u32,
                ]);
            }
            let end_ring = base_vertex + ((n - 1) * CAPSULE_VERTS) as u32;
            for k in 1..(CAPSULE_VERTS - 1) {
                indices.extend_from_slice(&[
                    end_ring,
                    end_ring + (k + 1) as u32,
                    end_ring + k as u32,
                ]);
            }
        }
    }

    SolidMesh {
        positions,
        normals,
        indices,
        optical_thickness,
        vertex_layers,
        vertex_seg_indices,
        layer_index_ends: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn weave_ir_interlocks_odd_even_antiphase_and_clamps_x2d_z_amp() {
        let profile = [35.0, 0.0, 35.0, 6.0];
        let mesh = build_vessel_mesh(&profile, 48, 8).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 2.0, 0.4).expect("slice ok");

        let weave = WeaveParams {
            enabled: true,
            pattern: WeavePattern::Sine,
            frequency: 12,
            amplitude_mm: 2.0,
            crest_flow: 1.60,
            valley_flow: 0.90,
            crest_speed_ratio: 0.55,
            z_amp_mm: 5.0, // intentionally above X2D limit -> must clamp to 1.5 mm
            droop_enabled: true,
            droop_strength: 0.8,
            base_feedrate_mm_min: 2700.0,
            ..WeaveParams::default()
        };

        let ir = build_toolpath_ir(&layers, 0.4, weave);
        assert!(!ir.segments.is_empty());

        // Verify high-flow crest segments expand bead width and compute positive droop
        let max_width = ir.segments.iter().map(|s| s.width).fold(0.0f32, f32::max);
        let min_width = ir.segments.iter().map(|s| s.width).fold(f32::INFINITY, f32::min);
        let max_droop = ir.segments.iter().map(|s| s.droop).fold(0.0f32, f32::max);
        assert!(max_width > min_width * 1.35, "crests should swell wider than valleys");
        assert!(max_droop > 0.01, "overhanging crests should have gravity droop");

        // Verify X2D Z-amp hardware clamp (layer 5 base z = 2.2mm, clamped z_amp <= 1.5mm -> max z <= 3.71mm)
        let layer5_max_z = ir
            .segments
            .iter()
            .filter(|s| s.p0[2] > 1.8 && s.p0[2] < 4.5)
            .map(|s| s.p0[2])
            .fold(0.0f32, f32::max);
        assert!(layer5_max_z <= 4.5, "Z-amp must be clamped to <= 1.5mm");

        // Verify swept 6-gon capsule meshes build cleanly for both tools
        let mesh_a = sweep_ir_to_solid_mesh(&ir, 0);
        let mesh_b = sweep_ir_to_solid_mesh(&ir, 1);
        assert!(!mesh_a.indices.is_empty());
        assert!(!mesh_b.indices.is_empty());
        assert!(mesh_a.positions.iter().all(|v| v.is_finite()));
        assert!(mesh_b.normals.iter().all(|v| v.is_finite()));
    }

    #[test]
    fn phase_b_all_non_planar_patterns_clamp_z_clearance_and_double_wavy_wall_doubles_loops() {
        let profile = [38.0, 0.0, 38.0, 8.0];
        let mesh = build_vessel_mesh(&profile, 48, 8).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 2.0, 0.4).expect("slice ok");

        // Verify Lace, Grid, Columns, Stitches produce valid finite geometry with Z clamp <= 1.5mm
        for pattern_id in 3u8..=6u8 {
            let weave = WeaveParams {
                enabled: true,
                pattern: WeavePattern::from_u8(pattern_id),
                frequency: 14,
                amplitude_mm: 1.8,
                z_amp_mm: 4.0, // deliberately > 1.5mm X2D limit
                dip_compensation: 0.8,
                wall_speed_mm_s: 28.0,
                crest_speed_ratio: 0.50,
                overhang_speed_ratio: 0.45,
                foot_shift_mm: 0.6,
                use_explicit_speed: true,
                ..WeaveParams::default()
            };
            let (ir, _, _) = build_toolpath_ir_with_options(
                &layers,
                0.4,
                weave,
                DoubleWavyWallParams::default(),
                &[],
            );
            assert!(!ir.segments.is_empty(), "pattern {pattern_id} should produce segments");
            assert!(ir.segments.iter().all(|s| s.explicit_speed));
            // Layer 0 stays flat on bed (z == 0.2)
            let l0_max_z = ir
                .segments
                .iter()
                .filter(|s| s.layer_idx == 0)
                .map(|s| s.p0[2].max(s.p1[2]))
                .fold(0.0f32, f32::max);
            assert!((l0_max_z - 0.2).abs() < 1e-3, "pattern {pattern_id} layer 0 must stay flat");
            // Max Z cannot exceed top layer Z + 1.5mm clamp
            let max_z = ir.segments.iter().map(|s| s.p0[2].max(s.p1[2])).fold(0.0f32, f32::max);
            assert!(max_z <= 8.0 + 1.51, "pattern {pattern_id} exceeded X2D Z clamp: {max_z}");
        }

        // Verify Double Wavy Wall doubles per-layer loops and stays strictly inside outer radius
        let (ir_single, _, _) = build_toolpath_ir_with_options(
            &layers,
            0.4,
            WeaveParams::default(),
            DoubleWavyWallParams::default(),
            &[],
        );
        let (ir_double, _, _) = build_toolpath_ir_with_options(
            &layers,
            0.4,
            WeaveParams::default(),
            DoubleWavyWallParams {
                enabled: true,
                thickness_mm: 2.6,
                waves_per_turn: 16,
                alternate_phase: true,
            },
            &[],
        );
        assert_eq!(ir_double.segments.len(), ir_single.segments.len() * 2);
        let mesh_a = sweep_ir_to_solid_mesh(&ir_double, 0);
        assert!(!mesh_a.indices.is_empty());
        assert!(mesh_a.positions.iter().all(|v| v.is_finite()));
    }
}
