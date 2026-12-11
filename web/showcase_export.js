import * as THREE from "three";

const MIME_CANDIDATES = [
  { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
  { mime: "video/mp4;codecs=avc1", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp9", ext: "webm" },
  { mime: "video/webm;codecs=vp8", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
];

export function detectSupportedVideoFormat() {
  if (typeof MediaRecorder === "undefined") {
    return null;
  }
  for (const item of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(item.mime)) {
      return item;
    }
  }
  return { mime: "", ext: "webm" };
}

function parseResolution(resStr) {
  const [w, h] = resStr.split("x").map((v) => parseInt(v, 10));
  return { width: w || 1920, height: h || 1080 };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Draws an auto-contrasting gallery-style bottom Spec Strip onto a 2D composite canvas.
 */
function compositeSpecStrip(sourceCanvas, width, height, specStrip) {
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");
  ctx.drawImage(sourceCanvas, 0, 0, width, height);

  const barH = Math.min(148, Math.max(68, Math.round(height * 0.082)));
  const y0 = height - barH;
  const padX = Math.round(width * 0.032);
  const lightTheme = Boolean(specStrip.isLightStage && !specStrip.transparentBg);

  ctx.fillStyle = lightTheme ? "rgba(248, 246, 241, 0.92)" : "rgba(13, 16, 21, 0.90)";
  ctx.fillRect(0, y0, width, barH);

  ctx.strokeStyle = lightTheme ? "rgba(24, 28, 34, 0.14)" : "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = Math.max(1, Math.round(height / 1080));
  ctx.beginPath();
  ctx.moveTo(0, y0 + 0.5);
  ctx.lineTo(width, y0 + 0.5);
  ctx.stroke();

  const primaryText = lightTheme ? "#1a1e24" : "#eef2f7";
  const secondaryText = lightTheme ? "#5a6370" : "#8f9aa8";
  const titleSize = Math.round(barH * 0.27);
  const subSize = Math.round(barH * 0.20);
  const midY = y0 + barH * 0.5;

  // Left column: Brand + Model / Mode
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = primaryText;
  ctx.font = `700 ${titleSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`;
  ctx.fillText(specStrip.title || "HALFTONE SCULPT STUDIO", padX, midY - barH * 0.16);

  ctx.fillStyle = secondaryText;
  ctx.font = `500 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(specStrip.modeLabel || "Bambu Lab X2D", padX, midY + barH * 0.19);

  // Right column: Dimensions + Slice + Filament Finishes & Swatches
  ctx.textAlign = "right";
  ctx.fillStyle = primaryText;
  ctx.font = `600 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const topMeta = `${specStrip.boundsLabel || ""}   |   ${specStrip.sliceLabel || ""}`.trim();
  ctx.fillText(topMeta, width - padX, midY - barH * 0.16);

  const swatchR = Math.max(5, Math.round(subSize * 0.38));
  const finishTextB = `B: ${specStrip.finishB || "Matte PLA"}`;
  const finishTextA = `A: ${specStrip.finishA || "Matte PLA"}`;
  ctx.font = `500 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;

  let cursorX = width - padX;
  const rowY = midY + barH * 0.19;
  ctx.fillStyle = secondaryText;
  ctx.fillText(finishTextB, cursorX, rowY);
  cursorX -= ctx.measureText(finishTextB).width + swatchR * 2.1;

  ctx.beginPath();
  ctx.arc(cursorX, rowY, swatchR, 0, Math.PI * 2);
  ctx.fillStyle = specStrip.colorB || "#243447";
  ctx.fill();
  ctx.strokeStyle = lightTheme ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  cursorX -= swatchR * 3.0;
  ctx.fillStyle = secondaryText;
  ctx.fillText(finishTextA, cursorX, rowY);
  cursorX -= ctx.measureText(finishTextA).width + swatchR * 2.1;

  ctx.beginPath();
  ctx.arc(cursorX, rowY, swatchR, 0, Math.PI * 2);
  ctx.fillStyle = specStrip.colorA || "#f0e4d0";
  ctx.fill();
  ctx.stroke();

  return out;
}

/**
 * Captures a single high-resolution PNG render (1080p / 1:1 / 2K), with optional
 * transparent background, hidden build-plate helpers, and auto-contrasting Spec Strip,
 * then restores the viewport.
 */
export async function exportShowcasePng({
  renderer,
  scene,
  camera,
  viewport,
  getBuildHelpers,
  brushCursor,
  resolution,
  transparentBg,
  hideGrid,
  specStrip,
}) {
  const { width, height } = parseResolution(resolution);

  // Snapshot original viewport & scene state
  const origPixelRatio = renderer.getPixelRatio();
  const origW = viewport.clientWidth;
  const origH = viewport.clientHeight;
  const origAspect = camera.aspect;
  const origBg = scene.background;
  const origClearColor = new THREE.Color();
  renderer.getClearColor(origClearColor);
  const origClearAlpha = renderer.getClearAlpha();

  const helpers = getBuildHelpers ? getBuildHelpers() : null;
  const origVis = {
    grid: helpers?.grid?.visible ?? true,
    boxLines: helpers?.boxLines?.visible ?? true,
    axes: helpers?.axes?.visible ?? true,
    cursor: brushCursor?.visible ?? false,
  };

  try {
    if (transparentBg || hideGrid) {
      if (helpers?.grid) helpers.grid.visible = false;
      if (helpers?.boxLines) helpers.boxLines.visible = false;
      if (helpers?.axes) helpers.axes.visible = false;
    }
    if (brushCursor) brushCursor.visible = false;

    if (transparentBg) {
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
    }

    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);

    const outputCanvas = specStrip?.enabled
      ? compositeSpecStrip(renderer.domElement, width, height, specStrip)
      : renderer.domElement;

    const blob = await new Promise((resolve, reject) => {
      outputCanvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error("canvas.toBlob returned null"));
      }, "image/png");
    });

    const suffix = `${transparentBg ? "_alpha" : ""}${specStrip?.enabled ? "_spec" : ""}`;
    triggerBlobDownload(blob, `halftone_sculpt_${width}x${height}${suffix}.png`);
    return { width, height, bytes: blob.size };
  } finally {
    scene.background = origBg;
    renderer.setClearColor(origClearColor, origClearAlpha);
    if (helpers?.grid) helpers.grid.visible = origVis.grid;
    if (helpers?.boxLines) helpers.boxLines.visible = origVis.boxLines;
    if (helpers?.axes) helpers.axes.visible = origVis.axes;
    if (brushCursor) brushCursor.visible = origVis.cursor;

    renderer.setPixelRatio(origPixelRatio);
    renderer.setSize(origW, origH, false);
    camera.aspect = origAspect;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
}

/**
 * Records a smooth constant-speed 360° horizontal turntable video around the model
 * using `canvas.captureStream(fps)` + `MediaRecorder` with Safari/Chrome codec auto-detection.
 */
export class TurntableRecorder {
  constructor({ renderer, scene, camera, controls, viewport, getBuildHelpers, brushCursor }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.controls = controls;
    this.viewport = viewport;
    this.getBuildHelpers = getBuildHelpers;
    this.brushCursor = brushCursor;

    this.recording = false;
    this.cancelled = false;
    this.rafId = null;
    this.recorder = null;
    this.stream = null;
  }

  isRecording() {
    return this.recording;
  }

  cancel() {
    if (!this.recording) return;
    this.cancelled = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== "inactive") {
      this.recorder.stop();
    }
  }

  start({ resolution, durationSec, fps, hideGrid, onProgress, onComplete, onError }) {
    if (this.recording) return;

    const isEn = document.documentElement.lang === "en";
    const format = detectSupportedVideoFormat();
    if (!format) {
      onError?.(isEn ? "MediaRecorder video recording is not supported in this browser" : "此瀏覽器不支援 MediaRecorder 影片錄製");
      return;
    }
    if (typeof this.renderer.domElement.captureStream !== "function") {
      onError?.(isEn ? "canvas.captureStream() is not supported in this browser" : "此瀏覽器不支援 canvas.captureStream()");
      return;
    }

    const { width, height } = parseResolution(resolution);
    const durationMs = Math.max(2, durationSec) * 1000;

    // Save original camera, renderer, and helper state
    const origPixelRatio = this.renderer.getPixelRatio();
    const origAspect = this.camera.aspect;
    const origCamPos = this.camera.position.clone();
    const origTarget = this.controls.target.clone();
    const origControlsEnabled = this.controls.enabled;

    const helpers = this.getBuildHelpers ? this.getBuildHelpers() : null;
    const origVis = {
      grid: helpers?.grid?.visible ?? true,
      boxLines: helpers?.boxLines?.visible ?? true,
      axes: helpers?.axes?.visible ?? true,
      cursor: this.brushCursor?.visible ?? false,
    };

    const restoreState = () => {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (helpers?.grid) helpers.grid.visible = origVis.grid;
      if (helpers?.boxLines) helpers.boxLines.visible = origVis.boxLines;
      if (helpers?.axes) helpers.axes.visible = origVis.axes;
      if (this.brushCursor) this.brushCursor.visible = origVis.cursor;

      this.camera.position.copy(origCamPos);
      this.controls.target.copy(origTarget);
      this.camera.lookAt(origTarget);
      this.controls.enabled = origControlsEnabled;
      this.controls.update();

      const curW = Math.max(1, Math.floor(this.viewport.clientWidth));
      const curH = Math.max(1, Math.floor(this.viewport.clientHeight));
      this.renderer.setPixelRatio(origPixelRatio);
      this.renderer.setSize(curW, curH, false);
      this.camera.aspect = curW / curH;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);

      this.recording = false;
      this.recorder = null;
    };

    try {
      this.recording = true;
      this.cancelled = false;
      this.controls.enabled = false;

      if (hideGrid) {
        if (helpers?.grid) helpers.grid.visible = false;
        if (helpers?.boxLines) helpers.boxLines.visible = false;
        if (helpers?.axes) helpers.axes.visible = false;
      }
      if (this.brushCursor) this.brushCursor.visible = false;

      this.renderer.setPixelRatio(1);
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);

      const offset = origCamPos.clone().sub(origTarget);
      const totalDist = Math.max(40, offset.length());
      let rXY = Math.hypot(offset.x, offset.y);
      let offsetZ = offset.z;
      const minPolarRad = (8 * Math.PI) / 180;
      const minRXY = totalDist * Math.sin(minPolarRad);
      if (rXY < minRXY) {
        rXY = minRXY;
        offsetZ = Math.sign(offsetZ || 1) * Math.sqrt(Math.max(0, totalDist * totalDist - rXY * rXY));
      }
      const startAngle = rXY > 1e-4 ? Math.atan2(offset.y, offset.x) : -Math.PI / 4;

      this.stream = this.renderer.domElement.captureStream(fps);
      const options = format.mime
        ? { mimeType: format.mime, videoBitsPerSecond: 10_000_000 }
        : { videoBitsPerSecond: 10_000_000 };
      const chunks = [];
      this.recorder = new MediaRecorder(this.stream, options);

      this.recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunks.push(evt.data);
        }
      };

      this.recorder.onerror = (evt) => {
        restoreState();
        onError?.(evt.error?.message || "MediaRecorder error");
      };

      this.recorder.onstop = () => {
        const wasCancelled = this.cancelled;
        const actualMime = this.recorder?.mimeType || format.mime || "video/webm";
        const ext = actualMime.includes("mp4") ? "mp4" : format.ext;
        restoreState();

        if (wasCancelled) {
          onComplete?.({ cancelled: true });
          return;
        }

        const blob = new Blob(chunks, { type: actualMime });
        const filename = `halftone_sculpt_360_${width}x${height}.${ext}`;
        triggerBlobDownload(blob, filename);
        onComplete?.({
          cancelled: false,
          filename,
          mime: actualMime,
          bytes: blob.size,
        });
      };

      this.recorder.start(200);
      const startTime = performance.now();

      const stepFrame = (now) => {
        if (!this.recording || this.cancelled) return;
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const angle = startAngle + progress * Math.PI * 2;

        this.camera.position.set(
          origTarget.x + rXY * Math.cos(angle),
          origTarget.y + rXY * Math.sin(angle),
          origTarget.z + offsetZ
        );
        this.camera.lookAt(origTarget);
        this.renderer.render(this.scene, this.camera);
        onProgress?.(progress);

        if (progress < 1) {
          this.rafId = requestAnimationFrame(stepFrame);
        } else {
          this.rafId = null;
          if (this.recorder && this.recorder.state !== "inactive") {
            this.recorder.stop();
          }
        }
      };

      this.rafId = requestAnimationFrame(stepFrame);
    } catch (err) {
      restoreState();
      onError?.(String(err));
    }
  }
}
