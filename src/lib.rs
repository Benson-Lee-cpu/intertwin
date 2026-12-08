mod bottom_floor;
mod calibration;
mod coupon;
mod error;
mod export_3mf;
mod export_gcode;
mod halftone;
mod import_gcode;
mod macro_shape;
mod sculpt;
mod slicer;
mod solidify;
mod stl;
mod time_estimator;
mod toolpath_ir;
mod transmittance;
mod types;
mod vessel;

use bottom_floor::{generate_bottom_floor, BottomConfig, BottomMode};
use calibration::CalibrationProfile;
use coupon::build_calibration_coupon;
use error::StudioError;
use export_3mf::export_dual_color_3mf;
use export_gcode::{
    export_ir_gcode, CoolingConfig, GcodeConfig, GcodeTemplates, PrintQualityConfig, SpeedPreset,
};
use halftone::{
    apply_halftone_displacement, GrayscaleImage, HalftoneParams, MicroTextureMode,
    PerforationParams, ProjectionMode,
};
use import_gcode::parse_gcode_to_ir;
use macro_shape::{apply_macro_shape, CrossSectionMode, MacroShapeParams, ShapeFamily};
use sculpt::{
    apply_sculpt_modifiers, apply_single_stamp_in_place, build_clay_proxy_mesh,
    build_proxy_base_layers, BrushMode, BrushStamp, SculptParams, PROXY_RING_PTS,
};
use slicer::{pack_slice_line_segments, slice_mesh_horizontal};
use solidify::{solidify_for_3mf, solidify_layers};
use stl::parse_stl;
use time_estimator::{estimate_print_telemetry_with_calibration, PrintTelemetry};
use toolpath_ir::{
    build_toolpath_ir, build_toolpath_ir_with_bottom, sweep_ir_to_solid_mesh, ToolpathIR,
    WeaveParams, WeavePattern,
};
use transmittance::{
    build_transmittance_map_with_calibration, FilamentOpticalProfile, TransmittanceAppearance,
    TransmittanceMeta, TRANS_MAP_HEIGHT, TRANS_MAP_WIDTH,
};
use types::{ClayProxyMesh, EngineInfo, SceneSummary, SliceLayer, SolidMesh, TriangleMesh};
use vessel::build_vessel_mesh;
use wasm_bindgen::prelude::*;

/// Initializes panic hook so Rust panics print readable stack traces in browser DevTools.
#[wasm_bindgen(start)]
pub fn init_engine() {
    console_error_panic_hook::set_once();
}

/// Returns engine metadata and Bambu Lab X2D machine constraints to JavaScript.
#[wasm_bindgen]
pub fn get_engine_info() -> Result<JsValue, JsValue> {
    let info = EngineInfo::default_x2d();
    serde_wasm_bindgen::to_value(&info)
        .map_err(|err| StudioError::Serialization(err.to_string()).into())
}

/// Stateful WASM engine holding the active 3D mesh, sliced layers, unified ToolpathIR,
/// lightweight 60fps Clay Sculpt proxy, Clay Studio Pro sculpt modifiers + brush stamps,
/// Dual-Color Weave/Knit mode, Mural halftone & Kumiko perforations, and `.3mf` / `.gcode` exporters.
#[wasm_bindgen]
pub struct StudioEngine {
    source_label: String,
    mesh: Option<TriangleMesh>,
    layer_height_mm: f32,
    line_width_mm: f32,
    resample_spacing_mm: f32,
    wall_thickness_mm: f32,
    hidden_seam_mm: f32,
    max_bridge_span_mm: f32,
    macro_bounds_mm: Option<[f32; 3]>,
    max_macro_overhang_deg: f32,
    macro_overhang_level: u8,
    macro_shape_params: MacroShapeParams,
    sculpt_params: SculptParams,
    perforation_params: PerforationParams,
    bottom_config: BottomConfig,
    bottom_ir: ToolpathIR,
    bottom_hole_effective_mm: f32,
    bottom_hole_clamped: bool,
    bottom_warning: String,
    transmittance_appearance: TransmittanceAppearance,
    transmittance_rgba: Vec<u8>,
    transmittance_meta: TransmittanceMeta,
    weave_params: WeaveParams,
    cooling_config: CoolingConfig,
    quality_config: PrintQualityConfig,
    calibration: CalibrationProfile,
    material_a: String,
    material_b: String,
    print_telemetry: PrintTelemetry,
    brush_stamps: Vec<BrushStamp>,
    base_layers: Vec<SliceLayer>,
    active_layers: Vec<SliceLayer>,
    toolpath_ir: ToolpathIR,
    imported_gcode_bounds: Option<[f32; 3]>,
    imported_gcode_layers: usize,
    imported_gcode_exceeds: bool,
    proxy_base_layers: Vec<SliceLayer>,
    proxy_active_layers: Vec<SliceLayer>,
    clay_proxy: ClayProxyMesh,
    image: GrayscaleImage,
    solid_a: SolidMesh,
    solid_b: SolidMesh,
}

