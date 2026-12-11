use crate::error::StudioError;
use crate::toolpath_ir::{ExtrusionSegment, ToolpathIR};
use crate::types::{X2D_MAX_X_MM, X2D_MAX_Y_MM, X2D_MAX_Z_MM};
use std::collections::HashSet;

const FILAMENT_DIAMETER_MM: f32 = 1.75;
const DEFAULT_LAYER_HEIGHT_MM: f32 = 0.20;
const DEFAULT_FEEDRATE_MM_MIN: f32 = 2700.0;

#[derive(Debug, Clone)]
pub struct ImportedGcode {
    pub ir: ToolpathIR,
    pub bounds_mm: [f32; 3],
    pub layer_count: usize,
    pub exceeds_build_volume: bool,
}

/// Strips `;` line comments and `(...)` inline comments from a G-code line.
fn strip_comments(line: &str) -> &str {
    let before_semi = line.split(';').next().unwrap_or("");
    let trimmed = before_semi.trim();
    if let Some(paren_idx) = trimmed.find('(') {
        trimmed[..paren_idx].trim()
    } else {
        trimmed
    }
}

/// Parses an external `.gcode` file (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura, Klipper, Marlin,
/// or Halftone Sculpt Studio output) directly into the unified `ToolpathIR` (Branch C).
///
/// Automatically back-calculates stadium bead width from `ΔE`, segment length, and inferred layer height,
/// normalizes Z to the internal mid-plane invariant (`z_top - 0.5 * h`), and centers XY around `(0, 0)`.
pub fn parse_gcode_to_ir(text: &str) -> Result<ImportedGcode, StudioError> {
    let filament_area = std::f32::consts::FRAC_PI_4 * FILAMENT_DIAMETER_MM * FILAMENT_DIAMETER_MM;

    let mut abs_xyz = true;
    let mut abs_e = true;
    let mut cur_x = 0.0f32;
    let mut cur_y = 0.0f32;
    let mut cur_z = 0.0f32;
    let mut cur_e = 0.0f32;
    let mut cur_f = DEFAULT_FEEDRATE_MM_MIN;
    let mut cur_tool: u8 = 0;

    let mut current_lh = DEFAULT_LAYER_HEIGHT_MM;
    let mut last_extrude_z: Option<f32> = None;

    let mut raw_segments: Vec<ExtrusionSegment> = Vec::new();
    let mut min_x = f32::INFINITY;
    let mut max_x = f32::NEG_INFINITY;
    let mut min_y = f32::INFINITY;
    let mut max_y = f32::NEG_INFINITY;
    let mut max_z = 0.0f32;
    let mut z_buckets: HashSet<i32> = HashSet::new();

    for raw_line in text.lines() {
        let line = strip_comments(raw_line);
        if line.is_empty() {
            continue;
        }

        let mut tokens = line.split_whitespace();
        let Some(cmd_raw) = tokens.next() else {
            continue;
        };
        let cmd = cmd_raw.to_ascii_uppercase();

        match cmd.as_str() {
            "G90" => {
                abs_xyz = true;
                continue;
            }
            "G91" => {
                abs_xyz = false;
                continue;
            }
            "M82" => {
                abs_e = true;
                continue;
            }
            "M83" => {
                abs_e = false;
                continue;
            }
            "G92" => {
                for tok in tokens {
                    let bytes = tok.as_bytes();
                    if bytes.len() < 2 {
                        continue;
                    }
                    let Ok(val) = tok[1..].parse::<f32>() else {
                        continue;
                    };
                    if !val.is_finite() {
                        continue;
                    }
                    match bytes[0].to_ascii_uppercase() {
                        b'X' => cur_x = val,
                        b'Y' => cur_y = val,
                        b'Z' => cur_z = val,
                        b'E' => cur_e = val,
                        _ => {}
                    }
                }
                continue;
            }
            _ => {}
        }

        if let Some(tool_str) = cmd.strip_prefix('T') {
            if let Ok(tool_num) = tool_str.parse::<u32>() {
                cur_tool = (tool_num % 2) as u8;
            }
            continue;
        }

        if cmd != "G0" && cmd != "G1" {
            continue;
        }

        let mut next_x = cur_x;
        let mut next_y = cur_y;
        let mut next_z = cur_z;
        let mut delta_e = 0.0f32;
        let mut has_e = false;

        for tok in tokens {
            let bytes = tok.as_bytes();
            if bytes.len() < 2 {
                continue;
            }
            let Ok(val) = tok[1..].parse::<f32>() else {
                continue;
            };
            if !val.is_finite() {
                continue;
            }
            match bytes[0].to_ascii_uppercase() {
                b'X' => next_x = if abs_xyz { val } else { cur_x + val },
                b'Y' => next_y = if abs_xyz { val } else { cur_y + val },
                b'Z' => next_z = if abs_xyz { val } else { cur_z + val },
                b'F' => {
                    if val > 10.0 {
                        cur_f = val.clamp(60.0, 30_000.0);
                    }
                }
                b'E' => {
                    has_e = true;
                    if abs_e {
                        delta_e = val - cur_e;
                        cur_e = val;
                    } else {
                        delta_e = val;
                        cur_e += val;
                    }
                }
                _ => {}
            }
        }

        let dx = next_x - cur_x;
        let dy = next_y - cur_y;
        let dz = next_z - cur_z;
        let dist = (dx * dx + dy * dy + dz * dz).sqrt();
        let dist_xy = dx.hypot(dy);

        if has_e && delta_e > 1e-6 && dist > 1e-4 && dist_xy > 1e-4 {
            let z_mid_top = 0.5 * (cur_z + next_z);
            if let Some(prev_z) = last_extrude_z {
                let z_step = z_mid_top - prev_z;
                if z_step > 0.04 && z_step <= 1.5 {
                    current_lh = z_step.clamp(0.08, 1.2);
                }
            } else if z_mid_top > 0.06 && z_mid_top <= 1.2 {
                current_lh = z_mid_top.clamp(0.08, 1.2);
            }
            last_extrude_z = Some(z_mid_top);

            let h = current_lh;
            let bead_area = (delta_e * filament_area) / dist;
            let circle_area = std::f32::consts::FRAC_PI_4 * h * h;
            let width = if bead_area > circle_area {
                h + (bead_area - circle_area) / h
            } else {
                bead_area / (std::f32::consts::FRAC_PI_4 * h)
            }
            .clamp(0.18, 3.5);

            let flow_mult = (width / 0.42).clamp(0.5, 2.5);
            let half_h = 0.5 * h;
            let z0 = (cur_z - half_h).max(half_h);
            let z1 = (next_z - half_h).max(half_h);

            min_x = min_x.min(cur_x).min(next_x);
            max_x = max_x.max(cur_x).max(next_x);
            min_y = min_y.min(cur_y).min(next_y);
            max_y = max_y.max(cur_y).max(next_y);
            max_z = max_z.max(cur_z).max(next_z);
            let z_bucket = (z_mid_top * 20.0).round() as i32;
            z_buckets.insert(z_bucket);

            raw_segments.push(ExtrusionSegment {
                p0: [cur_x, cur_y, z0],
                p1: [next_x, next_y, z1],
                width,
                height: h,
                tool_id: cur_tool,
                flow_mult,
                feedrate: cur_f,
                droop: 0.0,
                local_overhang_deg: 0.0,
                layer_idx: z_bucket.max(0) as u32,
                explicit_speed: false,
            });
        }

        cur_x = next_x;
        cur_y = next_y;
        cur_z = next_z;
    }

    if raw_segments.is_empty() {
        return Err(StudioError::GcodeParse(
            "no extrusion moves (G1 with positive E) found in G-code".to_string(),
        ));
    }

    let mut sorted_buckets: Vec<i32> = z_buckets.iter().copied().collect();
    sorted_buckets.sort_unstable();
    let cx = 0.5 * (min_x + max_x);
    let cy = 0.5 * (min_y + max_y);
    for seg in &mut raw_segments {
        seg.p0[0] -= cx;
        seg.p0[1] -= cy;
        seg.p1[0] -= cx;
        seg.p1[1] -= cy;
        let bucket = seg.layer_idx as i32;
        seg.layer_idx = sorted_buckets.binary_search(&bucket).unwrap_or(0) as u32;
    }

    let bounds_mm = [
        (max_x - min_x).max(0.1),
        (max_y - min_y).max(0.1),
        max_z.max(0.1),
    ];
    let exceeds_build_volume = bounds_mm[0] > X2D_MAX_X_MM
        || bounds_mm[1] > X2D_MAX_Y_MM
        || bounds_mm[2] > X2D_MAX_Z_MM;

    Ok(ImportedGcode {
        ir: ToolpathIR {
            segments: raw_segments,
        },
        bounds_mm,
        layer_count: z_buckets.len().max(1),
        exceeds_build_volume,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::export_gcode::{export_ir_gcode, GcodeConfig, GcodeTemplates};
    use crate::slicer::slice_mesh_horizontal;
    use crate::toolpath_ir::{build_toolpath_ir, WeaveParams, WeavePattern};
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn roundtrips_dual_color_weave_gcode_into_toolpath_ir() {
        let profile = [28.0, 0.0, 28.0, 2.4];
        let mesh = build_vessel_mesh(&profile, 32, 4).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 3.0, 0.4).expect("slice ok");
        let weave = WeaveParams {
            enabled: true,
            pattern: WeavePattern::Sine,
            frequency: 10,
            amplitude_mm: 1.5,
            crest_flow: 1.55,
            valley_flow: 0.90,
            crest_speed_ratio: 0.6,
            z_amp_mm: 0.4,
            droop_enabled: true,
            droop_strength: 0.6,
            base_feedrate_mm_min: 2700.0,
            ..WeaveParams::default()
        };
        let orig_ir = build_toolpath_ir(&layers, 0.4, weave);
        let mut cfg_no_tail = GcodeConfig::default_for(0.4, 0.4);
        cfg_no_tail.quality.internal_prime_tail_mm = 0.0;
        let gcode_exact = export_ir_gcode(&orig_ir, &cfg_no_tail, &GcodeTemplates::default())
            .expect("export ok");
        let imported_exact = parse_gcode_to_ir(&gcode_exact).expect("import ok");
        assert_eq!(imported_exact.ir.segments.len(), orig_ir.segments.len());

        // With default Phase 8.8 internal prime tail (6.0 mm), each T0<->T1 swap adds 1 prime segment (5 swaps)
        let gcode_prime = export_ir_gcode(
            &orig_ir,
            &GcodeConfig::default_for(0.4, 0.4),
            &GcodeTemplates::default(),
        )
        .expect("export with prime tail ok");
        let imported = parse_gcode_to_ir(&gcode_prime).expect("import ok");
        assert_eq!(imported.ir.segments.len(), orig_ir.segments.len() + 5);
        assert!(imported.ir.segments.iter().any(|s| s.tool_id == 0));
        assert!(imported.ir.segments.iter().any(|s| s.tool_id == 1));
        assert!(!imported.exceeds_build_volume);
        assert!(imported.bounds_mm[0] > 50.0 && imported.bounds_mm[2] >= 2.0);
    }

    #[test]
    fn parses_external_m82_absolute_extrusion_gcode() {
        let sample = "\
            ; External PrusaSlicer / Marlin sample\n\
            G21\nG90\nM82\n\
            G92 E0\n\
            T0\n\
            G0 X100.0 Y100.0 Z0.200 F9000\n\
            G1 X120.0 Y100.0 Z0.200 E0.665 F2400\n\
            G1 X120.0 Y120.0 Z0.200 E1.330\n\
            T1\n\
            G0 X100.0 Y100.0 Z0.400 F9000\n\
            G1 X120.0 Y100.0 Z0.400 E2.000 F2400\n";
        let imported = parse_gcode_to_ir(sample).expect("m82 parse ok");
        assert_eq!(imported.ir.segments.len(), 3);
        assert_eq!(imported.ir.segments[0].tool_id, 0);
        assert_eq!(imported.ir.segments[2].tool_id, 1);
        assert!((imported.ir.segments[0].width - 0.44).abs() < 0.12);
        assert_eq!(imported.layer_count, 2);
    }
}
