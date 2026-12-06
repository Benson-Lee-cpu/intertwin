use crate::types::{Contour, SliceLayer, SlicePoint, SolidMesh};

const PREVIEW_PROFILE_VERTS: usize = 6;
const EXPORT_PROFILE_VERTS: usize = 4;
const VERTICAL_OVERLAP_MM: f32 = 0.002;

/// Builds watertight, outward-normal manifold bead geometry for Three.js volumetric preview.
/// Outer wall has a subtle beveled ridge to catch studio lighting like real extruded filament,
/// while the inner wall extends inward by `wall_thickness_mm` to form a solid structural core.
pub fn solidify_layers(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    wall_thickness_mm: f32,
    color_a: bool,
    hidden_seam_mm: f32,
) -> SolidMesh {
    let mut positions = Vec::new();
    let mut normals = Vec::new();
    let mut indices = Vec::new();
    let seam_tuck = hidden_seam_mm.clamp(0.0, 0.5);
    let wall = wall_thickness_mm.clamp(0.6, 5.0);

    for layer in layers.iter().filter(|l| l.is_color_a == color_a) {
        for contour in &layer.contours {
            append_preview_bead(
                contour,
                layer.index,
                layer_height_mm,
                wall,
                seam_tuck,
                &mut positions,
                &mut normals,
                &mut indices,
            );
        }
    }

    SolidMesh {
        positions,
        normals,
        indices,
    }
}

/// Builds slicer-proof, watertight 2-manifold rectangular-slab geometry for `.3mf` export.
/// - Flat vertical walls keep horizontal thickness constant (`wall_thickness_mm`) at every Z slice,
///   preventing Bambu Studio / OrcaSlicer from dropping thin bevel pinches as empty layers.
/// - Slight vertical overlap (`±0.002 mm`) eliminates floating-point air gaps between odd/even layers.
/// - Layer 0 bottom is clamped strictly to `Z = 0.0` so the model sits flush on the build plate.
pub fn solidify_for_3mf(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    wall_thickness_mm: f32,
    color_a: bool,
    hidden_seam_mm: f32,
) -> SolidMesh {
    let mut positions = Vec::new();
    let mut normals = Vec::new();
    let mut indices = Vec::new();
    let seam_tuck = hidden_seam_mm.clamp(0.0, 0.5);
    let wall = wall_thickness_mm.clamp(0.6, 5.0);

    for layer in layers.iter().filter(|l| l.is_color_a == color_a) {
        for contour in &layer.contours {
            append_rectangular_slab(
                contour,
                layer.index,
                layer_height_mm,
                wall,
                seam_tuck,
                &mut positions,
                &mut normals,
                &mut indices,
            );
        }
    }

    SolidMesh {
        positions,
        normals,
        indices,
    }
}

/// Finds the rear-most point (`max y`, closest to back of X2D build plate) on a closed
/// contour so the inward hidden-seam notch aligns cleanly at the back of the vessel.
fn find_rear_seam_index(points: &[SlicePoint]) -> usize {
    points
        .iter()
        .enumerate()
        .max_by(|(_, a), (_, b)| a.y.total_cmp(&b.y))
        .map(|(idx, _)| idx)
        .unwrap_or(0)
}

