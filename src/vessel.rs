use crate::error::StudioError;
use crate::types::{Triangle, TriangleMesh, Vec2, Vec3};

/// Builds a smooth revolved vessel mesh from 2D `(radius_mm, z_mm)` control points
/// using Catmull-Rom spline interpolation.
pub fn build_vessel_mesh(
    control_points_rz: &[f32],
    radial_segments: u32,
    vertical_subdivisions: u32,
) -> Result<TriangleMesh, StudioError> {
    if control_points_rz.len() < 4 || control_points_rz.len() % 2 != 0 {
        return Err(StudioError::InvalidParameter {
            name: "control_points_rz",
            reason: "must contain at least 2 (radius, z) pairs".to_string(),
        });
    }
    if !(16..=256).contains(&radial_segments) {
        return Err(StudioError::InvalidParameter {
            name: "radial_segments",
            reason: "must be between 16 and 256".to_string(),
        });
    }
    if !(4..=256).contains(&vertical_subdivisions) {
        return Err(StudioError::InvalidParameter {
            name: "vertical_subdivisions",
            reason: "must be between 4 and 256".to_string(),
        });
    }

    let mut pts: Vec<Vec2> = control_points_rz
        .chunks_exact(2)
        .map(|pair| Vec2::new(pair[0].clamp(2.0, 125.0), pair[1].clamp(0.0, 260.0)))
        .collect();

    if pts.iter().any(|p| !p.x.is_finite() || !p.y.is_finite()) {
        return Err(StudioError::InvalidParameter {
            name: "control_points_rz",
            reason: "contains non-finite coordinates".to_string(),
        });
    }

    // Ensure profile is ordered from bottom (min Z) to top (max Z).
    pts.sort_by(|a, b| a.y.total_cmp(&b.y));

    let profile = sample_catmull_rom(&pts, vertical_subdivisions as usize);
    let rings = profile.len();
    let segs = radial_segments as usize;
    let angle_step = std::f32::consts::TAU / (segs as f32);

    let mut triangles = Vec::with_capacity((rings - 1) * segs * 2 + segs);

    // Bottom cap (CCW when viewed from below so outward normal points -Z).
    let base_r = profile[0].x;
    let base_z = profile[0].y;
    let center = Vec3::new(0.0, 0.0, base_z);
    for s in 0..segs {
        let a0 = (s as f32) * angle_step;
        let a1 = (((s + 1) % segs) as f32) * angle_step;
        let p0 = Vec3::new(base_r * a0.cos(), base_r * a0.sin(), base_z);
        let p1 = Vec3::new(base_r * a1.cos(), base_r * a1.sin(), base_z);
        triangles.push(Triangle {
            v0: center,
            v1: p1,
            v2: p0,
        });
    }

    // Outer wall quads split into 2 triangles each (outward-facing CCW normals).
    for r in 0..(rings - 1) {
        let (r0, z0) = (profile[r].x, profile[r].y);
        let (r1, z1) = (profile[r + 1].x, profile[r + 1].y);

        for s in 0..segs {
            let a0 = (s as f32) * angle_step;
            let a1 = (((s + 1) % segs) as f32) * angle_step;

            let p00 = Vec3::new(r0 * a0.cos(), r0 * a0.sin(), z0);
            let p10 = Vec3::new(r0 * a1.cos(), r0 * a1.sin(), z0);
            let p01 = Vec3::new(r1 * a0.cos(), r1 * a0.sin(), z1);
            let p11 = Vec3::new(r1 * a1.cos(), r1 * a1.sin(), z1);

            triangles.push(Triangle {
                v0: p00,
                v1: p10,
                v2: p11,
            });
            triangles.push(Triangle {
                v0: p00,
                v1: p11,
                v2: p01,
            });
        }
    }

    TriangleMesh::from_triangles_normalized(triangles).ok_or_else(|| {
        StudioError::InvalidParameter {
            name: "control_points_rz",
            reason: "failed to construct vessel mesh".to_string(),
        }
    })
}

fn sample_catmull_rom(pts: &[Vec2], total_steps: usize) -> Vec<Vec2> {
    let n = pts.len();
    if n == 2 {
        return (0..=total_steps)
            .map(|i| pts[0].lerp(pts[1], i as f32 / total_steps as f32))
            .collect();
    }

    let seg_count = n - 1;
    let mut out = Vec::with_capacity(total_steps + 1);

    for step in 0..=total_steps {
        let u = (step as f32 / total_steps as f32) * (seg_count as f32);
        let seg = (u.floor() as usize).min(seg_count - 1);
        let t = (u - seg as f32).clamp(0.0, 1.0);

        let p0 = if seg == 0 { pts[0] } else { pts[seg - 1] };
        let p1 = pts[seg];
        let p2 = pts[seg + 1];
        let p3 = if seg + 2 >= n { pts[n - 1] } else { pts[seg + 2] };

        let x = catmull_rom_1d(p0.x, p1.x, p2.x, p3.x, t).max(2.0);
        let y = catmull_rom_1d(p0.y, p1.y, p2.y, p3.y, t).max(0.0);
        out.push(Vec2::new(x, y));
    }
    out
}

fn catmull_rom_1d(p0: f32, p1: f32, p2: f32, p3: f32, t: f32) -> f32 {
    let t2 = t * t;
    let t3 = t2 * t;
    0.5 * ((2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_revolved_vessel_with_expected_bounds() {
        let profile = [30.0, 0.0, 50.0, 50.0, 35.0, 120.0];
        let mesh = build_vessel_mesh(&profile, 48, 32).expect("valid vessel");
        assert!(mesh.triangles.len() > 1000);
        assert!((mesh.bounds_mm[2] - 120.0).abs() < 0.5);
        assert!(!mesh.exceeds_build_volume());
    }
}
