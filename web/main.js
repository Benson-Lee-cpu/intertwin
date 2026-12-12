import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import initWasm, {
  get_engine_info,
  StudioEngine,
} from "./pkg/halftone_sculpt_studio.js?v=phase9_e";
import { ProfileEditor, PRESET_KEYS } from "./profile_editor.js?v=phase9_e";
import { attachTranslucencyShader, LitModeController } from "./lit_mode.js?v=phase9_e";
import {
  StudioStageController,
  STAGE_PRESETS,
  FILAMENT_FINISHES,
  applyFilamentFinish,
  formatHourLabel,
} from "./studio_stage.js?v=phase9_e";
import {
  exportShowcasePng,
  TurntableRecorder,
  detectSupportedVideoFormat,
} from "./showcase_export.js?v=phase9_e";
import {
  MACRO_FAMILY_META,
  STEP_META,
  getLang,
  toggleLang,
  t,
  applyStaticTranslations,
} from "./i18n.js?v=phase9_e";
import {
  isSfxEnabled,
  toggleSfx,
  playClick,
  playTick,
  playWarn,
} from "./sfx.js?v=phase9_e";
import {
  listProjects,
  saveProject,
  duplicateProject,
  deleteProject,
  importProjectsFromJson,
  listNotes,
  saveNote,
  deleteNote,
} from "./local_store.js?v=phase9_e";

// Global Z-up coordinate system to match STL, Bambu Studio, and G-code.
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

const logEl = document.getElementById("status-log");
const wasmStatusEl = document.getElementById("wasm-status");
const telTimeEl = document.getElementById("tel-time");
const telFilamentEl = document.getElementById("tel-filament");
const telCostEl = document.getElementById("tel-cost");
const telSplitEl = document.getElementById("tel-split");
const telSwapsEl = document.getElementById("tel-swaps");
const modelBoundsEl = document.getElementById("model-bounds");
const sliceLayersEl = document.getElementById("slice-layers");
const solidTrisEl = document.getElementById("solid-tris");
const volumeStatusEl = document.getElementById("volume-status");
const printOverhangBadge = document.getElementById("print-overhang-badge");
const viewportDimsHud = document.getElementById("viewport-dims-hud");
const viewportDimsText = document.getElementById("viewport-dims-text");
const viewportOobBanner = document.getElementById("viewport-oob-banner");

const sidebarEl = document.getElementById("sidebar");
const fitViewBtn = document.getElementById("fit-view-btn");
const tabVessel = document.getElementById("tab-vessel");
const tabStl = document.getElementById("tab-stl");
const tabGcode = document.getElementById("tab-gcode");
const panelVessel = document.getElementById("panel-vessel");
const panelStl = document.getElementById("panel-stl");
const panelGcode = document.getElementById("panel-gcode");
const formPresetSelect = document.getElementById("form-preset-select");
const surpriseBtn = document.getElementById("surprise-btn");
const couponBtn = document.getElementById("coupon-btn");

const stlDropzone = document.getElementById("stl-dropzone");
const stlFileInput = document.getElementById("stl-file-input");
const stlFilenameEl = document.getElementById("stl-filename");
const gcodeDropzone = document.getElementById("gcode-dropzone");
const gcodeFileInput = document.getElementById("gcode-file-input");
const gcodeFilenameEl = document.getElementById("gcode-filename");

// Phase 8.5 Cross-Section & 6 Macro Shape Family Controls
const macroCrossSelect = document.getElementById("macro-cross-select");
const macroSquareWrap = document.getElementById("macro-square-wrap");
const macroSquarenessSlider = document.getElementById("macro-squareness-slider");
const macroSquarenessValue = document.getElementById("macro-squareness-value");
const macroPolyWrap = document.getElementById("macro-poly-wrap");
const macroSidesSlider = document.getElementById("macro-sides-slider");
const macroSidesValue = document.getElementById("macro-sides-value");
const macroRoundingSlider = document.getElementById("macro-rounding-slider");
const macroRoundingValue = document.getElementById("macro-rounding-value");
const macroPolarDepthWrap = document.getElementById("macro-polar-depth-wrap");
const macroCrossDepthSlider = document.getElementById("macro-cross-depth-slider");
const macroCrossDepthValue = document.getElementById("macro-cross-depth-value");
const macroGlobalTwistSlider = document.getElementById("macro-global-twist-slider");
const macroGlobalTwistValue = document.getElementById("macro-global-twist-value");
const macroTwistCurveSelect = document.getElementById("macro-twist-curve-select");
const macroFamilySelect = document.getElementById("macro-family-select");
const macroVariationsRow = document.getElementById("macro-variations-row");
const macroAmpSlider = document.getElementById("macro-amp-slider");
const macroAmpValue = document.getElementById("macro-amp-value");
const macroFreqXSlider = document.getElementById("macro-freq-x-slider");
const macroFreqXValue = document.getElementById("macro-freq-x-value");
const macroFreqZSlider = document.getElementById("macro-freq-z-slider");
const macroFreqZValue = document.getElementById("macro-freq-z-value");
const macroSharpSlider = document.getElementById("macro-sharp-slider");
const macroSharpValue = document.getElementById("macro-sharp-value");
const macroFamTwistSlider = document.getElementById("macro-fam-twist-slider");
const macroFamTwistValue = document.getElementById("macro-fam-twist-value");
const macroBaseFadeSlider = document.getElementById("macro-base-fade-slider");
const macroBaseFadeValue = document.getElementById("macro-base-fade-value");
const macroRimFadeSlider = document.getElementById("macro-rim-fade-slider");
const macroRimFadeValue = document.getElementById("macro-rim-fade-value");
const macroTaperSlider = document.getElementById("macro-taper-slider");
const macroTaperValue = document.getElementById("macro-taper-value");
const macroFilletSelect = document.getElementById("macro-fillet-select");
const macroFilletSubWrap = document.getElementById("macro-fillet-sub-wrap");
const macroFilletCountSlider = document.getElementById("macro-fillet-count-slider");
const macroFilletCountValue = document.getElementById("macro-fillet-count-value");
const macroFilletDepthSlider = document.getElementById("macro-fillet-depth-slider");
const macroFilletDepthValue = document.getElementById("macro-fillet-depth-value");
const macroOverhangBadge = document.getElementById("macro-overhang-badge");
const macroTurboBtn = document.getElementById("macro-turbo-btn");
const macroResetBtn = document.getElementById("macro-reset-btn");

/**
 * [UI-REDESIGN METADATA] Macro Shape Family variations & defaults.
 */
const MACRO_FAMILY_VARIATIONS = {
  1: [
    { labelZh: "細密 24 摺", labelEn: "Fine 24", amp: 3.4, fx: 24, fz: 5, sharp: 1.6, twist: 0.0 },
    { labelZh: "寬幅 12 摺", labelEn: "Bold 12", amp: 5.8, fx: 12, fz: 5, sharp: 2.2, twist: 0.0 },
    { labelZh: "螺旋 16 摺", labelEn: "Spiral 16", amp: 4.2, fx: 16, fz: 5, sharp: 1.8, twist: 0.35 },
  ],
  2: [
    { labelZh: "經典貝殼", labelEn: "Classic Shell", amp: 4.0, fx: 12, fz: 5, sharp: 0.8, twist: 0.0 },
    { labelZh: "深凹弧槽", labelEn: "Deep Flutes", amp: 5.5, fx: 16, fz: 5, sharp: 1.6, twist: 0.0 },
  ],
  3: [
    { labelZh: "柔和螺旋", labelEn: "Soft Spiral", amp: 3.8, fx: 10, fz: 5, sharp: 1.0, twist: 0.45 },
    { labelZh: "俐落螺紋", labelEn: "Screw Thread", amp: 4.4, fx: 6, fz: 5, sharp: 2.8, twist: 0.85 },
  ],
  4: [
    { labelZh: "經典 5 節", labelEn: "Classic (5)", cross: 0, amp: 3.6, fx: 12, fz: 5, sharp: 1.2, twist: 0.0 },
    { labelZh: "細密 8 節", labelEn: "Cane (8)", cross: 0, amp: 2.6, fx: 12, fz: 8, sharp: 1.6, twist: 0.0 },
    { labelZh: "方竹 3 節", labelEn: "Square Bamboo", cross: 1, sq: 7.0, amp: 4.2, fx: 12, fz: 3, sharp: 1.3, twist: 0.0 },
  ],
  5: [
    { labelZh: "細密車紋", labelEn: "Fine Rings", amp: 2.2, fx: 12, fz: 14, sharp: 1.0, twist: 0.0 },
    { labelZh: "立體粗環", labelEn: "Bold Ribbed", amp: 3.6, fx: 12, fz: 8, sharp: 1.5, twist: 0.0 },
  ],
  6: [
    { labelZh: "方柱 4 階", labelEn: "Ziggurat 4", cross: 1, sq: 7.6, amp: 9.0, fx: 12, fz: 4, sharp: 1.8, twist: 0.0 },
    { labelZh: "六角 5 階", labelEn: "Hex 5", cross: 2, sides: 6, round: 0.25, amp: 8.0, fx: 12, fz: 5, sharp: 1.6, twist: 0.0 },
    { labelZh: "圓形 7 階", labelEn: "Round 7", cross: 0, amp: 7.0, fx: 12, fz: 7, sharp: 1.5, twist: 0.0 },
  ],
  7: [
    { labelZh: "石砌 8×7", labelEn: "Stone 8×7", amp: 2.6, fx: 8, fz: 7, sharp: 1.4, twist: 0.0 },
    { labelZh: "方柱磚牆", labelEn: "Square Brick", cross: 1, sq: 7.2, amp: 2.4, fx: 8, fz: 8, sharp: 1.6, twist: 0.0 },
  ],
  8: [
    { labelZh: "天然松果", labelEn: "Pinecone", amp: 3.8, fx: 12, fz: 10, sharp: 1.3, twist: 0.0 },
    { labelZh: "立體龍鱗", labelEn: "Dragon Scale", amp: 4.6, fx: 10, fz: 8, sharp: 1.8, twist: 0.15 },
  ],
  9: [
    { labelZh: "俐落菱格", labelEn: "Crisp Diamond", amp: 3.6, fx: 10, fz: 6, sharp: 1.4, twist: 0.0 },
    { labelZh: "細緻切面", labelEn: "Fine Facets", amp: 2.8, fx: 14, fz: 9, sharp: 1.8, twist: 0.0 },
  ],
  10: [
    { labelZh: "柔和鉚釘", labelEn: "Soft Studs", amp: 3.2, fx: 14, fz: 10, sharp: 1.2, twist: 0.0 },
    { labelZh: "銳利尖刺", labelEn: "Sharp Spikes", amp: 4.4, fx: 12, fz: 8, sharp: 2.2, twist: 0.0 },
  ],
  11: [
    { labelZh: "6 拱廊", labelEn: "6-Arch", amp: 3.2, fx: 6, fz: 5, sharp: 1.4, twist: 0.0 },
    { labelZh: "8 拱廊", labelEn: "8-Arch", amp: 2.8, fx: 8, fz: 5, sharp: 1.6, twist: 0.0 },
  ],
  12: [
    { labelZh: "6 花瓣", labelEn: "6 Petals", amp: 4.2, fx: 6, fz: 5, sharp: 1.2, twist: 0.0 },
    { labelZh: "8 花瓣", labelEn: "8 Petals", amp: 3.6, fx: 8, fz: 5, sharp: 1.4, twist: 0.0 },
  ],
  13: [
    { labelZh: "輕柔絲褶", labelEn: "Soft Silk", amp: 5.5, fx: 8, fz: 5, sharp: 1.3, twist: 0.0 },
    { labelZh: "深邃裙擺", labelEn: "Deep Skirt", amp: 9.0, fx: 10, fz: 5, sharp: 1.8, twist: 0.0 },
  ],
  14: [
    { labelZh: "手拉坯感", labelEn: "Hand-Thrown", amp: 5.2, fx: 8, fz: 4, sharp: 1.1, twist: 0.0 },
    { labelZh: "沙丘流動", labelEn: "Sculpted Dune", amp: 7.4, fx: 10, fz: 6, sharp: 1.5, twist: 0.25 },
  ],
  15: [
    { labelZh: "精細蜂巢", labelEn: "Fine Hex", amp: 2.6, fx: 14, fz: 8, sharp: 1.4, twist: 0.0 },
    { labelZh: "粗獷六角", labelEn: "Bold Hex", amp: 4.0, fx: 8, fz: 5, sharp: 1.8, twist: 0.0 },
  ],
  16: [
    { labelZh: "柔波極小面", labelEn: "Soft Gyroid", amp: 3.4, fx: 6, fz: 4, sharp: 1.1, twist: 0.0 },
    { labelZh: "螺旋流波", labelEn: "Spiral Gyroid", amp: 4.2, fx: 8, fz: 6, sharp: 1.6, twist: 0.2 },
  ],
  17: [
    { labelZh: "向日葵種籽", labelEn: "Fibonacci Seeds", amp: 3.2, fx: 10, fz: 7, sharp: 1.3, twist: 0.0 },
    { labelZh: "緻密花盤", labelEn: "Dense Phyllo", amp: 2.4, fx: 16, fz: 10, sharp: 1.6, twist: 0.0 },
  ],
  18: [
    { labelZh: "珊瑚石紋", labelEn: "Coral Cells", amp: 3.2, fx: 10, fz: 7, sharp: 1.3, twist: 0.0 },
    { labelZh: "銳利晶胞", labelEn: "Crisp Voronoi", amp: 4.2, fx: 8, fz: 5, sharp: 2.0, twist: 0.0 },
  ],
  19: [
    { labelZh: "三浦人字摺", labelEn: "Miura-Ori", amp: 4.2, fx: 12, fz: 6, sharp: 1.6, twist: 0.0 },
    { labelZh: "細密摺紙", labelEn: "Fine Origami", amp: 2.8, fx: 18, fz: 9, sharp: 2.0, twist: 0.0 },
  ],
  20: [
    { labelZh: "經典扭索", labelEn: "Classic Guilloché", amp: 2.8, fx: 12, fz: 8, sharp: 1.3, twist: 0.0 },
    { labelZh: "深雕波帶", labelEn: "Deep Ribbon", amp: 4.0, fx: 8, fz: 6, sharp: 1.8, twist: 0.15 },
  ],
  21: [
    { labelZh: "寶石金字塔", labelEn: "Jewel Pyramids", amp: 3.6, fx: 12, fz: 8, sharp: 1.5, twist: 0.0 },
    { labelZh: "寬幅稜錐", labelEn: "Bold Facets", amp: 5.0, fx: 8, fz: 5, sharp: 1.2, twist: 0.0 },
  ],
  22: [
    { labelZh: "手工鍛銅", labelEn: "Hand-Hammered", amp: 2.0, fx: 14, fz: 10, sharp: 1.1, twist: 0.0 },
    { labelZh: "粗陶敲痕", labelEn: "Artisan Ceramic", amp: 3.0, fx: 10, fz: 7, sharp: 1.5, twist: 0.0 },
  ],
};

// Phase 5 Sculpt Controls
const brushHint = document.getElementById("brush-hint");
const brushRadiusSlider = document.getElementById("brush-radius-slider");
const brushRadiusValue = document.getElementById("brush-radius-value");
const brushStrengthSlider = document.getElementById("brush-strength-slider");
const brushStrengthValue = document.getElementById("brush-strength-value");
const brushUndoBtn = document.getElementById("brush-undo-btn");
const brushClearBtn = document.getElementById("brush-clear-btn");
// Phase C: 4-Ring x 8-Point Cage Lattice Controls
const cageEnableToggle = document.getElementById("cage-enable-toggle");
const cageBodyWrap = document.getElementById("cage-body-wrap");
const cageShow3dToggle = document.getElementById("cage-show-3d-toggle");
const cageRingBar = document.getElementById("cage-ring-bar");
const cageCanvas = document.getElementById("cage-canvas");
const cageHintReadout = document.getElementById("cage-hint-readout");
const cageSmoothSlider = document.getElementById("cage-smooth-slider");
const cageSmoothValue = document.getElementById("cage-smooth-value");
const cageRingExpandBtn = document.getElementById("cage-ring-expand-btn");
const cageRingShrinkBtn = document.getElementById("cage-ring-shrink-btn");
const cageRingResetBtn = document.getElementById("cage-ring-reset-btn");
const cageResetAllBtn = document.getElementById("cage-reset-all-btn");
// Phase D: Multi-Part Lamp Assembly & Local Library / Notes Controls
const assemblyEnableToggle = document.getElementById("assembly-enable-toggle");
const assemblyBodyWrap = document.getElementById("assembly-body-wrap");
const assemblySocketSelect = document.getElementById("assembly-socket-select");
const assemblyCordSelect = document.getElementById("assembly-cord-select");
const assemblyJointSelect = document.getElementById("assembly-joint-select");
const assemblyTolSlider = document.getElementById("assembly-tol-slider");
const assemblyTolValue = document.getElementById("assembly-tol-value");
const assemblyHeightSlider = document.getElementById("assembly-height-slider");
const assemblyHeightValue = document.getElementById("assembly-height-value");
const assemblyCanopyToggle = document.getElementById("assembly-canopy-toggle");
const assemblyExplodeSlider = document.getElementById("assembly-explode-slider");
const assemblyExplodeValue = document.getElementById("assembly-explode-value");
const assemblyViewAssembledBtn = document.getElementById("assembly-view-assembled-btn");
const assemblyViewExplodedBtn = document.getElementById("assembly-view-exploded-btn");
const assemblyShowBaseToggle = document.getElementById("assembly-show-base-toggle");
const assemblyShowCanopyToggle = document.getElementById("assembly-show-canopy-toggle");
const assemblySummaryLine = document.getElementById("assembly-summary-line");
const exportBaseStlBtn = document.getElementById("export-base-stl-btn");
const exportBase3mfBtn = document.getElementById("export-base-3mf-btn");
const assemblyCanopyExportRow = document.getElementById("assembly-canopy-export-row");
const exportCanopyStlBtn = document.getElementById("export-canopy-stl-btn");
const exportCanopy3mfBtn = document.getElementById("export-canopy-3mf-btn");

const libraryModalBtn = document.getElementById("library-modal-btn");
const libraryModal = document.getElementById("library-modal");
const libraryCloseBtn = document.getElementById("library-close-btn");
const libTabProjects = document.getElementById("lib-tab-projects");
const libTabNotes = document.getElementById("lib-tab-notes");
const libPanelProjects = document.getElementById("lib-panel-projects");
const libPanelNotes = document.getElementById("lib-panel-notes");
const libProjectNameInput = document.getElementById("lib-project-name-input");
const libSaveProjectBtn = document.getElementById("lib-save-project-btn");
const libImportJsonLabel = document.getElementById("lib-import-json-label");
const libImportJsonInput = document.getElementById("lib-import-json-input");
const libExportAllBtn = document.getElementById("lib-export-all-btn");
const libProjectsList = document.getElementById("lib-projects-list");
const noteTitleInput = document.getElementById("note-title-input");
const notePullSlicerBtn = document.getElementById("note-pull-slicer-btn");
const noteParamsPreview = document.getElementById("note-params-preview");
const noteRatingSelect = document.getElementById("note-rating-select");
const noteTextInput = document.getElementById("note-text-input");
const noteSaveBtn = document.getElementById("note-save-btn");
const noteExportBtn = document.getElementById("note-export-btn");
const libNotesList = document.getElementById("lib-notes-list");

const npAmpSlider = document.getElementById("np-amp-slider");
const npAmpValue = document.getElementById("np-amp-value");
const npFreqSlider = document.getElementById("np-freq-slider");
const npFreqValue = document.getElementById("np-freq-value");
const npTwistSlider = document.getElementById("np-twist-slider");
const npTwistValue = document.getElementById("np-twist-value");

const patNPtsSlider = document.getElementById("pat-n-pts");
const patNPtsVal = document.getElementById("pat-n-pts-val");
const patNLayersSlider = document.getElementById("pat-n-layers");
const patNLayersVal = document.getElementById("pat-n-layers-val");
const patSpiralSlider = document.getElementById("pat-spiral");
const patSpiralVal = document.getElementById("pat-spiral-val");
const patPushSlider = document.getElementById("pat-push-slider");
const patPushValue = document.getElementById("pat-push-value");
const patWidthSlider = document.getElementById("pat-width-slider");
const patWidthValue = document.getElementById("pat-width-value");

// Phase 8.1 Dual-Color Weave / Knit (Toolpath IR) Controls
const weaveEnableToggle = document.getElementById("weave-enable-toggle");
const weavePatternSelect = document.getElementById("weave-pattern-select");
const weaveFreqSlider = document.getElementById("weave-freq-slider");
const weaveFreqValue = document.getElementById("weave-freq-value");
const weaveAmpSlider = document.getElementById("weave-amp-slider");
const weaveAmpValue = document.getElementById("weave-amp-value");
const weaveCrestFlow = document.getElementById("weave-crest-flow");
const weaveCrestFlowVal = document.getElementById("weave-crest-flow-val");
const weaveValleyFlow = document.getElementById("weave-valley-flow");
const weaveValleyFlowVal = document.getElementById("weave-valley-flow-val");
const weaveZAmpSlider = document.getElementById("weave-z-amp-slider");
const weaveZAmpValue = document.getElementById("weave-z-amp-value");
const weaveZBadge = document.getElementById("weave-z-badge");
const weaveDroopToggle = document.getElementById("weave-droop-toggle");
const weaveDroopSlider = document.getElementById("weave-droop-slider");
const weaveDroopValue = document.getElementById("weave-droop-value");
// Phase B: Non-Planar FX & Double Wavy Wall Controls
const weaveDipSlider = document.getElementById("weave-dip-slider");
const weaveDipValue = document.getElementById("weave-dip-value");
const weaveFootShiftSlider = document.getElementById("weave-foot-shift-slider");
const weaveFootShiftValue = document.getElementById("weave-foot-shift-value");
const weaveExplicitSpeedToggle = document.getElementById("weave-explicit-speed-toggle");
const weaveSegSpeedWrap = document.getElementById("weave-seg-speed-wrap");
const weaveWallSpeedSlider = document.getElementById("weave-wall-speed-slider");
const weaveWallSpeedValue = document.getElementById("weave-wall-speed-value");
const weaveRidgeSpeedSlider = document.getElementById("weave-ridge-speed-slider");
const weaveRidgeSpeedValue = document.getElementById("weave-ridge-speed-value");
const weaveOverhangSpeedSlider = document.getElementById("weave-overhang-speed-slider");
const weaveOverhangSpeedValue = document.getElementById("weave-overhang-speed-value");
const doubleWallToggle = document.getElementById("double-wall-toggle");
const doubleWallSubWrap = document.getElementById("double-wall-sub-wrap");
const doubleWallThicknessSlider = document.getElementById("double-wall-thickness-slider");
const doubleWallThicknessValue = document.getElementById("double-wall-thickness-value");
const doubleWallWavesSlider = document.getElementById("double-wall-waves-slider");
const doubleWallWavesValue = document.getElementById("double-wall-waves-value");
const doubleWallAltToggle = document.getElementById("double-wall-alt-toggle");

// Phase 3 & 6 Halftone / Procedural Texture Controls
const texturePreviewCanvas = document.getElementById("texture-preview");
const texturePreviewCtx = texturePreviewCanvas.getContext("2d");
const imageUploadLabel = document.getElementById("image-upload-label");
const imageFileInput = document.getElementById("image-file-input");
const texScaleSlider = document.getElementById("tex-scale-slider");
const texScaleValue = document.getElementById("tex-scale-value");
const texSeedSlider = document.getElementById("tex-seed-slider");
const texSeedValue = document.getElementById("tex-seed-value");
const texRibLabel = document.getElementById("tex-rib-label");
const texRibSlider = document.getElementById("tex-rib-slider");
const texRibValue = document.getElementById("tex-rib-value");

/**
 * [UI-REDESIGN METADATA] Declarative Procedural Texture Catalog.
 * Groups: "basic" | "organic" | "kumiko"
 * `ribRole`: dynamic label for the 3rd shared procedural slider (#tex-rib-slider).
 * `perforationFriendly`: hints which textures work cleanly with open-pore Kumiko cutouts.
 */
const TEXTURE_CATALOG = {
  0:  { id: 0,  group: "basic",   label: "Wave",    zh: "波浪",     ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: false },
  1:  { id: 1,  group: "basic",   label: "Grad",    zh: "漸層",     ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: false },
  2:  { id: 2,  group: "basic",   label: "Check",   zh: "棋盤",     ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: true },
  3:  { id: 3,  group: "organic", label: "Noise",   zh: "雲霧噪點", ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: false },
  4:  { id: 4,  group: "organic", label: "Voro",    zh: "細胞網格", ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: true },
  5:  { id: 5,  group: "kumiko",  label: "Asanoha", zh: "組子麻葉", ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: true },
  6:  { id: 6,  group: "kumiko",  label: "Kikko",   zh: "組子龜甲", ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: true },
  7:  { id: 7,  group: "kumiko",  label: "Diamond", zh: "組子菱格", ribRole: "Rib",    ribZh: "肋寬", perforationFriendly: true },
  8:  { id: 8,  group: "organic", label: "Warp",    zh: "流體絞胎", ribRole: "Warp",   ribZh: "扭曲", perforationFriendly: false },
  9:  { id: 9,  group: "organic", label: "Ridged",  zh: "礦脈山脊", ribRole: "Sharp",  ribZh: "銳度", perforationFriendly: true },
  10: { id: 10, group: "organic", label: "Billow",  zh: "雲團礫石", ribRole: "Lobe",   ribZh: "圓潤", perforationFriendly: false },
  11: { id: 11, group: "organic", label: "Topo",    zh: "等高年輪", ribRole: "Line W", ribZh: "線寬", perforationFriendly: true },
  12: { id: 12, group: "organic", label: "Pores",   zh: "有機氣孔", ribRole: "Pore R", ribZh: "孔徑", perforationFriendly: true },
  13: { id: 13, group: "organic", label: "Turing",  zh: "圖靈迷宮", ribRole: "Stripe", ribZh: "紋寬", perforationFriendly: true },
  14: { id: 14, group: "organic", label: "Stipple", zh: "隨機圓點", ribRole: "Dot R",  ribZh: "點徑", perforationFriendly: true },
  15: { id: 15, group: "organic", label: "Crackle", zh: "陶瓷開片", ribRole: "Crack",  ribZh: "裂寬", perforationFriendly: true },
};
const perfEnableToggle = document.getElementById("perf-enable-toggle");
const perfThreshSlider = document.getElementById("perf-thresh-slider");
const perfThreshValue = document.getElementById("perf-thresh-value");
const perfBaseSlider = document.getElementById("perf-base-slider");
const perfBaseValue = document.getElementById("perf-base-value");
const perfRimSlider = document.getElementById("perf-rim-slider");
const perfRimValue = document.getElementById("perf-rim-value");
const bridgeBadge = document.getElementById("bridge-badge");
const projectionSelect = document.getElementById("projection-select");
const stepDepthSlider = document.getElementById("step-depth-slider");
const stepDepthValue = document.getElementById("step-depth-value");
const overhangBadge = document.getElementById("overhang-badge");
const contrastSlider = document.getElementById("contrast-slider");
const contrastValue = document.getElementById("contrast-value");
const repeatXSlider = document.getElementById("repeat-x-slider");
const repeatXValue = document.getElementById("repeat-x-value");
const repeatLockHint = document.getElementById("repeat-lock-hint");
const microSelect = document.getElementById("micro-select");
const microAmpSlider = document.getElementById("micro-amp-slider");
const microAmpValue = document.getElementById("micro-amp-value");
const invertToggle = document.getElementById("invert-toggle");

