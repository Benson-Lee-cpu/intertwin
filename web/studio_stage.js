import * as THREE from "three";
import { kelvinToColor } from "./lit_mode.js?v=phase8_9_cal1";

export const FILAMENT_FINISHES = {
  matte_pla: {
    label: "Matte PLA",
    roughness: 0.82,
    metalness: 0.0,
    clearcoat: 0.0,
    clearcoatRoughness: 0.9,
    sheen: 0.24,
    sheenRoughness: 0.85,
    ior: 1.46,
    reflectivity: 0.25,
    opacity: 1.0,
    transparent: false,
  },
  silk_pla: {
    label: "Silk PLA",
    roughness: 0.22,
    metalness: 0.36,
    clearcoat: 0.58,
    clearcoatRoughness: 0.18,
    sheen: 0.72,
    sheenRoughness: 0.26,
    ior: 1.52,
    reflectivity: 0.85,
    opacity: 1.0,
    transparent: false,
  },
  pla_cf: {
    label: "PLA-CF",
    roughness: 0.70,
    metalness: 0.14,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
    sheen: 0.18,
    sheenRoughness: 0.72,
    ior: 1.48,
    reflectivity: 0.35,
    opacity: 1.0,
    transparent: false,
  },
  pla_wood: {
    label: "PLA Wood",
    roughness: 0.90,
    metalness: 0.0,
    clearcoat: 0.0,
    clearcoatRoughness: 0.95,
    sheen: 0.14,
    sheenRoughness: 0.92,
    ior: 1.44,
    reflectivity: 0.18,
    opacity: 1.0,
    transparent: false,
  },
  translucent_petg: {
    label: "Translucent PETG",
    roughness: 0.12,
    metalness: 0.02,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    sheen: 0.40,
    sheenRoughness: 0.20,
    ior: 1.54,
    reflectivity: 0.92,
    opacity: 0.90,
    transparent: true,
  },
  pa6_cf: {
    label: "PA6-CF",
    roughness: 0.64,
    metalness: 0.18,
    clearcoat: 0.10,
    clearcoatRoughness: 0.60,
    sheen: 0.20,
    sheenRoughness: 0.68,
    ior: 1.50,
    reflectivity: 0.38,
    opacity: 1.0,
    transparent: false,
  },
};

/**
 * [UI-REDESIGN METADATA] Infinite Radial-Gradient Cyclorama Stage Presets.
 * Seamless infinite backdrop + transparent ShadowMaterial floor (zero visible box edges).
 */
export const STAGE_PRESETS = {
  cyclorama: {
    label: "Gallery Dark",
    bgHex: "#23262d",
    shadowDefault: true,
    hemiSky: 0xdce6f5,
    hemiGround: 0x1a1e26,
    hemiInt: 0.56,
    keyInt: 1.42,
    fillColor: 0x9ec5e8,
    fillInt: 0.48,
    rimColor: 0xffffff,
    rimInt: 0.58,
    exposure: 1.08,
    defaultHour: 13.5,
  },
  gallery_light: {
    label: "Gallery Warm",
    bgHex: "#ece9e2",
    shadowDefault: true,
    hemiSky: 0xffffff,
    hemiGround: 0xd4cfc6,
    hemiInt: 0.82,
    keyInt: 1.42,
    fillColor: 0xf4f0e8,
    fillInt: 0.54,
    rimColor: 0xffffff,
    rimInt: 0.34,
    exposure: 1.02,
    defaultHour: 13.0,
  },
  nordic_mist: {
    label: "Nordic Mist",
    bgHex: "#d6e0e8",
    shadowDefault: true,
    hemiSky: 0xe6f0fa,
    hemiGround: 0xbec7d0,
    hemiInt: 0.78,
    keyInt: 1.44,
    fillColor: 0xc2d8ee,
    fillInt: 0.50,
    rimColor: 0xfff5e4,
    rimInt: 0.38,
    exposure: 1.04,
    defaultHour: 9.5,
  },
  studio_grid: {
    label: "Studio Grid",
    bgHex: "#14171c",
    shadowDefault: false,
    hemiSky: 0xdce6f5,
    hemiGround: 0x262c36,
    hemiInt: 0.58,
    keyInt: 1.28,
    fillColor: 0x9ec5e8,
    fillInt: 0.55,
    rimColor: 0xffffff,
    rimInt: 0.45,
    exposure: 1.08,
    defaultHour: 11.5,
  },
};

