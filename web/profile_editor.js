const MIN_R_MM = 8;
const MAX_R_MM = 125; // Max Ø = 250 mm (safely within X2D 256 mm bed)
const MIN_HEIGHT_MM = 40;
const MAX_Z_MM = 255; // Within X2D 260 mm build height
const PAD = { left: 32, right: 12, top: 24, bottom: 26 };

/**
 * 12 curated, print-ready 2D (Radius, Z) vessel & lamp presets organized by category.
 */
export const VESSEL_PRESETS = {
  // Planters & Pots
  cylinder: [
    { r: 42, z: 0 },
    { r: 42, z: 65 },
    { r: 42, z: 130 },
  ],
  tapered_pot: [
    { r: 34, z: 0 },
    { r: 46, z: 60 },
    { r: 56, z: 120 },
  ],
  squat_bowl: [
    { r: 36, z: 0 },
    { r: 66, z: 34 },
    { r: 68, z: 66 },
    { r: 56, z: 90 },
  ],
  ribbed_planter: [
    { r: 38, z: 0 },
    { r: 54, z: 32 },
    { r: 44, z: 68 },
    { r: 56, z: 104 },
    { r: 50, z: 128 },
  ],

  // Lamps & Sculptural Vessels
  lantern: [
    { r: 32, z: 0 },
    { r: 58, z: 48 },
    { r: 64, z: 96 },
    { r: 52, z: 144 },
    { r: 34, z: 174 },
  ],
  hourglass: [
    { r: 48, z: 0 },
    { r: 42, z: 45 },
    { r: 26, z: 90 },
    { r: 44, z: 138 },
    { r: 52, z: 176 },
  ],
  bulb: [
    { r: 30, z: 0 },
    { r: 64, z: 54 },
    { r: 60, z: 102 },
    { r: 34, z: 140 },
    { r: 36, z: 168 },
  ],
  pagoda: [
    { r: 54, z: 0 },
    { r: 42, z: 42 },
    { r: 50, z: 82 },
    { r: 36, z: 124 },
    { r: 42, z: 162 },
    { r: 28, z: 188 },
  ],
  tulip: [
    { r: 28, z: 0 },
    { r: 48, z: 48 },
    { r: 44, z: 108 },
    { r: 54, z: 152 },
    { r: 48, z: 176 },
  ],
  urn: [
    { r: 28, z: 0 },
    { r: 62, z: 58 },
    { r: 58, z: 105 },
    { r: 32, z: 138 },
    { r: 44, z: 158 },
  ],
  flared_vase: [
    { r: 34, z: 0 },
    { r: 42, z: 52 },
    { r: 32, z: 108 },
    { r: 46, z: 148 },
    { r: 62, z: 176 },
  ],
  organic_torso: [
    { r: 34, z: 0 },
    { r: 54, z: 48 },
    { r: 44, z: 102 },
    { r: 30, z: 142 },
    { r: 38, z: 168 },
  ],
};

export const PRESET_KEYS = Object.keys(VESSEL_PRESETS);

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

/**
 * Engineering-grade symmetric 2D (Radius, Z) parametric vessel profile editor.
 * Features HiDPI rendering, dual-theme drafting board palette, per-segment
 * overhang color coding, grid snapping with crosshair feedback, keyboard
 * fine-tuning, and global parametric scaling / curve utilities.
 */
export class ProfileEditor {
  constructor(canvas, onChange, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onChange = onChange;
    this.onUiSync = options.onUiSync || null;
    this.onSnapTick = options.onSnapTick || null;

    this.points = VESSEL_PRESETS.organic_torso.map((p) => ({ ...p }));
    this.dragIndex = -1;
    this.hoverIndex = -1;
    this.selectedIndex = -1;

    this.snapEnabled = false;
    this.gridStepMm = 5;
    this.activeSnapCrosshair = null;
    this.lastSnapKey = "";
    this.bottomPreview = { mode: 0, thicknessMm: 1.6, holeDiameterMm: 40.0 };

    this.cssWidth = 268;
    this.cssHeight = 332;
    this.dpr = 1;

    this.syncCanvasResolution();
    this.bindEvents();
    this.observeResize();
    this.draw();
    this.emitUiSync();
  }