// Phase 4 & 6 Slicing & Export Controls
const nozzleSelect = document.getElementById("nozzle-select");
const layerHeightSlider = document.getElementById("layer-height-slider");
const layerHeightValue = document.getElementById("layer-height-value");
const layerHeightBadge = document.getElementById("layer-height-badge");
const wallThicknessSlider = document.getElementById("wall-thickness-slider");
const wallThicknessValue = document.getElementById("wall-thickness-value");
const resampleSlider = document.getElementById("resample-slider");
const resampleValue = document.getElementById("resample-value");
const seamTuckSlider = document.getElementById("seam-tuck-slider");
const seamTuckValue = document.getElementById("seam-tuck-value");
const colorAPicker = document.getElementById("color-a-picker");
const colorBPicker = document.getElementById("color-b-picker");
const toggleClay = document.getElementById("toggle-clay");
const toggleBeads = document.getElementById("toggle-beads");
const toggleSlices = document.getElementById("toggle-slices");
const toggleMesh = document.getElementById("toggle-mesh");
const export3mfBtn = document.getElementById("export-3mf-btn");
const exportGcodeBtn = document.getElementById("export-gcode-btn");
// Phase 8.8 Print Quality & Swap Stabilization Controls
const qualityPresetSelect = document.getElementById("quality-preset-select");
const qualitySpeedSlider = document.getElementById("quality-speed-slider");
const qualitySpeedValue = document.getElementById("quality-speed-value");
const qualityAccelSlider = document.getElementById("quality-accel-slider");
const qualityAccelValue = document.getElementById("quality-accel-value");
const qualityPrimeTailSlider = document.getElementById("quality-prime-tail-slider");
const qualityPrimeTailValue = document.getElementById("quality-prime-tail-value");
const qualityPostSwapSlider = document.getElementById("quality-post-swap-slider");
const qualityPostSwapValue = document.getElementById("quality-post-swap-value");
// Phase 8.6 Active Cooling Controls (X2D Dual Fan P1 + P2)
const coolTurboToggle = document.getElementById("cool-turbo-toggle");
const coolP1Slider = document.getElementById("cool-p1-slider");
const coolP1Value = document.getElementById("cool-p1-value");
const coolP2Slider = document.getElementById("cool-p2-slider");
const coolP2Value = document.getElementById("cool-p2-value");
const coolFirstLayersSlider = document.getElementById("cool-first-layers-slider");
const coolFirstLayersValue = document.getElementById("cool-first-layers-value");
const coolOverhangBoostToggle = document.getElementById("cool-overhang-boost-toggle");
const coolOverhangDegSlider = document.getElementById("cool-overhang-deg-slider");
const coolOverhangDegValue = document.getElementById("cool-overhang-deg-value");
const coolSlowdownSlider = document.getElementById("cool-slowdown-slider");
const coolSlowdownValue = document.getElementById("cool-slowdown-value");
const coolMinLayerTimeSlider = document.getElementById("cool-min-layer-time-slider");
const coolMinLayerTimeValue = document.getElementById("cool-min-layer-time-value");
// Phase A: Diagnostics, Layer Scrubber, Flip, Suggest Ideal & Cost Estimator
const diagColorBar = document.getElementById("diag-color-bar");
const diagLegendSpeed = document.getElementById("diag-legend-speed");
const diagLegendSlowdown = document.getElementById("diag-legend-slowdown");
const diagSpeedMinEl = document.getElementById("diag-speed-min");
const diagSpeedAvgEl = document.getElementById("diag-speed-avg");
const diagSpeedMaxEl = document.getElementById("diag-speed-max");
const diagPctOvEl = document.getElementById("diag-pct-ov");
const diagPctVolEl = document.getElementById("diag-pct-vol");
const diagPctLtEl = document.getElementById("diag-pct-lt");
const diagPctSwEl = document.getElementById("diag-pct-sw");
const layerSimToggleBtn = document.getElementById("layer-sim-toggle-btn");
const flipPieceBtn = document.getElementById("flip-piece-btn");
const flipPieceStep5Btn = document.getElementById("flip-piece-step5-btn");
const suggestIdealBtn = document.getElementById("suggest-ideal-btn");
const suggestIdealBanner = document.getElementById("suggest-ideal-banner");
const suggestIdealText = document.getElementById("suggest-ideal-text");
const suggestApplyFlipBtn = document.getElementById("suggest-apply-flip-btn");
const costCurrencySelect = document.getElementById("cost-currency-select");
const costPriceAInput = document.getElementById("cost-price-a-input");
const costPriceBInput = document.getElementById("cost-price-b-input");
const step5CostBreakdownEl = document.getElementById("step5-cost-breakdown");
const layerScrubberBar = document.getElementById("layer-scrubber-bar");
const scrubberPlayBtn = document.getElementById("scrubber-play-btn");
const scrubberSpeedBtn = document.getElementById("scrubber-speed-btn");
const layerScrubberSlider = document.getElementById("layer-scrubber-slider");
const scrubberToolDot = document.getElementById("scrubber-tool-dot");
const scrubberTextEl = document.getElementById("scrubber-text");
const scrubberCloseBtn = document.getElementById("scrubber-close-btn");
// Phase 8.2 Editable X2D G-code Templates
const gcodeStartTpl = document.getElementById("gcode-start-tpl");
const gcodeToolTpl = document.getElementById("gcode-tool-tpl");
const gcodeEndTpl = document.getElementById("gcode-end-tpl");
const gcodeTplResetBtn = document.getElementById("gcode-tpl-reset-btn");
// Phase 7.1 Lit Mode Controls
const litModeToggle = document.getElementById("lit-mode-toggle");
const litTempSlider = document.getElementById("lit-temp-slider");
const litTempValue = document.getElementById("lit-temp-value");
const litIntensitySlider = document.getElementById("lit-intensity-slider");
const litIntensityValue = document.getElementById("lit-intensity-value");
const litZSlider = document.getElementById("lit-z-slider");
const litZValue = document.getElementById("lit-z-value");
const litTransASlider = document.getElementById("lit-trans-a-slider");
const litTransAValue = document.getElementById("lit-trans-a-value");
const litTransBSlider = document.getElementById("lit-trans-b-slider");
const litTransBValue = document.getElementById("lit-trans-b-value");
const litProjToggle = document.getElementById("lit-proj-toggle");
const litBeamSoftnessSlider = document.getElementById("lit-beam-softness-slider");
const litBeamSoftnessValue = document.getElementById("lit-beam-softness-value");
const litProjIntensitySlider = document.getElementById("lit-proj-intensity-slider");
const litProjIntensityValue = document.getElementById("lit-proj-intensity-value");
// Phase 8.6 Infinite Cyclorama Stage & Filament Material Controls
const studioStageSelect = document.getElementById("studio-stage-select");
const studioBgPicker = document.getElementById("studio-bg-picker");
const studioBgHex = document.getElementById("studio-bg-hex");
const studioTimeSlider = document.getElementById("studio-time-slider");
const studioTimeValue = document.getElementById("studio-time-value");
const studioTableToggle = document.getElementById("studio-table-toggle");
const studioBboxToggle = document.getElementById("studio-bbox-toggle");
const finishASelect = document.getElementById("finish-a-select");
const finishBSelect = document.getElementById("finish-b-select");
// Phase 7.2 & 8.3 Showcase Export Controls
const pngResSelect = document.getElementById("png-res-select");
const pngTransparentToggle = document.getElementById("png-transparent-toggle");
const showcaseHideGrid = document.getElementById("showcase-hide-grid");
const pngSpecStripToggle = document.getElementById("png-spec-strip-toggle");
const exportPngBtn = document.getElementById("export-png-btn");
const vidResSelect = document.getElementById("vid-res-select");
const vidDurSelect = document.getElementById("vid-dur-select");
const vidFpsSelect = document.getElementById("vid-fps-select");
const exportVideoBtn = document.getElementById("export-video-btn");
const cancelVideoBtn = document.getElementById("cancel-video-btn");
const videoProgressWrap = document.getElementById("video-progress-wrap");
const videoProgressBar = document.getElementById("video-progress-bar");
const videoProgressText = document.getElementById("video-progress-text");
const viewport = document.getElementById("viewport");

const MAX_LOG_LINES = 150;
const logLines = [];

function appendLog(msg) {
  const ts = new Date().toLocaleTimeString("en-GB", { hour12: false });
  logLines.push(`[${ts}] ${msg}`);
  if (logLines.length > MAX_LOG_LINES) {
    logLines.splice(0, logLines.length - MAX_LOG_LINES);
  }
  logEl.textContent = logLines.join("\n") + "\n";
  logEl.scrollTop = logEl.scrollHeight;
}

// --- Three.js Scene Setup (Z-up) ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x121417);

const camera = new THREE.PerspectiveCamera(
  45,
  viewport.clientWidth / viewport.clientHeight,
  0.5,
  3000
);
camera.position.set(190, -190, 155);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 82);
controls.update();

// Studio 3-point lighting
const hemiLight = new THREE.HemisphereLight(0xdce6f5, 0x262c36, 0.55);
scene.add(hemiLight);
const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.25);
keyLight.position.set(170, -180, 240);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x9ec5e8, 0.55);
fillLight.position.set(-190, -110, 120);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
rimLight.position.set(0, 210, 180);
scene.add(rimLight);

let buildHelpers = null;

function addBuildVolume(xMm, yMm, zMm) {
  const grid = new THREE.GridHelper(xMm, 16, 0x3b424d, 0x22272e);
  grid.rotation.x = Math.PI / 2;
  grid.visible = false;
  scene.add(grid);

  const boxGeo = new THREE.BoxGeometry(xMm, yMm, zMm);
  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  const boxLines = new THREE.LineSegments(
    edgesGeo,
    new THREE.LineBasicMaterial({ color: 0x2e3540 })
  );
  boxLines.position.set(0, 0, zMm / 2);
  boxLines.visible = false;
  scene.add(boxLines);

  const oobBoxLines = new THREE.LineSegments(
    edgesGeo,
    new THREE.LineBasicMaterial({
      color: 0xe05a5a,
      transparent: true,
      opacity: 0.42,
    })
  );
  oobBoxLines.position.set(0, 0, zMm / 2);
  oobBoxLines.visible = false;
  scene.add(oobBoxLines);

  const axes = new THREE.AxesHelper(34);
  axes.visible = false;
  scene.add(axes);
  buildHelpers = { grid, boxLines, oobBoxLines, axes };
}

// 3D Brush cursor indicator sphere
const brushCursorGeo = new THREE.SphereGeometry(1, 20, 14);
const brushCursorMat = new THREE.MeshBasicMaterial({
  color: 0x3ea8d8,
  wireframe: true,
  transparent: true,
  opacity: 0.55,
  depthTest: false,
});
const brushCursor = new THREE.Mesh(brushCursorGeo, brushCursorMat);
brushCursor.visible = false;
scene.add(brushCursor);

// --- Active Geometry Objects ---
let baseMeshObject = null;
let clayProxyMesh = null;
let sliceLinesA = null;
let sliceLinesB = null;
let beadMeshA = null;
let beadMeshB = null;

const baseMeshMaterial = new THREE.MeshStandardMaterial({
  color: 0x768394,
  roughness: 0.65,
  metalness: 0.1,
  transparent: true,
  opacity: 0.25,
  side: THREE.DoubleSide,
  depthWrite: false,
});

const clayProxyMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.68,
  metalness: 0.03,
  side: THREE.DoubleSide,
});

const beadMaterialA = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color(colorAPicker.value),
  roughness: 0.82,
  metalness: 0.0,
});
const beadMaterialB = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color(colorBPicker.value),
  roughness: 0.82,
  metalness: 0.0,
});
const litUniformsA = attachTranslucencyShader(beadMaterialA, 0.85);
const litUniformsB = attachTranslucencyShader(beadMaterialB, 0.22);
const litController = new LitModeController({
  scene,
  studioLights: { hemiLight, keyLight, fillLight, rimLight },
  getBuildHelpers: () => buildHelpers,
  uniformsA: litUniformsA,
  uniformsB: litUniformsB,
});
const studioStage = new StudioStageController({
  scene,
  renderer,
  controls,
  studioLights: { hemiLight, keyLight, fillLight, rimLight },
  getBuildHelpers: () => buildHelpers,
});
const matLineA = new THREE.LineBasicMaterial({ color: new THREE.Color(colorAPicker.value) });
const matLineB = new THREE.LineBasicMaterial({ color: new THREE.Color(colorBPicker.value) });
const diagBeadMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.52,
  metalness: 0.04,
});
const diagLineMaterial = new THREE.LineBasicMaterial({ vertexColors: true });

// Phase A: Lightweight 3D Nozzle Head Indicator for Layer Scrubber playback
const nozzleMarkerGroup = new THREE.Group();
const nozzleConeGeo = new THREE.ConeGeometry(2.4, 9.0, 14);
nozzleConeGeo.rotateX(-Math.PI / 2); // point tip toward -Z
nozzleConeGeo.translate(0, 0, 4.5); // tip sits at local (0, 0, 0)
const nozzleConeMat = new THREE.MeshStandardMaterial({
  color: 0xd9a24c,
  roughness: 0.32,
  metalness: 0.78,
});
const nozzleConeMesh = new THREE.Mesh(nozzleConeGeo, nozzleConeMat);
const nozzleHaloGeo = new THREE.RingGeometry(2.8, 4.2, 24);
const nozzleHaloMat = new THREE.MeshBasicMaterial({
  color: 0x5b4be8,
  side: THREE.DoubleSide,
});
const nozzleHaloMesh = new THREE.Mesh(nozzleHaloGeo, nozzleHaloMat);
nozzleHaloMesh.position.z = 0.2;
nozzleMarkerGroup.add(nozzleConeMesh, nozzleHaloMesh);
nozzleMarkerGroup.visible = false;
scene.add(nozzleMarkerGroup);

// Phase A runtime state
const COST_STORAGE_KEY = "halftone_sculpt_cost_v1";
let diagColorMode = "color"; // "color" | "speed" | "slowdown"
let lastDiagSummary = null;
let solidLayerEndsA = null;
let solidLayerEndsB = null;
let lineLayerEndsA = null;
let lineLayerEndsB = null;
let scrubberOpen = false;
let scrubberPlaying = false;
let scrubberSpeedMult = 1;
let scrubberLayerFloat = 1;
let lastAnimFrameMs = 0;
let isPieceFlipped = false;
let lastTelemetryObj = null;
let lastSuggestionObj = null;

// Phase C: 4x8 Cage Lattice state & lightweight 3D wireframe overlay
const CAGE_RINGS = 4;
const CAGE_PTS = 8;
const cageOffsets = new Float32Array(CAGE_RINGS * CAGE_PTS);
let activeCageRing = 0;
let cage3dGroup = null;

function rebuildCage3dOverlay() {
  if (cage3dGroup) {
    scene.remove(cage3dGroup);
    cage3dGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    cage3dGroup = null;
  }
  if (!cageEnableToggle?.checked || !cageShow3dToggle?.checked) return;

  const [bx, by, bz] = latestBoundsMm;
  const baseR = Math.max(16, 0.5 * Math.max(bx || 80, by || 80) + 4.0);
  const maxZ = Math.max(20, bz || 150);

  cage3dGroup = new THREE.Group();
  const ringPts = [];

  for (let r = 0; r < CAGE_RINGS; r++) {
    const z = (r / (CAGE_RINGS - 1)) * maxZ;
    const isSel = r === activeCageRing;
    const pts = [];
    for (let p = 0; p < CAGE_PTS; p++) {
      const th = (p / CAGE_PTS) * Math.PI * 2;
      const rad = Math.max(8, baseR + cageOffsets[r * CAGE_PTS + p]);
      pts.push(new THREE.Vector3(rad * Math.cos(th), rad * Math.sin(th), z));
    }
    ringPts.push(pts);

    const loopGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const loopMat = new THREE.LineBasicMaterial({
      color: isSel ? 0x5b4be8 : 0x7a8296,
      transparent: true,
      opacity: isSel ? 0.95 : 0.42,
    });
    cage3dGroup.add(new THREE.LineLoop(loopGeo, loopMat));

    const dotGeo = new THREE.SphereGeometry(isSel ? 2.1 : 1.3, 10, 8);
    const dotMat = new THREE.MeshBasicMaterial({
      color: isSel ? 0x6d62f7 : 0x8e96a8,
    });
    for (const pt of pts) {
      const m = new THREE.Mesh(dotGeo, dotMat);
      m.position.copy(pt);
      cage3dGroup.add(m);
    }
  }

  // 8 vertical lattice ribs connecting rings 0..3
  const ribMat = new THREE.LineBasicMaterial({
    color: 0x7a8296,
    transparent: true,
    opacity: 0.35,
  });
  for (let p = 0; p < CAGE_PTS; p++) {
    const col = [ringPts[0][p], ringPts[1][p], ringPts[2][p], ringPts[3][p]];
    const ribGeo = new THREE.BufferGeometry().setFromPoints(col);
    cage3dGroup.add(new THREE.Line(ribGeo, ribMat));
  }

  scene.add(cage3dGroup);
}

