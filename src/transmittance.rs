use crate::bottom_floor::BottomMode;
use crate::calibration::OpticalCalibration;
use crate::toolpath_ir::ToolpathIR;
use crate::types::SliceLayer;
use serde::{Deserialize, Serialize};
use std::f32::consts::{PI, TAU};

pub const TRANS_MAP_WIDTH: usize = 256;
pub const TRANS_MAP_HEIGHT: usize = 128;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransmittanceMeta {
    pub width: u32,
    pub height: u32,
    pub min_z_mm: f32,
    pub max_z_mm: f32,
    pub effective_radius_mm: f32,
    pub bottom_mode: u8,
    pub bottom_hole_radius_mm: f32,
    pub is_cylindrical_compatible: bool,
}

impl Default for TransmittanceMeta {
    fn default() -> Self {
        Self {
            width: TRANS_MAP_WIDTH as u32,
            height: TRANS_MAP_HEIGHT as u32,
            min_z_mm: 0.0,
            max_z_mm: 168.0,
            effective_radius_mm: 45.0,
            bottom_mode: 0,
            bottom_hole_radius_mm: 0.0,
            is_cylindrical_compatible: true,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct TransmittanceAppearance {
    pub color_a: [f32; 3],
    pub color_b: [f32; 3],
    pub trans_a: f32,
    pub trans_b: f32,
}

impl Default for TransmittanceAppearance {
    fn default() -> Self {
        Self {
            color_a: [0.94, 0.89, 0.82],
            color_b: [0.14, 0.20, 0.28],
            trans_a: 0.85,
            trans_b: 0.22,
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
struct CellSample {
    occupied: bool,
    tool_id: u8,
    thickness_mm: f32,
}

/// Builds a `256 x 128` RGBA cylindrical transmittance map using baseline optical calibration.
#[allow(clippy::too_many_arguments)]
pub fn build_transmittance_map(
    active_layers: &[SliceLayer],
    toolpath_ir: &ToolpathIR,
    weave_enabled: bool,
    layer_height_mm: f32,
    line_width_mm: f32,
    wall_thickness_mm: f32,
    bottom_mode: BottomMode,
    bottom_hole_effective_mm: f32,
    is_external_stl: bool,
    appearance: TransmittanceAppearance,
) -> (Vec<u8>, TransmittanceMeta) {
    build_transmittance_map_with_calibration(
        active_layers,
        toolpath_ir,
        weave_enabled,
        layer_height_mm,
        line_width_mm,
        wall_thickness_mm,
        bottom_mode,
        bottom_hole_effective_mm,
        is_external_stl,
        appearance,
        "matte_pla",
        "matte_pla",
        &OpticalCalibration::default(),
    )
}

/// Builds a `256 x 128` RGBA cylindrical transmittance map `(theta in [0, 2pi), z in [min_z, max_z])`
/// using an explicit `OpticalCalibration` Beer-Lambert parameter table and per-material multipliers.
/// - Open perforations / weave gaps remain pure white (`[255, 255, 255, 255]`).
/// - Solid wall cells attenuate light exponentially by wall/bead thickness and tint with Color A/B.
#[allow(clippy::too_many_arguments)]
pub fn build_transmittance_map_with_calibration(
    active_layers: &[SliceLayer],
    toolpath_ir: &ToolpathIR,
    weave_enabled: bool,
    layer_height_mm: f32,
    line_width_mm: f32,
    wall_thickness_mm: f32,
    bottom_mode: BottomMode,
    bottom_hole_effective_mm: f32,
    is_external_stl: bool,
    appearance: TransmittanceAppearance,
    material_a: &str,
    material_b: &str,
    optical: &OpticalCalibration,
) -> (Vec<u8>, TransmittanceMeta) {
    let opt = optical.sanitized();
    let mat_mult_a = opt.material_multipliers.multiplier_for(material_a);
    let mat_mult_b = opt.material_multipliers.multiplier_for(material_b);
    let mut min_z = f32::INFINITY;
    let mut max_z = f32::NEG_INFINITY;
    let mut sum_r = 0.0f64;
    let mut count_r = 0usize;
    let mut min_r = f32::INFINITY;
    let mut max_r = 0.0f32;

    if !active_layers.is_empty() && !weave_enabled {
        for layer in active_layers {
            min_z = min_z.min(layer.z_mm);
            max_z = max_z.max(layer.z_mm);
            for contour in &layer.contours {
                for pt in &contour.points {
                    let r = pt.x.hypot(pt.y);
                    sum_r += r as f64;
                    count_r += 1;
                    min_r = min_r.min(r);
                    max_r = max_r.max(r);
                }
            }
        }
    } else {
        for seg in &toolpath_ir.segments {
            for p in [seg.p0, seg.p1] {
                min_z = min_z.min(p[2]);
                max_z = max_z.max(p[2]);
                let r = p[0].hypot(p[1]);
                sum_r += r as f64;
                count_r += 1;
                min_r = min_r.min(r);
                max_r = max_r.max(r);
            }
        }
    }

    if count_r == 0 || !min_z.is_finite() || !max_z.is_finite() || (max_z - min_z) < 1.0 {
        let rgba = vec![255u8; TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT * 4];
        let meta = TransmittanceMeta {
            is_cylindrical_compatible: false,
            ..TransmittanceMeta::default()
        };
        return (rgba, meta);
    }

    let effective_radius_mm = (sum_r / count_r as f64) as f32;
    let z_span = (max_z - min_z).max(1.0);
    let is_cylindrical_compatible = if is_external_stl {
        // Non-cylindrical / off-center STL fallback check
        max_r > 4.0 && (min_r / max_r) >= 0.22
    } else {
        effective_radius_mm >= 4.0
    };

    let mut grid = vec![CellSample::default(); TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT];
    let h = layer_height_mm.max(0.08);
    let lw = line_width_mm.max(0.2);
    let wall = wall_thickness_mm.clamp(0.6, 5.0);

    let row_half_span = ((h / z_span) * TRANS_MAP_HEIGHT as f32 * 0.58)
        .ceil()
        .clamp(0.0, 4.0) as isize;

    if !active_layers.is_empty() && !weave_enabled {
        for layer in active_layers {
            let tool_id = if layer.is_color_a { 0u8 } else { 1u8 };
            let v_norm = ((layer.z_mm - min_z) / z_span).clamp(0.0, 1.0);
            let center_row = (v_norm * (TRANS_MAP_HEIGHT - 1) as f32).round() as isize;

            for contour in &layer.contours {
                let n = contour.points.len();
                if n < 2 {
                    continue;
                }
                let seg_count = if contour.closed { n } else { n - 1 };
                for i in 0..seg_count {
                    let p0 = contour.points[i];
                    let p1 = contour.points[(i + 1) % n];
                    let th0 = p0.y.atan2(p0.x).rem_euclid(TAU);
                    let th1 = p1.y.atan2(p1.x).rem_euclid(TAU);
                    let w_avg = 0.5 * (p0.width_mm + p1.width_mm);
                    let eff_thick = (wall + (w_avg - lw).max(0.0) * 0.65).clamp(0.4, 6.0);

                    rasterize_arc(
                        &mut grid,
                        th0,
                        th1,
                        center_row,
                        center_row,
                        row_half_span,
                        tool_id,
                        eff_thick,
                    );
                }
            }
        }
    } else {
        for seg in &toolpath_ir.segments {
            let r_avg = 0.5 * (seg.p0[0].hypot(seg.p0[1]) + seg.p1[0].hypot(seg.p1[1]));
            // Skip inner floor infill rings so side-wall transmittance reflects outer shell
            if effective_radius_mm > 10.0 && r_avg < effective_radius_mm * 0.35 && seg.p0[2] < 4.5 {
                continue;
            }
            let th0 = seg.p0[1].atan2(seg.p0[0]).rem_euclid(TAU);
            let th1 = seg.p1[1].atan2(seg.p1[0]).rem_euclid(TAU);
            let v0 = ((seg.p0[2] - min_z) / z_span).clamp(0.0, 1.0);
            let v1 = ((seg.p1[2] - min_z) / z_span).clamp(0.0, 1.0);
            let r0 = (v0 * (TRANS_MAP_HEIGHT - 1) as f32).round() as isize;
            let r1 = (v1 * (TRANS_MAP_HEIGHT - 1) as f32).round() as isize;
            let eff_thick = (seg.width * (0.65 + 0.35 * seg.flow_mult)).clamp(0.35, 6.0);

            rasterize_arc(
                &mut grid,
                th0,
                th1,
                r0,
                r1,
                row_half_span,
                seg.tool_id,
                eff_thick,
            );
        }
    }

    // Encode RGBA buffer with exponential Beer-Lambert attenuation & filament tinting
    let mut rgba = vec![255u8; TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT * 4];
    for (idx, cell) in grid.iter().enumerate() {
        if !cell.occupied {
            continue; // Open air / perforation / weave gap -> [255, 255, 255, 255]
        }
        let (col, trans, mat_mult) = if cell.tool_id == 0 {
            (appearance.color_a, appearance.trans_a.clamp(0.0, 1.0), mat_mult_a)
        } else {
            (appearance.color_b, appearance.trans_b.clamp(0.0, 1.0), mat_mult_b)
        };

        // Exponential Beer-Lambert attenuation driven by OpticalCalibration:
        // thin walls & high translucency transmit warm tinted light; thick/opaque walls attenuate strongly.
        let absorption = (opt.absorption_base - trans * opt.absorption_trans_slope)
            .max(opt.absorption_min)
            * opt.absorption_scale
            * mat_mult;
        let atten = (-absorption * cell.thickness_mm)
            .exp()
            .clamp(opt.min_attenuation, opt.max_attenuation);

        let tint_mix = opt.tint_mix;
        let tr = 1.0 * (1.0 - tint_mix) + col[0].clamp(0.0, 1.0) * tint_mix;
        let tg = 1.0 * (1.0 - tint_mix) + col[1].clamp(0.0, 1.0) * tint_mix;
        let tb = 1.0 * (1.0 - tint_mix) + col[2].clamp(0.0, 1.0) * tint_mix;

        let p = idx * 4;
        rgba[p] = (tr * atten * 255.0).round().clamp(0.0, 255.0) as u8;
        rgba[p + 1] = (tg * atten * 255.0).round().clamp(0.0, 255.0) as u8;
        rgba[p + 2] = (tb * atten * 255.0).round().clamp(0.0, 255.0) as u8;
        rgba[p + 3] = 255;
    }

    let bottom_mode_u8 = match bottom_mode {
        BottomMode::Open => 0,
        BottomMode::SolidFloor => 1,
        BottomMode::LampBasePlate => 2,
    };
    let bottom_hole_radius_mm = if bottom_mode == BottomMode::LampBasePlate {
        0.5 * bottom_hole_effective_mm
    } else {
        0.0
    };

    let meta = TransmittanceMeta {
        width: TRANS_MAP_WIDTH as u32,
        height: TRANS_MAP_HEIGHT as u32,
        min_z_mm: min_z,
        max_z_mm: max_z,
        effective_radius_mm,
        bottom_mode: bottom_mode_u8,
        bottom_hole_radius_mm,
        is_cylindrical_compatible,
    };

    (rgba, meta)
}

#[allow(clippy::too_many_arguments)]
fn rasterize_arc(
    grid: &mut [CellSample],
    th0: f32,
    th1: f32,
    r0: isize,
    r1: isize,
    row_half_span: isize,
    tool_id: u8,
    thickness_mm: f32,
) {
    let mut dth = th1 - th0;
    if dth > PI {
        dth -= TAU;
    } else if dth < -PI {
        dth += TAU;
    }

    let col_span = (dth.abs() / TAU) * TRANS_MAP_WIDTH as f32;
    let row_span = (r1 - r0).abs() as f32;
    let steps = col_span.max(row_span).ceil().clamp(1.0, 64.0) as usize;

    for s in 0..=steps {
        let t = s as f32 / steps as f32;
        let th = (th0 + dth * t).rem_euclid(TAU);
        let col = ((th / TAU) * TRANS_MAP_WIDTH as f32).floor() as usize % TRANS_MAP_WIDTH;
        let center_row = ((r0 as f32) + (r1 - r0) as f32 * t).round() as isize;

        for dr in -row_half_span..=row_half_span {
            let rr = center_row + dr;
            if rr < 0 || rr >= TRANS_MAP_HEIGHT as isize {
                continue;
            }
            let idx = (rr as usize) * TRANS_MAP_WIDTH + col;
            let cell = &mut grid[idx];
            if !cell.occupied || thickness_mm > cell.thickness_mm {
                cell.occupied = true;
                cell.tool_id = tool_id;
                cell.thickness_mm = thickness_mm;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::halftone::{
        apply_halftone_displacement, GrayscaleImage, HalftoneParams, MicroTextureMode,
        PerforationParams, ProjectionMode,
    };
    use crate::slicer::slice_mesh_horizontal;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn transmittance_map_marks_perforation_gaps_white_and_solid_walls_attenuated() {
        let profile = [40.0, 0.0, 40.0, 30.0];
        let mesh = build_vessel_mesh(&profile, 48, 8).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.5, 2.0, 0.4).expect("slice ok");

        let img = GrayscaleImage::procedural(2, 4.0, 42, 0.16);
        let params = HalftoneParams {
            step_depth_mm: 0.2,
            contrast: 1.4,
            invert: false,
            repeat_x: 2.0,
            phase_x: 0.0,
            projection: ProjectionMode::Cylindrical,
            micro_mode: MicroTextureMode::None,
            micro_amp_mm: 0.0,
            micro_freq: 0.0,
            perforation: PerforationParams {
                enabled: true,
                cutout_threshold: 0.45,
                solid_base_mm: 2.0,
                solid_rim_mm: 2.0,
            },
        };

        let (displaced, _) = apply_halftone_displacement(&layers, mesh.bounds_mm, &img, params);
        let ir = crate::toolpath_ir::build_toolpath_ir(
            &displaced,
            0.5,
            crate::toolpath_ir::WeaveParams::default(),
        );

        let (rgba, meta) = build_transmittance_map(
            &displaced,
            &ir,
            false,
            0.5,
            0.4,
            1.2,
            BottomMode::LampBasePlate,
            40.0,
            false,
            TransmittanceAppearance::default(),
        );

        assert_eq!(rgba.len(), TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT * 4);
        assert!(meta.is_cylindrical_compatible);
        assert_eq!(meta.bottom_mode, 2);
        assert!((meta.bottom_hole_radius_mm - 20.0).abs() < 1e-4);

        let white_pixels = rgba
            .chunks_exact(4)
            .filter(|px| px[0] == 255 && px[1] == 255 && px[2] == 255)
            .count();
        let attenuated_pixels = rgba
            .chunks_exact(4)
            .filter(|px| px[0] < 245 && px[1] < 245 && px[2] < 245)
            .count();

        assert!(white_pixels > 0, "perforation gaps should produce pure white pixels");
        assert!(attenuated_pixels > 0, "solid walls should produce attenuated pixels");

        let denser_opt = OpticalCalibration {
            absorption_scale: 2.4,
            ..OpticalCalibration::default()
        };
        let (rgba_denser, _) = build_transmittance_map_with_calibration(
            &displaced,
            &ir,
            false,
            0.5,
            0.4,
            1.2,
            BottomMode::LampBasePlate,
            40.0,
            false,
            TransmittanceAppearance::default(),
            "matte_pla",
            "matte_pla",
            &denser_opt,
        );
        let sum_luma = |buf: &[u8]| -> u64 {
            buf.chunks_exact(4)
                .map(|px| px[0] as u64 + px[1] as u64 + px[2] as u64)
                .sum()
        };
        assert!(
            sum_luma(&rgba_denser) < sum_luma(&rgba),
            "higher calibrated absorption_scale must darken solid-wall transmittance"
        );
    }
}