  observeResize() {
    if (typeof ResizeObserver === "undefined") return;
    this._ro = new ResizeObserver(() => {
      if (this.syncCanvasResolution()) {
        this.draw();
      }
    });
    this._ro.observe(this.canvas);
  }

  syncCanvasResolution() {
    const rect = this.canvas.getBoundingClientRect();
    const nextW = rect.width > 20 ? Math.round(rect.width) : this.cssWidth;
    const nextH = rect.height > 20 ? Math.round(rect.height) : this.cssHeight;
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    const targetW = Math.round(nextW * nextDpr);
    const targetH = Math.round(nextH * nextDpr);
    if (
      this.canvas.width === targetW &&
      this.canvas.height === targetH &&
      this.cssWidth === nextW &&
      this.cssHeight === nextH &&
      this.dpr === nextDpr
    ) {
      return false;
    }

    this.cssWidth = nextW;
    this.cssHeight = nextH;
    this.dpr = nextDpr;
    this.canvas.width = targetW;
    this.canvas.height = targetH;
    return true;
  }

  setSnapEnabled(enabled) {
    this.snapEnabled = Boolean(enabled);
    this.activeSnapCrosshair = null;
    this.lastSnapKey = "";
    this.draw();
  }

  setGridStep(stepMm) {
    const allowed = [1, 5, 10];
    this.gridStepMm = allowed.includes(stepMm) ? stepMm : 5;
    this.draw();
  }

  setBottomPreview(mode, thicknessMm, holeDiameterMm) {
    this.bottomPreview = {
      mode: Number(mode) || 0,
      thicknessMm: clamp(Number(thicknessMm) || 1.6, 0.6, 4.0),
      holeDiameterMm: clamp(Number(holeDiameterMm) || 40.0, 8.0, 120.0),
    };
    this.draw();
  }

  snapPoint(r, z, lockZZero = false) {
    let nr = r;
    let nz = lockZZero ? 0 : z;
    if (this.snapEnabled) {
      const step = this.gridStepMm;
      nr = Math.round(nr / step) * step;
      nz = lockZZero ? 0 : Math.round(nz / step) * step;
    }
    return {
      r: round1(clamp(nr, MIN_R_MM, MAX_R_MM)),
      z: lockZZero ? 0 : round1(clamp(nz, 0, MAX_Z_MM)),
    };
  }

  setPreset(name, perturbMm = 0) {
    const preset = VESSEL_PRESETS[name];
    if (!preset) return;
    this.points = preset.map((p, idx) => {
      const jitterR = perturbMm > 0 && idx > 0 ? (Math.random() * 2 - 1) * perturbMm : 0;
      return {
        r: round1(clamp(p.r + jitterR, 14, MAX_R_MM - 8)),
        z: idx === 0 ? 0 : round1(clamp(p.z, 2, MAX_Z_MM)),
      };
    });
    if (this.selectedIndex >= this.points.length) {
      this.selectedIndex = this.points.length - 1;
    }
    this.draw();
    this.emitChange();
  }

  setFlatControlPoints(flatRz, emit = true) {
    if (!flatRz || flatRz.length < 4) return;
    const pts = [];
    for (let i = 0; i + 1 < flatRz.length; i += 2) {
      pts.push({
        r: round1(clamp(Number(flatRz[i]) || 30, MIN_R_MM, MAX_R_MM)),
        z: i === 0 ? 0 : round1(clamp(Number(flatRz[i + 1]) || 0, 0, MAX_Z_MM)),
      });
    }
    if (pts.length < 2) return;
    this.points = pts;
    this.normalizePointsPreservingSelection();
    this.draw();
    if (emit) this.emitChange();
  }

  getSortedPoints() {
    return [...this.points].sort((a, b) => a.z - b.z);
  }

