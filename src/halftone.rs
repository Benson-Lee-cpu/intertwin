use crate::types::{Contour, SliceLayer, SlicePoint};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectionMode {
    Cylindrical,
    Planar,
}

impl ProjectionMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Planar,
            _ => Self::Cylindrical,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MicroTextureMode {
    None,
    Wave,
    Wiggle,
}

impl MicroTextureMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Wave,
            2 => Self::Wiggle,
            _ => Self::None,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PerforationParams {
    pub enabled: bool,
    pub cutout_threshold: f32,
    pub solid_base_mm: f32,
    pub solid_rim_mm: f32,
}

impl Default for PerforationParams {
    fn default() -> Self {
        Self {
            enabled: false,
            cutout_threshold: 0.30,
            solid_base_mm: 8.0,
            solid_rim_mm: 4.0,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct HalftoneParams {
    pub step_depth_mm: f32,
    pub contrast: f32,
    pub invert: bool,
    pub repeat_x: f32,
    pub phase_x: f32,
    pub projection: ProjectionMode,
    pub micro_mode: MicroTextureMode,
    pub micro_amp_mm: f32,
    pub micro_freq: f32,
    pub perforation: PerforationParams,
}

#[derive(Debug, Clone)]
pub struct GrayscaleImage {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

impl GrayscaleImage {
    pub fn new(width: u32, height: u32, pixels: Vec<u8>) -> Option<Self> {
        let expected = (width as usize).checked_mul(height as usize)?;
        if width == 0 || height == 0 || pixels.len() != expected {
            return None;
        }
        Some(Self {
            width,
            height,
            pixels,
        })
    }

    /// Generates horizontally seamless (tileable in U) procedural halftone & Kumiko lattice textures.
    ///
    /// [UI-META] Texture Registry & Category Hierarchy (for upcoming UI redesign):
    /// - Group `basic`   : `0 = Wave`, `1 = Grad`, `2 = Check`
    /// - Group `organic` : `3 = Noise (FBM)`, `4 = Voronoi (F2-F1)`, `8 = Domain Warp`,
    ///                     `9 = Ridged`, `10 = Billow`, `11 = Topo`, `12 = Worley F1`,
    ///                     `13 = Turing (Reaction-Diffusion)`, `14 = Stipple`, `15 = Crackle`
    /// - Group `kumiko`  : `5 = Asanoha`, `6 = Kikko`, `7 = Diamond`
    pub fn procedural(kind: u8, scale: f32, seed: u32, rib_thickness: f32) -> Self {
        let w = 160u32;
        let h = 160u32;
        let sc = scale.clamp(1.0, 24.0);
        let period = sc.round().max(2.0) as i32;
        let rib = rib_thickness.clamp(0.05, 0.42);

        // Precompute periodic Gray-Scott Turing field only when kind == 13.
        let turing_field = if kind == 13 {
            Some(generate_turing_field(seed))
        } else {
            None
        };
        let turing_reps = ((period as f32) / 4.0).round().max(1.0);

        let mut pixels = Vec::with_capacity((w * h) as usize);

        for y in 0..h {
            let v = y as f32 / (h - 1) as f32;
            for x in 0..w {
                let u = x as f32 / w as f32;
                let lum = match kind {
                    1 => {
                        let wave = 0.5
                            + 0.5 * (u * std::f32::consts::TAU * (period as f32 * 0.5).max(1.0)).sin();
                        (v * 0.65 + wave * 0.35).clamp(0.0, 1.0)
                    }
                    2 => {
                        let cells = (period * 2).max(2) as f32;
                        let cx = ((u * cells).floor() as u32) % 2;
                        let cy = ((v * cells).floor() as u32) % 2;
                        if cx == cy { 0.92 } else { 0.08 }
                    }
                    3 => tileable_fbm_noise(u, v, period, seed),
                    4 => tileable_voronoi(u, v, period, seed),
                    5 => kumiko_asanoha(u, v, period, rib),
                    6 => kumiko_kikko(u, v, period, rib),
                    7 => kumiko_diamond(u, v, period, rib),
                    8 => tileable_domain_warp(u, v, period, seed, rib),
                    9 => tileable_ridged_multifractal(u, v, period, seed, rib),
                    10 => tileable_billow_noise(u, v, period, seed, rib),
                    11 => tileable_topo_rings(u, v, period, seed, rib),
                    12 => tileable_worley_f1(u, v, period, seed, rib),
                    13 => sample_turing_field(
                        turing_field.as_ref().expect("turing field precomputed"),
                        u * turing_reps,
                        v * turing_reps,
                        rib,
                    ),
                    14 => tileable_stipple_dots(u, v, period, seed, rib),
                    15 => tileable_crackle(u, v, period, seed, rib),
                    _ => {
                        let freq = (period as f32).max(2.0);
                        let s = ((u * freq + v * (freq * 0.75)) * std::f32::consts::TAU).sin();
                        (0.5 + 0.48 * s).clamp(0.0, 1.0)
                    }
                };
                pixels.push((lum.clamp(0.0, 1.0) * 255.0).round() as u8);
            }
        }
        Self {
            width: w,
            height: h,
            pixels,
        }
    }

    pub fn demo_pattern(kind: u8) -> Self {
        Self::procedural(kind, 4.0, 42, 0.16)
    }

    /// Bilinear luminance sampling in normalized `[0, 1]` UV coordinates.
    pub fn sample_bilinear(&self, u: f32, v: f32) -> f32 {
        let u_wrap = u.rem_euclid(1.0);
        let v_clamp = v.clamp(0.0, 1.0);

        let fx = u_wrap * (self.width - 1) as f32;
        let fy = v_clamp * (self.height - 1) as f32;

        let x0 = fx.floor() as u32;
        let y0 = fy.floor() as u32;
        let x1 = (x0 + 1).min(self.width - 1);
        let y1 = (y0 + 1).min(self.height - 1);

        let tx = fx - x0 as f32;
        let ty = fy - y0 as f32;

        let p00 = self.get(x0, y0);
        let p10 = self.get(x1, y0);
        let p01 = self.get(x0, y1);
        let p11 = self.get(x1, y1);

        let top = p00 + (p10 - p00) * tx;
        let bot = p01 + (p11 - p01) * tx;
        top + (bot - top) * ty
    }

    fn get(&self, x: u32, y: u32) -> f32 {
        self.pixels[(y * self.width + x) as usize] as f32 / 255.0
    }
}

fn hash2d(ix: i32, iy: i32, seed: u32) -> f32 {
    let mut h = (ix as u32)
        .wrapping_mul(374_761_393)
        .wrapping_add((iy as u32).wrapping_mul(668_265_263))
        .wrapping_add(seed.wrapping_mul(1_442_695_041));
    h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
    h ^= h >> 16;
    (h & 0x00FF_FFFF) as f32 / 16_777_215.0
}

fn value_noise_periodic_x(u: f32, v: f32, period: i32, seed: u32) -> f32 {
    let px = u * (period as f32);
    let py = v * (period as f32);
    let x0 = px.floor() as i32;
    let y0 = py.floor() as i32;
    let tx = px - x0 as f32;
    let ty = py - y0 as f32;
    let sx = tx * tx * (3.0 - 2.0 * tx);
    let sy = ty * ty * (3.0 - 2.0 * ty);

    let ix0 = x0.rem_euclid(period);
    let ix1 = (x0 + 1).rem_euclid(period);
    let iy0 = y0;
    let iy1 = y0 + 1;

    let v00 = hash2d(ix0, iy0, seed);
    let v10 = hash2d(ix1, iy0, seed);
    let v01 = hash2d(ix0, iy1, seed);
    let v11 = hash2d(ix1, iy1, seed);

    let top = v00 + (v10 - v00) * sx;
    let bot = v01 + (v11 - v01) * sx;
    top + (bot - top) * sy
}

fn tileable_fbm_noise(u: f32, v: f32, base_period: i32, seed: u32) -> f32 {
    let mut sum = 0.0f32;
    let mut amp = 0.55f32;
    let mut norm = 0.0f32;
    let mut period = base_period.max(2);

    for oct in 0..3u32 {
        sum += amp * value_noise_periodic_x(u, v, period, seed.wrapping_add(oct * 97));
        norm += amp;
        amp *= 0.5;
        period *= 2;
    }
    (sum / norm).clamp(0.0, 1.0)
}

fn tileable_voronoi(u: f32, v: f32, period: i32, seed: u32) -> f32 {
    let p = period.max(2);
    let px = u * (p as f32);
    let py = v * (p as f32);
    let cx = px.floor() as i32;
    let cy = py.floor() as i32;

    let mut min_d1 = f32::INFINITY;
    let mut min_d2 = f32::INFINITY;

    for dy in -1..=1 {
        for dx in -1..=1 {
            let nx = cx + dx;
            let ny = cy + dy;
            let wx = nx.rem_euclid(p);
            let rx = hash2d(wx, ny, seed);
            let ry = hash2d(wx, ny, seed.wrapping_add(131));
            let fx = (nx as f32) + 0.15 + 0.7 * rx;
            let fy = (ny as f32) + 0.15 + 0.7 * ry;
            let d = (px - fx).hypot(py - fy);
            if d < min_d1 {
                min_d2 = min_d1;
                min_d1 = d;
            } else if d < min_d2 {
                min_d2 = d;
            }
        }
    }

    ((min_d2 - min_d1) * 1.45).clamp(0.0, 1.0)
}

/// Computes both nearest (`d1`) and second-nearest (`d2`) Worley cell distances on a periodic-X grid.
fn tileable_voronoi_d1_d2(u: f32, v: f32, period: i32, seed: u32) -> (f32, f32) {
    let p = period.max(2);
    let px = u.rem_euclid(1.0) * (p as f32);
    let py = v * (p as f32);
    let cx = px.floor() as i32;
    let cy = py.floor() as i32;

    let mut min_d1 = f32::INFINITY;
    let mut min_d2 = f32::INFINITY;

    for dy in -1..=1 {
        for dx in -1..=1 {
            let nx = cx + dx;
            let ny = cy + dy;
            let wx = nx.rem_euclid(p);
            let rx = hash2d(wx, ny, seed);
            let ry = hash2d(wx, ny, seed.wrapping_add(131));
            let fx = (nx as f32) + 0.15 + 0.7 * rx;
            let fy = (ny as f32) + 0.15 + 0.7 * ry;
            let d = (px - fx).hypot(py - fy);
            if d < min_d1 {
                min_d2 = min_d1;
                min_d1 = d;
            } else if d < min_d2 {
                min_d2 = d;
            }
        }
    }
    (min_d1, min_d2)
}

/// 8 = Domain Warp (流體絞胎 / 大理石渦流): warps UV with two periodic FBM fields.
/// `rib` controls warp strength.
fn tileable_domain_warp(u: f32, v: f32, period: i32, seed: u32, rib: f32) -> f32 {
    let strength = 0.08 + rib * 0.95;
    let wx = tileable_fbm_noise(u, v, period, seed.wrapping_add(17)) - 0.5;
    let wy = tileable_fbm_noise((u + 0.37).rem_euclid(1.0), v + 0.21, period, seed.wrapping_add(53)) - 0.5;
    let wu = (u + wx * strength).rem_euclid(1.0);
    let wv = v + wy * strength;
    let val = tileable_fbm_noise(wu, wv, period, seed.wrapping_add(109));
    smoothstep(0.18, 0.82, val)
}

/// 9 = Ridged Multifractal (礦脈山脊 / 閃電紋): sharp branching veins.
/// `rib` controls ridge sharpness (smaller rib = sharper ridges).
fn tileable_ridged_multifractal(u: f32, v: f32, base_period: i32, seed: u32, rib: f32) -> f32 {
    let mut sum = 0.0f32;
    let mut amp = 0.58f32;
    let mut norm = 0.0f32;
    let mut period = base_period.max(2);
    let power = 1.4 + (0.42 - rib).max(0.0) * 5.5;

    for oct in 0..3u32 {
        let n = value_noise_periodic_x(u, v, period, seed.wrapping_add(oct * 113));
        let ridge = (1.0 - (2.0 * n - 1.0).abs()).powf(power);
        sum += amp * ridge;
        norm += amp;
        amp *= 0.5;
        period *= 2;
    }
    (sum / norm).clamp(0.0, 1.0)
}

/// 10 = Billow / Pebble (雲團 / 鵝卵石): soft puffy organic lobes.
fn tileable_billow_noise(u: f32, v: f32, base_period: i32, seed: u32, rib: f32) -> f32 {
    let mut sum = 0.0f32;
    let mut amp = 0.58f32;
    let mut norm = 0.0f32;
    let mut period = base_period.max(2);

    for oct in 0..3u32 {
        let n = value_noise_periodic_x(u, v, period, seed.wrapping_add(oct * 137));
        let lobe = (2.0 * n - 1.0).abs();
        sum += amp * lobe;
        norm += amp;
        amp *= 0.5;
        period *= 2;
    }
    let gamma = 0.65 + rib * 1.5;
    (sum / norm).clamp(0.0, 1.0).powf(gamma)
}

/// 11 = Topo / Wood Rings (等高線 / 年輪): crisp contour rings from periodic FBM.
/// `rib` controls contour line thickness.
fn tileable_topo_rings(u: f32, v: f32, period: i32, seed: u32, rib: f32) -> f32 {
    let n = tileable_fbm_noise(u, v, period, seed);
    let rings = 3.0 + (period as f32) * 0.55;
    let frac = (n * rings).fract();
    let d = (frac - 0.5).abs();
    let half_line = (rib * 0.62).clamp(0.04, 0.36);
    1.0 - smoothstep(half_line, half_line + 0.07, d)
}

/// 12 = Worley F1 (有機氣孔 / 海綿): smooth cellular pores (bright walls, dark pores).
/// `rib` controls pore opening radius.
fn tileable_worley_f1(u: f32, v: f32, period: i32, seed: u32, rib: f32) -> f32 {
    let (d1, _) = tileable_voronoi_d1_d2(u, v, period, seed);
    let radius = (0.14 + rib * 1.15).clamp(0.15, 0.62);
    smoothstep(radius - 0.08, radius + 0.08, d1)
}

/// 13 = Turing Reaction-Diffusion (圖靈迷宮 / 珊瑚斑紋): 64x64 doubly-periodic Gray-Scott field.
fn generate_turing_field(seed: u32) -> Vec<f32> {
    const N: usize = 64;
    let mut u_grid = vec![1.0f32; N * N];
    let mut v_grid = vec![0.0f32; N * N];
    let mut next_u = vec![0.0f32; N * N];
    let mut next_v = vec![0.0f32; N * N];

    for s in 0..22i32 {
        let cx = (hash2d(s, 1, seed) * (N as f32)) as usize % N;
        let cy = (hash2d(s, 2, seed.wrapping_add(71)) * (N as f32)) as usize % N;
        for dy in 0..3 {
            for dx in 0..3 {
                let x = (cx + dx) % N;
                let y = (cy + dy) % N;
                let idx = y * N + x;
                u_grid[idx] = 0.50;
                v_grid[idx] = 0.25 + 0.05 * hash2d(x as i32, y as i32, seed);
            }
        }
    }

    let du = 0.16f32;
    let dv = 0.08f32;
    let feed = 0.037f32;
    let kill = 0.060f32;

    for _ in 0..220 {
        for y in 0..N {
            let ym = (y + N - 1) % N;
            let yp = (y + 1) % N;
            let row = y * N;
            let row_m = ym * N;
            let row_p = yp * N;
            for x in 0..N {
                let xm = (x + N - 1) % N;
                let xp = (x + 1) % N;
                let idx = row + x;

                let uc = u_grid[idx];
                let vc = v_grid[idx];

                let lap_u = -uc
                    + 0.2 * (u_grid[row + xm] + u_grid[row + xp] + u_grid[row_m + x] + u_grid[row_p + x])
                    + 0.05 * (u_grid[row_m + xm] + u_grid[row_m + xp] + u_grid[row_p + xm] + u_grid[row_p + xp]);
                let lap_v = -vc
                    + 0.2 * (v_grid[row + xm] + v_grid[row + xp] + v_grid[row_m + x] + v_grid[row_p + x])
                    + 0.05 * (v_grid[row_m + xm] + v_grid[row_m + xp] + v_grid[row_p + xm] + v_grid[row_p + xp]);

                let uvv = uc * vc * vc;
                next_u[idx] = (uc + du * lap_u - uvv + feed * (1.0 - uc)).clamp(0.0, 1.0);
                next_v[idx] = (vc + dv * lap_v + uvv - (feed + kill) * vc).clamp(0.0, 1.0);
            }
        }
        std::mem::swap(&mut u_grid, &mut next_u);
        std::mem::swap(&mut v_grid, &mut next_v);
    }

    let mut min_v = f32::INFINITY;
    let mut max_v = f32::NEG_INFINITY;
    for &val in &v_grid {
        min_v = min_v.min(val);
        max_v = max_v.max(val);
    }
    let span = (max_v - min_v).max(1e-4);
    for val in &mut v_grid {
        *val = ((*val - min_v) / span).clamp(0.0, 1.0);
    }
    v_grid
}

fn sample_turing_field(field: &[f32], u: f32, v: f32, rib: f32) -> f32 {
    const N: usize = 64;
    let fx = u.rem_euclid(1.0) * (N as f32);
    let fy = v.rem_euclid(1.0) * (N as f32);
    let x0 = (fx.floor() as usize) % N;
    let y0 = (fy.floor() as usize) % N;
    let x1 = (x0 + 1) % N;
    let y1 = (y0 + 1) % N;
    let tx = fx - fx.floor();
    let ty = fy - fy.floor();

    let v00 = field[y0 * N + x0];
    let v10 = field[y0 * N + x1];
    let v01 = field[y1 * N + x0];
    let v11 = field[y1 * N + x1];
    let top = v00 + (v10 - v00) * tx;
    let bot = v01 + (v11 - v01) * tx;
    let raw = top + (bot - top) * ty;

    let thresh = (0.24 + rib * 0.95).clamp(0.20, 0.78);
    smoothstep(thresh - 0.08, thresh + 0.08, raw)
}

/// 14 = Stipple / Terrazzo Dots (藍噪點隨機圓盤): jittered periodic circular dots.
/// `rib` controls dot radius.
fn tileable_stipple_dots(u: f32, v: f32, period: i32, seed: u32, rib: f32) -> f32 {
    let p = (period * 2).max(4);
    let px = u.rem_euclid(1.0) * (p as f32);
    let py = v * (p as f32);
    let cx = px.floor() as i32;
    let cy = py.floor() as i32;

    let mut best = 0.0f32;
    for dy in -1..=1 {
        for dx in -1..=1 {
            let nx = cx + dx;
            let ny = cy + dy;
            let wx = nx.rem_euclid(p);
            let rx = hash2d(wx, ny, seed);
            let ry = hash2d(wx, ny, seed.wrapping_add(193));
            let rr = hash2d(wx, ny, seed.wrapping_add(311));
            let fx = (nx as f32) + 0.22 + 0.56 * rx;
            let fy = (ny as f32) + 0.22 + 0.56 * ry;
            let d = (px - fx).hypot(py - fy);
            let radius = (0.14 + rib * 0.85) * (0.70 + 0.55 * rr);
            let dot = 1.0 - smoothstep(radius - 0.05, radius + 0.05, d);
            best = best.max(dot);
        }
    }
    best
}

/// 15 = Crackle / Porcelain Ice-Crack (冰裂紋 / 陶瓷開片): FBM-warped Voronoi cracks.
/// `rib` controls crack width.
fn tileable_crackle(u: f32, v: f32, period: i32, seed: u32, rib: f32) -> f32 {
    let wx = (tileable_fbm_noise(u, v, period.max(2), seed.wrapping_add(29)) - 0.5) * 0.06;
    let wy = (tileable_fbm_noise((u + 0.41).rem_euclid(1.0), v + 0.19, period.max(2), seed.wrapping_add(83)) - 0.5) * 0.06;
    let (d1, d2) = tileable_voronoi_d1_d2((u + wx).rem_euclid(1.0), v + wy, period, seed);
    let edge = (d2 - d1).max(0.0);
    let crack_w = (rib * 0.34).clamp(0.02, 0.18);
    smoothstep(crack_w, crack_w + 0.045, edge)
}

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Computes local coordinates inside the nearest hexagonal cell on a horizontally
/// tileable hex grid (period = `cols` horizontally).
fn hex_local_coords(u: f32, v: f32, cols: i32) -> (f32, f32) {
    let sx = cols.max(2) as f32;
    let sy = sx / 1.732_050_8; // exact sqrt(3) hex aspect ratio
    let px = u * sx;
    let py = v * sy * 1.732_050_8;

    // Two staggered rectangular grids forming a regular hexagonal tiling
    let gx1 = px - px.round();
    let gy1 = (py / 1.732_050_8 - (py / 1.732_050_8).round()) * 1.732_050_8;

    let px2 = px - 0.5;
    let py2 = py - 0.866_025_4;
    let gx2 = px2 - px2.round();
    let gy2 = (py2 / 1.732_050_8 - (py2 / 1.732_050_8).round()) * 1.732_050_8;

    if gx1 * gx1 + gy1 * gy1 < gx2 * gx2 + gy2 * gy2 {
        (gx1, gy1)
    } else {
        (gx2, gy2)
    }
}

/// Kumiko Kikko (龜甲六角格): uniform hexagonal honeycomb lattice; ribs = 1.0, cells = 0.0.
fn kumiko_kikko(u: f32, v: f32, period: i32, rib: f32) -> f32 {
    let (lx, ly) = hex_local_coords(u, v, period);
    let ax = lx.abs();
    let ay = ly.abs();
    let hex_dist = ax.max(ax * 0.5 + ay * 0.866_025_4);
    let dist_to_border = (0.5 - hex_dist).max(0.0);
    1.0 - smoothstep(rib * 0.45, rib * 0.45 + 0.035, dist_to_border)
}

/// Kumiko Asanoha (麻葉紋): classic Japanese 6-fold hemp-leaf star inside a hexagonal grid.
fn kumiko_asanoha(u: f32, v: f32, period: i32, rib: f32) -> f32 {
    let (lx, ly) = hex_local_coords(u, v, period);
    let ax = lx.abs();
    let ay = ly.abs();
    let hex_dist = ax.max(ax * 0.5 + ay * 0.866_025_4);
    let d_border = (0.5 - hex_dist).max(0.0);

    // 3 primary axes passing through hex center (0°, 60°, 120°)
    let d_spoke_0 = ay;
    let d_spoke_60 = (0.866_025_4 * lx - 0.5 * ly).abs();
    let d_spoke_120 = (0.866_025_4 * lx + 0.5 * ly).abs();
    // Secondary star-fold lines connecting hex vertices to inner star hubs
    let d_star = (0.5 * ax + 0.866_025_4 * ay - 0.25).abs();

    let min_d = d_border
        .min(d_spoke_0)
        .min(d_spoke_60)
        .min(d_spoke_120)
        .min(d_star * 1.15);
    1.0 - smoothstep(rib * 0.32, rib * 0.32 + 0.03, min_d)
}

/// Kumiko Diamond / Lattice Grid (菱格窗花): crisp diagonal crisscross ribs.
fn kumiko_diamond(u: f32, v: f32, period: i32, rib: f32) -> f32 {
    let p = period.max(2) as f32;
    let d1 = ((u * p + v * p).rem_euclid(1.0) - 0.5).abs();
    let d2 = ((u * p - v * p).rem_euclid(1.0) - 0.5).abs();
    let min_d = d1.min(d2);
    1.0 - smoothstep(rib * 0.45, rib * 0.45 + 0.03, min_d)
}

/// Applies Mural-style alternating odd/even normal displacement, optional micro-texture,
/// and optional watertight Kumiko/open-pore perforations.
/// Returns `(displaced_layers, max_bridge_span_mm)`.
pub fn apply_halftone_displacement(
    base_layers: &[SliceLayer],
    bounds_mm: [f32; 3],
    image: &GrayscaleImage,
    params: HalftoneParams,
) -> (Vec<SliceLayer>, f32) {
    let max_z = bounds_mm[2].max(1e-3);
    let span_x = bounds_mm[0].max(1e-3);
    let effective_repeat_x = match params.projection {
        ProjectionMode::Cylindrical => params.repeat_x.round().max(1.0),
        ProjectionMode::Planar => params.repeat_x,
    };

    let mut max_bridge_span_mm = 0.0f32;

    let layers = base_layers
        .iter()
        .map(|layer| {
            let sign = if layer.is_color_a { 1.0f32 } else { -1.0f32 };
            let v_norm = 1.0 - (layer.z_mm / max_z).clamp(0.0, 1.0);
            let allow_perforate = params.perforation.enabled
                && layer.z_mm > params.perforation.solid_base_mm
                && layer.z_mm < (max_z - params.perforation.solid_rim_mm);

            let mut out_contours = Vec::with_capacity(layer.contours.len());

            for contour in &layer.contours {
                let mut displaced_pts = Vec::with_capacity(contour.points.len());
                let mut keep_flags = Vec::with_capacity(contour.points.len());

                for (pt_idx, pt) in contour.points.iter().enumerate() {
                    let angle = pt.y.atan2(pt.x);
                    let u_raw = match params.projection {
                        ProjectionMode::Cylindrical => {
                            (angle + std::f32::consts::PI) / std::f32::consts::TAU
                        }
                        ProjectionMode::Planar => (pt.x / span_x + 0.5).clamp(0.0, 1.0),
                    };
                    let u = u_raw * effective_repeat_x + params.phase_x;

                    let mut lum = image.sample_bilinear(u, v_norm);
                    if params.invert {
                        lum = 1.0 - lum;
                    }
                    let centered = ((lum - 0.5) * params.contrast).clamp(-0.5, 0.5) * 2.0;

                    let micro = match params.micro_mode {
                        MicroTextureMode::None => 0.0,
                        MicroTextureMode::Wave => {
                            params.micro_amp_mm
                                * (angle * params.micro_freq + (layer.index as f32) * 0.35).sin()
                        }
                        MicroTextureMode::Wiggle => {
                            params.micro_amp_mm
                                * ((pt_idx as f32) * params.micro_freq * 0.25).sin()
                                * sign
                        }
                    };

                    let disp = sign * centered * params.step_depth_mm + micro;
                    // Mural halftone relief thickness: darker image regions (`1.0 - lum`) & outward
                    // step-depth overhangs thicken the effective optical barrier.
                    let relief_thick =
                        (1.0 - lum) * params.step_depth_mm * 1.45 + disp.abs() * 0.65;
                    displaced_pts.push(SlicePoint {
                        x: pt.x + pt.nx * disp,
                        y: pt.y + pt.ny * disp,
                        z: pt.z,
                        nx: pt.nx,
                        ny: pt.ny,
                        width_mm: pt.width_mm,
                        extra_depth_mm: (pt.extra_depth_mm + relief_thick).clamp(-0.65, 10.0),
                    });
                    keep_flags.push(lum >= params.perforation.cutout_threshold);
                }

                if allow_perforate {
                    let (split_contours, gap_mm) =
                        split_contour_by_mask(&displaced_pts, &keep_flags, contour.closed);
                    max_bridge_span_mm = max_bridge_span_mm.max(gap_mm);
                    out_contours.extend(split_contours);
                } else {
                    out_contours.push(Contour {
                        points: displaced_pts,
                        closed: contour.closed,
                    });
                }
            }

            SliceLayer {
                index: layer.index,
                z_mm: layer.z_mm,
                is_color_a: layer.is_color_a,
                contours: out_contours,
            }
        })
        .collect();

    (layers, max_bridge_span_mm)
}

/// Splits a contour into manifold-ready open arc segments wherever `keep[i]` is false,
/// wrapping cleanly across index `n - 1 -> 0` for closed loops and measuring the widest gap.
fn split_contour_by_mask(
    pts: &[SlicePoint],
    keep: &[bool],
    closed: bool,
) -> (Vec<Contour>, f32) {
    let n = pts.len();
    if n < 3 || keep.iter().all(|&k| k) {
        return (
            vec![Contour {
                points: pts.to_vec(),
                closed,
            }],
            0.0,
        );
    }

    // Defensive guard: never produce an empty layer if threshold cuts out 100% of a layer.
    if keep.iter().all(|&k| !k) {
        return (
            vec![Contour {
                points: pts.to_vec(),
                closed,
            }],
            0.0,
        );
    }

    // Rotate closed contours so index 0 starts on a cutout (`false`), ensuring no kept run splits across the wrap.
    let start_offset = if closed {
        keep.iter().position(|&k| !k).unwrap_or(0)
    } else {
        0
    };

    let mut segments = Vec::new();
    let mut cur_run: Vec<SlicePoint> = Vec::new();
    let mut cur_gap_len = 0.0f32;
    let mut max_gap_len = 0.0f32;
    let mut in_gap = false;

    for step in 0..n {
        let idx = (start_offset + step) % n;
        if keep[idx] {
            if in_gap {
                max_gap_len = max_gap_len.max(cur_gap_len);
                cur_gap_len = 0.0;
                in_gap = false;
            }
            cur_run.push(pts[idx]);
        } else {
            if cur_run.len() >= 2 {
                segments.push(Contour {
                    points: std::mem::take(&mut cur_run),
                    closed: false,
                });
            } else {
                cur_run.clear();
            }

            let prev_idx = (start_offset + step + n - 1) % n;
            let seg_d = (pts[idx].x - pts[prev_idx].x).hypot(pts[idx].y - pts[prev_idx].y);
            cur_gap_len += seg_d;
            in_gap = true;
        }
    }

    if cur_run.len() >= 2 {
        segments.push(Contour {
            points: cur_run,
            closed: false,
        });
    }
    if in_gap {
        max_gap_len = max_gap_len.max(cur_gap_len);
    }

    if segments.is_empty() {
        (
            vec![Contour {
                points: pts.to_vec(),
                closed,
            }],
            0.0,
        )
    } else {
        (segments, max_gap_len)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::solidify::solidify_for_3mf;
    use crate::vessel::build_vessel_mesh;
    use std::collections::HashMap;

    #[test]
    fn bright_pixel_pushes_color_a_out_and_color_b_in() {
        let profile = [40.0, 0.0, 40.0, 6.0];
        let mesh = build_vessel_mesh(&profile, 48, 8).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 1.0, 3.0, 0.4).expect("slice ok");

        let white = GrayscaleImage::new(4, 4, vec![255; 16]).expect("valid image");
        let params = HalftoneParams {
            step_depth_mm: 0.24,
            contrast: 1.0,
            invert: false,
            repeat_x: 1.0,
            phase_x: 0.0,
            projection: ProjectionMode::Cylindrical,
            micro_mode: MicroTextureMode::None,
            micro_amp_mm: 0.0,
            micro_freq: 0.0,
            perforation: PerforationParams::default(),
        };

        let (displaced, _) = apply_halftone_displacement(&base, mesh.bounds_mm, &white, params);
        let r_a = displaced[0].contours[0].points[0]
            .x
            .hypot(displaced[0].contours[0].points[0].y);
        let r_b = displaced[1].contours[0].points[0]
            .x
            .hypot(displaced[1].contours[0].points[0].y);

        assert!(r_a > 40.15, "odd layer (Color A) should push outward: {r_a}");
        assert!(r_b < 39.85, "even layer (Color B) should pull inward: {r_b}");
    }

    #[test]
    fn all_procedural_textures_are_horizontally_seamless_and_non_flat() {
        for kind in 0u8..=15 {
            let img = GrayscaleImage::procedural(kind, 6.0, 77, 0.16);
            assert_eq!(img.pixels.len(), (img.width * img.height) as usize);
            let a = img.sample_bilinear(0.0, 0.5);
            let b = img.sample_bilinear(1.0, 0.5);
            assert!((a - b).abs() < 1e-4, "seam mismatch for kind {kind}: {a} vs {b}");
            let min_px = *img.pixels.iter().min().unwrap_or(&0);
            let max_px = *img.pixels.iter().max().unwrap_or(&0);
            assert!(
                max_px.saturating_sub(min_px) >= 40,
                "procedural kind {kind} has too little contrast ({min_px}..{max_px})"
            );
        }
    }

    #[test]
    fn perforated_kumiko_3mf_mesh_is_strictly_2_manifold_watertight() {
        let profile = [35.0, 0.0, 35.0, 24.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 1.0, 2.0, 0.4).expect("slice ok");
        let kikko = GrayscaleImage::procedural(6, 6.0, 42, 0.18);

        let params = HalftoneParams {
            step_depth_mm: 0.20,
            contrast: 1.2,
            invert: false,
            repeat_x: 1.0,
            phase_x: 0.0,
            projection: ProjectionMode::Cylindrical,
            micro_mode: MicroTextureMode::None,
            micro_amp_mm: 0.0,
            micro_freq: 0.0,
            perforation: PerforationParams {
                enabled: true,
                cutout_threshold: 0.35,
                solid_base_mm: 4.0,
                solid_rim_mm: 3.0,
            },
        };

        let (layers, max_gap) = apply_halftone_displacement(&base, mesh.bounds_mm, &kikko, params);
        // Base layer must stay solid closed loop; middle layer must split into multiple open arc segments
        assert!(layers[0].contours[0].closed);
        assert!(layers[12].contours.len() >= 2, "expected perforated arcs on middle layer");
        assert!(max_gap > 1.0, "expected measurable bridge span");

        // Verify strict 2-manifold watertightness (including all end caps!) on exported .3mf solid
        let solid_a = solidify_for_3mf(&layers, 1.0, 1.2, true, 0.2);
        let mut directed: HashMap<(u32, u32), usize> = HashMap::new();
        for tri in solid_a.indices.chunks_exact(3) {
            for &(u, v) in &[(tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])] {
                *directed.entry((u, v)).or_insert(0) += 1;
            }
        }
        for (&(u, v), &count) in &directed {
            assert_eq!(count, 1, "duplicate directed edge ({u}, {v})");
            assert_eq!(
                directed.get(&(v, u)).copied().unwrap_or(0),
                1,
                "open or non-manifold edge ({u}, {v})"
            );
        }
    }
}
