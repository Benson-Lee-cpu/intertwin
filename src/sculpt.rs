use crate::types::{ClayProxyMesh, Contour, SliceLayer, SlicePoint, Vec3};
use std::borrow::Cow;

const PROXY_MAX_LAYERS: usize = 72;
pub const PROXY_RING_PTS: usize = 96;
pub const CAGE_RINGS: usize = 4;
pub const CAGE_POINTS: usize = 8;
pub const CAGE_TOTAL_POINTS: usize = CAGE_RINGS * CAGE_POINTS;

/// Phase C: Lightweight 4-ring × 8-point global cylindrical lattice cage deformation.
/// Coexists non-destructively with interactive 3D Clay Brushes (`stamps` apply cleanly on top).
#[derive(Debug, Clone, Copy)]
pub struct CageParams {
    pub enabled: bool,
    /// `0.0` = crisp linear facet interpolation, `1.0` = silky Catmull-Rom cubic interpolation.
    pub edge_smoothness: f32,
    /// Flat row-major `[ring * 8 + pt]` radial offsets in mm (`-30.0..=30.0`).
    pub offsets_mm: [f32; CAGE_TOTAL_POINTS],
}

impl Default for CageParams {
    fn default() -> Self {
        Self {
            enabled: false,
            edge_smoothness: 0.75,
            offsets_mm: [0.0; CAGE_TOTAL_POINTS],
        }
    }
}

impl CageParams {
    pub fn is_active(&self) -> bool {
        self.enabled && self.offsets_mm.iter().any(|&v| v.abs() > 1e-4)
    }