function drawCageCanvas() {
  if (!cageCanvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssSize = Math.max(180, cageCanvas.clientWidth || 248);
  const px = Math.round(cssSize * dpr);
  if (cageCanvas.width !== px || cageCanvas.height !== px) {
    cageCanvas.width = px;
    cageCanvas.height = px;
  }
  const ctx = cageCanvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssSize, cssSize);

  const cx = cssSize * 0.5;
  const cy = cssSize * 0.5;
  const baseR = cssSize * 0.28;
  const maxOffPx = cssSize * 0.16; // maps ±24mm

  const toXY = (ring, idx) => {
    const th = (idx / CAGE_PTS) * Math.PI * 2 - Math.PI / 2;
    const off = cageOffsets[ring * CAGE_PTS + idx];
    const r = baseR + (off / 24.0) * maxOffPx;
    return [cx + r * Math.cos(th), cy + r * Math.sin(th)];
  };

  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 1;
  for (const r of [baseR - maxOffPx, baseR, baseR + maxOffPx]) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(4, r), 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let p = 0; p < CAGE_PTS; p++) {
    const th = (p / CAGE_PTS) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (baseR + maxOffPx + 6) * Math.cos(th), cy + (baseR + maxOffPx + 6) * Math.sin(th));
    ctx.stroke();
  }

  for (let r = 0; r < CAGE_RINGS; r++) {
    if (r === activeCageRing) continue;
    ctx.beginPath();
    for (let p = 0; p < CAGE_PTS; p++) {
      const [x, y] = toXY(r, p);
      if (p === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = "rgba(180,190,210,0.25)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  ctx.beginPath();
  for (let p = 0; p < CAGE_PTS; p++) {
    const [x, y] = toXY(activeCageRing, p);
    if (p === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(109, 98, 247, 0.22)";
  ctx.fill();
  ctx.strokeStyle = "#8a80ff";
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let p = 0; p < CAGE_PTS; p++) {
    const [x, y] = toXY(activeCageRing, p);
    const off = cageOffsets[activeCageRing * CAGE_PTS + p];
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = Math.abs(off) > 0.2 ? "#6d62f7" : "#eef0f8";
    ctx.fill();
    ctx.strokeStyle = "#181a20";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

function syncCageParamsToWasm() {
  const enabled = Boolean(cageEnableToggle?.checked);
  const smooth = parseFloat(cageSmoothSlider?.value || "0.75");
  if (cageBodyWrap) cageBodyWrap.classList.toggle("hidden", !enabled);
  if (cageSmoothValue) cageSmoothValue.textContent = smooth.toFixed(2);
  if (engine && typeof engine.set_cage_params === "function") {
    engine.set_cage_params(enabled, smooth, cageOffsets);
  }
  drawCageCanvas();
  rebuildCage3dOverlay();
}

function initPhaseCControls() {
  if (cageRingBar) {
    cageRingBar.querySelectorAll("[data-cage-ring]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCageRing = parseInt(btn.dataset.cageRing || "0", 10);
        cageRingBar.querySelectorAll("[data-cage-ring]").forEach((b) => {
          const isSel = parseInt(b.dataset.cageRing || "0", 10) === activeCageRing;
          b.classList.toggle("active", isSel);
          b.setAttribute("aria-pressed", isSel ? "true" : "false");
        });
        drawCageCanvas();
        rebuildCage3dOverlay();
      });
    });
  }

  cageEnableToggle?.addEventListener("change", () => {
    syncCageParamsToWasm();
    schedulePipelineUpdate();
  });
  cageShow3dToggle?.addEventListener("change", rebuildCage3dOverlay);
  cageSmoothSlider?.addEventListener("input", () => {
    syncCageParamsToWasm();
    if (cageEnableToggle?.checked) schedulePipelineUpdate();
  });

  const adjustActiveRing = (deltaMm) => {
    for (let p = 0; p < CAGE_PTS; p++) {
      const idx = activeCageRing * CAGE_PTS + p;
      cageOffsets[idx] = Math.max(-24, Math.min(24, cageOffsets[idx] + deltaMm));
    }
    syncCageParamsToWasm();
    if (cageEnableToggle?.checked) schedulePipelineUpdate();
  };
  cageRingExpandBtn?.addEventListener("click", () => adjustActiveRing(3.0));
  cageRingShrinkBtn?.addEventListener("click", () => adjustActiveRing(-3.0));
  cageRingResetBtn?.addEventListener("click", () => {
    for (let p = 0; p < CAGE_PTS; p++) cageOffsets[activeCageRing * CAGE_PTS + p] = 0;
    syncCageParamsToWasm();
    if (cageEnableToggle?.checked) schedulePipelineUpdate();
  });
  cageResetAllBtn?.addEventListener("click", () => {
    cageOffsets.fill(0);
    if (engine && typeof engine.reset_cage === "function") engine.reset_cage();
    syncCageParamsToWasm();
    if (cageEnableToggle?.checked) schedulePipelineUpdate();
  });

  if (cageCanvas) {
    let dragPtIdx = -1;
    const getCanvasPos = (evt) => {
      const rect = cageCanvas.getBoundingClientRect();
      return {
        x: evt.clientX - rect.left,
        y: evt.clientY - rect.top,
        size: Math.max(180, rect.width || 248),
      };
    };

    cageCanvas.addEventListener("pointerdown", (evt) => {
      const { x, y, size } = getCanvasPos(evt);
      const cx = size * 0.5;
      const cy = size * 0.5;
      const baseR = size * 0.28;
      const maxOffPx = size * 0.16;
      let best = -1;
      let bestD = 22;
      for (let p = 0; p < CAGE_PTS; p++) {
        const th = (p / CAGE_PTS) * Math.PI * 2 - Math.PI / 2;
        const r = baseR + (cageOffsets[activeCageRing * CAGE_PTS + p] / 24.0) * maxOffPx;
        const d = Math.hypot(x - (cx + r * Math.cos(th)), y - (cy + r * Math.sin(th)));
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best >= 0) {
        dragPtIdx = best;
        cageCanvas.setPointerCapture(evt.pointerId);
        playClick();
      }
    });

    cageCanvas.addEventListener("pointermove", (evt) => {
      if (dragPtIdx < 0) return;
      const { x, y, size } = getCanvasPos(evt);
      const cx = size * 0.5;
      const cy = size * 0.5;
      const baseR = size * 0.28;
      const maxOffPx = size * 0.16;
      const th = (dragPtIdx / CAGE_PTS) * Math.PI * 2 - Math.PI / 2;
      const proj = (x - cx) * Math.cos(th) + (y - cy) * Math.sin(th);
      const offMm = Math.max(-24, Math.min(24, ((proj - baseR) / maxOffPx) * 24.0));
      const snapped = Math.round(offMm * 2) / 2;
      cageOffsets[activeCageRing * CAGE_PTS + dragPtIdx] = snapped;
      if (cageHintReadout) {
        cageHintReadout.textContent = `R${activeCageRing + 1} · P${dragPtIdx + 1}: ${snapped >= 0 ? "+" : ""}${snapped.toFixed(1)} mm`;
      }
      playTick((snapped + 24) / 48);
      syncCageParamsToWasm();
      if (cageEnableToggle?.checked) schedulePipelineUpdate();
    });

    const endDrag = () => {
      dragPtIdx = -1;
    };
    cageCanvas.addEventListener("pointerup", endDrag);
    cageCanvas.addEventListener("pointercancel", endDrag);
  }

  macroCrossDepthSlider?.addEventListener("input", () => {
    syncMacroShapeParamsToWasm();
    schedulePipelineUpdate();
  });
  macroTwistCurveSelect?.addEventListener("change", () => {
    syncMacroShapeParamsToWasm();
    schedulePipelineUpdate();
  });
}

// ==========================================================================
// Phase D: Multi-Part Lamp Hardware Assembly & Local Library / Print Notes
// ==========================================================================
let assemblyBaseMesh = null;
let assemblyCanopyMesh = null;
let lastAssemblySummary = null;
let pulledNoteSnapshot = null;

const assemblyHardwareMat = new THREE.MeshStandardMaterial({
  color: 0x3b3f4a,
  roughness: 0.56,
  metalness: 0.14,
});

function applyAssemblyExplodeAndVisibility() {
  const enabled = Boolean(assemblyEnableToggle?.checked);
  const pct = parseInt(assemblyExplodeSlider?.value || "0", 10);
  const tExp = Math.max(0, Math.min(1, pct / 100));
  if (assemblyExplodeValue) assemblyExplodeValue.textContent = `${pct}%`;
  if (assemblyViewAssembledBtn) assemblyViewAssembledBtn.classList.toggle("active", pct === 0);
  if (assemblyViewExplodedBtn) assemblyViewExplodedBtn.classList.toggle("active", pct >= 95);

  const baseH = lastAssemblySummary?.base_height_mm || parseFloat(assemblyHeightSlider?.value || "26");
  const modelZ = latestBoundsMm[2] || 150;

  if (assemblyBaseMesh) {
    assemblyBaseMesh.visible = enabled && Boolean(assemblyShowBaseToggle?.checked ?? true);
    assemblyBaseMesh.position.z = -baseH - tExp * 44.0;
  }
  if (assemblyCanopyMesh) {
    assemblyCanopyMesh.visible =
      enabled && Boolean(assemblyCanopyToggle?.checked) && Boolean(assemblyShowCanopyToggle?.checked ?? true);
    assemblyCanopyMesh.position.z = modelZ + 14.0 + tExp * 48.0;
  }
}

function refreshAssemblyMeshesFromWasm() {
  if (!engine || wasmPoisoned) return;
  if (typeof engine.get_assembly_base_positions !== "function") return;

  const enabled = Boolean(assemblyEnableToggle?.checked);
  if (!enabled) {
    assemblyBaseMesh = replaceIndexedMesh(assemblyBaseMesh, new Float32Array(0), new Float32Array(0), new Uint32Array(0), assemblyHardwareMat, false);
    assemblyCanopyMesh = replaceIndexedMesh(assemblyCanopyMesh, new Float32Array(0), new Float32Array(0), new Uint32Array(0), assemblyHardwareMat, false);
    if (assemblySummaryLine) assemblySummaryLine.textContent = "—";
    return;
  }

  assemblyBaseMesh = replaceIndexedMesh(
    assemblyBaseMesh,
    engine.get_assembly_base_positions(),
    engine.get_assembly_base_normals(),
    engine.get_assembly_base_indices(),
    assemblyHardwareMat,
    Boolean(assemblyShowBaseToggle?.checked ?? true)
  );
  assemblyCanopyMesh = replaceIndexedMesh(
    assemblyCanopyMesh,
    engine.get_assembly_canopy_positions(),
    engine.get_assembly_canopy_normals(),
    engine.get_assembly_canopy_indices(),
    assemblyHardwareMat,
    Boolean(assemblyCanopyToggle?.checked) && Boolean(assemblyShowCanopyToggle?.checked ?? true)
  );
  if (typeof engine.get_assembly_summary === "function") {
    lastAssemblySummary = engine.get_assembly_summary();
  }
  renderAssemblySummaryLine();
  applyAssemblyExplodeAndVisibility();
}

function renderAssemblySummaryLine() {
  if (!assemblySummaryLine) return;
  const s = lastAssemblySummary;
  if (!s || !s.enabled) {
    assemblySummaryLine.textContent = "—";
    return;
  }
  assemblySummaryLine.textContent = t("assembly.summaryFmt", {
    baseD: (s.base_outer_diam_mm || 0).toFixed(1),
    baseH: Math.round(s.base_height_mm || 0),
    bore: (s.socket_bore_mm || 0).toFixed(1),
    fit: s.joint_fit_diam_mm > 0.1 ? s.joint_fit_diam_mm.toFixed(1) : "—",
  });
}

function syncLampAssemblyToWasm() {
  const enabled = Boolean(assemblyEnableToggle?.checked);
  const socketMode = parseInt(assemblySocketSelect?.value || "0", 10);
  const cordMode = parseInt(assemblyCordSelect?.value || "2", 10);
  const jointMode = parseInt(assemblyJointSelect?.value || "1", 10);
  const tolMm = parseFloat(assemblyTolSlider?.value || "0.25");
  const baseH = parseFloat(assemblyHeightSlider?.value || "26");
  const canopyOn = Boolean(assemblyCanopyToggle?.checked);

  if (assemblyBodyWrap) assemblyBodyWrap.classList.toggle("hidden", !enabled);
  if (assemblyTolValue) assemblyTolValue.textContent = `${tolMm.toFixed(2)}mm`;
  if (assemblyHeightValue) assemblyHeightValue.textContent = `${Math.round(baseH)}mm`;
  if (assemblyCanopyExportRow) assemblyCanopyExportRow.classList.toggle("hidden", !canopyOn);

  if (!engine || wasmPoisoned || typeof engine.set_lamp_assembly_config !== "function") return;
  try {
    lastAssemblySummary = engine.set_lamp_assembly_config(
      enabled,
      socketMode,
      cordMode,
      jointMode,
      tolMm,
      baseH,
      canopyOn
    );
    refreshAssemblyMeshesFromWasm();
  } catch (err) {
    appendLog(`Lamp assembly error: ${err}`);
  }
}

function handleExportAssemblyPart(partId, format) {
  if (!engine || wasmPoisoned) return;
  const partName = partId === 1 ? "ceiling_rose" : "lamp_base";
  try {
    if (format === "stl") {
      const bytes = engine.export_assembly_part_stl(partId);
      const blob = new Blob([bytes], { type: "model/stl" });
      triggerDownload(blob, `halftone_sculpt_${partName}.stl`);
      appendLog(`Exported ${partName}.stl (${(bytes.length / 1024).toFixed(1)} KB)`);
    } else {
      const bytes = engine.export_assembly_part_3mf(partId, "#3b3f4a");
      const blob = new Blob([bytes], { type: "model/3mf" });
      triggerDownload(blob, `halftone_sculpt_${partName}.3mf`);
      appendLog(`Exported ${partName}.3mf (${(bytes.length / 1024).toFixed(1)} KB)`);
    }
  } catch (err) {
    appendLog(`Assembly export failed (${partName}.${format}): ${err}`);
  }
}

function captureProjectSnapshot() {
  return {
    version: 1,
    profilePoints: profileEditor ? Array.from(profileEditor.getFlatControlPoints()) : [],
    formPreset: formPresetSelect?.value || "organic_torso",
    macro: {
      family: macroFamilySelect?.value || "0",
      amp: macroAmpSlider?.value || "0.0",
      freqX: macroFreqXSlider?.value || "12",
      freqZ: macroFreqZSlider?.value || "5",
      sharp: macroSharpSlider?.value || "1.2",
      famTwist: macroFamTwistSlider?.value || "0.00",
      baseFade: macroBaseFadeSlider?.value || "6",
      rimFade: macroRimFadeSlider?.value || "4",
      cross: macroCrossSelect?.value || "0",
      squareness: macroSquarenessSlider?.value || "6.0",
      sides: macroSidesSlider?.value || "6",
      rounding: macroRoundingSlider?.value || "0.35",
      crossDepth: macroCrossDepthSlider?.value || "0.18",
      globalTwist: macroGlobalTwistSlider?.value || "0.00",
      twistCurve: macroTwistCurveSelect?.value || "0",
      taper: macroTaperSlider?.value || "0.00",
      filletMode: macroFilletSelect?.value || "0",
      filletCount: macroFilletCountSlider?.value || "60",
      filletDepth: macroFilletDepthSlider?.value || "0.40",
    },
    wall: {
      thickness: wallThicknessSlider?.value || "1.20",
      resample: resampleSlider?.value || "1.8",
      doubleEnabled: Boolean(doubleWallToggle?.checked),
      doubleThickness: doubleWallThicknessSlider?.value || "2.4",
      doubleWaves: doubleWallWavesSlider?.value || "16",
      doubleAlt: Boolean(doubleWallAltToggle?.checked ?? true),
    },
    bottom: {
      mode: activeBottomMode,
      thickness: document.getElementById("bottom-thickness-slider")?.value || "1.6",
      hole: document.getElementById("bottom-hole-slider")?.value || "40",
    },
    assembly: {
      enabled: Boolean(assemblyEnableToggle?.checked),
      socket: assemblySocketSelect?.value || "0",
      cord: assemblyCordSelect?.value || "2",
      joint: assemblyJointSelect?.value || "1",
      tol: assemblyTolSlider?.value || "0.25",
      height: assemblyHeightSlider?.value || "26",
      canopy: Boolean(assemblyCanopyToggle?.checked),
      explode: assemblyExplodeSlider?.value || "0",
    },
    surface: {
      colorA: colorAPicker?.value || "#f0e4d0",
      colorB: colorBPicker?.value || "#243447",
      finishA: finishASelect?.value || "pla_basic",
      finishB: finishBSelect?.value || "pla_basic",
      proceduralKind: activeProceduralKind >= 0 ? activeProceduralKind : 0,
      scale: texScaleSlider?.value || "4",
      seed: texSeedSlider?.value || "42",
      rib: texRibSlider?.value || "0.16",
      projection: projectionSelect?.value || "0",
      stepDepth: stepDepthSlider?.value || "0.24",
      contrast: contrastSlider?.value || "1.30",
      repeatX: repeatXSlider?.value || "1",
      micro: microSelect?.value || "0",
      microAmp: microAmpSlider?.value || "0.08",
      invert: Boolean(invertToggle?.checked),
      perfEnabled: Boolean(perfEnableToggle?.checked),
      perfThresh: perfThreshSlider?.value || "0.31",
      perfBase: perfBaseSlider?.value || "8",
      perfRim: perfRimSlider?.value || "4",
    },
    weave: {
      enabled: Boolean(weaveEnableToggle?.checked),
      pattern: weavePatternSelect?.value || "0",
      freq: weaveFreqSlider?.value || "16",
      amp: weaveAmpSlider?.value || "1.6",
      crestFlow: weaveCrestFlow?.value || "1.50",
      valleyFlow: weaveValleyFlow?.value || "0.90",
      zAmp: weaveZAmpSlider?.value || "0.40",
      droopEnabled: Boolean(weaveDroopToggle?.checked),
      droopStrength: weaveDroopSlider?.value || "0.70",
      dip: weaveDipSlider?.value || "0.30",
      footShift: weaveFootShiftSlider?.value || "0.00",
      explicitSpeed: Boolean(weaveExplicitSpeedToggle?.checked),
      wallSpeed: weaveWallSpeedSlider?.value || "35",
      ridgeSpeed: weaveRidgeSpeedSlider?.value || "60",
      overhangSpeed: weaveOverhangSpeedSlider?.value || "50",
    },
    sculpt: {
      npAmp: npAmpSlider?.value || "0.0",
      npFreq: npFreqSlider?.value || "6",
      npTwist: npTwistSlider?.value || "0.0",
      patNPts: patNPtsSlider?.value || "4",
      patNLayers: patNLayersSlider?.value || "1",
      patSpiral: patSpiralSlider?.value || "0",
      patPush: patPushSlider?.value || "0.00",
      patWidth: patWidthSlider?.value || "0.00",
      cageEnabled: Boolean(cageEnableToggle?.checked),
      cageSmooth: cageSmoothSlider?.value || "0.75",
      cageOffsets: Array.from(cageOffsets),
    },
    print: {
      nozzle: nozzleSelect?.value || "0.4",
      layerHeight: layerHeightSlider?.value || "0.20",
      seamTuck: seamTuckSlider?.value || "0.20",
      preset: qualityPresetSelect?.value || "0",
      speed: qualitySpeedSlider?.value || "80",
      accel: qualityAccelSlider?.value || "5000",
      primeTail: qualityPrimeTailSlider?.value || "6.0",
      postSwap: qualityPostSwapSlider?.value || "8.0",
      turbo: Boolean(coolTurboToggle?.checked),
      p1: coolP1Slider?.value || "70",
      p2: coolP2Slider?.value || "0",
      offLayers: coolFirstLayersSlider?.value || "3",
      overhangBoost: Boolean(coolOverhangBoostToggle?.checked ?? true),
      overhangDeg: coolOverhangDegSlider?.value || "40",
      slowdown: coolSlowdownSlider?.value || "70",
      minLayerTime: coolMinLayerTimeSlider?.value || "6",
    },
  };
}

function restoreProjectSnapshot(st) {
  if (!st || typeof st !== "object") return;
  const setVal = (el, v) => {
    if (el && v !== undefined && v !== null) el.value = String(v);
  };
  const setChk = (el, v) => {
    if (el && typeof v === "boolean") el.checked = v;
  };

  if (st.formPreset) setVal(formPresetSelect, st.formPreset);
  if (st.macro) {
    setVal(macroFamilySelect, st.macro.family);
    setVal(macroAmpSlider, st.macro.amp);
    setVal(macroFreqXSlider, st.macro.freqX);
    setVal(macroFreqZSlider, st.macro.freqZ);
    setVal(macroSharpSlider, st.macro.sharp);
    setVal(macroFamTwistSlider, st.macro.famTwist);
    setVal(macroBaseFadeSlider, st.macro.baseFade);
    setVal(macroRimFadeSlider, st.macro.rimFade);
    setVal(macroCrossSelect, st.macro.cross);
    setVal(macroSquarenessSlider, st.macro.squareness);
    setVal(macroSidesSlider, st.macro.sides);
    setVal(macroRoundingSlider, st.macro.rounding);
    setVal(macroCrossDepthSlider, st.macro.crossDepth);
    setVal(macroGlobalTwistSlider, st.macro.globalTwist);
    setVal(macroTwistCurveSelect, st.macro.twistCurve);
    setVal(macroTaperSlider, st.macro.taper);
    setVal(macroFilletSelect, st.macro.filletMode);
    setVal(macroFilletCountSlider, st.macro.filletCount);
    setVal(macroFilletDepthSlider, st.macro.filletDepth);
    renderMacroVariationButtons(parseInt(macroFamilySelect.value, 10) || 0);
  }
  if (st.wall) {
    setVal(wallThicknessSlider, st.wall.thickness);
    setVal(resampleSlider, st.wall.resample);
    setChk(doubleWallToggle, st.wall.doubleEnabled);
    setVal(doubleWallThicknessSlider, st.wall.doubleThickness);
    setVal(doubleWallWavesSlider, st.wall.doubleWaves);
    setChk(doubleWallAltToggle, st.wall.doubleAlt);
  }
  if (st.bottom) {
    activeBottomMode = Number(st.bottom.mode) || 0;
    document.querySelectorAll("[data-bottom-mode]").forEach((b) => {
      const active = parseInt(b.dataset.bottomMode, 10) === activeBottomMode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
    setVal(document.getElementById("bottom-thickness-slider"), st.bottom.thickness);
    setVal(document.getElementById("bottom-hole-slider"), st.bottom.hole);
  }
  if (st.assembly) {
    setChk(assemblyEnableToggle, st.assembly.enabled);
    setVal(assemblySocketSelect, st.assembly.socket);
    setVal(assemblyCordSelect, st.assembly.cord);
    setVal(assemblyJointSelect, st.assembly.joint);
    setVal(assemblyTolSlider, st.assembly.tol);
    setVal(assemblyHeightSlider, st.assembly.height);
    setChk(assemblyCanopyToggle, st.assembly.canopy);
    setVal(assemblyExplodeSlider, st.assembly.explode);
  }
  if (st.surface) {
    setVal(colorAPicker, st.surface.colorA);
    setVal(colorBPicker, st.surface.colorB);
    beadMaterialA.color.set(colorAPicker.value);
    beadMaterialB.color.set(colorBPicker.value);
    matLineA.color.set(colorAPicker.value);
    matLineB.color.set(colorBPicker.value);
    if (st.surface.finishA) applyMaterialSelection("a", st.surface.finishA, false);
    if (st.surface.finishB) applyMaterialSelection("b", st.surface.finishB, false);
    activeProceduralKind = Number(st.surface.proceduralKind ?? 0);
    setVal(texScaleSlider, st.surface.scale);
    setVal(texSeedSlider, st.surface.seed);
    setVal(texRibSlider, st.surface.rib);
    document.querySelectorAll("[data-pattern]").forEach((b) => {
      b.classList.toggle("active-pattern", parseInt(b.dataset.pattern, 10) === activeProceduralKind);
    });
    if (engine) {
      engine.set_procedural_texture(
        activeProceduralKind,
        parseFloat(texScaleSlider.value),
        parseInt(texSeedSlider.value, 10),
        parseFloat(texRibSlider.value)
      );
      renderEngineTextureThumbnail();
    }
    setVal(projectionSelect, st.surface.projection);
    setVal(stepDepthSlider, st.surface.stepDepth);
    setVal(contrastSlider, st.surface.contrast);
    setVal(repeatXSlider, st.surface.repeatX);
    setVal(microSelect, st.surface.micro);
    setVal(microAmpSlider, st.surface.microAmp);
    setChk(invertToggle, st.surface.invert);
    setChk(perfEnableToggle, st.surface.perfEnabled);
    setVal(perfThreshSlider, st.surface.perfThresh);
    setVal(perfBaseSlider, st.surface.perfBase);
    setVal(perfRimSlider, st.surface.perfRim);
  }
  if (st.weave) {
    setChk(weaveEnableToggle, st.weave.enabled);
    setVal(weavePatternSelect, st.weave.pattern);
    setVal(weaveFreqSlider, st.weave.freq);
    setVal(weaveAmpSlider, st.weave.amp);
    setVal(weaveCrestFlow, st.weave.crestFlow);
    setVal(weaveValleyFlow, st.weave.valleyFlow);
    setVal(weaveZAmpSlider, st.weave.zAmp);
    setChk(weaveDroopToggle, st.weave.droopEnabled);
    setVal(weaveDroopSlider, st.weave.droopStrength);
    setVal(weaveDipSlider, st.weave.dip);
    setVal(weaveFootShiftSlider, st.weave.footShift);
    setChk(weaveExplicitSpeedToggle, st.weave.explicitSpeed);
    setVal(weaveWallSpeedSlider, st.weave.wallSpeed);
    setVal(weaveRidgeSpeedSlider, st.weave.ridgeSpeed);
    setVal(weaveOverhangSpeedSlider, st.weave.overhangSpeed);
  }
  if (st.sculpt) {
    setVal(npAmpSlider, st.sculpt.npAmp);
    setVal(npFreqSlider, st.sculpt.npFreq);
    setVal(npTwistSlider, st.sculpt.npTwist);
    setVal(patNPtsSlider, st.sculpt.patNPts);
    setVal(patNLayersSlider, st.sculpt.patNLayers);
    setVal(patSpiralSlider, st.sculpt.patSpiral);
    setVal(patPushSlider, st.sculpt.patPush);
    setVal(patWidthSlider, st.sculpt.patWidth);
    setChk(cageEnableToggle, st.sculpt.cageEnabled);
    setVal(cageSmoothSlider, st.sculpt.cageSmooth);
    cageOffsets.fill(0);
    if (Array.isArray(st.sculpt.cageOffsets)) {
      for (let i = 0; i < Math.min(cageOffsets.length, st.sculpt.cageOffsets.length); i++) {
        cageOffsets[i] = Number(st.sculpt.cageOffsets[i]) || 0;
      }
    }
  }
  if (st.print) {
    setVal(nozzleSelect, st.print.nozzle);
    setVal(layerHeightSlider, st.print.layerHeight);
    setVal(seamTuckSlider, st.print.seamTuck);
    setVal(qualityPresetSelect, st.print.preset);
    setVal(qualitySpeedSlider, st.print.speed);
    setVal(qualityAccelSlider, st.print.accel);
    setVal(qualityPrimeTailSlider, st.print.primeTail);
    setVal(qualityPostSwapSlider, st.print.postSwap);
    setChk(coolTurboToggle, st.print.turbo);
    setVal(coolP1Slider, st.print.p1);
    setVal(coolP2Slider, st.print.p2);
    setVal(coolFirstLayersSlider, st.print.offLayers);
    setChk(coolOverhangBoostToggle, st.print.overhangBoost);
    setVal(coolOverhangDegSlider, st.print.overhangDeg);
    setVal(coolSlowdownSlider, st.print.slowdown);
    setVal(coolMinLayerTimeSlider, st.print.minLayerTime);
    if (coolMinLayerTimeValue) coolMinLayerTimeValue.textContent = `${Math.round(parseFloat(coolMinLayerTimeSlider.value || "6"))}s`;
    if (engine && typeof engine.set_min_layer_time_sec === "function") {
      engine.set_min_layer_time_sec(parseFloat(coolMinLayerTimeSlider?.value || "6"));
    }
  }

  syncCoolingConfigToWasm();
  syncPrintQualityToWasm();
  syncMacroShapeParamsToWasm();
  syncCageParamsToWasm();
  syncBottomConfigToWasm();
  syncDoubleWavyWallToWasm();
  syncWeaveParamsToWasm();
  syncLampAssemblyToWasm();

  if (profileEditor && Array.isArray(st.profilePoints) && st.profilePoints.length >= 4) {
    profileEditor.setFlatControlPoints(st.profilePoints, false);
    rebuildVesselFromEditor(profileEditor.getFlatControlPoints());
  } else {
    runSlice();
  }
  syncUiChrome();
}

function buildSlicerSnapshotForNote() {
  const tel = lastTelemetryObj || {};
  const totalG = ((tel.tool_a_grams || 0) + (tel.tool_b_grams || 0)).toFixed(1);
  const timeStr = tel.total_time_sec > 0 ? formatDurationSec(tel.total_time_sec) : "—";
  const costStr = telCostEl?.textContent || "—";
  const wallStr = doubleWallToggle?.checked
    ? `DoubleWavy ${doubleWallThicknessSlider.value}mm`
    : `${wallThicknessSlider.value}mm`;
  return {
    nozzle: `${nozzleSelect.value}mm`,
    layerHeight: `${layerHeightSlider.value}mm`,
    wall: wallStr,
    materials: `A:${finishASelect.value} / B:${finishBSelect.value}`,
    speed: `${qualitySpeedSlider.value}mm/s (${qualityAccelSlider.value}mm/s²)`,
    cooling: `P1 ${coolP1Slider.value}% / P2 ${coolP2Slider.value}%${coolTurboToggle.checked ? " Turbo" : ""}`,
    estTime: timeStr,
    estGrams: `${totalG}g`,
    estCost: costStr,
    overhang: `${(tel.max_overhang_deg || 0).toFixed(1)}°${isPieceFlipped ? " (Flipped)" : ""}`,
  };
}

function formatNoteParamsSummary(snap) {
  if (!snap) return "—";
  return `Nozzle ${snap.nozzle} · LH ${snap.layerHeight} · Wall ${snap.wall}\n${snap.materials} · ${snap.speed}\nCooling ${snap.cooling} · Ov ${snap.overhang} · ${snap.estTime} / ${snap.estGrams} (${snap.estCost})`;
}

async function renderLocalLibraryLists() {
  if (libProjectsList) {
    const projects = await listProjects();
    libProjectsList.innerHTML = "";
    if (projects.length === 0) {
      const empty = document.createElement("div");
      empty.className = "lib-empty";
      empty.textContent = t("lib.emptyProjects");
      libProjectsList.appendChild(empty);
    } else {
      for (const proj of projects) {
        const card = document.createElement("div");
        card.className = "lib-item-card";
        const dateStr = new Date(proj.updatedAt || proj.createdAt || Date.now()).toLocaleString();
        const head = document.createElement("div");
        head.className = "lib-item-head";
        const title = document.createElement("span");
        title.className = "lib-item-title";
        title.textContent = proj.name || "Untitled";
        const meta = document.createElement("span");
        meta.className = "lib-item-meta mono";
        meta.textContent = proj.metaSummary || dateStr;
        head.append(title, meta);

        const actions = document.createElement("div");
        actions.className = "lib-item-actions";
        const mkBtn = (label, onClick, accent = false) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = accent ? "mini-btn accent-mini-btn" : "mini-btn";
          b.textContent = label;
          b.addEventListener("click", onClick);
          return b;
        };
        actions.append(
          mkBtn(t("lib.load"), () => {
            restoreProjectSnapshot(proj.state);
            libraryModal?.classList.add("hidden");
            appendLog(`Loaded local project "${proj.name}"`);
          }, true),
          mkBtn(t("lib.copy"), async () => {
            await duplicateProject(proj.id, t("lib.copySuffix"));
            await renderLocalLibraryLists();
          }),
          mkBtn(t("lib.json"), () => {
            const blob = new Blob([JSON.stringify(proj, null, 2)], { type: "application/json" });
            const safe = (proj.name || "project").replace(/[^A-Za-z0-9_\u4e00-\u9fff-]+/g, "_");
            triggerDownload(blob, `${safe}.json`);
          }),
          mkBtn(t("lib.delete"), async () => {
            await deleteProject(proj.id);
            await renderLocalLibraryLists();
          })
        );
        card.append(head, actions);
        libProjectsList.appendChild(card);
      }
    }
  }

  if (libNotesList) {
    const notes = await listNotes();
    libNotesList.innerHTML = "";
    if (notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "lib-empty";
      empty.textContent = t("lib.emptyNotes");
      libNotesList.appendChild(empty);
    } else {
      for (const note of notes) {
        const card = document.createElement("div");
        card.className = "lib-item-card";
        const head = document.createElement("div");
        head.className = "lib-item-head";
        const title = document.createElement("span");
        title.className = "lib-item-title";
        const stars = "★".repeat(Math.max(1, Math.min(5, Number(note.rating) || 5)));
        title.textContent = `${note.title || "Print Note"} · ${stars}`;
        const dateEl = document.createElement("span");
        dateEl.className = "lib-item-meta mono";
        dateEl.textContent = new Date(note.createdAt || Date.now()).toLocaleDateString();
        head.append(title, dateEl);

        const paramsEl = document.createElement("div");
        paramsEl.className = "note-params-box mono";
        paramsEl.textContent = formatNoteParamsSummary(note.params);

        const bodyEl = document.createElement("div");
        bodyEl.className = "lib-item-body";
        bodyEl.textContent = note.text || "";

        const actions = document.createElement("div");
        actions.className = "lib-item-actions";
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mini-btn";
        delBtn.textContent = t("lib.delete");
        delBtn.addEventListener("click", async () => {
          await deleteNote(note.id);
          await renderLocalLibraryLists();
        });
        actions.appendChild(delBtn);

        card.append(head, paramsEl);
        if (note.text) card.appendChild(bodyEl);
        card.appendChild(actions);
        libNotesList.appendChild(card);
      }
    }
  }
}

function initPhaseDControls() {
  [
    assemblyEnableToggle,
    assemblySocketSelect,
    assemblyCordSelect,
    assemblyJointSelect,
    assemblyCanopyToggle,
  ].forEach((el) => {
    el?.addEventListener("change", syncLampAssemblyToWasm);
  });
  [assemblyTolSlider, assemblyHeightSlider].forEach((el) => {
    el?.addEventListener("input", syncLampAssemblyToWasm);
  });
  assemblyExplodeSlider?.addEventListener("input", applyAssemblyExplodeAndVisibility);
  assemblyViewAssembledBtn?.addEventListener("click", () => {
    if (assemblyExplodeSlider) assemblyExplodeSlider.value = "0";
    applyAssemblyExplodeAndVisibility();
  });
  assemblyViewExplodedBtn?.addEventListener("click", () => {
    if (assemblyExplodeSlider) assemblyExplodeSlider.value = "100";
    applyAssemblyExplodeAndVisibility();
  });
  [assemblyShowBaseToggle, assemblyShowCanopyToggle].forEach((el) => {
    el?.addEventListener("change", applyAssemblyExplodeAndVisibility);
  });
  exportBaseStlBtn?.addEventListener("click", () => handleExportAssemblyPart(0, "stl"));
  exportBase3mfBtn?.addEventListener("click", () => handleExportAssemblyPart(0, "3mf"));
  exportCanopyStlBtn?.addEventListener("click", () => handleExportAssemblyPart(1, "stl"));
  exportCanopy3mfBtn?.addEventListener("click", () => handleExportAssemblyPart(1, "3mf"));

  // Local Library & Print Notes Modal
  const openLibModal = async (tab = "projects") => {
    libraryModal?.classList.remove("hidden");
    const isNotes = tab === "notes";
    libTabProjects?.classList.toggle("active", !isNotes);
    libTabProjects?.setAttribute("aria-selected", !isNotes ? "true" : "false");
    libTabNotes?.classList.toggle("active", isNotes);
    libTabNotes?.setAttribute("aria-selected", isNotes ? "true" : "false");
    libPanelProjects?.classList.toggle("hidden", isNotes);
    libPanelNotes?.classList.toggle("hidden", !isNotes);
    if (!pulledNoteSnapshot) {
      pulledNoteSnapshot = buildSlicerSnapshotForNote();
      if (noteParamsPreview) noteParamsPreview.textContent = formatNoteParamsSummary(pulledNoteSnapshot);
    }
    await renderLocalLibraryLists();
  };

  libraryModalBtn?.addEventListener("click", () => openLibModal("projects"));
  libraryCloseBtn?.addEventListener("click", () => libraryModal?.classList.add("hidden"));
  libraryModal?.addEventListener("click", (evt) => {
    if (evt.target === libraryModal) libraryModal.classList.add("hidden");
  });
  libTabProjects?.addEventListener("click", () => openLibModal("projects"));
  libTabNotes?.addEventListener("click", () => openLibModal("notes"));

  libSaveProjectBtn?.addEventListener("click", async () => {
    const rawName = (libProjectNameInput?.value || "").trim();
    const defaultTitle = document.getElementById("brand-family-title")?.textContent || "Untitled";
    const name = rawName || `${defaultTitle} ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    const [bx, by, bz] = latestBoundsMm;
    const metaSummary = `${bx.toFixed(0)}×${by.toFixed(0)}×${bz.toFixed(0)}mm · ${nozzleSelect.value}mm`;
    await saveProject({ name, metaSummary, state: captureProjectSnapshot() });
    if (libProjectNameInput) libProjectNameInput.value = "";
    await renderLocalLibraryLists();
    appendLog(`Saved project "${name}" to local IndexedDB Library`);
  });

  if (libImportJsonLabel && libImportJsonInput) {
    bindKeyboardFileTrigger(libImportJsonLabel, libImportJsonInput);
  }
  libImportJsonInput?.addEventListener("change", async (evt) => {
    const file = evt.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = await importProjectsFromJson(text);
      await renderLocalLibraryLists();
      appendLog(`Imported ${imported.length} project(s) from ${file.name}`);
    } catch (err) {
      appendLog(`Project JSON import failed: ${err}`);
    } finally {
      libImportJsonInput.value = "";
    }
  });

  libExportAllBtn?.addEventListener("click", async () => {
    const projects = await listProjects();
    const blob = new Blob([JSON.stringify({ version: 1, projects }, null, 2)], {
      type: "application/json",
    });
    triggerDownload(blob, "halftone_sculpt_library_backup.json");
    appendLog(`Exported ${projects.length} local project(s) backup JSON`);
  });

  notePullSlicerBtn?.addEventListener("click", () => {
    pulledNoteSnapshot = buildSlicerSnapshotForNote();
    if (noteParamsPreview) noteParamsPreview.textContent = formatNoteParamsSummary(pulledNoteSnapshot);
    if (noteTitleInput && !noteTitleInput.value.trim()) {
      noteTitleInput.value = document.getElementById("brand-family-title")?.textContent || "Lamp Test";
    }
  });

  noteSaveBtn?.addEventListener("click", async () => {
    const params = pulledNoteSnapshot || buildSlicerSnapshotForNote();
    const title =
      (noteTitleInput?.value || "").trim() ||
      document.getElementById("brand-family-title")?.textContent ||
      "Print Note";
    const text = (noteTextInput?.value || "").trim();
    const rating = parseInt(noteRatingSelect?.value || "5", 10);
    await saveNote({ title, rating, text, params });
    if (noteTextInput) noteTextInput.value = "";
    await renderLocalLibraryLists();
    appendLog(`Saved print note "${title}" to local IndexedDB`);
  });

  noteExportBtn?.addEventListener("click", async () => {
    const notes = await listNotes();
    const blob = new Blob([JSON.stringify({ version: 1, notes }, null, 2)], {
      type: "application/json",
    });
    triggerDownload(blob, "halftone_sculpt_print_notes.json");
    appendLog(`Exported ${notes.length} print note(s) JSON`);
  });

  window.addEventListener("keydown", (evt) => {
    if (evt.key === "Escape" && libraryModal && !libraryModal.classList.contains("hidden")) {
      libraryModal.classList.add("hidden");
    }
  });
}

function updateBaseMeshVisual(positions, normals) {
  if (baseMeshObject) {
    scene.remove(baseMeshObject);
    baseMeshObject.geometry.dispose();
    baseMeshObject = null;
  }
  if (positions.length === 0) return;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  baseMeshObject = new THREE.Mesh(geo, baseMeshMaterial);
  baseMeshObject.visible = toggleMesh.checked;
  scene.add(baseMeshObject);
}

function updateClayProxyVisual() {
  if (!engine) return;
  const positions = engine.get_clay_positions();
  const normals = engine.get_clay_normals();
  const colors = engine.get_clay_colors();
  const indices = engine.get_clay_indices();

  if (positions.length === 0 || indices.length === 0) {
    if (clayProxyMesh) {
      scene.remove(clayProxyMesh);
      clayProxyMesh.geometry.dispose();
      clayProxyMesh = null;
    }
    return;
  }

  if (
    clayProxyMesh &&
    clayProxyMesh.geometry.attributes.position &&
    clayProxyMesh.geometry.attributes.position.array.length === positions.length
  ) {
    clayProxyMesh.geometry.attributes.position.array.set(positions);
    clayProxyMesh.geometry.attributes.position.needsUpdate = true;
    clayProxyMesh.geometry.attributes.normal.array.set(normals);
    clayProxyMesh.geometry.attributes.normal.needsUpdate = true;
    clayProxyMesh.geometry.attributes.color.array.set(colors);
    clayProxyMesh.geometry.attributes.color.needsUpdate = true;
    clayProxyMesh.geometry.computeBoundingSphere();
    clayProxyMesh.visible = toggleClay.checked;
    return;
  }

  if (clayProxyMesh) {
    scene.remove(clayProxyMesh);
    clayProxyMesh.geometry.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  clayProxyMesh = new THREE.Mesh(geo, clayProxyMaterial);
  clayProxyMesh.visible = toggleClay.checked;
  scene.add(clayProxyMesh);
}

function replaceIndexedMesh(
  existing,
  positions,
  normals,
  indices,
  material,
  visible,
  opticalThickness = null
) {
  if (existing) {
    scene.remove(existing);
    existing.geometry.dispose();
  }
  if (positions.length === 0 || indices.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  const vertCount = positions.length / 3;
  if (opticalThickness && opticalThickness.length === vertCount) {
    geo.setAttribute("aOpticalThickness", new THREE.BufferAttribute(opticalThickness, 1));
  }
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.visible = visible;
  scene.add(mesh);
  return mesh;
}

function updateSliceVisuals(segA, segB) {
  if (sliceLinesA) {
    scene.remove(sliceLinesA);
    sliceLinesA.geometry.dispose();
    sliceLinesA = null;
  }
  if (sliceLinesB) {
    scene.remove(sliceLinesB);
    sliceLinesB.geometry.dispose();
    sliceLinesB = null;
  }

  if (segA.length > 0) {
    const geoA = new THREE.BufferGeometry();
    geoA.setAttribute("position", new THREE.BufferAttribute(segA, 3));
    sliceLinesA = new THREE.LineSegments(geoA, diagColorMode === "color" ? matLineA : diagLineMaterial);
    sliceLinesA.visible = toggleSlices.checked;
    scene.add(sliceLinesA);
  }
  if (segB.length > 0) {
    const geoB = new THREE.BufferGeometry();
    geoB.setAttribute("position", new THREE.BufferAttribute(segB, 3));
    sliceLinesB = new THREE.LineSegments(geoB, diagColorMode === "color" ? matLineB : diagLineMaterial);
    sliceLinesB.visible = toggleSlices.checked;
    scene.add(sliceLinesB);
  }
  applyDiagnosticColoringToLines();
  applyScrubberDrawRange();
}

let showColorA = true;
let showColorB = true;

function applyLayerVisibility() {
  const clayOn = toggleClay.checked;
  if (clayProxyMesh) clayProxyMesh.visible = clayOn;
  if (beadMeshA) beadMeshA.visible = !clayOn && toggleBeads.checked && showColorA;
  if (beadMeshB) beadMeshB.visible = !clayOn && toggleBeads.checked && showColorB;
  if (sliceLinesA) sliceLinesA.visible = toggleSlices.checked;
  if (sliceLinesB) sliceLinesB.visible = toggleSlices.checked;
  if (baseMeshObject) baseMeshObject.visible = toggleMesh.checked;
  syncUiChrome();
}

function renderEngineTextureThumbnail() {
  if (!engine) return;
  const dims = engine.get_image_dims();
  const luma = engine.get_image_luma();
  if (dims.length < 2 || luma.length === 0) return;

  const [iw, ih] = dims;
  const off = document.createElement("canvas");
  off.width = iw;
  off.height = ih;
  const offCtx = off.getContext("2d");
  const imgData = offCtx.createImageData(iw, ih);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    const g = luma[i];
    imgData.data[p] = g;
    imgData.data[p + 1] = g;
    imgData.data[p + 2] = g;
    imgData.data[p + 3] = 255;
  }
  offCtx.putImageData(imgData, 0, 0);
  texturePreviewCtx.clearRect(0, 0, 64, 64);
  texturePreviewCtx.drawImage(off, 0, 0, 64, 64);
}

function updateSafetyGuards() {
  const nozzle = parseFloat(nozzleSelect.value);

  const depth = parseFloat(stepDepthSlider.value);
  const safeDepth = nozzle * 0.6;
  stepDepthValue.textContent = depth.toFixed(2);
  if (depth <= safeDepth + 1e-4) {
    overhangBadge.textContent = t("status.stepSafe", {
      safe: safeDepth.toFixed(2),
      nozzle: nozzle.toFixed(1),
    });
    overhangBadge.className = "safety-badge status-ok";
  } else {
    overhangBadge.textContent = t("status.stepRisk", {
      safe: safeDepth.toFixed(2),
      pct: Math.round((depth / nozzle) * 100),
    });
    overhangBadge.className = "safety-badge status-warn";
  }

  const layerH = parseFloat(layerHeightSlider.value);
  const safeLayerH = nozzle * 0.8;
  layerHeightValue.textContent = layerH.toFixed(2);
  if (layerH <= safeLayerH + 1e-4) {
    layerHeightBadge.textContent = t("status.lhSafe", {
      safe: safeLayerH.toFixed(2),
      nozzle: nozzle.toFixed(1),
    });
    layerHeightBadge.className = "safety-badge status-ok";
  } else {
    layerHeightBadge.textContent = t("status.lhRisk", {
      safe: safeLayerH.toFixed(2),
      pct: Math.round((layerH / nozzle) * 100),
    });
    layerHeightBadge.className = "safety-badge status-warn";
  }
}

function syncRepeatXStep() {
  const isCylindrical = parseInt(projectionSelect.value, 10) === 0;
  if (isCylindrical) {
    repeatXSlider.step = "1";
    const snapped = Math.max(1, Math.round(parseFloat(repeatXSlider.value)));
    repeatXSlider.value = String(snapped);
    repeatXValue.textContent = String(snapped);
    repeatLockHint.textContent = t("surface.repeatInt");
  } else {
    repeatXSlider.step = "0.5";
    repeatXValue.textContent = parseFloat(repeatXSlider.value).toFixed(1);
    repeatLockHint.textContent = t("surface.repeatFree");
  }
}

let latestBoundsMm = [90, 90, 165];

function fitCameraToBounds(boundsMm) {
  if (!boundsMm || boundsMm.length < 3) return;
  const [bx, by, bz] = boundsMm;
  const radius = Math.max(8, 0.5 * Math.hypot(bx, by, bz));
  const centerZ = Math.max(6, bz * 0.5);
  const fovRad = (camera.fov * Math.PI) / 180;
  const dist = Math.min(680, Math.max(55, (radius / Math.sin(fovRad / 2)) * 1.38));

  const curDir = camera.position.clone().sub(controls.target);
  if (curDir.lengthSq() < 1e-4) {
    curDir.set(1, -1, 0.72);
  }
  curDir.normalize();
  controls.target.set(0, 0, centerZ);
  camera.position.copy(controls.target).addScaledVector(curDir, dist);
  controls.update();
}

function formatDurationSec(totalSec) {
  const s = Math.max(0, Math.round(totalSec || 0));
  if (s === 0) return "—";
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const remSec = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${remSec}s`;
  return `${remSec}s`;
}

let lastSummary = null;
let lastEngineVersion = null;

function renderPrintTelemetry(tel) {
  if (!tel) return;
  lastTelemetryObj = tel;
  const totalGrams = (tel.tool_a_grams || 0) + (tel.tool_b_grams || 0);
  const totalMeters = (tel.tool_a_meters || 0) + (tel.tool_b_meters || 0);

  if (telTimeEl) {
    telTimeEl.textContent = tel.total_time_sec > 0 ? formatDurationSec(tel.total_time_sec) : "—";
  }
  if (telFilamentEl) {
    telFilamentEl.textContent =
      totalGrams > 0.01 ? `${totalGrams.toFixed(1)} g / ${totalMeters.toFixed(2)} m` : "—";
  }
  renderCostEstimate(tel);
  if (telSplitEl) {
    telSplitEl.textContent =
      totalGrams > 0.01
        ? `A:${tel.tool_a_grams.toFixed(1)}g (${tel.tool_a_meters.toFixed(1)}m) · B:${tel.tool_b_grams.toFixed(1)}g (${tel.tool_b_meters.toFixed(1)}m)`
        : "—";
  }
  if (telSwapsEl) {
    telSwapsEl.textContent =
      tel.total_time_sec > 0 ? t("right.swapsCount", { n: tel.toolchange_count }) : "—";
  }

  // Phase A: Overall Print Overhang Check Badge (updates live on Flip 180° & any model)
  if (printOverhangBadge) {
    const ov = Number(tel.max_overhang_deg || 0);
    if (tel.total_layers > 0) {
      printOverhangBadge.classList.remove("hidden");
      const flipTag = isPieceFlipped ? t("status.flippedTag") : "";
      if (ov <= 45.0) {
        printOverhangBadge.textContent = t("status.printOvSafe", { deg: ov.toFixed(1), flip: flipTag });
        printOverhangBadge.className = "safety-badge status-ok";
      } else if (ov <= 58.0) {
        printOverhangBadge.textContent = t("status.printOvCaution", { deg: ov.toFixed(1), flip: flipTag });
        printOverhangBadge.className = "safety-badge status-warn";
      } else {
        printOverhangBadge.textContent = t("status.printOvDanger", { deg: ov.toFixed(1), flip: flipTag });
        printOverhangBadge.className = "safety-badge status-err";
      }
    } else {
      printOverhangBadge.classList.add("hidden");
    }
  }

  const fits = Boolean(tel.fits_build_volume);
  const [bx, by, bz] = latestBoundsMm;
  const dimsRaw = `${bx.toFixed(1)} × ${by.toFixed(1)} × ${bz.toFixed(1)}`;
  const bedMsg = fits
    ? t("status.fitsBed", { dims: dimsRaw })
    : t("status.exceedsBed", { dims: dimsRaw });
  if (volumeStatusEl) {
    volumeStatusEl.textContent = bedMsg;
    volumeStatusEl.className = fits ? "safety-badge status-ok" : "safety-badge status-err";
  }
  if (viewportDimsHud) {
    viewportDimsHud.classList.toggle("is-exceeded", !fits);
  }
  if (viewportOobBanner) {
    if (!fits) {
      viewportOobBanner.textContent = bedMsg;
      viewportOobBanner.classList.remove("hidden");
    } else {
      viewportOobBanner.classList.add("hidden");
    }
  }
  studioStage.setOutOfBounds(!fits);
  syncUiChrome();
}

function refreshPrintTelemetry() {
  if (!engine || wasmPoisoned || typeof engine.get_print_telemetry !== "function") return;
  try {
    renderPrintTelemetry(engine.get_print_telemetry());
  } catch (err) {
    appendLog(`Telemetry error: ${err}`);
  }
}

function updateTelemetry(summary) {
  lastSummary = summary;
  const [bx, by, bz] = summary.bounds_mm;
  latestBoundsMm = [bx, by, bz];
  const dimsStr = `${bx.toFixed(1)} × ${by.toFixed(1)} × ${bz.toFixed(1)} mm`;
  modelBoundsEl.textContent = dimsStr;
  if (viewportDimsText) viewportDimsText.textContent = dimsStr;
  if (viewportDimsHud) viewportDimsHud.classList.toggle("is-exceeded", Boolean(summary.exceeds_build_volume));
  if (activeModelKind === "gcode") {
    sliceLayersEl.textContent = t("right.layersSegs", {
      layers: summary.layer_count,
      segs: (summary.ir_segment_count || 0).toLocaleString(),
    });
  } else {
    sliceLayersEl.textContent = t("right.layersLoops", {
      layers: summary.layer_count,
      loops: summary.contour_count,
    });
  }
  litController.setModelHeight(bz);
  const totalSolidTris = summary.solid_triangles_a + summary.solid_triangles_b;
  solidTrisEl.textContent = `${totalSolidTris.toLocaleString()} (A:${summary.solid_triangles_a.toLocaleString()} / B:${summary.solid_triangles_b.toLocaleString()})`;
  studioStage.setModelTriangleCount(totalSolidTris);

  refreshPrintTelemetry();

  if (perfEnableToggle.checked && activeModelKind !== "gcode") {
    bridgeBadge.classList.remove("hidden");
    const gap = summary.max_bridge_span_mm || 0;
    if (gap <= 12.0) {
      bridgeBadge.textContent = t("status.bridgeOk", { gap: gap.toFixed(1) });
      bridgeBadge.className = "safety-badge status-ok";
    } else {
      bridgeBadge.textContent = t("status.bridgeRisk", { gap: gap.toFixed(1) });
      bridgeBadge.className = "safety-badge status-warn";
    }
  } else {
    bridgeBadge.classList.add("hidden");
  }

  const macroActive = isMacroShapeActive();
  if (macroActive && activeModelKind !== "gcode") {
    macroOverhangBadge.classList.remove("hidden");
    const deg = summary.max_macro_overhang_deg || 0;
    const lvl = summary.macro_overhang_level || 0;
    if (lvl === 0) {
      macroOverhangBadge.textContent = t("status.macroSafe", { deg: deg.toFixed(1) });
      macroOverhangBadge.className = "safety-badge status-ok";
      macroTurboBtn.classList.add("hidden");
    } else if (lvl === 1) {
      macroOverhangBadge.textContent = t("status.macroCaution", { deg: deg.toFixed(1) });
      macroOverhangBadge.className = "safety-badge status-warn";
      macroTurboBtn.classList.remove("hidden");
    } else {
      macroOverhangBadge.textContent = t("status.macroDanger", { deg: deg.toFixed(1) });
      macroOverhangBadge.className = "safety-badge status-err";
      macroTurboBtn.classList.remove("hidden");
    }
    updateMacroTurboBtnLabel();
  } else {
    macroOverhangBadge.classList.add("hidden");
    macroTurboBtn.classList.add("hidden");
  }

  const bottomWarnEl = document.getElementById("bottom-clamp-warning");
  if (bottomWarnEl) {
    if (summary.bottom_hole_clamped && summary.bottom_warning) {
      bottomWarnEl.textContent = summary.bottom_warning;
      bottomWarnEl.classList.remove("hidden");
    } else {
      bottomWarnEl.classList.add("hidden");
    }
  }
  syncUiChrome();
}

// --- Engine Controller ---
let engine = null;
let profileEditor = null;
let vesselScheduled = false;
let pendingProfilePoints = null;
let pipelineScheduled = false;
let fullMeshDirty = false;
let wasmPoisoned = false;
let activeProceduralKind = 0; // 0..7, or -1 if custom uploaded image
let activeModelKind = "vessel"; // "vessel" | "stl" | "coupon" | "gcode"
let cachedStl = null; // { name: string, bytes: Uint8Array }
let cachedGcode = null; // { name: string, text: string }

// Interactive 3D Brush state
let activeBrushMode = -1;
let isBrushing = false;
let currentStrokeCount = 0;
const strokeHistory = [];
let lastStampPos = null;
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

function syncSculptParamsToWasm() {
  if (!engine) return;
  const npAmp = parseFloat(npAmpSlider.value);
  const npFreq = parseInt(npFreqSlider.value, 10);
  const npTwist = parseFloat(npTwistSlider.value);
  const patNPts = parseInt(patNPtsSlider.value, 10);
  const patNLayers = parseInt(patNLayersSlider.value, 10);
  const patSpiral = parseInt(patSpiralSlider.value, 10);
  const patPush = parseFloat(patPushSlider.value);
  const patWidth = parseFloat(patWidthSlider.value);

  npAmpValue.textContent = npAmp.toFixed(1);
  npFreqValue.textContent = String(npFreq);
  npTwistValue.textContent = npTwist.toFixed(1);
  patNPtsVal.textContent = String(patNPts);
  patNLayersVal.textContent = String(patNLayers);
  patSpiralVal.textContent = String(patSpiral);
  patPushValue.textContent = patPush.toFixed(2);
  patWidthValue.textContent = patWidth.toFixed(2);

  engine.set_sculpt_params(
    npAmp,
    npFreq,
    npTwist,
    patNPts,
    patNLayers,
    patSpiral,
    patPush,
    patWidth
  );
}

function syncBrushActionButtons(stampCount = null) {
  const totalStamps =
    stampCount !== null ? stampCount : engine ? engine.brush_stamp_count() : 0;
  const hasUndoable = totalStamps > 0 || strokeHistory.length > 0;
  if (brushUndoBtn) {
    brushUndoBtn.disabled = !hasUndoable;
  }
  if (brushClearBtn) {
    brushClearBtn.disabled = totalStamps === 0;
  }
  const dockUndoBtn = document.getElementById("dock-undo-btn");
  if (dockUndoBtn) {
    dockUndoBtn.disabled = !hasUndoable;
  }
}

function updateBrushCounter() {
  const count = engine ? engine.brush_stamp_count() : 0;
  brushClearBtn.textContent = t("sculpt.clearCount", { n: count });
  syncBrushActionButtons(count);
}

function resetBrushHistory() {
  strokeHistory.length = 0;
  currentStrokeCount = 0;
  lastStampPos = null;
  updateBrushCounter();
}

function handlePipelineFailure(context, err) {
  appendLog(`${context}: ${err}`);
  const msg = String(err || "");
  const fatalWasm =
    /recursive use of an object|unreachable|RuntimeError|memory access out of bounds/i.test(msg);
  wasmStatusEl.textContent = fatalWasm ? t("status.errorReload") : t("status.error");
  wasmStatusEl.className = "value status-err";
  if (macroOverhangBadge && !macroOverhangBadge.classList.contains("hidden")) {
    macroOverhangBadge.textContent = t("status.errorReload");
    macroOverhangBadge.className = "safety-badge status-err";
  }
  if (fatalWasm) {
    wasmPoisoned = true;
  }
  export3mfBtn.disabled = true;
  exportGcodeBtn.disabled = true;
}

function runFastClayUpdate(sliceSummary = null) {
  if (!engine || wasmPoisoned) return;
  syncMacroShapeParamsToWasm();
  syncCageParamsToWasm();
  syncSculptParamsToWasm();
  try {
    const proxySummary = engine.rebuild_clay_proxy();
    updateClayProxyVisual();
    const summaryToShow = proxySummary || sliceSummary;
    if (summaryToShow) {
      updateTelemetry(summaryToShow);
    }
    updateBrushCounter();
    fullMeshDirty = true;
  } catch (err) {
    handlePipelineFailure("Clay proxy error", err);
  }
}

function refreshDualColorMeshes(summary) {
  const optThickA =
    typeof engine.get_solid_optical_thickness_a === "function"
      ? engine.get_solid_optical_thickness_a()
      : null;
  const optThickB =
    typeof engine.get_solid_optical_thickness_b === "function"
      ? engine.get_solid_optical_thickness_b()
      : null;
  beadMeshA = replaceIndexedMesh(
    beadMeshA,
    engine.get_solid_positions_a(),
    engine.get_solid_normals_a(),
    engine.get_solid_indices_a(),
    beadMaterialA,
    !toggleClay.checked && toggleBeads.checked,
    optThickA
  );
  beadMeshB = replaceIndexedMesh(
    beadMeshB,
    engine.get_solid_positions_b(),
    engine.get_solid_normals_b(),
    engine.get_solid_indices_b(),
    beadMaterialB,
    !toggleClay.checked && toggleBeads.checked,
    optThickB
  );
  litController.setLayerHeight(parseFloat(layerHeightSlider.value));
  updateClayProxyVisual();

  if (toggleSlices.checked) {
    updateSliceVisuals(engine.get_slice_segments_a(), engine.get_slice_segments_b());
  } else {
    updateSliceVisuals(new Float32Array(0), new Float32Array(0));
  }

  refreshDiagnosticsAndScrubberBuffers();
  applyDiagnosticColoring();
  applyScrubberDrawRange();
  refreshAssemblyMeshesFromWasm();

  fullMeshDirty = false;
  updateTelemetry(summary);
  updateBrushCounter();
  refreshLightProjectionTexture();
}

// ==========================================================================
// Phase A: Path Diagnostics, Layer Scrubber, Flip 180°, Suggest Ideal & Cost
// ==========================================================================
function diagModeToId(mode) {
  if (mode === "speed") return 1;
  if (mode === "slowdown") return 2;
  return 0;
}

function refreshDiagnosticsAndScrubberBuffers() {
  if (!engine || wasmPoisoned) return;
  try {
    if (typeof engine.get_diagnostics_summary === "function") {
      lastDiagSummary = engine.get_diagnostics_summary();
    }
    if (typeof engine.get_solid_layer_index_ends_a === "function") {
      solidLayerEndsA = engine.get_solid_layer_index_ends_a();
      solidLayerEndsB = engine.get_solid_layer_index_ends_b();
      lineLayerEndsA = engine.get_line_layer_vertex_ends_a();
      lineLayerEndsB = engine.get_line_layer_vertex_ends_b();
    }
    const totalLayers = Math.max(1, Number(lastDiagSummary?.total_layers || lastSummary?.layer_count || 1));
    if (layerScrubberSlider) {
      const prevMax = parseInt(layerScrubberSlider.max || "1", 10);
      const prevVal = parseInt(layerScrubberSlider.value || "1", 10);
      layerScrubberSlider.max = String(totalLayers);
      if (!scrubberOpen || prevVal >= prevMax) {
        layerScrubberSlider.value = String(totalLayers);
        scrubberLayerFloat = totalLayers;
      } else {
        const clamped = Math.max(1, Math.min(totalLayers, prevVal));
        layerScrubberSlider.value = String(clamped);
        scrubberLayerFloat = clamped;
      }
    }
    renderDiagnosticsLegend();
  } catch (err) {
    appendLog(`Diagnostics sync error: ${err}`);
  }
}

function renderDiagnosticsLegend() {
  if (diagLegendSpeed) {
    diagLegendSpeed.classList.toggle("hidden", diagColorMode !== "speed");
  }
  if (diagLegendSlowdown) {
    diagLegendSlowdown.classList.toggle("hidden", diagColorMode !== "slowdown");
  }
  const s = lastDiagSummary;
  if (!s) return;
  if (diagSpeedMinEl) diagSpeedMinEl.textContent = `${(s.min_speed_mm_s || 0).toFixed(0)} mm/s`;
  if (diagSpeedAvgEl) diagSpeedAvgEl.textContent = `avg ${(s.avg_speed_mm_s || 0).toFixed(0)}`;
  if (diagSpeedMaxEl) diagSpeedMaxEl.textContent = `${(s.max_speed_mm_s || 0).toFixed(0)} mm/s`;
  if (diagPctOvEl) diagPctOvEl.textContent = t("diag.slowOv", { pct: (s.pct_overhang_slow || 0).toFixed(0) });
  if (diagPctVolEl) diagPctVolEl.textContent = t("diag.slowVol", { pct: (s.pct_volumetric_slow || 0).toFixed(0) });
  if (diagPctLtEl) diagPctLtEl.textContent = t("diag.slowLt", { pct: (s.pct_layer_time_slow || 0).toFixed(0) });
  if (diagPctSwEl) diagPctSwEl.textContent = t("diag.slowSw", { pct: (s.pct_post_swap_slow || 0).toFixed(0) });
}

function applyDiagnosticColoringToLines() {
  if (!engine || wasmPoisoned) return;
  const modeId = diagModeToId(diagColorMode);
  if (modeId === 0) {
    if (sliceLinesA) sliceLinesA.material = matLineA;
    if (sliceLinesB) sliceLinesB.material = matLineB;
    return;
  }
  if (sliceLinesA && typeof engine.get_line_diag_colors_a === "function") {
    const colA = engine.get_line_diag_colors_a(modeId);
    if (colA.length === sliceLinesA.geometry.attributes.position.array.length) {
      sliceLinesA.geometry.setAttribute("color", new THREE.BufferAttribute(colA, 3));
      sliceLinesA.material = diagLineMaterial;
    }
  }
  if (sliceLinesB && typeof engine.get_line_diag_colors_b === "function") {
    const colB = engine.get_line_diag_colors_b(modeId);
    if (colB.length === sliceLinesB.geometry.attributes.position.array.length) {
      sliceLinesB.geometry.setAttribute("color", new THREE.BufferAttribute(colB, 3));
      sliceLinesB.material = diagLineMaterial;
    }
  }
}

function applyDiagnosticColoring() {
  if (!engine || wasmPoisoned) return;
  const modeId = diagModeToId(diagColorMode);
  if (diagColorBar) {
    diagColorBar.querySelectorAll("[data-diag-mode]").forEach((btn) => {
      const active = btn.dataset.diagMode === diagColorMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }
  if (modeId === 0) {
    if (beadMeshA) beadMeshA.material = beadMaterialA;
    if (beadMeshB) beadMeshB.material = beadMaterialB;
  } else {
    if (beadMeshA && typeof engine.get_solid_diag_colors_a === "function") {
      const colA = engine.get_solid_diag_colors_a(modeId);
      if (colA.length === beadMeshA.geometry.attributes.position.array.length) {
        beadMeshA.geometry.setAttribute("color", new THREE.BufferAttribute(colA, 3));
        beadMeshA.material = diagBeadMaterial;
      }
    }
    if (beadMeshB && typeof engine.get_solid_diag_colors_b === "function") {
      const colB = engine.get_solid_diag_colors_b(modeId);
      if (colB.length === beadMeshB.geometry.attributes.position.array.length) {
        beadMeshB.geometry.setAttribute("color", new THREE.BufferAttribute(colB, 3));
        beadMeshB.material = diagBeadMaterial;
      }
    }
  }
  applyDiagnosticColoringToLines();
  renderDiagnosticsLegend();
}

function setDiagnosticColorMode(nextMode) {
  diagColorMode = nextMode === "speed" || nextMode === "slowdown" ? nextMode : "color";
  if (diagColorMode !== "color") {
    if (litModeToggle && litModeToggle.checked) {
      litModeToggle.checked = false;
      syncLitModeFromUi();
    }
    if (toggleClay && toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
      if (fullMeshDirty) runHalftoneAndSolidify();
    }
  }
  refreshDiagnosticsAndScrubberBuffers();
  applyDiagnosticColoring();
}

function setScrubberOpen(open) {
  scrubberOpen = Boolean(open);
  if (!scrubberOpen) {
    scrubberPlaying = false;
  } else {
    if (toggleClay && toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
      if (fullMeshDirty) runHalftoneAndSolidify();
    }
    const total = Math.max(1, parseInt(layerScrubberSlider?.max || "1", 10));
    if (parseInt(layerScrubberSlider?.value || "1", 10) >= total && total > 1) {
      const startL = Math.max(1, Math.round(total * 0.6));
      if (layerScrubberSlider) layerScrubberSlider.value = String(startL);
      scrubberLayerFloat = startL;
    }
  }
  if (layerScrubberBar) layerScrubberBar.classList.toggle("hidden", !scrubberOpen);
  if (layerSimToggleBtn) {
    layerSimToggleBtn.classList.toggle("active", scrubberOpen);
    layerSimToggleBtn.setAttribute("aria-pressed", scrubberOpen ? "true" : "false");
    layerSimToggleBtn.textContent = scrubberOpen ? t("diag.layerSimActive") : t("diag.layerSim");
  }
  syncScrubberPlayButton();
  applyScrubberDrawRange();
}

function syncScrubberPlayButton() {
  if (!scrubberPlayBtn) return;
  scrubberPlayBtn.textContent = scrubberPlaying ? "⏸" : "▶";
  scrubberPlayBtn.classList.toggle("active", scrubberPlaying);
  scrubberPlayBtn.setAttribute("aria-pressed", scrubberPlaying ? "true" : "false");
}

function applyScrubberDrawRange() {
  if (!scrubberOpen) {
    if (beadMeshA) beadMeshA.geometry.setDrawRange(0, Infinity);
    if (beadMeshB) beadMeshB.geometry.setDrawRange(0, Infinity);
    if (sliceLinesA) sliceLinesA.geometry.setDrawRange(0, Infinity);
    if (sliceLinesB) sliceLinesB.geometry.setDrawRange(0, Infinity);
    nozzleMarkerGroup.visible = false;
    return;
  }

  const total = Math.max(1, Number(lastDiagSummary?.total_layers || solidLayerEndsA?.length || 1));
  const curLayer = Math.max(1, Math.min(total, parseInt(layerScrubberSlider?.value || String(total), 10)));
  const idx = curLayer - 1;

  if (beadMeshA && solidLayerEndsA && solidLayerEndsA.length > 0) {
    const endA = solidLayerEndsA[Math.min(idx, solidLayerEndsA.length - 1)];
    beadMeshA.geometry.setDrawRange(0, endA);
  }
  if (beadMeshB && solidLayerEndsB && solidLayerEndsB.length > 0) {
    const endB = solidLayerEndsB[Math.min(idx, solidLayerEndsB.length - 1)];
    beadMeshB.geometry.setDrawRange(0, endB);
  }
  if (sliceLinesA && lineLayerEndsA && lineLayerEndsA.length > 0) {
    const endLA = lineLayerEndsA[Math.min(idx, lineLayerEndsA.length - 1)];
    sliceLinesA.geometry.setDrawRange(0, endLA);
  }
  if (sliceLinesB && lineLayerEndsB && lineLayerEndsB.length > 0) {
    const endLB = lineLayerEndsB[Math.min(idx, lineLayerEndsB.length - 1)];
    sliceLinesB.geometry.setDrawRange(0, endLB);
  }

  const zVal = lastDiagSummary?.layer_z_mm?.[idx] ?? curLayer * parseFloat(layerHeightSlider.value || "0.2");
  const toolId = lastDiagSummary?.layer_tool_id?.[idx] ?? (idx % 2);
  const hasSwap = Boolean(lastDiagSummary?.layer_has_toolchange?.[idx]);
  const toolColor = toolId === 0 ? colorAPicker.value : colorBPicker.value;

  if (scrubberToolDot) scrubberToolDot.style.background = toolColor;
  if (scrubberTextEl) {
    scrubberTextEl.textContent = `L ${curLayer}/${total} · ${zVal.toFixed(1)}mm · T${toolId}${hasSwap ? " ⇄" : ""}`;
  }

  const xyz = lastDiagSummary?.layer_head_xyz;
  if (xyz && xyz.length >= (idx + 1) * 3) {
    nozzleMarkerGroup.position.set(xyz[idx * 3], xyz[idx * 3 + 1], xyz[idx * 3 + 2]);
    nozzleHaloMat.color.set(toolColor);
    nozzleMarkerGroup.visible = true;
  } else {
    nozzleMarkerGroup.visible = false;
  }
}

function syncFlipButtonsUi() {
  const disabled = activeModelKind === "gcode";
  for (const [btn, labelOff, labelOn] of [
    [flipPieceBtn, "diag.flipShort", "diag.flipShortActive"],
    [flipPieceStep5Btn, "print.flipPiece", "print.flipPieceActive"],
  ]) {
    if (!btn) continue;
    btn.disabled = disabled;
    btn.classList.toggle("active", isPieceFlipped && !disabled);
    btn.setAttribute("aria-pressed", isPieceFlipped && !disabled ? "true" : "false");
    btn.textContent = isPieceFlipped && !disabled ? t(labelOn) : t(labelOff);
  }
}

function setPieceFlipped(nextFlipped) {
  if (!engine || wasmPoisoned || activeModelKind === "gcode") return;
  if (typeof engine.set_flip_upside_down !== "function") return;
  isPieceFlipped = Boolean(engine.set_flip_upside_down(Boolean(nextFlipped)));
  syncFlipButtonsUi();
  updateBaseMeshVisual(engine.get_mesh_positions(), engine.get_mesh_normals());
  runSlice();
  if (suggestApplyFlipBtn && isPieceFlipped) {
    suggestApplyFlipBtn.classList.add("hidden");
  }
  appendLog(`Orientation -> ${isPieceFlipped ? "Flipped 180° (upside-down print check)" : "Upright (0°)"}`);
}

function loadCostConfig() {
  const def = { currency: "NT$", priceA: 650, priceB: 650 };
  try {
    const raw = localStorage.getItem(COST_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      currency: ["NT$", "US$", "€", "¥"].includes(parsed.currency) ? parsed.currency : def.currency,
      priceA: Number.isFinite(Number(parsed.priceA)) ? Math.max(0, Number(parsed.priceA)) : def.priceA,
      priceB: Number.isFinite(Number(parsed.priceB)) ? Math.max(0, Number(parsed.priceB)) : def.priceB,
    };
  } catch (_err) {
    return def;
  }
}

function saveCostConfig() {
  try {
    const cfg = {
      currency: costCurrencySelect?.value || "NT$",
      priceA: Math.max(0, parseFloat(costPriceAInput?.value || "650") || 0),
      priceB: Math.max(0, parseFloat(costPriceBInput?.value || "650") || 0),
    };
    localStorage.setItem(COST_STORAGE_KEY, JSON.stringify(cfg));
  } catch (_err) {
    // Ignore storage errors
  }
}

function initCostConfigUi() {
  const cfg = loadCostConfig();
  if (costCurrencySelect) costCurrencySelect.value = cfg.currency;
  if (costPriceAInput) costPriceAInput.value = String(cfg.priceA);
  if (costPriceBInput) costPriceBInput.value = String(cfg.priceB);
}

function renderCostEstimate(tel) {
  const data = tel || lastTelemetryObj;
  const cur = costCurrencySelect?.value || "NT$";
  const pA = Math.max(0, parseFloat(costPriceAInput?.value || "0") || 0);
  const pB = Math.max(0, parseFloat(costPriceBInput?.value || "0") || 0);
  const gA = Number(data?.tool_a_grams || 0);
  const gB = Number(data?.tool_b_grams || 0);
  if (gA + gB <= 0.01) {
    if (telCostEl) telCostEl.textContent = "—";
    if (step5CostBreakdownEl) step5CostBreakdownEl.textContent = "—";
    return;
  }
  const cA = (gA / 1000) * pA;
  const cB = (gB / 1000) * pB;
  const total = cA + cB;
  const digits = cur === "NT$" || cur === "¥" ? 1 : 2;
  if (telCostEl) {
    telCostEl.textContent = `≈ ${cur} ${total.toFixed(digits)}`;
  }
  if (step5CostBreakdownEl) {
    step5CostBreakdownEl.textContent = t("print.costBreakdown", {
      cur: `${cur} `,
      total: total.toFixed(digits),
      a: cA.toFixed(digits),
      b: cB.toFixed(digits),
    });
  }
}

function renderSuggestIdealBanner() {
  if (!suggestIdealBanner || !suggestIdealText) return;
  const sug = lastSuggestionObj;
  if (!sug) {
    suggestIdealBanner.classList.add("hidden");
    return;
  }
  const reasonKeyMap = {
    flip_recommended: "print.reasonFlip",
    steep_overhang: "print.reasonSteep",
    weave_mode: "print.reasonWeave",
    kumiko_detail: "print.reasonKumiko",
    large_lampshade: "print.reasonLarge",
    balanced_fine: "print.reasonBalanced",
  };
  const effectiveReasonCode =
    isPieceFlipped && sug.reason_code === "flip_recommended"
      ? (sug.current_overhang_deg > 48.0 ? "steep_overhang" : "balanced_fine")
      : sug.reason_code;
  const reasonLabel = t(reasonKeyMap[effectiveReasonCode] || "print.reasonBalanced");
  let msg = t("print.suggestApplied", {
    nozzle: sug.nozzle_mm.toFixed(1),
    lh: sug.layer_height_mm.toFixed(2),
    speed: Math.round(sug.base_speed_mm_s),
    reason: reasonLabel,
  });
  if (sug.suggest_flip && !isPieceFlipped) {
    msg += " " + t("print.suggestFlipHint", {
      up: sug.current_overhang_deg.toFixed(0),
      dn: sug.flipped_overhang_deg.toFixed(0),
    });
  }
  suggestIdealText.textContent = msg;
  suggestIdealBanner.classList.remove("hidden");
  if (suggestApplyFlipBtn) {
    suggestApplyFlipBtn.classList.toggle("hidden", !(sug.suggest_flip && !isPieceFlipped && activeModelKind !== "gcode"));
  }
}

function handleSuggestIdeal() {
  if (!engine || wasmPoisoned || typeof engine.suggest_ideal_print_settings !== "function") return;
  try {
    const sug = engine.suggest_ideal_print_settings();
    lastSuggestionObj = sug;

    nozzleSelect.value = sug.nozzle_mm >= 0.7 ? "0.8" : "0.4";
    layerHeightSlider.value = sug.layer_height_mm.toFixed(2);
    layerHeightValue.textContent = sug.layer_height_mm.toFixed(2);

    qualityPresetSelect.value = String(sug.speed_preset);
    qualitySpeedSlider.value = String(Math.round(sug.base_speed_mm_s));
    qualityAccelSlider.value = String(Math.round(sug.print_accel_mm_s2));

    coolTurboToggle.checked = Boolean(sug.turbo_mode);
    coolP1Slider.value = String(sug.part_fan_pct);
    coolP2Slider.value = String(sug.aux_fan_pct);
    coolSlowdownSlider.value = String(sug.overhang_slowdown_pct);

    syncCoolingConfigToWasm();
    syncPrintQualityToWasm();
    if (activeModelKind !== "gcode") {
      runSlice();
    } else {
      refreshDiagnosticsAndScrubberBuffers();
      applyDiagnosticColoring();
    }
    renderSuggestIdealBanner();
    appendLog(
      `Suggest Ideal -> ${sug.nozzle_mm.toFixed(1)}mm / LH ${sug.layer_height_mm.toFixed(2)}mm / ${Math.round(sug.base_speed_mm_s)}mm/s (${sug.reason_code})`
    );
  } catch (err) {
    appendLog(`Suggest ideal failed: ${err}`);
  }
}

function parseHexColorRgb01(hex) {
  const c = new THREE.Color(hex || "#ffffff");
  return [c.r, c.g, c.b];
}

function refreshLightProjectionTexture() {
  if (!engine || wasmPoisoned || typeof engine.get_transmittance_map !== "function") return;
  try {
    const rgba = engine.get_transmittance_map();
    const meta = engine.get_transmittance_meta();
    litController.setOpticalCoupling(meta);
    studioStage.updateTransmittanceMap(rgba, meta);
    syncProjectionParamsToStage();
  } catch (err) {
    appendLog(`Projection map sync error: ${err}`);
  }
}

function syncLitAppearanceToWasm() {
  if (!engine || wasmPoisoned || typeof engine.set_lit_appearance !== "function") return;
  try {
    const [ra, ga, ba] = parseHexColorRgb01(colorAPicker.value);
    const [rb, gb, bb] = parseHexColorRgb01(colorBPicker.value);
    const transA = parseFloat(litTransASlider.value);
    const transB = parseFloat(litTransBSlider.value);
    engine.set_lit_appearance(ra, ga, ba, rb, gb, bb, transA, transB);
    refreshLightProjectionTexture();
  } catch (err) {
    appendLog(`Lit appearance sync error: ${err}`);
  }
}

let activeBottomMode = 0;

function syncBottomConfigToWasm() {
  const thickSlider = document.getElementById("bottom-thickness-slider");
  const thickVal = document.getElementById("bottom-thickness-value");
  const holeSlider = document.getElementById("bottom-hole-slider");
  const holeVal = document.getElementById("bottom-hole-value");
  const thickMm = thickSlider ? parseFloat(thickSlider.value) : 1.6;
  const holeMm = holeSlider ? parseFloat(holeSlider.value) : 40.0;

  if (thickVal) thickVal.textContent = `${thickMm.toFixed(1)}mm`;
  if (holeVal) holeVal.textContent = `${Math.round(holeMm)}mm`;
  document.getElementById("bottom-thickness-wrap")?.classList.toggle("hidden", activeBottomMode === 0);
  document.getElementById("bottom-hole-wrap")?.classList.toggle("hidden", activeBottomMode !== 2);

  document.querySelectorAll("#bottom-mode-bar [data-bottom-mode]").forEach((btn) => {
    const isAct = parseInt(btn.dataset.bottomMode, 10) === activeBottomMode;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-pressed", isAct ? "true" : "false");
  });
  document.querySelectorAll("[data-bottom-hole]").forEach((btn) => {
    btn.classList.toggle("active", parseInt(btn.dataset.bottomHole, 10) === Math.round(holeMm));
  });

  if (profileEditor && typeof profileEditor.setBottomPreview === "function") {
    profileEditor.setBottomPreview(activeBottomMode, thickMm, holeMm);
  }
  if (engine && typeof engine.set_bottom_config === "function") {
    engine.set_bottom_config(activeBottomMode, thickMm, holeMm);
  }
}

function syncPerforationParamsToWasm() {
  if (!engine) return;
  const enabled = perfEnableToggle.checked;
  const thresh = parseFloat(perfThreshSlider.value);
  const baseMm = parseFloat(perfBaseSlider.value);
  const rimMm = parseFloat(perfRimSlider.value);
  perfThreshValue.textContent = thresh.toFixed(2);
  perfBaseValue.textContent = `${baseMm}mm`;
  perfRimValue.textContent = `${rimMm}mm`;
  engine.set_perforation_params(enabled, thresh, baseMm, rimMm);
}

function syncDoubleWavyWallToWasm() {
  const enabled = Boolean(doubleWallToggle?.checked);
  const thickness = parseFloat(doubleWallThicknessSlider?.value || "2.4");
  const waves = parseInt(doubleWallWavesSlider?.value || "16", 10);
  const altPhase = Boolean(doubleWallAltToggle?.checked ?? true);

  if (doubleWallSubWrap) doubleWallSubWrap.classList.toggle("hidden", !enabled);
  if (doubleWallThicknessValue) doubleWallThicknessValue.textContent = `${thickness.toFixed(1)}mm`;
  if (doubleWallWavesValue) doubleWallWavesValue.textContent = String(waves);

  if (!engine || typeof engine.set_double_wavy_wall !== "function") return;
  engine.set_double_wavy_wall(enabled, thickness, waves, altPhase);
}

function syncWeaveParamsToWasm() {
  const enabled = weaveEnableToggle.checked;
  const patternMode = parseInt(weavePatternSelect.value, 10);
  const freq = parseInt(weaveFreqSlider.value, 10);
  const ampMm = parseFloat(weaveAmpSlider.value);
  const crestFlow = parseFloat(weaveCrestFlow.value);
  const valleyFlow = parseFloat(weaveValleyFlow.value);
  const zAmpMm = Math.min(1.5, Math.max(0.0, parseFloat(weaveZAmpSlider.value)));
  const droopEnabled = weaveDroopToggle.checked;
  const droopStrength = parseFloat(weaveDroopSlider.value);
  const dipComp = parseFloat(weaveDipSlider?.value || "0.30");
  const footShift = parseFloat(weaveFootShiftSlider?.value || "0.00");
  const explicitSpeed = Boolean(weaveExplicitSpeedToggle?.checked);
  const wallSpeed = parseFloat(weaveWallSpeedSlider?.value || "35");
  const ridgePct = parseInt(weaveRidgeSpeedSlider?.value || "60", 10);
  const overhangPct = parseInt(weaveOverhangSpeedSlider?.value || "50", 10);
  const ridgeRatio = ridgePct / 100.0;
  const overhangRatio = overhangPct / 100.0;

  weaveFreqValue.textContent = String(freq);
  weaveAmpValue.textContent = ampMm.toFixed(1);
  weaveCrestFlowVal.textContent = crestFlow.toFixed(2);
  weaveValleyFlowVal.textContent = valleyFlow.toFixed(2);
  weaveZAmpValue.textContent = zAmpMm.toFixed(2);
  weaveDroopValue.textContent = droopStrength.toFixed(2);
  if (weaveDipValue) weaveDipValue.textContent = dipComp.toFixed(2);
  if (weaveFootShiftValue) weaveFootShiftValue.textContent = footShift.toFixed(2);
  if (weaveSegSpeedWrap) weaveSegSpeedWrap.classList.toggle("hidden", !explicitSpeed);
  if (weaveWallSpeedValue) weaveWallSpeedValue.textContent = String(Math.round(wallSpeed));
  if (weaveRidgeSpeedValue) weaveRidgeSpeedValue.textContent = `${ridgePct}%`;
  if (weaveOverhangSpeedValue) weaveOverhangSpeedValue.textContent = `${overhangPct}%`;

  if (enabled) {
    weaveZBadge.classList.remove("hidden");
    if (zAmpMm <= 1.0 + 1e-4) {
      weaveZBadge.textContent = t("status.weaveOk", { z: zAmpMm.toFixed(2) });
      weaveZBadge.className = "safety-badge status-ok";
    } else {
      weaveZBadge.textContent = t("status.weaveRisk", { z: zAmpMm.toFixed(2) });
      weaveZBadge.className = "safety-badge status-warn";
    }
  } else {
    weaveZBadge.classList.add("hidden");
  }

  if (!engine) return;
  engine.set_weave_params(
    enabled,
    patternMode,
    freq,
    ampMm,
    crestFlow,
    valleyFlow,
    ridgeRatio,
    zAmpMm,
    droopEnabled,
    droopStrength
  );
  if (typeof engine.set_weave_advanced_params === "function") {
    engine.set_weave_advanced_params(
      dipComp,
      wallSpeed,
      ridgeRatio,
      overhangRatio,
      footShift,
      explicitSpeed
    );
  }
}

function isMacroShapeActive() {
  const cross = parseInt(macroCrossSelect.value, 10);
  const gTwist = Math.abs(parseFloat(macroGlobalTwistSlider.value));
  const fam = parseInt(macroFamilySelect.value, 10);
  const amp = Math.abs(parseFloat(macroAmpSlider.value));
  const taper = Math.abs(parseFloat(macroTaperSlider?.value || "0"));
  const filletMode = parseInt(macroFilletSelect?.value || "0", 10);
  const filletDepth = Math.abs(parseFloat(macroFilletDepthSlider?.value || "0"));
  return (
    cross !== 0 ||
    gTwist > 1e-3 ||
    (fam !== 0 && amp > 1e-3) ||
    taper > 1e-3 ||
    (filletMode !== 0 && filletDepth > 1e-3)
  );
}

function syncMacroCrossVisibility() {
  const cross = parseInt(macroCrossSelect.value, 10);
  macroSquareWrap.classList.toggle("hidden", cross !== 1);
  macroPolyWrap.classList.toggle("hidden", cross < 2);
  if (macroPolarDepthWrap) macroPolarDepthWrap.classList.toggle("hidden", cross < 3);
  if (macroFilletSubWrap && macroFilletSelect) {
    macroFilletSubWrap.classList.toggle("hidden", parseInt(macroFilletSelect.value, 10) === 0);
  }
}

function renderMacroVariationButtons(familyId) {
  const presets = MACRO_FAMILY_VARIATIONS[familyId] || [];
  macroVariationsRow.innerHTML = "";
  if (presets.length === 0) {
    macroVariationsRow.classList.add("hidden");
    return;
  }
  macroVariationsRow.classList.remove("hidden");
  const isEn = getLang() === "en";
  for (const p of presets) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mini-btn";
    const lbl = isEn ? p.labelEn : p.labelZh;
    btn.textContent = lbl;
    btn.addEventListener("click", () => {
      if (typeof p.cross === "number") macroCrossSelect.value = String(p.cross);
      if (typeof p.sq === "number") macroSquarenessSlider.value = String(p.sq);
      if (typeof p.sides === "number") macroSidesSlider.value = String(p.sides);
      if (typeof p.round === "number") macroRoundingSlider.value = String(p.round);
      macroAmpSlider.value = String(p.amp);
      macroFreqXSlider.value = String(p.fx);
      macroFreqZSlider.value = String(p.fz);
      macroSharpSlider.value = String(p.sharp);
      macroFamTwistSlider.value = String(p.twist);
      syncMacroCrossVisibility();
      schedulePipelineUpdate();
      appendLog(`Macro Variation: ${lbl}`);
    });
    macroVariationsRow.appendChild(btn);
  }
}

function syncMacroShapeParamsToWasm() {
  syncMacroCrossVisibility();
  const crossMode = parseInt(macroCrossSelect.value, 10);
  const squareness = parseFloat(macroSquarenessSlider.value);
  const sides = parseInt(macroSidesSlider.value, 10);
  const rounding = parseFloat(macroRoundingSlider.value);
  const crossDepth = parseFloat(macroCrossDepthSlider?.value || "0.18");
  const globalTwist = parseFloat(macroGlobalTwistSlider.value);
  const twistCurve = parseInt(macroTwistCurveSelect?.value || "0", 10);
  const familyMode = parseInt(macroFamilySelect.value, 10);
  const ampMm = parseFloat(macroAmpSlider.value);
  const freqX = parseInt(macroFreqXSlider.value, 10);
  const freqZ = parseFloat(macroFreqZSlider.value);
  const sharpness = parseFloat(macroSharpSlider.value);
  const famTwist = parseFloat(macroFamTwistSlider.value);
  const baseFade = parseFloat(macroBaseFadeSlider.value);
  const rimFade = parseFloat(macroRimFadeSlider.value);
  const taper = parseFloat(macroTaperSlider?.value || "0");
  const filletMode = parseInt(macroFilletSelect?.value || "0", 10);
  const filletCount = parseInt(macroFilletCountSlider?.value || "60", 10);
  const filletDepth = parseFloat(macroFilletDepthSlider?.value || "0.40");

  macroSquarenessValue.textContent = squareness.toFixed(1);
  macroSidesValue.textContent = String(sides);
  macroRoundingValue.textContent = rounding.toFixed(2);
  if (macroCrossDepthValue) macroCrossDepthValue.textContent = crossDepth.toFixed(2);
  macroGlobalTwistValue.textContent = globalTwist.toFixed(2);
  macroAmpValue.textContent = ampMm.toFixed(1);
  macroFreqXValue.textContent = String(freqX);
  macroFreqZValue.textContent = String(Math.round(freqZ));
  macroSharpValue.textContent = sharpness.toFixed(1);
  macroFamTwistValue.textContent = famTwist.toFixed(2);
  macroBaseFadeValue.textContent = `${Math.round(baseFade)}mm`;
  macroRimFadeValue.textContent = `${Math.round(rimFade)}mm`;
  if (macroTaperValue) macroTaperValue.textContent = taper.toFixed(2);
  if (macroFilletCountValue) macroFilletCountValue.textContent = String(filletCount);
  if (macroFilletDepthValue) macroFilletDepthValue.textContent = filletDepth.toFixed(2);

  if (!engine) return;
  engine.set_macro_shape_params(
    crossMode,
    squareness,
    sides,
    rounding,
    globalTwist,
    familyMode,
    ampMm,
    freqX,
    freqZ,
    sharpness,
    famTwist,
    baseFade,
    rimFade
  );
  if (typeof engine.set_macro_cross_advanced === "function") {
    engine.set_macro_cross_advanced(crossDepth, twistCurve);
  }
  if (typeof engine.set_macro_relief_extras === "function") {
    engine.set_macro_relief_extras(taper, filletMode, filletCount, filletDepth);
  }
}

function runHalftoneAndSolidify() {
  if (!engine || activeModelKind === "gcode") return;
  updateSafetyGuards();
  syncRepeatXStep();
  syncMacroShapeParamsToWasm();
  syncCageParamsToWasm();
  syncSculptParamsToWasm();
  syncBottomConfigToWasm();
  syncPerforationParamsToWasm();
  syncDoubleWavyWallToWasm();
  syncWeaveParamsToWasm();

  const stepDepth = parseFloat(stepDepthSlider.value);
  const contrast = parseFloat(contrastSlider.value);
  const invert = invertToggle.checked;
  const repeatX = parseFloat(repeatXSlider.value);
  const projection = parseInt(projectionSelect.value, 10);
  const microMode = parseInt(microSelect.value, 10);
  const microAmp = parseFloat(microAmpSlider.value);
  const microFreq = 18.0;
  const wallThickness = parseFloat(wallThicknessSlider.value);
  const seamTuck = parseFloat(seamTuckSlider.value);

  contrastValue.textContent = contrast.toFixed(2);
  microAmpValue.textContent = microAmp.toFixed(2);
  wallThicknessValue.textContent = wallThickness.toFixed(2);
  seamTuckValue.textContent = seamTuck.toFixed(2);

  try {
    const t0 = performance.now();
    const summary = engine.apply_halftone_and_solidify(
      stepDepth,
      contrast,
      invert,
      repeatX,
      0.0,
      projection,
      microMode,
      microAmp,
      microFreq,
      wallThickness,
      seamTuck
    );
    refreshDualColorMeshes(summary);
    const dt = (performance.now() - t0).toFixed(1);
    const modeLabel = weaveEnableToggle.checked
      ? `Weave IR (${(summary.ir_segment_count || 0).toLocaleString()} segs, ${(summary.solid_triangles_a + summary.solid_triangles_b).toLocaleString()} tris)`
      : `Dual-Color Rebuild (${(summary.solid_triangles_a + summary.solid_triangles_b).toLocaleString()} tris)`;
    appendLog(`${modeLabel} in ${dt} ms`);
  } catch (err) {
    handlePipelineFailure("Pipeline error", err);
  }
}

function syncTextureSliderLabel(kind) {
  const meta = TEXTURE_CATALOG[kind];
  if (texRibLabel) {
    const isEn = getLang() === "en";
    texRibLabel.textContent = meta ? (isEn ? meta.ribRole : meta.ribZh) : (isEn ? "Rib" : "肋寬");
  }
}

function syncProceduralTextureButtons() {
  const isEn = getLang() === "en";
  document.querySelectorAll("[data-pattern]").forEach((btn) => {
    const id = parseInt(btn.dataset.pattern, 10);
    const meta = TEXTURE_CATALOG[id];
    if (!meta) return;
    const code = `#${String(id).padStart(2, "0")}`;
    btn.innerHTML = `<span class="tex-code">${code}</span>${isEn ? meta.label : meta.zh}`;
    btn.title = isEn ? meta.label : `${meta.zh} (${meta.label})`;
  });
}

function regenerateProceduralIfActive() {
  if (!engine || activeProceduralKind < 0) return;
  syncTextureSliderLabel(activeProceduralKind);
  const scale = parseFloat(texScaleSlider.value);
  const seed = parseInt(texSeedSlider.value, 10);
  const rib = parseFloat(texRibSlider.value);
  texScaleValue.textContent = String(scale);
  texSeedValue.textContent = String(seed);
  texRibValue.textContent = rib.toFixed(2);

  engine.set_procedural_texture(activeProceduralKind, scale, seed, rib);
  renderEngineTextureThumbnail();
  if (toggleClay.checked) {
    toggleClay.checked = false;
    applyLayerVisibility();
  }
  schedulePipelineUpdate();
}

function schedulePipelineUpdate() {
  if (pipelineScheduled) return;
  pipelineScheduled = true;
  requestAnimationFrame(() => {
    pipelineScheduled = false;
    if (toggleClay.checked) {
      runFastClayUpdate();
    } else {
      runHalftoneAndSolidify();
    }
  });
}

let sliceDebounceTimer = null;

function scheduleSliceDebounced() {
  updateSafetyGuards();
  resampleValue.textContent = parseFloat(resampleSlider.value).toFixed(1);
  if (sliceDebounceTimer !== null) {
    clearTimeout(sliceDebounceTimer);
  }
  sliceDebounceTimer = setTimeout(() => {
    sliceDebounceTimer = null;
    runSlice();
  }, 90);
}

function runSlice() {
  if (!engine || activeModelKind === "gcode") return;
  updateSafetyGuards();
  const layerHeight = parseFloat(layerHeightSlider.value);
  const resampleSpacing = parseFloat(resampleSlider.value);
  const nozzleWidth = parseFloat(nozzleSelect.value);

  resampleValue.textContent = resampleSpacing.toFixed(1);

  try {
    const t0 = performance.now();
    const summary = engine.slice_horizontal(layerHeight, resampleSpacing, nozzleWidth);
    const dt = (performance.now() - t0).toFixed(1);
    appendLog(`Sliced ${summary.layer_count} layers (${summary.total_points} pts) in ${dt} ms`);
    if (toggleClay.checked) {
      runFastClayUpdate(summary);
    } else {
      runHalftoneAndSolidify();
    }
  } catch (err) {
    handlePipelineFailure("Slice error", err);
  }
}

function rebuildVesselFromEditor(flatPoints) {
  if (!engine) return;
  try {
    engine.load_vessel(flatPoints, 72, 48);
    activeModelKind = "vessel";
    isPieceFlipped = false;
    syncFlipButtonsUi();
    resetBrushHistory();
    updateBaseMeshVisual(engine.get_mesh_positions(), engine.get_mesh_normals());
    runSlice();
  } catch (err) {
    appendLog(`Vessel error: ${err}`);
  }
}

function scheduleVesselUpdate(flatPoints) {
  pendingProfilePoints = flatPoints;
  if (vesselScheduled) return;
  vesselScheduled = true;
  requestAnimationFrame(() => {
    vesselScheduled = false;
    if (pendingProfilePoints) {
      const pts = pendingProfilePoints;
      pendingProfilePoints = null;
      rebuildVesselFromEditor(pts);
    }
  });
}

function handleGenerateCalibrationCoupon() {
  if (!engine) return;
  try {
    const nozzle = parseFloat(nozzleSelect.value);
    const layerH = parseFloat(layerHeightSlider.value);
    const wall = parseFloat(wallThicknessSlider.value);
    const seam = parseFloat(seamTuckSlider.value);

    const t0 = performance.now();
    activeModelKind = "coupon";
    isPieceFlipped = false;
    syncFlipButtonsUi();
    const summary = engine.load_calibration_coupon(nozzle, layerH, wall, seam);
    strokeHistory.length = 0;
    toggleClay.checked = false;
    applyLayerVisibility();
    updateBaseMeshVisual(engine.get_mesh_positions(), engine.get_mesh_normals());
    refreshDualColorMeshes(summary);
    fitCameraToBounds(summary.bounds_mm);
    const dt = (performance.now() - t0).toFixed(1);
    const z1 = (nozzle * 0.25).toFixed(2);
    const z2 = (nozzle * 0.40).toFixed(2);
    const z3 = (nozzle * 0.55).toFixed(2);
    const z4 = (nozzle * 0.70).toFixed(2);
    appendLog(
      `Calibration Coupon (${nozzle.toFixed(1)}mm) ready in ${dt} ms — 4 Zones: ${z1} / ${z2} / ${z3} / ${z4} mm`
    );
  } catch (err) {
    appendLog(`Coupon error: ${err}`);
  }
}

// --- 60fps 3D Viewport Brush Raycasting ---
function raycastClayProxy(evt) {
  if (!clayProxyMesh) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((evt.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((evt.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);

  const hits = raycaster.intersectObject(clayProxyMesh, false);
  return hits.length > 0 ? hits[0].point : null;
}

function stampBrushAt(point) {
  if (!engine || activeBrushMode < 0) return;
  const radius = parseFloat(brushRadiusSlider.value);
  const strength = parseFloat(brushStrengthSlider.value);

  if (lastStampPos && lastStampPos.distanceTo(point) < radius * 0.28) {
    return;
  }
  lastStampPos = point.clone();
  engine.stamp_brush_proxy(point.x, point.y, point.z, radius, strength, activeBrushMode);
  currentStrokeCount += 1;
  fullMeshDirty = true;
  updateClayProxyVisual();
  updateBrushCounter();
}

function finalizeActiveBrushStroke() {
  if (!isBrushing) return;
  isBrushing = false;
  controls.enabled = true;
  lastStampPos = null;
  if (currentStrokeCount > 0) {
    strokeHistory.push(currentStrokeCount);
    appendLog(t("log.brushStroke", { n: currentStrokeCount }));
    currentStrokeCount = 0;
  }
  updateBrushCounter();
}

renderer.domElement.addEventListener("pointerdown", (evt) => {
  if (activeBrushMode < 0 || evt.button !== 0) return;
  if (isBrushing && currentStrokeCount > 0) {
    finalizeActiveBrushStroke();
  }
  const hit = raycastClayProxy(evt);
  if (!hit) return;
  isBrushing = true;
  currentStrokeCount = 0;
  lastStampPos = null;
  controls.enabled = false;
  try {
    renderer.domElement.setPointerCapture?.(evt.pointerId);
  } catch (_err) {}
  stampBrushAt(hit);
});

renderer.domElement.addEventListener("pointermove", (evt) => {
  if (activeBrushMode < 0) {
    brushCursor.visible = false;
    return;
  }
  if (isBrushing && evt.buttons === 0) {
    finalizeActiveBrushStroke();
  }
  const hit = raycastClayProxy(evt);
  if (hit) {
    const r = parseFloat(brushRadiusSlider.value);
    brushCursor.position.copy(hit);
    brushCursor.scale.set(r, r, r);
    brushCursor.visible = true;
    if (isBrushing) {
      stampBrushAt(hit);
    }
  } else {
    brushCursor.visible = false;
  }
});

window.addEventListener("pointerup", finalizeActiveBrushStroke);
window.addEventListener("pointercancel", finalizeActiveBrushStroke);
window.addEventListener("mouseup", finalizeActiveBrushStroke);
window.addEventListener("blur", finalizeActiveBrushStroke);

// --- File Handlers & Dual-Track Exporters ---
function loadStlFromBytes(fileName, bytes) {
  if (!engine) return;
  const t0 = performance.now();
  const summary = engine.load_stl(fileName, bytes);
  activeModelKind = "stl";
  isPieceFlipped = false;
  syncFlipButtonsUi();
  syncTabToActiveModel();
  resetBrushHistory();
  updateBaseMeshVisual(engine.get_mesh_positions(), engine.get_mesh_normals());
  updateTelemetry(summary);
  fitCameraToBounds(summary.bounds_mm);
  const dt = (performance.now() - t0).toFixed(1);

  stlFilenameEl.textContent = `${fileName} (${summary.triangle_count.toLocaleString()} tris)`;
  appendLog(`Loaded STL "${fileName}" in ${dt} ms`);
  runSlice();
}

async function handleStlFile(file) {
  if (!engine || !file) return;
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    loadStlFromBytes(file.name, bytes);
    cachedStl = { name: file.name, bytes };
  } catch (err) {
    syncTabToActiveModel();
    appendLog(`STL load failed: ${err}`);
  }
}

// Phase 8.2 Branch C: External .gcode Import -> ToolpathIR -> Swept Dual-Color Capsules
function loadGcodeFromText(fileName, text) {
  if (!engine) return;
  const t0 = performance.now();
  const summary = engine.load_gcode(fileName, text);
  activeModelKind = "gcode";
  isPieceFlipped = false;
  syncFlipButtonsUi();
  syncTabToActiveModel();
  resetBrushHistory();
  toggleClay.checked = false;
  updateBaseMeshVisual(new Float32Array(0), new Float32Array(0));
  refreshDualColorMeshes(summary);
  fitCameraToBounds(summary.bounds_mm);
  const dt = (performance.now() - t0).toFixed(1);
  gcodeFilenameEl.textContent = `${fileName} (${(summary.ir_segment_count || 0).toLocaleString()} segs, ${summary.layer_count} layers)`;
  appendLog(
    `Imported G-code "${fileName}" -> ${(summary.ir_segment_count || 0).toLocaleString()} IR segs in ${dt} ms`
  );
}

async function handleGcodeFile(file) {
  if (!engine || !file) return;
  try {
    const text = await file.text();
    loadGcodeFromText(file.name, text);
    cachedGcode = { name: file.name, text };
  } catch (err) {
    syncTabToActiveModel();
    appendLog(`G-code import failed: ${err}`);
  }
}

// Phase 8.2 Editable X2D G-code Templates (persisted in localStorage)
const GCODE_TPL_STORAGE_KEY = "halftone_sculpt_x2d_gcode_templates_v1";
const DEFAULT_X2D_TEMPLATES = {
  start: [
    "G21 ; millimeter units",
    "G90 ; absolute XYZ positioning",
    "M83 ; relative extrusion mode",
    "M140 S{BED_TEMP} ; set bed temp",
    "M104 S{NOZZLE_TEMP} ; set nozzle temp",
    "M190 S{BED_TEMP} ; wait for bed",
    "M109 S{NOZZLE_TEMP} ; wait for nozzle",
    "G28 ; home all axes",
    "M106 S180 ; baseline part cooling",
  ].join("\n"),
  toolchange: "T{TOOL} ; X2D switch extruder",
  end: [
    "G1 E-1.2000 F2400 ; final retract",
    "G91",
    "G0 Z10.0 F3000 ; lift nozzle",
    "G90",
    "M106 S0 ; fan off",
    "M104 S0 ; nozzle off",
    "M140 S0 ; bed off",
    "M84 ; disable motors",
  ].join("\n"),
};

function initGcodeTemplates() {
  try {
    const raw = localStorage.getItem(GCODE_TPL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      gcodeStartTpl.value = typeof parsed.start === "string" ? parsed.start : DEFAULT_X2D_TEMPLATES.start;
      gcodeToolTpl.value = typeof parsed.toolchange === "string" ? parsed.toolchange : DEFAULT_X2D_TEMPLATES.toolchange;
      gcodeEndTpl.value = typeof parsed.end === "string" ? parsed.end : DEFAULT_X2D_TEMPLATES.end;
      return;
    }
  } catch (_err) {
    // Fallback to defaults if storage is unavailable or corrupted.
  }
  gcodeStartTpl.value = DEFAULT_X2D_TEMPLATES.start;
  gcodeToolTpl.value = DEFAULT_X2D_TEMPLATES.toolchange;
  gcodeEndTpl.value = DEFAULT_X2D_TEMPLATES.end;
}

function saveGcodeTemplates() {
  try {
    localStorage.setItem(
      GCODE_TPL_STORAGE_KEY,
      JSON.stringify({
        start: gcodeStartTpl.value,
        toolchange: gcodeToolTpl.value,
        end: gcodeEndTpl.value,
      })
    );
  } catch (_err) {
    // Ignore storage quota errors.
  }
}

function resetGcodeTemplates() {
  gcodeStartTpl.value = DEFAULT_X2D_TEMPLATES.start;
  gcodeToolTpl.value = DEFAULT_X2D_TEMPLATES.toolchange;
  gcodeEndTpl.value = DEFAULT_X2D_TEMPLATES.end;
  saveGcodeTemplates();
  appendLog("Reset X2D Start / Toolchange / End G-code templates to defaults");
}

async function handleImageFile(file) {
  if (!engine || !file) return;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(2, Math.round(bitmap.width * scale));
    const h = Math.max(2, Math.round(bitmap.height * scale));

    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;

    const luma = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
      luma[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
    }
    bitmap.close();

    activeProceduralKind = -1;
    document.querySelectorAll("[data-pattern]").forEach((b) => b.classList.remove("active-pattern"));
    engine.set_image_luma(w, h, luma);
    renderEngineTextureThumbnail();
    appendLog(`Loaded image "${file.name}" (${w}×${h} luma)`);
    if (toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
    }
    runHalftoneAndSolidify();
  } catch (err) {
    appendLog(`Image load failed: ${err}`);
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function handleExport3mf() {
  if (!engine || wasmPoisoned) return;
  export3mfBtn.disabled = true;
  try {
    if (fullMeshDirty && activeModelKind !== "gcode") runHalftoneAndSolidify();
    if (wasmPoisoned) return;
    const t0 = performance.now();
    const bytes = engine.export_3mf(colorAPicker.value, colorBPicker.value);
    const dt = (performance.now() - t0).toFixed(1);
    const sizeMb = (bytes.byteLength / (1024 * 1024)).toFixed(2);

    const blob = new Blob([bytes], {
      type: "application/vnd.ms-package.3dmanufacturing-3dmodel+xml",
    });
    triggerDownload(blob, "halftone_sculpt_dualcolor.3mf");
    appendLog(`Exported dual-color .3mf (${sizeMb} MB) in ${dt} ms`);
  } catch (err) {
    appendLog(`3MF export failed: ${err}`);
  } finally {
    if (!wasmPoisoned) export3mfBtn.disabled = false;
  }
}

function updateMacroTurboBtnLabel() {
  if (!macroTurboBtn) return;
  if (coolTurboToggle.checked) {
    macroTurboBtn.textContent = t("status.turboOn", {
      p1: coolP1Slider.value,
      p2: coolP2Slider.value,
      slow: coolSlowdownSlider.value,
    });
  } else {
    macroTurboBtn.textContent = t("status.turboOff");
  }
}

function syncCoolingConfigToWasm() {
  const turbo = coolTurboToggle.checked;
  const p1 = parseInt(coolP1Slider.value, 10);
  const p2 = parseInt(coolP2Slider.value, 10);
  const firstLayers = parseInt(coolFirstLayersSlider.value, 10);
  const overhangBoost = coolOverhangBoostToggle.checked;
  const overhangDeg = parseFloat(coolOverhangDegSlider.value);
  const slowdownPct = parseInt(coolSlowdownSlider.value, 10);

  coolP1Value.textContent = `${p1}%`;
  coolP2Value.textContent = `${p2}%`;
  coolFirstLayersValue.textContent = String(firstLayers);
  coolOverhangDegValue.textContent = `${Math.round(overhangDeg)}°`;
  coolSlowdownValue.textContent = `${slowdownPct}%`;
  updateMacroTurboBtnLabel();

  if (!engine) return;
  engine.set_cooling_config(
    turbo,
    p1,
    p2,
    overhangBoost,
    overhangDeg,
    slowdownPct,
    firstLayers
  );
  refreshPrintTelemetry();
  refreshDiagnosticsAndScrubberBuffers();
  if (diagColorMode !== "color") applyDiagnosticColoring();
}

function syncPrintQualityToWasm() {
  if (!qualityPresetSelect) return;
  const preset = parseInt(qualityPresetSelect.value, 10);
  const speed = parseFloat(qualitySpeedSlider.value);
  const accel = parseFloat(qualityAccelSlider.value);
  const primeTail = parseFloat(qualityPrimeTailSlider.value);
  const postSwap = parseFloat(qualityPostSwapSlider.value);

  qualitySpeedValue.textContent = String(Math.round(speed));
  qualityAccelValue.textContent = String(Math.round(accel));
  qualityPrimeTailValue.textContent = `${primeTail.toFixed(1)}mm`;
  qualityPostSwapValue.textContent = `${postSwap.toFixed(1)}mm`;

  if (!engine || wasmPoisoned || typeof engine.set_print_quality_config !== "function") return;
  try {
    const travel = preset === 2 ? 260.0 : 300.0;
    const maxVol = preset === 2 ? 6.0 : 12.0;
    const tel = engine.set_print_quality_config(preset, speed, accel, travel, primeTail, postSwap, maxVol);
    renderPrintTelemetry(tel);
    refreshDiagnosticsAndScrubberBuffers();
    if (diagColorMode !== "color") applyDiagnosticColoring();
  } catch (err) {
    appendLog(`Print quality sync error: ${err}`);
  }
}

function handleExportGcode() {
  if (!engine || wasmPoisoned) return;
  exportGcodeBtn.disabled = true;
  try {
    syncCoolingConfigToWasm();
    syncPrintQualityToWasm();
    if (fullMeshDirty && activeModelKind !== "gcode") runHalftoneAndSolidify();
    if (wasmPoisoned) return;
    const t0 = performance.now();
    const gcode = engine.export_gcode_with_templates(
      gcodeStartTpl.value,
      gcodeToolTpl.value,
      gcodeEndTpl.value
    );
    const dt = (performance.now() - t0).toFixed(1);
    const sizeKb = (gcode.length / 1024).toFixed(1);

    const blob = new Blob([gcode], { type: "text/plain;charset=utf-8" });
    const outName = weaveEnableToggle.checked
      ? "halftone_sculpt_x2d_weave.gcode"
      : "halftone_sculpt_x2d_toolpath.gcode";
    triggerDownload(blob, outName);
    appendLog(`Exported X2D ToolpathIR .gcode (${sizeKb} KB) in ${dt} ms`);
  } catch (err) {
    appendLog(`G-code export failed: ${err}`);
  } finally {
    if (!wasmPoisoned) exportGcodeBtn.disabled = false;
  }
}

// --- UI Event Wiring ---
fitViewBtn.addEventListener("click", () => {
  fitCameraToBounds(latestBoundsMm);
});

function activateSourceTab(tabKey) {
  const tabs = [
    ["vessel", tabVessel, panelVessel],
    ["stl", tabStl, panelStl],
    ["gcode", tabGcode, panelGcode],
  ];
  for (const [key, btn, panel] of tabs) {
    const isActive = key === tabKey;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
    panel.classList.toggle("hidden", !isActive);
  }
}

function syncTabToActiveModel() {
  if (activeModelKind === "stl") activateSourceTab("stl");
  else if (activeModelKind === "gcode") activateSourceTab("gcode");
  else activateSourceTab("vessel");
}

tabVessel.addEventListener("click", () => {
  activateSourceTab("vessel");
  if (profileEditor && activeModelKind !== "vessel") {
    rebuildVesselFromEditor(profileEditor.getFlatControlPoints());
    fitCameraToBounds(latestBoundsMm);
  }
});

tabStl.addEventListener("click", () => {
  activateSourceTab("stl");
  if (cachedStl && activeModelKind !== "stl") {
    try {
      loadStlFromBytes(cachedStl.name, cachedStl.bytes);
    } catch (err) {
      syncTabToActiveModel();
      appendLog(`STL restore failed: ${err}`);
    }
  }
});

tabGcode.addEventListener("click", () => {
  activateSourceTab("gcode");
  if (cachedGcode && activeModelKind !== "gcode") {
    try {
      loadGcodeFromText(cachedGcode.name, cachedGcode.text);
    } catch (err) {
      syncTabToActiveModel();
      appendLog(`G-code restore failed: ${err}`);
    }
  }
});

formPresetSelect.addEventListener("change", () => {
  controls.target.set(0, 0, 82);
  controls.update();
  if (profileEditor) profileEditor.setPreset(formPresetSelect.value);
});

// Physics-safe Surprise Me generator (clamped strictly to nozzle limits)
const CURATED_DUAL_PALETTES = [
  ["#f0e4d0", "#243447"],
  ["#f5efe6", "#8c4a2f"],
  ["#e8eceb", "#1f3a3d"],
  ["#f7d9a8", "#2b2438"],
  ["#eae2d3", "#3d4f3a"],
  ["#f2f2f0", "#1c1e24"],
];

surpriseBtn.addEventListener("click", () => {
  if (!engine || !profileEditor) return;
  const nozzle = parseFloat(nozzleSelect.value);
  // Strict print-safety bounds: Layer Height <= 0.75 * nozzle, Step Depth <= 0.55 * nozzle
  const maxSafeLh = Math.floor((nozzle * 0.75) / 0.04) * 0.04;
  const safeLhOptions = nozzle >= 0.8 ? [0.36, 0.44, 0.52] : [0.20, 0.24, 0.28];
  const chosenLh = Math.min(maxSafeLh, safeLhOptions[Math.floor(Math.random() * safeLhOptions.length)]);
  layerHeightSlider.value = chosenLh.toFixed(2);

  const maxSafeDepth = nozzle * 0.55;
  const chosenDepth = Math.round((maxSafeDepth * (0.65 + Math.random() * 0.35)) / 0.02) * 0.02;
  stepDepthSlider.value = chosenDepth.toFixed(2);

  const presetKey = PRESET_KEYS[Math.floor(Math.random() * PRESET_KEYS.length)];
  formPresetSelect.value = presetKey;

  const texIds = Object.keys(TEXTURE_CATALOG).map((k) => parseInt(k, 10));
  const texKind = texIds[Math.floor(Math.random() * texIds.length)];
  activeProceduralKind = texKind;
  syncTextureSliderLabel(texKind);
  document.querySelectorAll("[data-pattern]").forEach((b) => {
    b.classList.toggle("active-pattern", parseInt(b.dataset.pattern, 10) === texKind);
  });
  const scale = 3 + Math.floor(Math.random() * 6);
  const seed = 1 + Math.floor(Math.random() * 98);
  const rib = (0.12 + Math.random() * 0.14).toFixed(2);
  texScaleSlider.value = String(scale);
  texSeedSlider.value = String(seed);
  texRibSlider.value = rib;
  texScaleValue.textContent = String(scale);
  texSeedValue.textContent = String(seed);
  texRibValue.textContent = rib;
  engine.set_procedural_texture(texKind, scale, seed, parseFloat(rib));
  renderEngineTextureThumbnail();

  // Lock cylindrical Repeat X to integer 1..3
  projectionSelect.value = "0";
  repeatXSlider.value = String(1 + Math.floor(Math.random() * 3));
  contrastSlider.value = (1.1 + Math.random() * 0.6).toFixed(2);
  microSelect.value = String(Math.random() < 0.35 ? 1 : 0);
  microAmpSlider.value = (0.04 + Math.random() * 0.06).toFixed(2);
  perfEnableToggle.checked = Boolean(TEXTURE_CATALOG[texKind]?.perforationFriendly) && Math.random() < 0.45;

  const [colA, colB] = CURATED_DUAL_PALETTES[Math.floor(Math.random() * CURATED_DUAL_PALETTES.length)];
  colorAPicker.value = colA;
  colorBPicker.value = colB;
  beadMaterialA.color.set(colA);
  beadMaterialB.color.set(colB);
  matLineA.color.set(colA);
  matLineB.color.set(colB);

  if (toggleClay.checked) {
    toggleClay.checked = false;
    applyLayerVisibility();
  }
  controls.target.set(0, 0, 82);
  controls.update();
  profileEditor.setPreset(presetKey, 3.5);
  appendLog(
    `Surprise Me: ${presetKey} / tex#${texKind} / LH=${chosenLh.toFixed(2)}mm / Depth=${chosenDepth.toFixed(2)}mm (SAFE)`
  );
});

couponBtn.addEventListener("click", handleGenerateCalibrationCoupon);

function syncBrushHintText() {
  const modeKeys = {
    "-1": "sculpt.hintOrbit",
    "0": "sculpt.hintPush",
    "1": "sculpt.hintPull",
    "2": "sculpt.hintWiden",
    "3": "sculpt.hintSmooth",
  };
  const dockKeys = {
    "-1": "dock.hint",
    "0": "dock.hintBrushPush",
    "1": "dock.hintBrushPull",
    "2": "dock.hintBrushWiden",
    "3": "dock.hintBrushSmooth",
  };
  const key = modeKeys[String(activeBrushMode)] || "sculpt.hintOrbit";
  if (brushHint) brushHint.textContent = t(key);
  const dockHintEl = document.getElementById("dock-hint") || document.querySelector(".dock-hint");
  if (dockHintEl) {
    const dockKey = dockKeys[String(activeBrushMode)] || "dock.hint";
    dockHintEl.setAttribute("data-i18n", dockKey);
    dockHintEl.textContent = t(dockKey);
  }
}

function setBrushMode(nextMode, { rebuildIfDirty = true } = {}) {
  finalizeActiveBrushStroke();
  activeBrushMode = nextMode;
  document.querySelectorAll("[data-brush]").forEach((b) => {
    b.classList.toggle("active", parseInt(b.dataset.brush, 10) === activeBrushMode);
  });
  syncBrushHintText();
  const cursorColors = { 0: 0xe8833a, 1: 0x3ea8d8, 2: 0x58c78a, 3: 0xffffff };
  if (cursorColors[activeBrushMode]) {
    brushCursorMat.color.setHex(cursorColors[activeBrushMode]);
  }
  if (activeBrushMode >= 0) {
    toggleClay.checked = true;
    studioStage.setBrushModeActive(true);
    updateClayProxyVisual();
    applyLayerVisibility();
  } else {
    brushCursor.visible = false;
    toggleClay.checked = false;
    studioStage.setBrushModeActive(false);
    applyLayerVisibility();
    if (rebuildIfDirty && fullMeshDirty) runHalftoneAndSolidify();
  }
}

document.querySelectorAll("[data-brush]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setBrushMode(parseInt(btn.dataset.brush, 10));
  });
});

brushRadiusSlider.addEventListener("input", () => {
  brushRadiusValue.textContent = brushRadiusSlider.value;
});
brushStrengthSlider.addEventListener("input", () => {
  brushStrengthValue.textContent = parseFloat(brushStrengthSlider.value).toFixed(1);
});

brushUndoBtn.addEventListener("click", () => {
  if (!engine) return;
  finalizeActiveBrushStroke();
  const currentTotal = engine.brush_stamp_count();
  if (currentTotal === 0 && strokeHistory.length === 0) return;
  const lastCount = strokeHistory.length > 0 ? strokeHistory.pop() : currentTotal;
  engine.undo_brush_stamps(lastCount);
  fullMeshDirty = true;
  appendLog(`Undid brush stroke (-${lastCount} stamps)`);
  updateBrushCounter();
  if (toggleClay.checked) {
    updateClayProxyVisual();
  } else {
    runHalftoneAndSolidify();
  }
});

brushClearBtn.addEventListener("click", () => {
  if (!engine) return;
  finalizeActiveBrushStroke();
  strokeHistory.length = 0;
  engine.clear_brush_stamps();
  fullMeshDirty = true;
  appendLog("Cleared all brush strokes");
  updateBrushCounter();
  if (toggleClay.checked) {
    updateClayProxyVisual();
  } else {
    runHalftoneAndSolidify();
  }
});

document.querySelectorAll("[data-pattern]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!engine) return;
    activeProceduralKind = parseInt(btn.dataset.pattern, 10);
    document.querySelectorAll("[data-pattern]").forEach((b) => b.classList.remove("active-pattern"));
    btn.classList.add("active-pattern");
    regenerateProceduralIfActive();
  });
});

texScaleSlider.addEventListener("input", regenerateProceduralIfActive);
texSeedSlider.addEventListener("input", regenerateProceduralIfActive);
texRibSlider.addEventListener("input", regenerateProceduralIfActive);

[perfThreshSlider, perfBaseSlider, perfRimSlider].forEach((el) =>
  el.addEventListener("input", () => {
    if (perfEnableToggle.checked) schedulePipelineUpdate();
    else syncPerforationParamsToWasm();
  })
);
perfEnableToggle.addEventListener("change", () => {
  if (toggleClay.checked) {
    toggleClay.checked = false;
    applyLayerVisibility();
  }
  runHalftoneAndSolidify();
});

// Phase 8.1 & Phase B Dual-Color Weave / Non-Planar FX & Double Wavy Wall Listeners
[weaveEnableToggle, weavePatternSelect, weaveDroopToggle, weaveExplicitSpeedToggle].forEach((el) => {
  if (!el) return;
  el.addEventListener("change", () => {
    if (toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
    }
    syncWeaveParamsToWasm();
    runHalftoneAndSolidify();
  });
});
[
  weaveFreqSlider,
  weaveAmpSlider,
  weaveCrestFlow,
  weaveValleyFlow,
  weaveZAmpSlider,
  weaveDroopSlider,
  weaveDipSlider,
  weaveFootShiftSlider,
  weaveWallSpeedSlider,
  weaveRidgeSpeedSlider,
  weaveOverhangSpeedSlider,
].forEach((el) => {
  if (!el) return;
  el.addEventListener("input", () => {
    if (weaveEnableToggle.checked) {
      if (toggleClay.checked) {
        toggleClay.checked = false;
        applyLayerVisibility();
      }
      schedulePipelineUpdate();
    } else {
      syncWeaveParamsToWasm();
    }
  });
});

[doubleWallToggle, doubleWallAltToggle].forEach((el) => {
  if (!el) return;
  el.addEventListener("change", () => {
    if (toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
    }
    syncDoubleWavyWallToWasm();
    runHalftoneAndSolidify();
  });
});
[doubleWallThicknessSlider, doubleWallWavesSlider].forEach((el) => {
  if (!el) return;
  el.addEventListener("input", () => {
    syncDoubleWavyWallToWasm();
    if (doubleWallToggle?.checked) {
      if (toggleClay.checked) {
        toggleClay.checked = false;
        applyLayerVisibility();
      }
      schedulePipelineUpdate();
    }
  });
});

// Phase 8.5 Cross-Section & Macro Shape Family Listeners
macroCrossSelect.addEventListener("change", () => {
  syncMacroCrossVisibility();
  schedulePipelineUpdate();
});
macroFamilySelect.addEventListener("change", () => {
  const fam = parseInt(macroFamilySelect.value, 10);
  renderMacroVariationButtons(fam);
  // Auto-give a sensible starting amplitude if switching to a non-base family while Amp == 0
  if (fam !== 0 && parseFloat(macroAmpSlider.value) < 0.2) {
    macroAmpSlider.value = "3.6";
  }
  schedulePipelineUpdate();
});
[
  macroSquarenessSlider,
  macroSidesSlider,
  macroRoundingSlider,
  macroGlobalTwistSlider,
  macroAmpSlider,
  macroFreqXSlider,
  macroFreqZSlider,
  macroSharpSlider,
  macroFamTwistSlider,
  macroBaseFadeSlider,
  macroRimFadeSlider,
  macroTaperSlider,
  macroFilletCountSlider,
  macroFilletDepthSlider,
].filter(Boolean).forEach((el) => el.addEventListener("input", schedulePipelineUpdate));
if (macroFilletSelect) {
  macroFilletSelect.addEventListener("change", () => {
    syncMacroCrossVisibility();
    schedulePipelineUpdate();
  });
}

macroResetBtn.addEventListener("click", () => {
  macroCrossSelect.value = "0";
  macroSquarenessSlider.value = "6.0";
  macroSidesSlider.value = "6";
  macroRoundingSlider.value = "0.35";
  if (macroCrossDepthSlider) macroCrossDepthSlider.value = "0.18";
  macroGlobalTwistSlider.value = "0.00";
  if (macroTwistCurveSelect) macroTwistCurveSelect.value = "0";
  macroFamilySelect.value = "0";
  macroAmpSlider.value = "0.0";
  macroFreqXSlider.value = "12";
  macroFreqZSlider.value = "5";
  macroSharpSlider.value = "1.2";
  macroFamTwistSlider.value = "0.00";
  macroBaseFadeSlider.value = "6";
  macroRimFadeSlider.value = "4";
  if (macroTaperSlider) macroTaperSlider.value = "0.00";
  if (macroFilletSelect) macroFilletSelect.value = "0";
  if (macroFilletCountSlider) macroFilletCountSlider.value = "60";
  if (macroFilletDepthSlider) macroFilletDepthSlider.value = "0.40";
  renderMacroVariationButtons(0);
  syncMacroShapeParamsToWasm();
  schedulePipelineUpdate();
  appendLog("Reset Macro Shape & Cross-Section to Pure Circle");
});

stlFileInput.addEventListener("change", (evt) => {
  if (evt.target.files?.[0]) handleStlFile(evt.target.files[0]);
  evt.target.value = "";
});
stlDropzone.addEventListener("dragover", (evt) => {
  evt.preventDefault();
  stlDropzone.classList.add("dragover");
});
stlDropzone.addEventListener("dragleave", () => stlDropzone.classList.remove("dragover"));
stlDropzone.addEventListener("drop", (evt) => {
  evt.preventDefault();
  stlDropzone.classList.remove("dragover");
  if (evt.dataTransfer.files?.[0]) handleStlFile(evt.dataTransfer.files[0]);
});

imageFileInput.addEventListener("change", (evt) => {
  if (evt.target.files?.[0]) handleImageFile(evt.target.files[0]);
  evt.target.value = "";
});

[
  npAmpSlider,
  npFreqSlider,
  npTwistSlider,
  patNPtsSlider,
  patNLayersSlider,
  patSpiralSlider,
  patPushSlider,
  patWidthSlider,
].forEach((el) => el.addEventListener("input", schedulePipelineUpdate));

[stepDepthSlider, contrastSlider, repeatXSlider, microAmpSlider, wallThicknessSlider, seamTuckSlider].forEach(
  (el) =>
    el.addEventListener("input", () => {
      if (toggleClay.checked) {
        toggleClay.checked = false;
        applyLayerVisibility();
      }
      schedulePipelineUpdate();
    })
);

[projectionSelect, microSelect, invertToggle].forEach((el) =>
  el.addEventListener("change", () => {
    if (toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
    }
    runHalftoneAndSolidify();
  })
);

function bindKeyboardFileTrigger(labelEl, inputEl) {
  if (!labelEl || !inputEl) return;
  labelEl.addEventListener("keydown", (evt) => {
    if (evt.key === "Enter" || evt.key === " ") {
      evt.preventDefault();
      inputEl.click();
    }
  });
}
bindKeyboardFileTrigger(stlDropzone, stlFileInput);
bindKeyboardFileTrigger(gcodeDropzone, gcodeFileInput);
bindKeyboardFileTrigger(imageUploadLabel, imageFileInput);

gcodeFileInput.addEventListener("change", (evt) => {
  if (evt.target.files?.[0]) handleGcodeFile(evt.target.files[0]);
  evt.target.value = "";
});
gcodeDropzone.addEventListener("dragover", (evt) => {
  evt.preventDefault();
  gcodeDropzone.classList.add("dragover");
});
gcodeDropzone.addEventListener("dragleave", () => gcodeDropzone.classList.remove("dragover"));
gcodeDropzone.addEventListener("drop", (evt) => {
  evt.preventDefault();
  gcodeDropzone.classList.remove("dragover");
  if (evt.dataTransfer.files?.[0]) handleGcodeFile(evt.dataTransfer.files[0]);
});

[gcodeStartTpl, gcodeToolTpl, gcodeEndTpl].forEach((el) =>
  el.addEventListener("input", saveGcodeTemplates)
);
gcodeTplResetBtn.addEventListener("click", resetGcodeTemplates);

layerHeightSlider.addEventListener("input", scheduleSliceDebounced);
resampleSlider.addEventListener("input", scheduleSliceDebounced);
nozzleSelect.addEventListener("change", () => {
  const nozzle = parseFloat(nozzleSelect.value);
  const safeDepth = nozzle * 0.6;
  const safeLayerH = nozzle * 0.8;
  if (parseFloat(stepDepthSlider.value) > safeDepth) {
    stepDepthSlider.value = safeDepth.toFixed(2);
  }
  if (parseFloat(layerHeightSlider.value) > safeLayerH) {
    layerHeightSlider.value = safeLayerH.toFixed(2);
  }
  const minWall = nozzle >= 0.8 ? 2.0 : 1.2;
  if (parseFloat(wallThicknessSlider.value) < minWall) {
    wallThicknessSlider.value = minWall.toFixed(2);
  }
  runSlice();
});

colorAPicker.addEventListener("input", () => {
  beadMaterialA.color.set(colorAPicker.value);
  matLineA.color.set(colorAPicker.value);
  syncLitAppearanceToWasm();
  syncUiChrome();
});
colorBPicker.addEventListener("input", () => {
  beadMaterialB.color.set(colorBPicker.value);
  matLineB.color.set(colorBPicker.value);
  syncLitAppearanceToWasm();
  syncUiChrome();
});

toggleClay.addEventListener("change", () => {
  if (!toggleClay.checked && activeBrushMode >= 0) {
    setBrushMode(-1);
    return;
  }
  applyLayerVisibility();
  if (toggleClay.checked) {
    updateClayProxyVisual();
  } else if (fullMeshDirty) {
    runHalftoneAndSolidify();
  }
});

toggleBeads.addEventListener("change", applyLayerVisibility);
toggleSlices.addEventListener("change", () => {
  if (toggleSlices.checked && engine) {
    if (fullMeshDirty) runHalftoneAndSolidify();
    else updateSliceVisuals(engine.get_slice_segments_a(), engine.get_slice_segments_b());
  } else {
    updateSliceVisuals(new Float32Array(0), new Float32Array(0));
  }
});
toggleMesh.addEventListener("change", applyLayerVisibility);

export3mfBtn.addEventListener("click", handleExport3mf);
exportGcodeBtn.addEventListener("click", handleExportGcode);

// Phase 8.8 / 9E Print Quality Preset & Swap Stabilization Wiring
if (qualityPresetSelect) {
  qualityPresetSelect.addEventListener("change", () => {
    const mode = parseInt(qualityPresetSelect.value, 10);
    if (mode === 2) {
      qualitySpeedSlider.value = "18";
      qualityAccelSlider.value = "1500";
      if (coolTurboToggle) coolTurboToggle.checked = false;
      if (coolP1Slider) coolP1Slider.value = "15";
      if (coolP2Slider) coolP2Slider.value = "0";
      syncCoolingConfigToWasm();
      syncPrintQualityToWasm();
      appendLog("Speed Preset: Glass PETG (18 mm/s, M204 P1500, P1 15%, P2 0%, MaxVol 6 mm³/s)");
    } else if (mode === 1) {
      qualitySpeedSlider.value = "35";
      qualityAccelSlider.value = "2500";
      syncPrintQualityToWasm();
      appendLog("Speed Preset: Lampshade Fine (35 mm/s, M204 P2500, Travel 300 mm/s)");
    } else {
      qualitySpeedSlider.value = "80";
      qualityAccelSlider.value = "5000";
      syncPrintQualityToWasm();
      appendLog("Speed Preset: Standard (80 mm/s, M204 P5000, Travel 300 mm/s)");
    }
  });
  [qualitySpeedSlider, qualityAccelSlider, qualityPrimeTailSlider, qualityPostSwapSlider].forEach(
    (el) => el.addEventListener("input", syncPrintQualityToWasm)
  );
}

// Phase 8.6 Active Cooling & Overhang 1-Click Turbo Wiring
coolTurboToggle.addEventListener("change", () => {
  if (coolTurboToggle.checked) {
    coolP1Slider.value = "100";
    if (parseInt(coolP2Slider.value, 10) < 85) coolP2Slider.value = "90";
    coolOverhangBoostToggle.checked = true;
  }
  syncCoolingConfigToWasm();
  appendLog(
    coolTurboToggle.checked
      ? `Active Cooling Turbo ON (P1 ${coolP1Slider.value}% / P2 ${coolP2Slider.value}% / Slowdown ${coolSlowdownSlider.value}%)`
      : "Active Cooling Turbo OFF (Baseline)"
  );
});
[
  coolP1Slider,
  coolP2Slider,
  coolFirstLayersSlider,
  coolOverhangDegSlider,
  coolSlowdownSlider,
].forEach((el) => el.addEventListener("input", syncCoolingConfigToWasm));
coolOverhangBoostToggle.addEventListener("change", syncCoolingConfigToWasm);

macroTurboBtn.addEventListener("click", () => {
  coolTurboToggle.checked = true;
  coolP1Slider.value = "100";
  coolP2Slider.value = "90";
  coolOverhangBoostToggle.checked = true;
  coolSlowdownSlider.value = "70";
  syncCoolingConfigToWasm();
  appendLog(t("log.turboEnabled"));
});

const litFinishASelect = document.getElementById("lit-finish-a-select");
const litFinishBSelect = document.getElementById("lit-finish-b-select");

function normalizeMaterialKey(val) {
  return val === "translucent_petg" ? "petg_translucent" : val || "pla_basic";
}

function syncMaterialSelectsAndPills() {
  const keyA = normalizeMaterialKey(finishASelect.value);
  const keyB = normalizeMaterialKey(finishBSelect.value);
  if (finishASelect.value !== keyA) finishASelect.value = keyA;
  if (finishBSelect.value !== keyB) finishBSelect.value = keyB;
  if (litFinishASelect && litFinishASelect.value !== keyA) litFinishASelect.value = keyA;
  if (litFinishBSelect && litFinishBSelect.value !== keyB) litFinishBSelect.value = keyB;

  document.querySelectorAll(".mat-pill-btn[data-mat-slot]").forEach((btn) => {
    const slot = btn.dataset.matSlot;
    const activeKey = slot === "a" ? keyA : keyB;
    const isAct = btn.dataset.matKey === activeKey;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-pressed", isAct ? "true" : "false");
  });
}

function syncFilamentMaterialsToWasm() {
  if (!engine || wasmPoisoned || typeof engine.set_filament_materials !== "function") return;
  try {
    const tel = engine.set_filament_materials(finishASelect.value, finishBSelect.value);
    renderPrintTelemetry(tel);
    refreshLightProjectionTexture();
  } catch (err) {
    appendLog(`Material density sync error: ${err}`);
  }
}

function syncFilamentFinishesFromUi() {
  syncMaterialSelectsAndPills();
  applyFilamentFinish(beadMaterialA, finishASelect.value, litUniformsA);
  applyFilamentFinish(beadMaterialB, finishBSelect.value, litUniformsB);
  syncFilamentMaterialsToWasm();
}

function syncStudioStageFromUi() {
  const stageKey = studioStageSelect.value;
  const backdropHex = studioBgPicker.value;
  const timeHour = parseFloat(studioTimeSlider.value);
  const tableVisible = studioTableToggle.checked;
  const showBuildBox = Boolean(studioBboxToggle && studioBboxToggle.checked);
  studioBgHex.textContent = backdropHex.toUpperCase();
  studioTimeValue.textContent = formatHourLabel(timeHour);
  studioStage.update({
    stageKey,
    backdropHex,
    timeHour,
    tableVisible,
    showBuildBox,
    litEnabled: litModeToggle.checked,
  });
  syncUiChrome();
}

studioStageSelect.addEventListener("change", () => {
  const preset = STAGE_PRESETS[studioStageSelect.value];
  if (preset) {
    studioBgPicker.value = preset.bgHex;
    studioTimeSlider.value = String(preset.defaultHour);
    studioTableToggle.checked = preset.shadowDefault;
  }
  syncStudioStageFromUi();
  appendLog(`Stage Preset: ${preset ? preset.label : studioStageSelect.value}`);
});
studioBgPicker.addEventListener("input", syncStudioStageFromUi);
document.querySelectorAll("[data-bg-hex]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const hex = btn.dataset.bgHex;
    if (!hex) return;
    studioBgPicker.value = hex;
    if (studioStageSelect.value === "studio_grid") {
      studioStageSelect.value = "cyclorama";
      studioTableToggle.checked = true;
    }
    syncStudioStageFromUi();
  });
});
studioTimeSlider.addEventListener("input", syncStudioStageFromUi);
studioTableToggle.addEventListener("change", syncStudioStageFromUi);
if (studioBboxToggle) studioBboxToggle.addEventListener("change", syncStudioStageFromUi);
function applyMaterialSelection(slot, materialKey, adjustDefaultTrans = false) {
  const normKey = normalizeMaterialKey(materialKey);
  if (slot === "a") {
    finishASelect.value = normKey;
    if (adjustDefaultTrans && normKey === "petg_translucent" && parseFloat(litTransASlider.value) < 0.85) {
      litTransASlider.value = "0.92";
      litTransAValue.textContent = "0.92";
    }
  } else {
    finishBSelect.value = normKey;
    if (adjustDefaultTrans && normKey === "petg_translucent" && parseFloat(litTransBSlider.value) < 0.45) {
      litTransBSlider.value = "0.85";
      litTransBValue.textContent = "0.85";
    } else if (adjustDefaultTrans && normKey === "pla_basic" && parseFloat(litTransBSlider.value) > 0.70) {
      litTransBSlider.value = "0.25";
      litTransBValue.textContent = "0.25";
    }
  }
  syncMaterialSelectsAndPills();
  const lbl =
    slot === "a"
      ? applyFilamentFinish(beadMaterialA, finishASelect.value, litUniformsA)
      : applyFilamentFinish(beadMaterialB, finishBSelect.value, litUniformsB);
  syncLitAppearanceToWasm();
  syncFilamentMaterialsToWasm();
  syncLitModeFromUi();
  appendLog(`Color ${slot.toUpperCase()} Material: ${lbl}`);
}

