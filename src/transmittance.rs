use crate::bottom_floor::BottomMode;
use crate::calibration::OpticalCalibration;
use crate::toolpath_ir::ToolpathIR;
use crate::types::SliceLayer;
use serde::{Deserialize, Serialize};
use std::f32::consts::{PI, TAU};

pub const TRANS_MAP_WIDTH: usize = 256;
pub const TRANS_MAP_HEIGHT: usize = 128;
const SLOPE_BINS: usize = 128;

/// Unified PBR + Beer-Lambert optical profile for 3D-printed dual-color filaments.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FilamentOpticalProfile {
    pub key: String,
    /// Unlit PBR surface roughness (`0.0..=1.0`).
    pub roughness: f32,
    pub metalness: f32,
    /// Unlit PBR clearcoat weight (`0.0..=1.0`).
    pub clearcoat: f32,
    pub clearcoat_roughness: f32,
    pub sheen: f32,
    pub sheen_roughness: f32,
    pub ior: f32,
    pub reflectivity: f32,
    pub opacity: f32,
    pub transparent: bool,
    /// Beer-Lambert optical absorption coefficient `sigma_a` (`1/mm`).
    /// Higher = strong light/shadow contrast across wall thickness (`PLA Basic`).
    /// Lower = crystalline high light transmission even through thick walls (`PETG Translucent`).
    pub sigma_a: f32,
    /// Internal volumetric subsurface scatter (`0.0..=1.0`).
    /// Drives creamy glow wrap on the mesh and automatic `textureLod` mipmap blur on projected walls.
    pub scatter: f32,
    /// Color bleed / chromatic saturation strength (`0.0..=1.0`) when light passes through the wall.
    pub color_bleed: f32,
    /// Micro-prismatic layer-line specular/refraction shimmer strength (`0.0..=1.0`).
    pub layer_specular: f32,
}

