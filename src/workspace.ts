export interface RuleSet {
  influence: number;
  growth: number;
  threshold: number;
  mutation: number;
}

export interface UnitState {
  energy: number;
  structure: number;
  age: number;
}

export type StateLabel = "GROW" | "HOLD" | "FADE" | "SHIFT";
export type ShapeMode = "columns" | "terraces" | "ribs";

export interface WorldSnapshot {
  generation: number;
  units: UnitState[];
  labels: StateLabel[];
}

const STATE_HEX: Record<StateLabel, string> = {
  GROW: "#5eead4",
  HOLD: "#e2e8f0",
  SHIFT: "#fbbf24",
  FADE: "#475569",
};

const STATE_RGB: Record<StateLabel, [number, number, number]> = {
  GROW: [0.369, 0.918, 0.831],
  HOLD: [0.886, 0.910, 0.941],
  SHIFT: [0.984, 0.749, 0.141],
  FADE: [0.278, 0.333, 0.412],
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hashPrompt(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

export function parsePromptRules(text: string, base: RuleSet): RuleSet {
  const t = text.toLowerCase();
  let { influence, growth, threshold, mutation } = base;

  if (/\b(chaotic|wild|storm|unstable|glitch)\b/.test(t)) mutation += 0.06;
  if (/\b(calm|still|quiet|zen|minimal)\b/.test(t)) {
    mutation = Math.max(0.001, mutation - 0.02);
    influence += 0.1;
  }
  if (/\b(tall|spire|tower|cathedral|peak|soar)\b/.test(t)) {
    growth += 0.05;
    threshold -= 0.08;
  }
  if (/\b(decay|ruin|erode|fade|ash|dead)\b/.test(t)) {
    growth -= 0.04;
    threshold += 0.12;
  }
  if (/\b(dense|wall|citadel|packed|forest)\b/.test(t)) influence += 0.18;
  if (/\b(sparse|open|desert|flat|low)\b/.test(t)) {
    influence -= 0.08;
    threshold += 0.08;
  }

  return {
    influence: clamp(influence, 0.02, 0.85),
    growth: clamp(growth, -0.05, 0.2),
    threshold: clamp(threshold, 0.15, 0.85),
    mutation: clamp(mutation, 0.001, 0.25),
  };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSeed(seed: number, count = 18): UnitState[] {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    energy: rng(),
    structure: rng(),
    age: 0,
  }));
}

export function stepUnits(units: UnitState[], rules: RuleSet, rng: () => number): UnitState[] {
  return units.map((u, i) => {
    const neighbors: UnitState[] = [];
    if (i > 0) neighbors.push(units[i - 1]);
    if (i < units.length - 1) neighbors.push(units[i + 1]);
    const avg = neighbors.reduce((s, n) => s + n.energy, 0) / Math.max(1, neighbors.length);

    const jitter = (rng() - 0.5) * (0.05 + rules.mutation);
    const energy = clamp(
      u.energy * (1 - rules.influence) +
        avg * rules.influence +
        (u.structure - 0.5) * rules.growth +
        jitter,
      0,
      1
    );
    const structure = clamp(u.structure + (energy - rules.threshold) * 0.06, 0, 1);
    return { energy, structure, age: u.age + 1 };
  });
}

export function classify(u: UnitState): StateLabel {
  if (u.energy > 0.72 && u.structure > 0.6) return "GROW";
  if (u.structure > 0.65) return "HOLD";
  if (u.energy < 0.25) return "FADE";
  return "SHIFT";
}

export function simulateHistory(seed: number, generations: number, rules: RuleSet): WorldSnapshot[] {
  const rng = mulberry32(seed);
  let units = createSeed(seed, 18);
  const history: WorldSnapshot[] = [{ generation: 0, units, labels: units.map(classify) }];
  for (let g = 1; g <= generations; g++) {
    units = stepUnits(units, rules, rng);
    history.push({ generation: g, units, labels: units.map(classify) });
  }
  return history;
}

