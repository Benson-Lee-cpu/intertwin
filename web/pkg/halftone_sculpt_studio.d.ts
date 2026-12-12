/* tslint:disable */
/* eslint-disable */

/**
 * Stateful WASM engine holding the active 3D mesh, sliced layers, unified ToolpathIR,
 * lightweight 60fps Clay Sculpt proxy, Clay Studio Pro sculpt modifiers + brush stamps,
 * Dual-Color Weave/Knit mode, Mural halftone & Kumiko perforations, and `.3mf` / `.gcode` exporters.
 */
export class StudioEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Runs the full high-resolution non-destructive toolpath pipeline:
     * `base_layers` -> Phase 8.5 Macro Shape (CrossSection + Family + Resample + True Normals)
     * -> Clay Sculpt -> Mural Halftone & Kumiko Perforations
     * -> Unified `ToolpathIR` (with optional Dual-Color Weave/Knit + Droop)
     * -> Dual-Color Solidification (Swept 6-gon Capsule in Weave Mode, or Structural Wall in Halftone Mode).
     */
    apply_halftone_and_solidify(step_depth_mm: number, contrast: number, invert: boolean, repeat_x: number, phase_x: number, projection_mode: number, micro_mode: number, micro_amp_mm: number, micro_freq: number, wall_thickness_mm: number, hidden_seam_mm: number): any;
    brush_stamp_count(): number;
    clear_brush_stamps(): void;
    /**
     * Exports the dual-color solidified meshes as a standard `.3mf` byte archive.
     */
    export_3mf(color_a_hex: string, color_b_hex: string): Uint8Array;
    /**
     * Exports a single lamp hardware part (`0 = LampBase`, `1 = CeilingRose`) as Bambu Studio `.3MF`.
     */
    export_assembly_part_3mf(part_id: number, color_hex: string): Uint8Array;
    /**
     * Exports a single lamp hardware part (`0 = LampBase`, `1 = CeilingRose`) as Binary `.STL`.
     */
    export_assembly_part_stl(part_id: number): Uint8Array;
    /**
     * Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`
     * with default X2D Start / Toolchange / End templates.
     */
    export_gcode(): string;
    /**
     * Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`
     * using user-edited Start / Toolchange / End G-code templates and X2D bounds validation.
     */
    export_gcode_with_templates(start_gcode: string, toolchange_gcode: string, end_gcode: string): string;
    get_assembly_base_indices(): Uint32Array;
    get_assembly_base_normals(): Float32Array;
    get_assembly_base_positions(): Float32Array;
    get_assembly_canopy_indices(): Uint32Array;
    get_assembly_canopy_normals(): Float32Array;
    get_assembly_canopy_positions(): Float32Array;
    get_assembly_summary(): any;
    /**
     * Returns the active empirical `CalibrationProfile` (time, toolchange, and optical constants).
     */
    get_calibration_profile(): any;
    get_clay_colors(): Float32Array;
    get_clay_indices(): Uint32Array;
    get_clay_normals(): Float32Array;
    /**
     * Lightweight Clay Proxy mesh buffers.
     */
    get_clay_positions(): Float32Array;
    /**
     * Returns Phase A toolpath diagnostics summary & per-layer scrubber metadata.
     */
    get_diagnostics_summary(): any;
    /**
     * Returns the unified PBR + Beer-Lambert optical profile for any filament key
     * (`pla_basic`, `petg_translucent`, `matte_pla`, `silk_pla`, `pla_wood`, `pla_cf`, `pa6_cf`).
     */
    get_filament_optical_profile(material_key: string): any;
    /**
     * Returns the active grayscale texture dimensions `[width, height]`.
     */
    get_image_dims(): Uint32Array;
    /**
     * Returns the active 8-bit grayscale texture bytes for exact thumbnail rendering in JS.
     */
    get_image_luma(): Uint8Array;
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `sliceLinesA` (`2` vertices per segment).
     */
    get_line_diag_colors_a(mode: number): Float32Array;
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `sliceLinesB` (`2` vertices per segment).
     */
    get_line_diag_colors_b(mode: number): Float32Array;
    /**
     * Cumulative line-vertex counts per layer for O(1) Layer Scrubber `setDrawRange` on `sliceLinesA`.
     */
    get_line_layer_vertex_ends_a(): Uint32Array;
    /**
     * Cumulative line-vertex counts per layer for O(1) Layer Scrubber `setDrawRange` on `sliceLinesB`.
     */
    get_line_layer_vertex_ends_b(): Uint32Array;
    get_mesh_normals(): Float32Array;
    /**
     * Base input mesh buffers (respecting `flipped_z` orientation).
     */
    get_mesh_positions(): Float32Array;
    /**
     * Returns the unified Phase 8.7 `PrintTelemetry` (trapezoidal time, split grams/meters,
     * X2D dual-nozzle toolchanges, and explicit 256×256×260 mm fit check).
     */
    get_print_telemetry(): any;
    /**
     * Centerline slice buffers (sorted monotonically by layer for O(1) Layer Scrubber & diagnostics).
     */
    get_slice_segments_a(): Float32Array;
    get_slice_segments_b(): Float32Array;
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `solid_a`.
     * `mode`: `1 = Speed heatmap`, `2 = Slowdown cause map`.
     */
    get_solid_diag_colors_a(mode: number): Float32Array;
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `solid_b`.
     */
    get_solid_diag_colors_b(mode: number): Float32Array;
    get_solid_indices_a(): Uint32Array;
    get_solid_indices_b(): Uint32Array;
    /**
     * Cumulative triangle-index counts per layer for O(1) Layer Scrubber `setDrawRange` on `solid_a`.
     */
    get_solid_layer_index_ends_a(): Uint32Array;
    /**
     * Cumulative triangle-index counts per layer for O(1) Layer Scrubber `setDrawRange` on `solid_b`.
     */
    get_solid_layer_index_ends_b(): Uint32Array;
    get_solid_normals_a(): Float32Array;
    get_solid_normals_b(): Float32Array;
    get_solid_optical_thickness_a(): Float32Array;
    get_solid_optical_thickness_b(): Float32Array;
    /**
     * Solidified Color A (odd layers / T0) geometry buffers.
     */
    get_solid_positions_a(): Float32Array;
    /**
     * Solidified Color B (even layers / T1) geometry buffers.
     */
    get_solid_positions_b(): Float32Array;
    /**
     * Returns the `256 x 128` RGBA cylindrical transmittance map (`131,072` bytes).
     */
    get_transmittance_map(): Uint8Array;
    /**
     * Returns cylindrical bounding metadata (`min_z_mm`, `max_z_mm`, `effective_radius_mm`,
     * `bottom_mode`, `bottom_hole_radius_mm`, `is_cylindrical_compatible`).
     */
    get_transmittance_meta(): any;
    is_flipped_upside_down(): boolean;
    /**
     * Generates a Bambu Lab X2D 4-zone Step-Depth Calibration Coupon (25% / 40% / 55% / 70% nozzle).
     */
    load_calibration_coupon(nozzle_mm: number, layer_height_mm: number, wall_thickness_mm: number, hidden_seam_mm: number): any;
    /**
     * Branch C: Imports an external `.gcode` file directly into `ToolpathIR` and sweeps
     * dual-color 6-gon extruded bead meshes for immediate 3D / Lit Mode / Showcase rendering.
     */
    load_gcode(file_name: string, gcode_text: string): any;
    /**
     * Imports a Binary or ASCII STL byte buffer and centers it on the X2D build plate.
     */
    load_stl(file_name: string, bytes: Uint8Array | number[]): any;
    /**
     * Generates a revolved vessel from flat `[r0, z0, r1, z1, ...]` control points.
     */
    load_vessel(control_points_rz: Float32Array | number[], radial_segments: number, vertical_subdivisions: number): any;
    constructor();
    /**
     * Rebuilds ONLY the lightweight (~13k tris) smooth Clay Proxy mesh for 60fps sculpting
     * and returns a fresh `SceneSummary` (with updated macro bounds & overhang guard).
     */
    rebuild_clay_proxy(): any;
    /**
     * Resets the 4×8 Cage lattice offsets back to zero.
     */
    reset_cage(): void;
    /**
     * Resets the empirical `CalibrationProfile` back to the Bambu Lab X2D baseline.
     */
    reset_calibration_profile(): any;
    /**
     * Configures optional Bottom / Base structure (`0=Open`, `1=SolidFloor`, `2=LampBasePlate`).
     */
    set_bottom_config(mode: number, thickness_mm: number, hole_diameter_mm: number): void;
    /**
     * Phase C: Configures the 4-ring × 8-point global lattice Cage deformation.
     * `offsets_mm` expects up to 32 radial offsets (`ring * 8 + point`).
     */
    set_cage_params(enabled: boolean, edge_smoothness: number, offsets_mm: Float32Array | number[]): void;
    /**
     * Updates the active empirical `CalibrationProfile` from a partial or full JSON object,
     * sanitizing every constant and immediately refreshing transmittance map and print telemetry.
     */
    set_calibration_profile(profile_js: any): any;
    /**
     * Configures Phase 8.6 Active Cooling (Bambu Lab X2D dual fan P1 + P2, overhang boost,
     * overhang feedrate slowdown, and first-layer adhesion protection).
     */
    set_cooling_config(turbo_mode: boolean, part_fan_pct: number, aux_fan_pct: number, overhang_boost: boolean, overhang_threshold_deg: number, overhang_slowdown_pct: number, disable_first_layers: number): void;
    /**
     * Phase B: Configures corrugated interlocking `Double wavy wall` parameters.
     */
    set_double_wavy_wall(enabled: boolean, thickness_mm: number, waves_per_turn: number, alternate_phase: boolean): void;
    /**
     * Updates filament material keys for T0 (Color A) and T1 (Color B) to compute accurate
     * density-based gram weights and per-material optical absorption multipliers.
     */
    set_filament_materials(material_a: string, material_b: string): any;
    /**
     * Toggles upside-down 180° print orientation (`Flip the piece`).
     * Caller should re-slice immediately so overhangs, safety guards, and exports update.
     */
    set_flip_upside_down(flipped: boolean): boolean;
    /**
     * Loads an 8-bit grayscale image buffer (`width * height` bytes) for halftone sampling.
     */
    set_image_luma(width: number, height: number, pixels: Uint8Array | number[]): void;
    /**
     * Phase D: Configures multi-part lamp hardware assembly (E27 / E14 / Kit LED 001 socket,
     * rear cord exit channel, Male/Female shade fit collar, and optional ceiling rose canopy).
     */
    set_lamp_assembly_config(enabled: boolean, socket_mode: number, cord_mode: number, joint_mode: number, joint_tolerance_mm: number, base_height_mm: number, ceiling_rose_enabled: boolean): any;
    /**
     * Updates Lit Mode filament colors & translucencies and regenerates the `256 x 128`
     * cylindrical transmittance map (`128 KB`) without re-slicing.
     */
    set_lit_appearance(r_a: number, g_a: number, b_a: number, r_b: number, g_b: number, b_b: number, trans_a: number, trans_b: number): void;
    /**
     * Phase C: Configures polar cross-section modulation depth (Petal/Star/Flower/Teeth/Fluted/Drop)
     * and global twist height curve (`0=Even`, `1=SCurve`, `2=BackAndForth`).
     */
    set_macro_cross_advanced(cross_depth: number, global_twist_curve: number): void;
    /**
     * Phase 9E: Configures conical silhouette taper (`-0.60..=0.60`) and stackable secondary
     * fine micro-rib fillets (`0=None`, `1=Vertical`, `2=Horizontal`, `3=Spiral`).
     */
    set_macro_relief_extras(taper: number, fillet_mode: number, fillet_count: number, fillet_depth_mm: number): void;
    /**
     * Configures Phase 8.5 Macro Shape Family & Cross-Section Modulator parameters.
     * Applied to base contours BEFORE Clay Sculpt, Mural Halftone, Kumiko, and Weave.
     */
    set_macro_shape_params(cross_section_mode: number, squareness: number, polygon_sides: number, polygon_rounding: number, global_twist_turns: number, family_mode: number, amplitude_mm: number, freq_x: number, freq_z: number, sharpness: number, family_twist_turns: number, base_fade_mm: number, rim_fade_mm: number): void;
    /**
     * Sets the target minimum layer cooling time (seconds) for Slowdown diagnostics.
     */
    set_min_layer_time_sec(sec: number): any;
    /**
     * Configures watertight perforation / open-pore cutout parameters.
     */
    set_perforation_params(enabled: boolean, cutout_threshold: number, solid_base_mm: number, solid_rim_mm: number): void;
    /**
     * Configures Phase 8.8 / 9E Print Quality / Speed Preset (`0=Standard`, `1=LampshadeFine`, `2=GlassPetg`),
     * `M204` acceleration, prime-tower-free internal prime tail, and post-swap slowdown.
     */
    set_print_quality_config(preset_mode: number, base_print_speed_mm_s: number, print_accel_mm_s2: number, travel_speed_mm_s: number, internal_prime_tail_mm: number, post_swap_slowdown_mm: number, max_volumetric_speed_mm3_s: number): any;
    /**
     * Generates a horizontally seamless procedural / organic / Kumiko texture:
     * Basic: `0=Wave, 1=Grad, 2=Check`;
     * Organic Noise: `3=Noise, 4=Voronoi, 8=DomainWarp, 9=Ridged, 10=Billow, 11=Topo, 12=WorleyF1, 13=Turing, 14=Stipple, 15=Crackle`;
     * Kumiko: `5=Asanoha, 6=Kikko, 7=Diamond`.
     */
    set_procedural_texture(kind: number, scale: number, seed: number, rib_thickness: number): void;
    /**
     * Updates Clay Studio Pro parametric sculpting modifiers.
     */
    set_sculpt_params(non_planar_amp_mm: number, non_planar_freq: number, non_planar_twist: number, every_n_points: number, every_n_layers: number, pattern_spiral_shift: number, pattern_push_mm: number, pattern_width_boost_mm: number): void;
    /**
     * Phase B: Configures advanced non-planar G-code effect controls
     * (`Dip` sag compensation, segmented `Wall / Ridge / Overhang` speed, and `Foot shift`).
     */
    set_weave_advanced_params(dip_compensation: number, wall_speed_mm_s: number, ridge_speed_ratio: number, overhang_speed_ratio: number, foot_shift_mm: number, use_explicit_speed: boolean): void;
    /**
     * Configures Dual-Color Weave / Knit toolpath IR parameters (Phase 8.1).
     * `z_amp_mm` is strictly clamped to `<= 1.5 mm` for Bambu Lab X2D dual-nozzle clearance.
     */
    set_weave_params(enabled: boolean, pattern_mode: number, frequency: number, amplitude_mm: number, crest_flow: number, valley_flow: number, crest_speed_ratio: number, z_amp_mm: number, droop_enabled: boolean, droop_strength: number): void;
    /**
     * Slices the currently loaded mesh horizontally and builds the lightweight Clay Proxy.
     */
    slice_horizontal(layer_height_mm: number, resample_spacing_mm: number, line_width_mm: number): any;
    /**
     * Fast incremental 60fps brush stamp updating ONLY the lightweight Clay Proxy mesh in-place.
     */
    stamp_brush_proxy(cx: number, cy: number, cz: number, radius_mm: number, strength_mm: number, mode: number): number;
    /**
     * Computes physics-based Bambu Lab X2D print recipe recommendations (`Suggest ideal`).
     */
    suggest_ideal_print_settings(): any;
    undo_brush_stamps(count: number): number;
}