finishASelect.addEventListener("change", () => applyMaterialSelection("a", finishASelect.value, true));
finishBSelect.addEventListener("change", () => applyMaterialSelection("b", finishBSelect.value, true));
litFinishASelect?.addEventListener("change", () => applyMaterialSelection("a", litFinishASelect.value, true));
litFinishBSelect?.addEventListener("change", () => applyMaterialSelection("b", litFinishBSelect.value, true));
document.querySelectorAll(".mat-pill-btn[data-mat-slot]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyMaterialSelection(btn.dataset.matSlot, btn.dataset.matKey, true);
  });
});

function syncProjectionParamsToStage() {
  const projEnabled = litProjToggle ? litProjToggle.checked : true;
  const colorTempK = parseInt(litTempSlider.value, 10);
  const intensity = parseFloat(litIntensitySlider.value);
  const lightZPct = parseInt(litZSlider.value, 10);
  const beamSoftnessPct = litBeamSoftnessSlider ? parseInt(litBeamSoftnessSlider.value, 10) : 35;
  const projIntensityPct = litProjIntensitySlider ? parseInt(litProjIntensitySlider.value, 10) : 100;
  const modelH = Math.max(20, latestBoundsMm[2] || 165);
  const lightPosZ = Math.max(4, (lightZPct / 100) * modelH);

  if (litBeamSoftnessValue) litBeamSoftnessValue.textContent = `${beamSoftnessPct}%`;
  if (litProjIntensityValue) litProjIntensityValue.textContent = `${projIntensityPct}%`;

  studioStage.updateProjectionParams({
    projEnabled,
    colorTempK,
    intensity,
    lightPosZ,
    beamSoftnessPct,
    projIntensityPct,
  });
}

