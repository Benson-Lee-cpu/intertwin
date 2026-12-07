import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import initWasm, {
  get_engine_info,
  StudioEngine,
} from "./pkg/halftone_sculpt_studio.js?v=phase8_8";
import { ProfileEditor, PRESET_KEYS } from "./profile_editor.js?v=phase8_8";
import { attachTranslucencyShader, LitModeController } from "./lit_mode.js?v=phase8_8";
import {
  StudioStageController,
  STAGE_PRESETS,
  FILAMENT_FINISHES,
  applyFilamentFinish,
  formatHourLabel,
} from "./studio_stage.js?v=phase8_8";
import {
  exportShowcasePng,
  TurntableRecorder,
  detectSupportedVideoFormat,
} from "./showcase_export.js?v=phase8_8";

// Global Z-up coordinate system to match STL, Bambu Studio, and G-code.
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

const logEl = document.getElementById("status-log");
const wasmStatusEl = document.getElementById("wasm-status");
const telTimeEl = document.getElementById("tel-time");
const telFilamentEl = document.getElementById("tel-filament");
const telSplitEl = document.getElementById("tel-split");
const telSwapsEl = document.getElementById("tel-swaps");
const modelBoundsEl = document.getElementById("model-bounds");
const sliceLayersEl = document.getElementById("slice-layers");
const solidTrisEl = document.getElementById("solid-tris");
const volumeStatusEl = document.getElementById("volume-status");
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
const macroGlobalTwistSlider = document.getElementById("macro-global-twist-slider");
const macroGlobalTwistValue = document.getElementById("macro-global-twist-value");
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
const macroOverhangBadge = document.getElementById("macro-overhang-badge");
const macroTurboBtn = document.getElementById("macro-turbo-btn");
const macroResetBtn = document.getElementById("macro-reset-btn");

/**
 * [UI-REDESIGN METADATA] Macro Shape Family variations & defaults.
 */
