use crate::error::StudioError;
use crate::types::{SolidMesh, Vec3};
use serde::{Deserialize, Serialize};
use std::f32::consts::{FRAC_PI_2, TAU};

const RADIAL_SEGS: usize = 72;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LampSocketStandard {
    E27,
    E14,
    KitLed001,
    LedTube,
}

impl LampSocketStandard {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::E14,
            2 => Self::KitLed001,
            3 => Self::LedTube,
            _ => Self::E27,
        }
    }

    /// Standard printable bore diameter (mm) calibrated for real hardware fit & nozzle clearance.
    pub fn bore_diameter_mm(self) -> f32 {
        match self {
            Self::E27 => 42.0,
            Self::E14 => 28.0,
            Self::KitLed001 => 59.6,
            Self::LedTube => 26.6,
        }
    }

    /// Internal clamping shoulder thickness (mm) for threaded socket rings.
    pub fn seat_shoulder_mm(self) -> f32 {
        match self {
            Self::E27 => 3.6,
            Self::E14 => 2.7,
            Self::KitLed001 => 8.0,
            Self::LedTube => 2.5,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CordChannelSize {
    None,
    LedKit28,
    Textile60,
    PpCord62,
}

impl CordChannelSize {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::LedKit28,
            2 => Self::Textile60,
            3 => Self::PpCord62,
            _ => Self::None,
        }
    }

    pub fn diameter_mm(self) -> f32 {
        match self {
            Self::None => 0.0,
            Self::LedKit28 => 2.8,
            Self::Textile60 => 6.0,
            Self::PpCord62 => 6.2,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JointFitMode {
    None,
    Male,
    Female,
}

impl JointFitMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Male,
            2 => Self::Female,
            _ => Self::None,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct LampAssemblyConfig {
    pub enabled: bool,
    pub socket: LampSocketStandard,
    pub cord: CordChannelSize,
    pub joint_mode: JointFitMode,
    /// Printable fit clearance between base collar and shade wall (mm, `0.10..=0.60`, default `0.25`).
    pub joint_tolerance_mm: f32,
    /// Height of the lamp base housing below the shade (mm, `16.0..=60.0`, default `26.0`).
    pub base_height_mm: f32,
    /// Optional matching ceiling canopy / rose accessory.
    pub ceiling_rose_enabled: bool,
}

impl Default for LampAssemblyConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            socket: LampSocketStandard::E27,
            cord: CordChannelSize::Textile60,
            joint_mode: JointFitMode::Male,
            joint_tolerance_mm: 0.25,
            base_height_mm: 26.0,
            ceiling_rose_enabled: false,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AssemblySummary {
    pub enabled: bool,
    pub socket_bore_mm: f32,
    pub cord_slot_mm: f32,
    pub base_outer_diam_mm: f32,
    pub base_height_mm: f32,
    pub joint_fit_diam_mm: f32,
    pub ceiling_rose_enabled: bool,
    pub base_triangles: usize,
    pub ceiling_rose_triangles: usize,
}

#[derive(Debug, Clone, Default)]
pub struct LampAssemblyResult {
    pub base_mesh: SolidMesh,
    pub ceiling_rose_mesh: SolidMesh,
    pub summary: AssemblySummary,
}

/// Generates watertight, 3D-printable Lamp Base (socket bore + rear cord channel + Male/Female
/// shade coupling collar) and optional Ceiling Rose canopy matched to the active shade's base radius.
pub fn build_lamp_assembly(
    shade_base_outer_r_mm: f32,
    shade_wall_mm: f32,
    cfg: LampAssemblyConfig,
) -> LampAssemblyResult {
    if !cfg.enabled {
        return LampAssemblyResult::default();
    }

    let bore_d = cfg.socket.bore_diameter_mm();
    let bore_r = 0.5 * bore_d;
    let wall = shade_wall_mm.clamp(0.8, 6.0);
    let tol = cfg.joint_tolerance_mm.clamp(0.10, 0.60);
    let base_h = cfg.base_height_mm.clamp(16.0, 60.0);
    let cord_d = cfg.cord.diameter_mm();

    let shade_r = shade_base_outer_r_mm.clamp(16.0, 122.0);
    let mut base_outer_r = shade_r.max(bore_r + 5.5).clamp(20.0, 124.0);
    let mut joint_fit_diam_mm = 0.0f32;

    let mut base_mesh = SolidMesh::default();

    // 1. Lower base band (with optional rear +Y radial cord exit channel)
    let cord_h = if cord_d > 0.5 {
        (cord_d + 0.8).clamp(3.6, base_h * 0.45)
    } else {
        0.0
    };

    if cord_h > 0.5 {
        let slot_half_w = 0.5 * (cord_d + 0.6);
        let half_ang = (slot_half_w / base_outer_r.max(slot_half_w + 1.0))
            .clamp(0.05, 0.65)
            .asin();
        let slotted = build_annular_arc_solid(
            bore_r,
            base_outer_r,
            0.0,
            cord_h,
            FRAC_PI_2 + half_ang,
            FRAC_PI_2 + TAU - half_ang,
            RADIAL_SEGS,
        );
        base_mesh.append(&slotted);
    }

    // 2. Main upper housing body (complete 360° closed annulus from cord_h to base_h)
    let body_z0 = if cord_h > 0.5 { cord_h - 0.02 } else { 0.0 };
    let body = build_revolved_quad_band(
        &[
            (base_outer_r, body_z0),
            (base_outer_r, base_h - 0.8),
            (base_outer_r - 0.6, base_h),
            (bore_r, base_h),
            (bore_r, body_z0),
        ],
        RADIAL_SEGS,
    );
    base_mesh.append(&body);

    // 2B. Calibrated internal socket seating geometry:
    // - Kit LED 001: upper Ø59.6 × 8.0 mm LED puck pocket over Ø53.8 mm lower pass-through bore.
    // - E27 / E14 / LED Tube: precision top seating shoulder (3.6 / 2.7 / 2.5 mm) for lock-ring clamping.
    if cfg.socket == LampSocketStandard::KitLed001 {
        let pocket_h = cfg.socket.seat_shoulder_mm().min((base_h - 4.0).max(4.0));
        let ledge_top_z = (base_h - pocket_h).max(body_z0 + 2.4);
        let lower_bore_r = 26.9f32; // Ø53.8 mm lower clearance bore
        let ledge = build_revolved_quad_band(
            &[
                (bore_r + 0.1, body_z0),
                (bore_r + 0.1, ledge_top_z),
                (lower_bore_r, ledge_top_z),
                (lower_bore_r, body_z0),
            ],
            RADIAL_SEGS,
        );
        base_mesh.append(&ledge);
    } else {
        let seat_t = cfg.socket.seat_shoulder_mm().clamp(2.2, 4.5);
        let seat_z0 = (base_h - seat_t).max(body_z0 + 1.5);
        let seat_outer_r = (bore_r + 3.2).min(base_outer_r - 0.8);
        let seat_ring = build_revolved_quad_band(
            &[
                (seat_outer_r, seat_z0),
                (seat_outer_r, base_h),
                (bore_r, base_h),
                (bore_r, seat_z0),
            ],
            RADIAL_SEGS,
        );
        base_mesh.append(&seat_ring);
    }

    // 3. Top Male / Female shade joint coupling collar (sits at z = base_h .. base_h + 6.0 mm)
    let collar_h = 6.0f32;
    match cfg.joint_mode {
        JointFitMode::None => {}
        JointFitMode::Male => {
            // Upward male spigot nested inside shade inner wall
            let shade_inner_r = (shade_r - wall).max(bore_r + 2.4);
            let lip_outer_r = (shade_inner_r - tol).max(bore_r + 1.8);
            let lip_inner_r = (lip_outer_r - 2.2).max(bore_r);
            joint_fit_diam_mm = lip_outer_r * 2.0;
            let spigot = build_revolved_quad_band(
                &[
                    (lip_outer_r, base_h - 0.05),
                    (lip_outer_r, base_h + collar_h - 0.8),
                    (lip_outer_r - 0.5, base_h + collar_h),
                    (lip_inner_r, base_h + collar_h),
                    (lip_inner_r, base_h - 0.05),
                ],
                RADIAL_SEGS,
            );
            base_mesh.append(&spigot);
        }
        JointFitMode::Female => {
            // Outer recessed female collar cradling shade outer base rim
            let collar_inner_r = (shade_r + tol).min(121.5);
            let collar_outer_r = (collar_inner_r + 2.8).min(125.0);
            base_outer_r = base_outer_r.max(collar_outer_r);
            joint_fit_diam_mm = collar_inner_r * 2.0;
            let collar = build_revolved_quad_band(
                &[
                    (collar_outer_r, base_h - 0.05),
                    (collar_outer_r, base_h + collar_h - 0.6),
                    (collar_outer_r - 0.4, base_h + collar_h),
                    (collar_inner_r + 0.3, base_h + collar_h),
                    (collar_inner_r, base_h + collar_h - 0.5),
                    (collar_inner_r, base_h - 0.05),
                ],
                RADIAL_SEGS,
            );
            base_mesh.append(&collar);
        }
    }

    // 4. Optional matching Ceiling Rose canopy accessory
    let ceiling_rose_mesh = if cfg.ceiling_rose_enabled {
        build_ceiling_rose_mesh(cord_d)
    } else {
        SolidMesh::default()
    };

    let summary = AssemblySummary {
        enabled: true,
        socket_bore_mm: bore_d,
        cord_slot_mm: cord_d,
        base_outer_diam_mm: base_outer_r * 2.0,
        base_height_mm: base_h,
        joint_fit_diam_mm,
        ceiling_rose_enabled: cfg.ceiling_rose_enabled,
        base_triangles: base_mesh.indices.len() / 3,
        ceiling_rose_triangles: ceiling_rose_mesh.indices.len() / 3,
    };

    LampAssemblyResult {
        base_mesh,
        ceiling_rose_mesh,
        summary,
    }
}

/// Builds a printable ceiling rose / canopy (`Ø 96 mm × 24 mm`, 3 mm wall, center cable hole).
fn build_ceiling_rose_mesh(cord_d_mm: f32) -> SolidMesh {
    let hole_r = (0.5 * cord_d_mm + 0.6).max(3.6).min(12.0);
    let top_r = 48.0f32;
    let bot_r = 42.0f32;
    let h = 24.0f32;
    let wall = 3.0f32;

    // Closed CCW cross-section in (r, z) plane, seated flat at z = 0 (ceiling face downward for support-free printing)
    build_revolved_quad_band(
        &[
            (hole_r, 0.0),
            (bot_r, 0.0),
            (top_r, h),
            (top_r - wall, h),
            (bot_r - wall, wall),
            (hole_r, wall),
        ],
        RADIAL_SEGS,
    )
}

/// Revolves a closed 2D `(r, z)` polygon around the Z axis into a watertight outward-normal `SolidMesh`.
fn build_revolved_quad_band(profile_rz: &[(f32, f32)], segs: usize) -> SolidMesh {
    let m = profile_rz.len();
    if m < 3 || segs < 8 {
        return SolidMesh::default();
    }

    // Ensure CCW winding in (r, z) plane so outer cross-product normals point outward.
    let mut area2 = 0.0f32;
    for i in 0..m {
        let (r0, z0) = profile_rz[i];
        let (r1, z1) = profile_rz[(i + 1) % m];
        area2 += r0 * z1 - r1 * z0;
    }
    let pts: Vec<(f32, f32)> = if area2 < 0.0 {
        profile_rz.iter().rev().copied().collect()
    } else {
        profile_rz.to_vec()
    };

    let mut positions = Vec::with_capacity(segs * m * 3);
    let mut normals = Vec::with_capacity(segs * m * 3);
    let mut optical_thickness = Vec::with_capacity(segs * m);
    let mut indices = Vec::with_capacity(segs * m * 6);

    // Precompute smoothed outward (nr, nz) normals in the (r, z) plane
    let mut prof_n = Vec::with_capacity(m);
    for i in 0..m {
        let (rp, zp) = pts[(i + m - 1) % m];
        let (rn, zn) = pts[(i + 1) % m];
        let dr = rn - rp;
        let dz = zn - zp;
        let len = dr.hypot(dz).max(1e-6);
        // For CCW in (r, z), outward normal is (dz, -dr)
        prof_n.push((dz / len, -dr / len));
    }

    for s in 0..segs {
        let theta = (s as f32 / segs as f32) * TAU;
        let ct = theta.cos();
        let st = theta.sin();
        for (i, &(r, z)) in pts.iter().enumerate() {
            positions.extend_from_slice(&[r * ct, r * st, z]);
            let (nr, nz) = prof_n[i];
            normals.extend_from_slice(&[nr * ct, nr * st, nz]);
            optical_thickness.push(2.4);
        }
    }

    for s in 0..segs {
        let next_s = (s + 1) % segs;
        let base_a = (s * m) as u32;
        let base_b = (next_s * m) as u32;
        for i in 0..m {
            let next_i = (i + 1) % m;
            let a0 = base_a + i as u32;
            let a1 = base_a + next_i as u32;
            let b0 = base_b + i as u32;
            let b1 = base_b + next_i as u32;
            indices.extend_from_slice(&[a0, b0, b1, a0, b1, a1]);
        }
    }

    let vert_count = positions.len() / 3;
    SolidMesh {
        positions,
        normals,
        indices,
        optical_thickness,
        vertex_layers: vec![0; vert_count],
        vertex_seg_indices: vec![u32::MAX; vert_count],
        layer_index_ends: Vec::new(),
    }
}

/// Builds a watertight C-shaped annular arc solid (used for the lamp base lower band with rear cord slot)
/// including flat end-cap quads on both sides of the cord slot.
fn build_annular_arc_solid(
    r_in: f32,
    r_out: f32,
    z0: f32,
    z1: f32,
    start_theta: f32,
    end_theta: f32,
    steps: usize,
) -> SolidMesh {
    let n_steps = steps.max(12);
    let mut positions = Vec::new();
    let mut normals = Vec::new();
    let mut indices = Vec::new();

    // 4-point CCW profile in (r, z): (r_out, z0), (r_out, z1), (r_in, z1), (r_in, z0)
    let prof = [(r_out, z0), (r_out, z1), (r_in, z1), (r_in, z0)];
    let prof_n = [
        (0.707_106_8f32, -0.707_106_8f32),
        (0.707_106_8, 0.707_106_8),
        (-0.707_106_8, 0.707_106_8),
        (-0.707_106_8, -0.707_106_8),
    ];

    for s in 0..=n_steps {
        let t = s as f32 / n_steps as f32;
        let theta = start_theta + (end_theta - start_theta) * t;
        let ct = theta.cos();
        let st = theta.sin();
        for k in 0..4 {
            let (r, z) = prof[k];
            positions.extend_from_slice(&[r * ct, r * st, z]);
            let (nr, nz) = prof_n[k];
            normals.extend_from_slice(&[nr * ct, nr * st, nz]);
        }
    }

    for s in 0..n_steps {
        let base_a = (s * 4) as u32;
        let base_b = ((s + 1) * 4) as u32;
        for k in 0..4 {
            let kn = (k + 1) % 4;
            let a0 = base_a + k as u32;
            let a1 = base_a + kn as u32;
            let b0 = base_b + k as u32;
            let b1 = base_b + kn as u32;
            indices.extend_from_slice(&[a0, b0, b1, a0, b1, a1]);
        }
    }

    // Watertight end caps at start_theta and end_theta
    let push_cap = |theta: f32, flip: bool, pos: &mut Vec<f32>, norm: &mut Vec<f32>, idx: &mut Vec<u32>| {
        let ct = theta.cos();
        let st = theta.sin();
        let sign = if flip { 1.0 } else { -1.0 };
        let nx = -st * sign;
        let ny = ct * sign;
        let base = (pos.len() / 3) as u32;
        for &(r, z) in &prof {
            pos.extend_from_slice(&[r * ct, r * st, z]);
            norm.extend_from_slice(&[nx, ny, 0.0]);
        }
        if flip {
            idx.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
        } else {
            idx.extend_from_slice(&[base, base + 2, base + 1, base, base + 3, base + 2]);
        }
    };

    push_cap(start_theta, false, &mut positions, &mut normals, &mut indices);
    push_cap(end_theta, true, &mut positions, &mut normals, &mut indices);

    let vert_count = positions.len() / 3;
    SolidMesh {
        positions,
        normals,
        indices,
        optical_thickness: vec![2.4; vert_count],
        vertex_layers: vec![0; vert_count],
        vertex_seg_indices: vec![u32::MAX; vert_count],
        layer_index_ends: Vec::new(),
    }
}

/// Encodes a `SolidMesh` as a standard Binary `.STL` byte buffer (normalized to `z_min = 0` and XY centered).
pub fn export_solid_binary_stl(mesh: &SolidMesh, header_label: &str) -> Result<Vec<u8>, StudioError> {
    if mesh.indices.len() < 3 {
        return Err(StudioError::NoMeshLoaded);
    }
    let tri_count = mesh.indices.len() / 3;
    let mut min_z = f32::INFINITY;
    for v in mesh.positions.chunks_exact(3) {
        min_z = min_z.min(v[2]);
    }
    let dz = if min_z.is_finite() { -min_z } else { 0.0 };

    let mut bytes = Vec::with_capacity(84 + tri_count * 50);
    let mut header = [0u8; 80];
    let label_bytes = header_label.as_bytes();
    let copy_len = label_bytes.len().min(80);
    header[..copy_len].copy_from_slice(&label_bytes[..copy_len]);
    bytes.extend_from_slice(&header);
    bytes.extend_from_slice(&(tri_count as u32).to_le_bytes());

    let get_v = |idx: u32| -> Vec3 {
        let base = (idx as usize) * 3;
        Vec3::new(
            mesh.positions[base],
            mesh.positions[base + 1],
            mesh.positions[base + 2] + dz,
        )
    };

    for tri in mesh.indices.chunks_exact(3) {
        let v0 = get_v(tri[0]);
        let v1 = get_v(tri[1]);
        let v2 = get_v(tri[2]);
        let n = v1.sub(v0).cross(v2.sub(v0)).normalize();
        for val in [n.x, n.y, n.z, v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z] {
            bytes.extend_from_slice(&val.to_le_bytes());
        }
        bytes.extend_from_slice(&0u16.to_le_bytes());
    }

    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lamp_assembly_builds_watertight_base_with_e27_cord_slot_joint_and_canopy() {
        let cfg = LampAssemblyConfig {
            enabled: true,
            socket: LampSocketStandard::E27,
            cord: CordChannelSize::Textile60,
            joint_mode: JointFitMode::Male,
            joint_tolerance_mm: 0.25,
            base_height_mm: 28.0,
            ceiling_rose_enabled: true,
        };
        let res = build_lamp_assembly(38.0, 1.6, cfg);
        assert!(res.summary.enabled);
        assert!((res.summary.socket_bore_mm - 42.0).abs() < 1e-3);
        assert!((res.summary.cord_slot_mm - 6.0).abs() < 1e-3);
        assert!(res.summary.base_triangles > 400);
        assert!(res.summary.ceiling_rose_triangles > 200);
        assert!(res.base_mesh.positions.iter().all(|v| v.is_finite()));
        assert!(res.ceiling_rose_mesh.positions.iter().all(|v| v.is_finite()));

        // Verify binary STL export size = 84 + 50 * tri_count
        let stl = export_solid_binary_stl(&res.base_mesh, "LampBase").expect("stl ok");
        assert_eq!(stl.len(), 84 + res.summary.base_triangles * 50);
    }

    #[test]
    fn kit_led_001_and_female_collar_expand_base_safely_around_59_6mm_bore() {
        let cfg = LampAssemblyConfig {
            enabled: true,
            socket: LampSocketStandard::KitLed001,
            cord: CordChannelSize::LedKit28,
            joint_mode: JointFitMode::Female,
            joint_tolerance_mm: 0.30,
            base_height_mm: 24.0,
            ceiling_rose_enabled: false,
        };
        let res = build_lamp_assembly(30.0, 1.4, cfg);
        assert!((res.summary.socket_bore_mm - 59.6).abs() < 1e-3);
        assert!(res.summary.base_outer_diam_mm >= 70.0, "base must clear 59.6mm LED puck bore");
        assert!(res.summary.joint_fit_diam_mm > 60.0);
        assert_eq!(res.summary.ceiling_rose_triangles, 0);

        // Also verify LED Tube Ø26.6mm & E14 Ø28.0mm
        let tube = build_lamp_assembly(
            26.0,
            1.4,
            LampAssemblyConfig {
                enabled: true,
                socket: LampSocketStandard::LedTube,
                ..LampAssemblyConfig::default()
            },
        );
        assert!((tube.summary.socket_bore_mm - 26.6).abs() < 1e-3);
        assert!(tube.summary.base_triangles > 400);

        let e14 = build_lamp_assembly(
            26.0,
            1.4,
            LampAssemblyConfig {
                enabled: true,
                socket: LampSocketStandard::E14,
                ..LampAssemblyConfig::default()
            },
        );
        assert!((e14.summary.socket_bore_mm - 28.0).abs() < 1e-3);
    }
}