function syncLitModeFromUi() {
  const enabled = litModeToggle.checked;
  const colorTempK = parseInt(litTempSlider.value, 10);
  const intensity = parseFloat(litIntensitySlider.value);
  const lightZPct = parseInt(litZSlider.value, 10);
  const transA = parseFloat(litTransASlider.value);
  const transB = parseFloat(litTransBSlider.value);

  litTempValue.textContent = `${colorTempK}K`;
  litIntensityValue.textContent = intensity.toFixed(1);
  litZValue.textContent = `${lightZPct}%`;
  litTransAValue.textContent = transA.toFixed(2);
  litTransBValue.textContent = transB.toFixed(2);

  if (enabled && diagColorMode !== "color") {
    diagColorMode = "color";
    applyDiagnosticColoring();
  }

  if (enabled && toggleClay.checked) {
    toggleClay.checked = false;
    applyLayerVisibility();
    if (fullMeshDirty) runHalftoneAndSolidify();
  }

  litController.updateParams({
    enabled,
    colorTempK,
    intensity,
    lightZPct,
    transA,
    transB,
  });
  syncProjectionParamsToStage();
  syncStudioStageFromUi();
}

litModeToggle.addEventListener("change", () => {
  if (litModeToggle.checked && diagColorMode !== "color") {
    setDiagnosticColorMode("color");
  }
  if (litModeToggle.checked) syncLitAppearanceToWasm();
  syncLitModeFromUi();
  appendLog(litModeToggle.checked ? "Lit Mode ON (Darkroom Lamp Preview)" : "Lit Mode OFF (Studio Stage)");
});
[litTempSlider, litIntensitySlider, litZSlider].forEach((el) =>
  el.addEventListener("input", syncLitModeFromUi)
);
[litTransASlider, litTransBSlider].forEach((el) =>
  el.addEventListener("input", () => {
    syncLitAppearanceToWasm();
    syncLitModeFromUi();
  })
);
if (litProjToggle) {
  litProjToggle.addEventListener("change", () => {
    syncProjectionParamsToStage();
    syncStudioStageFromUi();
  });
}
[litBeamSoftnessSlider, litProjIntensitySlider].forEach((el) => {
  if (el) el.addEventListener("input", syncProjectionParamsToStage);
});