#[allow(clippy::too_many_arguments)]
fn append_preview_bead(
    contour: &Contour,
    layer_index: usize,
    layer_height_mm: f32,
    wall_thickness_mm: f32,
    seam_tuck_mm: f32,
    positions: &mut Vec<f32>,
    normals: &mut Vec<f32>,
    indices: &mut Vec<u32>,
) {
    let n = contour.points.len();
    if n < 2 {
        return;
    }

    let hh = 0.5 * layer_height_mm;
    let base_vertex = (positions.len() / 3) as u32;
    let seam_idx = if contour.closed && seam_tuck_mm > 1e-4 {
        Some(find_rear_seam_index(&contour.points))
    } else {
        None
    };

    // CCW in (N_outward, Z_up): outer-mid -> top-outer -> top-inner -> inner-mid -> bot-inner -> bot-outer
    let profile_normals: [(f32, f32); PREVIEW_PROFILE_VERTS] = [
        (1.0, 0.0),
        (0.5, 0.866_025_4),
        (-0.5, 0.866_025_4),
        (-1.0, 0.0),
        (-0.5, -0.866_025_4),
        (0.5, -0.866_025_4),
    ];

    for (i, pt) in contour.points.iter().enumerate() {
        let inward = if seam_idx == Some(i) {
            -seam_tuck_mm
        } else {
            0.0
        };
        let cx = pt.x + pt.nx * inward;
        let cy = pt.y + pt.ny * inward;

        let outer = 0.5 * pt.width_mm.max(0.2);
        let inner = outer - wall_thickness_mm;
        let bevel = (pt.width_mm * 0.22).min(wall_thickness_mm * 0.25);

        let z_bot = if layer_index == 0 {
            0.0
        } else {
            (pt.z - hh).max(0.0)
        };
        let z_top = pt.z + hh;
        let z_mid = 0.5 * (z_bot + z_top);

        let offsets: [(f32, f32); PREVIEW_PROFILE_VERTS] = [
            (outer, z_mid),
            (outer - bevel, z_top),
            (inner + bevel, z_top),
            (inner, z_mid),
            (inner + bevel, z_bot),
            (outer - bevel, z_bot),
        ];

        for k in 0..PREVIEW_PROFILE_VERTS {
            let (dn, z_val) = offsets[k];
            positions.extend_from_slice(&[cx + pt.nx * dn, cy + pt.ny * dn, z_val]);

            let (nn, nz) = profile_normals[k];
            normals.extend_from_slice(&[pt.nx * nn, pt.ny * nn, nz]);
        }
    }

    stitch_ring_strip(base_vertex, n, PREVIEW_PROFILE_VERTS, contour.closed, indices);
}

#[allow(clippy::too_many_arguments)]
fn append_rectangular_slab(
    contour: &Contour,
    layer_index: usize,
    layer_height_mm: f32,
    wall_thickness_mm: f32,
    seam_tuck_mm: f32,
    positions: &mut Vec<f32>,
    normals: &mut Vec<f32>,
    indices: &mut Vec<u32>,
) {
    let n = contour.points.len();
    if n < 2 {
        return;
    }

    let hh = 0.5 * layer_height_mm;
    let base_vertex = (positions.len() / 3) as u32;
    let seam_idx = if contour.closed && seam_tuck_mm > 1e-4 {
        Some(find_rear_seam_index(&contour.points))
    } else {
        None
    };

    // CCW in (N_outward, Z_up): outer-bot -> outer-top -> inner-top -> inner-bot
    let profile_normals: [(f32, f32); EXPORT_PROFILE_VERTS] = [
        (0.707_106_8, -0.707_106_8),
        (0.707_106_8, 0.707_106_8),
        (-0.707_106_8, 0.707_106_8),
        (-0.707_106_8, -0.707_106_8),
    ];

    for (i, pt) in contour.points.iter().enumerate() {
        let inward = if seam_idx == Some(i) {
            -seam_tuck_mm
        } else {
            0.0
        };
        let cx = pt.x + pt.nx * inward;
        let cy = pt.y + pt.ny * inward;

        let outer = 0.5 * pt.width_mm.max(0.2);
        let inner = outer - wall_thickness_mm;

        let z_bot = if layer_index == 0 {
            0.0
        } else {
            (pt.z - hh - VERTICAL_OVERLAP_MM).max(0.0)
        };
        let z_top = pt.z + hh + VERTICAL_OVERLAP_MM;

        let offsets: [(f32, f32); EXPORT_PROFILE_VERTS] = [
            (outer, z_bot),
            (outer, z_top),
            (inner, z_top),
            (inner, z_bot),
        ];

        for k in 0..EXPORT_PROFILE_VERTS {
            let (dn, z_val) = offsets[k];
            positions.extend_from_slice(&[cx + pt.nx * dn, cy + pt.ny * dn, z_val]);

            let (nn, nz) = profile_normals[k];
            normals.extend_from_slice(&[pt.nx * nn, pt.ny * nn, nz]);
        }
    }

    stitch_ring_strip(base_vertex, n, EXPORT_PROFILE_VERTS, contour.closed, indices);
}