impl FilamentOpticalProfile {
    pub fn from_material_key(material_key: &str) -> Self {
        match material_key.trim().to_ascii_lowercase().as_str() {
            "pla_basic" | "basic_pla" => Self {
                key: "pla_basic".to_string(),
                roughness: 0.42,
                metalness: 0.0,
                clearcoat: 0.15,
                clearcoat_roughness: 0.46,
                sheen: 0.28,
                sheen_roughness: 0.68,
                ior: 1.47,
                reflectivity: 0.42,
                opacity: 1.0,
                transparent: false,
                sigma_a: 0.92,
                scatter: 0.82,
                color_bleed: 0.64,
                layer_specular: 0.16,
            },
            "petg_translucent" | "translucent_petg" | "petg" => Self {
                key: "petg_translucent".to_string(),
                roughness: 0.14,
                metalness: 0.02,
                clearcoat: 0.85,
                clearcoat_roughness: 0.12,
                sheen: 0.36,
                sheen_roughness: 0.18,
                ior: 1.54,
                reflectivity: 0.92,
                opacity: 0.88,
                transparent: true,
                sigma_a: 0.30,
                scatter: 0.16,
                color_bleed: 0.94,
                layer_specular: 0.88,
            },
            "matte_pla" | "pla" => Self {
                key: "matte_pla".to_string(),
                roughness: 0.82,
                metalness: 0.0,
                clearcoat: 0.0,
                clearcoat_roughness: 0.90,
                sheen: 0.24,
                sheen_roughness: 0.85,
                ior: 1.46,
                reflectivity: 0.25,
                opacity: 1.0,
                transparent: false,
                sigma_a: 1.15,
                scatter: 0.90,
                color_bleed: 0.56,
                layer_specular: 0.08,
            },
            "silk_pla" => Self {
                key: "silk_pla".to_string(),
                roughness: 0.22,
                metalness: 0.36,
                clearcoat: 0.58,
                clearcoat_roughness: 0.18,
                sheen: 0.72,
                sheen_roughness: 0.26,
                ior: 1.52,
                reflectivity: 0.85,
                opacity: 1.0,
                transparent: false,
                sigma_a: 1.04,
                scatter: 0.62,
                color_bleed: 0.72,
                layer_specular: 0.64,
            },
            "pla_wood" | "wood_pla" => Self {
                key: "pla_wood".to_string(),
                roughness: 0.90,
                metalness: 0.0,
                clearcoat: 0.0,
                clearcoat_roughness: 0.95,
                sheen: 0.14,
                sheen_roughness: 0.92,
                ior: 1.44,
                reflectivity: 0.18,
                opacity: 1.0,
                transparent: false,
                sigma_a: 1.55,
                scatter: 0.94,
                color_bleed: 0.52,
                layer_specular: 0.05,
            },
            "pla_cf" => Self {
                key: "pla_cf".to_string(),
                roughness: 0.70,
                metalness: 0.14,
                clearcoat: 0.08,
                clearcoat_roughness: 0.65,
                sheen: 0.18,
                sheen_roughness: 0.72,
                ior: 1.48,
                reflectivity: 0.35,
                opacity: 1.0,
                transparent: false,
                sigma_a: 2.35,
                scatter: 0.50,
                color_bleed: 0.34,
                layer_specular: 0.12,
            },
            "pa6_cf" | "pa_cf" => Self {
                key: "pa6_cf".to_string(),
                roughness: 0.64,
                metalness: 0.18,
                clearcoat: 0.10,
                clearcoat_roughness: 0.60,
                sheen: 0.20,
                sheen_roughness: 0.68,
                ior: 1.50,
                reflectivity: 0.38,
                opacity: 1.0,
                transparent: false,
                sigma_a: 2.45,
                scatter: 0.45,
                color_bleed: 0.30,
                layer_specular: 0.14,
            },
            "ceramic_glaze" | "ceramic" => Self {
                key: "ceramic_glaze".to_string(),
                roughness: 0.16,
                metalness: 0.02,
                clearcoat: 0.78,
                clearcoat_roughness: 0.14,
                sheen: 0.26,
                sheen_roughness: 0.42,
                ior: 1.54,
                reflectivity: 0.76,
                opacity: 1.0,
                transparent: false,
                sigma_a: 1.62,
                scatter: 0.78,
                color_bleed: 0.48,
                layer_specular: 0.42,
            },
            "brushed_brass" | "brass" => Self {
                key: "brushed_brass".to_string(),
                roughness: 0.30,
                metalness: 0.86,
                clearcoat: 0.28,
                clearcoat_roughness: 0.26,
                sheen: 0.40,
                sheen_roughness: 0.32,
                ior: 1.65,
                reflectivity: 0.94,
                opacity: 1.0,
                transparent: false,
                sigma_a: 2.80,
                scatter: 0.22,
                color_bleed: 0.36,
                layer_specular: 0.72,
            },
            "frosted_glass" | "glass" => Self {
                key: "frosted_glass".to_string(),
                roughness: 0.36,
                metalness: 0.0,
                clearcoat: 0.62,
                clearcoat_roughness: 0.28,
                sheen: 0.34,
                sheen_roughness: 0.30,
                ior: 1.52,
                reflectivity: 0.84,
                opacity: 0.80,
                transparent: true,
                sigma_a: 0.24,
                scatter: 0.58,
                color_bleed: 0.88,
                layer_specular: 0.76,
            },
            _ => Self::from_material_key("pla_basic"),
        }
    }
}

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
    /// Area-weighted mean transmitted RGB filter `[r, g, b]` across the entire cylindrical shell
    /// (integrating Color A attenuation × tint, Color B attenuation × tint, and uncolored open weave/cutout gaps).
    pub avg_transmitted_rgb: [f32; 3],
    /// Area-weighted internal scatter (`0.0..=1.0`), added to wall/table `textureLod` mipmap blur.
    pub effective_scatter: f32,
    /// Fraction of the cylindrical shell (`0.0..=1.0`) consisting of open weave or Kumiko perforation gaps (`d_eff = 0`).
    pub open_area_ratio: f32,
    /// Bottom plate transmitted RGB filter `[r, g, b]` when `BottomMode != Open` (`0..=1` through solid floor).
    pub bottom_transmitted_rgb: [f32; 3],
    pub profile_a: FilamentOpticalProfile,
    pub profile_b: FilamentOpticalProfile,
}