// --- Phase 7.2 & 8.3 Showcase PNG (with Spec Strip) & 360° Turntable Video ---
const turntableRecorder = new TurntableRecorder({
  renderer,
  scene,
  camera,
  controls,
  viewport,
  getBuildHelpers: () => buildHelpers,
  brushCursor,
});

exportPngBtn.addEventListener("click", async () => {
  if (turntableRecorder.isRecording()) return;
  exportPngBtn.disabled = true;
  try {
    const t0 = performance.now();
    const [bx, by, bz] = latestBoundsMm;
    const modeTag = activeModelKind === "gcode"
      ? `Imported G-code · ${studioStage.getStageLabel()}`
      : weaveEnableToggle.checked
        ? `Dual-Color Weave · ${studioStage.getStageLabel()}`
        : `Mural Halftone · ${studioStage.getStageLabel()}`;
    const res = await exportShowcasePng({
      renderer,
      scene,
      camera,
      viewport,
      getBuildHelpers: () => buildHelpers,
      brushCursor,
      resolution: pngResSelect.value,
      transparentBg: pngTransparentToggle.checked,
      hideGrid: showcaseHideGrid.checked,
      specStrip: {
        enabled: pngSpecStripToggle.checked,
        isLightStage: studioStage.isLightStage(),
        transparentBg: pngTransparentToggle.checked,
        title: "HALFTONE SCULPT STUDIO",
        modeLabel: modeTag,
        boundsLabel: `${bx.toFixed(1)} × ${by.toFixed(1)} × ${bz.toFixed(1)} mm`,
        sliceLabel: `LH ${parseFloat(layerHeightSlider.value).toFixed(2)}mm · Ø${parseFloat(nozzleSelect.value).toFixed(1)}mm · X2D`,
        finishA: (FILAMENT_FINISHES[finishASelect.value] || FILAMENT_FINISHES.matte_pla).label,
        finishB: (FILAMENT_FINISHES[finishBSelect.value] || FILAMENT_FINISHES.matte_pla).label,
        colorA: colorAPicker.value,
        colorB: colorBPicker.value,
      },
    });
    const dt = (performance.now() - t0).toFixed(0);
    appendLog(
      `Exported PNG ${res.width}×${res.height} (${(res.bytes / 1024).toFixed(0)} KB) in ${dt} ms`
    );
  } catch (err) {
    appendLog(`PNG export failed: ${err}`);
  } finally {
    exportPngBtn.disabled = false;
  }
});

