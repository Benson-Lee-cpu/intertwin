const MAX_R_MM = 115;
const MAX_Z_MM = 220;
const PAD = { left: 26, right: 12, top: 12, bottom: 20 };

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

/**
 * Interactive 2D (Radius, Z) vessel profile editor backed by an HTML5 Canvas.
 */
export class ProfileEditor {
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onChange = onChange;
    this.points = VESSEL_PRESETS.organic_torso.map((p) => ({ ...p }));
    this.dragIndex = -1;
    this.hoverIndex = -1;

    this.bindEvents();
    this.draw();
  }

  setPreset(name, perturbMm = 0) {
    const preset = VESSEL_PRESETS[name];
    if (!preset) return;
    this.points = preset.map((p, idx) => {
      const jitterR = perturbMm > 0 && idx > 0 ? (Math.random() * 2 - 1) * perturbMm : 0;
      return {
        r: Math.min(88, Math.max(16, p.r + jitterR)),
        z: idx === 0 ? 0 : p.z,
      };
    });
    this.draw();
    this.emitChange();
  }

  getFlatControlPoints() {
    const sorted = [...this.points].sort((a, b) => a.z - b.z);
    const flat = new Float32Array(sorted.length * 2);
    sorted.forEach((p, i) => {
      flat[i * 2] = p.r;
      flat[i * 2 + 1] = p.z;
    });
    return flat;
  }

  toCanvas(r, z) {
    const w = this.canvas.width - PAD.left - PAD.right;
    const h = this.canvas.height - PAD.top - PAD.bottom;
    return {
      x: PAD.left + (r / MAX_R_MM) * w,
      y: PAD.top + h - (z / MAX_Z_MM) * h,
    };
  }

  fromCanvas(x, y) {
    const w = this.canvas.width - PAD.left - PAD.right;
    const h = this.canvas.height - PAD.top - PAD.bottom;
    const r = Math.min(MAX_R_MM, Math.max(6, ((x - PAD.left) / w) * MAX_R_MM));
    const z = Math.min(MAX_Z_MM, Math.max(0, ((PAD.top + h - y) / h) * MAX_Z_MM));
    return { r, z };
  }

  getPointerCoords(evt) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return {
      x: (evt.clientX - rect.left) * scaleX,
      y: (evt.clientY - rect.top) * scaleY,
    };
  }

  findHitIndex(x, y) {
    for (let i = 0; i < this.points.length; i++) {
      const pt = this.toCanvas(this.points[i].r, this.points[i].z);
      if (Math.hypot(pt.x - x, pt.y - y) <= 9) {
        return i;
      }
    }
    return -1;
  }

  bindEvents() {
    this.canvas.addEventListener("pointerdown", (evt) => {
      if (evt.button !== 0) return;
      const { x, y } = this.getPointerCoords(evt);
      const hit = this.findHitIndex(x, y);
      if (hit >= 0) {
        this.dragIndex = hit;
        this.canvas.setPointerCapture(evt.pointerId);
      }
    });

    this.canvas.addEventListener("pointermove", (evt) => {
      const { x, y } = this.getPointerCoords(evt);
      if (this.dragIndex >= 0) {
        const next = this.fromCanvas(x, y);
        if (this.dragIndex === 0) {
          next.z = 0;
        }
        this.points[this.dragIndex] = next;
        this.draw();
        this.emitChange();
      } else {
        const hit = this.findHitIndex(x, y);
        if (hit !== this.hoverIndex) {
          this.hoverIndex = hit;
          this.draw();
        }
      }
    });

    this.canvas.addEventListener("pointerup", (evt) => {
      if (this.dragIndex >= 0) {
        this.points.sort((a, b) => a.z - b.z);
        this.points[0].z = 0;
        this.dragIndex = -1;
        this.canvas.releasePointerCapture(evt.pointerId);
        this.draw();
        this.emitChange();
      }
    });

    this.canvas.addEventListener("dblclick", (evt) => {
      if (this.points.length >= 12) return;
      const { x, y } = this.getPointerCoords(evt);
      const next = this.fromCanvas(x, y);
      this.points.push(next);
      this.points.sort((a, b) => a.z - b.z);
      this.points[0].z = 0;
      this.draw();
      this.emitChange();
    });

    this.canvas.addEventListener("contextmenu", (evt) => {
      evt.preventDefault();
      if (this.points.length <= 2) return;
      const { x, y } = this.getPointerCoords(evt);
      const hit = this.findHitIndex(x, y);
      if (hit > 0) {
        this.points.splice(hit, 1);
        this.draw();
        this.emitChange();
      }
    });
  }

  emitChange() {
    if (this.onChange) {
      this.onChange(this.getFlatControlPoints());
    }
  }

  draw() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    ctx.strokeStyle = "#1d2229";
    ctx.lineWidth = 1;
    for (let r = 0; r <= MAX_R_MM; r += 25) {
      const p0 = this.toCanvas(r, 0);
      const p1 = this.toCanvas(r, MAX_Z_MM);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    for (let z = 0; z <= MAX_Z_MM; z += 40) {
      const p0 = this.toCanvas(0, z);
      const p1 = this.toCanvas(MAX_R_MM, z);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    const axisBot = this.toCanvas(0, 0);
    const axisTop = this.toCanvas(0, MAX_Z_MM);
    ctx.strokeStyle = "#3c4654";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(axisBot.x, axisBot.y);
    ctx.lineTo(axisTop.x, axisTop.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#6e7987";
    ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("Z", 8, PAD.top + 8);
    ctx.fillText("R (mm)", cw - 42, ch - 5);

    const sorted = [...this.points].sort((a, b) => a.z - b.z);

    ctx.strokeStyle = "#3ea8d8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const pt = this.evalCatmullRom(sorted, i / steps);
      const c = this.toCanvas(pt.r, pt.z);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(232, 131, 58, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    sorted.forEach((p, idx) => {
      const c = this.toCanvas(p.r, p.z);
      if (idx === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();

    this.points.forEach((p, idx) => {
      const c = this.toCanvas(p.r, p.z);
      const active = idx === this.dragIndex || idx === this.hoverIndex;
      ctx.fillStyle = active ? "#ffffff" : "#e8833a";
      ctx.beginPath();
      ctx.arc(c.x, c.y, active ? 5.5 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#121417";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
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
