use crate::error::StudioError;
use crate::types::{Contour, SliceLayer, SlicePoint, Triangle, TriangleMesh, Vec2};
use std::collections::HashMap;

/// Slices a triangle mesh horizontally from bottom to top, stitches closed contours,
/// normalizes winding to CCW, and resamples each contour at uniform arc-length spacing.
pub fn slice_mesh_horizontal(
    mesh: &TriangleMesh,
    layer_height_mm: f32,
    resample_spacing_mm: f32,
    default_line_width_mm: f32,
) -> Result<Vec<SliceLayer>, StudioError> {
    if !layer_height_mm.is_finite() || !(0.08..=5.0).contains(&layer_height_mm) {
        return Err(StudioError::InvalidParameter {
            name: "layer_height_mm",
            reason: "must be within [0.08, 5.0]".to_string(),
        });
    }
    if !resample_spacing_mm.is_finite() || !(0.2..=20.0).contains(&resample_spacing_mm) {
        return Err(StudioError::InvalidParameter {
            name: "resample_spacing_mm",
            reason: "must be within [0.2, 20.0]".to_string(),
        });
    }

    let max_z = mesh.bounds_mm[2];
    if max_z <= layer_height_mm * 0.5 {
        return Ok(Vec::new());
    }

    let num_layers = (max_z / layer_height_mm).floor() as usize;
    let mut layers = Vec::with_capacity(num_layers);

    for layer_idx in 0..num_layers {
        // Half-layer Z offset avoids landing directly on horizontal mesh seams/vertices.
        let z = (layer_idx as f32 + 0.5) * layer_height_mm;
        if z >= max_z {
            break;
        }

        let segments = intersect_mesh_at_z(&mesh.triangles, z);
        if segments.is_empty() {
            continue;
        }

        let raw_loops = stitch_segments(&segments);
        let contours: Vec<Contour> = raw_loops
            .into_iter()
            .filter_map(|(mut poly, closed)| {
                if poly.len() < 3 {
                    return None;
                }
                if closed && signed_area(&poly) < 0.0 {
                    poly.reverse();
                }
                let resampled = resample_polyline(&poly, closed, resample_spacing_mm);
                if resampled.len() < 3 {
                    return None;
                }
                let points = attach_outward_normals(
                    &resampled,
                    closed,
                    z,
                    default_line_width_mm,
                );
                Some(Contour { points, closed })
            })
            .collect();

        if !contours.is_empty() {
            layers.push(SliceLayer {
                index: layer_idx,
                z_mm: z,
                is_color_a: layer_idx % 2 == 0,
                contours,
            });
        }
    }

    Ok(layers)
}

