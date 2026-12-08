import * as THREE from "three";

/**
 * Converts correlated color temperature in Kelvin (2200K - 6500K) to a Three.js Color
 * using Tanner Helland's blackbody approximation.
 */
export function kelvinToColor(kelvin) {
  const temp = Math.min(6500, Math.max(2200, kelvin)) / 100;
  let r, g, b;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  return new THREE.Color(
    Math.min(255, Math.max(0, r)) / 255,
    Math.min(255, Math.max(0, g)) / 255,
    Math.min(255, Math.max(0, b)) / 255
  );
}

/**
 * Injects physically coupled Beer-Lambert subsurface transmission, inverse-square bulb falloff,
 * inner-wall / top-rim bounce glow, and material-differentiated (`PLA Basic` creamy scatter vs
 * `PETG Translucent` Fresnel & micro-prismatic layer-line shimmer) into a Three.js MeshPhysicalMaterial.
 */
export function attachTranslucencyShader(material, initialTranslucency) {
  const uniforms = {
    uLitEnabled: { value: 0.0 },
    uLightPos: { value: new THREE.Vector3(0, 0, 75) },
    uLightColor: { value: kelvinToColor(2700) },
    uLightIntensity: { value: 1.8 },
    uTranslucency: { value: initialTranslucency },
    uSigmaA: { value: 0.92 },
    uScatter: { value: 0.82 },
    uColorBleed: { value: 0.64 },
    uLayerSpecular: { value: 0.16 },
    uLayerHeightMm: { value: 0.20 },
    uModelMinZ: { value: 0.0 },
    uModelMaxZ: { value: 168.0 },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLitEnabled = uniforms.uLitEnabled;
    shader.uniforms.uLightPos = uniforms.uLightPos;
    shader.uniforms.uLightColor = uniforms.uLightColor;
    shader.uniforms.uLightIntensity = uniforms.uLightIntensity;
    shader.uniforms.uTranslucency = uniforms.uTranslucency;
    shader.uniforms.uSigmaA = uniforms.uSigmaA;
    shader.uniforms.uScatter = uniforms.uScatter;
    shader.uniforms.uColorBleed = uniforms.uColorBleed;
    shader.uniforms.uLayerSpecular = uniforms.uLayerSpecular;
    shader.uniforms.uLayerHeightMm = uniforms.uLayerHeightMm;
    shader.uniforms.uModelMinZ = uniforms.uModelMinZ;
    shader.uniforms.uModelMaxZ = uniforms.uModelMaxZ;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aOpticalThickness;
        varying vec3 vLitWorldPos;
        varying vec3 vLitWorldNormal;
        varying float vOpticalThickness;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vLitWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vLitWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vOpticalThickness = aOpticalThickness > 0.01 ? aOpticalThickness : 1.2;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uLitEnabled;
        uniform vec3 uLightPos;
        uniform vec3 uLightColor;
        uniform float uLightIntensity;
        uniform float uTranslucency;
        uniform float uSigmaA;
        uniform float uScatter;
        uniform float uColorBleed;
        uniform float uLayerSpecular;
        uniform float uLayerHeightMm;
        uniform float uModelMinZ;
        uniform float uModelMaxZ;
        varying vec3 vLitWorldPos;
        varying vec3 vLitWorldNormal;
        varying float vOpticalThickness;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (uLitEnabled > 0.5) {
          vec3 toFrag = vLitWorldPos - uLightPos;
          float dist = max(length(toFrag), 8.0);
          vec3 lightDir = toFrag / dist;

          // 1. True inverse-square distance falloff from bulb center (normalized at R_ref = 48 mm)
          float invSq = (48.0 * 48.0) / (260.0 + dist * dist);

          vec3 nWorld = normalize(vLitWorldNormal);
          if (!gl_FrontFacing) {
            nWorld = -nWorld;
          }
          vec3 viewDirW = normalize(cameraPosition - vLitWorldPos);

          // 2. Coupled effective thickness Beer-Lambert spectral attenuation
          float transFactor = max(1.36 - 0.92 * uTranslucency, 0.16);
          float sigma = max(uSigmaA * transFactor, 0.06);
          float dEff = max(vOpticalThickness, 0.28);
          vec3 dye = (vec3(1.0) - clamp(diffuseColor.rgb, 0.0, 1.0)) * uColorBleed * 0.95;
          vec3 beerAtten = exp(-(vec3(sigma) + dye * sigma * 0.85) * dEff);
          vec3 surfTint = mix(vec3(1.0), diffuseColor.rgb, uColorBleed);
          vec3 spectralTrans = beerAtten * surfTint;

          float nDotL = dot(nWorld, lightDir);
          float outwardFace = clamp(nDotL, 0.0, 1.0);
          float inwardFace = clamp(-nDotL, 0.0, 1.0);
          float fresnel = pow(1.0 - clamp(dot(nWorld, viewDirW), 0.0, 1.0), 2.5);

          // 3A. PLA Basic (high uScatter): creamy volumetric subsurface wrap + warm edge glow
          float wrapGlow = mix(pow(outwardFace, 1.25), clamp(nDotL * 0.42 + 0.58, 0.0, 1.0), uScatter);
          vec3 warmShift = mix(vec3(1.0), vec3(1.10, 0.96, 0.84), uScatter * (0.35 + 0.45 * fresnel));
          vec3 sssRadiance = spectralTrans * warmShift * wrapGlow * (0.45 + 1.05 * uTranslucency);

          // 3B. PETG Translucent (high uLayerSpecular, low uScatter): Fresnel rim & layer-line prismatic shimmer
          float lh = max(uLayerHeightMm, 0.10);
          float layerPhase = vLitWorldPos.z * (6.2831853 / lh);
          float layerWave = pow(0.5 + 0.5 * cos(layerPhase), 4.0);
          vec3 refractHalf = normalize(-lightDir + viewDirW * 0.65 + vec3(0.0, 0.0, 0.22 * sin(layerPhase)));
          float forwardPeak = pow(clamp(dot(viewDirW, lightDir), 0.0, 1.0), 3.0);
          float prismGlint = pow(clamp(dot(nWorld, refractHalf), 0.0, 1.0), 6.0) * (0.45 + 0.85 * layerWave);
          vec3 petgShimmer = spectralTrans * uLayerSpecular
            * (fresnel * 0.72 + prismGlint * 0.78 + forwardPeak * layerWave * 0.42);

          // 3C. Direct inner-wall reflection & translucent top/bottom rim thickness glow
          float innerSpecular = pow(clamp(dot(reflect(lightDir, nWorld), viewDirW), 0.0, 1.0), mix(10.0, 32.0, uLayerSpecular));
          vec3 innerWallBounce = mix(diffuseColor.rgb, vec3(1.0), 0.36 + 0.34 * uLayerSpecular)
            * inwardFace * (0.58 + 0.62 * innerSpecular);

          float rimBand = smoothstep(uModelMaxZ - 7.0, uModelMaxZ - 0.4, vLitWorldPos.z)
            + 0.45 * (1.0 - smoothstep(uModelMinZ, uModelMinZ + 4.0, vLitWorldPos.z));
          float topCapUp = clamp(nWorld.z, 0.0, 1.0);
          vec3 rimGlow = spectralTrans * clamp(rimBand, 0.0, 1.0) * (0.28 + 0.58 * topCapUp + 0.30 * fresnel);

          vec3 totalLit = (sssRadiance + petgShimmer + innerWallBounce + rimGlow) * invSq * uLightIntensity * 0.92;
          totalEmissiveRadiance += uLightColor * totalLit;
        }`
      );
  };

  material.customProgramCacheKey = () => "halftone-lit-translucency-v2";
  return uniforms;
}

/**
 * Manages Darkroom Lit Mode state: internal PointLight (coupled to `avg_transmitted_rgb` + bulb Kelvin),
 * glowing bulb indicator, dual-material optical profiles (`sigma_a`, `scatter`, `color_bleed`, `layer_specular`),
 * and live Z-height bounds.
 */
export class LitModeController {
  constructor({ scene, studioLights, getBuildHelpers, uniformsA, uniformsB }) {
    this.scene = scene;
    this.studioLights = studioLights;
    this.getBuildHelpers = getBuildHelpers;
    this.uniformsA = uniformsA;
    this.uniformsB = uniformsB;

    this.enabled = false;
    this.colorTempK = 2700;
    this.intensity = 1.8;
    this.lightZPct = 48;
    this.transA = 0.85;
    this.transB = 0.22;
    this.layerHeightMm = 0.20;
    this.modelMinZ = 0.0;
    this.modelHeightMm = 155;
    this.avgTransmittedRgb = [0.55, 0.50, 0.45];
    this.openAreaRatio = 0.0;

    this.pointLight = new THREE.PointLight(kelvinToColor(this.colorTempK), 0, 520, 1.55);
    this.pointLight.position.set(0, 0, 74);
    this.pointLight.visible = false;
    this.scene.add(this.pointLight);

    const bulbGeo = new THREE.SphereGeometry(3.8, 16, 12);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: kelvinToColor(this.colorTempK) });
    this.bulbMesh = new THREE.Mesh(bulbGeo, this.bulbMat);
    this.bulbMesh.position.copy(this.pointLight.position);
    this.bulbMesh.visible = false;
    this.scene.add(this.bulbMesh);
  }

  setModelHeight(heightMm, minZMm = 0.0) {
    this.modelMinZ = Number.isFinite(minZMm) ? minZMm : 0.0;
    this.modelHeightMm = Math.max(10, heightMm || 155);
    this.apply();
  }

  setLayerHeight(lhMm) {
    if (Number.isFinite(lhMm) && lhMm > 0.05) {
      this.layerHeightMm = lhMm;
      this.apply();
    }
  }

  /** Receives `TransmittanceMeta` from Rust (`avg_transmitted_rgb`, `open_area_ratio`, `profile_a`, `profile_b`). */
  setOpticalCoupling(meta) {
    if (!meta) return;
    if (Array.isArray(meta.avg_transmitted_rgb) && meta.avg_transmitted_rgb.length === 3) {
      this.avgTransmittedRgb = meta.avg_transmitted_rgb.map((v) => Math.min(1, Math.max(0, Number(v) || 0)));
    }
    if (typeof meta.open_area_ratio === "number") {
      this.openAreaRatio = Math.min(1, Math.max(0, meta.open_area_ratio));
    }
    if (typeof meta.min_z_mm === "number" && typeof meta.max_z_mm === "number" && meta.max_z_mm > meta.min_z_mm) {
      this.modelMinZ = meta.min_z_mm;
      this.modelHeightMm = meta.max_z_mm;
    }
    this._applyProfileToUniforms(this.uniformsA, meta.profile_a);
    this._applyProfileToUniforms(this.uniformsB, meta.profile_b);
    this.apply();
  }

  _applyProfileToUniforms(u, prof) {
    if (!u || !prof) return;
    if (typeof prof.sigma_a === "number") u.uSigmaA.value = prof.sigma_a;
    if (typeof prof.scatter === "number") u.uScatter.value = prof.scatter;
    if (typeof prof.color_bleed === "number") u.uColorBleed.value = prof.color_bleed;
    if (typeof prof.layer_specular === "number") u.uLayerSpecular.value = prof.layer_specular;
  }

  updateParams({ enabled, colorTempK, intensity, lightZPct, transA, transB }) {
    if (typeof enabled === "boolean") this.enabled = enabled;
    if (typeof colorTempK === "number") this.colorTempK = colorTempK;
    if (typeof intensity === "number") this.intensity = intensity;
    if (typeof lightZPct === "number") this.lightZPct = lightZPct;
    if (typeof transA === "number") this.transA = transA;
    if (typeof transB === "number") this.transB = transB;
    this.apply();
  }

  apply() {
    const bulbColor = kelvinToColor(this.colorTempK);
    const spanZ = Math.max(10, this.modelHeightMm - this.modelMinZ);
    const zPos = Math.max(this.modelMinZ + 4, this.modelMinZ + (this.lightZPct / 100) * spanZ);

    // Couple internal PointLight with bulb color × avg_transmitted_rgb:
    // - Bright PETG Translucent tints and boosts ambient scene illumination strongly
    // - Dark opaque PLA Basic without weave dims lateral ambient light realistically
    const [tr, tg, tb] = this.avgTransmittedRgb;
    const avgLum = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
    const coupledLightColor = new THREE.Color(
      bulbColor.r * (0.22 + 0.78 * tr),
      bulbColor.g * (0.22 + 0.78 * tg),
      bulbColor.b * (0.22 + 0.78 * tb)
    );
    const energyScale = 0.30 + 0.95 * avgLum + 0.35 * this.openAreaRatio;

    this.pointLight.position.set(0, 0, zPos);
    this.pointLight.color.copy(coupledLightColor);
    this.pointLight.intensity = this.enabled ? this.intensity * 1850 * energyScale : 0;
    this.pointLight.visible = this.enabled;

    // Physical bulb filament sphere stays true un-tinted Kelvin bulb color
    this.bulbMesh.position.set(0, 0, zPos);
    this.bulbMat.color.copy(bulbColor);
    this.bulbMesh.visible = this.enabled;

    const litFlag = this.enabled ? 1.0 : 0.0;
    for (const [u, trans] of [
      [this.uniformsA, this.transA],
      [this.uniformsB, this.transB],
    ]) {
      u.uLitEnabled.value = litFlag;
      u.uLightPos.value.set(0, 0, zPos);
      u.uLightColor.value.copy(bulbColor);
      u.uLightIntensity.value = this.intensity;
      u.uTranslucency.value = trans;
      u.uLayerHeightMm.value = this.layerHeightMm;
      u.uModelMinZ.value = this.modelMinZ;
      u.uModelMaxZ.value = this.modelHeightMm;
    }
  }
}