/**
 * Returns engine metadata and Bambu Lab X2D machine constraints to JavaScript.
 */
export function get_engine_info(): any;

/**
 * Initializes panic hook so Rust panics print readable stack traces in browser DevTools.
 */
export function init_engine(): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_studioengine_free: (a: number, b: number) => void;
    readonly get_engine_info: () => [number, number, number];
    readonly init_engine: () => void;
    readonly studioengine_apply_halftone_and_solidify: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number];
    readonly studioengine_brush_stamp_count: (a: number) => number;
    readonly studioengine_clear_brush_stamps: (a: number) => void;
    readonly studioengine_export_3mf: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly studioengine_export_assembly_part_3mf: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly studioengine_export_assembly_part_stl: (a: number, b: number) => [number, number, number, number];
    readonly studioengine_export_gcode: (a: number) => [number, number, number, number];
    readonly studioengine_export_gcode_with_templates: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly studioengine_get_assembly_base_indices: (a: number) => [number, number];
    readonly studioengine_get_assembly_base_normals: (a: number) => [number, number];
    readonly studioengine_get_assembly_base_positions: (a: number) => [number, number];
    readonly studioengine_get_assembly_canopy_indices: (a: number) => [number, number];
    readonly studioengine_get_assembly_canopy_normals: (a: number) => [number, number];
    readonly studioengine_get_assembly_canopy_positions: (a: number) => [number, number];
    readonly studioengine_get_assembly_summary: (a: number) => [number, number, number];
    readonly studioengine_get_calibration_profile: (a: number) => [number, number, number];
    readonly studioengine_get_clay_colors: (a: number) => [number, number];
    readonly studioengine_get_clay_indices: (a: number) => [number, number];
    readonly studioengine_get_clay_normals: (a: number) => [number, number];
    readonly studioengine_get_clay_positions: (a: number) => [number, number];
    readonly studioengine_get_diagnostics_summary: (a: number) => [number, number, number];
    readonly studioengine_get_filament_optical_profile: (a: number, b: number, c: number) => [number, number, number];
    readonly studioengine_get_image_dims: (a: number) => [number, number];
    readonly studioengine_get_image_luma: (a: number) => [number, number];
    readonly studioengine_get_line_diag_colors_a: (a: number, b: number) => [number, number];
    readonly studioengine_get_line_diag_colors_b: (a: number, b: number) => [number, number];
    readonly studioengine_get_line_layer_vertex_ends_a: (a: number) => [number, number];
    readonly studioengine_get_line_layer_vertex_ends_b: (a: number) => [number, number];
    readonly studioengine_get_mesh_normals: (a: number) => [number, number];
    readonly studioengine_get_mesh_positions: (a: number) => [number, number];
    readonly studioengine_get_print_telemetry: (a: number) => [number, number, number];
    readonly studioengine_get_slice_segments_a: (a: number) => [number, number];
    readonly studioengine_get_slice_segments_b: (a: number) => [number, number];
    readonly studioengine_get_solid_diag_colors_a: (a: number, b: number) => [number, number];
    readonly studioengine_get_solid_diag_colors_b: (a: number, b: number) => [number, number];
    readonly studioengine_get_solid_indices_a: (a: number) => [number, number];
    readonly studioengine_get_solid_indices_b: (a: number) => [number, number];
    readonly studioengine_get_solid_layer_index_ends_a: (a: number) => [number, number];
    readonly studioengine_get_solid_layer_index_ends_b: (a: number) => [number, number];
    readonly studioengine_get_solid_normals_a: (a: number) => [number, number];
    readonly studioengine_get_solid_normals_b: (a: number) => [number, number];
    readonly studioengine_get_solid_optical_thickness_a: (a: number) => [number, number];
    readonly studioengine_get_solid_optical_thickness_b: (a: number) => [number, number];
    readonly studioengine_get_solid_positions_a: (a: number) => [number, number];
    readonly studioengine_get_solid_positions_b: (a: number) => [number, number];
    readonly studioengine_get_transmittance_map: (a: number) => [number, number];
    readonly studioengine_get_transmittance_meta: (a: number) => [number, number, number];
    readonly studioengine_is_flipped_upside_down: (a: number) => number;
    readonly studioengine_load_calibration_coupon: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly studioengine_load_gcode: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly studioengine_load_stl: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly studioengine_load_vessel: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly studioengine_new: () => number;
    readonly studioengine_rebuild_clay_proxy: (a: number) => [number, number, number];
    readonly studioengine_reset_cage: (a: number) => void;
    readonly studioengine_reset_calibration_profile: (a: number) => [number, number, number];
    readonly studioengine_set_bottom_config: (a: number, b: number, c: number, d: number) => void;
    readonly studioengine_set_cage_params: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly studioengine_set_calibration_profile: (a: number, b: any) => [number, number, number];
    readonly studioengine_set_cooling_config: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly studioengine_set_double_wavy_wall: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly studioengine_set_filament_materials: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly studioengine_set_flip_upside_down: (a: number, b: number) => number;
    readonly studioengine_set_image_luma: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly studioengine_set_lamp_assembly_config: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly studioengine_set_lit_appearance: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly studioengine_set_macro_cross_advanced: (a: number, b: number, c: number) => void;
    readonly studioengine_set_macro_relief_extras: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly studioengine_set_macro_shape_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => void;
    readonly studioengine_set_min_layer_time_sec: (a: number, b: number) => [number, number, number];
    readonly studioengine_set_perforation_params: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly studioengine_set_print_quality_config: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly studioengine_set_procedural_texture: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly studioengine_set_sculpt_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly studioengine_set_weave_advanced_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly studioengine_set_weave_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly studioengine_slice_horizontal: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly studioengine_stamp_brush_proxy: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly studioengine_suggest_ideal_print_settings: (a: number) => [number, number, number];
    readonly studioengine_undo_brush_stamps: (a: number, b: number) => number;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