  normalizePointsPreservingSelection(trackObj = null) {
    this.points.sort((a, b) => a.z - b.z);
    if (this.points.length > 0) {
      this.points[0].z = 0;
    }
    // Enforce minimal Z separation so top height stays valid
    for (let i = 1; i < this.points.length; i++) {
      if (this.points[i].z < this.points[i - 1].z + 1) {
        this.points[i].z = Math.min(MAX_Z_MM, this.points[i - 1].z + 1);
      }
      this.points[i].r = round1(clamp(this.points[i].r, MIN_R_MM, MAX_R_MM));
      this.points[i].z = round1(clamp(this.points[i].z, 0, MAX_Z_MM));
    }
    if (trackObj) {
      this.selectedIndex = this.points.indexOf(trackObj);
    } else if (this.selectedIndex >= this.points.length) {
      this.selectedIndex = this.points.length - 1;
    }
  }

  getFlatControlPoints() {
    const sorted = this.getSortedPoints();
    const flat = new Float32Array(sorted.length * 2);
    sorted.forEach((p, i) => {
      flat[i * 2] = p.r;
      flat[i * 2 + 1] = p.z;
    });
    return flat;
  }

  getMetrics() {
    const sorted = this.getSortedPoints();
    const baseR = sorted[0]?.r ?? 30;
    const topR = sorted[sorted.length - 1]?.r ?? 30;
    const totalHeightMm = sorted[sorted.length - 1]?.z ?? 160;
    let maxR = baseR;
    for (const p of sorted) {
      if (p.r > maxR) maxR = p.r;
    }
    const selPt =
      this.selectedIndex >= 0 && this.selectedIndex < this.points.length
        ? this.points[this.selectedIndex]
        : null;
    return {
      totalHeightMm: round1(totalHeightMm),
      maxDiameterMm: round1(maxR * 2),
      topDiameterMm: round1(topR * 2),
      baseDiameterMm: round1(baseR * 2),
      selectedIndex: this.selectedIndex,
      selectedPoint: selPt ? { r: round1(selPt.r), z: round1(selPt.z) } : null,
      pointCount: this.points.length,
    };
  }

  setTotalHeight(targetHeightMm) {
    const nextH = clamp(Number(targetHeightMm) || MIN_HEIGHT_MM, MIN_HEIGHT_MM, MAX_Z_MM);
    const sorted = this.getSortedPoints();
    const curH = sorted[sorted.length - 1]?.z || 1;
    const scale = curH > 1 ? nextH / curH : 1;
    for (let i = 0; i < this.points.length; i++) {
      this.points[i].z = i === 0 ? 0 : round1(clamp(this.points[i].z * scale, 1, MAX_Z_MM));
    }
    this.normalizePointsPreservingSelection();
    this.points[this.points.length - 1].z = round1(nextH);
    this.draw();
    this.emitChange();
  }

  setMaxDiameter(targetMaxDiamMm) {
    const targetMaxR = clamp((Number(targetMaxDiamMm) || 60) / 2, MIN_R_MM + 4, MAX_R_MM);
    let curMaxR = MIN_R_MM;
    for (const p of this.points) {
      if (p.r > curMaxR) curMaxR = p.r;
    }
    const scale = curMaxR > 1 ? targetMaxR / curMaxR : 1;
    for (let i = 0; i < this.points.length; i++) {
      this.points[i].r = round1(clamp(this.points[i].r * scale, MIN_R_MM, MAX_R_MM));
    }
    this.draw();
    this.emitChange();
  }

  setTopDiameter(targetDiamMm) {
    if (this.points.length < 2) return;
    this.normalizePointsPreservingSelection();
    const r = round1(clamp((Number(targetDiamMm) || 60) / 2, MIN_R_MM, MAX_R_MM));
    this.points[this.points.length - 1].r = r;
    this.draw();
    this.emitChange();
  }

  setBaseDiameter(targetDiamMm) {
    if (this.points.length < 1) return;
    this.normalizePointsPreservingSelection();
    const r = round1(clamp((Number(targetDiamMm) || 60) / 2, MIN_R_MM, MAX_R_MM));
    this.points[0].r = r;
    this.draw();
    this.emitChange();
  }

  setSelectedPointCoords(rMm, zMm) {
    if (this.selectedIndex < 0 || this.selectedIndex >= this.points.length) return;
    const pt = this.points[this.selectedIndex];
    const isFirst = this.selectedIndex === 0;
    if (Number.isFinite(rMm)) {
      pt.r = round1(clamp(rMm, MIN_R_MM, MAX_R_MM));
    }
    if (!isFirst && Number.isFinite(zMm)) {
      pt.z = round1(clamp(zMm, 2, MAX_Z_MM));
    }
    this.normalizePointsPreservingSelection(pt);
    this.draw();
    this.emitChange();
  }

