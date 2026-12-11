use crate::types::{Contour, SliceLayer, SlicePoint, SolidMesh};

const PREVIEW_PROFILE_VERTS: usize = 6;
const EXPORT_PROFILE_VERTS: usize = 4;
const VERTICAL_OVERLAP_MM: f32 = 0.002;
const SLOPE_AZIMUTH_BINS: usize = 128;

fn build_layer_radial_bins(layers: &[SliceLayer]) -> Vec<(f32, [f32; SLOPE_AZIMUTH_BINS])> {
    let mut out = Vec::with_capacity(layers.len());
    for layer in layers {
        let mut sums = [0.0f32; SLOPE_AZIMUTH_BINS];
        let mut counts = [0u16; SLOPE_AZIMUTH_BINS];
        let mut sum_all = 0.0f32;
        let mut cnt_all = 0u32;

        for contour in &layer.contours {
            for pt in &contour.points {
                let r = pt.x.hypot(pt.y);
                let th = pt.y.atan2(pt.x).rem_euclid(std::f32::consts::TAU);
                let bin = ((th / std::f32::consts::TAU) * SLOPE_AZIMUTH_BINS as f32).floor()
                    as usize
                    % SLOPE_AZIMUTH_BINS;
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
        let mut bins = [fallback_r; SLOPE_AZIMUTH_BINS];
        for b in 0..SLOPE_AZIMUTH_BINS {
            if counts[b] > 0 {
                bins[b] = sums[b] / counts[b] as f32;
            }
        }
        out.push((layer.z_mm, bins));
    }
    out
}

fn vertical_slope_secant(
    layer_pos: usize,
    theta: f32,
    radial_table: &[(f32, [f32; SLOPE_AZIMUTH_BINS])],
) -> f32 {
    if radial_table.len() < 2 {
        return 1.0;
    }
    let bin = ((theta.rem_euclid(std::f32::consts::TAU) / std::f32::consts::TAU)
        * SLOPE_AZIMUTH_BINS as f32)
        .floor() as usize
        % SLOPE_AZIMUTH_BINS;
    let i0 = layer_pos.saturating_sub(2);
    let i1 = (layer_pos + 2).min(radial_table.len() - 1);
    if i1 <= i0 {
        return 1.0;
    }
    let dz = (radial_table[i1].0 - radial_table[i0].0).abs();
    if dz < 1e-4 {
        return 1.0;
    }
    let dr = (radial_table[i1].1[bin] - radial_table[i0].1[bin]).abs();
    let tan_alpha = dr / dz;
    // cos(alpha) = 1 / sqrt(1 + tan^2(alpha)); d_eff = d / max(cos(alpha), 0.35)
    let cos_alpha = (1.0 / (1.0 + tan_alpha * tan_alpha).sqrt()).max(0.35);
    1.0 / cos_alpha
}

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
    solidify_layers_with_seg_map(
        layers,
        layer_height_mm,
        wall_thickness_mm,
        color_a,
        hidden_seam_mm,
        None,
    )
}

/// Same as `solidify_layers`, additionally tagging each vertex with its layer index and
/// `ToolpathIR` segment index (when `seg_map` is supplied) for Speed/Slowdown coloring & Layer Scrubber.
pub fn solidify_layers_with_seg_map(
    layers: &[SliceLayer],
    layer_height_mm: f32,
    wall_thickness_mm: f32,
    color_a: bool,
    hidden_seam_mm: f32,
    seg_map: Option<&[Vec<Vec<u32>>]>,
) -> SolidMesh {
    let mut positions = Vec::new();
    let mut normals = Vec::new();
    let mut optical_thickness = Vec::new();
    let mut vertex_layers = Vec::new();
    let mut vertex_seg_indices = Vec::new();
    let mut indices = Vec::new();
    let seam_tuck = hidden_seam_mm.clamp(0.0, 0.5);
    let wall = wall_thickness_mm.clamp(0.6, 5.0);
    let radial_table = build_layer_radial_bins(layers);

    for (layer_pos, layer) in layers.iter().enumerate() {
        if layer.is_color_a != color_a {
            continue;
        }
        for (contour_pos, contour) in layer.contours.iter().enumerate() {
            let contour_seg_map = seg_map
                .and_then(|m| m.get(layer_pos))
                .and_then(|lc| lc.get(contour_pos))
                .map(Vec::as_slice);
            append_preview_bead(
                contour,
                layer.index,
                layer_pos,
                &radial_table,
                layer_height_mm,
                wall,
                seam_tuck,
                contour_seg_map,
                &mut positions,
                &mut normals,
                &mut optical_thickness,
                &mut vertex_layers,
                &mut vertex_seg_indices,
                &mut indices,
            );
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

    let vert_count = positions.len() / 3;
    SolidMesh {
        positions,
        normals,
        indices,
        optical_thickness: vec![wall; vert_count],
        ..SolidMesh::default()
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
    layer_pos: usize,
    radial_table: &[(f32, [f32; SLOPE_AZIMUTH_BINS])],
    layer_height_mm: f32,
    wall_thickness_mm: f32,
    seam_tuck_mm: f32,
    contour_seg_map: Option<&[u32]>,
    positions: &mut Vec<f32>,
    normals: &mut Vec<f32>,
    optical_thickness: &mut Vec<f32>,
    vertex_layers: &mut Vec<u32>,
    vertex_seg_indices: &mut Vec<u32>,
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

        let theta = cy.atan2(cx);
        let slope_sec = vertical_slope_secant(layer_pos, theta, radial_table);
        let base_d = (wall_thickness_mm
            + pt.extra_depth_mm
            + (pt.width_mm - 0.4).max(0.0) * 0.65)
            .max(0.32);
        let d_eff = (base_d * slope_sec).clamp(0.32, 14.0);

        let seg_idx = contour_seg_map
            .and_then(|m| m.get(i).copied())
            .unwrap_or(u32::MAX);

        for k in 0..PREVIEW_PROFILE_VERTS {
            let (dn, z_val) = offsets[k];
            positions.extend_from_slice(&[cx + pt.nx * dn, cy + pt.ny * dn, z_val]);

            let (nn, nz) = profile_normals[k];
            normals.extend_from_slice(&[pt.nx * nn, pt.ny * nn, nz]);
            optical_thickness.push(d_eff);
            vertex_layers.push(layer_pos as u32);
            vertex_seg_indices.push(seg_idx);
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