export function buildFieldGlb(
  units: UnitState[],
  labels: StateLabel[],
  shape: ShapeMode
): Uint8Array {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const baseTris = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2, 3, 2, 6, 3, 6, 7, 0, 4, 5, 0, 5, 1,
  ];

  units.forEach((u, i) => {
    const h = Math.max(0.15, u.structure * 3.0);
    const [r, g, b] = STATE_RGB[labels[i] ?? "SHIFT"];
    const xCenter = i * 1.2;

    let verts: [number, number, number][];
    if (shape === "terraces") {
      const halfW = 0.58;
      const halfD = 0.6 + u.energy * 1.1;
      const yBase = Math.max(0, h - 0.55);
      verts = [
        [xCenter - halfW, yBase, -halfD], [xCenter + halfW, yBase, -halfD],
        [xCenter + halfW, h, -halfD],     [xCenter - halfW, h, -halfD],
        [xCenter - halfW, yBase, halfD],  [xCenter + halfW, yBase, halfD],
        [xCenter + halfW, h, halfD],      [xCenter - halfW, h, halfD],
      ];
    } else if (shape === "ribs") {
      const halfW = 0.14;
      const halfD = 0.4 + u.energy * 1.3;
      const tilt = (u.energy - 0.5) * 0.65;
      verts = [
        [xCenter - halfW, 0, -halfD],        [xCenter + halfW, 0, -halfD],
        [xCenter + halfW + tilt, h, -halfD], [xCenter - halfW + tilt, h, -halfD],
        [xCenter - halfW, 0, halfD],         [xCenter + halfW, 0, halfD],
        [xCenter + halfW + tilt, h, halfD],  [xCenter - halfW + tilt, h, halfD],
      ];
    } else {
      const halfW = 0.4;
      const halfD = 0.4;
      verts = [
        [xCenter - halfW, 0, -halfD], [xCenter + halfW, 0, -halfD],
        [xCenter + halfW, h, -halfD], [xCenter - halfW, h, -halfD],
        [xCenter - halfW, 0, halfD],  [xCenter + halfW, 0, halfD],
        [xCenter + halfW, h, halfD],  [xCenter - halfW, h, halfD],
      ];
    }

    for (const [vx, vy, vz] of verts) {
      positions.push(vx, vy, vz);
      colors.push(r, g, b);
      if (vx < minX) minX = vx;
      if (vy < minY) minY = vy;
      if (vz < minZ) minZ = vz;
      if (vx > maxX) maxX = vx;
      if (vy > maxY) maxY = vy;
      if (vz > maxZ) maxZ = vz;
    }

    for (const t of baseTris) indices.push(vOffset + t);
    vOffset += 8;
  });

  const posBuf = new Float32Array(positions);
  const colBuf = new Float32Array(colors);
  const idxBuf = new Uint16Array(indices);
  const pad4 = (n: number) => (n + 3) & ~3;

  const posBytes = new Uint8Array(posBuf.buffer);
  const colBytes = new Uint8Array(colBuf.buffer);
  const idxBytes = new Uint8Array(idxBuf.buffer);

  const colOffset = pad4(posBytes.length);
  const idxOffset = pad4(colOffset + colBytes.length);
  const binLen = pad4(idxOffset + idxBytes.length);

  const bin = new Uint8Array(binLen);
  bin.set(posBytes, 0);
  bin.set(colBytes, colOffset);
  bin.set(idxBytes, idxOffset);

  const gltf = {
    asset: { version: "2.0", generator: "world-engine-ts-workspace-v2" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "EmergentField" }],
    materials: [
      {
        name: "StateVertexColorMaterial",
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.05,
          roughnessFactor: 0.75,
        },
      },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, COLOR_0: 1 },
            indices: 2,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: colOffset, byteLength: colBytes.length, target: 34962 },
      { buffer: 0, byteOffset: idxOffset, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: positions.length / 3,
        type: "VEC3",
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: colors.length / 3,
        type: "VEC3",
      },
      {
        bufferView: 2,
        componentType: 5123,
        count: indices.length,
        type: "SCALAR",
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonLen = pad4(jsonRaw.length);
  const json = new Uint8Array(jsonLen).fill(0x20);
  json.set(jsonRaw, 0);

  const totalLen = 12 + 8 + jsonLen + 8 + binLen;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, jsonLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  view.setUint32(20 + jsonLen, binLen, true);
  view.setUint32(24 + jsonLen, 0x004e4942, true);
  out.set(bin, 28 + jsonLen);
  return out;
}