    fn catmull_rom(p0: f32, p1: f32, p2: f32, p3: f32, t: f32) -> f32 {
        let t2 = t * t;
        let t3 = t2 * t;
        0.5 * ((2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)
    }

    fn sample_ring(&self, ring: usize, theta: f32, smooth: f32) -> f32 {
        let base = ring.min(CAGE_RINGS - 1) * CAGE_POINTS;
        let tau = std::f32::consts::TAU;
        let pos = (theta.rem_euclid(tau) / tau) * (CAGE_POINTS as f32);
        let i1 = (pos.floor() as usize) % CAGE_POINTS;
        let t = (pos - pos.floor()).clamp(0.0, 1.0);
        let i0 = (i1 + CAGE_POINTS - 1) % CAGE_POINTS;
        let i2 = (i1 + 1) % CAGE_POINTS;
        let i3 = (i1 + 2) % CAGE_POINTS;

        let v0 = self.offsets_mm[base + i0];
        let v1 = self.offsets_mm[base + i1];
        let v2 = self.offsets_mm[base + i2];
        let v3 = self.offsets_mm[base + i3];

        let lin = v1 + (v2 - v1) * t;
        let cub = Self::catmull_rom(v0, v1, v2, v3, t);
        lin * (1.0 - smooth) + cub * smooth
    }

    /// Evaluates smooth radial offset (mm) at azimuth `theta` and normalized height `u ∈ [0, 1]`.
    pub fn eval_offset(&self, theta: f32, u: f32) -> f32 {
        if !self.enabled {
            return 0.0;
        }
        let smooth = self.edge_smoothness.clamp(0.0, 1.0);
        let ring_vals = [
            self.sample_ring(0, theta, smooth),
            self.sample_ring(1, theta, smooth),
            self.sample_ring(2, theta, smooth),
            self.sample_ring(3, theta, smooth),
        ];

        let uc = u.clamp(0.0, 1.0) * ((CAGE_RINGS - 1) as f32);
        let seg = (uc.floor() as usize).min(CAGE_RINGS - 2);
        let t = (uc - seg as f32).clamp(0.0, 1.0);

        let r0 = ring_vals[seg.saturating_sub(1)];
        let r1 = ring_vals[seg];
        let r2 = ring_vals[seg + 1];
        let r3 = ring_vals[(seg + 2).min(CAGE_RINGS - 1)];

        let lin = r1 + (r2 - r1) * t;
        let cub = Self::catmull_rom(r0, r1, r2, r3, t);
        (lin * (1.0 - smooth) + cub * smooth).clamp(-35.0, 35.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrushMode {
    PushOut,
    PullIn,
    WidenBead,
    Smooth,
}

impl BrushMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::PullIn,
            2 => Self::WidenBead,
            3 => Self::Smooth,
            _ => Self::PushOut,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct BrushStamp {
    pub cx: f32,
    pub cy: f32,
    pub cz: f32,
    pub radius_mm: f32,
    pub strength_mm: f32,
    pub mode: BrushMode,
}

#[derive(Debug, Clone, Copy)]
pub struct SculptParams {
    /// Non-planar Z wave amplitude (mm). Layer 0 stays flat at Z = 0 for bed adhesion.
    pub non_planar_amp_mm: f32,
    /// Integer angular wave frequency around 360° (0 = disabled).
    pub non_planar_freq: u32,
    /// Vertical phase twist for non-planar wave.
    pub non_planar_twist: f32,
    /// Pattern selection: select every N-th point along contour.
    pub every_n_points: u32,
    /// Pattern selection: select every M-th layer (1 = every layer).
    pub every_n_layers: u32,
    /// Spiral index shift per layer for diagonal fluting / ribbing.
    pub pattern_spiral_shift: i32,
    /// Radial push/pull (mm) applied to pattern-selected points.
    pub pattern_push_mm: f32,
    /// Extra bead width (mm) added to pattern-selected points (variable bead width).
    pub pattern_width_boost_mm: f32,
}

impl Default for SculptParams {
    fn default() -> Self {
        Self {
            non_planar_amp_mm: 0.0,
            non_planar_freq: 6,
            non_planar_twist: 0.0,
            every_n_points: 4,
            every_n_layers: 1,
            pattern_spiral_shift: 0,
            pattern_push_mm: 0.0,
            pattern_width_boost_mm: 0.0,
        }
    }
}

/// Applies Clay Studio Pro style toolpath sculpting (Non-Planar Z wave, Pattern Selection
/// radial ribs + variable bead width, and 3D interactive Brush stamps) non-destructively.
#[allow(dead_code)]
pub fn apply_sculpt_modifiers(
    base_layers: &[SliceLayer],
    bounds_mm: [f32; 3],
    layer_height_mm: f32,
    params: SculptParams,
    stamps: &[BrushStamp],
) -> Vec<SliceLayer> {
    apply_sculpt_modifiers_with_cage(
        base_layers,
        bounds_mm,
        layer_height_mm,
        params,
        &CageParams::default(),
        stamps,
    )
}

/// Phase C unified sculpt pipeline: `Cage Lattice` -> `Non-Planar Z Wave` -> `Pattern Selection` -> `3D Brush Stamps`.
pub fn apply_sculpt_modifiers_with_cage(
    base_layers: &[SliceLayer],
    bounds_mm: [f32; 3],
    layer_height_mm: f32,
    params: SculptParams,
    cage: &CageParams,
    stamps: &[BrushStamp],
) -> Vec<SliceLayer> {
    let max_z = bounds_mm[2].max(1e-3);
    let min_safe_z = 0.5 * layer_height_mm;
    let n_pts = params.every_n_points.max(1) as usize;
    let n_layers = params.every_n_layers.max(1) as usize;
    let has_cage = cage.is_active();
    let has_pattern =
        params.pattern_push_mm.abs() > 1e-4 || params.pattern_width_boost_mm.abs() > 1e-4;
    let has_non_planar = params.non_planar_amp_mm.abs() > 1e-4 && params.non_planar_freq > 0;

    base_layers
        .iter()
        .map(|layer| {
            let u_norm = (layer.z_mm / max_z).clamp(0.0, 1.0);
            let height_ramp = if layer.index == 0 {
                0.0
            } else {
                u_norm.powf(0.75)
            };
            let layer_selected = layer.index % n_layers == 0;

            let contours = layer
                .contours
                .iter()
                .map(|contour| {
                    let mut points: Vec<SlicePoint> = contour
                        .points
                        .iter()
                        .enumerate()
                        .map(|(pt_idx, pt)| {
                            let mut cur = *pt;

                            // 0. Global 4×8 Lattice Cage deformation (radial, safe minimum radius clamp)
                            if has_cage {
                                let r_cur = cur.x.hypot(cur.y);
                                if r_cur > 1e-4 {
                                    let theta = cur.y.atan2(cur.x);
                                    let dr = cage.eval_offset(theta, u_norm);
                                    let r_new = (r_cur + dr).max(6.0);
                                    let scale = r_new / r_cur;
                                    cur.x *= scale;
                                    cur.y *= scale;
                                }
                            }

                            // 1. Non-planar Z wave
                            if has_non_planar && height_ramp > 0.0 {
                                let angle = cur.y.atan2(cur.x);
                                let phase = angle * (params.non_planar_freq as f32)
                                    + layer.z_mm * params.non_planar_twist * 0.04;
                                let dz = params.non_planar_amp_mm * height_ramp * phase.sin();
                                cur.z = (cur.z + dz).max(min_safe_z);
                            }

                            // 2. Pattern selection (every N points / M layers + spiral shift)
                            if has_pattern && layer_selected {
                                let shifted = (pt_idx as i64
                                    + (layer.index as i64) * (params.pattern_spiral_shift as i64))
                                    .rem_euclid(n_pts as i64)
                                    as usize;
                                if shifted == 0 {
                                    cur.x += cur.nx * params.pattern_push_mm;
                                    cur.y += cur.ny * params.pattern_push_mm;
                                    cur.extra_depth_mm =
                                        (cur.extra_depth_mm + params.pattern_push_mm * 0.75)
                                            .clamp(-1.5, 16.0);
                                    cur.width_mm = (cur.width_mm + params.pattern_width_boost_mm)
                                        .clamp(0.2, 2.4);
                                }
                            }

                            // 3. Interactive 3D brush stamps
                            for stamp in stamps {
                                apply_stamp_to_point(&mut cur, pt, *stamp);
                            }

                            cur
                        })
                        .collect();

                    if has_cage || has_pattern || !stamps.is_empty() {
                        recompute_outward_normals(&mut points, contour.closed);
                    }

                    Contour {
                        points,
                        closed: contour.closed,
                    }
                })
                .collect();

            SliceLayer {
                index: layer.index,
                z_mm: layer.z_mm,
                is_color_a: layer.is_color_a,
                contours,
            }
        })
        .collect()
}

/// Applies a single brush stamp incrementally in-place to the lightweight proxy layers
/// so interactive dragging runs in < 1 ms without re-evaluating brush history.
pub fn apply_single_stamp_in_place(
    active_layers: &mut [SliceLayer],
    base_layers: &[SliceLayer],
    stamp: BrushStamp,
) {
    let r_sq = stamp.radius_mm * stamp.radius_mm;
    if r_sq <= 1e-6 {
        return;
    }

    for (layer, base_layer) in active_layers.iter_mut().zip(base_layers.iter()) {
        // Quick vertical bounding rejection per layer
        if (layer.z_mm - stamp.cz).abs() > stamp.radius_mm + 8.0 {
            continue;
        }
        for (contour, base_contour) in layer.contours.iter_mut().zip(base_layer.contours.iter()) {
            let mut touched = false;
            for (pt, base_pt) in contour.points.iter_mut().zip(base_contour.points.iter()) {
                if apply_stamp_to_point(pt, base_pt, stamp) {
                    touched = true;
                }
            }
            if touched {
                recompute_outward_normals(&mut contour.points, contour.closed);
            }
        }
    }
}

fn apply_stamp_to_point(pt: &mut SlicePoint, base_pt: &SlicePoint, stamp: BrushStamp) -> bool {
    let dx = pt.x - stamp.cx;
    let dy = pt.y - stamp.cy;
    let dz = pt.z - stamp.cz;
    let dist_sq = dx * dx + dy * dy + dz * dz;
    let r_sq = stamp.radius_mm * stamp.radius_mm;
    if dist_sq >= r_sq || r_sq <= 1e-6 {
        return false;
    }

    let t = 1.0 - dist_sq / r_sq;
    let falloff = t * t;
    match stamp.mode {
        BrushMode::PushOut => {
            let d = stamp.strength_mm * falloff;
            pt.x += base_pt.nx * d;
            pt.y += base_pt.ny * d;
        }
        BrushMode::PullIn => {
            let d = -stamp.strength_mm * falloff;
            pt.x += base_pt.nx * d;
            pt.y += base_pt.ny * d;
        }
        BrushMode::WidenBead => {
            pt.width_mm = (pt.width_mm + stamp.strength_mm * 0.35 * falloff).clamp(0.2, 2.4);
        }
        BrushMode::Smooth => {
            let alpha = (0.45 * falloff).clamp(0.0, 0.85);
            pt.x += (base_pt.x - pt.x) * alpha;
            pt.y += (base_pt.y - pt.y) * alpha;
            pt.z += (base_pt.z - pt.z) * alpha;
            pt.width_mm += (base_pt.width_mm - pt.width_mm) * alpha;
        }
    }
    true
}

/// Downsamples full `base_layers` into at most `PROXY_MAX_LAYERS` layers, each with a
/// uniform `PROXY_RING_PTS` angularly aligned primary contour for seamless clay skinning.
pub fn build_proxy_base_layers(base_layers: &[SliceLayer]) -> Vec<SliceLayer> {
    if base_layers.is_empty() {
        return Vec::new();
    }

    let total = base_layers.len();
    let sample_count = total.min(PROXY_MAX_LAYERS);
    let mut sampled_indices = Vec::with_capacity(sample_count);

    if sample_count == 1 {
        sampled_indices.push(0);
    } else {
        for i in 0..sample_count {
            let idx = (i * (total - 1)) / (sample_count - 1);
            if sampled_indices.last().copied() != Some(idx) {
                sampled_indices.push(idx);
            }
        }
    }

    sampled_indices
        .into_iter()
        .filter_map(|idx| {
            let layer = &base_layers[idx];
            // Pick the primary (longest) contour for smooth clay skinning.
            let primary = layer
                .contours
                .iter()
                .max_by_key(|c| c.points.len())?;
            if primary.points.len() < 3 {
                return None;
            }
            let uniform_pts = resample_contour_fixed(&primary.points, primary.closed, PROXY_RING_PTS);
            Some(SliceLayer {
                index: layer.index,
                z_mm: layer.z_mm,
                is_color_a: layer.is_color_a,
                contours: vec![Contour {
                    points: uniform_pts,
                    closed: primary.closed,
                }],
            })
        })
        .collect()
}

/// Resamples a contour to an exact fixed vertex count and rotates closed rings so vertex 0
/// starts near angle `-PI` (consistent vertical seam alignment across all proxy layers).
fn resample_contour_fixed(pts: &[SlicePoint], closed: bool, target_n: usize) -> Vec<SlicePoint> {
    let n = pts.len();
    let edge_count = if closed { n } else { n - 1 };

    let mut cum = Vec::with_capacity(edge_count + 1);
    cum.push(0.0f32);
    let mut total_len = 0.0f32;
    for i in 0..edge_count {
        let a = pts[i];
        let b = pts[(i + 1) % n];
        total_len += (b.x - a.x).hypot(b.y - a.y);
        cum.push(total_len);
    }

    if total_len < 1e-4 {
        return vec![pts[0]; target_n];
    }

    let step = total_len / (target_n as f32);
    let mut out = Vec::with_capacity(target_n);
    let mut edge_idx = 0usize;

    for s in 0..target_n {
        let target_d = (s as f32) * step;
        while edge_idx + 1 < edge_count && cum[edge_idx + 1] < target_d {
            edge_idx += 1;
        }
        let d0 = cum[edge_idx];
        let d1 = cum[edge_idx + 1];
        let t = ((target_d - d0) / (d1 - d0).max(1e-7)).clamp(0.0, 1.0);
        let a = pts[edge_idx];
        let b = pts[(edge_idx + 1) % n];

        out.push(SlicePoint {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: a.z + (b.z - a.z) * t,
            nx: a.nx + (b.nx - a.nx) * t,
            ny: a.ny + (b.ny - a.ny) * t,
            width_mm: a.width_mm + (b.width_mm - a.width_mm) * t,
            extra_depth_mm: a.extra_depth_mm + (b.extra_depth_mm - a.extra_depth_mm) * t,
        });
    }

    // Rotate closed rings to start at minimum angle so consecutive layers stitch without twisting.
    if closed {
        if let Some((start_idx, _)) = out
            .iter()
            .enumerate()
            .min_by(|(_, a), (_, b)| a.y.atan2(a.x).total_cmp(&b.y.atan2(b.x)))
        {
            out.rotate_left(start_idx);
        }
    }

    recompute_outward_normals(&mut out, closed);
    out
}

/// Skins the lightweight `proxy_layers` into a smooth matte clay 3D mesh (~10k triangles)
/// with per-vertex color highlighting any widened bead regions.
/// Defensively filters empty/degenerate contours and normalizes any mismatched ring vertex counts.
pub fn build_clay_proxy_mesh(
    proxy_layers: &[SliceLayer],
    base_nozzle_mm: f32,
) -> ClayProxyMesh {
    let valid_contours: Vec<&Contour> = proxy_layers
        .iter()
        .filter_map(|layer| {
            layer
                .contours
                .iter()
                .filter(|c| c.points.len() >= 3)
                .max_by_key(|c| c.points.len())
        })
        .collect();

    let rings = valid_contours.len();
    if rings < 2 {
        return ClayProxyMesh::default();
    }
    let segs = valid_contours[0].points.len();
    if segs < 3 {
        return ClayProxyMesh::default();
    }

    // Zero-copy fast path when every ring already has `segs` vertices; otherwise resample safely.
    let ring_pts: Vec<Cow<'_, [SlicePoint]>> = valid_contours
        .iter()
        .map(|c| {
            if c.points.len() == segs {
                Cow::Borrowed(c.points.as_slice())
            } else {
                Cow::Owned(resample_contour_fixed(&c.points, c.closed, segs))
            }
        })
        .collect();

    let vert_count = rings * segs;
    let mut positions = Vec::with_capacity(vert_count * 3);
    let mut normals = Vec::with_capacity(vert_count * 3);
    let mut colors = Vec::with_capacity(vert_count * 3);
    let mut indices = Vec::with_capacity((rings - 1) * segs * 6);

    // Base warm stoneware clay color (#c8c2b8) -> mint highlight (#58c78a) when widened
    let base_rgb = [0.78f32, 0.76, 0.72];
    let wide_rgb = [0.34f32, 0.78, 0.54];

    for r in 0..rings {
        let pts = &ring_pts[r];
        let prev_pts = &ring_pts[r.saturating_sub(1)];
        let next_pts = &ring_pts[(r + 1).min(rings - 1)];

        for s in 0..segs {
            let p = pts[s];
            let p_prev_s = pts[(s + segs - 1) % segs];
            let p_next_s = pts[(s + 1) % segs];
            let p_down = prev_pts[s];
            let p_up = next_pts[s];

            // Outer clay skin sits at outer edge of the extruded bead
            let half_w = 0.5 * p.width_mm;
            positions.extend_from_slice(&[p.x + p.nx * half_w, p.y + p.ny * half_w, p.z]);

            // Smooth 3D surface normal = tangent_around_ring × tangent_up_vessel
            let t_ring = Vec3::new(p_next_s.x - p_prev_s.x, p_next_s.y - p_prev_s.y, p_next_s.z - p_prev_s.z);
            let t_up = Vec3::new(p_up.x - p_down.x, p_up.y - p_down.y, p_up.z - p_down.z);
            let n = t_ring.cross(t_up).normalize();
            normals.extend_from_slice(&[n.x, n.y, n.z]);

            // Highlight widened bead zones in soft mint green
            let width_ratio = ((p.width_mm - base_nozzle_mm) / 0.6).clamp(0.0, 1.0);
            colors.extend_from_slice(&[
                base_rgb[0] + (wide_rgb[0] - base_rgb[0]) * width_ratio,
                base_rgb[1] + (wide_rgb[1] - base_rgb[1]) * width_ratio,
                base_rgb[2] + (wide_rgb[2] - base_rgb[2]) * width_ratio,
            ]);
        }
    }

    let closed = valid_contours.iter().all(|c| c.closed);
    let edge_count = if closed { segs } else { segs - 1 };
    for r in 0..(rings - 1) {
        let row_a = (r * segs) as u32;
        let row_b = ((r + 1) * segs) as u32;
        for s in 0..edge_count {
            let s_next = (s + 1) % segs;
            let a0 = row_a + s as u32;
            let a1 = row_a + s_next as u32;
            let b0 = row_b + s as u32;
            let b1 = row_b + s_next as u32;
            indices.extend_from_slice(&[a0, a1, b1, a0, b1, b0]);
        }
    }

    ClayProxyMesh {
        positions,
        normals,
        colors,
        indices,
    }
}

fn recompute_outward_normals(pts: &mut [SlicePoint], closed: bool) {
    let n = pts.len();
    if n < 3 {
        return;
    }
    let coords: Vec<(f32, f32)> = pts.iter().map(|p| (p.x, p.y)).collect();
    for i in 0..n {
        let prev = if i == 0 {
            if closed { coords[n - 1] } else { coords[0] }
        } else {
            coords[i - 1]
        };
        let next = if i + 1 == n {
            if closed { coords[0] } else { coords[n - 1] }
        } else {
            coords[i + 1]
        };
        let tx = next.0 - prev.0;
        let ty = next.1 - prev.1;
        let len = tx.hypot(ty);
        if len > 1e-6 {
            pts[i].nx = ty / len;
            pts[i].ny = -tx / len;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn non_planar_wave_keeps_layer_zero_flat_and_modulates_upper_layers() {
        let profile = [40.0, 0.0, 40.0, 20.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 1.0, 3.0, 0.4).expect("slice ok");

        let params = SculptParams {
            non_planar_amp_mm: 2.5,
            non_planar_freq: 4,
            ..SculptParams::default()
        };
        let sculpted = apply_sculpt_modifiers(&base, mesh.bounds_mm, 1.0, params, &[]);

        for pt in &sculpted[0].contours[0].points {
            assert!((pt.z - 0.5).abs() < 1e-4);
        }
        let top = sculpted.last().expect("top layer");
        let min_z = top.contours[0].points.iter().map(|p| p.z).fold(f32::INFINITY, f32::min);
        let max_z = top.contours[0].points.iter().map(|p| p.z).fold(f32::NEG_INFINITY, f32::max);
        assert!(max_z - min_z > 3.0, "expected Z wave > 3mm, got {}", max_z - min_z);
    }

    #[test]
    fn clay_proxy_mesh_is_lightweight_and_supports_incremental_brush() {
        let profile = [40.0, 0.0, 40.0, 120.0];
        let mesh = build_vessel_mesh(&profile, 64, 32).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 0.4, 2.0, 0.4).expect("slice ok");
        assert_eq!(base.len(), 300);

        let proxy_base = build_proxy_base_layers(&base);
        assert_eq!(proxy_base.len(), PROXY_MAX_LAYERS);

        let mut proxy_active = proxy_base.clone();
        let target = proxy_active[36].contours[0].points[0];
        let stamp = BrushStamp {
            cx: target.x,
            cy: target.y,
            cz: target.z,
            radius_mm: 15.0,
            strength_mm: 3.0,
            mode: BrushMode::PushOut,
        };
        apply_single_stamp_in_place(&mut proxy_active, &proxy_base, stamp);
        let clay = build_clay_proxy_mesh(&proxy_active, 0.4);

        let tri_count = clay.indices.len() / 3;
        assert!(tri_count < 16_000, "clay proxy should stay lightweight, got {tri_count}");
        let pushed = proxy_active[36].contours[0].points[0];
        assert!(pushed.x.hypot(pushed.y) > 42.5, "incremental brush should push point outward");
    }

    #[test]
    fn clay_proxy_mesh_handles_mismatched_ring_counts_and_empty_contours() {
        let make_ring = |n: usize, r: f32, z: f32| -> SliceLayer {
            let points = (0..n)
                .map(|i| {
                    let theta = (i as f32 / n as f32) * std::f32::consts::TAU;
                    SlicePoint {
                        x: r * theta.cos(),
                        y: r * theta.sin(),
                        z,
                        nx: theta.cos(),
                        ny: theta.sin(),
                        width_mm: 0.4,
                        extra_depth_mm: 0.0,
                    }
                })
                .collect();
            SliceLayer {
                index: z as usize,
                z_mm: z,
                is_color_a: true,
                contours: vec![Contour { points, closed: true }],
            }
        };

        let layers = vec![
            SliceLayer {
                index: 0,
                z_mm: 0.0,
                is_color_a: true,
                contours: Vec::new(),
            },
            make_ring(101, 40.0, 2.0),
            make_ring(2, 35.0, 4.0),
            make_ring(81, 30.0, 6.0),
            make_ring(96, 36.0, 10.0),
        ];

        let clay = build_clay_proxy_mesh(&layers, 0.4);
        assert!(!clay.positions.is_empty());
        assert!(!clay.indices.is_empty());
        let vert_count = (clay.positions.len() / 3) as u32;
        assert_eq!(vert_count, 3 * 101);
        assert!(clay.indices.iter().all(|&idx| idx < vert_count));
    }

    #[test]
    fn cage_4x8_lattice_deforms_smoothly_and_coexists_with_brush_stamps() {
        let profile = [32.0, 0.0, 32.0, 40.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 1.0, 2.5, 0.4).expect("slice ok");

        let mut offsets = [0.0f32; CAGE_TOTAL_POINTS];
        // Expand ring 2 (upper-mid) by +10 mm on all 8 points, shrink ring 0 slightly
        for p in 0..CAGE_POINTS {
            offsets[2 * CAGE_POINTS + p] = 10.0;
            offsets[p] = -3.0;
        }
        let cage = CageParams {
            enabled: true,
            edge_smoothness: 0.85,
            offsets_mm: offsets,
        };
        let stamp = BrushStamp {
            cx: 32.0,
            cy: 0.0,
            cz: 20.0,
            radius_mm: 10.0,
            strength_mm: 2.0,
            mode: BrushMode::PushOut,
        };
        let out = apply_sculpt_modifiers_with_cage(&base, mesh.bounds_mm, 1.0, SculptParams::default(), &cage, &[stamp]);
        let r_bot = out[0].contours[0].points[0].x.hypot(out[0].contours[0].points[0].y);
        let r_mid = out[26].contours[0].points[0].x.hypot(out[26].contours[0].points[0].y);
        assert!(r_bot < 30.5, "bottom ring should shrink inward, got {r_bot}");
        assert!(r_mid > 39.0, "upper-mid ring should swell outward, got {r_mid}");
    }
}