  smoothCurve() {
    if (this.points.length < 3) return;
    this.normalizePointsPreservingSelection();
    const prevR = this.points.map((p) => p.r);
    for (let i = 1; i < this.points.length - 1; i++) {
      const smoothed = 0.25 * prevR[i - 1] + 0.5 * prevR[i] + 0.25 * prevR[i + 1];
      this.points[i].r = round1(clamp(smoothed, MIN_R_MM, MAX_R_MM));
    }
    this.draw();
    this.emitChange();
  }

  evenZSpacing() {
    if (this.points.length < 3) return;
    this.normalizePointsPreservingSelection();
    const maxZ = this.points[this.points.length - 1].z;
    const segs = this.points.length - 1;
    for (let i = 1; i < segs; i++) {
      this.points[i].z = round1((maxZ * i) / segs);
    }
    this.draw();
    this.emitChange();
  }

  flipVertical() {
    if (this.points.length < 2) return;
    this.normalizePointsPreservingSelection();
    const maxZ = this.points[this.points.length - 1].z;
    const tracked = this.selectedIndex >= 0 ? this.points[this.selectedIndex] : null;
    for (let i = 0; i < this.points.length; i++) {
      this.points[i].z = round1(Math.max(0, maxZ - this.points[i].z));
    }
    this.normalizePointsPreservingSelection(tracked);
    this.draw();
    this.emitChange();
  }

  getPlotBox() {
    const plotW = Math.max(40, this.cssWidth - PAD.left - PAD.right);
    const plotH = Math.max(40, this.cssHeight - PAD.top - PAD.bottom);
    const cx = PAD.left + plotW * 0.5;
    const halfW = plotW * 0.5;
    return { plotW, plotH, cx, halfW };
  }

  toCanvas(r, z, side = 1) {
    const { plotH, cx, halfW } = this.getPlotBox();
    return {
      x: cx + side * (r / MAX_R_MM) * halfW,
      y: PAD.top + plotH - (z / MAX_Z_MM) * plotH,
    };
  }

  fromCanvas(x, y) {
    const { plotH, cx, halfW } = this.getPlotBox();
    const r = clamp((Math.abs(x - cx) / halfW) * MAX_R_MM, MIN_R_MM, MAX_R_MM);
    const z = clamp(((PAD.top + plotH - y) / plotH) * MAX_Z_MM, 0, MAX_Z_MM);
    return { r, z };
  }