function setRecordingUiLock(locked) {
  const profileCanvas = document.getElementById("profile-canvas");
  if (profileCanvas) {
    profileCanvas.classList.toggle("is-recording-locked", locked);
  }
  sidebarEl.querySelectorAll("input, select, button").forEach((el) => {
    if (el.id === "cancel-video-btn") return;
    el.disabled = locked;
  });
}

exportVideoBtn.addEventListener("click", () => {
  if (turntableRecorder.isRecording()) return;
  const fmt = detectSupportedVideoFormat();
  setRecordingUiLock(true);
  cancelVideoBtn.classList.remove("hidden");
  videoProgressWrap.classList.remove("hidden");
  videoProgressBar.style.width = "0%";
  videoProgressText.textContent = "0%";

  appendLog(
    `Recording 360° video (${vidResSelect.value}, ${vidDurSelect.value}s @ ${vidFpsSelect.value}fps, ${fmt?.mime || "auto"})...`
  );

  const resetUi = () => {
    setRecordingUiLock(false);
    cancelVideoBtn.classList.add("hidden");
    videoProgressWrap.classList.add("hidden");
    syncViewportSize(viewport.clientWidth, viewport.clientHeight);
  };

  turntableRecorder.start({
    resolution: vidResSelect.value,
    durationSec: parseInt(vidDurSelect.value, 10),
    fps: parseInt(vidFpsSelect.value, 10),
    hideGrid: showcaseHideGrid.checked,
    onProgress: (p) => {
      const pct = Math.round(p * 100);
      videoProgressBar.style.width = `${pct}%`;
      videoProgressText.textContent = `${pct}%`;
    },
    onComplete: (res) => {
      resetUi();
      if (res.cancelled) {
        appendLog("360° video recording cancelled");
      } else {
        appendLog(
          `Saved ${res.filename} (${(res.bytes / (1024 * 1024)).toFixed(2)} MB, ${res.mime})`
        );
      }
    },
    onError: (msg) => {
      resetUi();
      appendLog(`Video export failed: ${msg}`);
    },
  });
});

cancelVideoBtn.addEventListener("click", () => {
  turntableRecorder.cancel();
});

function syncViewportSize(w, h) {
  if (turntableRecorder.isRecording()) return;
  const width = Math.max(1, Math.floor(w));
  const height = Math.max(1, Math.floor(h));
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

const viewportResizeObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    syncViewportSize(entry.contentRect.width, entry.contentRect.height);
  }
});
viewportResizeObserver.observe(viewport);

function animate(now = 0) {
  requestAnimationFrame(animate);
  if (!turntableRecorder.isRecording()) {
    if (scrubberOpen && scrubberPlaying && layerScrubberSlider) {
      const total = Math.max(1, parseInt(layerScrubberSlider.max || "1", 10));
      const dtSec = lastAnimFrameMs > 0 ? Math.min(0.1, (now - lastAnimFrameMs) / 1000) : 0.016;
      const baseLayersPerSec = Math.max(12, total / 14);
      scrubberLayerFloat += dtSec * baseLayersPerSec * scrubberSpeedMult;
      if (scrubberLayerFloat >= total) {
        scrubberLayerFloat = total;
        scrubberPlaying = false;
        syncScrubberPlayButton();
      }
      const nextInt = Math.max(1, Math.min(total, Math.round(scrubberLayerFloat)));
      if (parseInt(layerScrubberSlider.value, 10) !== nextInt) {
        layerScrubberSlider.value = String(nextInt);
        applyScrubberDrawRange();
      }
    }
    lastAnimFrameMs = now;
    controls.update();
    renderer.render(scene, camera);
  }
}
animate();

// ==========================================================================
// Phase 8.8 TAOI Floating Studio UI Controller (6 Steps, Search, i18n, Theme)
// ==========================================================================
const APP_PHASE = "8.9";
const THEME_STORAGE_KEY = "halftone_sculpt_theme_v1";
let currentStep = 1;
let hadPrevErrorState = false;
let uiChromeBootstrapped = false;

const FAMILY_SVG_ICONS = {
  0: '<path d="M9 4h12l2 10-2 16H9L7 14z"/>',
  1: '<path d="M7 5l2 25M11 4l1 26M15 4v26M19 4l-1 26M23 5l-2 25"/>',
  2: '<path d="M8 5c2 2 2 22 0 24M15 4c2 2 2 24 0 26M22 5c-2 2-2 22 0 24"/>',
  3: '<path d="M9 5c8 5 8 10 0 15s8 10 0 10M15 5c8 5 8 10 0 15s8 10 0 10"/>',
  4: '<path d="M10 4c-2 3-2 5 0 8-2 3-2 5 0 8-2 3-2 5 0 8h10c2-3 2-5 0-8 2-3 2-5 0-8 2-3 2-5 0-8zM9 12h12M9 20h12"/>',
  5: '<path d="M8 7h14M7 12h16M7 17h16M7 22h16M8 27h14"/>',
  6: '<path d="M11 5h8v5h3v6h3v6H5v-6h3v-6h3z"/>',
  7: '<path d="M7 6h16v22H7zM7 12h16M7 18h16M7 24h16M15 6v6M11 12v6M19 12v6M15 18v6"/>',
  8: '<path d="M10 8l5 5 5-5M7 15l4 5 4-5 4 5 4-5M10 23l5 5 5-5"/>',
  9: '<path d="M15 4l8 13-8 13-8-13zM7 17h16"/>',
  10: '<path d="M9 9l2 2-2 2M15 9l2 2-2 2M21 9l2 2-2 2M12 16l2 2-2 2M18 16l2 2-2 2M9 23l2 2-2 2M15 23l2 2-2 2"/>',
  11: '<path d="M7 29V15c0-6 4-10 8-11 4 1 8 5 8 11v14M11 29V17c0-4 2-7 4-8 2 1 4 4 4 8v12"/>',
  12: '<path d="M15 5c-5 5-7 13-5 24h10c2-11 0-19-5-24zM15 5v24"/>',
  13: '<path d="M10 5h10l5 24c-3-2-5 2-8 0s-5 2-8 0c-2 2-4-2-4 0z"/>',
  14: '<path d="M9 5c-3 6 3 10 0 16s3 8 0 8h12c3-5-3-9 0-15s-3-9 0-9z"/>',
  15: '<path d="M11 6l4-2 4 2v5l-4 2-4-2zM7 13l4-2 4 2v5l-4 2-4-2zM15 13l4-2 4 2v5l-4 2-4-2zM11 20l4-2 4 2v5l-4 2-4-2z"/>',
  16: '<path d="M7 9c4-4 12 4 16 0M7 17c4 4 12-4 16 0M7 25c4-4 12 4 16 0"/>',
  17: '<path d="M15 5c-4 5-6 11-5 24M15 5c4 5 6 11 5 24M8 12l14 10M22 12L8 22"/>',
  18: '<path d="M8 7l6 3-2 7-5-2zM14 10l8-2 2 8-8 3-4-2zM10 18l8 1 4 8-12 1z"/>',
  19: '<path d="M7 8l4 4 4-4 4 4 4-4M7 16l4 4 4-4 4 4 4-4M7 24l4 4 4-4 4 4 4-4"/>',
  20: '<path d="M6 10c4-4 6 4 9 0s5 4 9 0M6 18c4 4 6-4 9 0s5-4 9 0M6 26c4-4 6 4 9 0s5 4 9 0"/>',
  21: '<path d="M10 12l5-5 5 5-5 5zM6 21l4-4 4 4-4 4zM16 21l4-4 4 4-4 4zM15 7v10M10 12h10"/>',
  22: '<circle cx="11" cy="10" r="2.5"/><circle cx="19" cy="11" r="2.5"/><circle cx="14" cy="18" r="3"/><circle cx="9" cy="24" r="2.5"/><circle cx="20" cy="23" r="2.5"/>',
};

function buildMacroFamilyGrid() {
  const grid = document.getElementById("macro-family-grid");
  if (!grid) return;
  const lang = getLang();
  const activeFam = parseInt(macroFamilySelect.value, 10) || 0;
  grid.innerHTML = "";
  for (let id = 0; id <= 22; id++) {
    const meta = MACRO_FAMILY_META[id];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "family-card" + (id === activeFam ? " selected" : "");
    btn.dataset.familyId = String(id);
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", id === activeFam ? "true" : "false");
    btn.innerHTML = `<svg viewBox="0 0 30 34" aria-hidden="true">${FAMILY_SVG_ICONS[id] || FAMILY_SVG_ICONS[0]}</svg><span class="family-card-name">${lang === "en" ? meta.en : meta.zh}</span>`;
    btn.addEventListener("click", () => {
      macroFamilySelect.value = String(id);
      macroFamilySelect.dispatchEvent(new Event("change"));
      syncUiChrome();
    });
    grid.appendChild(btn);
  }
}

function setActiveStep(stepNum) {
  const nextStep = Math.max(1, Math.min(6, stepNum));
  if (nextStep !== 4 && activeBrushMode >= 0) {
    setBrushMode(-1);
  }
  currentStep = nextStep;
  const searchInput = document.getElementById("control-search");
  if (searchInput && searchInput.value.trim()) {
    searchInput.value = "";
    applyGlobalControlSearch("");
  }

  document.querySelectorAll("[data-step]").forEach((btn) => {
    const isAct = parseInt(btn.dataset.step, 10) === currentStep;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-current", isAct ? "step" : "false");
  });
  document.querySelectorAll("[data-step-panel]").forEach((panel) => {
    panel.classList.toggle("hidden", parseInt(panel.dataset.stepPanel, 10) !== currentStep);
  });

  const meta = STEP_META[currentStep];
  const lang = getLang();
  const ind = document.getElementById("step-indicator");
  const title = document.getElementById("step-title");
  const sub = document.getElementById("step-subtitle");
  if (ind) ind.textContent = t("nav.stepIndicator", { n: currentStep });
  if (title) title.textContent = lang === "en" ? meta.titleEn : meta.titleZh;
  if (sub) sub.textContent = lang === "en" ? meta.subEn : meta.subZh;
  const mobileLeftLbl = document.getElementById("mobile-left-label");
  if (mobileLeftLbl) {
    mobileLeftLbl.textContent = t("nav.mobileStepChip", {
      n: currentStep,
      name: lang === "en" ? meta.shortEn : meta.shortZh,
    });
  }

  const prevBtn = document.getElementById("step-prev-btn");
  const nextBtn = document.getElementById("step-next-btn");
  if (prevBtn) prevBtn.disabled = currentStep <= 1;
  if (nextBtn) nextBtn.disabled = currentStep >= 6;
  const drawerScroll = document.querySelector("#sidebar .drawer-scroll");
  if (drawerScroll) drawerScroll.scrollTop = 0;
  if (currentStep === 2 && profileEditor) {
    requestAnimationFrame(() => profileEditor.draw());
  }
  syncUiChrome();
}

function restoreStepHeaderText() {
  const meta = STEP_META[currentStep];
  const lang = getLang();
  const ind = document.getElementById("step-indicator");
  const title = document.getElementById("step-title");
  const sub = document.getElementById("step-subtitle");
  if (ind) ind.textContent = t("nav.stepIndicator", { n: currentStep });
  if (title) title.textContent = lang === "en" ? meta.titleEn : meta.titleZh;
  if (sub) sub.textContent = lang === "en" ? meta.subEn : meta.subZh;
}

function applyGlobalControlSearch(rawQuery) {
  const q = String(rawQuery || "").trim().toLowerCase();
  const clearBtn = document.getElementById("control-search-clear");
  const emptyMsg = document.getElementById("search-empty-msg");
  const drawerScroll = document.querySelector("#sidebar .drawer-scroll");
  if (clearBtn) clearBtn.classList.toggle("hidden", q.length === 0);

  const panels = document.querySelectorAll("[data-step-panel]");
  const groups = document.querySelectorAll("[data-search-group]");

  if (!q) {
    groups.forEach((g) => {
      g.classList.remove("hidden");
      const tag = g.querySelector(".search-step-tag");
      if (tag) tag.remove();
    });
    panels.forEach((p) => {
      p.classList.toggle("hidden", parseInt(p.dataset.stepPanel, 10) !== currentStep);
    });
    if (emptyMsg) emptyMsg.classList.add("hidden");
    restoreStepHeaderText();
    if (drawerScroll) drawerScroll.scrollTop = 0;
    return;
  }

  let matchCount = 0;
  panels.forEach((p) => p.classList.remove("hidden"));
  groups.forEach((g) => {
    const kw = (g.dataset.searchKeywords || "").toLowerCase();
    const txt = (g.textContent || "").toLowerCase();
    const matched = kw.includes(q) || txt.includes(q);
    g.classList.toggle("hidden", !matched);
    const existingTag = g.querySelector(".search-step-tag");
    if (matched) {
      matchCount++;
      if (!existingTag) {
        const stepNum = parseInt(g.dataset.searchStep || "1", 10);
        const meta = STEP_META[stepNum];
        const tag = document.createElement("button");
        tag.type = "button";
        tag.className = "search-step-tag search-step-jump";
        tag.textContent = t("nav.searchStepTag", {
          n: stepNum,
          name: getLang() === "en" ? meta.shortEn : meta.shortZh,
        });
        tag.addEventListener("click", () => setActiveStep(stepNum));
        const head = g.querySelector(".control-card-title");
        if (head) head.appendChild(tag);
        else g.prepend(tag);
      }
    } else if (existingTag) {
      existingTag.remove();
    }
  });

  panels.forEach((p) => {
    const hasVisible = Array.from(p.querySelectorAll("[data-search-group]")).some(
      (g) => !g.classList.contains("hidden")
    );
    p.classList.toggle("hidden", !hasVisible);
  });
  const ind = document.getElementById("step-indicator");
  const title = document.getElementById("step-title");
  const sub = document.getElementById("step-subtitle");
  if (ind) ind.textContent = t("nav.searchBadge");
  if (title) title.textContent = t("nav.searchResultsTitle", { n: matchCount });
  if (sub) sub.textContent = t("nav.searchResultsSub");
  if (emptyMsg) emptyMsg.classList.toggle("hidden", matchCount > 0);
  if (drawerScroll) drawerScroll.scrollTop = 0;
}

function syncUiChrome() {
  const lang = getLang();

  // 1. Sync Macro Family Grid selection
  const famId = parseInt(macroFamilySelect.value, 10) || 0;
  document.querySelectorAll("#macro-family-grid .family-card").forEach((card) => {
    const isSel = parseInt(card.dataset.familyId, 10) === famId;
    card.classList.toggle("selected", isSel);
    card.setAttribute("aria-checked", isSel ? "true" : "false");
  });

  // 2. Sync Top-Left Brand Card Title & Description
  const brandTitle = document.getElementById("brand-family-title");
  const brandDesc = document.getElementById("brand-family-desc");
  if (brandTitle && brandDesc) {
    if (activeModelKind === "stl") {
      brandTitle.textContent = t("brand.stlTitle");
      brandDesc.textContent = t("brand.stlDesc");
    } else if (activeModelKind === "gcode") {
      brandTitle.textContent = t("brand.gcodeTitle");
      brandDesc.textContent = t("brand.gcodeDesc");
    } else if (activeModelKind === "coupon") {
      brandTitle.textContent = t("brand.couponTitle");
      brandDesc.textContent = t("brand.couponDesc");
    } else {
      const meta = MACRO_FAMILY_META[famId] || MACRO_FAMILY_META[0];
      brandTitle.textContent = lang === "en" ? meta.en : meta.zh;
      brandDesc.textContent = lang === "en" ? meta.descEn : meta.descZh;
    }
  }

  // 3. Sync Step 2 External Model Guardrail Notice & Parametric Lock
  const extNotice = document.getElementById("external-model-notice");
  const extNoticeTitle = document.getElementById("external-model-notice-title");
  const paramWrap = document.getElementById("profile-parametric-wrap");
  const isExternal = activeModelKind === "stl" || activeModelKind === "gcode";
  if (extNotice && extNoticeTitle) {
    extNotice.classList.toggle("hidden", !isExternal);
    if (isExternal) {
      extNoticeTitle.textContent = t("profile.externalNoticeTitle", {
        kind: activeModelKind.toUpperCase(),
      });
    }
  }
  if (paramWrap) {
    paramWrap.classList.toggle("is-external-disabled", isExternal);
    paramWrap.setAttribute("aria-disabled", isExternal ? "true" : "false");
  }
  const bottomCard = document.getElementById("bottom-config-card");
  if (bottomCard) {
    const isGcode = activeModelKind === "gcode";
    bottomCard.classList.toggle("is-gcode-disabled", isGcode);
    bottomCard.setAttribute("aria-disabled", isGcode ? "true" : "false");
  }

  // 4. Sync Stage Pill Bar & Quick Lit Button
  const stageKey = studioStageSelect.value;
  document.querySelectorAll("[data-stage-pill]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.stagePill === stageKey);
  });
  const litQuickBtn = document.getElementById("lit-quick-btn");
  if (litQuickBtn) {
    const isLit = Boolean(litModeToggle.checked);
    litQuickBtn.classList.toggle("active", isLit);
    litQuickBtn.setAttribute("aria-pressed", isLit ? "true" : "false");
  }

  // 5. Sync Clay Approx Telemetry Tag
  const clayTag = document.getElementById("clay-approx-tag");
  if (clayTag) {
    clayTag.classList.toggle("hidden", !(toggleClay.checked && fullMeshDirty));
  }

  // 6. Auto-count visible warning/error badges for #ready-pill
  const checkBadges = [
    volumeStatusEl,
    printOverhangBadge,
    macroOverhangBadge,
    overhangBadge,
    layerHeightBadge,
    bridgeBadge,
    weaveZBadge,
  ];
  let warnCount = 0;
  let errCount = 0;
  for (const el of checkBadges) {
    if (!el || el.classList.contains("hidden")) continue;
    if (el.classList.contains("status-err")) errCount++;
    else if (el.classList.contains("status-warn")) warnCount++;
  }
  if (uiChromeBootstrapped && errCount > 0 && !hadPrevErrorState) {
    playWarn();
  }
  hadPrevErrorState = errCount > 0;

  const totalIssues = warnCount + errCount;
  const readyPill = document.getElementById("ready-pill");
  const readyText = document.getElementById("ready-pill-text");
  if (readyPill && readyText) {
    readyPill.classList.toggle("has-err", errCount > 0);
    readyPill.classList.toggle("has-warn", errCount === 0 && warnCount > 0);
    readyText.textContent =
      totalIssues > 0 ? t("right.toCheck", { n: totalIssues }) : t("right.ready");
  }
  const mobileRightBtn = document.getElementById("mobile-right-toggle");
  const mobileRightLbl = document.getElementById("mobile-right-label");
  if (mobileRightBtn && mobileRightLbl) {
    mobileRightBtn.classList.toggle("has-err", errCount > 0);
    mobileRightBtn.classList.toggle("has-warn", errCount === 0 && warnCount > 0);
    mobileRightLbl.textContent =
      totalIssues > 0 ? t("nav.mobileStatusCount", { n: totalIssues }) : t("nav.menuRight");
  }
  if (viewportDimsHud) {
    viewportDimsHud.classList.toggle("has-err", errCount > 0);
    viewportDimsHud.classList.toggle("has-warn", errCount === 0 && warnCount > 0);
  }

  // 7. Sync Bottom Dock Color Visibility, Eye State & Brush Undo Availability
  const swA = document.getElementById("dock-swatch-a");
  const swB = document.getElementById("dock-swatch-b");
  if (swA) swA.style.background = colorAPicker.value;
  if (swB) swB.style.background = colorBPicker.value;
  const btnA = document.getElementById("dock-color-a-btn");
  const btnB = document.getElementById("dock-color-b-btn");
  const lblA = document.getElementById("dock-color-a-label");
  const lblB = document.getElementById("dock-color-b-label");
  if (btnA) {
    btnA.classList.toggle("is-off", !showColorA);
    btnA.setAttribute("aria-pressed", showColorA ? "true" : "false");
  }
  if (btnB) {
    btnB.classList.toggle("is-off", !showColorB);
    btnB.setAttribute("aria-pressed", showColorB ? "true" : "false");
  }
  if (lblA) lblA.textContent = showColorA ? t("dock.showA") : t("dock.hideA");
  if (lblB) lblB.textContent = showColorB ? t("dock.showB") : t("dock.hideB");
  syncBrushActionButtons();
}