fn stitch_ring_strip(
    base_vertex: u32,
    ring_count: usize,
    profile_verts: usize,
    closed: bool,
    indices: &mut Vec<u32>,
) {
    let seg_count = if closed { ring_count } else { ring_count - 1 };
    for i in 0..seg_count {
        let next_i = (i + 1) % ring_count;
        let ring_a = base_vertex + (i * profile_verts) as u32;
        let ring_b = base_vertex + (next_i * profile_verts) as u32;

        for k in 0..profile_verts {
            let k_next = (k + 1) % profile_verts;
            let a0 = ring_a + k as u32;
            let a1 = ring_a + k_next as u32;
            let b0 = ring_b + k as u32;
            let b1 = ring_b + k_next as u32;

            indices.extend_from_slice(&[a0, b0, b1, a0, b1, a1]);
        }
    }

    if !closed {
        let start_ring = base_vertex;
        for k in 1..(profile_verts - 1) {
            indices.extend_from_slice(&[
                start_ring,
                start_ring + k as u32,
                start_ring + (k + 1) as u32,
            ]);
        }

        let end_ring = base_vertex + ((ring_count - 1) * profile_verts) as u32;
        for k in 1..(profile_verts - 1) {
            indices.extend_from_slice(&[
                end_ring,
                end_ring + (k + 1) as u32,
                end_ring + k as u32,
            ]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::vessel::build_vessel_mesh;
    use std::collections::HashMap;

    fn assert_strict_2_manifold(solid: &SolidMesh) {
        assert!(!solid.indices.is_empty());
        assert_eq!(solid.indices.len() % 3, 0);

        let mut directed_edges: HashMap<(u32, u32), usize> = HashMap::new();
        for tri in solid.indices.chunks_exact(3) {
            for &(u, v) in &[(tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])] {
                *directed_edges.entry((u, v)).or_insert(0) += 1;
            }
        }

        for (&(u, v), &count) in &directed_edges {
            assert_eq!(count, 1, "duplicate directed edge ({u}, {v})");
            assert_eq!(
                directed_edges.get(&(v, u)).copied().unwrap_or(0),
                1,
                "boundary or non-manifold edge ({u}, {v})"
            );
        }
    }

    #[test]
    fn preview_and_3mf_solidified_meshes_are_strictly_watertight_manifold() {
        let profile = [35.0, 0.0, 35.0, 4.0];
        let mesh = build_vessel_mesh(&profile, 36, 4).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.4, 4.0, 0.4).expect("slice ok");

        let preview_a = solidify_layers(&layers, 0.4, 1.2, true, 0.20);
        let export_a = solidify_for_3mf(&layers, 0.4, 1.2, true, 0.20);
        let export_b = solidify_for_3mf(&layers, 0.4, 1.2, false, 0.20);

        assert_strict_2_manifold(&preview_a);
        assert_strict_2_manifold(&export_a);
        assert_strict_2_manifold(&export_b);

        // Layer 0 bottom must touch Z = 0.0 cleanly for bed adhesion.
        let min_z = export_a
            .positions
            .chunks_exact(3)
            .map(|v| v[2])
            .fold(f32::INFINITY, f32::min);
        assert!(min_z.abs() < 1e-5, "expected min_z == 0.0, got {min_z}");
    }
}
