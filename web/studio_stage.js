import * as THREE from "three";
import { kelvinToColor } from "./lit_mode.js?v=phase9_e";

export const FILAMENT_FINISHES = {
  pla_basic: {
    label: "PLA Basic",
    roughness: 0.42,
    metalness: 0.0,
    clearcoat: 0.15,
    clearcoatRoughness: 0.46,
    sheen: 0.28,
    sheenRoughness: 0.68,
    ior: 1.47,
    reflectivity: 0.42,
    opacity: 1.0,
    transparent: false,
    sigmaA: 0.92,
    scatter: 0.82,
    colorBleed: 0.64,
    layerSpecular: 0.16,
  },
  petg_translucent: {
    label: "PETG Translucent",
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    sheen: 0.36,
    sheenRoughness: 0.18,
    ior: 1.54,
    reflectivity: 0.92,
    opacity: 0.88,
    transparent: true,
    sigmaA: 0.30,
    scatter: 0.16,
    colorBleed: 0.94,
    layerSpecular: 0.88,
  },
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
    sigmaA: 1.15,
    scatter: 0.90,
    colorBleed: 0.56,
    layerSpecular: 0.08,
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
    sigmaA: 1.04,
    scatter: 0.62,
    colorBleed: 0.72,
    layerSpecular: 0.64,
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
    sigmaA: 2.35,
    scatter: 0.50,
    colorBleed: 0.34,
    layerSpecular: 0.12,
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
    sigmaA: 1.55,
    scatter: 0.94,
    colorBleed: 0.52,
    layerSpecular: 0.05,
  },
  translucent_petg: {
    label: "PETG Translucent",
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    sheen: 0.36,
    sheenRoughness: 0.18,
    ior: 1.54,
    reflectivity: 0.92,
    opacity: 0.88,
    transparent: true,
    sigmaA: 0.30,
    scatter: 0.16,
    colorBleed: 0.94,
    layerSpecular: 0.88,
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
    sigmaA: 2.45,
    scatter: 0.45,
    colorBleed: 0.30,
    layerSpecular: 0.14,
  },
  ceramic_glaze: {
    label: "Ceramic Glaze",
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
    sheen: 0.26,
    sheenRoughness: 0.42,
    ior: 1.54,
    reflectivity: 0.76,
    opacity: 1.0,
    transparent: false,
    sigmaA: 1.62,
    scatter: 0.78,
    colorBleed: 0.48,
    layerSpecular: 0.42,
  },
  brushed_brass: {
    label: "Brushed Brass",
    roughness: 0.30,
    metalness: 0.86,
    clearcoat: 0.28,
    clearcoatRoughness: 0.26,
    sheen: 0.40,
    sheenRoughness: 0.32,
    ior: 1.65,
    reflectivity: 0.94,
    opacity: 1.0,
    transparent: false,
    sigmaA: 2.80,
    scatter: 0.22,
    colorBleed: 0.36,
    layerSpecular: 0.72,
  },
  frosted_glass: {
    label: "Frosted Glass",
    roughness: 0.36,
    metalness: 0.0,
    clearcoat: 0.62,
    clearcoatRoughness: 0.28,
    sheen: 0.34,
    sheenRoughness: 0.30,
    ior: 1.52,
    reflectivity: 0.84,
    opacity: 0.80,
    transparent: true,
    sigmaA: 0.24,
    scatter: 0.58,
    colorBleed: 0.88,
    layerSpecular: 0.76,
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

export function applyFilamentFinish(material, finishKey, litUniforms = null) {
  const preset = FILAMENT_FINISHES[finishKey] || FILAMENT_FINISHES.pla_basic;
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
  if (litUniforms) {
    litUniforms.uSigmaA.value = preset.sigmaA;
    litUniforms.uScatter.value = preset.scatter;
    litUniforms.uColorBleed.value = preset.colorBleed;
    litUniforms.uLayerSpecular.value = preset.layerSpecular;
  }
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
 * Renders a band-free dithered radial gradient backdrop (dynamically coupled to bulb × `avg_transmitted_rgb`
 * in Lit Mode) paired with a seamless `ShadowMaterial` floor and dual-LOD cylindrical transmittance projector.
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

    // Dynamic ambient optical coupling state (updated from Rust TransmittanceMeta)
    this.avgTransmittedRgb = [0.55, 0.50, 0.45];
    this.effectiveScatter = 0.82;
    this.openAreaRatio = 0.0;
    this.bottomTransmittedRgb = [0.0, 0.0, 0.0];
    this.bulbColorTempK = 2700;
    this.bulbIntensity = 1.8;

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
      uMaterialScatterLod: { value: 1.8 },
      uAvgTransmittedRgb: { value: new THREE.Vector3(0.55, 0.50, 0.45) },
      uBottomTransRgb: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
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

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared);
      shader.uniforms.uIsWall = { value: isWall ? 1.0 : 0.0 };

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
          uniform float uMaterialScatterLod;
          uniform vec3 uAvgTransmittedRgb;
          uniform vec3 uBottomTransRgb;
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
          if (uProjEnabled > 0.5) {
            vec3 ray = vProjWorldPos - uLightPos;
            float dist = max(length(ray), 1.0);
            vec3 dir = ray / dist;

            vec3 surfN = normalize(vProjWorldNormal);
            if (uIsWall > 0.5) {
              surfN = -surfN;
            }
            float ndotl = clamp(dot(surfN, -dir), 0.0, 1.0);
            float atten = 1.0 / (1.0 + 0.000038 * dist * dist);

            vec3 trans = vec3(0.0);
            vec3 ambientBounce = vec3(0.0);

            if (uCylCompatible < 0.5) {
              // Non-cylindrical STL fallback: diffuse halo tinted by avg_transmitted_rgb
              trans = mix(vec3(0.45), uAvgTransmittedRgb, 0.80);
            } else {
              float rXY = length(dir.xy);
              bool hitBottom = false;
              if (dir.z < -0.0001 && vProjWorldPos.z <= uCylMinZ + 0.5) {
                float tBot = (uCylMinZ - uLightPos.z) / dir.z;
                float rBotHit = tBot * rXY;
                if (tBot > 0.0 && rBotHit <= uCylRadius) {
                  hitBottom = true;
                  if (uBottomMode < 0.5) {
                    // Open bottom: direct crisp downward light ring
                    trans = vec3(1.0);
                  } else if (uBottomMode < 1.5) {
                    // Solid floor: attenuated & tinted by Color A floor material (glows for PETG, dark for PLA)
                    trans = uBottomTransRgb * 0.72;
                  } else {
                    // Lamp base plate: bright center E27/cord opening + material-filtered outer annulus
                    float holeMask = 1.0 - smoothstep(max(0.5, uBottomHoleR - 2.0), uBottomHoleR + 1.8, rBotHit);
                    trans = mix(uBottomTransRgb * 0.72, vec3(1.0), holeMask);
                  }
                }
              }

              if (!hitBottom) {
                float tCyl = uCylRadius / max(rXY, 0.0001);
                float zHit = uLightPos.z + dir.z * tCyl;
                if (zHit > uCylMaxZ) {
                  // Upward open-top chimney cone: pure bulb beam mixed with slight inner-wall color reflection
                  float topSoft = smoothstep(uCylMaxZ, uCylMaxZ + 12.0, zHit);
                  vec3 innerTint = mix(uAvgTransmittedRgb + vec3(0.18), vec3(1.0), topSoft);
                  trans = innerTint * mix(0.48, 0.96, topSoft);
                } else if (zHit < uCylMinZ) {
                  trans = uBottomMode < 0.5 ? vec3(0.72) : uBottomTransRgb * 0.35;
                } else {
                  float theta = mod(atan(dir.y, dir.x), 6.2831853);
                  float u = theta / 6.2831853;
                  float v = clamp((zHit - uCylMinZ) / max(uCylMaxZ - uCylMinZ, 1.0), 0.0, 1.0);

                  // Dual-LOD optical bifurcation:
                  // - Sharp sample detects weave / Kumiko open gaps (alpha == 0 -> gapMask = 1) so bulb
                  //   pinholes stay crisp and uncolored, while filament strands cast tinted halos around them.
                  // - Blurred sample adds uMaterialScatterLod (low for PETG Translucent -> crisp caustic ribs,
                  //   high for PLA Basic -> soft creamy diffused glow) on top of user uBeamSoftness.
                  float sharpLod = min(1.35, uBeamSoftness * 0.28);
                  float diffuseLod = clamp(uBeamSoftness * 0.76 + uMaterialScatterLod, 0.0, 6.2);
                  vec4 sharpSample = textureLod(uTransMap, vec2(u, v), sharpLod);
                  vec4 softSample = textureLod(uTransMap, vec2(u, v), diffuseLod);

                  float openGapMask = 1.0 - sharpSample.a;
                  vec3 wallHalo = softSample.rgb;
                  vec3 gapHighlight = vec3(1.0) * openGapMask * 1.18;
                  trans = mix(wallHalo, max(wallHalo * 0.85, vec3(1.0)), openGapMask) + gapHighlight * 0.22;
                }
              }

              // Coupled secondary table & wall ambient bounce driven by avg_transmitted_rgb
              float ambientFalloff = uIsWall > 0.5
                ? (1.0 - smoothstep(40.0, 440.0, abs(vProjWorldPos.z - uLightPos.z))) * 0.16
                : (1.0 - smoothstep(35.0, 360.0, length(vProjWorldPos.xy))) * 0.22;
              ambientBounce = uAvgTransmittedRgb * ambientFalloff;
            }

            float vignette = uIsWall > 0.5
              ? smoothstep(0.0, 32.0, vProjWorldPos.z) * (1.0 - smoothstep(420.0, 555.0, vProjWorldPos.z))
              : 1.0 - smoothstep(240.0, 455.0, length(vProjWorldPos.xy));

            vec3 projRadiance = uLightColor * (trans * (0.28 + 0.72 * ndotl) * atten + ambientBounce)
              * uLightIntensity * uProjIntensity * vignette * 0.74;
            totalEmissiveRadiance += projRadiance;
          }`
        );
    };

    mat.customProgramCacheKey = () => (isWall ? "halftone-lit-proj-wall-v2" : "halftone-lit-proj-table-v2");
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

      if (Array.isArray(meta.avg_transmitted_rgb) && meta.avg_transmitted_rgb.length === 3) {
        this.avgTransmittedRgb = meta.avg_transmitted_rgb.map((v) => Math.min(1, Math.max(0, Number(v) || 0)));
        this.projUniforms.uAvgTransmittedRgb.value.set(...this.avgTransmittedRgb);
      }
      if (Array.isArray(meta.bottom_transmitted_rgb) && meta.bottom_transmitted_rgb.length === 3) {
        this.bottomTransmittedRgb = meta.bottom_transmitted_rgb.map((v) => Math.min(1, Math.max(0, Number(v) || 0)));
        this.projUniforms.uBottomTransRgb.value.set(...this.bottomTransmittedRgb);
      }
      if (typeof meta.effective_scatter === "number") {
        this.effectiveScatter = Math.min(1, Math.max(0, meta.effective_scatter));
        // PETG Translucent (scatter ~0.16) adds only ~0.42 LOD -> crisp refraction patterns;
        // PLA Basic (scatter ~0.82) adds ~2.13 LOD -> soft creamy diffused glow.
        this.projUniforms.uMaterialScatterLod.value = this.effectiveScatter * 2.6;
      }
      if (typeof meta.open_area_ratio === "number") {
        this.openAreaRatio = Math.min(1, Math.max(0, meta.open_area_ratio));
      }
      if (this.litEnabled) {
        this.apply();
      }
    }
  }

  updateProjectionParams({ projEnabled, colorTempK, intensity, lightPosZ, beamSoftnessPct, projIntensityPct }) {
    if (typeof projEnabled === "boolean") this.projEnabled = projEnabled;
    if (typeof colorTempK === "number") {
      this.bulbColorTempK = colorTempK;
      this.projUniforms.uLightColor.value.copy(kelvinToColor(colorTempK));
    }
    if (typeof intensity === "number") {
      this.bulbIntensity = intensity;
      this.projUniforms.uLightIntensity.value = intensity;
    }
    if (typeof lightPosZ === "number") this.projUniforms.uLightPos.value.set(0, 0, lightPosZ);
    if (typeof beamSoftnessPct === "number") {
      this.projUniforms.uBeamSoftness.value = (Math.min(100, Math.max(0, beamSoftnessPct)) / 100) * 5.0;
    }
    if (typeof projIntensityPct === "number") {
      this.projUniforms.uProjIntensity.value = Math.min(200, Math.max(0, projIntensityPct)) / 100;
    }
    this._syncProjectionVisibility();
    if (this.litEnabled) {
      this.apply();
    }
  }

  _syncProjectionVisibility() {
    const active = this.litEnabled && this.projEnabled && this.stageKey !== "studio_grid";
    this.projUniforms.uProjEnabled.value = active ? 1.0 : 0.0;
    if (this.projTableMesh) this.projTableMesh.visible = active;
    if (this.projWallMesh) this.projWallMesh.visible = active;
  }

  /** Redraws the radial gradient backdrop with dynamic `bulbColor × avg_transmitted_rgb` room glow in Lit Mode. */
  redrawRadialBackdrop(baseHex, litDark) {
    const bulb = kelvinToColor(this.bulbColorTempK);
    const [tr, tg, tb] = this.avgTransmittedRgb;
    const tintKey = litDark
      ? `${Math.round(bulb.r * tr * 255)},${Math.round(bulb.g * tg * 255)},${Math.round(bulb.b * tb * 255)},${this.bulbIntensity.toFixed(1)}`
      : "unlit";
    const key = `${baseHex}|${litDark ? 1 : 0}|${tintKey}`;
    if (key === this._lastDrawnBgKey) return;
    this._lastDrawnBgKey = key;

    const w = this.bgCanvas.width;
    const h = this.bgCanvas.height;
    const ctx = this.bgCtx;

    let cr, cg, cb, mr, mg, mb, er, eg, eb;

    if (litDark) {
      // Dynamic ambient room glow coupled to filament colors, translucency & open weave ratio:
      // Bright colored PETG Translucent bathes the backdrop center in vibrant transmitted hue;
      // Dark opaque PLA Basic without weave keeps the surrounding room dark and intimate.
      const intGain = Math.min(1.8, Math.max(0.25, this.bulbIntensity / 1.8));
      const glowR = bulb.r * tr * intGain;
      const glowG = bulb.g * tg * intGain;
      const glowB = bulb.b * tb * intGain;

      cr = clampByte(14 + glowR * 54);
      cg = clampByte(16 + glowG * 54);
      cb = clampByte(22 + glowB * 54);

      mr = clampByte(11 + glowR * 24);
      mg = clampByte(13 + glowG * 24);
      mb = clampByte(18 + glowB * 24);

      er = clampByte(6 + glowR * 7);
      eg = clampByte(7 + glowG * 7);
      eb = clampByte(10 + glowB * 7);
    } else {
      const rgb = parseHexRgb(baseHex);
      const lum = perceptualLuminance(rgb);
      const centerLift = lum < 0.45 ? 28 : 14;
      const edgeScale = lum < 0.45 ? 0.52 : 0.84;

      cr = clampByte(rgb[0] + centerLift);
      cg = clampByte(rgb[1] + centerLift);
      cb = clampByte(rgb[2] + centerLift);

      mr = rgb[0];
      mg = rgb[1];
      mb = rgb[2];

      er = clampByte(rgb[0] * edgeScale);
      eg = clampByte(rgb[1] * edgeScale);
      eb = clampByte(rgb[2] * edgeScale);
    }

    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.47,
      w * 0.04,
      w * 0.5,
      h * 0.5,
      w * 0.68
    );
    grad.addColorStop(0.0, `rgb(${cr}, ${cg}, ${cb})`);
    grad.addColorStop(0.52, `rgb(${mr}, ${mg}, ${mb})`);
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

    if (this.litEnabled) {
      // Couple ambient hemisphere & bounce fill lights to bulb color × avg_transmitted_rgb!
      const bulb = kelvinToColor(this.bulbColorTempK);
      const [tr, tg, tb] = this.avgTransmittedRgb;
      const avgLum = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
      const ambientTint = new THREE.Color(
        0.16 + 0.84 * bulb.r * tr,
        0.16 + 0.84 * bulb.g * tg,
        0.18 + 0.82 * bulb.b * tb
      );
      const bounceGain = Math.min(2.0, (0.35 + 1.15 * avgLum + 0.30 * this.openAreaRatio) * (this.bulbIntensity / 1.8));

      hemiLight.color.copy(ambientTint);
      hemiLight.groundColor.copy(ambientTint).multiplyScalar(0.55);
      fillLight.color.copy(ambientTint);
      keyLight.color.copy(kelvinToColor(4800));
      rimLight.color.copy(ambientTint).lerp(new THREE.Color(0xffffff), 0.45);

      hemiLight.intensity = 0.07 + 0.18 * bounceGain;
      fillLight.intensity = 0.05 + 0.14 * bounceGain;
      keyLight.intensity = 0.11;
      rimLight.intensity = 0.16 + 0.16 * bounceGain;
      this.renderer.toneMappingExposure = 1.08;
    } else {
      keyLight.color.copy(kelvinToColor(sunKelvin));
      hemiLight.color.setHex(lightBg ? 0xffffff : preset.hemiSky);
      hemiLight.groundColor.setHex(lightBg ? 0xd0cbc2 : preset.hemiGround);
      fillLight.color.setHex(lightBg ? 0xf2eee6 : preset.fillColor);
      rimLight.color.setHex(preset.rimColor);
      this.renderer.toneMappingExposure = lightBg ? 1.02 : preset.exposure;

      hemiLight.intensity = (lightBg ? 0.80 : preset.hemiInt) * (0.68 + 0.32 * dayFactor);
      keyLight.intensity = preset.keyInt * dayFactor;
      fillLight.intensity = preset.fillInt * (0.65 + 0.35 * dayFactor);
      rimLight.intensity = preset.rimInt;
    }

    // Update seamless radial-gradient background texture
    this.redrawRadialBackdrop(this.backdropHex, this.litEnabled);
    this.scene.background = this.bgTexture;

    // Seamless transparent shadow-catcher floor (zero hard box edges)
    const showShadowFloor = this.tableVisible && this.stageKey !== "studio_grid";
    this.shadowFloorMesh.visible = showShadowFloor;
    this.shadowFloorMat.opacity = this.litEnabled ? 0.50 : lightBg ? 0.24 : 0.44;
    this._syncProjectionVisibility();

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