#[wasm_bindgen]
impl StudioEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            source_label: "None".to_string(),
            mesh: None,
            layer_height_mm: 0.20,
            line_width_mm: 0.40,
            resample_spacing_mm: 1.8,
            wall_thickness_mm: 1.20,
            hidden_seam_mm: 0.20,
            max_bridge_span_mm: 0.0,
            macro_bounds_mm: None,
            max_macro_overhang_deg: 0.0,
            macro_overhang_level: 0,
            macro_shape_params: MacroShapeParams::default(),
            sculpt_params: SculptParams::default(),
            perforation_params: PerforationParams::default(),
            bottom_config: BottomConfig::default(),
            bottom_ir: ToolpathIR::default(),
            bottom_hole_effective_mm: 0.0,
            bottom_hole_clamped: false,
            bottom_warning: String::new(),
            transmittance_appearance: TransmittanceAppearance::default(),
            transmittance_rgba: vec![255u8; TRANS_MAP_WIDTH * TRANS_MAP_HEIGHT * 4],
            transmittance_meta: TransmittanceMeta::default(),
            weave_params: WeaveParams::default(),
            cooling_config: CoolingConfig::default(),
            quality_config: PrintQualityConfig::default(),
            calibration: CalibrationProfile::x2d_default(),
            material_a: "pla_basic".to_string(),
            material_b: "pla_basic".to_string(),
            print_telemetry: PrintTelemetry::default(),
            brush_stamps: Vec::new(),
            base_layers: Vec::new(),
            active_layers: Vec::new(),
            toolpath_ir: ToolpathIR::default(),
            imported_gcode_bounds: None,
            imported_gcode_layers: 0,
            imported_gcode_exceeds: false,
            proxy_base_layers: Vec::new(),
            proxy_active_layers: Vec::new(),
            clay_proxy: ClayProxyMesh::default(),
            image: GrayscaleImage::demo_pattern(0),
            solid_a: SolidMesh::default(),
            solid_b: SolidMesh::default(),
        }
    }

    /// Generates a revolved vessel from flat `[r0, z0, r1, z1, ...]` control points.
    pub fn load_vessel(
        &mut self,
        control_points_rz: &[f32],
        radial_segments: u32,
        vertical_subdivisions: u32,
    ) -> Result<JsValue, JsValue> {
        let mesh = build_vessel_mesh(control_points_rz, radial_segments, vertical_subdivisions)?;
        self.source_label = "Parametric Vessel".to_string();
        self.mesh = Some(mesh);
        self.clear_derived();
        self.summary_js()
    }

    /// Imports a Binary or ASCII STL byte buffer and centers it on the X2D build plate.
    pub fn load_stl(&mut self, file_name: &str, bytes: &[u8]) -> Result<JsValue, JsValue> {
        let mesh = parse_stl(bytes)?;
        self.source_label = format!("STL: {file_name}");
        self.mesh = Some(mesh);
        self.clear_derived();
        self.summary_js()
    }

    /// Branch C: Imports an external `.gcode` file directly into `ToolpathIR` and sweeps
    /// dual-color 6-gon extruded bead meshes for immediate 3D / Lit Mode / Showcase rendering.
    pub fn load_gcode(&mut self, file_name: &str, gcode_text: &str) -> Result<JsValue, JsValue> {
        let imported = parse_gcode_to_ir(gcode_text)?;
        self.source_label = format!("G-code: {file_name}");
        self.mesh = None;
        self.clear_derived();
        self.imported_gcode_bounds = Some(imported.bounds_mm);
        self.imported_gcode_layers = imported.layer_count;
        self.imported_gcode_exceeds = imported.exceeds_build_volume;
        self.toolpath_ir = imported.ir;
        self.solid_a = sweep_ir_to_solid_mesh(&self.toolpath_ir, 0);
        self.solid_b = sweep_ir_to_solid_mesh(&self.toolpath_ir, 1);
        self.recompute_transmittance_map();
        self.recompute_print_telemetry();
        self.summary_js()
    }

    /// Generates a Bambu Lab X2D 4-zone Step-Depth Calibration Coupon (25% / 40% / 55% / 70% nozzle).
    pub fn load_calibration_coupon(
        &mut self,
        nozzle_mm: f32,
        layer_height_mm: f32,
        wall_thickness_mm: f32,
        hidden_seam_mm: f32,
    ) -> Result<JsValue, JsValue> {
        self.line_width_mm = nozzle_mm;
        self.layer_height_mm = layer_height_mm;
        self.wall_thickness_mm = wall_thickness_mm.clamp(0.6, 5.0);
        self.hidden_seam_mm = hidden_seam_mm.clamp(0.0, 0.5);
        self.max_bridge_span_mm = 0.0;
        self.macro_bounds_mm = None;
        self.max_macro_overhang_deg = 0.0;
        self.macro_overhang_level = 0;
        self.brush_stamps.clear();

        let (mesh, layers) = build_calibration_coupon(nozzle_mm, layer_height_mm);
        self.source_label = format!("Calibration Coupon ({nozzle_mm:.1}mm)");
        self.mesh = Some(mesh);
        self.base_layers = layers.clone();
        self.active_layers = layers;
        self.toolpath_ir = build_toolpath_ir(
            &self.active_layers,
            self.layer_height_mm,
            WeaveParams {
                enabled: false,
                ..WeaveParams::default()
            },
        );
        self.proxy_base_layers = build_proxy_base_layers(&self.base_layers);
        self.proxy_active_layers = self.proxy_base_layers.clone();
        self.clay_proxy = build_clay_proxy_mesh(&self.proxy_active_layers, self.line_width_mm);

        self.solid_a = solidify_layers(
            &self.active_layers,
            self.layer_height_mm,
            self.wall_thickness_mm,
            true,
            self.hidden_seam_mm,
        );
        self.solid_b = solidify_layers(
            &self.active_layers,
            self.layer_height_mm,
            self.wall_thickness_mm,
            false,
            self.hidden_seam_mm,
        );
        self.recompute_transmittance_map();
        self.recompute_print_telemetry();
        self.summary_js()
    }

    /// Loads an 8-bit grayscale image buffer (`width * height` bytes) for halftone sampling.
    pub fn set_image_luma(
        &mut self,
        width: u32,
        height: u32,
        pixels: &[u8],
    ) -> Result<(), JsValue> {
        let img = GrayscaleImage::new(width, height, pixels.to_vec()).ok_or_else(|| {
            StudioError::InvalidParameter {
                name: "pixels",
                reason: "grayscale buffer length must equal width * height".to_string(),
            }
        })?;
        self.image = img;
        Ok(())
    }

    /// Generates a horizontally seamless procedural / organic / Kumiko texture:
    /// Basic: `0=Wave, 1=Grad, 2=Check`;
    /// Organic Noise: `3=Noise, 4=Voronoi, 8=DomainWarp, 9=Ridged, 10=Billow, 11=Topo, 12=WorleyF1, 13=Turing, 14=Stipple, 15=Crackle`;
    /// Kumiko: `5=Asanoha, 6=Kikko, 7=Diamond`.
    pub fn set_procedural_texture(
        &mut self,
        kind: u8,
        scale: f32,
        seed: u32,
        rib_thickness: f32,
    ) {
        self.image = GrayscaleImage::procedural(kind, scale, seed, rib_thickness);
    }

    /// Configures watertight perforation / open-pore cutout parameters.
    pub fn set_perforation_params(
        &mut self,
        enabled: bool,
        cutout_threshold: f32,
        solid_base_mm: f32,
        solid_rim_mm: f32,
    ) {
        self.perforation_params = PerforationParams {
            enabled,
            cutout_threshold: cutout_threshold.clamp(0.0, 0.70),
            solid_base_mm: solid_base_mm.clamp(0.0, 60.0),
            solid_rim_mm: solid_rim_mm.clamp(0.0, 40.0),
        };
    }

    /// Configures optional Bottom / Base structure (`0=Open`, `1=SolidFloor`, `2=LampBasePlate`).
    pub fn set_bottom_config(&mut self, mode: u8, thickness_mm: f32, hole_diameter_mm: f32) {
        self.bottom_config = BottomConfig {
            mode: BottomMode::from_u8(mode),
            thickness_mm: thickness_mm.clamp(0.6, 4.0),
            hole_diameter_mm: hole_diameter_mm.clamp(8.0, 120.0),
        };
    }

    /// Configures Dual-Color Weave / Knit toolpath IR parameters (Phase 8.1).
    /// `z_amp_mm` is strictly clamped to `<= 1.5 mm` for Bambu Lab X2D dual-nozzle clearance.
    #[allow(clippy::too_many_arguments)]
    pub fn set_weave_params(
        &mut self,
        enabled: bool,
        pattern_mode: u8,
        frequency: u32,
        amplitude_mm: f32,
        crest_flow: f32,
        valley_flow: f32,
        crest_speed_ratio: f32,
        z_amp_mm: f32,
        droop_enabled: bool,
        droop_strength: f32,
    ) {
        self.weave_params = WeaveParams {
            enabled,
            pattern: WeavePattern::from_u8(pattern_mode),
            frequency: frequency.clamp(2, 64),
            amplitude_mm: amplitude_mm.clamp(0.0, 6.0),
            crest_flow: crest_flow.clamp(1.0, 2.4),
            valley_flow: valley_flow.clamp(0.7, 1.2),
            crest_speed_ratio: crest_speed_ratio.clamp(0.3, 1.0),
            z_amp_mm: z_amp_mm.clamp(0.0, 1.5),
            droop_enabled,
            droop_strength: droop_strength.clamp(0.0, 2.0),
            base_feedrate_mm_min: 2700.0,
        };
    }

    /// Configures Phase 8.5 Macro Shape Family & Cross-Section Modulator parameters.
    /// Applied to base contours BEFORE Clay Sculpt, Mural Halftone, Kumiko, and Weave.
    #[allow(clippy::too_many_arguments)]
    pub fn set_macro_shape_params(
        &mut self,
        cross_section_mode: u8,
        squareness: f32,
        polygon_sides: u32,
        polygon_rounding: f32,
        global_twist_turns: f32,
        family_mode: u8,
        amplitude_mm: f32,
        freq_x: u32,
        freq_z: f32,
        sharpness: f32,
        family_twist_turns: f32,
        base_fade_mm: f32,
        rim_fade_mm: f32,
    ) {
        self.macro_shape_params = MacroShapeParams {
            cross_section: CrossSectionMode::from_u8(cross_section_mode),
            squareness: squareness.clamp(2.0, 10.0),
            polygon_sides: polygon_sides.clamp(3, 12),
            polygon_rounding: polygon_rounding.clamp(0.05, 1.0),
            global_twist_turns: global_twist_turns.clamp(-2.0, 2.0),
            family: ShapeFamily::from_u8(family_mode),
            amplitude_mm: amplitude_mm.clamp(0.0, 24.0),
            freq_x: freq_x.clamp(2, 64),
            freq_z: freq_z.clamp(1.0, 32.0),
            sharpness: sharpness.clamp(0.2, 4.0),
            family_twist_turns: family_twist_turns.clamp(-2.0, 2.0),
            base_fade_mm: base_fade_mm.clamp(0.0, 40.0),
            rim_fade_mm: rim_fade_mm.clamp(0.0, 40.0),
            min_radius_mm: 6.0,
        };
    }

    /// Configures Phase 8.6 Active Cooling (Bambu Lab X2D dual fan P1 + P2, overhang boost,
    /// overhang feedrate slowdown, and first-layer adhesion protection).
    #[allow(clippy::too_many_arguments)]
    pub fn set_cooling_config(
        &mut self,
        turbo_mode: bool,
        part_fan_pct: u8,
        aux_fan_pct: u8,
        overhang_boost: bool,
        overhang_threshold_deg: f32,
        overhang_slowdown_pct: u8,
        disable_first_layers: u8,
    ) {
        self.cooling_config = CoolingConfig {
            turbo_mode,
            part_fan_pct: part_fan_pct.min(100),
            aux_fan_pct: aux_fan_pct.min(100),
            overhang_boost,
            overhang_threshold_deg: overhang_threshold_deg.clamp(15.0, 75.0),
            overhang_slowdown_pct: overhang_slowdown_pct.clamp(25, 100),
            disable_first_layers: disable_first_layers.min(10),
        };
        self.recompute_print_telemetry();
    }

    /// Configures Phase 8.8 Print Quality / Speed Preset (`0=Standard`, `1=LampshadeFine`),
    /// `M204` acceleration, prime-tower-free internal prime tail, and post-swap slowdown.
    #[allow(clippy::too_many_arguments)]
    pub fn set_print_quality_config(
        &mut self,
        preset_mode: u8,
        base_print_speed_mm_s: f32,
        print_accel_mm_s2: f32,
        travel_speed_mm_s: f32,
        internal_prime_tail_mm: f32,
        post_swap_slowdown_mm: f32,
        max_volumetric_speed_mm3_s: f32,
    ) -> Result<JsValue, JsValue> {
        self.quality_config = PrintQualityConfig {
            preset: SpeedPreset::from_u8(preset_mode),
            base_print_speed_mm_s: base_print_speed_mm_s.clamp(15.0, 150.0),
            print_accel_mm_s2: print_accel_mm_s2.clamp(500.0, 15_000.0),
            travel_speed_mm_s: travel_speed_mm_s.clamp(200.0, 400.0),
            min_speed_floor_mm_s: 15.0,
            max_volumetric_speed_mm3_s: max_volumetric_speed_mm3_s.clamp(0.0, 30.0),
            internal_prime_tail_mm: internal_prime_tail_mm.clamp(0.0, 12.0),
            post_swap_slowdown_mm: post_swap_slowdown_mm.clamp(0.0, 15.0),
            post_swap_speed_mult: self.calibration.toolchange.post_swap_speed_mult,
        };
        self.recompute_print_telemetry();
        self.get_print_telemetry()
    }

    /// Returns the active empirical `CalibrationProfile` (time, toolchange, and optical constants).
    pub fn get_calibration_profile(&self) -> Result<JsValue, JsValue> {
        serde_wasm_bindgen::to_value(&self.calibration)
            .map_err(|err| StudioError::Serialization(err.to_string()).into())
    }

    /// Updates the active empirical `CalibrationProfile` from a partial or full JSON object,
    /// sanitizing every constant and immediately refreshing transmittance map and print telemetry.
    pub fn set_calibration_profile(&mut self, profile_js: JsValue) -> Result<JsValue, JsValue> {
        let parsed: CalibrationProfile = serde_wasm_bindgen::from_value(profile_js)
            .map_err(|err| StudioError::Serialization(err.to_string()))?;
        self.calibration = parsed.sanitized();
        self.quality_config.post_swap_speed_mult = self.calibration.toolchange.post_swap_speed_mult;
        self.recompute_transmittance_map();
        self.recompute_print_telemetry();
        self.get_calibration_profile()
    }

    /// Resets the empirical `CalibrationProfile` back to the Bambu Lab X2D baseline.
    pub fn reset_calibration_profile(&mut self) -> Result<JsValue, JsValue> {
        self.calibration = CalibrationProfile::x2d_default();
        self.quality_config.post_swap_speed_mult = self.calibration.toolchange.post_swap_speed_mult;
        self.recompute_transmittance_map();
        self.recompute_print_telemetry();
        self.get_calibration_profile()
    }

    /// Updates filament material keys for T0 (Color A) and T1 (Color B) to compute accurate
    /// density-based gram weights and per-material optical absorption multipliers.
    pub fn set_filament_materials(
        &mut self,
        material_a: &str,
        material_b: &str,
    ) -> Result<JsValue, JsValue> {
        self.material_a = material_a.trim().to_string();
        self.material_b = material_b.trim().to_string();
        self.recompute_transmittance_map();
        self.recompute_print_telemetry();
        self.get_print_telemetry()
    }

    /// Returns the unified Phase 8.7 `PrintTelemetry` (trapezoidal time, split grams/meters,
    /// X2D dual-nozzle toolchanges, and explicit 256×256×260 mm fit check).
    pub fn get_print_telemetry(&self) -> Result<JsValue, JsValue> {
        serde_wasm_bindgen::to_value(&self.print_telemetry)
            .map_err(|err| StudioError::Serialization(err.to_string()).into())
    }

    /// Updates Lit Mode filament colors & translucencies and regenerates the `256 x 128`
    /// cylindrical transmittance map (`128 KB`) without re-slicing.
    #[allow(clippy::too_many_arguments)]
    pub fn set_lit_appearance(
        &mut self,
        r_a: f32,
        g_a: f32,
        b_a: f32,
        r_b: f32,
        g_b: f32,
        b_b: f32,
        trans_a: f32,
        trans_b: f32,
    ) {
        self.transmittance_appearance = TransmittanceAppearance {
            color_a: [r_a.clamp(0.0, 1.0), g_a.clamp(0.0, 1.0), b_a.clamp(0.0, 1.0)],
            color_b: [r_b.clamp(0.0, 1.0), g_b.clamp(0.0, 1.0), b_b.clamp(0.0, 1.0)],
            trans_a: trans_a.clamp(0.0, 1.0),
            trans_b: trans_b.clamp(0.0, 1.0),
        };
        self.recompute_transmittance_map();
    }

    /// Returns the `256 x 128` RGBA cylindrical transmittance map (`131,072` bytes).
    pub fn get_transmittance_map(&self) -> Vec<u8> {
        self.transmittance_rgba.clone()
    }

    /// Returns cylindrical bounding metadata (`min_z_mm`, `max_z_mm`, `effective_radius_mm`,
    /// `bottom_mode`, `bottom_hole_radius_mm`, `is_cylindrical_compatible`).
    pub fn get_transmittance_meta(&self) -> Result<JsValue, JsValue> {
        serde_wasm_bindgen::to_value(&self.transmittance_meta)
            .map_err(|err| StudioError::Serialization(err.to_string()).into())
    }

    /// Returns the unified PBR + Beer-Lambert optical profile for any filament key
    /// (`pla_basic`, `petg_translucent`, `matte_pla`, `silk_pla`, `pla_wood`, `pla_cf`, `pa6_cf`).
    pub fn get_filament_optical_profile(&self, material_key: &str) -> Result<JsValue, JsValue> {
        let profile = FilamentOpticalProfile::from_material_key(material_key);
        serde_wasm_bindgen::to_value(&profile)
            .map_err(|err| StudioError::Serialization(err.to_string()).into())
    }

    /// Returns the active grayscale texture dimensions `[width, height]`.
    pub fn get_image_dims(&self) -> Vec<u32> {
        vec![self.image.width, self.image.height]
    }

    /// Returns the active 8-bit grayscale texture bytes for exact thumbnail rendering in JS.
    pub fn get_image_luma(&self) -> Vec<u8> {
        self.image.pixels.clone()
    }

    /// Updates Clay Studio Pro parametric sculpting modifiers.
    #[allow(clippy::too_many_arguments)]
    pub fn set_sculpt_params(
        &mut self,
        non_planar_amp_mm: f32,
        non_planar_freq: u32,
        non_planar_twist: f32,
        every_n_points: u32,
        every_n_layers: u32,
        pattern_spiral_shift: i32,
        pattern_push_mm: f32,
        pattern_width_boost_mm: f32,
    ) {
        self.sculpt_params = SculptParams {
            non_planar_amp_mm: non_planar_amp_mm.clamp(0.0, 12.0),
            non_planar_freq: non_planar_freq.min(32),
            non_planar_twist: non_planar_twist.clamp(-10.0, 10.0),
            every_n_points: every_n_points.clamp(1, 32),
            every_n_layers: every_n_layers.clamp(1, 32),
            pattern_spiral_shift: pattern_spiral_shift.clamp(-8, 8),
            pattern_push_mm: pattern_push_mm.clamp(-6.0, 6.0),
            pattern_width_boost_mm: pattern_width_boost_mm.clamp(0.0, 1.6),
        };
    }

    /// Rebuilds ONLY the lightweight (~13k tris) smooth Clay Proxy mesh for 60fps sculpting
    /// and returns a fresh `SceneSummary` (with updated macro bounds & overhang guard).
    pub fn rebuild_clay_proxy(&mut self) -> Result<JsValue, JsValue> {
        self.rebuild_clay_proxy_internal(true)?;
        self.summary_js()
    }

    fn rebuild_clay_proxy_internal(&mut self, update_macro_telemetry: bool) -> Result<(), StudioError> {
        let mesh = self.mesh.as_ref().ok_or(StudioError::NoMeshLoaded)?;
        let macro_proxy = apply_macro_shape(
            &self.proxy_base_layers,
            mesh.bounds_mm,
            (self.resample_spacing_mm * 1.4).max(2.0),
            self.macro_shape_params,
            Some(PROXY_RING_PTS),
        );
        if update_macro_telemetry {
            self.macro_bounds_mm = if self.macro_shape_params.is_active() {
                Some(macro_proxy.bounds_mm)
            } else {
                None
            };
            self.max_macro_overhang_deg = macro_proxy.max_overhang_deg;
            self.macro_overhang_level = macro_proxy.overhang_level;
        }
        self.proxy_active_layers = apply_sculpt_modifiers(
            &macro_proxy.layers,
            macro_proxy.bounds_mm,
            self.layer_height_mm,
            self.sculpt_params,
            &self.brush_stamps,
        );
        self.clay_proxy = build_clay_proxy_mesh(&self.proxy_active_layers, self.line_width_mm);
        if update_macro_telemetry {
            self.recompute_print_telemetry();
        }
        Ok(())
    }

    /// Fast incremental 60fps brush stamp updating ONLY the lightweight Clay Proxy mesh in-place.
    pub fn stamp_brush_proxy(
        &mut self,
        cx: f32,
        cy: f32,
        cz: f32,
        radius_mm: f32,
        strength_mm: f32,
        mode: u8,
    ) -> usize {
        let stamp = BrushStamp {
            cx,
            cy,
            cz,
            radius_mm: radius_mm.clamp(2.0, 80.0),
            strength_mm: strength_mm.clamp(0.05, 8.0),
            mode: BrushMode::from_u8(mode),
        };
        self.brush_stamps.push(stamp);

        if !self.proxy_active_layers.is_empty() {
            apply_single_stamp_in_place(&mut self.proxy_active_layers, &self.proxy_base_layers, stamp);
            self.clay_proxy = build_clay_proxy_mesh(&self.proxy_active_layers, self.line_width_mm);
        }
        self.brush_stamps.len()
    }

    pub fn undo_brush_stamps(&mut self, count: usize) -> usize {
        let new_len = self.brush_stamps.len().saturating_sub(count);
        self.brush_stamps.truncate(new_len);
        let _ = self.rebuild_clay_proxy_internal(true);
        self.brush_stamps.len()
    }

    pub fn clear_brush_stamps(&mut self) {
        self.brush_stamps.clear();
        let _ = self.rebuild_clay_proxy_internal(true);
    }

    pub fn brush_stamp_count(&self) -> usize {
        self.brush_stamps.len()
    }

    /// Slices the currently loaded mesh horizontally and builds the lightweight Clay Proxy.
    pub fn slice_horizontal(
        &mut self,
        layer_height_mm: f32,
        resample_spacing_mm: f32,
        line_width_mm: f32,
    ) -> Result<JsValue, JsValue> {
        let mesh = self.mesh.as_ref().ok_or(StudioError::NoMeshLoaded)?;
        self.layer_height_mm = layer_height_mm;
        self.line_width_mm = line_width_mm;
        self.resample_spacing_mm = resample_spacing_mm.clamp(0.4, 8.0);
        self.base_layers =
            slice_mesh_horizontal(mesh, layer_height_mm, resample_spacing_mm, line_width_mm)?;
        self.active_layers = self.base_layers.clone();
        self.toolpath_ir = ToolpathIR::default();
        self.proxy_base_layers = build_proxy_base_layers(&self.base_layers);
        self.solid_a = SolidMesh::default();
        self.solid_b = SolidMesh::default();
        self.max_bridge_span_mm = 0.0;
        self.macro_bounds_mm = None;
        self.max_macro_overhang_deg = 0.0;
        self.macro_overhang_level = 0;
        self.rebuild_clay_proxy_internal(true)?;
        self.summary_js()
    }

    /// Runs the full high-resolution non-destructive toolpath pipeline:
    /// `base_layers` -> Phase 8.5 Macro Shape (CrossSection + Family + Resample + True Normals)
    /// -> Clay Sculpt -> Mural Halftone & Kumiko Perforations
    /// -> Unified `ToolpathIR` (with optional Dual-Color Weave/Knit + Droop)
    /// -> Dual-Color Solidification (Swept 6-gon Capsule in Weave Mode, or Structural Wall in Halftone Mode).
    #[allow(clippy::too_many_arguments)]
    pub fn apply_halftone_and_solidify(
        &mut self,
        step_depth_mm: f32,
        contrast: f32,
        invert: bool,
        repeat_x: f32,
        phase_x: f32,
        projection_mode: u8,
        micro_mode: u8,
        micro_amp_mm: f32,
        micro_freq: f32,
        wall_thickness_mm: f32,
        hidden_seam_mm: f32,
    ) -> Result<JsValue, JsValue> {
        let mesh = self.mesh.as_ref().ok_or(StudioError::NoMeshLoaded)?;
        self.wall_thickness_mm = wall_thickness_mm.clamp(0.6, 5.0);
        self.hidden_seam_mm = hidden_seam_mm.clamp(0.0, 0.5);

        // Layer 1: Macro Shape (Cross-Section + 6 Shape Families + Arc-Length Resample + Tangent Normals)
        let macro_res = apply_macro_shape(
            &self.base_layers,
            mesh.bounds_mm,
            self.resample_spacing_mm,
            self.macro_shape_params,
            None,
        );
        self.macro_bounds_mm = if self.macro_shape_params.is_active() {
            Some(macro_res.bounds_mm)
        } else {
            None
        };
        self.max_macro_overhang_deg = macro_res.max_overhang_deg;
        self.macro_overhang_level = macro_res.overhang_level;

        let sculpted = apply_sculpt_modifiers(
            &macro_res.layers,
            macro_res.bounds_mm,
            self.layer_height_mm,
            self.sculpt_params,
            &self.brush_stamps,
        );

        // Automatically mask perforations through the bottom floor thickness so the base stays watertight.
        let mut eff_perforation = self.perforation_params;
        if self.bottom_config.mode != BottomMode::Open {
            eff_perforation.solid_base_mm = eff_perforation
                .solid_base_mm
                .max(self.bottom_config.thickness_mm);
        }

        let params = HalftoneParams {
            step_depth_mm: step_depth_mm.clamp(0.0, 2.0),
            contrast: contrast.clamp(0.1, 4.0),
            invert,
            repeat_x: repeat_x.clamp(0.25, 16.0),
            phase_x,
            projection: ProjectionMode::from_u8(projection_mode),
            micro_mode: MicroTextureMode::from_u8(micro_mode),
            micro_amp_mm: micro_amp_mm.clamp(0.0, 2.0),
            micro_freq: micro_freq.clamp(0.0, 64.0),
            perforation: eff_perforation,
        };

        let (displaced, max_gap) =
            apply_halftone_displacement(&sculpted, macro_res.bounds_mm, &self.image, params);
        self.active_layers = displaced;
        self.max_bridge_span_mm = max_gap;

        // Generate optional concentric bottom floor / lamp base plate from macro contours
        // (before halftone bumps or weave overhangs) so the base adheres flat to the build plate.
        let bottom_res = generate_bottom_floor(
            &macro_res.layers,
            self.layer_height_mm,
            self.line_width_mm,
            self.wall_thickness_mm,
            self.bottom_config,
            self.weave_params.base_feedrate_mm_min,
        );
        self.bottom_hole_effective_mm = bottom_res.effective_hole_diameter_mm;
        self.bottom_hole_clamped = bottom_res.hole_clamped;
        self.bottom_warning = bottom_res.warning;
        self.bottom_ir = bottom_res.bottom_ir;

        // Build unified ToolpathIR (shared by Branch A preview & Step 8.2 Branch B G-code export).
        self.toolpath_ir = build_toolpath_ir_with_bottom(
            &self.active_layers,
            self.layer_height_mm,
            self.weave_params,
            &bottom_res.per_layer_segments,
        );

        if self.weave_params.enabled {
            // Branch A: Zero-roundtrip swept 6-gon capsule mesh with dynamic width & gravity droop.
            self.solid_a = sweep_ir_to_solid_mesh(&self.toolpath_ir, 0);
            self.solid_b = sweep_ir_to_solid_mesh(&self.toolpath_ir, 1);
        } else {
            self.solid_a = solidify_layers(
                &self.active_layers,
                self.layer_height_mm,
                self.wall_thickness_mm,
                true,
                self.hidden_seam_mm,
            );
            if !self.bottom_ir.segments.is_empty() {
                let floor_mesh = sweep_ir_to_solid_mesh(&self.bottom_ir, 0);
                self.solid_a.append(&floor_mesh);
            }
            self.solid_b = solidify_layers(
                &self.active_layers,
                self.layer_height_mm,
                self.wall_thickness_mm,
                false,
                self.hidden_seam_mm,
            );
        }
        self.rebuild_clay_proxy_internal(false)?;
        self.recompute_transmittance_map();
        self.recompute_print_telemetry();

        self.summary_js()
    }

    /// Exports the dual-color solidified meshes as a standard `.3mf` byte archive.
    pub fn export_3mf(
        &self,
        color_a_hex: &str,
        color_b_hex: &str,
    ) -> Result<Vec<u8>, JsValue> {
        if self.active_layers.is_empty() && self.toolpath_ir.segments.is_empty() {
            return Err(StudioError::NoMeshLoaded.into());
        }
        if self.weave_params.enabled || self.active_layers.is_empty() {
            return export_dual_color_3mf(&self.solid_a, &self.solid_b, color_a_hex, color_b_hex)
                .map_err(Into::into);
        }
        let mut export_a = solidify_for_3mf(
            &self.active_layers,
            self.layer_height_mm,
            self.wall_thickness_mm,
            true,
            self.hidden_seam_mm,
        );
        if !self.bottom_ir.segments.is_empty() {
            let floor_mesh = sweep_ir_to_solid_mesh(&self.bottom_ir, 0);
            export_a.append(&floor_mesh);
        }
        let export_b = solidify_for_3mf(
            &self.active_layers,
            self.layer_height_mm,
            self.wall_thickness_mm,
            false,
            self.hidden_seam_mm,
        );
        export_dual_color_3mf(&export_a, &export_b, color_a_hex, color_b_hex).map_err(Into::into)
    }

    /// Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`
    /// with default X2D Start / Toolchange / End templates.
    pub fn export_gcode(&self) -> Result<String, JsValue> {
        let defaults = GcodeTemplates::default();
        self.export_gcode_with_templates(
            &defaults.start_gcode,
            &defaults.toolchange_gcode,
            &defaults.end_gcode,
        )
    }

    /// Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`
    /// using user-edited Start / Toolchange / End G-code templates and X2D bounds validation.
    pub fn export_gcode_with_templates(
        &self,
        start_gcode: &str,
        toolchange_gcode: &str,
        end_gcode: &str,
    ) -> Result<String, JsValue> {
        if self.toolpath_ir.segments.is_empty() {
            return Err(StudioError::NoMeshLoaded.into());
        }
        let mut cfg = GcodeConfig::default_for(self.line_width_mm, self.layer_height_mm);
        cfg.cooling = self.cooling_config;
        cfg.quality = self.quality_config;
        let templates = GcodeTemplates {
            start_gcode: start_gcode.to_string(),
            toolchange_gcode: toolchange_gcode.to_string(),
            end_gcode: end_gcode.to_string(),
        };
        export_ir_gcode(&self.toolpath_ir, &cfg, &templates).map_err(Into::into)
    }

    /// Lightweight Clay Proxy mesh buffers.
    pub fn get_clay_positions(&self) -> Vec<f32> {
        self.clay_proxy.positions.clone()
    }
    pub fn get_clay_normals(&self) -> Vec<f32> {
        self.clay_proxy.normals.clone()
    }
    pub fn get_clay_colors(&self) -> Vec<f32> {
        self.clay_proxy.colors.clone()
    }
    pub fn get_clay_indices(&self) -> Vec<u32> {
        self.clay_proxy.indices.clone()
    }

    /// Base input mesh buffers.
    pub fn get_mesh_positions(&self) -> Vec<f32> {
        self.mesh
            .as_ref()
            .map(TriangleMesh::flat_positions)
            .unwrap_or_default()
    }
    pub fn get_mesh_normals(&self) -> Vec<f32> {
        self.mesh
            .as_ref()
            .map(TriangleMesh::flat_normals)
            .unwrap_or_default()
    }

    /// Centerline slice buffers (falls back to `ToolpathIR` segments in Weave / Imported G-code modes).
    pub fn get_slice_segments_a(&self) -> Vec<f32> {
        if self.weave_params.enabled || self.active_layers.is_empty() {
            self.pack_ir_line_segments(0)
        } else {
            pack_slice_line_segments(&self.active_layers, true)
        }
    }
    pub fn get_slice_segments_b(&self) -> Vec<f32> {
        if self.weave_params.enabled || self.active_layers.is_empty() {
            self.pack_ir_line_segments(1)
        } else {
            pack_slice_line_segments(&self.active_layers, false)
        }
    }

    fn pack_ir_line_segments(&self, tool_id: u8) -> Vec<f32> {
        let mut out = Vec::new();
        for seg in &self.toolpath_ir.segments {
            if seg.tool_id == tool_id {
                out.extend_from_slice(&seg.p0);
                out.extend_from_slice(&seg.p1);
            }
        }
        out
    }

    /// Solidified Color A (odd layers / T0) geometry buffers.
    pub fn get_solid_positions_a(&self) -> Vec<f32> {
        self.solid_a.positions.clone()
    }
    pub fn get_solid_normals_a(&self) -> Vec<f32> {
        self.solid_a.normals.clone()
    }
    pub fn get_solid_indices_a(&self) -> Vec<u32> {
        self.solid_a.indices.clone()
    }
    pub fn get_solid_optical_thickness_a(&self) -> Vec<f32> {
        self.solid_a.optical_thickness.clone()
    }

    /// Solidified Color B (even layers / T1) geometry buffers.
    pub fn get_solid_positions_b(&self) -> Vec<f32> {
        self.solid_b.positions.clone()
    }
    pub fn get_solid_normals_b(&self) -> Vec<f32> {
        self.solid_b.normals.clone()
    }
    pub fn get_solid_indices_b(&self) -> Vec<u32> {
        self.solid_b.indices.clone()
    }
    pub fn get_solid_optical_thickness_b(&self) -> Vec<f32> {
        self.solid_b.optical_thickness.clone()
    }

    fn clear_derived(&mut self) {
        self.brush_stamps.clear();
        self.base_layers.clear();
        self.active_layers.clear();
        self.toolpath_ir = ToolpathIR::default();
        self.bottom_ir = ToolpathIR::default();
        self.bottom_hole_effective_mm = 0.0;
        self.bottom_hole_clamped = false;
        self.bottom_warning.clear();
        self.transmittance_rgba.fill(255);
        self.transmittance_meta = TransmittanceMeta::default();
        self.imported_gcode_bounds = None;
        self.imported_gcode_layers = 0;
        self.imported_gcode_exceeds = false;
        self.macro_bounds_mm = None;
        self.max_macro_overhang_deg = 0.0;
        self.macro_overhang_level = 0;
        self.proxy_base_layers.clear();
        self.proxy_active_layers.clear();
        self.clay_proxy = ClayProxyMesh::default();
        self.solid_a = SolidMesh::default();
        self.solid_b = SolidMesh::default();
        self.max_bridge_span_mm = 0.0;
        self.print_telemetry = PrintTelemetry::default();
    }

    fn recompute_transmittance_map(&mut self) {
        let is_stl = self.source_label.starts_with("STL:");
        let (rgba, meta) = build_transmittance_map_with_calibration(
            &self.active_layers,
            &self.toolpath_ir,
            self.weave_params.enabled,
            self.layer_height_mm,
            self.line_width_mm,
            self.wall_thickness_mm,
            self.bottom_config.thickness_mm,
            self.perforation_params.enabled,
            self.bottom_config.mode,
            self.bottom_hole_effective_mm,
            is_stl,
            self.transmittance_appearance,
            &self.material_a,
            &self.material_b,
            &self.calibration.optical,
        );
        self.transmittance_rgba = rgba;
        self.transmittance_meta = meta;
    }

    fn recompute_print_telemetry(&mut self) {
        let bbox_mm = if let Some(m) = self.mesh.as_ref() {
            self.macro_bounds_mm.unwrap_or(m.bounds_mm)
        } else if let Some(b) = self.imported_gcode_bounds {
            b
        } else {
            [0.0, 0.0, 0.0]
        };
        let layer_count = if !self.active_layers.is_empty() {
            self.active_layers.len()
        } else {
            self.imported_gcode_layers
        };
        self.print_telemetry = estimate_print_telemetry_with_calibration(
            &self.toolpath_ir,
            bbox_mm,
            layer_count,
            self.max_macro_overhang_deg,
            &self.material_a,
            &self.material_b,
            self.cooling_config,
            self.quality_config,
            &self.calibration.time,
        );
    }

    fn summary_js(&self) -> Result<JsValue, JsValue> {
        let summary = self.build_summary();
        serde_wasm_bindgen::to_value(&summary)
            .map_err(|err| StudioError::Serialization(err.to_string()).into())
    }

    fn build_summary(&self) -> SceneSummary {
        let (triangle_count, bounds_mm, exceeds_build_volume) = if let Some(m) = self.mesh.as_ref() {
            let b = self.macro_bounds_mm.unwrap_or(m.bounds_mm);
            let exceeds = b[0] > types::X2D_MAX_X_MM
                || b[1] > types::X2D_MAX_Y_MM
                || b[2] > types::X2D_MAX_Z_MM;
            (m.triangles.len(), b, exceeds)
        } else if let Some(b) = self.imported_gcode_bounds {
            (0, b, self.imported_gcode_exceeds)
        } else {
            (0, [0.0, 0.0, 0.0], false)
        };

        let contour_count: usize = self.active_layers.iter().map(|l| l.contours.len()).sum();
        let total_points: usize = self
            .active_layers
            .iter()
            .flat_map(|l| l.contours.iter())
            .map(|c| c.points.len())
            .sum();
        let layer_count = if !self.active_layers.is_empty() {
            self.active_layers.len()
        } else {
            self.imported_gcode_layers
        };

        SceneSummary {
            source_label: self.source_label.clone(),
            triangle_count,
            bounds_mm,
            exceeds_build_volume,
            layer_count,
            contour_count,
            total_points,
            solid_triangles_a: self.solid_a.indices.len() / 3,
            solid_triangles_b: self.solid_b.indices.len() / 3,
            max_bridge_span_mm: self.max_bridge_span_mm,
            ir_segment_count: self.toolpath_ir.segments.len(),
            max_macro_overhang_deg: self.max_macro_overhang_deg,
            macro_overhang_level: self.macro_overhang_level,
            bottom_hole_effective_mm: self.bottom_hole_effective_mm,
            bottom_hole_clamped: self.bottom_hole_clamped,
            bottom_warning: self.bottom_warning.clone(),
        }
    }
}

impl Default for StudioEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_switch_clears_brush_stamps_while_failed_load_preserves_them() {
        let mut engine = StudioEngine::new();
        let profile = [25.0, 0.0, 25.0, 40.0];
        engine.mesh = Some(build_vessel_mesh(&profile, 24, 8).expect("valid vessel"));
        engine.stamp_brush_proxy(25.0, 0.0, 20.0, 12.0, 1.5, 0);
        assert_eq!(engine.brush_stamp_count(), 1);

        assert!(parse_stl(b"solid empty\nendsolid empty\n").is_err());
        assert_eq!(engine.brush_stamp_count(), 1);

        engine.clear_derived();
        assert_eq!(engine.brush_stamp_count(), 0);
    }
}
