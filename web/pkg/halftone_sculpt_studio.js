/* @ts-self-types="./halftone_sculpt_studio.d.ts" */

/**
 * Stateful WASM engine holding the active 3D mesh, sliced layers, unified ToolpathIR,
 * lightweight 60fps Clay Sculpt proxy, Clay Studio Pro sculpt modifiers + brush stamps,
 * Dual-Color Weave/Knit mode, Mural halftone & Kumiko perforations, and `.3mf` / `.gcode` exporters.
 */
export class StudioEngine {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        StudioEngineFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_studioengine_free(ptr, 0);
    }
    /**
     * Runs the full high-resolution non-destructive toolpath pipeline:
     * `base_layers` -> Phase 8.5 Macro Shape (CrossSection + Family + Resample + True Normals)
     * -> Clay Sculpt -> Mural Halftone & Kumiko Perforations
     * -> Unified `ToolpathIR` (with optional Dual-Color Weave/Knit + Droop)
     * -> Dual-Color Solidification (Swept 6-gon Capsule in Weave Mode, or Structural Wall in Halftone Mode).
     * @param {number} step_depth_mm
     * @param {number} contrast
     * @param {boolean} invert
     * @param {number} repeat_x
     * @param {number} phase_x
     * @param {number} projection_mode
     * @param {number} micro_mode
     * @param {number} micro_amp_mm
     * @param {number} micro_freq
     * @param {number} wall_thickness_mm
     * @param {number} hidden_seam_mm
     * @returns {any}
     */
    apply_halftone_and_solidify(step_depth_mm, contrast, invert, repeat_x, phase_x, projection_mode, micro_mode, micro_amp_mm, micro_freq, wall_thickness_mm, hidden_seam_mm) {
        const ret = wasm.studioengine_apply_halftone_and_solidify(this.__wbg_ptr, step_depth_mm, contrast, invert, repeat_x, phase_x, projection_mode, micro_mode, micro_amp_mm, micro_freq, wall_thickness_mm, hidden_seam_mm);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {number}
     */
    brush_stamp_count() {
        const ret = wasm.studioengine_brush_stamp_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    clear_brush_stamps() {
        wasm.studioengine_clear_brush_stamps(this.__wbg_ptr);
    }
    /**
     * Exports the dual-color solidified meshes as a standard `.3mf` byte archive.
     * @param {string} color_a_hex
     * @param {string} color_b_hex
     * @returns {Uint8Array}
     */
    export_3mf(color_a_hex, color_b_hex) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(color_a_hex, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(color_b_hex, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.studioengine_export_3mf(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v3;
    }
    /**
     * Exports a single lamp hardware part (`0 = LampBase`, `1 = CeilingRose`) as Bambu Studio `.3MF`.
     * @param {number} part_id
     * @param {string} color_hex
     * @returns {Uint8Array}
     */
    export_assembly_part_3mf(part_id, color_hex) {
        const val2 = +part_id;
        const ptr0 = passStringToWasm0(color_hex, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.studioengine_export_assembly_part_3mf(this.__wbg_ptr, val2, ptr0, len0);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v3;
    }
    /**
     * Exports a single lamp hardware part (`0 = LampBase`, `1 = CeilingRose`) as Binary `.STL`.
     * @param {number} part_id
     * @returns {Uint8Array}
     */
    export_assembly_part_stl(part_id) {
        const ret = wasm.studioengine_export_assembly_part_stl(this.__wbg_ptr, part_id);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`
     * with default X2D Start / Toolchange / End templates.
     * @returns {string}
     */
    export_gcode() {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.studioengine_export_gcode(this.__wbg_ptr);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Branch B: Exports unified `ToolpathIR` directly to Bambu Lab X2D dual-extruder `.gcode`
     * using user-edited Start / Toolchange / End G-code templates and X2D bounds validation.
     * @param {string} start_gcode
     * @param {string} toolchange_gcode
     * @param {string} end_gcode
     * @returns {string}
     */
    export_gcode_with_templates(start_gcode, toolchange_gcode, end_gcode) {
        let deferred5_0;
        let deferred5_1;
        try {
            let ptr0, len0, ptr1, len1, ptr2, len2;
            try {
                ptr0 = passStringToWasm0(start_gcode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
                len0 = WASM_VECTOR_LEN;
                ptr1 = passStringToWasm0(toolchange_gcode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
                len1 = WASM_VECTOR_LEN;
                ptr2 = passStringToWasm0(end_gcode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
                len2 = WASM_VECTOR_LEN;
            } catch (e) {
                if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
                if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
                if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
                throw e;
            }
            const ret = wasm.studioengine_export_gcode_with_templates(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2);
            var ptr4 = ret[0];
            var len4 = ret[1];
            if (ret[3]) {
                ptr4 = 0; len4 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred5_0 = ptr4;
            deferred5_1 = len4;
            return getStringFromWasm0(ptr4, len4);
        } finally {
            wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
        }
    }
    /**
     * @returns {Uint32Array}
     */
    get_assembly_base_indices() {
        const ret = wasm.studioengine_get_assembly_base_indices(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_assembly_base_normals() {
        const ret = wasm.studioengine_get_assembly_base_normals(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_assembly_base_positions() {
        const ret = wasm.studioengine_get_assembly_base_positions(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Uint32Array}
     */
    get_assembly_canopy_indices() {
        const ret = wasm.studioengine_get_assembly_canopy_indices(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_assembly_canopy_normals() {
        const ret = wasm.studioengine_get_assembly_canopy_normals(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_assembly_canopy_positions() {
        const ret = wasm.studioengine_get_assembly_canopy_positions(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {any}
     */
    get_assembly_summary() {
        const ret = wasm.studioengine_get_assembly_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Returns the active empirical `CalibrationProfile` (time, toolchange, and optical constants).
     * @returns {any}
     */
    get_calibration_profile() {
        const ret = wasm.studioengine_get_calibration_profile(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    get_clay_colors() {
        const ret = wasm.studioengine_get_clay_colors(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Uint32Array}
     */
    get_clay_indices() {
        const ret = wasm.studioengine_get_clay_indices(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_clay_normals() {
        const ret = wasm.studioengine_get_clay_normals(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Lightweight Clay Proxy mesh buffers.
     * @returns {Float32Array}
     */
    get_clay_positions() {
        const ret = wasm.studioengine_get_clay_positions(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Returns Phase A toolpath diagnostics summary & per-layer scrubber metadata.
     * @returns {any}
     */
    get_diagnostics_summary() {
        const ret = wasm.studioengine_get_diagnostics_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Returns the unified PBR + Beer-Lambert optical profile for any filament key
     * (`pla_basic`, `petg_translucent`, `matte_pla`, `silk_pla`, `pla_wood`, `pla_cf`, `pa6_cf`).
     * @param {string} material_key
     * @returns {any}
     */
    get_filament_optical_profile(material_key) {
        const ptr0 = passStringToWasm0(material_key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.studioengine_get_filament_optical_profile(this.__wbg_ptr, ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Returns the active grayscale texture dimensions `[width, height]`.
     * @returns {Uint32Array}
     */
    get_image_dims() {
        const ret = wasm.studioengine_get_image_dims(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Returns the active 8-bit grayscale texture bytes for exact thumbnail rendering in JS.
     * @returns {Uint8Array}
     */
    get_image_luma() {
        const ret = wasm.studioengine_get_image_luma(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `sliceLinesA` (`2` vertices per segment).
     * @param {number} mode
     * @returns {Float32Array}
     */
    get_line_diag_colors_a(mode) {
        const ret = wasm.studioengine_get_line_diag_colors_a(this.__wbg_ptr, mode);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `sliceLinesB` (`2` vertices per segment).
     * @param {number} mode
     * @returns {Float32Array}
     */
    get_line_diag_colors_b(mode) {
        const ret = wasm.studioengine_get_line_diag_colors_b(this.__wbg_ptr, mode);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Cumulative line-vertex counts per layer for O(1) Layer Scrubber `setDrawRange` on `sliceLinesA`.
     * @returns {Uint32Array}
     */
    get_line_layer_vertex_ends_a() {
        const ret = wasm.studioengine_get_line_layer_vertex_ends_a(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Cumulative line-vertex counts per layer for O(1) Layer Scrubber `setDrawRange` on `sliceLinesB`.
     * @returns {Uint32Array}
     */
    get_line_layer_vertex_ends_b() {
        const ret = wasm.studioengine_get_line_layer_vertex_ends_b(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_mesh_normals() {
        const ret = wasm.studioengine_get_mesh_normals(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Base input mesh buffers (respecting `flipped_z` orientation).
     * @returns {Float32Array}
     */
    get_mesh_positions() {
        const ret = wasm.studioengine_get_mesh_positions(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Returns the unified Phase 8.7 `PrintTelemetry` (trapezoidal time, split grams/meters,
     * X2D dual-nozzle toolchanges, and explicit 256×256×260 mm fit check).
     * @returns {any}
     */
    get_print_telemetry() {
        const ret = wasm.studioengine_get_print_telemetry(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Centerline slice buffers (sorted monotonically by layer for O(1) Layer Scrubber & diagnostics).
     * @returns {Float32Array}
     */
    get_slice_segments_a() {
        const ret = wasm.studioengine_get_slice_segments_a(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_slice_segments_b() {
        const ret = wasm.studioengine_get_slice_segments_b(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `solid_a`.
     * `mode`: `1 = Speed heatmap`, `2 = Slowdown cause map`.
     * @param {number} mode
     * @returns {Float32Array}
     */
    get_solid_diag_colors_a(mode) {
        const ret = wasm.studioengine_get_solid_diag_colors_a(this.__wbg_ptr, mode);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Per-vertex diagnostic RGB buffer (`[r, g, b, ...]`) for `solid_b`.
     * @param {number} mode
     * @returns {Float32Array}
     */
    get_solid_diag_colors_b(mode) {
        const ret = wasm.studioengine_get_solid_diag_colors_b(this.__wbg_ptr, mode);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Uint32Array}
     */
    get_solid_indices_a() {
        const ret = wasm.studioengine_get_solid_indices_a(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Uint32Array}
     */
    get_solid_indices_b() {
        const ret = wasm.studioengine_get_solid_indices_b(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Cumulative triangle-index counts per layer for O(1) Layer Scrubber `setDrawRange` on `solid_a`.
     * @returns {Uint32Array}
     */
    get_solid_layer_index_ends_a() {
        const ret = wasm.studioengine_get_solid_layer_index_ends_a(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Cumulative triangle-index counts per layer for O(1) Layer Scrubber `setDrawRange` on `solid_b`.
     * @returns {Uint32Array}
     */
    get_solid_layer_index_ends_b() {
        const ret = wasm.studioengine_get_solid_layer_index_ends_b(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_solid_normals_a() {
        const ret = wasm.studioengine_get_solid_normals_a(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_solid_normals_b() {
        const ret = wasm.studioengine_get_solid_normals_b(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_solid_optical_thickness_a() {
        const ret = wasm.studioengine_get_solid_optical_thickness_a(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_solid_optical_thickness_b() {
        const ret = wasm.studioengine_get_solid_optical_thickness_b(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Solidified Color A (odd layers / T0) geometry buffers.
     * @returns {Float32Array}
     */
    get_solid_positions_a() {
        const ret = wasm.studioengine_get_solid_positions_a(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Solidified Color B (even layers / T1) geometry buffers.
     * @returns {Float32Array}
     */
    get_solid_positions_b() {
        const ret = wasm.studioengine_get_solid_positions_b(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Returns the `256 x 128` RGBA cylindrical transmittance map (`131,072` bytes).
     * @returns {Uint8Array}
     */
    get_transmittance_map() {
        const ret = wasm.studioengine_get_transmittance_map(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Returns cylindrical bounding metadata (`min_z_mm`, `max_z_mm`, `effective_radius_mm`,
     * `bottom_mode`, `bottom_hole_radius_mm`, `is_cylindrical_compatible`).
     * @returns {any}
     */
    get_transmittance_meta() {
        const ret = wasm.studioengine_get_transmittance_meta(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {boolean}
     */
    is_flipped_upside_down() {
        const ret = wasm.studioengine_is_flipped_upside_down(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * Generates a Bambu Lab X2D 4-zone Step-Depth Calibration Coupon (25% / 40% / 55% / 70% nozzle).
     * @param {number} nozzle_mm
     * @param {number} layer_height_mm
     * @param {number} wall_thickness_mm
     * @param {number} hidden_seam_mm
     * @returns {any}
     */
    load_calibration_coupon(nozzle_mm, layer_height_mm, wall_thickness_mm, hidden_seam_mm) {
        const ret = wasm.studioengine_load_calibration_coupon(this.__wbg_ptr, nozzle_mm, layer_height_mm, wall_thickness_mm, hidden_seam_mm);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Branch C: Imports an external `.gcode` file directly into `ToolpathIR` and sweeps
     * dual-color 6-gon extruded bead meshes for immediate 3D / Lit Mode / Showcase rendering.
     * @param {string} file_name
     * @param {string} gcode_text
     * @returns {any}
     */
    load_gcode(file_name, gcode_text) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(file_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(gcode_text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.studioengine_load_gcode(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Imports a Binary or ASCII STL byte buffer and centers it on the X2D build plate.
     * @param {string} file_name
     * @param {Uint8Array | number[]} bytes
     * @returns {any}
     */
    load_stl(file_name, bytes) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(file_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.studioengine_load_stl(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Generates a revolved vessel from flat `[r0, z0, r1, z1, ...]` control points.
     * @param {Float32Array | number[]} control_points_rz
     * @param {number} radial_segments
     * @param {number} vertical_subdivisions
     * @returns {any}
     */
    load_vessel(control_points_rz, radial_segments, vertical_subdivisions) {
        const val2 = +radial_segments;
        const val3 = +vertical_subdivisions;
        const ptr0 = passArrayF32ToWasm0(control_points_rz, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.studioengine_load_vessel(this.__wbg_ptr, ptr0, len0, val2, val3);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    constructor() {
        const ret = wasm.studioengine_new();
        this.__wbg_ptr = ret;
        StudioEngineFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Rebuilds ONLY the lightweight (~13k tris) smooth Clay Proxy mesh for 60fps sculpting
     * and returns a fresh `SceneSummary` (with updated macro bounds & overhang guard).
     * @returns {any}
     */
    rebuild_clay_proxy() {
        const ret = wasm.studioengine_rebuild_clay_proxy(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Resets the 4×8 Cage lattice offsets back to zero.
     */
    reset_cage() {
        wasm.studioengine_reset_cage(this.__wbg_ptr);
    }
    /**
     * Resets the empirical `CalibrationProfile` back to the Bambu Lab X2D baseline.
     * @returns {any}
     */
    reset_calibration_profile() {
        const ret = wasm.studioengine_reset_calibration_profile(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Configures optional Bottom / Base structure (`0=Open`, `1=SolidFloor`, `2=LampBasePlate`).
     * @param {number} mode
     * @param {number} thickness_mm
     * @param {number} hole_diameter_mm
     */
    set_bottom_config(mode, thickness_mm, hole_diameter_mm) {
        wasm.studioengine_set_bottom_config(this.__wbg_ptr, mode, thickness_mm, hole_diameter_mm);
    }
    /**
     * Phase C: Configures the 4-ring × 8-point global lattice Cage deformation.
     * `offsets_mm` expects up to 32 radial offsets (`ring * 8 + point`).
     * @param {boolean} enabled
     * @param {number} edge_smoothness
     * @param {Float32Array | number[]} offsets_mm
     */
    set_cage_params(enabled, edge_smoothness, offsets_mm) {
        const val2 = +enabled;
        const val3 = +edge_smoothness;
        const ptr0 = passArrayF32ToWasm0(offsets_mm, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.studioengine_set_cage_params(this.__wbg_ptr, val2, val3, ptr0, len0);
    }
    /**
     * Updates the active empirical `CalibrationProfile` from a partial or full JSON object,
     * sanitizing every constant and immediately refreshing transmittance map and print telemetry.
     * @param {any} profile_js
     * @returns {any}
     */
    set_calibration_profile(profile_js) {
        const ret = wasm.studioengine_set_calibration_profile(this.__wbg_ptr, profile_js);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Configures Phase 8.6 Active Cooling (Bambu Lab X2D dual fan P1 + P2, overhang boost,
     * overhang feedrate slowdown, and first-layer adhesion protection).
     * @param {boolean} turbo_mode
     * @param {number} part_fan_pct
     * @param {number} aux_fan_pct
     * @param {boolean} overhang_boost
     * @param {number} overhang_threshold_deg
     * @param {number} overhang_slowdown_pct
     * @param {number} disable_first_layers
     */
    set_cooling_config(turbo_mode, part_fan_pct, aux_fan_pct, overhang_boost, overhang_threshold_deg, overhang_slowdown_pct, disable_first_layers) {
        wasm.studioengine_set_cooling_config(this.__wbg_ptr, turbo_mode, part_fan_pct, aux_fan_pct, overhang_boost, overhang_threshold_deg, overhang_slowdown_pct, disable_first_layers);
    }
    /**
     * Phase B: Configures corrugated interlocking `Double wavy wall` parameters.
     * @param {boolean} enabled
     * @param {number} thickness_mm
     * @param {number} waves_per_turn
     * @param {boolean} alternate_phase
     */
    set_double_wavy_wall(enabled, thickness_mm, waves_per_turn, alternate_phase) {
        wasm.studioengine_set_double_wavy_wall(this.__wbg_ptr, enabled, thickness_mm, waves_per_turn, alternate_phase);
    }
    /**
     * Updates filament material keys for T0 (Color A) and T1 (Color B) to compute accurate
     * density-based gram weights and per-material optical absorption multipliers.
     * @param {string} material_a
     * @param {string} material_b
     * @returns {any}
     */
    set_filament_materials(material_a, material_b) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(material_a, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(material_b, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.studioengine_set_filament_materials(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Toggles upside-down 180° print orientation (`Flip the piece`).
     * Caller should re-slice immediately so overhangs, safety guards, and exports update.
     * @param {boolean} flipped
     * @returns {boolean}
     */
    set_flip_upside_down(flipped) {
        const ret = wasm.studioengine_set_flip_upside_down(this.__wbg_ptr, flipped);
        return ret !== 0;
    }
    /**
     * Loads an 8-bit grayscale image buffer (`width * height` bytes) for halftone sampling.
     * @param {number} width
     * @param {number} height
     * @param {Uint8Array | number[]} pixels
     */
    set_image_luma(width, height, pixels) {
        const val2 = +width;
        const val3 = +height;
        const ptr0 = passArray8ToWasm0(pixels, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.studioengine_set_image_luma(this.__wbg_ptr, val2, val3, ptr0, len0);
        if (ret[1]) {
            throw takeFromExternrefTable0(ret[0]);
        }
    }
    /**
     * Phase D: Configures multi-part lamp hardware assembly (E27 / E14 / Kit LED 001 socket,
     * rear cord exit channel, Male/Female shade fit collar, and optional ceiling rose canopy).
     * @param {boolean} enabled
     * @param {number} socket_mode
     * @param {number} cord_mode
     * @param {number} joint_mode
     * @param {number} joint_tolerance_mm
     * @param {number} base_height_mm
     * @param {boolean} ceiling_rose_enabled
     * @returns {any}
     */
    set_lamp_assembly_config(enabled, socket_mode, cord_mode, joint_mode, joint_tolerance_mm, base_height_mm, ceiling_rose_enabled) {
        const ret = wasm.studioengine_set_lamp_assembly_config(this.__wbg_ptr, enabled, socket_mode, cord_mode, joint_mode, joint_tolerance_mm, base_height_mm, ceiling_rose_enabled);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Updates Lit Mode filament colors & translucencies and regenerates the `256 x 128`
     * cylindrical transmittance map (`128 KB`) without re-slicing.
     * @param {number} r_a
     * @param {number} g_a
     * @param {number} b_a
     * @param {number} r_b
     * @param {number} g_b
     * @param {number} b_b
     * @param {number} trans_a
     * @param {number} trans_b
     */
    set_lit_appearance(r_a, g_a, b_a, r_b, g_b, b_b, trans_a, trans_b) {
        wasm.studioengine_set_lit_appearance(this.__wbg_ptr, r_a, g_a, b_a, r_b, g_b, b_b, trans_a, trans_b);
    }
    /**
     * Phase C: Configures polar cross-section modulation depth (Petal/Star/Flower/Teeth/Fluted/Drop)
     * and global twist height curve (`0=Even`, `1=SCurve`, `2=BackAndForth`).
     * @param {number} cross_depth
     * @param {number} global_twist_curve
     */
    set_macro_cross_advanced(cross_depth, global_twist_curve) {
        wasm.studioengine_set_macro_cross_advanced(this.__wbg_ptr, cross_depth, global_twist_curve);
    }
    /**
     * Phase 9E: Configures conical silhouette taper (`-0.60..=0.60`) and stackable secondary
     * fine micro-rib fillets (`0=None`, `1=Vertical`, `2=Horizontal`, `3=Spiral`).
     * @param {number} taper
     * @param {number} fillet_mode
     * @param {number} fillet_count
     * @param {number} fillet_depth_mm
     */
    set_macro_relief_extras(taper, fillet_mode, fillet_count, fillet_depth_mm) {
        wasm.studioengine_set_macro_relief_extras(this.__wbg_ptr, taper, fillet_mode, fillet_count, fillet_depth_mm);
    }
    /**
     * Configures Phase 8.5 Macro Shape Family & Cross-Section Modulator parameters.
     * Applied to base contours BEFORE Clay Sculpt, Mural Halftone, Kumiko, and Weave.
     * @param {number} cross_section_mode
     * @param {number} squareness
     * @param {number} polygon_sides
     * @param {number} polygon_rounding
     * @param {number} global_twist_turns
     * @param {number} family_mode
     * @param {number} amplitude_mm
     * @param {number} freq_x
     * @param {number} freq_z
     * @param {number} sharpness
     * @param {number} family_twist_turns
     * @param {number} base_fade_mm
     * @param {number} rim_fade_mm
     */
    set_macro_shape_params(cross_section_mode, squareness, polygon_sides, polygon_rounding, global_twist_turns, family_mode, amplitude_mm, freq_x, freq_z, sharpness, family_twist_turns, base_fade_mm, rim_fade_mm) {
        wasm.studioengine_set_macro_shape_params(this.__wbg_ptr, cross_section_mode, squareness, polygon_sides, polygon_rounding, global_twist_turns, family_mode, amplitude_mm, freq_x, freq_z, sharpness, family_twist_turns, base_fade_mm, rim_fade_mm);
    }
    /**
     * Sets the target minimum layer cooling time (seconds) for Slowdown diagnostics.
     * @param {number} sec
     * @returns {any}
     */
    set_min_layer_time_sec(sec) {
        const ret = wasm.studioengine_set_min_layer_time_sec(this.__wbg_ptr, sec);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Configures watertight perforation / open-pore cutout parameters.
     * @param {boolean} enabled
     * @param {number} cutout_threshold
     * @param {number} solid_base_mm
     * @param {number} solid_rim_mm
     */
    set_perforation_params(enabled, cutout_threshold, solid_base_mm, solid_rim_mm) {
        wasm.studioengine_set_perforation_params(this.__wbg_ptr, enabled, cutout_threshold, solid_base_mm, solid_rim_mm);
    }
    /**
     * Configures Phase 8.8 / 9E Print Quality / Speed Preset (`0=Standard`, `1=LampshadeFine`, `2=GlassPetg`),
     * `M204` acceleration, prime-tower-free internal prime tail, and post-swap slowdown.
     * @param {number} preset_mode
     * @param {number} base_print_speed_mm_s
     * @param {number} print_accel_mm_s2
     * @param {number} travel_speed_mm_s
     * @param {number} internal_prime_tail_mm
     * @param {number} post_swap_slowdown_mm
     * @param {number} max_volumetric_speed_mm3_s
     * @returns {any}
     */
    set_print_quality_config(preset_mode, base_print_speed_mm_s, print_accel_mm_s2, travel_speed_mm_s, internal_prime_tail_mm, post_swap_slowdown_mm, max_volumetric_speed_mm3_s) {
        const ret = wasm.studioengine_set_print_quality_config(this.__wbg_ptr, preset_mode, base_print_speed_mm_s, print_accel_mm_s2, travel_speed_mm_s, internal_prime_tail_mm, post_swap_slowdown_mm, max_volumetric_speed_mm3_s);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Generates a horizontally seamless procedural / organic / Kumiko texture:
     * Basic: `0=Wave, 1=Grad, 2=Check`;
     * Organic Noise: `3=Noise, 4=Voronoi, 8=DomainWarp, 9=Ridged, 10=Billow, 11=Topo, 12=WorleyF1, 13=Turing, 14=Stipple, 15=Crackle`;
     * Kumiko: `5=Asanoha, 6=Kikko, 7=Diamond`.
     * @param {number} kind
     * @param {number} scale
     * @param {number} seed
     * @param {number} rib_thickness
     */
    set_procedural_texture(kind, scale, seed, rib_thickness) {
        wasm.studioengine_set_procedural_texture(this.__wbg_ptr, kind, scale, seed, rib_thickness);
    }
    /**
     * Updates Clay Studio Pro parametric sculpting modifiers.
     * @param {number} non_planar_amp_mm
     * @param {number} non_planar_freq
     * @param {number} non_planar_twist
     * @param {number} every_n_points
     * @param {number} every_n_layers
     * @param {number} pattern_spiral_shift
     * @param {number} pattern_push_mm
     * @param {number} pattern_width_boost_mm
     */
    set_sculpt_params(non_planar_amp_mm, non_planar_freq, non_planar_twist, every_n_points, every_n_layers, pattern_spiral_shift, pattern_push_mm, pattern_width_boost_mm) {
        wasm.studioengine_set_sculpt_params(this.__wbg_ptr, non_planar_amp_mm, non_planar_freq, non_planar_twist, every_n_points, every_n_layers, pattern_spiral_shift, pattern_push_mm, pattern_width_boost_mm);
    }
    /**
     * Phase B: Configures advanced non-planar G-code effect controls
     * (`Dip` sag compensation, segmented `Wall / Ridge / Overhang` speed, and `Foot shift`).
     * @param {number} dip_compensation
     * @param {number} wall_speed_mm_s
     * @param {number} ridge_speed_ratio
     * @param {number} overhang_speed_ratio
     * @param {number} foot_shift_mm
     * @param {boolean} use_explicit_speed
     */
    set_weave_advanced_params(dip_compensation, wall_speed_mm_s, ridge_speed_ratio, overhang_speed_ratio, foot_shift_mm, use_explicit_speed) {
        wasm.studioengine_set_weave_advanced_params(this.__wbg_ptr, dip_compensation, wall_speed_mm_s, ridge_speed_ratio, overhang_speed_ratio, foot_shift_mm, use_explicit_speed);
    }
    /**
     * Configures Dual-Color Weave / Knit toolpath IR parameters (Phase 8.1).
     * `z_amp_mm` is strictly clamped to `<= 1.5 mm` for Bambu Lab X2D dual-nozzle clearance.
     * @param {boolean} enabled
     * @param {number} pattern_mode
     * @param {number} frequency
     * @param {number} amplitude_mm
     * @param {number} crest_flow
     * @param {number} valley_flow
     * @param {number} crest_speed_ratio
     * @param {number} z_amp_mm
     * @param {boolean} droop_enabled
     * @param {number} droop_strength
     */
    set_weave_params(enabled, pattern_mode, frequency, amplitude_mm, crest_flow, valley_flow, crest_speed_ratio, z_amp_mm, droop_enabled, droop_strength) {
        wasm.studioengine_set_weave_params(this.__wbg_ptr, enabled, pattern_mode, frequency, amplitude_mm, crest_flow, valley_flow, crest_speed_ratio, z_amp_mm, droop_enabled, droop_strength);
    }
    /**
     * Slices the currently loaded mesh horizontally and builds the lightweight Clay Proxy.
     * @param {number} layer_height_mm
     * @param {number} resample_spacing_mm
     * @param {number} line_width_mm
     * @returns {any}
     */
    slice_horizontal(layer_height_mm, resample_spacing_mm, line_width_mm) {
        const ret = wasm.studioengine_slice_horizontal(this.__wbg_ptr, layer_height_mm, resample_spacing_mm, line_width_mm);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Fast incremental 60fps brush stamp updating ONLY the lightweight Clay Proxy mesh in-place.
     * @param {number} cx
     * @param {number} cy
     * @param {number} cz
     * @param {number} radius_mm
     * @param {number} strength_mm
     * @param {number} mode
     * @returns {number}
     */
    stamp_brush_proxy(cx, cy, cz, radius_mm, strength_mm, mode) {
        const ret = wasm.studioengine_stamp_brush_proxy(this.__wbg_ptr, cx, cy, cz, radius_mm, strength_mm, mode);
        return ret >>> 0;
    }
    /**
     * Computes physics-based Bambu Lab X2D print recipe recommendations (`Suggest ideal`).
     * @returns {any}
     */
    suggest_ideal_print_settings() {
        const ret = wasm.studioengine_suggest_ideal_print_settings(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @param {number} count
     * @returns {number}
     */
    undo_brush_stamps(count) {
        const ret = wasm.studioengine_undo_brush_stamps(this.__wbg_ptr, count);
        return ret >>> 0;
    }
}
if (Symbol.dispose) StudioEngine.prototype[Symbol.dispose] = StudioEngine.prototype.free;

/**
 * Returns engine metadata and Bambu Lab X2D machine constraints to JavaScript.
 * @returns {any}
 */
export function get_engine_info() {
    const ret = wasm.get_engine_info();
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * Initializes panic hook so Rust panics print readable stack traces in browser DevTools.
 */
export function init_engine() {
    wasm.init_engine();
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_208446807d0d1e30: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_String_8564e559799eccda: function(arg0, arg1) {
            const ret = String(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_boolean_get_4f1baf9a00be3c74: function(arg0) {
            const v = arg0;
            const ret = typeof(v) === 'boolean' ? v : undefined;
            return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
        },
        __wbg___wbindgen_debug_string_f249a2a76caa9a55: function(arg0, arg1) {
            const ret = debugString(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_in_3f58a9d3b3a7eed2: function(arg0, arg1) {
            const ret = arg0 in arg1;
            return ret;
        },
        __wbg___wbindgen_is_object_8b968c3ab8e96595: function(arg0) {
            const val = arg0;
            const ret = typeof(val) === 'object' && val !== null;
            return ret;
        },
        __wbg___wbindgen_is_undefined_be5b34249ff1fc15: function(arg0) {
            const ret = arg0 === undefined;
            return ret;
        },
        __wbg___wbindgen_jsval_loose_eq_b2f214e2e4b30e36: function(arg0, arg1) {
            const ret = arg0 == arg1;
            return ret;
        },
        __wbg___wbindgen_number_get_934b640d0889af78: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'number' ? obj : undefined;
            getDataViewMemory0().setFloat64((arg0 >>> 0) + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_string_get_7ce8eee7fd327545: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'string' ? obj : undefined;
            var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            var len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_error_757e9472f8410341: function(arg0, arg1) {
            let deferred0_0;
            let deferred0_1;
            try {
                deferred0_0 = arg0;
                deferred0_1 = arg1;
                console.error(getStringFromWasm0(arg0, arg1));
            } finally {
                wasm.__wbindgen_free(deferred0_0, deferred0_1, 1);
            }
        },
        __wbg_get_with_ref_key_fc601247060b7204: function(arg0, arg1) {
            const ret = arg0[arg1];
            return ret;
        },
        __wbg_instanceof_ArrayBuffer_12cdaa4161423e6b: function(arg0) {
            let result;
            try {
                result = arg0 instanceof ArrayBuffer;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_Uint8Array_d7aeb0dcb3108fea: function(arg0) {
            let result;
            try {
                result = arg0 instanceof Uint8Array;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_length_186163212ffe79c3: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_new_13de428334042d26: function(arg0) {
            const ret = new Uint8Array(arg0);
            return ret;
        },
        __wbg_new_37eb45aaf5eeb820: function() {
            const ret = new Array();
            return ret;
        },
        __wbg_new_bb74001155cb8ca8: function() {
            const ret = new Error();
            return ret;
        },
        __wbg_new_cd4348290afae586: function() {
            const ret = new Object();
            return ret;
        },
        __wbg_prototypesetcall_13162965d1fe7aa3: function(arg0, arg1, arg2) {
            Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
        },
        __wbg_set_d2d33b52458e984a: function(arg0, arg1, arg2) {
            arg0[arg1 >>> 0] = arg2;
        },
        __wbg_set_e4b9a833d288759a: function(arg0, arg1, arg2) {
            arg0[arg1] = arg2;
        },
        __wbg_stack_575c4e0918581b9c: function(arg0, arg1) {
            const ret = arg1.stack;
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbindgen_generic_0000000000000001: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_generic_0000000000000002: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_generic_0000000000000003: function(arg0) {
            // Cast intrinsic for `U64 -> Externref`.
            const ret = BigInt.asUintN(64, arg0);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./halftone_sculpt_studio_bg.js": import0,
    };
}

const StudioEngineFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_studioengine_free(ptr, 1));

function debugString(val) {
    switch (typeof val) {
        // primitive types
        case 'number':
        case 'boolean':
        case 'undefined':
        return `${val}`;
        case 'string':
        return JSON.stringify(val);
        case 'bigint':
        return `${val}n`;
        case 'symbol':
        return val.description !== undefined
            ? `Symbol(${val.description})`
            : 'Symbol';
        case 'function':
        return typeof val.name === 'string' && val.name !== ''
            ? `Function(${val.name})`
            : 'Function';
        case 'object': {
            if (val === null) {
                return 'null';
            }
            // objects
            if (Array.isArray(val)) {
                return '[' + Array.from(val, debugString).join(', ') + ']';
            }
            // errors
            if (val instanceof Error) {
                return `${val.name}: ${val.message}\n${val.stack}`;
            }

            const toStringOutput = toString.call(val);
            // Test for built-in
            const className = /\[object ([^\]]+)\]/.exec(toStringOutput)?.[1];

            // Failed to match the standard '[object ClassName]'
            if (className === undefined) {
                return toStringOutput;
            }
            if (className === 'Object') {
                // we're a user defined class or Object
                // JSON.stringify avoids problems with cycles, and is generally much
                // easier than looping through ownProperties of `val`.
                try {
                    return 'Object(' + JSON.stringify(val) + ')';
                } catch (_) {
                    return 'Object';
                }
            }
            // TODO we could test for more things here, like `Set`s and `Map`s.
            return className;
        }
        // Per MDN: 'This list of values is exhaustive.'
        // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof#description
    }
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getFloat32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('halftone_sculpt_studio_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
