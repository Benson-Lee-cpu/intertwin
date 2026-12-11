use crate::toolpath_ir::{ExtrusionSegment, ToolpathIR};
use crate::types::SliceLayer;
use std::f32::consts::TAU;

const INNER_HOLE_SEGMENTS: usize = 64;
const WALL_SAFETY_MARGIN_MM: f32 = 1.5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BottomMode {
    Open,
    SolidFloor,
    LampBasePlate,
}

impl BottomMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::SolidFloor,
            2 => Self::LampBasePlate,
            _ => Self::Open,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct BottomConfig {
    pub mode: BottomMode,
    /// Bottom plate thickness in mm (`0.6..=4.0`, default `1.6`).
    pub thickness_mm: f32,
    /// Center hole diameter in mm for `LampBasePlate` (`8.0..=120.0`, default `40.0` for E27).
    pub hole_diameter_mm: f32,
}

impl Default for BottomConfig {
    fn default() -> Self {
        Self {
            mode: BottomMode::Open,
            thickness_mm: 1.6,
            hole_diameter_mm: 40.0,
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct BottomFloorResult {
    /// Bottom infill segments grouped by layer index (`0..num_bottom_layers`).
    pub per_layer_segments: Vec<Vec<ExtrusionSegment>>,
    /// Flat `ToolpathIR` containing all bottom floor segments (for sweeping in Non-Weave mode).
    pub bottom_ir: ToolpathIR,
    /// Effective center hole diameter after wall-safety clamping (0.0 if `Open` or `SolidFloor`).
    pub effective_hole_diameter_mm: f32,
    /// True if the requested `hole_diameter_mm` had to be clamped to avoid cutting through the wall.
    pub hole_clamped: bool,
    /// Human-readable warning message if clamping occurred (empty otherwise).
    pub warning: String,
}

/// Generates concentric watertight bottom floor / lamp base plate `ExtrusionSegment`s
/// for the bottom `num_bottom_layers` of `macro_layers` (before halftone bumps or weave).
/// All segments are assigned `tool_id = 0` (Color A) for single-nozzle bed adhesion and speed.
pub fn generate_bottom_floor(
    macro_layers: &[SliceLayer],
    layer_height_mm: f32,
    line_width_mm: f32,
    wall_thickness_mm: f32,
    cfg: BottomConfig,
    base_feedrate_mm_min: f32,
) -> BottomFloorResult {
    if cfg.mode == BottomMode::Open || macro_layers.is_empty() {
        return BottomFloorResult::default();
    }

    let h = layer_height_mm.max(0.08);
    let lw = line_width_mm.clamp(0.20, 1.60);
    let wall = wall_thickness_mm.clamp(0.60, 5.0);
    let feed = base_feedrate_mm_min.clamp(600.0, 12_000.0);
    let step = (lw * 0.92).max(0.18); // 8% overlap for watertight floor

    let num_bottom_layers = ((cfg.thickness_mm.clamp(0.6, 4.0) / h).round().max(1.0) as usize)
        .min(macro_layers.len());

    // Measure minimum outer base radius across all bottom layers for hole safety clamping.
    let mut r_base_min = f32::INFINITY;
    for layer in &macro_layers[..num_bottom_layers] {
        for contour in &layer.contours {
            if contour.points.len() < 3 {
                continue;
            }
            let (cx, cy) = contour_centroid(contour);
            for pt in &contour.points {
                let r = (pt.x - cx).hypot(pt.y - cy);
                if r.is_finite() && r < r_base_min {
                    r_base_min = r;
                }
            }
        }
    }
    if !r_base_min.is_finite() || r_base_min < lw * 2.0 {
        return BottomFloorResult::default();
    }

    let max_safe_hole_r = (r_base_min - wall - WALL_SAFETY_MARGIN_MM).max(0.0);
    let max_safe_hole_diam = max_safe_hole_r * 2.0;

    let mut effective_mode = cfg.mode;
    let mut effective_hole_diam = 0.0f32;
    let mut hole_clamped = false;
    let mut warning = String::new();

    if cfg.mode == BottomMode::LampBasePlate {
        let req_diam = cfg.hole_diameter_mm.clamp(8.0, 120.0);
        if max_safe_hole_diam < 4.0 {
            effective_mode = BottomMode::SolidFloor;
            effective_hole_diam = 0.0;
            hole_clamped = true;
            warning = format!(
                "BASE TOO NARROW FOR HOLE (R_min {:.1}mm) — switched to solid floor",
                r_base_min
            );
        } else if req_diam > max_safe_hole_diam {
            effective_hole_diam = (max_safe_hole_diam * 10.0).floor() / 10.0;
            hole_clamped = true;
            warning = format!(
                "HOLE CLAMPED: {:.1}mm → {:.1}mm (base R_min {:.1}mm wall guard)",
                req_diam, effective_hole_diam, r_base_min
            );
        } else {
            effective_hole_diam = req_diam;
        }
    }

    let hole_r = 0.5 * effective_hole_diam;
    let mut per_layer_segments: Vec<Vec<ExtrusionSegment>> = Vec::with_capacity(num_bottom_layers);
    let mut all_segments: Vec<ExtrusionSegment> = Vec::new();

    for (layer_pos, layer) in macro_layers[..num_bottom_layers].iter().enumerate() {
        let z = layer.z_mm.max(0.5 * h);
        let layer_idx = layer_pos as u32;
        let mut layer_segs = Vec::new();

        for contour in &layer.contours {
            if contour.points.len() < 3 || !contour.closed {
                continue;
            }
            let (cx, cy) = contour_centroid(contour);

            // Collect radial representation (cos, sin, r) around centroid.
            let radial_pts: Vec<(f32, f32, f32)> = contour
                .points
                .iter()
                .filter_map(|pt| {
                    let dx = pt.x - cx;
                    let dy = pt.y - cy;
                    let r = dx.hypot(dy);
                    if r > 1e-4 {
                        Some((dx / r, dy / r, r))
                    } else {
                        None
                    }
                })
                .collect();

            if radial_pts.len() < 3 {
                continue;
            }

            let outer_inset_start = (wall - 0.5 * lw).max(step * 0.85);

            match effective_mode {
                BottomMode::Open => {}
                BottomMode::SolidFloor => {
                    let max_r = radial_pts
                        .iter()
                        .map(|(_, _, r)| *r)
                        .fold(0.0f32, f32::max);
                    let min_ring_r = lw * 0.55;
                    let mut inset = outer_inset_start;
                    let mut guard = 0usize;
                    while max_r - inset >= min_ring_r && guard < 400 {
                        let ring_pts: Vec<[f32; 3]> = radial_pts
                            .iter()
                            .map(|&(ux, uy, r)| {
                                let nr = (r - inset).max(min_ring_r * 0.5);
                                [cx + ux * nr, cy + uy * nr, z]
                            })
                            .collect();
                        push_closed_ring_segments(
                            &ring_pts,
                            lw,
                            h,
                            feed,
                            layer_idx,
                            &mut layer_segs,
                        );
                        inset += step;
                        guard += 1;
                    }
                }
                BottomMode::LampBasePlate => {
                    // 1. Two complete inner-wall rings around the center lamp hole for flange strength.
                    let inner_wall_r1 = hole_r + 0.5 * lw;
                    let inner_wall_r2 = inner_wall_r1 + step;
                    push_circle_ring(cx, cy, inner_wall_r1, z, lw, h, feed, layer_idx, &mut layer_segs);
                    push_circle_ring(cx, cy, inner_wall_r2, z, lw, h, feed, layer_idx, &mut layer_segs);

                    // 2. Concentric infill rings from outer wall inward until meeting inner_wall_r2.
                    let stop_r = inner_wall_r2 + step * 0.85;
                    let max_r = radial_pts
                        .iter()
                        .map(|(_, _, r)| *r)
                        .fold(0.0f32, f32::max);
                    let mut inset = outer_inset_start;
                    let mut guard = 0usize;
                    while max_r - inset > stop_r + step * 0.15 && guard < 400 {
                        let ring_pts: Vec<[f32; 3]> = radial_pts
                            .iter()
                            .map(|&(ux, uy, r)| {
                                let nr = (r - inset).max(stop_r);
                                [cx + ux * nr, cy + uy * nr, z]
                            })
                            .collect();
                        push_closed_ring_segments(
                            &ring_pts,
                            lw,
                            h,
                            feed,
                            layer_idx,
                            &mut layer_segs,
                        );
                        inset += step;
                        guard += 1;
                    }
                }
            }
        }

        all_segments.extend_from_slice(&layer_segs);
        per_layer_segments.push(layer_segs);
    }

    BottomFloorResult {
        per_layer_segments,
        bottom_ir: ToolpathIR {
            segments: all_segments,
        },
        effective_hole_diameter_mm: effective_hole_diam,
        hole_clamped,
        warning,
    }
}

fn contour_centroid(contour: &crate::types::Contour) -> (f32, f32) {
    let n = contour.points.len() as f32;
    if n < 1.0 {
        return (0.0, 0.0);
    }
    let mut sx = 0.0f32;
    let mut sy = 0.0f32;
    for pt in &contour.points {
        sx += pt.x;
        sy += pt.y;
    }
    (sx / n, sy / n)
}

#[allow(clippy::too_many_arguments)]
fn push_circle_ring(
    cx: f32,
    cy: f32,
    radius: f32,
    z: f32,
    width: f32,
    height: f32,
    feedrate: f32,
    layer_idx: u32,
    out: &mut Vec<ExtrusionSegment>,
) {
    if radius < 0.4 {
        return;
    }
    let mut pts = Vec::with_capacity(INNER_HOLE_SEGMENTS);
    for i in 0..INNER_HOLE_SEGMENTS {
        let theta = (i as f32 / INNER_HOLE_SEGMENTS as f32) * TAU;
        pts.push([cx + radius * theta.cos(), cy + radius * theta.sin(), z]);
    }
    push_closed_ring_segments(&pts, width, height, feedrate, layer_idx, out);
}

fn push_closed_ring_segments(
    pts: &[[f32; 3]],
    width: f32,
    height: f32,
    feedrate: f32,
    layer_idx: u32,
    out: &mut Vec<ExtrusionSegment>,
) {
    let n = pts.len();
    if n < 3 {
        return;
    }
    for i in 0..n {
        let p0 = pts[i];
        let p1 = pts[(i + 1) % n];
        let len = (p1[0] - p0[0]).hypot(p1[1] - p0[1]);
        if len < 1e-4 {
            continue;
        }
        out.push(ExtrusionSegment {
            p0,
            p1,
            width,
            height,
            tool_id: 0, // Always Color A (T0) for single-extruder floor adhesion & speed
            flow_mult: 1.0,
            feedrate,
            droop: 0.0,
            local_overhang_deg: 0.0,
            layer_idx,
            explicit_speed: false,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::toolpath_ir::sweep_ir_to_solid_mesh;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn solid_floor_generates_watertight_t0_concentric_layers_with_non_negative_z() {
        let profile = [35.0, 0.0, 35.0, 12.0];
        let mesh = build_vessel_mesh(&profile, 48, 8).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.2, 2.0, 0.4).expect("slice ok");

        let cfg = BottomConfig {
            mode: BottomMode::SolidFloor,
            thickness_mm: 1.6,
            hole_diameter_mm: 40.0,
        };
        let res = generate_bottom_floor(&layers, 0.2, 0.4, 1.2, cfg, 2700.0);
        assert_eq!(res.per_layer_segments.len(), 8);
        assert!(!res.bottom_ir.segments.is_empty());
        assert!(!res.hole_clamped);
        assert!(res.bottom_ir.segments.iter().all(|s| s.tool_id == 0));
        assert!(res.bottom_ir.segments.iter().all(|s| s.p0[2] > 0.0 && s.p1[2] > 0.0));

        let swept = sweep_ir_to_solid_mesh(&res.bottom_ir, 0);
        assert!(!swept.indices.is_empty());
        assert!(swept.positions.chunks_exact(3).all(|v| v[2] >= 0.0 && v[2].is_finite()));
    }

    #[test]
    fn lamp_base_plate_clamps_oversized_hole_and_leaves_center_open() {
        let profile = [24.0, 0.0, 24.0, 10.0];
        let mesh = build_vessel_mesh(&profile, 48, 6).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.2, 2.0, 0.4).expect("slice ok");

        // Requesting 50mm hole on a 48mm OD cylinder must clamp safely inside wall!
        let cfg = BottomConfig {
            mode: BottomMode::LampBasePlate,
            thickness_mm: 1.0,
            hole_diameter_mm: 50.0,
        };
        let res = generate_bottom_floor(&layers, 0.2, 0.4, 1.2, cfg, 2700.0);
        assert_eq!(res.per_layer_segments.len(), 5);
        assert!(res.hole_clamped);
        assert!(!res.warning.is_empty());
        assert!(res.effective_hole_diameter_mm < 45.0 && res.effective_hole_diameter_mm > 35.0);

        let hole_r = 0.5 * res.effective_hole_diameter_mm;
        for seg in &res.bottom_ir.segments {
            let r0 = seg.p0[0].hypot(seg.p0[1]);
            let r1 = seg.p1[0].hypot(seg.p1[1]);
            assert!(
                r0 >= hole_r + 0.15 && r1 >= hole_r + 0.15,
                "segment intruded into lamp hole: r0={r0}, r1={r1}, hole_r={hole_r}"
            );
        }
    }
}