export function applyFilamentFinish(material, finishKey) {
  const preset = FILAMENT_FINISHES[finishKey] || FILAMENT_FINISHES.matte_pla;
  const transparentChanged = material.transparent !== preset.transparent;
  material.roughness = preset.roughness;
  material.metalness = preset.metalness;
  material.clearcoat = preset.clearcoat;
  material.clearcoatRoughness = preset.clearcoatRoughness;
  material.sheen = preset.sheen;
  material.sheenRoughness = preset.sheenRoughness;
  material.ior = preset.ior;
  material.reflectivity = preset.reflectivity;
  material.opacity = preset.opacity;
  material.transparent = preset.transparent;
  material.depthWrite = true;
  if (transparentChanged) {
    material.needsUpdate = true;
  }
  return preset.label;
}

export function formatHourLabel(hourFloat) {
  const clamped = Math.min(22, Math.max(6, hourFloat));
  const h = Math.floor(clamped);
  const m = Math.round((clamped - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseHexRgb(hex) {
  const clean = String(hex || "#23262d").trim().replace(/^#/, "");
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [35, 38, 45];
}

function perceptualLuminance([r, g, b]) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0;
}

/**
 * Infinite Radial-Gradient Cyclorama Stage Controller.
 * Renders a band-free dithered radial gradient backdrop (live-editable via color picker)
 * paired with a completely seamless `ShadowMaterial` contact-shadow floor.
 */
export class StudioStageController {
  constructor({ scene, renderer, controls, studioLights, getBuildHelpers }) {
    this.scene = scene;
    this.renderer = renderer;
    this.controls = controls || null;
    this.studioLights = studioLights;
    this.getBuildHelpers = getBuildHelpers;

    this.stageKey = "gallery_light";
    this.backdropHex = STAGE_PRESETS.gallery_light.bgHex;
    this.timeHour = STAGE_PRESETS.gallery_light.defaultHour;
    this.tableVisible = true;
    this.litEnabled = false;
    this.brushModeActive = false;
    this.showBuildBox = false;
    this.isOutOfBounds = false;
    this.shadowRes = 1024;
    this._lastDrawnBgKey = "";

    // Configure soft contact shadow mapping on keyLight
    const { keyLight } = this.studioLights;
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(this.shadowRes, this.shadowRes);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 880;
    const d = 175;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.04;

    // Offscreen 2D canvas for live radial-gradient cyclorama backdrop (reused in-place)
    this.bgCanvas = document.createElement("canvas");
    this.bgCanvas.width = 512;
    this.bgCanvas.height = 512;
    this.bgCtx = this.bgCanvas.getContext("2d");
    this.bgTexture = new THREE.CanvasTexture(this.bgCanvas);
    this.bgTexture.colorSpace = THREE.SRGBColorSpace;
    this.bgTexture.minFilter = THREE.LinearFilter;
    this.bgTexture.magFilter = THREE.LinearFilter;

    // Infinite seamless shadow-catching floor plane (100% transparent outside the shadow)
    const floorGeo = new THREE.CircleGeometry(950, 72);
    this.shadowFloorMat = new THREE.ShadowMaterial({
      color: 0x000000,
      opacity: 0.42,
      transparent: true,
      depthWrite: false,
    });
    this.shadowFloorMesh = new THREE.Mesh(floorGeo, this.shadowFloorMat);
    this.shadowFloorMesh.position.set(0, 0, -0.04);
    this.shadowFloorMesh.receiveShadow = true;
    this.shadowFloorMesh.castShadow = false;
    this.scene.add(this.shadowFloorMesh);

    // Lightweight Lit Mode Cylindrical Transmittance Projection Receivers (Table + Curved Gallery Wall)
    const initRgba = new Uint8Array(256 * 128 * 4).fill(255);
    this.transTexture = new THREE.DataTexture(initRgba, 256, 128, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.transTexture.wrapS = THREE.RepeatWrapping;
    this.transTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.transTexture.generateMipmaps = true;
    this.transTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.transTexture.magFilter = THREE.LinearFilter;
    this.transTexture.colorSpace = THREE.SRGBColorSpace;
    this.transTexture.needsUpdate = true;

    this.projEnabled = true;
    this.projUniforms = {
      uTransMap: { value: this.transTexture },
      uProjEnabled: { value: 0.0 },
      uLightPos: { value: new THREE.Vector3(0, 0, 75) },
      uLightColor: { value: kelvinToColor(2700) },
      uLightIntensity: { value: 1.8 },
      uProjIntensity: { value: 1.0 },
      uBeamSoftness: { value: 1.925 },
      uCylMinZ: { value: 0.0 },
      uCylMaxZ: { value: 168.0 },
      uCylRadius: { value: 45.0 },
      uBottomMode: { value: 0.0 },
      uBottomHoleR: { value: 0.0 },
      uCylCompatible: { value: 1.0 },
    };

    const tableProjMat = this._createProjectionMaterial(false);
    const wallProjMat = this._createProjectionMaterial(true);

    this.projTableMesh = new THREE.Mesh(new THREE.CircleGeometry(460, 64), tableProjMat);
    this.projTableMesh.position.set(0, 0, -0.02);
    this.projTableMesh.visible = false;
    this.projTableMesh.renderOrder = 2;
    this.scene.add(this.projTableMesh);

    const wallGeo = new THREE.CylinderGeometry(340, 340, 560, 64, 1, true);
    wallGeo.rotateX(Math.PI / 2);
    this.projWallMesh = new THREE.Mesh(wallGeo, wallProjMat);
    this.projWallMesh.position.set(0, 0, 280);
    this.projWallMesh.visible = false;
    this.projWallMesh.renderOrder = 2;
    this.scene.add(this.projWallMesh);

    this.redrawRadialBackdrop(this.backdropHex, false);
  }

  _createProjectionMaterial(isWall) {
    const shared = this.projUniforms;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x000000,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: isWall ? THREE.BackSide : THREE.FrontSide,
    });
    const isWallUniform = { value: isWall ? 1.0 : 0.0 };

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, { uIsWall: isWallUniform });

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vProjWorldPos;
          varying vec3 vProjWorldNormal;`
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          vProjWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vProjWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D uTransMap;
          uniform float uProjEnabled;
          uniform vec3 uLightPos;
          uniform vec3 uLightColor;
          uniform float uLightIntensity;
          uniform float uProjIntensity;
          uniform float uBeamSoftness;
          uniform float uCylMinZ;
          uniform float uCylMaxZ;
          uniform float uCylRadius;
          uniform float uBottomMode;
          uniform float uBottomHoleR;
          uniform float uCylCompatible;
          uniform float uIsWall;
          varying vec3 vProjWorldPos;
          varying vec3 vProjWorldNormal;`
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          if (uProjEnabled > 0.5 && uProjIntensity > 0.001) {
            vec3 toSurf = vProjWorldPos - uLightPos;
            float dist = length(toSurf);
            vec3 dir = toSurf / max(dist, 0.001);
            vec3 nWorld = normalize(vProjWorldNormal) * (uIsWall > 0.5 ? -1.0 : 1.0);
            float ndotl = clamp(dot(nWorld, -dir), 0.0, 1.0);
            float atten = 1.0 / (1.0 + 0.000016 * dist * dist);

            vec3 trans = vec3(0.0);
            if (uCylCompatible < 0.5) {
              trans = vec3(0.32);
            } else {
              float rXY = length(dir.xy);
              bool hitBottom = false;
              if (dir.z < -0.0001 && vProjWorldPos.z <= uCylMinZ + 0.5) {
                float tBot = (uCylMinZ - uLightPos.z) / dir.z;
                float rBotHit = tBot * rXY;
                if (tBot > 0.0 && rBotHit <= uCylRadius) {
                  hitBottom = true;
                  if (uBottomMode < 0.5) {
                    trans = vec3(1.0);
                  } else if (uBottomMode < 1.5) {
                    trans = vec3(0.0);
                  } else {
                    float holeMask = 1.0 - smoothstep(max(0.5, uBottomHoleR - 2.0), uBottomHoleR + 1.5, rBotHit);
                    trans = vec3(holeMask);
                  }
                }
              }

              if (!hitBottom) {
                float tCyl = uCylRadius / max(rXY, 0.0001);
                float zHit = uLightPos.z + dir.z * tCyl;
                if (zHit > uCylMaxZ) {
                  float topSoft = smoothstep(uCylMaxZ, uCylMaxZ + 8.0, zHit);
                  trans = vec3(mix(0.55, 0.92, topSoft));
                } else if (zHit < uCylMinZ) {
                  trans = uBottomMode < 0.5 ? vec3(0.65) : vec3(0.0);
                } else {
                  float theta = mod(atan(dir.y, dir.x), 6.2831853);
                  float u = theta / 6.2831853;
                  float v = clamp((zHit - uCylMinZ) / max(uCylMaxZ - uCylMinZ, 1.0), 0.0, 1.0);
                  trans = textureLod(uTransMap, vec2(u, v), uBeamSoftness).rgb;
                }
              }
            }

            float vignette = uIsWall > 0.5
              ? smoothstep(0.0, 32.0, vProjWorldPos.z) * (1.0 - smoothstep(420.0, 555.0, vProjWorldPos.z))
              : 1.0 - smoothstep(240.0, 455.0, length(vProjWorldPos.xy));

            vec3 projRadiance = uLightColor * trans * atten * (0.28 + 0.72 * ndotl)
              * uLightIntensity * uProjIntensity * vignette * 0.72;
            totalEmissiveRadiance += projRadiance;
          }`
        );
    };

    mat.customProgramCacheKey = () => (isWall ? "halftone-lit-proj-wall-v1" : "halftone-lit-proj-table-v1");
    return mat;
  }

  updateTransmittanceMap(rgbaBytes, meta) {
    if (rgbaBytes && rgbaBytes.length === 256 * 128 * 4) {
      this.transTexture.image.data.set(rgbaBytes);
      this.transTexture.needsUpdate = true;
    }
    if (meta) {
      this.projUniforms.uCylMinZ.value = Number(meta.min_z_mm) || 0.0;
      this.projUniforms.uCylMaxZ.value = Math.max(10.0, Number(meta.max_z_mm) || 168.0);
      this.projUniforms.uCylRadius.value = Math.max(4.0, Number(meta.effective_radius_mm) || 45.0);
      this.projUniforms.uBottomMode.value = Number(meta.bottom_mode) || 0.0;
      this.projUniforms.uBottomHoleR.value = Number(meta.bottom_hole_radius_mm) || 0.0;
      this.projUniforms.uCylCompatible.value = meta.is_cylindrical_compatible ? 1.0 : 0.0;
    }
  }

  updateProjectionParams({ projEnabled, colorTempK, intensity, lightPosZ, beamSoftnessPct, projIntensityPct }) {
    if (typeof projEnabled === "boolean") this.projEnabled = projEnabled;
    if (typeof colorTempK === "number") this.projUniforms.uLightColor.value.copy(kelvinToColor(colorTempK));
    if (typeof intensity === "number") this.projUniforms.uLightIntensity.value = intensity;
    if (typeof lightPosZ === "number") this.projUniforms.uLightPos.value.set(0, 0, lightPosZ);
    if (typeof beamSoftnessPct === "number") {
      this.projUniforms.uBeamSoftness.value = (Math.min(100, Math.max(0, beamSoftnessPct)) / 100) * 5.5;
    }
    if (typeof projIntensityPct === "number") {
      this.projUniforms.uProjIntensity.value = Math.min(200, Math.max(0, projIntensityPct)) / 100;
    }
    this._syncProjectionVisibility();
  }

  _syncProjectionVisibility() {
    const active = this.litEnabled && this.projEnabled && this.stageKey !== "studio_grid";
    this.projUniforms.uProjEnabled.value = active ? 1.0 : 0.0;
    if (this.projTableMesh) this.projTableMesh.visible = active;
    if (this.projWallMesh) this.projWallMesh.visible = active;
  }

  /** Redraws the radial gradient backdrop with subtle dithering to eliminate 8-bit banding. */
  redrawRadialBackdrop(baseHex, litDark) {
    const key = `${baseHex}|${litDark ? 1 : 0}`;
    if (key === this._lastDrawnBgKey) return;
    this._lastDrawnBgKey = key;

    const w = this.bgCanvas.width;
    const h = this.bgCanvas.height;
    const ctx = this.bgCtx;

    const rgb = litDark ? [18, 20, 26] : parseHexRgb(baseHex);
    const lum = perceptualLuminance(rgb);

    // Derive luminous studio center glow + smooth deeper corner vignette
    const centerLift = litDark ? 16 : lum < 0.45 ? 28 : 14;
    const edgeScale = litDark ? 0.35 : lum < 0.45 ? 0.52 : 0.84;

    const cr = clampByte(rgb[0] + centerLift);
    const cg = clampByte(rgb[1] + centerLift);
    const cb = clampByte(rgb[2] + centerLift);

    const er = clampByte(rgb[0] * edgeScale);
    const eg = clampByte(rgb[1] * edgeScale);
    const eb = clampByte(rgb[2] * edgeScale);

    // Subtle upward-shifted center (47% height) frames the tall vessel like a real studio sweep
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.47,
      w * 0.04,
      w * 0.5,
      h * 0.5,
      w * 0.68
    );
    grad.addColorStop(0.0, `rgb(${cr}, ${cg}, ${cb})`);
    grad.addColorStop(0.52, `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`);
    grad.addColorStop(1.0, `rgb(${er}, ${eg}, ${eb})`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle 1-LSB deterministic dither prevents dark-theme radial banding
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const d = ((seed >>> 24) / 255.0 - 0.5) * 2.2;
      data[i] = clampByte(data[i] + d);
      data[i + 1] = clampByte(data[i + 1] + d);
      data[i + 2] = clampByte(data[i + 2] + d);
    }
    ctx.putImageData(img, 0, 0);
    this.bgTexture.needsUpdate = true;
  }

  /** Clean public API for switching stage presets. */
  setStage(mode) {
    if (typeof mode === "string" && STAGE_PRESETS[mode]) {
      this.stageKey = mode;
      const preset = STAGE_PRESETS[mode];
      this.backdropHex = preset.bgHex;
      this.tableVisible = preset.shadowDefault;
      this.timeHour = preset.defaultHour;
      this.apply();
    }
  }

  /** Live-updates the infinite radial-gradient backdrop color (called on color picker `input`). */
  setBackdropColor(hex) {
    if (typeof hex === "string" && /^#?[0-9a-fA-F]{6}$/.test(hex.trim())) {
      this.backdropHex = hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
      this.apply();
    }
  }

  /** Unlocks orbit cleanly when sculpting with clay brushes. */
  setBrushModeActive(active) {
    const next = Boolean(active);
    if (this.brushModeActive === next) return;
    this.brushModeActive = next;
    this.apply();
  }

  /** Shows low-opacity red out-of-bounds wireframe box ONLY when model exceeds X2D volume. */
  setOutOfBounds(exceeded) {
    const next = Boolean(exceeded);
    if (this.isOutOfBounds === next) return;
    this.isOutOfBounds = next;
    this.apply();
  }

  /** Protects viewport FPS by dropping shadow map resolution on very dense weave meshes. */
  setModelTriangleCount(triCount) {
    const targetRes = triCount > 220_000 ? 512 : 1024;
    if (targetRes === this.shadowRes) return;
    this.shadowRes = targetRes;
    const { keyLight } = this.studioLights;
    keyLight.shadow.mapSize.set(targetRes, targetRes);
    if (keyLight.shadow.map) {
      keyLight.shadow.map.dispose();
      keyLight.shadow.map = null;
    }
  }

  isLightStage() {
    if (this.litEnabled) return false;
    return perceptualLuminance(parseHexRgb(this.backdropHex)) > 0.52;
  }

  getStageLabel() {
    const preset = STAGE_PRESETS[this.stageKey] || STAGE_PRESETS.cyclorama;
    return preset.label;
  }

  update({ stageKey, backdropHex, timeHour, tableVisible, litEnabled, showBuildBox }) {
    if (typeof stageKey === "string" && STAGE_PRESETS[stageKey]) {
      this.stageKey = stageKey;
    }
    if (typeof backdropHex === "string" && /^#?[0-9a-fA-F]{6}$/.test(backdropHex.trim())) {
      this.backdropHex = backdropHex.trim().startsWith("#")
        ? backdropHex.trim()
        : `#${backdropHex.trim()}`;
    }
    if (typeof timeHour === "number") {
      this.timeHour = Math.min(22, Math.max(6, timeHour));
    }
    if (typeof tableVisible === "boolean") {
      this.tableVisible = tableVisible;
    }
    if (typeof litEnabled === "boolean") {
      this.litEnabled = litEnabled;
    }
    if (typeof showBuildBox === "boolean") {
      this.showBuildBox = showBuildBox;
    }
    this.apply();
  }

  applyCameraConstraints() {
    if (!this.controls) return;
    const lockFloor =
      this.tableVisible && this.stageKey !== "studio_grid" && !this.brushModeActive;
    // Allow full 360° horizontal orbit; only keep camera above floor when contact shadow is active.
    this.controls.minAzimuthAngle = -Infinity;
    this.controls.maxAzimuthAngle = Infinity;
    this.controls.minDistance = 40;
    this.controls.maxDistance = 1200;
    this.controls.maxPolarAngle = lockFloor ? Math.PI / 2 - 0.02 : Math.PI;
    this.controls.update();
  }

  apply() {
    const preset = STAGE_PRESETS[this.stageKey] || STAGE_PRESETS.cyclorama;
    const { hemiLight, keyLight, fillLight, rimLight } = this.studioLights;
    const lightBg = this.isLightStage();

    // Compute sun arc from Time-of-Day (6:00 -> 22:00)
    const t = (this.timeHour - 6.0) / 16.0;
    const azimuth = -Math.PI * 0.85 + t * Math.PI * 1.45;
    const sunArc = Math.sin(Math.min(1, Math.max(0, (this.timeHour - 6.0) / 13.5)) * Math.PI);
    const elevation = 0.28 + sunArc * 0.84;
    const radius = 320;

    keyLight.position.set(
      radius * Math.cos(elevation) * Math.cos(azimuth),
      radius * Math.cos(elevation) * Math.sin(azimuth),
      Math.max(60, radius * Math.sin(elevation))
    );

    let sunKelvin = 5400;
    let dayFactor = 1.0;
    if (this.timeHour < 9.5) {
      const k = (this.timeHour - 6.0) / 3.5;
      sunKelvin = 3300 + k * 2100;
      dayFactor = 0.76 + k * 0.24;
    } else if (this.timeHour <= 16.5) {
      sunKelvin = 5500;
      dayFactor = 1.0;
    } else if (this.timeHour <= 19.5) {
      const k = (this.timeHour - 16.5) / 3.0;
      sunKelvin = 5500 - k * 2200;
      dayFactor = 1.0 - k * 0.35;
    } else {
      const k = (this.timeHour - 19.5) / 2.5;
      sunKelvin = 6100;
      dayFactor = Math.max(0.45, 0.65 - k * 0.20);
    }

    keyLight.color.copy(kelvinToColor(sunKelvin));
    hemiLight.color.setHex(lightBg ? 0xffffff : preset.hemiSky);
    hemiLight.groundColor.setHex(lightBg ? 0xd0cbc2 : preset.hemiGround);
    fillLight.color.setHex(lightBg ? 0xf2eee6 : preset.fillColor);
    rimLight.color.setHex(preset.rimColor);
    this.renderer.toneMappingExposure = lightBg ? 1.02 : preset.exposure;

    // Update seamless radial-gradient background texture
    this.redrawRadialBackdrop(this.backdropHex, this.litEnabled);
    this.scene.background = this.bgTexture;

    // Seamless transparent shadow-catcher floor (zero hard box edges)
    const showShadowFloor = this.tableVisible && this.stageKey !== "studio_grid";
    this.shadowFloorMesh.visible = showShadowFloor;
    this.shadowFloorMat.opacity = this.litEnabled ? 0.52 : lightBg ? 0.24 : 0.44;
    this._syncProjectionVisibility();

    if (this.litEnabled) {
      hemiLight.intensity = 0.10;
      keyLight.intensity = 0.16;
      fillLight.intensity = 0.08;
      rimLight.intensity = 0.28;
    } else {
      hemiLight.intensity = (lightBg ? 0.80 : preset.hemiInt) * (0.68 + 0.32 * dayFactor);
      keyLight.intensity = preset.keyInt * dayFactor;
      fillLight.intensity = preset.fillInt * (0.65 + 0.35 * dayFactor);
      rimLight.intensity = preset.rimInt;
    }

    // Phase 8.7: Hide wireframe build box by default; show opt-in box only in studio_grid,
    // and show low-opacity red OOB reference box ONLY when model exceeds 256x256x260 mm.
    const helpers = this.getBuildHelpers ? this.getBuildHelpers() : null;
    if (helpers) {
      const isGridMode = this.stageKey === "studio_grid";
      if (helpers.boxLines) {
        helpers.boxLines.visible = isGridMode && this.showBuildBox && !this.litEnabled && !this.isOutOfBounds;
      }
      if (helpers.oobBoxLines) {
        helpers.oobBoxLines.visible = this.isOutOfBounds;
      }
      if (helpers.axes) {
        helpers.axes.visible = isGridMode && !this.litEnabled;
      }
      if (helpers.grid) {
        helpers.grid.visible = isGridMode || !showShadowFloor;
        helpers.grid.material.opacity = this.litEnabled ? 0.20 : 1.0;
        helpers.grid.material.transparent = this.litEnabled;
      }
    }

    this.applyCameraConstraints();
  }
}