  getPointerCoords(evt) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: evt.clientX - rect.left,
      y: evt.clientY - rect.top,
    };
  }

  findHitIndex(x, y) {
    let best = -1;
    let bestDist = 13;
    for (let i = 0; i < this.points.length; i++) {
      const pt = this.toCanvas(this.points[i].r, this.points[i].z, 1);
      const d = Math.hypot(pt.x - x, pt.y - y);
      if (d <= bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  bindEvents() {
    this.canvas.addEventListener("pointerdown", (evt) => {
      if (evt.button !== 0) return;
      const { x, y } = this.getPointerCoords(evt);
      const hit = this.findHitIndex(x, y);
      if (hit >= 0) {
        this.dragIndex = hit;
        this.selectedIndex = hit;
        this.lastSnapKey = "";
        this.canvas.focus({ preventScroll: true });
        this.canvas.setPointerCapture(evt.pointerId);
        this.draw();
        this.emitUiSync();
      } else {
        if (this.selectedIndex !== -1) {
          this.selectedIndex = -1;
          this.draw();
          this.emitUiSync();
        }
      }
    });

    this.canvas.addEventListener("pointermove", (evt) => {
      const { x, y } = this.getPointerCoords(evt);
      if (this.dragIndex >= 0) {
        const raw = this.fromCanvas(x, y);
        const lockZZero = this.dragIndex === 0;
        const next = this.snapPoint(raw.r, raw.z, lockZZero);

        if (this.snapEnabled) {
          const snapKey = `${next.r.toFixed(1)},${next.z.toFixed(1)}`;
          this.activeSnapCrosshair = { r: next.r, z: next.z };
          if (snapKey !== this.lastSnapKey) {
            this.lastSnapKey = snapKey;
            if (this.onSnapTick) {
              this.onSnapTick(clamp(next.z / MAX_Z_MM, 0, 1));
            }
          }
        } else {
          this.activeSnapCrosshair = null;
        }

        this.points[this.dragIndex] = next;
        this.draw();
        this.emitChange();
      } else {
        const hit = this.findHitIndex(x, y);
        if (hit !== this.hoverIndex) {
          this.hoverIndex = hit;
          this.canvas.style.cursor = hit >= 0 ? "grab" : "crosshair";
          this.draw();
        }
      }
    });

    const finishDrag = (evt) => {
      if (this.dragIndex < 0) return;
      const tracked = this.points[this.dragIndex];
      this.dragIndex = -1;
      this.activeSnapCrosshair = null;
      this.lastSnapKey = "";
      try {
        this.canvas.releasePointerCapture(evt.pointerId);
      } catch (_err) {}
      this.normalizePointsPreservingSelection(tracked);
      this.draw();
      this.emitChange();
    };

    this.canvas.addEventListener("pointerup", finishDrag);
    this.canvas.addEventListener("pointercancel", finishDrag);

    this.canvas.addEventListener("dblclick", (evt) => {
      if (this.points.length >= 12) return;
      const { x, y } = this.getPointerCoords(evt);
      const raw = this.fromCanvas(x, y);
      const next = this.snapPoint(raw.r, raw.z, false);
      if (next.z < 4) next.z = 4;
      this.points.push(next);
      this.normalizePointsPreservingSelection(next);
      this.canvas.focus({ preventScroll: true });
      if (this.snapEnabled && this.onSnapTick) {
        this.onSnapTick(clamp(next.z / MAX_Z_MM, 0, 1));
      }
      this.draw();
      this.emitChange();
    });

    this.canvas.addEventListener("contextmenu", (evt) => {
      evt.preventDefault();
      if (this.points.length <= 2) return;
      const { x, y } = this.getPointerCoords(evt);
      const hit = this.findHitIndex(x, y);
      // Protect first (base) and last (rim) endpoints
      if (hit > 0 && hit < this.points.length - 1) {
        this.points.splice(hit, 1);
        if (this.selectedIndex === hit) this.selectedIndex = -1;
        else if (this.selectedIndex > hit) this.selectedIndex -= 1;
        this.draw();
        this.emitChange();
      }
    });

    this.canvas.addEventListener("keydown", (evt) => {
      if (this.selectedIndex < 0 || this.selectedIndex >= this.points.length) return;
      const step = evt.shiftKey || evt.altKey ? 0.2 : 1.0;
      const pt = this.points[this.selectedIndex];

      if (evt.key === "ArrowUp") {
        evt.preventDefault();
        if (this.selectedIndex > 0) {
          pt.z = round1(clamp(pt.z + step, 2, MAX_Z_MM));
          this.normalizePointsPreservingSelection(pt);
          this.draw();
          this.emitChange();
        }
      } else if (evt.key === "ArrowDown") {
        evt.preventDefault();
        if (this.selectedIndex > 0) {
          pt.z = round1(clamp(pt.z - step, 2, MAX_Z_MM));
          this.normalizePointsPreservingSelection(pt);
          this.draw();
          this.emitChange();
        }
      } else if (evt.key === "ArrowRight") {
        evt.preventDefault();
        pt.r = round1(clamp(pt.r + step, MIN_R_MM, MAX_R_MM));
        this.draw();
        this.emitChange();
      } else if (evt.key === "ArrowLeft") {
        evt.preventDefault();
        pt.r = round1(clamp(pt.r - step, MIN_R_MM, MAX_R_MM));
        this.draw();
        this.emitChange();
      } else if (evt.key === "Delete" || evt.key === "Backspace") {
        evt.preventDefault();
        if (
          this.points.length > 2 &&
          this.selectedIndex > 0 &&
          this.selectedIndex < this.points.length - 1
        ) {
          this.points.splice(this.selectedIndex, 1);
          this.selectedIndex = Math.min(this.selectedIndex, this.points.length - 2);
          this.draw();
          this.emitChange();
        }
      }
    });
  }

  emitUiSync() {
    if (this.onUiSync) {
      this.onUiSync(this.getMetrics());
    }
  }

  emitChange() {
    this.emitUiSync();
    if (this.onChange) {
      this.onChange(this.getFlatControlPoints());
    }
  }

  getPalette() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    if (isDark) {
      return {
        bg: "#13151a",
        gridMinor: "rgba(241, 242, 246, 0.055)",
        gridMajor: "rgba(241, 242, 246, 0.13)",
        axis: "rgba(241, 242, 246, 0.30)",
        rulerText: "#8b8f9e",
        accent: "#6d62f7",
        accentFill: "rgba(109, 98, 247, 0.14)",
        mirrorStroke: "rgba(109, 98, 247, 0.45)",
        warn: "#f5b942",
        err: "#f87171",
        polyGuide: "rgba(241, 242, 246, 0.16)",
        nodeFill: "#22242c",
        nodeStroke: "#c6c1ff",
        nodeActiveFill: "#ffffff",
        crosshair: "rgba(198, 193, 255, 0.55)",
        calloutBg: "rgba(24, 25, 30, 0.92)",
        calloutBorder: "rgba(255, 255, 255, 0.16)",
        calloutText: "#f1f2f6",
      };
    }
    return {
      bg: "#faf9f6",
      gridMinor: "rgba(28, 28, 31, 0.055)",
      gridMajor: "rgba(28, 28, 31, 0.13)",
      axis: "rgba(28, 28, 31, 0.28)",
      rulerText: "#6e6c66",
      accent: "#5b4be8",
      accentFill: "rgba(91, 75, 232, 0.10)",
      mirrorStroke: "rgba(91, 75, 232, 0.42)",
      warn: "#d97706",
      err: "#c93333",
      polyGuide: "rgba(28, 28, 31, 0.15)",
      nodeFill: "#ffffff",
      nodeStroke: "#5b4be8",
      nodeActiveFill: "#5b4be8",
      crosshair: "rgba(91, 75, 232, 0.48)",
      calloutBg: "rgba(255, 255, 255, 0.94)",
      calloutBorder: "rgba(0, 0, 0, 0.14)",
      calloutText: "#1c1c1f",
    };
  }

  draw() {
    this.syncCanvasResolution();
    const ctx = this.ctx;
    const cw = this.cssWidth;
    const ch = this.cssHeight;
    const pal = this.getPalette();
    const { plotH, cx } = this.getPlotBox();

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Drafting Board Background
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, cw, ch);

    // 2. Engineering Grid (Adapts density to gridStepMm)
    const minorStep = this.gridStepMm === 1 ? 5 : this.gridStepMm;
    const majorStep = minorStep === 5 ? 25 : 50;

    ctx.lineWidth = 1;
    // Vertical R lines (symmetric left & right)
    for (let r = minorStep; r <= MAX_R_MM; r += minorStep) {
      const isMajor = r % majorStep === 0;
      ctx.strokeStyle = isMajor ? pal.gridMajor : pal.gridMinor;
      for (const side of [-1, 1]) {
        const p0 = this.toCanvas(r, 0, side);
        const p1 = this.toCanvas(r, MAX_Z_MM, side);
        ctx.beginPath();
        ctx.moveTo(Math.round(p0.x) + 0.5, PAD.top);
        ctx.lineTo(Math.round(p1.x) + 0.5, PAD.top + plotH);
        ctx.stroke();
      }
    }
    // Horizontal Z lines
    for (let z = 0; z <= MAX_Z_MM; z += minorStep) {
      const isMajor = z % majorStep === 0;
      ctx.strokeStyle = isMajor ? pal.gridMajor : pal.gridMinor;
      const pL = this.toCanvas(MAX_R_MM, z, -1);
      const pR = this.toCanvas(MAX_R_MM, z, 1);
      const yPx = Math.round(pL.y) + 0.5;
      ctx.beginPath();
      ctx.moveTo(pL.x, yPx);
      ctx.lineTo(pR.x, yPx);
      ctx.stroke();
    }

    // 3. Center Vertical Symmetry Axis (R = 0)
    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, PAD.top);
    ctx.lineTo(Math.round(cx) + 0.5, PAD.top + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4. Rulers & Axis Labels
    ctx.fillStyle = pal.rulerText;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let z = 0; z <= 250; z += 50) {
      const p = this.toCanvas(0, z, 1);
      ctx.fillText(String(z), PAD.left - 5, p.y);
    }
    ctx.textAlign = "left";
    ctx.fillText("Z", 6, PAD.top - 10);

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const bottomY = PAD.top + plotH + 6;
    ctx.fillText("0", cx, bottomY);
    const pR100 = this.toCanvas(100, 0, 1);
    const pL100 = this.toCanvas(100, 0, -1);
    ctx.fillText("R100", pR100.x, bottomY);
    ctx.fillText("R100", pL100.x, bottomY);

    // 5. Evaluate Smooth Catmull-Rom Profile Samples
    const sorted = this.getSortedPoints();
    const steps = 64;
    const samples = [];
    for (let i = 0; i <= steps; i++) {
      samples.push(this.evalCatmullRom(sorted, i / steps));
    }

    // 6. Symmetric Vessel Cross-Section Fill
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const c = this.toCanvas(samples[i].r, samples[i].z, 1);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    }
    for (let i = samples.length - 1; i >= 0; i--) {
      const c = this.toCanvas(samples[i].r, samples[i].z, -1);
      ctx.lineTo(c.x, c.y);
    }
    ctx.closePath();
    ctx.fillStyle = pal.accentFill;
    ctx.fill();

    // 6B. Optional Bottom Floor / Lamp Base Plate Cross-Section Preview
    const bp = this.bottomPreview;
    if (bp && bp.mode > 0 && sorted.length >= 2) {
      const baseR = sorted[0].r;
      const yBot = this.toCanvas(0, 0, 1).y;
      const yTopReal = this.toCanvas(0, bp.thicknessMm, 1).y;
      const barH = Math.max(5, yBot - yTopReal);
      const yTop = yBot - barH;
      const xLeft = this.toCanvas(baseR, 0, -1).x;
      const xRight = this.toCanvas(baseR, 0, 1).x;

      if (bp.mode === 1) {
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(xLeft, yTop, xRight - xLeft, barH);
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(xLeft, yTop, xRight - xLeft, barH);
      } else if (bp.mode === 2) {
        const maxHoleR = Math.max(0, baseR - 2.7);
        const holeR = Math.min(bp.holeDiameterMm * 0.5, maxHoleR);
        const xHoleL = this.toCanvas(holeR, 0, -1).x;
        const xHoleR = this.toCanvas(holeR, 0, 1).x;

        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.72;
        if (xHoleL > xLeft) ctx.fillRect(xLeft, yTop, xHoleL - xLeft, barH);
        if (xRight > xHoleR) ctx.fillRect(xHoleR, yTop, xRight - xHoleR, barH);
        ctx.globalAlpha = 1.0;

        // Hollow center cutout indicator
        ctx.fillStyle = pal.bg;
        ctx.fillRect(xHoleL, yTop, xHoleR - xHoleL, barH);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(xHoleL, yTop, xHoleR - xHoleL, barH);
        ctx.setLineDash([]);

        // Center hole diameter label
        ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillStyle = pal.calloutText;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(`Ø ${(holeR * 2).toFixed(0)}mm`, cx, yTop - 3);
      }
    }

    // 7. Left Mirrored Contour (Reference Silhouette)
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const c = this.toCanvas(samples[i].r, samples[i].z, -1);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    }
    ctx.strokeStyle = pal.mirrorStroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 8. Control Polygon Guide (Right Side)
    ctx.strokeStyle = pal.polyGuide;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    sorted.forEach((p, idx) => {
      const c = this.toCanvas(p.r, p.z, 1);
      if (idx === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 9. Right Interactive Curve with Real-Time Overhang Color Coding
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const dr = Math.abs(b.r - a.r);
      const dz = Math.max(1e-4, Math.abs(b.z - a.z));
      const deg = (Math.atan2(dr, dz) * 180) / Math.PI;
      ctx.strokeStyle = deg > 58 ? pal.err : deg > 45 ? pal.warn : pal.accent;

      const ca = this.toCanvas(a.r, a.z, 1);
      const cb = this.toCanvas(b.r, b.z, 1);
      ctx.beginPath();
      ctx.moveTo(ca.x, ca.y);
      ctx.lineTo(cb.x, cb.y);
      ctx.stroke();
    }

    // 10. Active Grid Snap Crosshair
    if (this.activeSnapCrosshair) {
      const sc = this.toCanvas(this.activeSnapCrosshair.r, this.activeSnapCrosshair.z, 1);
      ctx.strokeStyle = pal.crosshair;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(PAD.left, Math.round(sc.y) + 0.5);
      ctx.lineTo(cw - PAD.right, Math.round(sc.y) + 0.5);
      ctx.moveTo(Math.round(sc.x) + 0.5, PAD.top);
      ctx.lineTo(Math.round(sc.x) + 0.5, PAD.top + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 11. Top & Bottom Live Dimension Callouts
    const basePt = sorted[0];
    const topPt = sorted[sorted.length - 1];
    if (topPt && basePt) {
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = pal.rulerText;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `H ${(topPt.z).toFixed(0)} · Top Ø${(topPt.r * 2).toFixed(0)} · Base Ø${(basePt.r * 2).toFixed(0)}`,
        cw - PAD.right,
        PAD.top - 10
      );
    }

    // 12. Interactive Control Nodes (Right Side)
    this.points.forEach((p, idx) => {
      const c = this.toCanvas(p.r, p.z, 1);
      const isSelected = idx === this.selectedIndex;
      const isDragged = idx === this.dragIndex;
      const isHovered = idx === this.hoverIndex;

      if (isSelected || isDragged) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(c.x, c.y, isDragged ? 5.6 : isSelected || isHovered ? 5.0 : 4.2, 0, Math.PI * 2);
      ctx.fillStyle = isSelected || isDragged ? pal.nodeActiveFill : pal.nodeFill;
      ctx.fill();
      ctx.strokeStyle = pal.nodeStroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // 13. Floating Callout Pill Next to Selected / Dragged Node
    const focusIdx = this.dragIndex >= 0 ? this.dragIndex : this.selectedIndex;
    if (focusIdx >= 0 && focusIdx < this.points.length) {
      const fp = this.points[focusIdx];
      const fc = this.toCanvas(fp.r, fp.z, 1);
      const label = `#${focusIdx + 1} R${fp.r.toFixed(1)} Z${fp.z.toFixed(1)}`;
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(label).width;
      const boxW = tw + 10;
      const boxH = 18;
      let bx = fc.x - boxW - 10;
      if (bx < PAD.left + 2) bx = Math.min(cw - PAD.right - boxW, fc.x + 10);
      const by = clamp(fc.y - boxH / 2, PAD.top + 2, PAD.top + plotH - boxH - 2);

      ctx.fillStyle = pal.calloutBg;
      ctx.strokeStyle = pal.calloutBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, boxW, boxH, 5);
      else ctx.rect(bx, by, boxW, boxH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.calloutText;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, bx + 5, by + boxH / 2);
    }

    ctx.restore();
  }

  evalCatmullRom(pts, uNorm) {
    const n = pts.length;
    if (n === 2) {
      return {
        r: pts[0].r + (pts[1].r - pts[0].r) * uNorm,
        z: pts[0].z + (pts[1].z - pts[0].z) * uNorm,
      };
    }
    const segCount = n - 1;
    const u = uNorm * segCount;
    const seg = Math.min(segCount - 1, Math.floor(u));
    const t = Math.min(1, Math.max(0, u - seg));

    const p0 = seg === 0 ? pts[0] : pts[seg - 1];
    const p1 = pts[seg];
    const p2 = pts[seg + 1];
    const p3 = seg + 2 >= n ? pts[n - 1] : pts[seg + 2];

    return {
      r: Math.max(2, catmullRom1D(p0.r, p1.r, p2.r, p3.r, t)),
      z: Math.max(0, catmullRom1D(p0.z, p1.z, p2.z, p3.z, t)),
    };
  }
}

function catmullRom1D(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}
