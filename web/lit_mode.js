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
 * Injects lightweight subsurface-translucency / internal point-light transmission glow
 * into a Three.js MeshStandardMaterial via `onBeforeCompile` without raytracing overhead.
 */
export function attachTranslucencyShader(material, initialTranslucency) {
  const uniforms = {
    uLitEnabled: { value: 0.0 },
    uLightPos: { value: new THREE.Vector3(0, 0, 75) },
    uLightColor: { value: kelvinToColor(2700) },
    uLightIntensity: { value: 1.8 },
    uTranslucency: { value: initialTranslucency },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLitEnabled = uniforms.uLitEnabled;
    shader.uniforms.uLightPos = uniforms.uLightPos;
    shader.uniforms.uLightColor = uniforms.uLightColor;
    shader.uniforms.uLightIntensity = uniforms.uLightIntensity;
    shader.uniforms.uTranslucency = uniforms.uTranslucency;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vLitWorldPos;
        varying vec3 vLitWorldNormal;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vLitWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vLitWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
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
        varying vec3 vLitWorldPos;
        varying vec3 vLitWorldNormal;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (uLitEnabled > 0.5) {
          vec3 toFrag = vLitWorldPos - uLightPos;
          float dist = length(toFrag);
          vec3 lightDir = toFrag / max(dist, 0.001);
          float atten = 1.0 / (1.0 + 0.00018 * dist * dist);
          vec3 nWorld = normalize(vLitWorldNormal);
          float throughAlign = clamp(dot(nWorld, lightDir) * 0.55 + 0.45, 0.0, 1.0);
          float innerBounce = clamp(-dot(nWorld, lightDir), 0.0, 1.0) * 0.45;
          vec3 tint = mix(vec3(1.0), diffuseColor.rgb, 0.65);
          float glow = (throughAlign * uTranslucency + innerBounce * (0.30 + 0.70 * uTranslucency))
            * atten * uLightIntensity;
          totalEmissiveRadiance += uLightColor * tint * glow;
        }`
      );
  };

  material.customProgramCacheKey = () => "halftone-lit-translucency-v1";
  return uniforms;
}

/**
 * Manages the Darkroom Lit Mode state: internal PointLight, glowing bulb indicator,
 * studio light dimming, build-plate dimming, and Color A / B translucency uniforms.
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
    this.modelHeightMm = 155;

    this.pointLight = new THREE.PointLight(kelvinToColor(this.colorTempK), 0, 460, 1.5);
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

  setModelHeight(heightMm) {
    this.modelHeightMm = Math.max(10, heightMm || 155);
    this.apply();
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
    const color = kelvinToColor(this.colorTempK);
    const zPos = Math.max(4, (this.lightZPct / 100) * this.modelHeightMm);

    this.pointLight.position.set(0, 0, zPos);
    this.pointLight.color.copy(color);
    this.pointLight.intensity = this.enabled ? this.intensity * 1800 : 0;
    this.pointLight.visible = this.enabled;

    this.bulbMesh.position.set(0, 0, zPos);
    this.bulbMat.color.copy(color);
    this.bulbMesh.visible = this.enabled;

    // Update shader uniforms on both Color A and Color B materials
    const litFlag = this.enabled ? 1.0 : 0.0;
    for (const [u, trans] of [
      [this.uniformsA, this.transA],
      [this.uniformsB, this.transB],
    ]) {
      u.uLitEnabled.value = litFlag;
      u.uLightPos.value.set(0, 0, zPos);
      u.uLightColor.value.copy(color);
      u.uLightIntensity.value = this.intensity;
      u.uTranslucency.value = trans;
    }

    // Lighting, backdrop, and build-volume helper visibility are managed by StudioStageController.
  }
}