impl Default for TransmittanceMeta {
    fn default() -> Self {
        let profile_a = FilamentOpticalProfile::from_material_key("pla_basic");
        let profile_b = FilamentOpticalProfile::from_material_key("pla_basic");
        Self {
            width: TRANS_MAP_WIDTH as u32,
            height: TRANS_MAP_HEIGHT as u32,
            min_z_mm: 0.0,
            max_z_mm: 168.0,
            effective_radius_mm: 45.0,
            bottom_mode: 0,
            bottom_hole_radius_mm: 0.0,
            is_cylindrical_compatible: true,
            avg_transmitted_rgb: [0.55, 0.50, 0.45],
            effective_scatter: 0.82,
            open_area_ratio: 0.0,
            bottom_transmitted_rgb: [0.0, 0.0, 0.0],
            profile_a,
            profile_b,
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

fn build_slope_table(active_layers: &[SliceLayer]) -> Vec<(f32, [f32; SLOPE_BINS])> {
    let mut table = Vec::with_capacity(active_layers.len());
    for layer in active_layers {
        let mut sums = [0.0f32; SLOPE_BINS];
        let mut counts = [0u16; SLOPE_BINS];
        let mut sum_all = 0.0f32;
        let mut cnt_all = 0u32;
        for contour in &layer.contours {
            for pt in &contour.points {
                let r = pt.x.hypot(pt.y);
                let th = pt.y.atan2(pt.x).rem_euclid(TAU);
                let bin = ((th / TAU) * SLOPE_BINS as f32).floor() as usize % SLOPE_BINS;
                sums[bin] += r;
                counts[bin] = counts[bin].saturating_add(1);
                sum_all += r;
                cnt_all += 1;
            }
        }
        let fallback_r = if cnt_all > 0 {
            sum_all / cnt_all as f32
        } else {
            30.0
        };
        let mut bins = [fallback_r; SLOPE_BINS];
        for b in 0..SLOPE_BINS {
            if counts[b] > 0 {
                bins[b] = sums[b] / counts[b] as f32;
            }
        }
        table.push((layer.z_mm, bins));
    }
    table
}

fn slope_secant_at(
    layer_pos: usize,
    theta: f32,
    slope_table: &[(f32, [f32; SLOPE_BINS])],
) -> f32 {
    if slope_table.len() < 2 {
        return 1.0;
    }
    let bin = ((theta.rem_euclid(TAU) / TAU) * SLOPE_BINS as f32).floor() as usize % SLOPE_BINS;
    let i0 = layer_pos.saturating_sub(2);
    let i1 = (layer_pos + 2).min(slope_table.len() - 1);
    if i1 <= i0 {
        return 1.0;
    }
    let dz = (slope_table[i1].0 - slope_table[i0].0).abs();
    if dz < 1e-4 {
        return 1.0;
    }
    let dr = (slope_table[i1].1[bin] - slope_table[i0].1[bin]).abs();
    let tan_alpha = dr / dz;
    // Required physics correction: d_eff = d / max(cos(alpha), 0.35)
    let cos_alpha = (1.0 / (1.0 + tan_alpha * tan_alpha).sqrt()).max(0.35);
    1.0 / cos_alpha
}

/// Evaluates Beer-Lambert spectral RGB transmission `[tr, tg, tb]` through a filament wall of effective
/// optical thickness `d_eff_mm`, combining `FilamentOpticalProfile` (`sigma_a`, `color_bleed`),
/// user translucency slider `user_trans`, and empirical `OpticalCalibration`.
pub fn evaluate_filament_transmission_rgb(
    d_eff_mm: f32,
    filament_rgb: [f32; 3],
    user_trans: f32,
    profile: &FilamentOpticalProfile,
    mat_mult: f32,
    opt: &OpticalCalibration,
) -> [f32; 3] {
    if d_eff_mm <= 1e-5 {
        return [1.0, 1.0, 1.0];
    }
    let trans = user_trans.clamp(0.0, 1.0);
    // Modulate material's intrinsic sigma_a with user translucency slider & empirical calibration scale
    let trans_factor = (1.36 - 0.92 * trans).max(0.16);
    let cal_scale = (opt.absorption_scale / 1.35).clamp(0.15, 4.0);
    let sigma_base =
        (profile.sigma_a * trans_factor * cal_scale * mat_mult).max(opt.absorption_min * 0.45);

    let cr = filament_rgb[0].clamp(0.0, 1.0);
    let cg = filament_rgb[1].clamp(0.0, 1.0);
    let cb = filament_rgb[2].clamp(0.0, 1.0);
    let bleed = (profile.color_bleed * (opt.tint_mix / 0.72).clamp(0.0, 1.4)).clamp(0.0, 1.0);

    // Chromatic Beer-Lambert absorption: complementary channels absorb more strongly with thickness,
    // while surface tint also colors thin walls cleanly (`T_rgb = exp(-sigma_rgb * d_eff) * C_tint`).
    let dye_r = (1.0 - cr) * bleed * 0.95;
    let dye_g = (1.0 - cg) * bleed * 0.95;
    let dye_b = (1.0 - cb) * bleed * 0.95;

    let atten_r = (-(sigma_base + dye_r * sigma_base * 0.85) * d_eff_mm)
        .exp()
        .clamp(opt.min_attenuation, opt.max_attenuation);
    let atten_g = (-(sigma_base + dye_g * sigma_base * 0.85) * d_eff_mm)
        .exp()
        .clamp(opt.min_attenuation, opt.max_attenuation);
    let atten_b = (-(sigma_base + dye_b * sigma_base * 0.85) * d_eff_mm)
        .exp()
        .clamp(opt.min_attenuation, opt.max_attenuation);

    let surf_tint_r = 1.0 - bleed + cr * bleed;
    let surf_tint_g = 1.0 - bleed + cg * bleed;
    let surf_tint_b = 1.0 - bleed + cb * bleed;

    [
        (atten_r * surf_tint_r).clamp(0.0, 1.0),
        (atten_g * surf_tint_g).clamp(0.0, 1.0),
        (atten_b * surf_tint_b).clamp(0.0, 1.0),
    ]
}

/// Builds a `256 x 128` RGBA cylindrical transmittance map using baseline optical calibration.
#[allow(dead_code, clippy::too_many_arguments)]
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
        1.6,
        false,
        bottom_mode,
        bottom_hole_effective_mm,
        is_external_stl,
        appearance,
        "pla_basic",
        "pla_basic",
        &OpticalCalibration::default(),
    )
}

/// Builds a `256 x 128` RGBA cylindrical transmittance map `(theta in [0, 2pi), z in [min_z, max_z])`
/// coupling Macro Shape ribs + slope angle `d_eff = d / max(cos(alpha), 0.35)`, Halftone step depth,
/// Weave / Kumiko open-gap vs solid-wall optical bifurcation, BottomConfig floor filtering,
/// and dual-material `FilamentOpticalProfile` (`PLA Basic`, `PETG Translucent`, etc.).
///
/// Encoding:
/// - `RGB`: Spectral transmitted radiance multiplier (`[255, 255, 255]` = unattenuated pure bulb light through gap).
/// - `Alpha`: `0` for open air / weave / perforation gap (`d_eff = 0`, sharp uncolored bulb highlight),
///            `255` for solid filament wall / weave strand.
#[allow(clippy::too_many_arguments)]
pub fn build_transmittance_map_with_calibration(
    active_layers: &[SliceLayer],
    toolpath_ir: &ToolpathIR,
    weave_enabled: bool,
    layer_height_mm: f32,
    line_width_mm: f32,
    wall_thickness_mm: f32,
    bottom_thickness_mm: f32,
    perforation_enabled: bool,
    bottom_mode: BottomMode,
    bottom_hole_effective_mm: f32,
    is_external_stl: bool,
    appearance: TransmittanceAppearance,
    material_a: &str,
    material_b: &str,
    optical: &OpticalCalibration,
) -> (Vec<u8>, TransmittanceMeta) {
    let opt = optical.sanitized();
    let profile_a = FilamentOpticalProfile::from_material_key(material_a);
    let profile_b = FilamentOpticalProfile::from_material_key(material_b);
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
            profile_a,
            profile_b,
            ..TransmittanceMeta::default()
        };
        return (rgba, meta);
    }

    let effective_radius_mm = (sum_r / count_r as f64) as f32;
    let z_span = (max_z - min_z).max(1.0);
    let is_cylindrical_compatible = if is_external_stl {
        max_r > 4.0 && (min_r / max_r) >= 0.22
    } else {
        effective_radius_mm >= 4.0
    };

    let mut grid = vec![CellSample::default(); TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT];
    let h = layer_height_mm.max(0.08);
    let lw = line_width_mm.max(0.2);
    let wall = wall_thickness_mm.clamp(0.6, 5.0);

    // Determine whether open weave or Kumiko perforation gaps are intentionally active:
    // - When weave or perforation is active, we use crisp bead vertical span so true gaps stay open (`d_eff = 0`).
    // - When neither weave nor perforation is active (pure solid / halftone wall), we ensure watertight vertical
    //   coverage and fill any sparse row gaps by vertical interpolation so zero fake pinholes leak pure bulb light.
    let has_open_contours = !active_layers.is_empty()
        && active_layers
            .iter()
            .any(|l| l.contours.iter().any(|c| !c.closed));
    let has_intentional_openings =
        weave_enabled || (perforation_enabled && has_open_contours) || active_layers.is_empty();

    let span_scale = if weave_enabled {
        0.44
    } else if has_intentional_openings {
        0.56
    } else {
        0.85
    };
    let row_half_span = ((h / z_span) * TRANS_MAP_HEIGHT as f32 * span_scale)
        .ceil()
        .clamp(0.0, 4.0) as isize;

    if !active_layers.is_empty() && !weave_enabled {
        let slope_table = build_slope_table(active_layers);
        for (layer_pos, layer) in active_layers.iter().enumerate() {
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
                    let extra_avg = 0.5 * (p0.extra_depth_mm + p1.extra_depth_mm);
                    let slope_sec = slope_secant_at(layer_pos, th0, &slope_table);
                    let base_d = (wall + extra_avg + (w_avg - lw).max(0.0) * 0.65).max(0.32);
                    let d_eff = (base_d * slope_sec).clamp(0.32, 14.0);

                    rasterize_arc(
                        &mut grid,
                        th0,
                        th1,
                        center_row,
                        center_row,
                        row_half_span,
                        tool_id,
                        d_eff,
                    );
                }
            }
        }

        // Pure solid / halftone mode (no weave & no Kumiko cutouts): seal any raster row gaps
        // between coarse layers so solid vessels never leak uncolored pinhole light.
        if !has_intentional_openings {
            seal_solid_wall_raster_gaps(&mut grid);
        }
    } else {
        for seg in &toolpath_ir.segments {
            let r_avg = 0.5 * (seg.p0[0].hypot(seg.p0[1]) + seg.p1[0].hypot(seg.p1[1]));
            // Skip inner floor infill rings so side-wall transmittance reflects outer shell
            if effective_radius_mm > 10.0
                && r_avg < effective_radius_mm * 0.55
                && seg.p0[2] <= bottom_thickness_mm + 0.8
            {
                continue;
            }
            let th0 = seg.p0[1].atan2(seg.p0[0]).rem_euclid(TAU);
            let th1 = seg.p1[1].atan2(seg.p1[0]).rem_euclid(TAU);
            let v0 = ((seg.p0[2] - min_z) / z_span).clamp(0.0, 1.0);
            let v1 = ((seg.p1[2] - min_z) / z_span).clamp(0.0, 1.0);
            let r0 = (v0 * (TRANS_MAP_HEIGHT - 1) as f32).round() as isize;
            let r1 = (v1 * (TRANS_MAP_HEIGHT - 1) as f32).round() as isize;

            // Oblique chord angle & weave flow thickness
            let dx = seg.p1[0] - seg.p0[0];
            let dy = seg.p1[1] - seg.p0[1];
            let dz = seg.p1[2] - seg.p0[2];
            let dxy = dx.hypot(dy).max(1e-5);
            let mx = 0.5 * (seg.p0[0] + seg.p1[0]);
            let my = 0.5 * (seg.p0[1] + seg.p1[1]);
            let mr = mx.hypot(my).max(1e-5);
            // Outward normal to horizontal chord = (dy/dxy, -dx/dxy); dot with radial unit (mx/mr, my/mr)
            let cos_az = ((dy * mx - dx * my) / (dxy * mr)).abs().max(0.35);
            let tan_z = (dz.abs() / dxy).min(2.5);
            let cos_z = (1.0 / (1.0 + tan_z * tan_z).sqrt()).max(0.35);
            let cos_eff = (cos_az * cos_z).max(0.35);

            let base_d = seg.width * (0.68 + 0.36 * seg.flow_mult);
            let d_eff = (base_d / cos_eff).clamp(0.30, 12.0);

            rasterize_arc(
                &mut grid,
                th0,
                th1,
                r0,
                r1,
                row_half_span,
                seg.tool_id,
                d_eff,
            );
        }
    }

    // Encode RGBA buffer with chromatic Beer-Lambert attenuation & integrate area-weighted avg_transmitted_rgb
    let total_cells = (TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT) as f64;
    let mut rgba = vec![0u8; TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT * 4];
    let mut sum_tr = 0.0f64;
    let mut sum_tg = 0.0f64;
    let mut sum_tb = 0.0f64;
    let mut sum_scatter = 0.0f64;
    let mut solid_weight = 0.0f64;
    let mut open_cells = 0usize;

    for (idx, cell) in grid.iter().enumerate() {
        let p = idx * 4;
        if !cell.occupied {
            // Open weave / Kumiko perforation gap: d_eff = 0 -> pure uncolored bulb highlight!
            rgba[p] = 255;
            rgba[p + 1] = 255;
            rgba[p + 2] = 255;
            rgba[p + 3] = 0; // Alpha = 0 marks pure open gap for crisp unblurred highlight in shader
            sum_tr += 1.0;
            sum_tg += 1.0;
            sum_tb += 1.0;
            open_cells += 1;
            continue;
        }

        let (col, trans, prof, mat_mult) = if cell.tool_id == 0 {
            (appearance.color_a, appearance.trans_a, &profile_a, mat_mult_a)
        } else {
            (appearance.color_b, appearance.trans_b, &profile_b, mat_mult_b)
        };

        let [tr, tg, tb] =
            evaluate_filament_transmission_rgb(cell.thickness_mm, col, trans, prof, mat_mult, &opt);

        rgba[p] = (tr * 255.0).round().clamp(0.0, 255.0) as u8;
        rgba[p + 1] = (tg * 255.0).round().clamp(0.0, 255.0) as u8;
        rgba[p + 2] = (tb * 255.0).round().clamp(0.0, 255.0) as u8;
        rgba[p + 3] = 255; // Alpha = 255 marks solid filament wall

        sum_tr += tr as f64;
        sum_tg += tg as f64;
        sum_tb += tb as f64;
        let lum_w = (0.25 + (tr + tg + tb) as f64 / 3.0).max(0.05);
        sum_scatter += (prof.scatter as f64) * lum_w;
        solid_weight += lum_w;
    }

    let avg_transmitted_rgb = [
        (sum_tr / total_cells).clamp(0.0, 1.0) as f32,
        (sum_tg / total_cells).clamp(0.0, 1.0) as f32,
        (sum_tb / total_cells).clamp(0.0, 1.0) as f32,
    ];
    let open_area_ratio = (open_cells as f64 / total_cells).clamp(0.0, 1.0) as f32;
    let base_solid_scatter = if solid_weight > 1e-6 {
        (sum_scatter / solid_weight) as f32
    } else {
        0.5 * (profile_a.scatter + profile_b.scatter)
    };
    // Open gaps transmit direct un-scattered rays, reducing effective global blur proportionally.
    let effective_scatter = (base_solid_scatter * (1.0 - 0.65 * open_area_ratio)).clamp(0.0, 1.0);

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
    // Bottom floor is printed with Tool 0 (Color A) at thickness `bottom_thickness_mm`:
    // translucent PETG floor glows softly onto the table, whereas thick PLA floor blocks most downward light.
    let bottom_transmitted_rgb = match bottom_mode {
        BottomMode::Open => [1.0, 1.0, 1.0],
        BottomMode::SolidFloor | BottomMode::LampBasePlate => evaluate_filament_transmission_rgb(
            bottom_thickness_mm.clamp(0.6, 5.0) * 1.15,
            appearance.color_a,
            appearance.trans_a,
            &profile_a,
            mat_mult_a,
            &opt,
        ),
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
        avg_transmitted_rgb,
        effective_scatter,
        open_area_ratio,
        bottom_transmitted_rgb,
        profile_a,
        profile_b,
    };

    (rgba, meta)
}