fn intersect_mesh_at_z(triangles: &[Triangle], z: f32) -> Vec<(Vec2, Vec2)> {
    let mut segments = Vec::new();
    for tri in triangles {
        let verts = [tri.v0, tri.v1, tri.v2];
        let mut hits = [Vec2::new(0.0, 0.0); 3];
        let mut hit_count = 0usize;

        for e in 0..3 {
            let a = verts[e];
            let b = verts[(e + 1) % 3];
            let a_below = a.z < z;
            let b_below = b.z < z;
            if a_below != b_below {
                let dz = b.z - a.z;
                if dz.abs() > 1e-9 {
                    let t = (z - a.z) / dz;
                    hits[hit_count] = Vec2::new(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
                    hit_count += 1;
                }
            }
        }

        if hit_count == 2 && hits[0].dist(hits[1]) > 1e-5 {
            segments.push((hits[0], hits[1]));
        }
    }
    segments
}

const STITCH_TOL_MM: f32 = 0.05;

/// Spatial hash cell of width `STITCH_TOL_MM` so searching the 3x3 neighborhood is
/// guaranteed to find every endpoint within `STITCH_TOL_MM` without rounding-boundary misses.
fn grid_cell(p: Vec2) -> (i64, i64) {
    (
        (p.x / STITCH_TOL_MM).floor() as i64,
        (p.y / STITCH_TOL_MM).floor() as i64,
    )
}

fn find_next_segment(
    tail: Vec2,
    segments: &[(Vec2, Vec2)],
    adj: &HashMap<(i64, i64), Vec<(usize, bool)>>,
    used: &[bool],
) -> Option<(usize, bool)> {
    let (cx, cy) = grid_cell(tail);
    let mut best: Option<(usize, bool, f32)> = None;
    for dx in -1..=1 {
        for dy in -1..=1 {
            if let Some(list) = adj.get(&(cx + dx, cy + dy)) {
                for &(idx, from_a) in list {
                    if used[idx] {
                        continue;
                    }
                    let ep = if from_a { segments[idx].0 } else { segments[idx].1 };
                    let d = tail.dist(ep);
                    if d <= STITCH_TOL_MM && best.map(|b| d < b.2).unwrap_or(true) {
                        best = Some((idx, from_a, d));
                    }
                }
            }
        }
    }
    best.map(|(idx, from_a, _)| (idx, from_a))
}

fn stitch_segments(segments: &[(Vec2, Vec2)]) -> Vec<(Vec<Vec2>, bool)> {
    let n = segments.len();
    let mut adj: HashMap<(i64, i64), Vec<(usize, bool)>> = HashMap::with_capacity(n * 2);

    for (idx, &(a, b)) in segments.iter().enumerate() {
        adj.entry(grid_cell(a)).or_default().push((idx, true));
        adj.entry(grid_cell(b)).or_default().push((idx, false));
    }

    let mut used = vec![false; n];
    let mut loops = Vec::new();

    for start in 0..n {
        if used[start] {
            continue;
        }
        used[start] = true;
        let (a, b) = segments[start];
        let mut chain = vec![a, b];

        // Extend forward from chain tail using 3x3 neighborhood tolerance.
        while let Some((idx, from_a)) = find_next_segment(
            *chain.last().expect("chain non-empty"),
            segments,
            &adj,
            &used,
        ) {
            used[idx] = true;
            let (sa, sb) = segments[idx];
            chain.push(if from_a { sb } else { sa });
        }

        // Extend backward from chain head if not yet closed.
        if chain.first().expect("head").dist(*chain.last().expect("tail")) > STITCH_TOL_MM {
            chain.reverse();
            while let Some((idx, from_a)) = find_next_segment(
                *chain.last().expect("chain non-empty"),
                segments,
                &adj,
                &used,
            ) {
                used[idx] = true;
                let (sa, sb) = segments[idx];
                chain.push(if from_a { sb } else { sa });
            }
        }

        let closed = chain.len() >= 3
            && chain.first().expect("head").dist(*chain.last().expect("tail")) <= 0.1;
        if closed {
            chain.pop();
        }
        loops.push((chain, closed));
    }

    loops
}

fn signed_area(poly: &[Vec2]) -> f32 {
    let n = poly.len();
    let mut area2 = 0.0f32;
    for i in 0..n {
        let a = poly[i];
        let b = poly[(i + 1) % n];
        area2 += a.x * b.y - b.x * a.y;
    }
    0.5 * area2
}

fn resample_polyline(pts: &[Vec2], closed: bool, spacing_mm: f32) -> Vec<Vec2> {
    let n = pts.len();
    if n < 2 {
        return pts.to_vec();
    }

    let edge_count = if closed { n } else { n - 1 };
    let mut cum_len = Vec::with_capacity(edge_count + 1);
    cum_len.push(0.0f32);

    let mut total_len = 0.0f32;
    for i in 0..edge_count {
        let a = pts[i];
        let b = pts[(i + 1) % n];
        total_len += a.dist(b);
        cum_len.push(total_len);
    }

    if total_len < 1e-4 {
        return pts.to_vec();
    }

    let sample_count = ((total_len / spacing_mm).round() as usize).max(if closed { 12 } else { 2 });
    let step = total_len / (sample_count as f32);
    let output_count = if closed { sample_count } else { sample_count + 1 };

    let mut out = Vec::with_capacity(output_count);
    let mut edge_idx = 0usize;

    for s in 0..output_count {
        let target_d = (s as f32) * step;
        while edge_idx + 1 < edge_count && cum_len[edge_idx + 1] < target_d {
            edge_idx += 1;
        }
        let d0 = cum_len[edge_idx];
        let d1 = cum_len[edge_idx + 1];
        let seg_len = (d1 - d0).max(1e-7);
        let t = ((target_d - d0) / seg_len).clamp(0.0, 1.0);

        let a = pts[edge_idx];
        let b = pts[(edge_idx + 1) % n];
        out.push(a.lerp(b, t));
    }

    out
}

/// Computes outward horizontal unit normals assuming CCW winding: tangent (tx, ty) -> normal (ty, -tx).
fn attach_outward_normals(
    pts: &[Vec2],
    closed: bool,
    z_mm: f32,
    width_mm: f32,
) -> Vec<SlicePoint> {
    let n = pts.len();
    (0..n)
        .map(|i| {
            let prev = if i == 0 {
                if closed { pts[n - 1] } else { pts[0] }
            } else {
                pts[i - 1]
            };
            let next = if i + 1 == n {
                if closed { pts[0] } else { pts[n - 1] }
            } else {
                pts[i + 1]
            };
            let tx = next.x - prev.x;
            let ty = next.y - prev.y;
            let len = tx.hypot(ty);
            let (nx, ny) = if len > 1e-6 {
                (ty / len, -tx / len)
            } else {
                (1.0, 0.0)
            };
            SlicePoint {
                x: pts[i].x,
                y: pts[i].y,
                z: z_mm,
                nx,
                ny,
                width_mm,
                extra_depth_mm: 0.0,
            }
        })
        .collect()
}

/// Packs all contours for either Color A (odd) or Color B (even) into a flat
/// Three.js `LineSegments` buffer `[x1, y1, z1, x2, y2, z2, ...]`.
pub fn pack_slice_line_segments(layers: &[SliceLayer], color_a: bool) -> Vec<f32> {
    let mut out = Vec::new();
    for layer in layers.iter().filter(|l| l.is_color_a == color_a) {
        for contour in &layer.contours {
            let n = contour.points.len();
            if n < 2 {
                continue;
            }
            let edge_count = if contour.closed { n } else { n - 1 };
            for i in 0..edge_count {
                let a = contour.points[i];
                let b = contour.points[(i + 1) % n];
                out.extend_from_slice(&[a.x, a.y, a.z, b.x, b.y, b.z]);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn slices_cylinder_vessel_into_uniform_ccw_contours() {
        let profile = [40.0, 0.0, 40.0, 20.0];
        let mesh = build_vessel_mesh(&profile, 64, 16).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 1.0, 2.0, 0.4).expect("slice succeeds");

        assert_eq!(layers.len(), 20);
        // Perimeter of R=40mm circle is ~251.3mm -> at 2.0mm spacing ~126 points per contour.
        let first_pts = &layers[0].contours[0].points;
        assert!(layers[0].contours[0].closed);
        assert!((118..=134).contains(&first_pts.len()));
        // Verify outward normal points radially outward (dot(pos, normal) > 0).
        for p in first_pts {
            let radial_dot = p.x * p.nx + p.y * p.ny;
            assert!(radial_dot > 0.0, "normal should point outward");
        }
    }

    #[test]
    fn organic_torso_slices_100_percent_closed_loops_with_zero_cracks() {
        let organic_torso = [34.0, 0.0, 54.0, 48.0, 44.0, 102.0, 30.0, 142.0, 38.0, 168.0];
        let mesh = build_vessel_mesh(&organic_torso, 72, 48).expect("valid organic torso");
        let layers = slice_mesh_horizontal(&mesh, 0.20, 1.8, 0.4).expect("slice ok");
        assert!(layers.len() > 800);
        for layer in &layers {
            assert_eq!(
                layer.contours.len(),
                1,
                "layer {} (z={}) split into {} contours",
                layer.index,
                layer.z_mm,
                layer.contours.len()
            );
            assert!(
                layer.contours[0].closed,
                "layer {} (z={}) failed to close loop",
                layer.index,
                layer.z_mm
            );
            assert!(layer.contours[0].points.len() >= 24);
        }
    }
}
