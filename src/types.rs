use serde::{Deserialize, Serialize};

pub const X2D_MAX_X_MM: f32 = 256.0;
pub const X2D_MAX_Y_MM: f32 = 256.0;
pub const X2D_MAX_Z_MM: f32 = 260.0;

/// Supported nozzle diameters for Bambu Lab X2D.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub enum NozzleSize {
    Mm04,
    Mm08,
}

impl NozzleSize {
    pub fn diameter_mm(self) -> f32 {
        match self {
            Self::Mm04 => 0.4,
            Self::Mm08 => 0.8,
        }
    }

    /// Maximum recommended halftone step depth (60% of nozzle width) to prevent overhang droop.
    #[allow(dead_code)]
    pub fn max_safe_step_depth_mm(self) -> f32 {
        self.diameter_mm() * 0.6
    }
}

/// Target printer build volume and metadata (Bambu Lab X2D: 256 x 256 x 260 mm).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineInfo {
    engine_name: String,
    version: String,
    printer_model: String,
    build_volume_mm: [f32; 3],
    supported_nozzles_mm: [f32; 2],
}

impl EngineInfo {
    pub fn default_x2d() -> Self {
        Self {
            engine_name: "Halftone Sculpt Studio Engine".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            printer_model: "Bambu Lab X2D".to_string(),
            build_volume_mm: [X2D_MAX_X_MM, X2D_MAX_Y_MM, X2D_MAX_Z_MM],
            supported_nozzles_mm: [
                NozzleSize::Mm04.diameter_mm(),
                NozzleSize::Mm08.diameter_mm(),
            ],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vec2 {
    pub x: f32,
    pub y: f32,
}

impl Vec2 {
    pub const fn new(x: f32, y: f32) -> Self {
        Self { x, y }
    }

    pub fn dist(self, other: Self) -> f32 {
        (self.x - other.x).hypot(self.y - other.y)
    }

    pub fn lerp(self, other: Self, t: f32) -> Self {
        Self::new(
            self.x + (other.x - self.x) * t,
            self.y + (other.y - self.y) * t,
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }

    pub fn sub(self, other: Self) -> Self {
        Self::new(self.x - other.x, self.y - other.y, self.z - other.z)
    }

    pub fn cross(self, other: Self) -> Self {
        Self::new(
            self.y * other.z - self.z * other.y,
            self.z * other.x - self.x * other.z,
            self.x * other.y - self.y * other.x,
        )
    }

    pub fn normalize(self) -> Self {
        let len = (self.x * self.x + self.y * self.y + self.z * self.z).sqrt();
        if len > 1e-8 {
            Self::new(self.x / len, self.y / len, self.z / len)
        } else {
            Self::new(0.0, 0.0, 1.0)
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Triangle {
    pub v0: Vec3,
    pub v1: Vec3,
    pub v2: Vec3,
}

impl Triangle {
    pub fn normal(&self) -> Vec3 {
        self.v1.sub(self.v0).cross(self.v2.sub(self.v0)).normalize()
    }
}

#[derive(Debug, Clone)]
pub struct TriangleMesh {
    pub triangles: Vec<Triangle>,
    pub bounds_mm: [f32; 3],
}

impl TriangleMesh {
    /// Centers X/Y around 0 and shifts min Z to 0 so the model sits cleanly on the build plate.
    pub fn from_triangles_normalized(mut triangles: Vec<Triangle>) -> Option<Self> {
        if triangles.is_empty() {
            return None;
        }

        let (mut min_x, mut max_x) = (f32::INFINITY, f32::NEG_INFINITY);
        let (mut min_y, mut max_y) = (f32::INFINITY, f32::NEG_INFINITY);
        let (mut min_z, mut max_z) = (f32::INFINITY, f32::NEG_INFINITY);

        for tri in &triangles {
            for v in [tri.v0, tri.v1, tri.v2] {
                min_x = min_x.min(v.x);
                max_x = max_x.max(v.x);
                min_y = min_y.min(v.y);
                max_y = max_y.max(v.y);
                min_z = min_z.min(v.z);
                max_z = max_z.max(v.z);
            }
        }

        let cx = 0.5 * (min_x + max_x);
        let cy = 0.5 * (min_y + max_y);
        let shift = |v: Vec3| Vec3::new(v.x - cx, v.y - cy, v.z - min_z);

        for tri in &mut triangles {
            tri.v0 = shift(tri.v0);
            tri.v1 = shift(tri.v1);
            tri.v2 = shift(tri.v2);
        }

        let bounds_mm = [max_x - min_x, max_y - min_y, max_z - min_z];
        Some(Self {
            triangles,
            bounds_mm,
        })
    }

    pub fn exceeds_build_volume(&self) -> bool {
        self.bounds_mm[0] > X2D_MAX_X_MM
            || self.bounds_mm[1] > X2D_MAX_Y_MM
            || self.bounds_mm[2] > X2D_MAX_Z_MM
    }

    /// Returns a 180° upside-down copy rotated around the X axis `(x, -y, max_z - z)`,
    /// preserving right-handed triangle winding, outward normals, centered XY, and `min_z = 0`.
    pub fn flipped_upside_down(&self) -> Self {
        let max_z = self.bounds_mm[2];
        let flip_v = |v: Vec3| Vec3::new(v.x, -v.y, (max_z - v.z).max(0.0));
        let triangles = self
            .triangles
            .iter()
            .map(|tri| Triangle {
                v0: flip_v(tri.v0),
                v1: flip_v(tri.v1),
                v2: flip_v(tri.v2),
            })
            .collect();
        Self {
            triangles,
            bounds_mm: self.bounds_mm,
        }
    }

    /// Flat `[x, y, z, ...]` vertex buffer for Three.js `BufferGeometry`.
    pub fn flat_positions(&self) -> Vec<f32> {
        let mut out = Vec::with_capacity(self.triangles.len() * 9);
        for tri in &self.triangles {
            for v in [tri.v0, tri.v1, tri.v2] {
                out.extend_from_slice(&[v.x, v.y, v.z]);
            }
        }
        out
    }

    /// Flat `[nx, ny, nz, ...]` face-normal buffer matching `flat_positions`.
    pub fn flat_normals(&self) -> Vec<f32> {
        let mut out = Vec::with_capacity(self.triangles.len() * 9);
        for tri in &self.triangles {
            let n = tri.normal();
            for _ in 0..3 {
                out.extend_from_slice(&[n.x, n.y, n.z]);
            }
        }
        out
    }
}

/// A single resampled point along a sliced contour, ready for Phase 3 normal displacement
/// and Phase 5 bead-width / non-planar sculpting.
#[derive(Debug, Clone, Copy)]
pub struct SlicePoint {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    #[allow(dead_code)]
    pub nx: f32,
    #[allow(dead_code)]
    pub ny: f32,
    #[allow(dead_code)]
    pub width_mm: f32,
    /// Additional effective optical thickness (mm) from macro ribs, halftone step-depth, and slope path.
    pub extra_depth_mm: f32,
}

#[derive(Debug, Clone)]
pub struct Contour {
    pub points: Vec<SlicePoint>,
    pub closed: bool,
}

#[derive(Debug, Clone)]
pub struct SliceLayer {
    #[allow(dead_code)]
    pub index: usize,
    #[allow(dead_code)]
    pub z_mm: f32,
    pub is_color_a: bool,
    pub contours: Vec<Contour>,
}

/// Indexed watertight triangle mesh ready for WebGL volumetric preview and Phase 4 `.3mf` export.
#[derive(Debug, Clone, Default)]
pub struct SolidMesh {
    pub positions: Vec<f32>,
    pub normals: Vec<f32>,
    pub indices: Vec<u32>,
    /// Per-vertex effective optical path thickness `d_eff` in mm (`len == positions.len() / 3`),
    /// coupled with macro ribs, halftone step-depth, and local wall slope `1 / max(cos(alpha), 0.35)`.
    pub optical_thickness: Vec<f32>,
    /// Per-vertex layer index (`0..total_layers`) used for O(1) GPU Layer Scrubber draw-range slicing.
    pub vertex_layers: Vec<u32>,
    /// Per-vertex index into `ToolpathIR::segments` (`u32::MAX` if unmapped) for Speed/Slowdown coloring.
    pub vertex_seg_indices: Vec<u32>,
    /// Cumulative triangle-index count at the end of each layer `0..total_layers` after `sort_triangles_by_layer`.
    pub layer_index_ends: Vec<u32>,
}

impl SolidMesh {
    /// Appends another `SolidMesh` into this mesh with index offsetting.
    pub fn append(&mut self, other: &SolidMesh) {
        if other.indices.is_empty() {
            return;
        }
        let cur_verts = self.positions.len() / 3;
        if self.optical_thickness.len() < cur_verts {
            self.optical_thickness.resize(cur_verts, 1.2);
        }
        if self.vertex_layers.len() < cur_verts {
            self.vertex_layers.resize(cur_verts, 0);
        }
        if self.vertex_seg_indices.len() < cur_verts {
            self.vertex_seg_indices.resize(cur_verts, u32::MAX);
        }
        let base_vertex = cur_verts as u32;
        self.positions.extend_from_slice(&other.positions);
        self.normals.extend_from_slice(&other.normals);
        let other_verts = other.positions.len() / 3;
        if other.optical_thickness.len() == other_verts {
            self.optical_thickness.extend_from_slice(&other.optical_thickness);
        } else {
            self.optical_thickness
                .extend(std::iter::repeat_n(1.2, other_verts));
        }
        if other.vertex_layers.len() == other_verts {
            self.vertex_layers.extend_from_slice(&other.vertex_layers);
        } else {
            self.vertex_layers.extend(std::iter::repeat_n(0, other_verts));
        }
        if other.vertex_seg_indices.len() == other_verts {
            self.vertex_seg_indices.extend_from_slice(&other.vertex_seg_indices);
        } else {
            self.vertex_seg_indices
                .extend(std::iter::repeat_n(u32::MAX, other_verts));
        }
        self.indices
            .extend(other.indices.iter().map(|&idx| idx + base_vertex));
        self.layer_index_ends.clear();
    }

    /// Reorders triangle index triplets in monotonically increasing `vertex_layers` order
    /// using an O(T + L) counting sort and fills `layer_index_ends` for 60fps `setDrawRange` scrubbing.
    pub fn sort_triangles_by_layer(&mut self, total_layers: usize) {
        let layers = total_layers.max(1);
        if self.indices.is_empty() {
            self.layer_index_ends = vec![0u32; layers];
            return;
        }
        let vert_count = self.positions.len() / 3;
        if self.vertex_layers.len() != vert_count {
            self.layer_index_ends = vec![self.indices.len() as u32; layers];
            return;
        }

        let mut counts = vec![0usize; layers];
        for tri in self.indices.chunks_exact(3) {
            let l = (self.vertex_layers[tri[0] as usize] as usize).min(layers - 1);
            counts[l] += 1;
        }

        let mut offsets = vec![0usize; layers];
        let mut ends = Vec::with_capacity(layers);
        let mut acc = 0usize;
        for l in 0..layers {
            offsets[l] = acc;
            acc += counts[l] * 3;
            ends.push(acc as u32);
        }

        let mut sorted = vec![0u32; acc];
        for tri in self.indices.chunks_exact(3) {
            let l = (self.vertex_layers[tri[0] as usize] as usize).min(layers - 1);
            let pos = offsets[l];
            sorted[pos] = tri[0];
            sorted[pos + 1] = tri[1];
            sorted[pos + 2] = tri[2];
            offsets[l] = pos + 3;
        }

        self.indices = sorted;
        self.layer_index_ends = ends;
    }
}

/// Lightweight smooth clay surface mesh (with per-vertex color for Widen heatmap)
/// used for 60fps interactive 3D sculpting and fast raycasting.
#[derive(Debug, Clone, Default)]
pub struct ClayProxyMesh {
    pub positions: Vec<f32>,
    pub normals: Vec<f32>,
    pub colors: Vec<f32>,
    pub indices: Vec<u32>,
}

/// Summary metadata sent to JS after mesh loading, slicing, or halftone solidification.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SceneSummary {
    pub source_label: String,
    pub triangle_count: usize,
    pub bounds_mm: [f32; 3],
    pub exceeds_build_volume: bool,
    pub layer_count: usize,
    pub contour_count: usize,
    pub total_points: usize,
    pub solid_triangles_a: usize,
    pub solid_triangles_b: usize,
    pub max_bridge_span_mm: f32,
    pub ir_segment_count: usize,
    pub max_macro_overhang_deg: f32,
    pub macro_overhang_level: u8,
    pub bottom_hole_effective_mm: f32,
    pub bottom_hole_clamped: bool,
    pub bottom_warning: String,
    pub flipped_z: bool,
}
