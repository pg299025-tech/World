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

export interface WorldSnapshot {
  generation: number;
  units: UnitState[];
  labels: StateLabel[];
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
    const energy = Math.max(
      0,
      Math.min(1, u.energy * (1 - rules.influence) + avg * rules.influence + (u.structure - 0.5) * rules.growth + jitter)
    );
    const structure = Math.max(0, Math.min(1, u.structure + (energy - rules.threshold) * 0.06));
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

export function buildBoxFieldGlb(heights: number[]): Uint8Array {
  const positions: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const baseVerts = [
    [-0.4, 0, -0.4], [0.4, 0, -0.4], [0.4, 1, -0.4], [-0.4, 1, -0.4],
    [-0.4, 0, 0.4], [0.4, 0, 0.4], [0.4, 1, 0.4], [-0.4, 1, 0.4],
  ];
  const baseTris = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2, 3, 2, 6, 3, 6, 7, 0, 4, 5, 0, 5, 1,
  ];

  heights.forEach((h, i) => {
    const x = i * 1.2;
    const yScale = Math.max(0.15, h * 3.0);
    for (const [bx, by, bz] of baseVerts) positions.push(x + bx, by * yScale, bz);
    for (const t of baseTris) indices.push(vOffset + t);
    vOffset += 8;
  });

  const posBuf = new Float32Array(positions);
  const idxBuf = new Uint16Array(indices);
  const pad4 = (n: number) => (n + 3) & ~3;
  const posBytes = new Uint8Array(posBuf.buffer);
  const idxBytes = new Uint8Array(idxBuf.buffer);
  const binLen = pad4(posBytes.length + idxBytes.length);
  const bin = new Uint8Array(binLen);
  bin.set(posBytes, 0);
  bin.set(idxBytes, posBytes.length);

  const gltf = {
    asset: { version: "2.0", generator: "world-engine-ts-workspace" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "EmergentField" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0, componentType: 5126, count: positions.length / 3, type: "VEC3",
        min: [0, 0, -0.4], max: [Math.max(0, (heights.length - 1) * 1.2 + 0.4), 3.0, 0.4],
      },
      { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" },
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

function drawSilhouette(canvas: HTMLCanvasElement, snap: WorldSnapshot, yaw: number): void {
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
    const barH = Math.max(4, u.structure * (h - 48));
    const x = padX + i * barW + (i - count / 2) * (skew * 0.04);
    const label = snap.labels[i];
    ctx.fillStyle =
      label === "GROW" ? "#5eead4" : label === "HOLD" ? "#e2e8f0" : label === "FADE" ? "#475569" : "#fbbf24";
    ctx.fillRect(x, baseY - barH, Math.max(3, barW - 3), barH);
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
  const seedInput = document.getElementById("seed") as HTMLInputElement;
  const genInput = document.getElementById("generations") as HTMLInputElement;
  const scrubInput = document.getElementById("scrub") as HTMLInputElement;
  const yawInput = document.getElementById("yaw") as HTMLInputElement;
  const runBtn = document.getElementById("run-btn") as HTMLButtonElement;

  const presets: Record<string, RuleSet> = {
    world_a: { influence: 0.15, growth: 0.04, threshold: 0.5, mutation: 0.001 },
    world_b: { influence: 0.25, growth: 0.06, threshold: 0.45, mutation: 0.015 },
    world_c: { influence: 0.35, growth: 0.02, threshold: 0.55, mutation: 0.05 },
  };

  let histories: Record<string, WorldSnapshot[]> = {};

  const render = () => {
    const g = Math.min(Number(scrubInput.value) || 0, Number(genInput.value) || 40);
    const yaw = Number(yawInput.value) || 0;
    (document.getElementById("scrub-val") as HTMLElement).textContent = `Gen ${g}`;

    for (const key of Object.keys(presets)) {
      const snap = histories[key]?.[g] ?? histories[key]?.[histories[key].length - 1];
      if (!snap) continue;
      const canvas = document.getElementById(`canvas-${key}`) as HTMLCanvasElement;
      const stats = document.getElementById(`stats-${key}`) as HTMLElement;
      drawSilhouette(canvas, snap, yaw);
      const counts = countLabels(snap.labels);
      stats.textContent = `GROW ${counts.GROW} · HOLD ${counts.HOLD} · SHIFT ${counts.SHIFT} · FADE ${counts.FADE}`;
    }
  };

  const recompute = () => {
    const seed = Number(seedInput.value) || 42;
    const gens = Math.max(1, Math.min(200, Number(genInput.value) || 40));
    histories = {
      world_a: simulateHistory(seed, gens, presets.world_a),
      world_b: simulateHistory(seed, gens, presets.world_b),
      world_c: simulateHistory(seed, gens, presets.world_c),
    };
    scrubInput.max = String(gens);
    scrubInput.value = String(gens);
    render();
  };

  runBtn.addEventListener("click", recompute);
  scrubInput.addEventListener("input", render);
  yawInput.addEventListener("input", render);

  for (const key of Object.keys(presets)) {
    const btn = document.getElementById(`export-${key}`) as HTMLButtonElement;
    btn.addEventListener("click", () => {
      const g = Number(scrubInput.value) || 40;
      const snap = histories[key]?.[g] ?? histories[key]?.[histories[key].length - 1];
      if (!snap) return;
      downloadGlb(key, buildBoxFieldGlb(snap.units.map((u) => u.structure)));
    });
  }

  recompute();
}

window.addEventListener("DOMContentLoaded", initWorkspace);