/// Fills sparse unoccupied cells on pure solid/halftone walls (when neither weave nor perforation is active)
/// from vertical/horizontal neighbors so coarse layer heights never produce artificial pinhole light leaks.
fn seal_solid_wall_raster_gaps(grid: &mut [CellSample]) {
    for col in 0..TRANS_MAP_WIDTH {
        let mut last: Option<CellSample> = None;
        for row in 0..TRANS_MAP_HEIGHT {
            let idx = row * TRANS_MAP_WIDTH + col;
            if grid[idx].occupied {
                last = Some(grid[idx]);
            } else if let Some(prev) = last {
                grid[idx] = prev;
            }
        }
        let mut next_occ: Option<CellSample> = None;
        for row in (0..TRANS_MAP_HEIGHT).rev() {
            let idx = row * TRANS_MAP_WIDTH + col;
            if grid[idx].occupied {
                next_occ = Some(grid[idx]);
            } else if let Some(nxt) = next_occ {
                grid[idx] = nxt;
            }
        }
    }
    let mut last_row_sample = [CellSample {
        occupied: true,
        tool_id: 0,
        thickness_mm: 1.2,
    }; TRANS_MAP_HEIGHT];
    for row in 0..TRANS_MAP_HEIGHT {
        for col in 0..TRANS_MAP_WIDTH {
            let s = grid[row * TRANS_MAP_WIDTH + col];
            if s.occupied {
                last_row_sample[row] = s;
                break;
            }
        }
        let mut cur = last_row_sample[row];
        for col in 0..TRANS_MAP_WIDTH {
            let idx = row * TRANS_MAP_WIDTH + col;
            if grid[idx].occupied {
                cur = grid[idx];
            } else {
                grid[idx] = cur;
            }
        }
    }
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
    use crate::macro_shape::{apply_macro_shape, MacroShapeParams, ShapeFamily};
    use crate::slicer::slice_mesh_horizontal;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn optical_profiles_distinguish_pla_basic_and_petg_translucent() {
        let pla = FilamentOpticalProfile::from_material_key("pla_basic");
        let petg = FilamentOpticalProfile::from_material_key("petg_translucent");

        assert!((pla.roughness - 0.42).abs() < 1e-4);
        assert!((pla.clearcoat - 0.15).abs() < 1e-4);
        assert!((petg.roughness - 0.14).abs() < 1e-4);
        assert!((petg.clearcoat - 0.85).abs() < 1e-4);
        assert!(
            pla.sigma_a > petg.sigma_a * 2.2,
            "PLA Basic must absorb much more strongly than PETG Translucent"
        );
        assert!(
            pla.scatter > petg.scatter * 3.0,
            "PLA Basic must scatter more softly than PETG Translucent"
        );
        assert!(
            petg.color_bleed > pla.color_bleed,
            "PETG Translucent must produce stronger chromatic bleed"
        );
    }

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

        let (rgba, meta) = build_transmittance_map_with_calibration(
            &displaced,
            &ir,
            false,
            0.5,
            0.4,
            1.2,
            1.6,
            true,
            BottomMode::LampBasePlate,
            40.0,
            false,
            TransmittanceAppearance::default(),
            "pla_basic",
            "pla_basic",
            &OpticalCalibration::default(),
        );

        assert_eq!(rgba.len(), TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT * 4);
        assert!(meta.is_cylindrical_compatible);
        assert_eq!(meta.bottom_mode, 2);
        assert!((meta.bottom_hole_radius_mm - 20.0).abs() < 1e-4);
        assert!(
            meta.open_area_ratio > 0.02,
            "perforated cylinder must report open_area_ratio > 0"
        );

        let open_gap_pixels = rgba
            .chunks_exact(4)
            .filter(|px| px[0] == 255 && px[1] == 255 && px[2] == 255 && px[3] == 0)
            .count();
        let attenuated_pixels = rgba
            .chunks_exact(4)
            .filter(|px| px[3] == 255 && (px[0] < 245 || px[1] < 245 || px[2] < 245))
            .count();

        assert!(
            open_gap_pixels > 0,
            "perforation gaps should produce pure white alpha=0 pixels"
        );
        assert!(
            attenuated_pixels > 0,
            "solid walls should produce attenuated alpha=255 pixels"
        );

        // Solid wall (perforation disabled, weave disabled) must have zero open-gap pixels!
        let (rgba_solid, meta_solid) = build_transmittance_map_with_calibration(
            &layers,
            &ir,
            false,
            0.8,
            0.4,
            1.2,
            1.6,
            false,
            BottomMode::SolidFloor,
            0.0,
            false,
            TransmittanceAppearance::default(),
            "pla_basic",
            "pla_basic",
            &OpticalCalibration::default(),
        );
        assert_eq!(
            meta_solid.open_area_ratio, 0.0,
            "pure solid wall without weave/perforation must have zero pinhole gaps"
        );
        assert!(
            rgba_solid.chunks_exact(4).all(|px| px[3] == 255),
            "every pixel in pure solid wall must be marked solid (alpha=255)"
        );
    }

    #[test]
    fn petg_translucent_and_macro_ribs_modulate_transmitted_rgb_and_contrast() {
        let profile = [42.0, 0.0, 42.0, 40.0];
        let mesh = build_vessel_mesh(&profile, 64, 16).expect("valid cylinder");
        let base_layers = slice_mesh_horizontal(&mesh, 0.4, 1.8, 0.4).expect("slice ok");

        let mut macro_params = MacroShapeParams::default();
        macro_params.family = ShapeFamily::AccordionPleat;
        macro_params.amplitude_mm = 5.0;
        macro_params.freq_x = 12;
        let macro_res = apply_macro_shape(&base_layers, mesh.bounds_mm, 1.8, macro_params, None);
        let ir = crate::toolpath_ir::build_toolpath_ir(
            &macro_res.layers,
            0.4,
            crate::toolpath_ir::WeaveParams::default(),
        );

        let cobalt = TransmittanceAppearance {
            color_a: [0.12, 0.36, 0.95],
            color_b: [0.12, 0.36, 0.95],
            trans_a: 0.75,
            trans_b: 0.75,
        };

        let (rgba_pla, meta_pla) = build_transmittance_map_with_calibration(
            &macro_res.layers,
            &ir,
            false,
            0.4,
            0.4,
            1.4,
            1.6,
            false,
            BottomMode::Open,
            0.0,
            false,
            cobalt,
            "pla_basic",
            "pla_basic",
            &OpticalCalibration::default(),
        );
        let (_, meta_petg) = build_transmittance_map_with_calibration(
            &macro_res.layers,
            &ir,
            false,
            0.4,
            0.4,
            1.4,
            1.6,
            false,
            BottomMode::Open,
            0.0,
            false,
            cobalt,
            "petg_translucent",
            "petg_translucent",
            &OpticalCalibration::default(),
        );

        assert!(
            meta_petg.avg_transmitted_rgb[2] > meta_pla.avg_transmitted_rgb[2] * 1.45,
            "PETG Translucent blue transmission ({:?}) must exceed PLA Basic ({:?})",
            meta_petg.avg_transmitted_rgb,
            meta_pla.avg_transmitted_rgb
        );
        assert!(
            meta_petg.avg_transmitted_rgb[2] > meta_petg.avg_transmitted_rgb[0] * 2.2,
            "Cobalt PETG must strongly tint avg_transmitted_rgb toward blue: {:?}",
            meta_petg.avg_transmitted_rgb
        );

        let mid_row = (TRANS_MAP_HEIGHT / 2) * TRANS_MAP_WIDTH * 4;
        let row_slice = &rgba_pla[mid_row..mid_row + TRANS_MAP_WIDTH * 4];
        let min_b = row_slice.chunks_exact(4).map(|px| px[2]).min().unwrap_or(0);
        let max_b = row_slice.chunks_exact(4).map(|px| px[2]).max().unwrap_or(0);
        assert!(
            max_b > min_b + 15,
            "Accordion pleats must produce visible structural dark/bright rib modulation ({min_b}..{max_b})"
        );
    }
}