const MACRO_FAMILY_VARIATIONS = {
  1: [
    { label: "Fine 24摺", amp: 3.4, fx: 24, fz: 5, sharp: 1.6, twist: 0.0 },
    { label: "Bold 12摺", amp: 5.8, fx: 12, fz: 5, sharp: 2.2, twist: 0.0 },
    { label: "Spiral 16摺", amp: 4.2, fx: 16, fz: 5, sharp: 1.8, twist: 0.35 },
  ],
  2: [
    { label: "Classic Shell", amp: 4.0, fx: 12, fz: 5, sharp: 0.8, twist: 0.0 },
    { label: "Deep Flutes", amp: 5.5, fx: 16, fz: 5, sharp: 1.6, twist: 0.0 },
  ],
  3: [
    { label: "Soft Spiral", amp: 3.8, fx: 10, fz: 5, sharp: 1.0, twist: 0.45 },
    { label: "Screw Thread", amp: 4.4, fx: 6, fz: 5, sharp: 2.8, twist: 0.85 },
  ],
  4: [
    { label: "Classic (5節)", cross: 0, amp: 3.6, fx: 12, fz: 5, sharp: 1.2, twist: 0.0 },
    { label: "Cane (8細節)", cross: 0, amp: 2.6, fx: 12, fz: 8, sharp: 1.6, twist: 0.0 },
    { label: "Giant Square (方竹3節)", cross: 1, sq: 7.0, amp: 4.2, fx: 12, fz: 3, sharp: 1.3, twist: 0.0 },
  ],
  5: [
    { label: "Fine Rings", amp: 2.2, fx: 12, fz: 14, sharp: 1.0, twist: 0.0 },
    { label: "Bold Ribbed", amp: 3.6, fx: 12, fz: 8, sharp: 1.5, twist: 0.0 },
  ],
  6: [
    { label: "Ziggurat 4階", cross: 1, sq: 7.6, amp: 9.0, fx: 12, fz: 4, sharp: 1.8, twist: 0.0 },
    { label: "Hex 5階", cross: 2, sides: 6, round: 0.25, amp: 8.0, fx: 12, fz: 5, sharp: 1.6, twist: 0.0 },
    { label: "Round 7階", cross: 0, amp: 7.0, fx: 12, fz: 7, sharp: 1.5, twist: 0.0 },
  ],
  7: [
    { label: "Stone 8×7", amp: 2.6, fx: 8, fz: 7, sharp: 1.4, twist: 0.0 },
    { label: "Square Brick", cross: 1, sq: 7.2, amp: 2.4, fx: 8, fz: 8, sharp: 1.6, twist: 0.0 },
  ],
  8: [
    { label: "Pinecone", amp: 3.8, fx: 12, fz: 10, sharp: 1.3, twist: 0.0 },
    { label: "Dragon Scale", amp: 4.6, fx: 10, fz: 8, sharp: 1.8, twist: 0.15 },
  ],
  9: [
    { label: "Crisp Diamond", amp: 3.6, fx: 10, fz: 6, sharp: 1.4, twist: 0.0 },
    { label: "Fine Facets", amp: 2.8, fx: 14, fz: 9, sharp: 1.8, twist: 0.0 },
  ],
  10: [
    { label: "Soft Studs", amp: 3.2, fx: 14, fz: 10, sharp: 1.2, twist: 0.0 },
    { label: "Sharp Spikes", amp: 4.4, fx: 12, fz: 8, sharp: 2.2, twist: 0.0 },
  ],
  11: [
    { label: "6-Arch", amp: 3.2, fx: 6, fz: 5, sharp: 1.4, twist: 0.0 },
    { label: "8-Arch", amp: 2.8, fx: 8, fz: 5, sharp: 1.6, twist: 0.0 },
  ],
  12: [
    { label: "6 Petals", amp: 4.2, fx: 6, fz: 5, sharp: 1.2, twist: 0.0 },
    { label: "8 Petals", amp: 3.6, fx: 8, fz: 5, sharp: 1.4, twist: 0.0 },
  ],
  13: [
    { label: "Soft Silk", amp: 5.5, fx: 8, fz: 5, sharp: 1.3, twist: 0.0 },
    { label: "Deep Skirt", amp: 9.0, fx: 10, fz: 5, sharp: 1.8, twist: 0.0 },
  ],
  14: [
    { label: "Hand-Thrown", amp: 5.2, fx: 8, fz: 4, sharp: 1.1, twist: 0.0 },
    { label: "Sculpted Dune", amp: 7.4, fx: 10, fz: 6, sharp: 1.5, twist: 0.25 },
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
  0:  { id: 0,  group: "basic",   label: "Wave",    zh: "波浪",     ribRole: "Rib",    perforationFriendly: false },
  1:  { id: 1,  group: "basic",   label: "Grad",    zh: "漸層",     ribRole: "Rib",    perforationFriendly: false },
  2:  { id: 2,  group: "basic",   label: "Check",   zh: "棋盤",     ribRole: "Rib",    perforationFriendly: true },
  3:  { id: 3,  group: "organic", label: "Noise",   zh: "雲霧噪點", ribRole: "Rib",    perforationFriendly: false },
  4:  { id: 4,  group: "organic", label: "Voro",    zh: "細胞網格", ribRole: "Rib",    perforationFriendly: true },
  5:  { id: 5,  group: "kumiko",  label: "Asanoha", zh: "組子麻葉", ribRole: "Rib",    perforationFriendly: true },
  6:  { id: 6,  group: "kumiko",  label: "Kikko",   zh: "組子龜甲", ribRole: "Rib",    perforationFriendly: true },
  7:  { id: 7,  group: "kumiko",  label: "Diamond", zh: "組子菱格", ribRole: "Rib",    perforationFriendly: true },
  8:  { id: 8,  group: "organic", label: "Warp",    zh: "流體絞胎", ribRole: "Warp",   perforationFriendly: false },
  9:  { id: 9,  group: "organic", label: "Ridged",  zh: "礦脈山脊", ribRole: "Sharp",  perforationFriendly: true },
  10: { id: 10, group: "organic", label: "Billow",  zh: "雲團礫石", ribRole: "Lobe",   perforationFriendly: false },
  11: { id: 11, group: "organic", label: "Topo",    zh: "等高年輪", ribRole: "Line W", perforationFriendly: true },
  12: { id: 12, group: "organic", label: "Pores",   zh: "有機氣孔", ribRole: "Pore R", perforationFriendly: true },
  13: { id: 13, group: "organic", label: "Turing",  zh: "圖靈迷宮", ribRole: "Stripe", perforationFriendly: true },
  14: { id: 14, group: "organic", label: "Stipple", zh: "隨機圓點", ribRole: "Dot R",  perforationFriendly: true },
  15: { id: 15, group: "organic", label: "Crackle", zh: "陶瓷開片", ribRole: "Crack",  perforationFriendly: true },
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

function replaceIndexedMesh(existing, positions, normals, indices, material, visible) {
  if (existing) {
    scene.remove(existing);
    existing.geometry.dispose();
  }
  if (positions.length === 0 || indices.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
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
    sliceLinesA = new THREE.LineSegments(geoA, matLineA);
    sliceLinesA.visible = toggleSlices.checked;
    scene.add(sliceLinesA);
  }
  if (segB.length > 0) {
    const geoB = new THREE.BufferGeometry();
    geoB.setAttribute("position", new THREE.BufferAttribute(segB, 3));
    sliceLinesB = new THREE.LineSegments(geoB, matLineB);
    sliceLinesB.visible = toggleSlices.checked;
    scene.add(sliceLinesB);
  }
}

function applyLayerVisibility() {
  const clayOn = toggleClay.checked;
  if (clayProxyMesh) clayProxyMesh.visible = clayOn;
  if (beadMeshA) beadMeshA.visible = !clayOn && toggleBeads.checked;
  if (beadMeshB) beadMeshB.visible = !clayOn && toggleBeads.checked;
  if (sliceLinesA) sliceLinesA.visible = toggleSlices.checked;
  if (sliceLinesB) sliceLinesB.visible = toggleSlices.checked;
  if (baseMeshObject) baseMeshObject.visible = toggleMesh.checked;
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
    overhangBadge.textContent = `SAFE ≤ ${safeDepth.toFixed(2)} mm (60% of ${nozzle.toFixed(1)}mm nozzle)`;
    overhangBadge.className = "safety-badge status-ok";
  } else {
    overhangBadge.textContent = `OVERHANG RISK > ${safeDepth.toFixed(2)} mm (${Math.round((depth / nozzle) * 100)}% nozzle)`;
    overhangBadge.className = "safety-badge status-warn";
  }

  const layerH = parseFloat(layerHeightSlider.value);
  const safeLayerH = nozzle * 0.8;
  layerHeightValue.textContent = layerH.toFixed(2);
  if (layerH <= safeLayerH + 1e-4) {
    layerHeightBadge.textContent = `SAFE ≤ ${safeLayerH.toFixed(2)} mm (80% of ${nozzle.toFixed(1)}mm nozzle)`;
    layerHeightBadge.className = "safety-badge status-ok";
  } else {
    layerHeightBadge.textContent = `DELAMINATION RISK > ${safeLayerH.toFixed(2)} mm (${Math.round((layerH / nozzle) * 100)}% nozzle)`;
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
    repeatLockHint.textContent = "(INT LOCK)";
  } else {
    repeatXSlider.step = "0.5";
    repeatXValue.textContent = parseFloat(repeatXSlider.value).toFixed(1);
    repeatLockHint.textContent = "(FREE)";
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

function renderPrintTelemetry(tel) {
  if (!tel) return;
  const totalGrams = (tel.tool_a_grams || 0) + (tel.tool_b_grams || 0);
  const totalMeters = (tel.tool_a_meters || 0) + (tel.tool_b_meters || 0);

  if (telTimeEl) {
    telTimeEl.textContent = tel.total_time_sec > 0 ? formatDurationSec(tel.total_time_sec) : "—";
  }
  if (telFilamentEl) {
    telFilamentEl.textContent =
      totalGrams > 0.01 ? `${totalGrams.toFixed(1)} g / ${totalMeters.toFixed(2)} m` : "—";
  }
  if (telSplitEl) {
    telSplitEl.textContent =
      totalGrams > 0.01
        ? `A:${tel.tool_a_grams.toFixed(1)}g (${tel.tool_a_meters.toFixed(1)}m) · B:${tel.tool_b_grams.toFixed(1)}g (${tel.tool_b_meters.toFixed(1)}m)`
        : "—";
  }
  if (telSwapsEl) {
    telSwapsEl.textContent = tel.total_time_sec > 0 ? `${tel.toolchange_count} swaps` : "—";
  }

  const fits = Boolean(tel.fits_build_volume);
  if (volumeStatusEl) {
    volumeStatusEl.textContent = tel.out_of_bounds_msg || (fits ? "OK" : "OUT OF BOUNDS");
    volumeStatusEl.className = fits ? "value status-ok" : "value status-err";
  }
  if (viewportDimsHud) {
    viewportDimsHud.classList.toggle("is-exceeded", !fits);
  }
  if (viewportOobBanner) {
    if (!fits) {
      viewportOobBanner.textContent = tel.out_of_bounds_msg || "OUT OF BOUNDS";
      viewportOobBanner.classList.remove("hidden");
    } else {
      viewportOobBanner.classList.add("hidden");
    }
  }
  studioStage.setOutOfBounds(!fits);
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
  const [bx, by, bz] = summary.bounds_mm;
  latestBoundsMm = [bx, by, bz];
  const dimsStr = `${bx.toFixed(1)} × ${by.toFixed(1)} × ${bz.toFixed(1)} mm`;
  modelBoundsEl.textContent = dimsStr;
  if (viewportDimsText) viewportDimsText.textContent = dimsStr;
  if (viewportDimsHud) viewportDimsHud.classList.toggle("is-exceeded", Boolean(summary.exceeds_build_volume));
  if (activeModelKind === "gcode") {
    sliceLayersEl.textContent = `${summary.layer_count} (${(summary.ir_segment_count || 0).toLocaleString()} segs)`;
  } else {
    sliceLayersEl.textContent = `${summary.layer_count} (${summary.contour_count} loops)`;
  }
  litController.setModelHeight(bz);
  const totalSolidTris = summary.solid_triangles_a + summary.solid_triangles_b;
  solidTrisEl.textContent = `${totalSolidTris.toLocaleString()} (A:${summary.solid_triangles_a.toLocaleString()} / B:${summary.solid_triangles_b.toLocaleString()})`;
  studioStage.setModelTriangleCount(totalSolidTris);

  if (summary.exceeds_build_volume) {
    volumeStatusEl.textContent = "EXCEEDS X2D";
    volumeStatusEl.className = "value status-err";
  } else {
    volumeStatusEl.textContent = "OK";
    volumeStatusEl.className = "value status-ok";
  }
  refreshPrintTelemetry();

  if (perfEnableToggle.checked && activeModelKind !== "gcode") {
    bridgeBadge.classList.remove("hidden");
    const gap = summary.max_bridge_span_mm || 0;
    if (gap <= 12.0) {
      bridgeBadge.textContent = `BRIDGE OK: max ${gap.toFixed(1)} mm ≤ 12.0 mm`;
      bridgeBadge.className = "safety-badge status-ok";
    } else {
      bridgeBadge.textContent = `BRIDGE RISK: max ${gap.toFixed(1)} mm > 12.0 mm`;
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
      macroOverhangBadge.textContent = `MACRO OVERHANG SAFE: ${deg.toFixed(1)}° ≤ 45°`;
      macroOverhangBadge.className = "safety-badge status-ok";
      macroTurboBtn.classList.add("hidden");
    } else if (lvl === 1) {
      macroOverhangBadge.textContent = `MACRO OVERHANG CAUTION: ${deg.toFixed(1)}° (建議降層高/開強風扇)`;
      macroOverhangBadge.className = "safety-badge status-warn";
      macroTurboBtn.classList.remove("hidden");
    } else {
      macroOverhangBadge.textContent = `MACRO OVERHANG DANGER: ${deg.toFixed(1)}° > 58° (請縮小 Amp 或增 Fade)`;
      macroOverhangBadge.className = "safety-badge status-err";
      macroTurboBtn.classList.remove("hidden");
    }
    updateMacroTurboBtnLabel();
  } else {
    macroOverhangBadge.classList.add("hidden");
    macroTurboBtn.classList.add("hidden");
  }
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

function updateBrushCounter() {
  const count = engine ? engine.brush_stamp_count() : 0;
  brushClearBtn.textContent = `Clear (${count})`;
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
  wasmStatusEl.textContent = fatalWasm ? "ERROR (請重新整理)" : "ERROR";
  wasmStatusEl.className = "value status-err";
  if (macroOverhangBadge && !macroOverhangBadge.classList.contains("hidden")) {
    macroOverhangBadge.textContent = "ENGINE ERROR — 請重新整理頁面";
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
  beadMeshA = replaceIndexedMesh(
    beadMeshA,
    engine.get_solid_positions_a(),
    engine.get_solid_normals_a(),
    engine.get_solid_indices_a(),
    beadMaterialA,
    !toggleClay.checked && toggleBeads.checked
  );
  beadMeshB = replaceIndexedMesh(
    beadMeshB,
    engine.get_solid_positions_b(),
    engine.get_solid_normals_b(),
    engine.get_solid_indices_b(),
    beadMaterialB,
    !toggleClay.checked && toggleBeads.checked
  );
  updateClayProxyVisual();

  if (toggleSlices.checked) {
    updateSliceVisuals(engine.get_slice_segments_a(), engine.get_slice_segments_b());
  } else {
    updateSliceVisuals(new Float32Array(0), new Float32Array(0));
  }

  fullMeshDirty = false;
  updateTelemetry(summary);
  updateBrushCounter();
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

  weaveFreqValue.textContent = String(freq);
  weaveAmpValue.textContent = ampMm.toFixed(1);
  weaveCrestFlowVal.textContent = crestFlow.toFixed(2);
  weaveValleyFlowVal.textContent = valleyFlow.toFixed(2);
  weaveZAmpValue.textContent = zAmpMm.toFixed(2);
  weaveDroopValue.textContent = droopStrength.toFixed(2);

  if (enabled) {
    weaveZBadge.classList.remove("hidden");
    if (zAmpMm <= 1.0 + 1e-4) {
      weaveZBadge.textContent = `X2D CLEARANCE OK ≤ 1.00 mm (${zAmpMm.toFixed(2)} mm)`;
      weaveZBadge.className = "safety-badge status-ok";
    } else {
      weaveZBadge.textContent = `X2D COLLISION RISK > 1.00 mm (${zAmpMm.toFixed(2)} / 1.50 mm max)`;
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
    0.6,
    zAmpMm,
    droopEnabled,
    droopStrength
  );
}

function isMacroShapeActive() {
  const cross = parseInt(macroCrossSelect.value, 10);
  const gTwist = Math.abs(parseFloat(macroGlobalTwistSlider.value));
  const fam = parseInt(macroFamilySelect.value, 10);
  const amp = Math.abs(parseFloat(macroAmpSlider.value));
  return cross !== 0 || gTwist > 1e-3 || (fam !== 0 && amp > 1e-3);
}

function syncMacroCrossVisibility() {
  const cross = parseInt(macroCrossSelect.value, 10);
  macroSquareWrap.classList.toggle("hidden", cross !== 1);
  macroPolyWrap.classList.toggle("hidden", cross !== 2);
}

function renderMacroVariationButtons(familyId) {
  const presets = MACRO_FAMILY_VARIATIONS[familyId] || [];
  macroVariationsRow.innerHTML = "";
  if (presets.length === 0) {
    macroVariationsRow.classList.add("hidden");
    return;
  }
  macroVariationsRow.classList.remove("hidden");
  for (const p of presets) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mini-btn";
    btn.textContent = p.label;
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
      appendLog(`Macro Variation: ${p.label}`);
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
  const globalTwist = parseFloat(macroGlobalTwistSlider.value);
  const familyMode = parseInt(macroFamilySelect.value, 10);
  const ampMm = parseFloat(macroAmpSlider.value);
  const freqX = parseInt(macroFreqXSlider.value, 10);
  const freqZ = parseFloat(macroFreqZSlider.value);
  const sharpness = parseFloat(macroSharpSlider.value);
  const famTwist = parseFloat(macroFamTwistSlider.value);
  const baseFade = parseFloat(macroBaseFadeSlider.value);
  const rimFade = parseFloat(macroRimFadeSlider.value);

  macroSquarenessValue.textContent = squareness.toFixed(1);
  macroSidesValue.textContent = String(sides);
  macroRoundingValue.textContent = rounding.toFixed(2);
  macroGlobalTwistValue.textContent = globalTwist.toFixed(2);
  macroAmpValue.textContent = ampMm.toFixed(1);
  macroFreqXValue.textContent = String(freqX);
  macroFreqZValue.textContent = String(Math.round(freqZ));
  macroSharpValue.textContent = sharpness.toFixed(1);
  macroFamTwistValue.textContent = famTwist.toFixed(2);
  macroBaseFadeValue.textContent = `${Math.round(baseFade)}mm`;
  macroRimFadeValue.textContent = `${Math.round(rimFade)}mm`;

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
}

function runHalftoneAndSolidify() {
  if (!engine || activeModelKind === "gcode") return;
  updateSafetyGuards();
  syncRepeatXStep();
  syncMacroShapeParamsToWasm();
  syncSculptParamsToWasm();
  syncPerforationParamsToWasm();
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
    texRibLabel.textContent = meta ? meta.ribRole : "Rib";
  }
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

renderer.domElement.addEventListener("pointerdown", (evt) => {
  if (activeBrushMode < 0 || evt.button !== 0) return;
  const hit = raycastClayProxy(evt);
  if (!hit) return;
  isBrushing = true;
  currentStrokeCount = 0;
  lastStampPos = null;
  controls.enabled = false;
  stampBrushAt(hit);
});

renderer.domElement.addEventListener("pointermove", (evt) => {
  if (activeBrushMode < 0) {
    brushCursor.visible = false;
    return;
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

window.addEventListener("pointerup", () => {
  if (!isBrushing) return;
  isBrushing = false;
  controls.enabled = true;
  lastStampPos = null;
  if (currentStrokeCount > 0) {
    strokeHistory.push(currentStrokeCount);
    appendLog(`Clay brush stroke (+${currentStrokeCount} stamps) — 切回 Orbit 套用至雙色成品`);
    currentStrokeCount = 0;
  }
});

// --- File Handlers & Dual-Track Exporters ---
function loadStlFromBytes(fileName, bytes) {
  if (!engine) return;
  const t0 = performance.now();
  const summary = engine.load_stl(fileName, bytes);
  activeModelKind = "stl";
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
    macroTurboBtn.textContent = `✓ 已啟用 X2D 強風扇（P1 ${coolP1Slider.value}% / P2 ${coolP2Slider.value}% / 降速 ${coolSlowdownSlider.value}%）`;
  } else {
    macroTurboBtn.textContent = "一鍵開啟 X2D 強風扇（P1 100%＋P2 90%＋懸垂降速）";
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
    const tel = engine.set_print_quality_config(preset, speed, accel, 300.0, primeTail, postSwap, 12.0);
    renderPrintTelemetry(tel);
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

document.querySelectorAll("[data-brush]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeBrushMode = parseInt(btn.dataset.brush, 10);
    document.querySelectorAll("[data-brush]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    const modeLabels = {
      "-1": "Orbit 模式：已自動還原雙色半色調成品預覽（左鍵旋轉視角）",
      "0": "Push 筆刷（黏土實體 60fps）：左鍵拖曳外推，切回 Orbit 套用雙色紋理",
      "1": "Pull 筆刷（黏土實體 60fps）：左鍵拖曳內凹塑形，切回 Orbit 套用雙色紋理",
      "2": "Widen 筆刷（黏土實體 60fps）：左鍵塗抹加寬線寬（綠色熱區標示）",
      "3": "Smooth 筆刷（黏土實體 60fps）：左鍵塗抹將局部雕塑回復平滑",
    };
    brushHint.textContent = modeLabels[String(activeBrushMode)] || "";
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
      if (fullMeshDirty) runHalftoneAndSolidify();
    }
  });
});

brushRadiusSlider.addEventListener("input", () => {
  brushRadiusValue.textContent = brushRadiusSlider.value;
});
brushStrengthSlider.addEventListener("input", () => {
  brushStrengthValue.textContent = parseFloat(brushStrengthSlider.value).toFixed(1);
});

brushUndoBtn.addEventListener("click", () => {
  if (!engine || strokeHistory.length === 0) return;
  const lastCount = strokeHistory.pop();
  engine.undo_brush_stamps(lastCount);
  fullMeshDirty = true;
  appendLog(`Undid brush stroke (-${lastCount} stamps)`);
  if (toggleClay.checked) {
    updateClayProxyVisual();
    updateBrushCounter();
  } else {
    runHalftoneAndSolidify();
  }
});

brushClearBtn.addEventListener("click", () => {
  if (!engine) return;
  strokeHistory.length = 0;
  engine.clear_brush_stamps();
  fullMeshDirty = true;
  appendLog("Cleared all brush strokes");
  if (toggleClay.checked) {
    updateClayProxyVisual();
    updateBrushCounter();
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

// Phase 8.1 Dual-Color Weave / Knit (Toolpath IR) Listeners
[weaveEnableToggle, weavePatternSelect, weaveDroopToggle].forEach((el) =>
  el.addEventListener("change", () => {
    if (toggleClay.checked) {
      toggleClay.checked = false;
      applyLayerVisibility();
    }
    if (weaveEnableToggle.checked) runHalftoneAndSolidify();
    else {
      syncWeaveParamsToWasm();
      runHalftoneAndSolidify();
    }
  })
);
[
  weaveFreqSlider,
  weaveAmpSlider,
  weaveCrestFlow,
  weaveValleyFlow,
  weaveZAmpSlider,
  weaveDroopSlider,
].forEach((el) =>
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
  })
);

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
].forEach((el) => el.addEventListener("input", schedulePipelineUpdate));

macroResetBtn.addEventListener("click", () => {
  macroCrossSelect.value = "0";
  macroSquarenessSlider.value = "6.0";
  macroSidesSlider.value = "6";
  macroRoundingSlider.value = "0.35";
  macroGlobalTwistSlider.value = "0.00";
  macroFamilySelect.value = "0";
  macroAmpSlider.value = "0.0";
  macroFreqXSlider.value = "12";
  macroFreqZSlider.value = "5";
  macroSharpSlider.value = "1.2";
  macroFamTwistSlider.value = "0.00";
  macroBaseFadeSlider.value = "6";
  macroRimFadeSlider.value = "4";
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
});
colorBPicker.addEventListener("input", () => {
  beadMaterialB.color.set(colorBPicker.value);
  matLineB.color.set(colorBPicker.value);
});

toggleClay.addEventListener("change", () => {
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

// Phase 8.8 Print Quality Preset & Swap Stabilization Wiring
if (qualityPresetSelect) {
  qualityPresetSelect.addEventListener("change", () => {
    const isFine = parseInt(qualityPresetSelect.value, 10) === 1;
    qualitySpeedSlider.value = isFine ? "35" : "80";
    qualityAccelSlider.value = isFine ? "2500" : "5000";
    syncPrintQualityToWasm();
    appendLog(
      isFine
        ? "Speed Preset: Lampshade Fine (35 mm/s, M204 P2500, Travel 300 mm/s)"
        : "Speed Preset: Standard (80 mm/s, M204 P5000, Travel 300 mm/s)"
    );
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
  appendLog("Overhang Guard -> 已一鍵啟用 X2D 強風扇 (P1 100% / P2 90% / 懸垂降速 70%)");
});

function syncFilamentMaterialsToWasm() {
  if (!engine || wasmPoisoned || typeof engine.set_filament_materials !== "function") return;
  try {
    const tel = engine.set_filament_materials(finishASelect.value, finishBSelect.value);
    renderPrintTelemetry(tel);
  } catch (err) {
    appendLog(`Material density sync error: ${err}`);
  }
}

function syncFilamentFinishesFromUi() {
  applyFilamentFinish(beadMaterialA, finishASelect.value);
  applyFilamentFinish(beadMaterialB, finishBSelect.value);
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
finishASelect.addEventListener("change", () => {
  const lbl = applyFilamentFinish(beadMaterialA, finishASelect.value);
  syncFilamentMaterialsToWasm();
  appendLog(`Color A Finish: ${lbl}`);
});
finishBSelect.addEventListener("change", () => {
  const lbl = applyFilamentFinish(beadMaterialB, finishBSelect.value);
  syncFilamentMaterialsToWasm();
  appendLog(`Color B Finish: ${lbl}`);
});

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
  syncStudioStageFromUi();
}

litModeToggle.addEventListener("change", () => {
  syncLitModeFromUi();
  appendLog(litModeToggle.checked ? "Lit Mode ON (Darkroom Lamp Preview)" : "Lit Mode OFF (Studio Stage)");
});
[litTempSlider, litIntensitySlider, litZSlider, litTransASlider, litTransBSlider].forEach((el) =>
  el.addEventListener("input", syncLitModeFromUi)
);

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

function animate() {
  requestAnimationFrame(animate);
  if (!turntableRecorder.isRecording()) {
    controls.update();
    renderer.render(scene, camera);
  }
}
animate();

// --- Bootstrap WASM ---
async function bootstrap() {
  try {
    appendLog("Initializing WASM engine...");
    await initWasm({
      module_or_path: new URL(
        "./pkg/halftone_sculpt_studio_bg.wasm?v=phase8_8",
        import.meta.url
      ),
    });

    const info = get_engine_info();
    wasmStatusEl.textContent = `READY v${info.version}`;
    wasmStatusEl.className = "value status-ok";
    addBuildVolume(...info.build_volume_mm);

    engine = new StudioEngine();
    profileEditor = new ProfileEditor(
      document.getElementById("profile-canvas"),
      scheduleVesselUpdate
    );
    initGcodeTemplates();
    engine.set_procedural_texture(0, 4, 42, 0.16);
    renderEngineTextureThumbnail();
    syncRepeatXStep();
    updateSafetyGuards();
    renderMacroVariationButtons(0);
    syncMacroShapeParamsToWasm();
    syncWeaveParamsToWasm();
    syncCoolingConfigToWasm();
    syncPrintQualityToWasm();
    syncFilamentFinishesFromUi();
    syncLitModeFromUi();

    appendLog(`Phase 8.8 Lampshade Fine + Internal Prime Tail ready (${info.printer_model})`);
    rebuildVesselFromEditor(profileEditor.getFlatControlPoints());
  } catch (err) {
    wasmStatusEl.textContent = "ERROR";
    wasmStatusEl.className = "value status-err";
    appendLog(`Bootstrap failed: ${err}`);
    console.error(err);
  }
}

bootstrap();
