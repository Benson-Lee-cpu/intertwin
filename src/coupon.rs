use crate::types::{Contour, SliceLayer, SlicePoint, TriangleMesh};
use crate::vessel::build_vessel_mesh;

/// Generates a compact Bambu Lab X2D Dual-Color Halftone Calibration Coupon cylinder
/// (`R = 32 mm, H = 36 mm`) divided into 4 vertical Step-Depth test zones:
/// - Zone 1 (bottom): 25% of nozzle width
/// - Zone 2:          40% of nozzle width
/// - Zone 3:          55% of nozzle width (recommended sweet spot)
/// - Zone 4 (top):    70% of nozzle width (overhang stress test)
/// Each zone sweeps a full 0% -> 100% halftone luminance ramp twice around 360°
/// so one quick ~20-minute print reveals the exact optimal Step Depth for 0.4 or 0.8 mm nozzles.
pub fn build_calibration_coupon(
    nozzle_mm: f32,
    layer_height_mm: f32,
) -> (TriangleMesh, Vec<SliceLayer>) {
    let radius = 32.0f32;
    let height = 36.0f32;
    let profile = [radius, 0.0, radius, height];
    let mesh = build_vessel_mesh(&profile, 72, 24).expect("valid calibration coupon cylinder");

    let lh = layer_height_mm.clamp(0.12, 0.80);
    let num_layers = (height / lh).floor() as usize;
    let segments = 120usize;
    let step_angle = std::f32::consts::TAU / (segments as f32);
    let zone_ratios = [0.25f32, 0.40, 0.55, 0.70];

    let mut layers = Vec::with_capacity(num_layers);

    for layer_idx in 0..num_layers {
        let z = (layer_idx as f32 + 0.5) * lh;
        let v = (z / height).clamp(0.0, 0.9999);
        let zone_idx = ((v * 4.0).floor() as usize).min(3);
        let zone_local_v = (v * 4.0) - (zone_idx as f32);

        // Subtle 2-layer neutral divider groove between calibration zones for easy visual reading.
        let is_divider = zone_idx > 0 && zone_local_v < 0.06;
        let zone_depth = if is_divider {
            0.0
        } else {
            nozzle_mm * zone_ratios[zone_idx]
        };

        let is_color_a = layer_idx % 2 == 0;
        let sign = if is_color_a { 1.0f32 } else { -1.0f32 };

        let points: Vec<SlicePoint> = (0..segments)
            .map(|s| {
                let angle = (s as f32) * step_angle;
                let nx = angle.cos();
                let ny = angle.sin();
                // Two full smooth 0 -> 1 -> 0 luminance ramps around 360°
                let ramp = 0.5 + 0.5 * (angle * 2.0).sin();
                let centered = (ramp - 0.5) * 2.0;
                let disp = if is_divider {
                    -0.30 // faint horizontal ruler line marking zone boundary
                } else {
                    sign * centered * zone_depth
                };
                let r = radius + disp;
                SlicePoint {
                    x: r * nx,
                    y: r * ny,
                    z,
                    nx,
                    ny,
                    width_mm: nozzle_mm,
                    extra_depth_mm: (r - radius).max(0.0),
                }
            })
            .collect();

        layers.push(SliceLayer {
            index: layer_idx,
            z_mm: z,
            is_color_a,
            contours: vec![Contour {
                points,
                closed: true,
            }],
        });
    }

    (mesh, layers)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calibration_coupon_has_four_stepped_zones_within_x2d_volume() {
        let (mesh, layers) = build_calibration_coupon(0.4, 0.20);
        assert!(!mesh.exceeds_build_volume());
        assert_eq!(layers.len(), 180);

        // Zone 4 (top, 70% nozzle = 0.28mm) should displace more than Zone 1 (bottom, 25% = 0.10mm)
        let max_disp = |layer: &SliceLayer| -> f32 {
            layer.contours[0]
                .points
                .iter()
                .map(|p| (p.x.hypot(p.y) - 32.0).abs())
                .fold(0.0f32, f32::max)
        };
        let d_zone1 = max_disp(&layers[20]);
        let d_zone4 = max_disp(&layers[160]);
        assert!(d_zone4 > d_zone1 * 2.0, "expected zone4 ({d_zone4}) > 2x zone1 ({d_zone1})");
    }
}