function drawSilhouette(
  canvas: HTMLCanvasElement,
  snap: WorldSnapshot,
  yaw: number,
  shape: ShapeMode
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, w, h);

  const count = snap.units.length;
  const padX = 16;
  const baseY = h - 22;
  const usableW = w - padX * 2;
  const barW = usableW / count;
  const skew = Math.sin(yaw) * 6;

  snap.units.forEach((u, i) => {
    const barH = Math.max(6, u.structure * (h - 48));
    const x = padX + i * barW + (i - count / 2) * (skew * 0.04);
    ctx.fillStyle = STATE_HEX[snap.labels[i]];

    if (shape === "terraces") {
      const slabH = Math.max(8, barH * 0.35);
      ctx.fillRect(x, baseY - barH, Math.max(4, barW - 1), slabH);
    } else if (shape === "ribs") {
      const tilt = (u.energy - 0.5) * 14;
      ctx.beginPath();
      ctx.moveTo(x + 2, baseY);
      ctx.lineTo(x + Math.max(4, barW * 0.32), baseY);
      ctx.lineTo(x + Math.max(4, barW * 0.32) + tilt, baseY - barH);
      ctx.lineTo(x + 2 + tilt, baseY - barH);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(x, baseY - barH, Math.max(3, barW - 3), barH);
    }
  });
}

function countLabels(labels: StateLabel[]): Record<StateLabel, number> {
  return labels.reduce(
    (acc, l) => ((acc[l] += 1), acc),
    { GROW: 0, HOLD: 0, SHIFT: 0, FADE: 0 }
  );
}

function downloadGlb(name: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes], { type: "model/gltf-binary" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.glb`;
  a.click();
  URL.revokeObjectURL(url);
}

function initWorkspace(): void {
  const promptInput = document.getElementById("prompt") as HTMLInputElement;
  const seedInput = document.getElementById("seed") as HTMLInputElement;
  const genInput = document.getElementById("generations") as HTMLInputElement;
  const shapeSelect = document.getElementById("shape") as HTMLSelectElement;
  const scrubInput = document.getElementById("scrub") as HTMLInputElement;
  const yawInput = document.getElementById("yaw") as HTMLInputElement;
  const runBtn = document.getElementById("run-btn") as HTMLButtonElement;

  const basePresets: Record<string, RuleSet> = {
    world_a: { influence: 0.15, growth: 0.04, threshold: 0.5, mutation: 0.001 },
    world_b: { influence: 0.25, growth: 0.06, threshold: 0.45, mutation: 0.015 },
    world_c: { influence: 0.35, growth: 0.02, threshold: 0.55, mutation: 0.05 },
  };

  let histories: Record<string, WorldSnapshot[]> = {};

  const render = () => {
    const g = Math.min(Number(scrubInput.value) || 0, Number(genInput.value) || 40);
    const yaw = Number(yawInput.value) || 0;
    const shape = (shapeSelect.value as ShapeMode) || "columns";
    (document.getElementById("scrub-val") as HTMLElement).textContent = `Gen ${g}`;

    for (const key of Object.keys(basePresets)) {
      const snap = histories[key]?.[g] ?? histories[key]?.[histories[key].length - 1];
      if (!snap) continue;
      const canvas = document.getElementById(`canvas-${key}`) as HTMLCanvasElement;
      const stats = document.getElementById(`stats-${key}`) as HTMLElement;
      drawSilhouette(canvas, snap, yaw, shape);
      const counts = countLabels(snap.labels);
      stats.textContent = `GROW ${counts.GROW} · HOLD ${counts.HOLD} · SHIFT ${counts.SHIFT} · FADE ${counts.FADE}`;
    }
  };

  const recompute = () => {
    const prompt = promptInput.value.trim();
    const seed = prompt ? hashPrompt(prompt) : Number(seedInput.value) || 42;
    if (prompt) seedInput.value = String(seed);
    const gens = clamp(Number(genInput.value) || 40, 1, 200);

    histories = {};
    for (const [key, base] of Object.entries(basePresets)) {
      const rules = prompt ? parsePromptRules(prompt, base) : base;
      histories[key] = simulateHistory(seed, gens, rules);
    }

    scrubInput.max = String(gens);
    scrubInput.value = String(gens);
    render();
  };

  runBtn.addEventListener("click", recompute);
  shapeSelect.addEventListener("change", render);
  scrubInput.addEventListener("input", render);
  yawInput.addEventListener("input", render);
  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") recompute();
  });

  for (const key of Object.keys(basePresets)) {
    const btn = document.getElementById(`export-${key}`) as HTMLButtonElement;
    btn.addEventListener("click", () => {
      const g = Number(scrubInput.value) || 40;
      const snap = histories[key]?.[g] ?? histories[key]?.[histories[key].length - 1];
      if (!snap) return;
      const shape = (shapeSelect.value as ShapeMode) || "columns";
      downloadGlb(`${key}_${shape}`, buildFieldGlb(snap.units, snap.labels, shape));
    });
  }

  recompute();
}

window.addEventListener("DOMContentLoaded", initWorkspace);
