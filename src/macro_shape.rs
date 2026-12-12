use crate::types::{Contour, SliceLayer, SlicePoint};
use std::f32::consts::{PI, TAU};

const MIN_DENSE_SAMPLES: usize = 192;
const OVERHANG_AZIMUTH_BINS: usize = 128;

/// Horizontal cross-section modulator transforming a circular profile into
/// a rounded square (superellipse), rounded polygon, or polar botanical/gear waveform.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CrossSectionMode {
    Circle,
    Superellipse,
    RoundedPolygon,
    Petal,
    Star,
    Flower,
    Teeth,
    Fluted,
    Drop,
}

impl CrossSectionMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Superellipse,
            2 => Self::RoundedPolygon,
            3 => Self::Petal,
            4 => Self::Star,
            5 => Self::Flower,
            6 => Self::Teeth,
            7 => Self::Fluted,
            8 => Self::Drop,
            _ => Self::Circle,
        }
    }
}

/// Phase 9E: Secondary stackable fine micro-rib overlay direction (`Thin fillets`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FineFilletMode {
    None,
    Vertical,
    Horizontal,
    Spiral,
}

impl FineFilletMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Vertical,
            2 => Self::Horizontal,
            3 => Self::Spiral,
            _ => Self::None,
        }
    }
}

/// Phase C: Height-dependent twist distribution curve for `global_twist_turns`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TwistCurveMode {
    Even,
    SCurve,
    BackAndForth,
}

impl TwistCurveMode {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::SCurve,
            2 => Self::BackAndForth,
            _ => Self::Even,
        }
    }
}

/// 6 Macro Shape Families (15 distinct sculptural modes, 0..=14).
///
/// [UI-META] Macro Shape Family Hierarchy (for Step 8.5B & UI Redesign):
/// - Family 1 (Base)          : `0 = PureBase`
/// - Family 2 (Flutes/Pleats) : `1 = AccordionPleat`, `2 = ScallopedShell`, `3 = TwistedRibs`
/// - Family 3 (Nodes/Stepped) : `4 = BambooNodes`, `5 = HorizontalRings`, `6 = SteppedTiers`, `7 = MasonryBlocks`
/// - Family 4 (2D Relief)     : `8 = PineConeScales`, `9 = DiamondFacets`, `10 = StudsSpikes`
/// - Family 5 (Arch/Botanical): `11 = GothicArcade`, `12 = TulipPetals`
/// - Family 6 (Organic/Draped): `13 = DrapedFolds`, `14 = OrganicWaves`
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShapeFamily {
    PureBase,
    AccordionPleat,
    ScallopedShell,
    TwistedRibs,
    BambooNodes,
    HorizontalRings,
    SteppedTiers,
    MasonryBlocks,
    PineConeScales,
    DiamondFacets,
    StudsSpikes,
    GothicArcade,
    TulipPetals,
    DrapedFolds,
    OrganicWaves,
    // Phase 9E: Expanded Analytical Surface Relief Families (15..=22)
    HexCells,
    GyroidRelief,
    SunflowerLattice,
    VoronoiCells,
    OrigamiFold,
    GuillocheWave,
    PyramidGrid,
    HammeredGrain,
}