function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch (_err) {
    // Ignore storage errors
  }
  const btn = document.getElementById("theme-toggle-btn");
  if (btn) {
    btn.textContent = next === "dark" ? "☀" : "☾";
    btn.title = next === "dark" ? t("top.themeLight") : t("top.themeDark");
  }
  if (profileEditor) profileEditor.draw();
}

function syncSfxButtonUi() {
  const sfxBtn = document.getElementById("sfx-toggle-btn");
  if (!sfxBtn) return;
  const on = isSfxEnabled();
  sfxBtn.classList.toggle("is-muted", !on);
  sfxBtn.setAttribute("aria-pressed", on ? "true" : "false");
  sfxBtn.title = on ? t("top.sfxOn") : t("top.sfxOff");
}

function refreshLanguageUi() {
  applyStaticTranslations();
  const lang = getLang();
  document.querySelectorAll("[data-step-short]").forEach((el) => {
    const n = parseInt(el.dataset.stepShort, 10);
    const meta = STEP_META[n];
    if (meta) el.textContent = lang === "en" ? meta.shortEn : meta.shortZh;
  });
  syncSfxButtonUi();
  buildMacroFamilyGrid();
  renderMacroVariationButtons(parseInt(macroFamilySelect.value, 10) || 0);
  syncProceduralTextureButtons();
  syncTextureSliderLabel(activeProceduralKind >= 0 ? activeProceduralKind : 0);
  syncRepeatXStep();
  updateSafetyGuards();
  syncWeaveParamsToWasm();
  updateMacroTurboBtnLabel();
  syncBrushHintText();
  updateBrushCounter();
  if (lastEngineVersion && !wasmPoisoned) {
    wasmStatusEl.textContent = t("status.ready", { v: lastEngineVersion });
  }
  if (lastSummary) {
    updateTelemetry(lastSummary);
  }
  renderDiagnosticsLegend();
  renderCostEstimate();
  renderSuggestIdealBanner();
  renderAssemblySummaryLine();
  syncFlipButtonsUi();
  if (layerSimToggleBtn) {
    layerSimToggleBtn.textContent = scrubberOpen ? t("diag.layerSimActive") : t("diag.layerSim");
  }
  if (profileEditor && typeof profileEditor.getMetrics === "function") {
    syncProfileParametricUi(profileEditor.getMetrics());
  }
  setActiveStep(currentStep);
  syncUiChrome();
  if (typeof window._syncFocusCanvasBtn === "function") window._syncFocusCanvasBtn();
}

function initTaoiUiChrome() {
  document.title = `Halftone Sculpt Studio — Phase ${APP_PHASE}`;
  const phasePill = document.getElementById("phase-pill");
  if (phasePill) phasePill.textContent = `PHASE ${APP_PHASE}`;

  // Theme init (Warm Stone Light default)
  let savedTheme = "light";
  try {
    const tVal = localStorage.getItem(THEME_STORAGE_KEY);
    if (tVal === "dark" || tVal === "light") savedTheme = tVal;
  } catch (_err) {}
  applyTheme(savedTheme);

  // Step Rail & Prev/Next
  document.querySelectorAll("[data-step]").forEach((btn) => {
    btn.addEventListener("click", () => setActiveStep(parseInt(btn.dataset.step, 10)));
  });
  document.getElementById("step-prev-btn")?.addEventListener("click", () => setActiveStep(currentStep - 1));
  document.getElementById("step-next-btn")?.addEventListener("click", () => setActiveStep(currentStep + 1));

  // Global Cross-Step Search
  const searchInput = document.getElementById("control-search");
  const searchClear = document.getElementById("control-search-clear");
  searchInput?.addEventListener("input", () => applyGlobalControlSearch(searchInput.value));
  searchClear?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    applyGlobalControlSearch("");
    searchInput?.focus();
  });

  // Step 2 External Model Guardrail Switch Button
  document.getElementById("switch-to-vessel-btn")?.addEventListener("click", () => {
    tabVessel.click();
    setActiveStep(2);
  });

  // Stage Pill Bar -> sync to #studio-stage-select
  document.querySelectorAll("[data-stage-pill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      studioStageSelect.value = btn.dataset.stagePill;
      studioStageSelect.dispatchEvent(new Event("change"));
      syncUiChrome();
    });
  });

  // Top-Right Toolbar: Language, Quick Lit, Theme, Guide
  document.getElementById("lang-toggle-btn")?.addEventListener("click", () => {
    toggleLang();
    refreshLanguageUi();
  });
  document.getElementById("lit-quick-btn")?.addEventListener("click", () => {
    litModeToggle.checked = !litModeToggle.checked;
    litModeToggle.dispatchEvent(new Event("change"));
    syncUiChrome();
  });
  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });
  syncSfxButtonUi();
  document.getElementById("sfx-toggle-btn")?.addEventListener("click", () => {
    toggleSfx();
    syncSfxButtonUi();
  });
  const guideModal = document.getElementById("guide-modal");
  document.getElementById("guide-btn")?.addEventListener("click", () => guideModal?.classList.remove("hidden"));
  document.getElementById("guide-close-btn")?.addEventListener("click", () => guideModal?.classList.add("hidden"));
  guideModal?.addEventListener("click", (evt) => {
    if (evt.target === guideModal) guideModal.classList.add("hidden");
  });

  // Bottom Floating Dock Controls
  document.getElementById("dock-undo-btn")?.addEventListener("click", () => brushUndoBtn.click());
  document.getElementById("dock-color-a-btn")?.addEventListener("click", () => {
    showColorA = !showColorA;
    applyLayerVisibility();
  });
  document.getElementById("dock-color-b-btn")?.addEventListener("click", () => {
    showColorB = !showColorB;
    applyLayerVisibility();
  });
  const exportBtn = document.getElementById("dock-export-btn");
  const exportPop = document.getElementById("dock-export-popover");
  exportBtn?.addEventListener("click", (evt) => {
    evt.stopPropagation();
    const open = exportPop.classList.toggle("hidden");
    exportBtn.setAttribute("aria-expanded", open ? "false" : "true");
  });
  document.getElementById("dock-export-3mf")?.addEventListener("click", () => {
    exportPop?.classList.add("hidden");
    handleExport3mf();
  });
  document.getElementById("dock-export-gcode")?.addEventListener("click", () => {
    exportPop?.classList.add("hidden");
    handleExportGcode();
  });
  document.getElementById("dock-export-png")?.addEventListener("click", () => {
    exportPop?.classList.add("hidden");
    exportPngBtn?.click();
  });
  document.getElementById("dock-export-video")?.addEventListener("click", () => {
    exportPop?.classList.add("hidden");
    setActiveStep(6);
    exportVideoBtn?.click();
  });
  document.getElementById("stage-more-btn")?.addEventListener("click", () => {
    setActiveStep(6);
    if (window.innerWidth < 1360) {
      document.body.classList.remove("drawer-right-open");
      document.body.classList.add("drawer-left-open");
    }
  });
  document.addEventListener("click", (evt) => {
    if (exportPop && !exportPop.classList.contains("hidden") && !exportPop.contains(evt.target) && evt.target !== exportBtn) {
      exportPop.classList.add("hidden");
      exportBtn?.setAttribute("aria-expanded", "false");
    }
  });
  const closeMobileDrawers = () => {
    document.body.classList.remove("drawer-left-open", "drawer-right-open");
  };

  window.addEventListener("keydown", (evt) => {
    if (evt.key === "Escape") {
      exportPop?.classList.add("hidden");
      guideModal?.classList.add("hidden");
      closeMobileDrawers();
      if (document.body.classList.contains("canvas-focus-mode")) {
        document.body.classList.remove("canvas-focus-mode");
        if (typeof window._syncFocusCanvasBtn === "function") window._syncFocusCanvasBtn();
      }
      if (searchInput && searchInput.value) {
        searchInput.value = "";
        applyGlobalControlSearch("");
      }
    }
  });

  // Mobile / Narrow-Screen Drawer Toggles (< 1360px) & Close Actions
  document.getElementById("mobile-left-toggle")?.addEventListener("click", () => {
    const open = document.body.classList.toggle("drawer-left-open");
    if (open) document.body.classList.remove("drawer-right-open");
  });
  document.getElementById("mobile-right-toggle")?.addEventListener("click", () => {
    const open = document.body.classList.toggle("drawer-right-open");
    if (open) document.body.classList.remove("drawer-left-open");
  });
  document.getElementById("left-drawer-close-btn")?.addEventListener("click", closeMobileDrawers);
  document.getElementById("right-drawer-close-btn")?.addEventListener("click", closeMobileDrawers);
  viewport?.addEventListener("pointerdown", () => {
    if (document.body.classList.contains("drawer-left-open") || document.body.classList.contains("drawer-right-open")) {
      closeMobileDrawers();
    }
  });

  // Focus Canvas Mode (Desktop >= 1360px & Compact / Narrow viewports)
  const focusBtn = document.getElementById("focus-canvas-btn");
  const focusLabel = document.getElementById("focus-canvas-label");
  const syncFocusCanvasBtn = () => {
    const isFocus = document.body.classList.contains("canvas-focus-mode");
    const labelText = isFocus ? t("top.showPanels") : t("top.focusCanvas");
    if (focusBtn) {
      focusBtn.classList.toggle("active", isFocus);
      focusBtn.setAttribute("aria-pressed", isFocus ? "true" : "false");
      focusBtn.title = labelText;
      focusBtn.setAttribute("aria-label", labelText);
    }
    if (focusLabel) {
      focusLabel.textContent = labelText;
    }
  };
  focusBtn?.addEventListener("click", () => {
    const enteringFocus = !document.body.classList.contains("canvas-focus-mode");
    if (enteringFocus) {
      closeMobileDrawers();
      exportPop?.classList.add("hidden");
      exportBtn?.setAttribute("aria-expanded", "false");
    }
    document.body.classList.toggle("canvas-focus-mode");
    syncFocusCanvasBtn();
  });
  window._syncFocusCanvasBtn = syncFocusCanvasBtn;

  // Clickable HUD dims chip opens status panel when drawers are collapsed / narrow
  viewportDimsHud?.addEventListener("click", () => {
    if (window.innerWidth < 1360) {
      document.body.classList.remove("drawer-left-open");
      document.body.classList.toggle("drawer-right-open");
    } else if (document.body.classList.contains("canvas-focus-mode")) {
      document.body.classList.remove("canvas-focus-mode");
      syncFocusCanvasBtn();
    }
  });

  initTactileFeedbackAndSfx();
  refreshLanguageUi();
  uiChromeBootstrapped = true;
}

function findSliderReadoutEl(rangeEl) {
  if (!rangeEl) return null;
  if (rangeEl.id) {
    const byValue = document.getElementById(rangeEl.id.replace(/-(slider)$/, "-value"));
    if (byValue) return byValue;
    const byVal = document.getElementById(`${rangeEl.id}-val`);
    if (byVal) return byVal;
  }
  const prev = rangeEl.previousElementSibling;
  if (prev?.classList?.contains("control-row")) {
    return prev.querySelector(".mono");
  }
  return rangeEl.parentElement?.querySelector(".mono") || null;
}

function updateSliderReadoutImmediate(rangeEl, readoutEl) {
  if (!rangeEl || !readoutEl) return;
  const v = parseFloat(rangeEl.value);
  if (!Number.isFinite(v)) return;
  switch (rangeEl.id) {
    case "macro-squareness-slider":
    case "macro-amp-slider":
    case "macro-sharp-slider":
    case "np-amp-slider":
    case "np-twist-slider":
    case "weave-amp-slider":
    case "brush-strength-slider":
    case "resample-slider":
    case "lit-intensity-slider":
      readoutEl.textContent = v.toFixed(1);
      break;
    case "macro-rounding-slider":
    case "macro-global-twist-slider":
    case "macro-fam-twist-slider":
    case "step-depth-slider":
    case "contrast-slider":
    case "micro-amp-slider":
    case "wall-thickness-slider":
    case "seam-tuck-slider":
    case "layer-height-slider":
    case "perf-thresh-slider":
    case "weave-crest-flow":
    case "weave-valley-flow":
    case "weave-z-amp-slider":
    case "weave-droop-slider":
    case "weave-dip-slider":
    case "weave-foot-shift-slider":
    case "macro-cross-depth-slider":
    case "macro-taper-slider":
    case "macro-fillet-depth-slider":
    case "cage-smooth-slider":
    case "pat-push-slider":
    case "pat-width-slider":
    case "tex-rib-slider":
    case "lit-trans-a-slider":
    case "lit-trans-b-slider":
      readoutEl.textContent = v.toFixed(2);
      break;
    case "macro-base-fade-slider":
    case "macro-rim-fade-slider":
    case "perf-base-slider":
    case "perf-rim-slider":
      readoutEl.textContent = `${Math.round(v)}mm`;
      break;
    case "quality-prime-tail-slider":
    case "quality-post-swap-slider":
    case "bottom-thickness-slider":
    case "double-wall-thickness-slider":
      readoutEl.textContent = `${v.toFixed(1)}mm`;
      break;
    case "bottom-hole-slider":
      readoutEl.textContent = `${Math.round(v)}mm`;
      break;
    case "cool-p1-slider":
    case "cool-p2-slider":
    case "cool-slowdown-slider":
    case "weave-ridge-speed-slider":
    case "weave-overhang-speed-slider":
    case "lit-z-slider":
    case "lit-beam-softness-slider":
    case "lit-proj-intensity-slider":
      readoutEl.textContent = `${Math.round(v)}%`;
      break;
    case "cool-overhang-deg-slider":
      readoutEl.textContent = `${Math.round(v)}°`;
      break;
    case "assembly-tol-slider":
      readoutEl.textContent = `${v.toFixed(2)}mm`;
      break;
    case "assembly-height-slider":
      readoutEl.textContent = `${Math.round(v)}mm`;
      break;
    case "assembly-explode-slider":
      readoutEl.textContent = `${Math.round(v)}%`;
      break;
    case "cool-min-layer-time-slider":
      readoutEl.textContent = `${Math.round(v)}s`;
      break;
    case "lit-temp-slider":
      readoutEl.textContent = `${Math.round(v)}K`;
      break;
    case "repeat-x-slider":
      readoutEl.textContent = parseInt(projectionSelect.value, 10) === 0 ? String(Math.round(v)) : v.toFixed(1);
      break;
    default:
      if (rangeEl.id !== "studio-time-slider") {
        readoutEl.textContent = String(Math.round(v));
      }
      break;
  }
}

function initTactileFeedbackAndSfx() {
  let activeReadout = null;

  const clearActiveReadout = () => {
    if (activeReadout) {
      activeReadout.classList.remove("is-dragging-val");
      activeReadout = null;
    }
  };

  document.addEventListener("pointerdown", (evt) => {
    const target = evt.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "range") return;
    clearActiveReadout();
    const readout = findSliderReadoutEl(target);
    if (readout) {
      readout.classList.add("is-dragging-val");
      activeReadout = readout;
    }
  });

  document.addEventListener("input", (evt) => {
    const target = evt.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "range") return;
    const readout = findSliderReadoutEl(target);
    if (readout) {
      readout.classList.add("is-dragging-val");
      activeReadout = readout;
      updateSliderReadoutImmediate(target, readout);
    }
    const min = parseFloat(target.min || "0");
    const max = parseFloat(target.max || "1");
    const val = parseFloat(target.value || "0");
    const norm = max > min ? (val - min) / (max - min) : 0.5;
    playTick(norm);
  });

  window.addEventListener("pointerup", clearActiveReadout);
  window.addEventListener("pointercancel", clearActiveReadout);
  document.addEventListener("change", (evt) => {
    const target = evt.target;
    if (target instanceof HTMLInputElement && target.type === "range") {
      clearActiveReadout();
      return;
    }
    if (
      (target instanceof HTMLInputElement && target.type === "checkbox") ||
      target instanceof HTMLSelectElement
    ) {
      playClick();
    }
  });

  document.addEventListener("click", (evt) => {
    const el = evt.target?.closest?.(
      "button, .family-card, .view-chip, .upload-btn, .dropzone"
    );
    if (!el || el.id === "sfx-toggle-btn") return;
    if (el.tagName === "BUTTON" && el.disabled) return;
    playClick();
  });
}

function syncProfileParametricUi(metrics) {
  if (!metrics) return;
  const hSlider = document.getElementById("profile-height-slider");
  const hVal = document.getElementById("profile-height-value");
  const mSlider = document.getElementById("profile-max-diam-slider");
  const mVal = document.getElementById("profile-max-diam-value");
  const tSlider = document.getElementById("profile-top-diam-slider");
  const tVal = document.getElementById("profile-top-diam-value");
  const bSlider = document.getElementById("profile-base-diam-slider");
  const bVal = document.getElementById("profile-base-diam-value");

  if (hSlider && hVal) {
    hSlider.value = String(Math.round(metrics.totalHeightMm));
    hVal.textContent = String(Math.round(metrics.totalHeightMm));
  }
  if (mSlider && mVal) {
    mSlider.value = String(Math.round(metrics.maxDiameterMm));
    mVal.textContent = String(Math.round(metrics.maxDiameterMm));
  }
  if (tSlider && tVal) {
    tSlider.value = String(Math.round(metrics.topDiameterMm));
    tVal.textContent = String(Math.round(metrics.topDiameterMm));
  }
  if (bSlider && bVal) {
    bSlider.value = String(Math.round(metrics.baseDiameterMm));
    bVal.textContent = String(Math.round(metrics.baseDiameterMm));
  }

  const nodeBadge = document.getElementById("profile-node-badge");
  const nodeEmpty = document.getElementById("profile-node-empty");
  const nodeInputs = document.getElementById("profile-node-inputs");
  const nodeR = document.getElementById("profile-node-r-input");
  const nodeZ = document.getElementById("profile-node-z-input");
  const hasNode = metrics.selectedIndex >= 0 && metrics.selectedPoint;

  if (nodeBadge) {
    nodeBadge.classList.toggle("hidden", !hasNode);
    if (hasNode) nodeBadge.textContent = t("profile.nodeBadge", { n: metrics.selectedIndex + 1 });
  }
  if (nodeEmpty) nodeEmpty.classList.toggle("hidden", Boolean(hasNode));
  if (nodeInputs) nodeInputs.classList.toggle("hidden", !hasNode);
  if (hasNode && nodeR && nodeZ) {
    if (document.activeElement !== nodeR) nodeR.value = metrics.selectedPoint.r.toFixed(1);
    if (document.activeElement !== nodeZ) nodeZ.value = metrics.selectedPoint.z.toFixed(1);
    nodeZ.disabled = metrics.selectedIndex === 0;
  }
}

function initProfileParametricControls() {
  const snapBtn = document.getElementById("profile-snap-toggle");
  snapBtn?.addEventListener("click", () => {
    if (!profileEditor) return;
    const next = !profileEditor.snapEnabled;
    profileEditor.setSnapEnabled(next);
    snapBtn.classList.toggle("active", next);
    snapBtn.setAttribute("aria-pressed", next ? "true" : "false");
  });

  document.querySelectorAll("#profile-grid-step [data-grid-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!profileEditor) return;
      const step = parseInt(btn.dataset.gridStep, 10) || 5;
      profileEditor.setGridStep(step);
      document.querySelectorAll("#profile-grid-step [data-grid-step]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
    });
  });

  document.getElementById("profile-height-slider")?.addEventListener("input", (evt) => {
    profileEditor?.setTotalHeight(parseFloat(evt.target.value));
  });
  document.getElementById("profile-max-diam-slider")?.addEventListener("input", (evt) => {
    profileEditor?.setMaxDiameter(parseFloat(evt.target.value));
  });
  document.getElementById("profile-top-diam-slider")?.addEventListener("input", (evt) => {
    profileEditor?.setTopDiameter(parseFloat(evt.target.value));
  });
  document.getElementById("profile-base-diam-slider")?.addEventListener("input", (evt) => {
    profileEditor?.setBaseDiameter(parseFloat(evt.target.value));
  });

  const nodeR = document.getElementById("profile-node-r-input");
  const nodeZ = document.getElementById("profile-node-z-input");
  const commitNodeCoords = () => {
    if (!profileEditor || !nodeR || !nodeZ) return;
    profileEditor.setSelectedPointCoords(parseFloat(nodeR.value), parseFloat(nodeZ.value));
  };
  nodeR?.addEventListener("change", commitNodeCoords);
  nodeZ?.addEventListener("change", commitNodeCoords);
  nodeR?.addEventListener("input", commitNodeCoords);
  nodeZ?.addEventListener("input", commitNodeCoords);

  document.getElementById("profile-smooth-btn")?.addEventListener("click", () => {
    profileEditor?.smoothCurve();
    appendLog("Profile Curve: Smoothed intermediate control points");
  });
  document.getElementById("profile-even-z-btn")?.addEventListener("click", () => {
    profileEditor?.evenZSpacing();
    appendLog("Profile Curve: Redistributed Z heights evenly");
  });
  document.getElementById("profile-flip-z-btn")?.addEventListener("click", () => {
    profileEditor?.flipVertical();
    appendLog("Profile Curve: Flipped vertically");
  });

  document.querySelectorAll("#bottom-mode-bar [data-bottom-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeBottomMode = parseInt(btn.dataset.bottomMode, 10) || 0;
      syncBottomConfigToWasm();
      if (toggleClay.checked) {
        toggleClay.checked = false;
        applyLayerVisibility();
      }
      schedulePipelineUpdate();
    });
  });

  document.getElementById("bottom-thickness-slider")?.addEventListener("input", () => {
    syncBottomConfigToWasm();
    if (activeBottomMode !== 0) schedulePipelineUpdate();
  });
  document.getElementById("bottom-hole-slider")?.addEventListener("input", () => {
    syncBottomConfigToWasm();
    if (activeBottomMode === 2) schedulePipelineUpdate();
  });
  document.querySelectorAll("[data-bottom-hole]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const holeSlider = document.getElementById("bottom-hole-slider");
      if (holeSlider) holeSlider.value = btn.dataset.bottomHole;
      syncBottomConfigToWasm();
      if (activeBottomMode === 2) schedulePipelineUpdate();
    });
  });

  syncBottomConfigToWasm();
  if (profileEditor && typeof profileEditor.getMetrics === "function") {
    syncProfileParametricUi(profileEditor.getMetrics());
  }
}

function initPhaseAControls() {
  initCostConfigUi();
  syncFlipButtonsUi();

  if (diagColorBar) {
    diagColorBar.querySelectorAll("[data-diag-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setDiagnosticColorMode(btn.dataset.diagMode || "color");
      });
    });
  }

  if (layerSimToggleBtn) {
    layerSimToggleBtn.addEventListener("click", () => {
      setScrubberOpen(!scrubberOpen);
    });
  }
  if (scrubberCloseBtn) {
    scrubberCloseBtn.addEventListener("click", () => {
      setScrubberOpen(false);
    });
  }
  if (scrubberPlayBtn) {
    scrubberPlayBtn.addEventListener("click", () => {
      const total = Math.max(1, parseInt(layerScrubberSlider?.max || "1", 10));
      const cur = parseInt(layerScrubberSlider?.value || "1", 10);
      if (!scrubberPlaying && cur >= total) {
        if (layerScrubberSlider) layerScrubberSlider.value = "1";
        scrubberLayerFloat = 1;
        applyScrubberDrawRange();
      } else {
        scrubberLayerFloat = cur;
      }
      scrubberPlaying = !scrubberPlaying;
      lastAnimFrameMs = performance.now();
      syncScrubberPlayButton();
    });
  }
  if (scrubberSpeedBtn) {
    scrubberSpeedBtn.addEventListener("click", () => {
      scrubberSpeedMult = scrubberSpeedMult === 1 ? 2 : scrubberSpeedMult === 2 ? 4 : 1;
      scrubberSpeedBtn.textContent = `${scrubberSpeedMult}×`;
    });
  }
  if (layerScrubberSlider) {
    layerScrubberSlider.addEventListener("input", () => {
      scrubberPlaying = false;
      syncScrubberPlayButton();
      scrubberLayerFloat = parseInt(layerScrubberSlider.value || "1", 10);
      applyScrubberDrawRange();
    });
  }

  if (flipPieceBtn) {
    flipPieceBtn.addEventListener("click", () => setPieceFlipped(!isPieceFlipped));
  }
  if (flipPieceStep5Btn) {
    flipPieceStep5Btn.addEventListener("click", () => setPieceFlipped(!isPieceFlipped));
  }
  if (suggestIdealBtn) {
    suggestIdealBtn.addEventListener("click", handleSuggestIdeal);
  }
  if (suggestApplyFlipBtn) {
    suggestApplyFlipBtn.addEventListener("click", () => {
      setPieceFlipped(true);
      renderSuggestIdealBanner();
    });
  }

  if (coolMinLayerTimeSlider) {
    coolMinLayerTimeSlider.addEventListener("input", () => {
      const sec = parseFloat(coolMinLayerTimeSlider.value || "6");
      if (coolMinLayerTimeValue) coolMinLayerTimeValue.textContent = `${Math.round(sec)}s`;
      if (engine && !wasmPoisoned && typeof engine.set_min_layer_time_sec === "function") {
        lastDiagSummary = engine.set_min_layer_time_sec(sec);
        if (diagColorMode !== "color") applyDiagnosticColoring();
        else renderDiagnosticsLegend();
      }
    });
  }

  const onCostChange = () => {
    saveCostConfig();
    renderCostEstimate();
  };
  costCurrencySelect?.addEventListener("change", onCostChange);
  costPriceAInput?.addEventListener("input", onCostChange);
  costPriceBInput?.addEventListener("input", onCostChange);
}

// --- Bootstrap WASM ---
async function bootstrap() {
  try {
    initTaoiUiChrome();
    appendLog("Initializing WASM engine...");
    await initWasm({
      module_or_path: new URL(
        "./pkg/halftone_sculpt_studio_bg.wasm?v=phase9_e",
        import.meta.url
      ),
    });

    const info = get_engine_info();
    lastEngineVersion = info.version;
    wasmStatusEl.textContent = t("status.ready", { v: info.version });
    wasmStatusEl.className = "value status-ok";
    addBuildVolume(...info.build_volume_mm);

    engine = new StudioEngine();
    profileEditor = new ProfileEditor(
      document.getElementById("profile-canvas"),
      scheduleVesselUpdate,
      {
        onUiSync: syncProfileParametricUi,
        onSnapTick: (norm) => playTick(norm),
      }
    );
    initProfileParametricControls();
    initGcodeTemplates();
    initPhaseAControls();
    initPhaseCControls();
    initPhaseDControls();
    engine.set_procedural_texture(0, 4, 42, 0.16);
    renderEngineTextureThumbnail();
    syncRepeatXStep();
    updateSafetyGuards();
    renderMacroVariationButtons(0);
    syncMacroShapeParamsToWasm();
    syncBottomConfigToWasm();
    syncDoubleWavyWallToWasm();
    syncWeaveParamsToWasm();
    syncCoolingConfigToWasm();
    syncPrintQualityToWasm();
    syncFilamentFinishesFromUi();
    syncLitAppearanceToWasm();
    syncLitModeFromUi();

    appendLog(`Phase ${APP_PHASE} TAOI Studio UI ready (${info.printer_model})`);
    rebuildVesselFromEditor(profileEditor.getFlatControlPoints());
    syncUiChrome();
  } catch (err) {
    wasmStatusEl.textContent = "ERROR";
    wasmStatusEl.className = "value status-err";
    appendLog(`Bootstrap failed: ${err}`);
    console.error(err);
  }
}

bootstrap();