impl ShapeFamily {
    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::AccordionPleat,
            2 => Self::ScallopedShell,
            3 => Self::TwistedRibs,
            4 => Self::BambooNodes,
            5 => Self::HorizontalRings,
            6 => Self::SteppedTiers,
            7 => Self::MasonryBlocks,
            8 => Self::PineConeScales,
            9 => Self::DiamondFacets,
            10 => Self::StudsSpikes,
            11 => Self::GothicArcade,
            12 => Self::TulipPetals,
            13 => Self::DrapedFolds,
            14 => Self::OrganicWaves,
            15 => Self::HexCells,
            16 => Self::GyroidRelief,
            17 => Self::SunflowerLattice,
            18 => Self::VoronoiCells,
            19 => Self::OrigamiFold,
            20 => Self::GuillocheWave,
            21 => Self::PyramidGrid,
            22 => Self::HammeredGrain,
            _ => Self::PureBase,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct MacroShapeParams {
    pub cross_section: CrossSectionMode,
    /// Superellipse exponent `n` (`2.0` = circle, `10.0` = crisp rounded square).
    pub squareness: f32,
    /// Rounded polygon sides / polar lobe count `k` (`3..=24`).
    pub polygon_sides: u32,
    /// Corner rounding / polar smoothness factor (`0.05..=1.0`, higher = softer transitions).
    pub polygon_rounding: f32,
    /// Polar cross-section modulation depth (`0.02..=0.45`, used by Petal / Star / Flower / Teeth).
    pub cross_depth: f32,
    /// Global cross-section twist in full turns across total height (`-2.0..=2.0`).
    pub global_twist_turns: f32,
    /// Height curve shaping `global_twist_turns` (`Even`, `SCurve`, `BackAndForth`).
    pub global_twist_curve: TwistCurveMode,
    /// Active macro shape family.
    pub family: ShapeFamily,
    /// Macro radial displacement amplitude (mm).
    pub amplitude_mm: f32,
    /// Integer angular repetition around 360° (`2..=64`).
    pub freq_x: u32,
    /// Vertical tiers / rings / rows along height (`1..=32`).
    pub freq_z: f32,
    /// Shape sharpness / power exponent (`0.2..=4.0`).
    pub sharpness: f32,
    /// Family-specific spiral twist in full turns across height (`-2.0..=2.0`).
    pub family_twist_turns: f32,
    /// Smooth bottom fade-in height (mm) so base sits flat on the build plate.
    pub base_fade_mm: f32,
    /// Smooth top fade-out height (mm) so rim closes cleanly.
    pub rim_fade_mm: f32,
    /// Safety minimum radius clamp (mm, default `6.0`) to prevent center self-intersection.
    pub min_radius_mm: f32,
    /// Phase 9E: Linear radial taper from bottom (`u=0`) to top (`u=1`), `-0.60..=0.60` (positive narrows top).
    pub taper: f32,
    /// Phase 9E: Stackable fine micro-rib direction (`None`, `Vertical`, `Horizontal`, `Spiral`).
    pub fillet_mode: FineFilletMode,
    /// Phase 9E: Fine micro-rib count (`12..=120`, default `60`).
    pub fillet_count: u32,
    /// Phase 9E: Fine micro-rib radial depth in mm (`0.0..=1.5`, default `0.0`).
    pub fillet_depth_mm: f32,
}

impl Default for MacroShapeParams {
    fn default() -> Self {
        Self {
            cross_section: CrossSectionMode::Circle,
            squareness: 2.0,
            polygon_sides: 6,
            polygon_rounding: 0.35,
            cross_depth: 0.18,
            global_twist_turns: 0.0,
            global_twist_curve: TwistCurveMode::Even,
            family: ShapeFamily::PureBase,
            amplitude_mm: 0.0,
            freq_x: 12,
            freq_z: 5.0,
            sharpness: 1.2,
            family_twist_turns: 0.0,
            base_fade_mm: 6.0,
            rim_fade_mm: 4.0,
            min_radius_mm: 6.0,
            taper: 0.0,
            fillet_mode: FineFilletMode::None,
            fillet_count: 60,
            fillet_depth_mm: 0.0,
        }
    }
}

impl MacroShapeParams {
    /// Returns false when parameters represent an unmodified circular identity pass-through.
    pub fn is_active(&self) -> bool {
        let has_cross = self.cross_section != CrossSectionMode::Circle;
        let has_twist = self.global_twist_turns.abs() > 1e-4;
        let has_family = self.family != ShapeFamily::PureBase && self.amplitude_mm.abs() > 1e-4;
        let has_taper = self.taper.abs() > 1e-4;
        let has_fillet = self.fillet_mode != FineFilletMode::None && self.fillet_depth_mm.abs() > 1e-4;
        has_cross || has_twist || has_family || has_taper || has_fillet
    }
}

#[derive(Debug, Clone)]
pub struct MacroShapeResult {
    pub layers: Vec<SliceLayer>,
    pub bounds_mm: [f32; 3],
    pub max_overhang_deg: f32,
    /// `0` = Safe (`<= 45°`), `1` = Caution (`45°..=58°`), `2` = High Risk (`> 58°`).
    pub overhang_level: u8,
}

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Evaluates the unnormalized cross-section radius scale factor at angle `phi`.
fn cross_section_raw(phi: f32, params: &MacroShapeParams) -> f32 {
    match params.cross_section {
        CrossSectionMode::Circle => 1.0,
        CrossSectionMode::Superellipse => {
            let n = params.squareness.clamp(2.0, 10.0);
            let c = phi.cos().abs().powf(n);
            let s = phi.sin().abs().powf(n);
            (c + s).max(1e-6).powf(-1.0 / n)
        }
        CrossSectionMode::RoundedPolygon => {
            let k = params.polygon_sides.clamp(3, 24) as f32;
            let sector = TAU / k;
            let half_sector = PI / k;
            let a = (phi.rem_euclid(sector) - half_sector).abs();
            // Pure regular polygon polar radius: cos(pi/k) / cos(a).
            // Blend angle `a` with smooth corner rounding to prevent razor-sharp corners.
            let round = params.polygon_rounding.clamp(0.05, 1.0);
            let eff_a = a * (1.0 - 0.55 * round);
            let cos_top = half_sector.cos();
            let poly_r = cos_top / eff_a.cos().max(0.2);
            // Smoothly blend toward circle as rounding approaches 1.0.
            let circle_blend = (round - 0.15).max(0.0) * 0.45;
            poly_r * (1.0 - circle_blend) + circle_blend
        }
        CrossSectionMode::Petal => {
            // Soft rounded botanical lobes with gentle inward creases
            let k = params.polygon_sides.clamp(3, 24) as f32;
            let depth = params.cross_depth.clamp(0.02, 0.45);
            let smooth = params.polygon_rounding.clamp(0.0, 1.0);
            let p = 0.55 + 0.95 * (1.0 - smooth);
            let lobe = (0.5 * k * phi).sin().abs().powf(p);
            (1.0 + depth * (2.0 * lobe - 1.0)).max(0.35)
        }
        CrossSectionMode::Star => {
            // Pointed star rays whose tip crispness is controlled by `polygon_rounding` (smoothness)
            let k = params.polygon_sides.clamp(3, 24) as f32;
            let depth = params.cross_depth.clamp(0.02, 0.45);
            let smooth = params.polygon_rounding.clamp(0.0, 1.0);
            let u = (phi * k / TAU).rem_euclid(1.0);
            let tri = 1.0 - 4.0 * (u - 0.5).abs(); // [-1, 1] sharp star triangle
            let sin_w = (phi * k).cos();
            let wave = tri * (1.0 - smooth) + sin_w * smooth;
            (1.0 + depth * wave).max(0.35)
        }
        CrossSectionMode::Flower => {
            // Fuller sculpted floral bloom with harmonic crown
            let k = params.polygon_sides.clamp(3, 24) as f32;
            let depth = params.cross_depth.clamp(0.02, 0.45);
            let smooth = params.polygon_rounding.clamp(0.0, 1.0);
            let harm = (1.0 - smooth) * 0.24;
            let wave = (phi * k).cos() + harm * (2.0 * phi * k).cos();
            let norm_w = wave / (1.0 + harm);
            (1.0 + depth * norm_w).max(0.35)
        }
        CrossSectionMode::Teeth => {
            // Architectural gear / saw-like flutes smoothed via tanh stiffness
            let k = params.polygon_sides.clamp(3, 24) as f32;
            let depth = params.cross_depth.clamp(0.02, 0.45);
            let smooth = params.polygon_rounding.clamp(0.0, 1.0);
            let stiff = 1.1 + 4.5 * (1.0 - smooth);
            let wave = (stiff * (phi * k).sin()).tanh() / stiff.tanh();
            (1.0 + depth * wave).max(0.35)
        }
        CrossSectionMode::Fluted => {
            // Fine concave micro-flutes around circumference
            let k = (params.polygon_sides.clamp(3, 24) * 2) as f32;
            let depth = (params.cross_depth.clamp(0.02, 0.45) * 0.65).min(0.28);
            let smooth = params.polygon_rounding.clamp(0.0, 1.0);
            let p = 0.6 + 1.2 * (1.0 - smooth);
            let flute = (0.5 * k * phi).sin().abs().powf(p);
            (1.0 + depth * (2.0 * flute - 1.0)).max(0.35)
        }
        CrossSectionMode::Drop => {
            // Smooth asymmetric teardrop cross-section
            let depth = params.cross_depth.clamp(0.02, 0.45);
            let smooth = params.polygon_rounding.clamp(0.0, 1.0);
            let lobe = (0.5 * phi).sin().abs().powf(1.4 + 0.8 * (1.0 - smooth));
            let pinch = phi.cos();
            (1.0 + depth * (0.65 * pinch + 0.35 * (2.0 * lobe - 1.0))).max(0.35)
        }
    }
}

/// Evaluates secondary stackable fine micro-rib displacement (mm).
fn evaluate_fine_fillet(phi: f32, u: f32, env: f32, params: &MacroShapeParams) -> f32 {
    if params.fillet_mode == FineFilletMode::None || params.fillet_depth_mm.abs() <= 1e-4 {
        return 0.0;
    }
    let cnt = params.fillet_count.clamp(12, 120) as f32;
    let depth = params.fillet_depth_mm.clamp(0.0, 1.5);
    let wave = match params.fillet_mode {
        FineFilletMode::None => 0.0,
        FineFilletMode::Vertical => (phi * cnt).sin(),
        FineFilletMode::Horizontal => (u * cnt * TAU * 0.5).sin(),
        FineFilletMode::Spiral => (phi * cnt + u * cnt * PI * 0.35).sin(),
    };
    depth * env * wave
}

/// Evaluates height-normalized twist progression `f(u)` for `u ∈ [0, 1]`.
pub fn eval_twist_curve(u: f32, mode: TwistCurveMode) -> f32 {
    let uc = u.clamp(0.0, 1.0);
    match mode {
        TwistCurveMode::Even => uc,
        TwistCurveMode::SCurve => uc * uc * (3.0 - 2.0 * uc),
        TwistCurveMode::BackAndForth => (PI * uc).sin(),
    }
}

/// Computes the mean radius of `cross_section_raw` over `[0, 2π)` so switching
/// Circle -> Square/Polygon/Polar preserves visual volume and overall vessel size.
fn cross_section_norm_factor(params: &MacroShapeParams) -> f32 {
    if params.cross_section == CrossSectionMode::Circle {
        return 1.0;
    }
    const SAMPLES: usize = 128;
    let mut sum = 0.0f32;
    for i in 0..SAMPLES {
        let phi = (i as f32 / SAMPLES as f32) * TAU;
        sum += cross_section_raw(phi, params);
    }
    (sum / SAMPLES as f32).max(1e-4)
}

/// Computes base/rim smooth fade envelope `E(u) ∈ [0, 1]`.
fn height_envelope(z_mm: f32, max_z_mm: f32, base_fade_mm: f32, rim_fade_mm: f32) -> f32 {
    let base_e = if base_fade_mm > 0.05 {
        smoothstep(0.0, base_fade_mm, z_mm)
    } else {
        1.0
    };
    let rim_e = if rim_fade_mm > 0.05 {
        smoothstep(0.0, rim_fade_mm, (max_z_mm - z_mm).max(0.0))
    } else {
        1.0
    };
    base_e * rim_e
}

/// Evaluates the 6 Macro Shape Families `F_family(phi, u) ∈ [-1, 1]`.
fn evaluate_family(phi: f32, u: f32, params: &MacroShapeParams) -> f32 {
    let fx = params.freq_x.clamp(2, 64) as f32;
    let fz = params.freq_z.clamp(1.0, 32.0);
    let sharp = params.sharpness.clamp(0.2, 4.0);

    match params.family {
        ShapeFamily::PureBase => 0.0,

        // Family 2: Flutes, Pleats & Spirals
        ShapeFamily::AccordionPleat => {
            let t = (phi * fx / TAU).rem_euclid(1.0);
            let tri = 1.0 - 4.0 * (t - 0.5).abs(); // [-1, 1]
            // Smooth chamfer at tips when sharpness < 2.0, sharper ridges when > 2.0
            let soft = (tri * (0.75 + 0.65 * sharp)).tanh() / (0.75 + 0.65 * sharp).tanh();
            let blend = ((sharp - 0.2) / 3.8).clamp(0.0, 1.0);
            soft * (1.0 - 0.5 * blend) + tri * (0.5 * blend)
        }
        ShapeFamily::ScallopedShell => {
            let s = (0.5 * fx * phi).sin().abs().powf(sharp.clamp(0.35, 3.0));
            2.0 * s - 1.0
        }
        ShapeFamily::TwistedRibs => {
            let phase = (phi * fx / TAU).rem_euclid(1.0);
            let sine_rib = (phase * TAU).sin();
            // Smooth sawtooth screw profile (printable ramp up, crisp drop)
            let saw_rib = if phase < 0.78 {
                -1.0 + 2.0 * (phase / 0.78)
            } else {
                1.0 - 2.0 * ((phase - 0.78) / 0.22)
            };
            let saw_blend = ((sharp - 1.0) / 2.5).clamp(0.0, 1.0);
            sine_rib * (1.0 - saw_blend) + saw_rib * saw_blend
        }

        // Family 3: Nodes, Rings & Stepped
        ShapeFamily::BambooNodes => {
            let seg = (u * fz).fract();
            // Gentle organic mid-bulge between nodes + crisp inward node groove at seg ≈ 0/1
            let bulge = (PI * seg).sin().max(0.0).powf(0.55);
            let groove_dist = seg.min(1.0 - seg);
            let groove = 1.0 - smoothstep(0.0, (0.14 / sharp.sqrt()).clamp(0.04, 0.22), groove_dist);
            let combined = (bulge * 0.85 - groove * 0.65).clamp(-1.0, 1.0);
            combined
        }
        ShapeFamily::HorizontalRings => {
            let s = (TAU * fz * u).sin();
            let shaped = s.signum() * s.abs().powf(1.0 / sharp.clamp(0.4, 2.5));
            shaped.clamp(-1.0, 1.0)
        }
        ShapeFamily::SteppedTiers => {
            let tiers = fz.round().max(2.0);
            let scaled = u * tiers;
            let idx = scaled.floor().min(tiers - 1.0);
            let frac = scaled - idx;
            // Steep but printable smoothstep bevel between discrete tiers
            let bevel_w = (0.28 / sharp.clamp(0.5, 3.0)).clamp(0.08, 0.35);
            let step_blend = smoothstep(1.0 - bevel_w, 1.0, frac);
            let level = (idx + step_blend) / (tiers - 1.0).max(1.0);
            // Invert so bottom tiers step outward like a ziggurat / stacked monument
            (1.0 - 2.0 * level).clamp(-1.0, 1.0)
        }
        ShapeFamily::MasonryBlocks => {
            let row = (u * fz).floor() as i32;
            let row_frac = (u * fz).fract();
            let stagger = if row % 2 == 0 { 0.0 } else { PI / fx };
            let col_frac = ((phi + stagger) * fx / TAU).rem_euclid(1.0);

            let mortar = (0.07 / sharp.clamp(0.5, 2.5)).clamp(0.025, 0.14);
            let h_mask = smoothstep(0.0, mortar, row_frac) * smoothstep(0.0, mortar, 1.0 - row_frac);
            let v_mask = smoothstep(0.0, mortar, col_frac) * smoothstep(0.0, mortar, 1.0 - col_frac);
            let block_hash = hash2d(
                (((phi + stagger) * fx / TAU).floor() as i32).rem_euclid(fx as i32),
                row,
                42,
            );
            let relief = 0.55 + 0.45 * block_hash;
            (2.0 * (h_mask * v_mask * relief) - 1.0).clamp(-1.0, 1.0)
        }

        // Family 4: 2D Geometric Array Relief
        ShapeFamily::PineConeScales => {
            let row = (u * fz).floor() as i32;
            let v_cell = (u * fz).fract(); // 0 = scale base, 1 = scale tip
            let stagger = if row % 2 == 0 { 0.0 } else { PI / fx };
            let u_cell = ((phi + stagger) * fx / TAU).rem_euclid(1.0) - 0.5; // [-0.5, 0.5]

            // Scale tapers linearly toward tip as v_cell approaches 1
            let half_width = (0.52 * (1.0 - 0.72 * v_cell)).max(0.06);
            let side_mask = 1.0 - smoothstep(half_width - 0.08, half_width + 0.04, u_cell.abs());
            // Outward flare upward, then crisp drop-off at top edge of scale
            let flare = v_cell.powf(0.85 / sharp.clamp(0.5, 2.5)) * (1.0 - smoothstep(0.86, 1.0, v_cell));
            (2.0 * (side_mask * flare) - 0.65).clamp(-1.0, 1.0)
        }
        ShapeFamily::DiamondFacets => {
            let a = (phi * fx / TAU + u * fz).rem_euclid(1.0);
            let b = (phi * fx / TAU - u * fz).rem_euclid(1.0);
            let ta = 1.0 - 2.0 * (a - 0.5).abs(); // [0, 1]
            let tb = 1.0 - 2.0 * (b - 0.5).abs(); // [0, 1]
            let facet = ta.min(tb).powf(sharp.clamp(0.4, 2.5));
            (2.0 * facet - 1.0).clamp(-1.0, 1.0)
        }
        ShapeFamily::StudsSpikes => {
            let row = (u * fz).floor() as i32;
            let v_cell = (u * fz).fract() - 0.5;
            let stagger = if row % 2 == 0 { 0.0 } else { PI / fx };
            let u_cell = ((phi + stagger) * fx / TAU).rem_euclid(1.0) - 0.5;
            let d = (u_cell * u_cell + v_cell * v_cell).sqrt();
            let radius = 0.44;
            let spike = (1.0 - d / radius).max(0.0).powf(sharp.clamp(0.5, 3.0));
            (2.0 * spike - 0.5).clamp(-1.0, 1.0)
        }

        // Family 5: Architectural & Botanical
        ShapeFamily::GothicArcade => {
            let u_cell = (phi * fx / TAU).rem_euclid(1.0) - 0.5; // [-0.5, 0.5]
            let ax = u_cell.abs();
            // Two intersecting circular arcs forming a pointed gothic lancet arch
            let arch_spring_u: f32 = 0.45;
            let arch_top_u: f32 = 0.88;
            let arch_height = (arch_top_u - arch_spring_u).max(0.1);
            let arch_r: f32 = 0.72;
            let center_x = arch_r - 0.36;

            let inside_arch = if u < arch_spring_u {
                ax < 0.36
            } else if u < arch_top_u {
                let dy = (u - arch_spring_u) / arch_height * 0.62;
                let dx = ax + center_x;
                (dx * dx + dy * dy).sqrt() < arch_r
            } else {
                false
            };

            let pillar_rib = 1.0 - smoothstep(0.34, 0.44, ax);
            let rib_edge = if inside_arch {
                -0.85
            } else {
                0.55 + 0.45 * (1.0 - pillar_rib)
            };
            // Smooth horizontal base & crown molding
            let base_molding = 1.0 - smoothstep(0.05, 0.09, u);
            let top_molding = smoothstep(0.90, 0.94, u);
            (rib_edge.max(base_molding * 0.9).max(top_molding * 0.9)).clamp(-1.0, 1.0)
        }
        ShapeFamily::TulipPetals => {
            // Two staggered overlapping layers of wide-base, pointed-tip V-shaped petals
            let eval_layer = |phase_offset: f32, z_shift: f32| -> f32 {
                let u_cell = ((phi + phase_offset) * fx / TAU).rem_euclid(1.0) - 0.5;
                let uz = (u - z_shift).clamp(0.0, 1.0);
                // Petal narrows smoothly toward a pointed tip near uz = 0.92
                let petal_half_w = (0.48 * (1.0 - uz.powf(1.35))).max(0.02);
                let inside = 1.0 - smoothstep(petal_half_w - 0.06, petal_half_w + 0.03, u_cell.abs());
                let spine = 1.0 - smoothstep(0.0, 0.16, u_cell.abs());
                let bell = (PI * uz).sin().max(0.0).powf(0.6);
                inside * (0.65 * bell + 0.35 * spine)
            };
            let layer1 = eval_layer(0.0, 0.0);
            let layer2 = eval_layer(PI / fx, 0.14) * 0.85;
            let petal = layer1.max(layer2).powf(1.0 / sharp.clamp(0.5, 2.2));
            (2.0 * petal - 0.8).clamp(-1.0, 1.0)
        }

        // Family 6: Draped & Organic
        ShapeFamily::DrapedFolds => {
            let k1 = fx;
            let k2 = (fx * 1.5).round().max(3.0);
            let k3 = (fx * 0.5).round().max(2.0);
            let folds = 0.55 * (k1 * phi).sin()
                + 0.30 * (k2 * phi + 1.1).sin()
                + 0.15 * (k3 * phi - 0.7).sin();
            // Deeper folds near the bottom (u -> 0), smoothly gathered toward top (u -> 1)
            let weight = (1.0 - u).clamp(0.0, 1.0).powf(sharp.clamp(0.4, 3.0));
            (folds * weight).clamp(-1.0, 1.0)
        }
        ShapeFamily::OrganicWaves => {
            // Sample seamless 3D value-noise FBM directly on cylinder surface (cos φ, sin φ, u·s)
            // so 0° and 360° close with zero seam!
            let s_xy = (fx * 0.22).clamp(0.8, 6.0);
            let s_z = fz.clamp(1.0, 12.0) * 0.45;
            let cx = phi.cos() * s_xy;
            let cy = phi.sin() * s_xy;
            let cz = u * s_z;
            let n = fbm_3d(cx, cy, cz, 42);
            ((n * 2.0 - 1.0) * (0.75 + 0.35 * sharp)).clamp(-1.0, 1.0)
        }

        // Family 7: Cellular, TPMS & Algorithmic Surface Reliefs (Phase 9E)
        ShapeFamily::HexCells => {
            // Seamless honeycomb hexagonal lattice wrapped around integer `fx` columns
            let cols = fx.round().max(3.0);
            let gx = (phi / TAU) * cols;
            let gy = u * fz * 1.1547005; // 2 / sqrt(3) aspect ratio for regular hexagons
            let mut best_d = f32::INFINITY;
            let base_ix = gx.floor() as i32;
            let base_iy = gy.floor() as i32;
            let cols_i = cols as i32;
            for dy in -1..=1 {
                let cy = base_iy + dy;
                let row_shift = if cy.rem_euclid(2) == 0 { 0.0 } else { 0.5 };
                for dx in -1..=1 {
                    let cx_raw = base_ix + dx;
                    let center_x = cx_raw as f32 + row_shift;
                    let center_y = cy as f32 + 0.5;
                    let mut ddx = gx - center_x;
                    // Shortest periodic wrap across the seam
                    if ddx > 0.5 * cols {
                        ddx -= cols;
                    } else if ddx < -0.5 * cols {
                        ddx += cols;
                    }
                    let ddy = (gy - center_y) * 0.8660254;
                    // Exact hexagonal metric: max(|x|, 0.5|x| + sqrt(3)/2 |y|)
                    let ax = ddx.abs();
                    let ay = ddy.abs();
                    let hex_d = ax.max(0.5 * ax + 0.8660254 * ay);
                    if hex_d < best_d {
                        best_d = hex_d;
                    }
                }
            }
            let _ = cols_i;
            let wall = smoothstep(0.30 / sharp.clamp(0.6, 2.0), 0.49, best_d);
            (2.0 * wall - 1.0).clamp(-1.0, 1.0)
        }
        ShapeFamily::GyroidRelief => {
            // Seamless periodic Schoen-gyroid inspired minimal-surface relief
            let gx = fx * phi;
            let gy = fz * u * TAU;
            let gz = gx - gy;
            let g = (gx.sin() * gy.cos() + gy.sin() * gz.cos() + gz.sin() * gx.cos()) / 1.5;
            let shaped = g.signum() * g.abs().powf(1.0 / sharp.clamp(0.5, 2.5));
            shaped.clamp(-1.0, 1.0)
        }
        ShapeFamily::SunflowerLattice => {
            // Opposing botanical spiral parastichies (integer-coupled for exact 2π closure)
            let k1 = fx.round().max(3.0);
            let k2 = (k1 * 1.618_034).round().max(k1 + 1.0);
            let v = u * fz * TAU;
            let w1 = (k1 * phi + v).cos();
            let w2 = (k2 * phi - v * 0.85).cos();
            let seed = 0.5 * (w1 + w2);
            let dome = (0.5 * (seed + 1.0)).clamp(0.0, 1.0).powf(sharp.clamp(0.5, 2.5));
            (2.0 * dome - 1.0).clamp(-1.0, 1.0)
        }
        ShapeFamily::VoronoiCells => {
            // Periodic 2D Worley/Voronoi cellular relief with zero seam at 0/2π
            let cols_i = fx.round().max(3.0) as i32;
            let cols = cols_i as f32;
            let gx = (phi / TAU) * cols;
            let gy = u * fz;
            let ix0 = gx.floor() as i32;
            let iy0 = gy.floor() as i32;
            let mut d1 = f32::INFINITY;
            let mut d2 = f32::INFINITY;
            for dy in -1..=1 {
                let cy = iy0 + dy;
                for dx in -1..=1 {
                    let cx_raw = ix0 + dx;
                    let cx_wrap = cx_raw.rem_euclid(cols_i);
                    let jx = 0.15 + 0.70 * hash2d(cx_wrap, cy, 131);
                    let jy = 0.15 + 0.70 * hash2d(cx_wrap, cy, 257);
                    let px = cx_raw as f32 + jx;
                    let py = cy as f32 + jy;
                    let d = (gx - px).hypot(gy - py);
                    if d < d1 {
                        d2 = d1;
                        d1 = d;
                    } else if d < d2 {
                        d2 = d;
                    }
                }
            }
            let edge_dist = (d2 - d1).max(0.0);
            let ridge = 1.0 - smoothstep(0.02, 0.24 / sharp.clamp(0.5, 2.5), edge_dist);
            let basin = (1.0 - d1 * 1.15).clamp(-1.0, 1.0);
            (0.65 * (2.0 * ridge - 1.0) + 0.35 * basin).clamp(-1.0, 1.0)
        }
        ShapeFamily::OrigamiFold => {
            // Miura-ori inspired herringbone folded creases
            let vz = (u * fz).rem_euclid(1.0);
            let z_tri = 1.0 - 4.0 * (vz - 0.5).abs(); // [-1, 1] vertical fold
            let zig_shift = 0.32 * z_tri;
            let ux = ((phi * fx / TAU) + zig_shift).rem_euclid(1.0);
            let x_tri = 1.0 - 4.0 * (ux - 0.5).abs(); // [-1, 1] circumferential fold
            let crease = (0.72 * x_tri + 0.28 * z_tri).clamp(-1.0, 1.0);
            let k = (0.8 + 1.4 * sharp).clamp(0.8, 4.0);
            ((k * crease).tanh() / k.tanh()).clamp(-1.0, 1.0)
        }
        ShapeFamily::GuillocheWave => {
            // Interlaced watchmaker engine-turned undulating ribbons
            let p_z = u * fz * TAU;
            let mod_a = 1.45 * (fx * phi).sin();
            let mod_b = 1.45 * (fx * phi + PI / fx.max(1.0)).cos();
            let ribbon_a = (p_z + mod_a).sin();
            let ribbon_b = (p_z - mod_b + PI).sin();
            let woven = ribbon_a.max(ribbon_b);
            let shaped = woven.signum() * woven.abs().powf(1.0 / sharp.clamp(0.5, 2.5));
            shaped.clamp(-1.0, 1.0)
        }
        ShapeFamily::PyramidGrid => {
            // Staggered crisp faceted architectural pyramids (L1/L-inf hybrid)
            let row = (u * fz).floor() as i32;
            let v_cell = (u * fz).fract() - 0.5;
            let stagger = if row % 2 == 0 { 0.0 } else { PI / fx };
            let u_cell = ((phi + stagger) * fx / TAU).rem_euclid(1.0) - 0.5;
            let d_pyr = (u_cell.abs() + v_cell.abs()).max(u_cell.abs().max(v_cell.abs()) * 1.15);
            let h = (1.0 - d_pyr * 1.95).clamp(0.0, 1.0).powf(sharp.clamp(0.4, 2.4));
            (2.0 * h - 1.0).clamp(-1.0, 1.0)
        }
        ShapeFamily::HammeredGrain => {
            // Hand-hammered artisan dimples: periodic concave facets + subtle micro grain
            let cols_i = fx.round().max(4.0) as i32;
            let cols = cols_i as f32;
            let gx = (phi / TAU) * cols;
            let gy = u * fz * 1.35;
            let ix0 = gx.floor() as i32;
            let iy0 = gy.floor() as i32;
            let mut d1 = f32::INFINITY;
            for dy in -1..=1 {
                let cy = iy0 + dy;
                for dx in -1..=1 {
                    let cx_raw = ix0 + dx;
                    let cx_wrap = cx_raw.rem_euclid(cols_i);
                    let px = cx_raw as f32 + 0.18 + 0.64 * hash2d(cx_wrap, cy, 409);
                    let py = cy as f32 + 0.18 + 0.64 * hash2d(cx_wrap, cy, 613);
                    let d = (gx - px).hypot(gy - py);
                    if d < d1 {
                        d1 = d;
                    }
                }
            }
            // Concave bowl per hammer strike + seamless micro 3D grain
            let dimple = (d1 * d1 * 2.4 - 0.75).clamp(-1.0, 1.0);
            let grain = value_noise_3d(
                phi.cos() * 4.5,
                phi.sin() * 4.5,
                u * fz * 2.0,
                911,
            ) * 2.0
                - 1.0;
            ((0.82 * dimple + 0.18 * grain) * (0.65 + 0.30 * sharp)).clamp(-1.0, 1.0)
        }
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

fn hash3d(ix: i32, iy: i32, iz: i32, seed: u32) -> f32 {
    let mut h = (ix as u32)
        .wrapping_mul(374_761_393)
        .wrapping_add((iy as u32).wrapping_mul(668_265_263))
        .wrapping_add((iz as u32).wrapping_mul(2_147_483_647))
        .wrapping_add(seed.wrapping_mul(1_442_695_041));
    h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
    h ^= h >> 16;
    (h & 0x00FF_FFFF) as f32 / 16_777_215.0
}

fn value_noise_3d(x: f32, y: f32, z: f32, seed: u32) -> f32 {
    let x0 = x.floor() as i32;
    let y0 = y.floor() as i32;
    let z0 = z.floor() as i32;
    let tx = x - x0 as f32;
    let ty = y - y0 as f32;
    let tz = z - z0 as f32;
    let sx = tx * tx * (3.0 - 2.0 * tx);
    let sy = ty * ty * (3.0 - 2.0 * ty);
    let sz = tz * tz * (3.0 - 2.0 * tz);

    let c000 = hash3d(x0, y0, z0, seed);
    let c100 = hash3d(x0 + 1, y0, z0, seed);
    let c010 = hash3d(x0, y0 + 1, z0, seed);
    let c110 = hash3d(x0 + 1, y0 + 1, z0, seed);
    let c001 = hash3d(x0, y0, z0 + 1, seed);
    let c101 = hash3d(x0 + 1, y0, z0 + 1, seed);
    let c011 = hash3d(x0, y0 + 1, z0 + 1, seed);
    let c111 = hash3d(x0 + 1, y0 + 1, z0 + 1, seed);

    let x00 = c000 + (c100 - c000) * sx;
    let x10 = c010 + (c110 - c010) * sx;
    let x01 = c001 + (c101 - c001) * sx;
    let x11 = c011 + (c111 - c011) * sx;
    let y0v = x00 + (x10 - x00) * sy;
    let y1v = x01 + (x11 - x01) * sy;
    y0v + (y1v - y0v) * sz
}

fn fbm_3d(x: f32, y: f32, z: f32, seed: u32) -> f32 {
    let mut sum = 0.0f32;
    let mut amp = 0.6f32;
    let mut norm = 0.0f32;
    let mut freq = 1.0f32;
    for oct in 0..3u32 {
        sum += amp * value_noise_3d(x * freq, y * freq, z * freq, seed.wrapping_add(oct * 97));
        norm += amp;
        amp *= 0.5;
        freq *= 2.0;
    }
    (sum / norm).clamp(0.0, 1.0)
}

/// Estimates the base profile radius of a contour around its centroid (for circular vessels
/// this is exact; for arbitrary STLs it smoothly interpolates the polar radius envelope).
fn sample_base_polar_radius(contour: &Contour, theta: f32) -> f32 {
    let pts = &contour.points;
    let n = pts.len();
    if n == 0 {
        return 20.0;
    }
    // Fast path: check if contour is nearly radial/circular (standard vessel)
    let r0 = pts[0].x.hypot(pts[0].y);
    let r_mid = pts[n / 2].x.hypot(pts[n / 2].y);
    let r_q = pts[n / 4].x.hypot(pts[n / 4].y);
    if (r0 - r_mid).abs() < 0.05 && (r0 - r_q).abs() < 0.05 {
        return r0;
    }

    // General STL fallback: find nearest angular bracket
    let target = theta.rem_euclid(TAU);
    let mut best_r = r0;
    let mut best_d = f32::INFINITY;
    for pt in pts {
        let a = pt.y.atan2(pt.x).rem_euclid(TAU);
        let diff = (a - target).abs();
        let d = diff.min(TAU - diff);
        if d < best_d {
            best_d = d;
            best_r = pt.x.hypot(pt.y);
        }
    }
    best_r
}

/// Resamples a closed 2D polygon `(x, y)` to uniform arc-length spacing `spacing_mm`
/// (or an exact `fixed_ring_count` with `-PI` seam alignment for Clay Proxy skinning)
/// and computes true tangent-derived outward normals `N_i = normalize(T_y, -T_x)` (for CCW winding).
fn resample_and_recompute_normals(
    dense_xy: &[(f32, f32)],
    z_mm: f32,
    width_mm: f32,
    spacing_mm: f32,
    fixed_ring_count: Option<usize>,
) -> Contour {
    let m = dense_xy.len();
    if m < 3 {
        return Contour {
            points: Vec::new(),
            closed: true,
        };
    }

    // 1. Ensure strict CCW winding (signed area > 0) so outward normal is always (Ty, -Tx).
    let mut signed_area2 = 0.0f32;
    for i in 0..m {
        let (x0, y0) = dense_xy[i];
        let (x1, y1) = dense_xy[(i + 1) % m];
        signed_area2 += x0 * y1 - x1 * y0;
    }
    let ordered: Vec<(f32, f32)> = if signed_area2 < 0.0 {
        dense_xy.iter().rev().copied().collect()
    } else {
        dense_xy.to_vec()
    };

    // 2. Cumulative arc-length table around closed loop.
    let mut cum_len = Vec::with_capacity(m + 1);
    cum_len.push(0.0f32);
    let mut total_len = 0.0f32;
    for i in 0..m {
        let (x0, y0) = ordered[i];
        let (x1, y1) = ordered[(i + 1) % m];
        total_len += (x1 - x0).hypot(y1 - y0);
        cum_len.push(total_len);
    }

    if total_len < 1e-3 {
        return Contour {
            points: Vec::new(),
            closed: true,
        };
    }

    let count = match fixed_ring_count {
        Some(n) => n.max(3),
        None => {
            let step = spacing_mm.clamp(0.4, 8.0);
            ((total_len / step).round() as usize).clamp(24, 1024)
        }
    };
    let actual_step = total_len / count as f32;

    let mut resampled: Vec<(f32, f32)> = Vec::with_capacity(count);
    let mut seg_idx = 0usize;

    for i in 0..count {
        let target_s = i as f32 * actual_step;
        while seg_idx + 1 < m && cum_len[seg_idx + 1] < target_s {
            seg_idx += 1;
        }
        let s0 = cum_len[seg_idx];
        let s1 = cum_len[seg_idx + 1];
        let t = if s1 > s0 + 1e-6 {
            ((target_s - s0) / (s1 - s0)).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let (x0, y0) = ordered[seg_idx];
        let (x1, y1) = ordered[(seg_idx + 1) % m];
        resampled.push((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t));
    }

    // When generating fixed-count proxy rings, align vertex 0 near -PI so vertical skinning never twists.
    if fixed_ring_count.is_some() {
        if let Some((start_idx, _)) = resampled
            .iter()
            .enumerate()
            .min_by(|(_, a), (_, b)| a.1.atan2(a.0).total_cmp(&b.1.atan2(b.0)))
        {
            resampled.rotate_left(start_idx);
        }
    }

    // 3. Recompute exact tangent-derived outward normals: T = P_{i+1} - P_{i-1}, N = norm(Ty, -Tx).
    let n = resampled.len();
    let mut points = Vec::with_capacity(n);
    for i in 0..n {
        let (xp, yp) = resampled[(i + n - 1) % n];
        let (xc, yc) = resampled[i];
        let (xn, yn) = resampled[(i + 1) % n];

        let tx = xn - xp;
        let ty = yn - yp;
        let t_len = tx.hypot(ty);
        let (nx, ny) = if t_len > 1e-6 {
            (ty / t_len, -tx / t_len)
        } else {
            let r = xc.hypot(yc).max(1e-6);
            (xc / r, yc / r)
        };

        points.push(SlicePoint {
            x: xc,
            y: yc,
            z: z_mm,
            nx,
            ny,
            width_mm,
            extra_depth_mm: 0.0,
        });
    }

    Contour {
        points,
        closed: true,
    }
}

/// Applies the three-layer Macro Shape superposition (`Profile × CrossSection + Envelope × Family`),
/// performs uniform arc-length resampling & true tangent-derived outward normal recalculation,
/// and computes the maximum outward overhang angle across adjacent layers.
pub fn apply_macro_shape(
    base_layers: &[SliceLayer],
    base_bounds_mm: [f32; 3],
    resample_spacing_mm: f32,
    params: MacroShapeParams,
    fixed_ring_count: Option<usize>,
) -> MacroShapeResult {
    if base_layers.is_empty() || !params.is_active() {
        return MacroShapeResult {
            layers: base_layers.to_vec(),
            bounds_mm: base_bounds_mm,
            max_overhang_deg: 0.0,
            overhang_level: 0,
        };
    }

    let max_z = base_bounds_mm[2].max(1.0);
    let cross_norm = cross_section_norm_factor(&params);
    let min_r = params.min_radius_mm.clamp(3.0, 30.0);
    let global_tau = params.global_twist_turns * TAU;
    let fam_tau = params.family_twist_turns * TAU;

    let mut out_layers = Vec::with_capacity(base_layers.len());
    let mut prev_bins: Option<(f32, [f32; OVERHANG_AZIMUTH_BINS])> = None;
    let mut max_overhang_rad = 0.0f32;

    let (mut min_x, mut max_x) = (f32::INFINITY, f32::NEG_INFINITY);
    let (mut min_y, mut max_y) = (f32::INFINITY, f32::NEG_INFINITY);

    for layer in base_layers {
        let u = (layer.z_mm / max_z).clamp(0.0, 1.0);
        let twist_u = eval_twist_curve(u, params.global_twist_curve);
        let taper_s = (1.0 - params.taper.clamp(-0.60, 0.60) * u).max(0.25);
        let env = height_envelope(layer.z_mm, max_z, params.base_fade_mm, params.rim_fade_mm);
        let mut out_contours = Vec::with_capacity(layer.contours.len());

        // Track radial bins of the primary (first) contour for overhang angle inspection
        let mut cur_bins = [0.0f32; OVERHANG_AZIMUTH_BINS];
        let mut has_bins = false;

        for (c_idx, contour) in layer.contours.iter().enumerate() {
            if contour.points.len() < 3 || !contour.closed {
                out_contours.push(contour.clone());
                continue;
            }

            let width_mm = contour.points[0].width_mm;
            let dense_n = contour.points.len().max(MIN_DENSE_SAMPLES);
            let mut dense_xy = Vec::with_capacity(dense_n);

            for i in 0..dense_n {
                let theta = (i as f32 / dense_n as f32) * TAU;
                let r_profile = sample_base_polar_radius(contour, theta) * taper_s;
                let s_cross = cross_section_raw(theta + global_tau * twist_u, &params) / cross_norm;
                let f_fam = evaluate_family(theta + fam_tau * u, u, &params);
                let f_fillet = evaluate_fine_fillet(theta, u, env, &params);
                let r_final = (r_profile * s_cross + params.amplitude_mm * env * f_fam + f_fillet).max(min_r);
                let x = r_final * theta.cos();
                let y = r_final * theta.sin();
                dense_xy.push((x, y));

                min_x = min_x.min(x);
                max_x = max_x.max(x);
                min_y = min_y.min(y);
                max_y = max_y.max(y);
            }

            if c_idx == 0 {
                for (b, slot) in cur_bins.iter_mut().enumerate() {
                    let theta = (b as f32 / OVERHANG_AZIMUTH_BINS as f32) * TAU;
                    let r_profile = sample_base_polar_radius(contour, theta) * taper_s;
                    let s_cross = cross_section_raw(theta + global_tau * twist_u, &params) / cross_norm;
                    let f_fam = evaluate_family(theta + fam_tau * u, u, &params);
                    let f_fillet = evaluate_fine_fillet(theta, u, env, &params);
                    *slot = (r_profile * s_cross + params.amplitude_mm * env * f_fam + f_fillet).max(min_r);
                }
                has_bins = true;
            }

            let mut resampled = resample_and_recompute_normals(
                &dense_xy,
                layer.z_mm,
                width_mm,
                resample_spacing_mm,
                fixed_ring_count,
            );
            let amp_abs = params.amplitude_mm.abs();
            for pt in &mut resampled.points {
                let theta = pt.y.atan2(pt.x).rem_euclid(TAU);
                let r_pt = pt.x.hypot(pt.y).max(1e-6);
                let rx = pt.x / r_pt;
                let ry = pt.y / r_pt;
                // Horizontal obliquity: folds/flutes tilted away from radial ray lengthen optical path
                let cos_az = (pt.nx * rx + pt.ny * ry).abs().max(0.35);
                let az_extra = (1.0 / cos_az - 1.0) * 0.48;
                let f_fam = if params.family != ShapeFamily::PureBase && amp_abs > 1e-4 {
                    evaluate_family(theta + fam_tau * u, u, &params)
                } else {
                    0.0
                };
                let f_fillet = evaluate_fine_fillet(theta, u, env, &params);
                // Macro ribs/folds & bamboo node constrictions modulate optical thickness:
                // thick crests & constricted nodes darken; thin recessed valleys transmit brightly.
                let rib_depth = if params.family == ShapeFamily::BambooNodes {
                    // In BambooNodes, inward node grooves (`f_fam < 0`) compress & thicken the wall ring.
                    ((-f_fam).max(0.0) * 0.70 + f_fam.max(0.0) * 0.28) * amp_abs * env
                } else {
                    (f_fam * 0.42 * params.amplitude_mm * env).clamp(-0.65, 6.0)
                };
                let fillet_opt = (f_fillet * 0.35).clamp(-0.35, 0.75);
                pt.extra_depth_mm = (rib_depth + fillet_opt + az_extra).clamp(-0.65, 8.0);
            }
            out_contours.push(resampled);
        }

        if has_bins {
            if let Some((prev_z, prev_r)) = prev_bins {
                let dz = (layer.z_mm - prev_z).abs();
                if dz > 1e-4 {
                    for b in 0..OVERHANG_AZIMUTH_BINS {
                        let dr = cur_bins[b] - prev_r[b];
                        if dr > 0.0 {
                            let angle = (dr / dz).atan();
                            if angle > max_overhang_rad {
                                max_overhang_rad = angle;
                            }
                        }
                    }
                }
            }
            prev_bins = Some((layer.z_mm, cur_bins));
        }

        out_layers.push(SliceLayer {
            index: layer.index,
            z_mm: layer.z_mm,
            is_color_a: layer.is_color_a,
            contours: out_contours,
        });
    }

    let bounds_mm = if min_x.is_finite() && min_y.is_finite() {
        [
            (max_x - min_x).max(0.1),
            (max_y - min_y).max(0.1),
            base_bounds_mm[2],
        ]
    } else {
        base_bounds_mm
    };

    let max_overhang_deg = max_overhang_rad.to_degrees();
    let overhang_level = if max_overhang_deg <= 45.0 {
        0
    } else if max_overhang_deg <= 58.0 {
        1
    } else {
        2
    };

    MacroShapeResult {
        layers: out_layers,
        bounds_mm,
        max_overhang_deg,
        overhang_level,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn all_15_macro_families_and_cross_sections_produce_valid_closed_contours() {
        let profile = [32.0, 0.0, 32.0, 40.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 2.0, 2.0, 0.4).expect("slice ok");

        for family_id in 0u8..=14 {
            let params = MacroShapeParams {
                cross_section: CrossSectionMode::from_u8(family_id % 3),
                squareness: 6.0,
                polygon_sides: 6,
                polygon_rounding: 0.3,
                global_twist_turns: 0.25,
                family: ShapeFamily::from_u8(family_id),
                amplitude_mm: 4.0,
                freq_x: 12,
                freq_z: 5.0,
                sharpness: 1.4,
                family_twist_turns: 0.2,
                base_fade_mm: 4.0,
                rim_fade_mm: 4.0,
                min_radius_mm: 6.0,
                ..MacroShapeParams::default()
            };

            let res = apply_macro_shape(&layers, mesh.bounds_mm, 2.0, params, None);
            assert_eq!(res.layers.len(), layers.len());
            for layer in &res.layers {
                let c = &layer.contours[0];
                assert!(c.closed && c.points.len() >= 24);
                for pt in &c.points {
                    assert!(pt.x.is_finite() && pt.y.is_finite());
                    assert!(pt.nx.is_finite() && pt.ny.is_finite());
                    let r = pt.x.hypot(pt.y);
                    assert!(r >= 5.9, "family {family_id} violated min_radius: {r}");
                    let n_len = pt.nx.hypot(pt.ny);
                    assert!((n_len - 1.0).abs() < 1e-3, "normal must be unit length");
                }
            }
        }
    }

    #[test]
    fn superellipse_recomputes_true_flat_face_normals_not_radial() {
        let profile = [35.0, 0.0, 35.0, 12.0];
        let mesh = build_vessel_mesh(&profile, 48, 6).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 2.0, 1.5, 0.4).expect("slice ok");

        let params = MacroShapeParams {
            cross_section: CrossSectionMode::Superellipse,
            squareness: 8.0,
            ..MacroShapeParams::default()
        };

        let res = apply_macro_shape(&layers, mesh.bounds_mm, 1.5, params, None);
        let mid_pts = &res.layers[3].contours[0].points;

        // Inspect points on the right flat face (x > 25, |y| < 10): true outward normal must be ~(1, 0),
        // NOT radial (cos θ, sin θ) where |ny| would be ~0.27 at y = 10.
        let mut checked = 0usize;
        for pt in mid_pts {
            if pt.x > 25.0 && pt.y.abs() > 4.0 && pt.y.abs() < 14.0 {
                assert!(pt.nx > 0.98, "flat +X face normal nx should be ~1.0, got {}", pt.nx);
                assert!(pt.ny.abs() < 0.12, "flat +X face normal ny should be ~0.0, got {}", pt.ny);
                checked += 1;
            }
        }
        assert!(checked >= 4, "expected multiple points on flat +X face");
    }

    #[test]
    fn overhang_guard_detects_steep_stepped_tiers_vs_vertical_cylinder() {
        let profile = [35.0, 0.0, 35.0, 30.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 0.5, 2.5, 0.4).expect("slice ok");

        // Pure vertical square has ~0° overhang
        let safe_res = apply_macro_shape(
            &layers,
            mesh.bounds_mm,
            2.5,
            MacroShapeParams {
                cross_section: CrossSectionMode::Superellipse,
                squareness: 6.0,
                ..MacroShapeParams::default()
            },
            None,
        );
        assert!(safe_res.max_overhang_deg < 5.0);
        assert_eq!(safe_res.overhang_level, 0);

        // Aggressive high-frequency horizontal rings produce steep > 45° overhang
        let steep_res = apply_macro_shape(
            &layers,
            mesh.bounds_mm,
            2.5,
            MacroShapeParams {
                family: ShapeFamily::HorizontalRings,
                amplitude_mm: 5.0,
                freq_z: 10.0,
                base_fade_mm: 0.0,
                rim_fade_mm: 0.0,
                ..MacroShapeParams::default()
            },
            None,
        );
        assert!(
            steep_res.max_overhang_deg > 45.0,
            "expected steep overhang > 45 deg, got {}",
            steep_res.max_overhang_deg
        );
        assert!(steep_res.overhang_level >= 1);
    }

    #[test]
    fn cylinder_all_15_families_plus_giant_square_never_panic_in_clay_proxy() {
        use crate::sculpt::{
            apply_sculpt_modifiers, build_clay_proxy_mesh, build_proxy_base_layers, SculptParams,
            PROXY_RING_PTS,
        };

        let profile = [38.0, 0.0, 38.0, 120.0];
        let mesh = build_vessel_mesh(&profile, 64, 32).expect("valid cylinder");
        let base_layers = slice_mesh_horizontal(&mesh, 0.4, 1.8, 0.4).expect("slice ok");
        let proxy_base = build_proxy_base_layers(&base_layers);
        assert!(proxy_base.len() >= 2);

        // 1. All 15 Shape Families on Cylinder through Clay Proxy path (fixed_ring_count = Some(PROXY_RING_PTS))
        for family_id in 0u8..=14 {
            let params = MacroShapeParams {
                family: ShapeFamily::from_u8(family_id),
                amplitude_mm: 5.0,
                freq_x: 12,
                freq_z: 6.0,
                sharpness: 1.5,
                ..MacroShapeParams::default()
            };
            let macro_proxy = apply_macro_shape(
                &proxy_base,
                mesh.bounds_mm,
                2.5,
                params,
                Some(PROXY_RING_PTS),
            );
            for layer in &macro_proxy.layers {
                assert_eq!(
                    layer.contours[0].points.len(),
                    PROXY_RING_PTS,
                    "family {family_id} proxy ring must have fixed PROXY_RING_PTS"
                );
            }
            let sculpted = apply_sculpt_modifiers(
                &macro_proxy.layers,
                macro_proxy.bounds_mm,
                0.4,
                SculptParams::default(),
                &[],
            );
            let clay = build_clay_proxy_mesh(&sculpted, 0.4);
            assert!(!clay.positions.is_empty(), "family {family_id} clay mesh empty");
            assert!(!clay.indices.is_empty(), "family {family_id} clay indices empty");
            let vert_count = (clay.positions.len() / 3) as u32;
            assert!(clay.indices.iter().all(|&idx| idx < vert_count));
        }

        // 2. BambooNodes + Giant Square variation (Superellipse, high amplitude)
        let giant_square = MacroShapeParams {
            cross_section: CrossSectionMode::Superellipse,
            squareness: 7.0,
            family: ShapeFamily::BambooNodes,
            amplitude_mm: 8.0,
            freq_x: 12,
            freq_z: 5.0,
            sharpness: 1.8,
            ..MacroShapeParams::default()
        };
        let sq_proxy = apply_macro_shape(
            &proxy_base,
            mesh.bounds_mm,
            2.5,
            giant_square,
            Some(PROXY_RING_PTS),
        );
        let sq_clay = build_clay_proxy_mesh(&sq_proxy.layers, 0.4);
        assert!(!sq_clay.indices.is_empty());

        // 3. Even if variable-count layers (fixed_ring_count = None) reach build_clay_proxy_mesh, it must not panic
        let var_proxy = apply_macro_shape(&proxy_base, mesh.bounds_mm, 2.5, giant_square, None);
        let var_clay = build_clay_proxy_mesh(&var_proxy.layers, 0.4);
        assert!(!var_clay.indices.is_empty());
    }

    #[test]
    fn phase_c_polar_cross_sections_and_twist_curves_produce_valid_normalized_contours() {
        let profile = [35.0, 0.0, 35.0, 60.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 2.0, 2.5, 0.4).expect("slice ok");

        for cs_mode in 3u8..=6u8 {
            for twist_curve in 0u8..=2u8 {
                let params = MacroShapeParams {
                    cross_section: CrossSectionMode::from_u8(cs_mode),
                    polygon_sides: 8,
                    polygon_rounding: 0.4,
                    cross_depth: 0.22,
                    global_twist_turns: 0.5,
                    global_twist_curve: TwistCurveMode::from_u8(twist_curve),
                    ..MacroShapeParams::default()
                };
                let res = apply_macro_shape(&base, mesh.bounds_mm, 2.5, params, None);
                assert_eq!(res.layers.len(), base.len());
                for layer in &res.layers {
                    assert!(!layer.contours.is_empty());
                    assert!(layer.contours[0].points.len() >= 24);
                    assert!(layer.contours[0].points.iter().all(|p| p.x.is_finite() && p.y.is_finite()));
                }
            }
        }

        // Verify BackAndForth twist returns to 0 at top (u = 1) and peaks at mid-height (u = 0.5)
        assert!(eval_twist_curve(0.0, TwistCurveMode::BackAndForth).abs() < 1e-5);
        assert!((eval_twist_curve(0.5, TwistCurveMode::BackAndForth) - 1.0).abs() < 1e-5);
        assert!(eval_twist_curve(1.0, TwistCurveMode::BackAndForth).abs() < 1e-5);
        assert!((eval_twist_curve(0.5, TwistCurveMode::SCurve) - 0.5).abs() < 1e-5);
    }

    #[test]
    fn phase_9e_new_families_fluted_drop_taper_and_fillets_are_valid() {
        let profile = [34.0, 0.0, 34.0, 60.0];
        let mesh = build_vessel_mesh(&profile, 48, 12).expect("valid cylinder");
        let base = slice_mesh_horizontal(&mesh, 2.0, 2.2, 0.4).expect("slice ok");

        // Test all 8 new ShapeFamilies (15..=22) combined with Fluted/Drop, taper & fillets
        for fid in 15u8..=22u8 {
            let cs = if fid % 2 == 0 {
                CrossSectionMode::Fluted
            } else {
                CrossSectionMode::Drop
            };
            let fm = FineFilletMode::from_u8((fid % 3) + 1);
            let params = MacroShapeParams {
                cross_section: cs,
                polygon_sides: 8,
                polygon_rounding: 0.35,
                cross_depth: 0.20,
                family: ShapeFamily::from_u8(fid),
                amplitude_mm: 3.5,
                freq_x: 10,
                freq_z: 5.0,
                sharpness: 1.3,
                taper: 0.25,
                fillet_mode: fm,
                fillet_count: 48,
                fillet_depth_mm: 0.6,
                min_radius_mm: 6.0,
                ..MacroShapeParams::default()
            };
            assert!(params.is_active());
            let res = apply_macro_shape(&base, mesh.bounds_mm, 2.2, params, None);
            assert_eq!(res.layers.len(), base.len());
            let first_r = res.layers.first().unwrap().contours[0].points[0].x.hypot(
                res.layers.first().unwrap().contours[0].points[0].y,
            );
            let last_r = res.layers.last().unwrap().contours[0].points[0].x.hypot(
                res.layers.last().unwrap().contours[0].points[0].y,
            );
            // Positive taper should shrink top radius relative to bottom
            assert!(last_r < first_r, "family {fid} expected top radius < bottom with taper");
            for layer in &res.layers {
                let c = &layer.contours[0];
                assert!(c.closed && c.points.len() >= 24);
                for pt in &c.points {
                    assert!(pt.x.is_finite() && pt.y.is_finite());
                    assert!(pt.nx.is_finite() && pt.ny.is_finite());
                    let r = pt.x.hypot(pt.y);
                    assert!(r >= 5.9, "family {fid} violated min_radius: {r}");
                }
            }
        }
    }
}
