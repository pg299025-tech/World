export type ArchetypeId =
  | "terrain_map"
  | "tree_foliage"
  | "nature_rocks"
  | "house_kit"
  | "office_set";

export interface UnitState {
  energy: number;
  structure: number;
  age: number;
}

export type StateLabel = "GROW" | "HOLD" | "FADE" | "SHIFT";

export interface GeneratedAsset {
  id: number;
  seed: number;
  archetype: ArchetypeId;
  units: UnitState[];
  labels: StateLabel[];
  positions: number[];
  colors: number[];
  uvs: number[];
  indices: number[];
  texturePng: Uint8Array;
}

const ARCHETYPES: ArchetypeId[] = [
  "terrain_map",
  "tree_foliage",
  "nature_rocks",
  "house_kit",
  "office_set",
];

const STATE_HEX: Record<StateLabel, string> = {
  GROW: "#4ade80",
  HOLD: "#e2e8f0",
  SHIFT: "#f59e0b",
  FADE: "#64748b",
};

const STATE_RGB: Record<StateLabel, [number, number, number]> = {
  GROW: [0.29, 0.87, 0.5],
  HOLD: [0.89, 0.91, 0.94],
  SHIFT: [0.96, 0.62, 0.04],
  FADE: [0.39, 0.45, 0.55],
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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

function classify(u: UnitState): StateLabel {
  if (u.energy > 0.72 && u.structure > 0.58) return "GROW";
  if (u.structure > 0.66) return "HOLD";
  if (u.energy < 0.25) return "FADE";
  return "SHIFT";
}

function pushBox(
  outPos: number[],
  outCol: number[],
  outUv: number[],
  outIdx: number[],
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  rgb: [number, number, number],
  tiltX = 0,
  tiltZ = 0
): void {
  const base = outPos.length / 3;
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;

  const corners: [number, number, number][] = [
    [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
    [-hx, -hy, hz],  [hx, -hy, hz],  [hx, hy, hz],  [-hx, hy, hz],
  ];

  const uvs: [number, number][] = [
    [0, 0], [1, 0], [1, 1], [0, 1],
    [0, 0], [1, 0], [1, 1], [0, 1],
  ];

  for (let i = 0; i < corners.length; i++) {
    const [x, y, z] = corners[i];
    const yFactor = y > 0 ? 1 : 0;
    outPos.push(
      cx + x + tiltZ * yFactor,
      cy + y,
      cz + z + tiltX * yFactor
    );
    outCol.push(rgb[0], rgb[1], rgb[2]);
    outUv.push(uvs[i][0], uvs[i][1]);
  }

  const tris = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2, 3, 2, 6, 3, 6, 7, 0, 4, 5, 0, 5, 1,
  ];
  for (const t of tris) outIdx.push(base + t);
}

function buildArchetypeMesh(
  archetype: ArchetypeId,
  units: UnitState[],
  labels: StateLabel[],
  rng: () => number
) {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  if (archetype === "terrain_map") {
    const grid = 6;
    for (let z = 0; z < grid; z++) {
      for (let x = 0; x < grid; x++) {
        const idx = (z * grid + x) % units.length;
        const u = units[idx];
        const h = 0.25 + u.structure * 2.2 + rng() * 0.4;
        const rgb: [number, number, number] =
          h > 1.7 ? [0.55, 0.57, 0.6] : h > 0.9 ? [0.22, 0.62, 0.36] : [0.42, 0.34, 0.24];
        pushBox(positions, colors, uvs, indices, (x - 2.5) * 1.15, h * 0.5, (z - 2.5) * 1.15, 1.12, h, 1.12, rgb);
      }
    }
  } else if (archetype === "tree_foliage") {
    const trees = 5;
    for (let t = 0; t < trees; t++) {
      const u = units[t % units.length];
      const tx = (t - 2) * 2.4;
      const tz = (rng() - 0.5) * 2.2;
      const trunkH = 1.1 + u.structure * 1.6;
      pushBox(positions, colors, uvs, indices, tx, trunkH * 0.5, tz, 0.38, trunkH, 0.38, [0.36, 0.24, 0.16]);
      const canopyRgb: [number, number, number] = STATE_RGB[labels[t % labels.length]];
      pushBox(positions, colors, uvs, indices, tx, trunkH + 0.55, tz, 1.85, 1.1, 1.85, canopyRgb, (rng() - 0.5) * 0.25, (rng() - 0.5) * 0.25);
      pushBox(positions, colors, uvs, indices, tx + 0.35, trunkH + 1.25, tz - 0.2, 1.15, 0.85, 1.15, [0.18, 0.68, 0.39]);
    }
  } else if (archetype === "nature_rocks") {
    for (let i = 0; i < 14; i++) {
      const u = units[i % units.length];
      const angle = (i / 14) * Math.PI * 2;
      const radius = 1.2 + rng() * 3.8;
      const sx = 0.5 + u.energy * 1.4;
      const sy = 0.35 + u.structure * 1.3;
      const sz = 0.5 + rng() * 1.2;
      pushBox(
        positions,
        colors,
        uvs,
        indices,
        Math.cos(angle) * radius,
        sy * 0.5,
        Math.sin(angle) * radius,
        sx,
        sy,
        sz,
        [0.44 + rng() * 0.12, 0.46 + rng() * 0.1, 0.49 + rng() * 0.1],
        (rng() - 0.5) * 0.4,
        (rng() - 0.5) * 0.4
      );
    }
  } else if (archetype === "house_kit") {
    const houses = 3;
    for (let h = 0; h < houses; h++) {
      const u = units[h % units.length];
      const hx = (h - 1) * 3.6;
      const w = 2.0 + u.energy * 0.9;
      const wallH = 1.4 + u.structure * 1.1;
      const d = 2.2;
      pushBox(positions, colors, uvs, indices, hx, wallH * 0.5, 0, w, wallH, d, [0.82, 0.78, 0.7]);
      pushBox(positions, colors, uvs, indices, hx, wallH + 0.32, 0, w + 0.35, 0.62, d + 0.35, [0.58, 0.24, 0.2]);
      pushBox(positions, colors, uvs, indices, hx, 0.55, d * 0.5 + 0.04, 0.52, 1.1, 0.12, [0.3, 0.19, 0.12]);
    }
  } else {
    // office_set: desks, monitors, chairs, dividers
    for (let i = 0; i < 4; i++) {
      const u = units[i % units.length];
      const ox = (i - 1.5) * 2.5;
      pushBox(positions, colors, uvs, indices, ox, 0.42, 0, 1.9, 0.14, 1.0, [0.66, 0.55, 0.42]);
      pushBox(positions, colors, uvs, indices, ox, 0.85, -0.25, 0.9, 0.55, 0.1, [0.16, 0.2, 0.27]);
      pushBox(positions, colors, uvs, indices, ox, 0.35, 0.78, 0.62, 0.7, 0.62, STATE_RGB[labels[i]]);
      pushBox(positions, colors, uvs, indices, ox + 1.25, 0.95, 0, 0.12, 1.9, 1.5, [0.32, 0.38, 0.48]);
    }
  }

  return { positions, colors, uvs, indices };
}

async function makeProceduralTexturePng(archetype: ArchetypeId, seed: number): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const rng = mulberry32(seed ^ 0x9e3779b9);

  if (ctx) {
    ctx.fillStyle =
      archetype === "terrain_map" || archetype === "tree_foliage"
        ? "#2d4a36"
        : archetype === "house_kit"
          ? "#5c4a3e"
          : archetype === "office_set"
            ? "#334155"
            : "#475569";
    ctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 420; i++) {
      const x = rng() * 128;
      const y = rng() * 128;
      const s = 2 + rng() * 8;
      ctx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.18)";
      ctx.fillRect(x, y, s, s);
    }
  }

  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b ?? new Blob()), "image/png")
  );
  return new Uint8Array(await blob.arrayBuffer());
}

export async function generateNextAsset(runIndex: number): Promise<GeneratedAsset> {
  const seed = (runIndex * 2654435761 + 42) >>> 0;
  const archetype = ARCHETYPES[runIndex % ARCHETYPES.length];
  const rng = mulberry32(seed);

  let units: UnitState[] = Array.from({ length: 18 }, () => ({
    energy: rng(),
    structure: rng(),
    age: 0,
  }));

  for (let g = 0; g < 16; g++) {
    units = units.map((u, i) => {
      const prev = units[Math.max(0, i - 1)].energy;
      const next = units[Math.min(units.length - 1, i + 1)].energy;
      const avg = (prev + next) * 0.5;
      const jitter = (rng() - 0.5) * 0.14;
      const energy = clamp(u.energy * 0.65 + avg * 0.35 + jitter, 0, 1);
      const structure = clamp(u.structure + (energy - 0.5) * 0.08, 0, 1);
      return { energy, structure, age: u.age + 1 };
    });
  }

  const labels = units.map(classify);
  const mesh = buildArchetypeMesh(archetype, units, labels, rng);
  const texturePng = await makeProceduralTexturePng(archetype, seed);

  return {
    id: runIndex,
    seed,
    archetype,
    units,
    labels,
    positions: mesh.positions,
    colors: mesh.colors,
    uvs: mesh.uvs,
    indices: mesh.indices,
    texturePng,
  };
}

export function buildAssetGlb(asset: GeneratedAsset): Uint8Array {
  const pad4 = (n: number) => (n + 3) & ~3;

  const posBuf = new Float32Array(asset.positions);
  const colBuf = new Float32Array(asset.colors);
  const uvBuf = new Float32Array(asset.uvs);
  const idxBuf = new Uint16Array(asset.indices);
  const texBuf = asset.texturePng;

  const posBytes = new Uint8Array(posBuf.buffer);
  const colBytes = new Uint8Array(colBuf.buffer);
  const uvBytes = new Uint8Array(uvBuf.buffer);
  const idxBytes = new Uint8Array(idxBuf.buffer);

  const colOff = pad4(posBytes.length);
  const uvOff = pad4(colOff + colBytes.length);
  const idxOff = pad4(uvOff + uvBytes.length);
  const texOff = pad4(idxOff + idxBytes.length);
  const binLen = pad4(texOff + texBuf.length);

  const bin = new Uint8Array(binLen);
  bin.set(posBytes, 0);
  bin.set(colBytes, colOff);
  bin.set(uvBytes, uvOff);
  bin.set(idxBytes, idxOff);
  bin.set(texBuf, texOff);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < asset.positions.length; i += 3) {
    const x = asset.positions[i], y = asset.positions[i + 1], z = asset.positions[i + 2];
    if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }

  const gltf = {
    asset: { version: "2.0", generator: "world-emergence-kit-generator" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: asset.archetype }],
    images: [{ bufferView: 4, mimeType: "image/png" }],
    textures: [{ source: 0 }],
    materials: [
      {
        name: `${asset.archetype}_mat`,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.05,
          roughnessFactor: 0.8,
        },
      },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, COLOR_0: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: colOff, byteLength: colBytes.length, target: 34962 },
      { buffer: 0, byteOffset: uvOff, byteLength: uvBytes.length, target: 34962 },
      { buffer: 0, byteOffset: idxOff, byteLength: idxBytes.length, target: 34963 },
      { buffer: 0, byteOffset: texOff, byteLength: texBuf.length },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: asset.positions.length / 3, type: "VEC3", min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      { bufferView: 1, componentType: 5126, count: asset.colors.length / 3, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: asset.uvs.length / 2, type: "VEC2" },
      { bufferView: 3, componentType: 5123, count: asset.indices.length, type: "SCALAR" },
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

function drawPreview(canvas: HTMLCanvasElement, asset: GeneratedAsset, yaw: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, w, h);

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const scale = 26;
  const cx = w * 0.5;
  const cy = h * 0.72;

  const tris: { depth: number; pts: [number, number][]; col: string }[] = [];
  for (let i = 0; i < asset.indices.length; i += 3) {
    const ia = asset.indices[i] * 3;
    const ib = asset.indices[i + 1] * 3;
    const ic = asset.indices[i + 2] * 3;
    const verts = [ia, ib, ic].map((idx) => {
      const x = asset.positions[idx];
      const y = asset.positions[idx + 1];
      const z = asset.positions[idx + 2];
      const rx = x * cosY - z * sinY;
      const rz = x * sinY + z * cosY;
      const persp = 1 / (1 + rz * 0.06);
      return {
        px: cx + rx * scale * persp,
        py: cy - (y - rz * 0.25) * scale * persp,
        z: rz,
      };
    });
    const r = Math.round(asset.colors[ia] * 255);
    const g = Math.round(asset.colors[ia + 1] * 255);
    const b = Math.round(asset.colors[ia + 2] * 255);
    tris.push({
      depth: (verts[0].z + verts[1].z + verts[2].z) / 3,
      pts: verts.map((v) => [v.px, v.py]),
      col: `rgba(${r},${g},${b},0.85)`,
    });
  }

  tris.sort((a, b) => b.depth - a.depth);
  for (const t of tris) {
    ctx.beginPath();
    ctx.moveTo(t.pts[0][0], t.pts[0][1]);
    ctx.lineTo(t.pts[1][0], t.pts[1][1]);
    ctx.lineTo(t.pts[2][0], t.pts[2][1]);
    ctx.closePath();
    ctx.fillStyle = t.col;
    ctx.fill();
  }
}

function downloadGlb(asset: GeneratedAsset, bytes: Uint8Array): void {
  const blob = new Blob([bytes], { type: "model/gltf-binary" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${asset.archetype}_${asset.seed}.glb`;
  a.click();
  URL.revokeObjectURL(url);
}

function init(): void {
  const genBtn = document.getElementById("generate-btn") as HTMLButtonElement;
  const autoBtn = document.getElementById("auto-btn") as HTMLButtonElement;
  const exportBtn = document.getElementById("export-btn") as HTMLButtonElement;
  const yawInput = document.getElementById("yaw") as HTMLInputElement;
  const canvas = document.getElementById("stage") as HTMLCanvasElement;
  const badge = document.getElementById("badge") as HTMLElement;
  const strip = document.getElementById("strip") as HTMLElement;

  let runIndex = 0;
  let current: GeneratedAsset | null = null;
  let timer: number | null = null;

  const renderStrip = (asset: GeneratedAsset) => {
    strip.innerHTML = "";
    for (const lbl of asset.labels) {
      const dot = document.createElement("span");
      dot.style.background = STATE_HEX[lbl];
      strip.appendChild(dot);
    }
  };

  const generate = async () => {
    runIndex += 1;
    current = await generateNextAsset(runIndex);
    badge.textContent = `${current.archetype} · #${current.seed}`;
    renderStrip(current);
    drawPreview(canvas, current, Number(yawInput.value) || 0);
  };

  genBtn.addEventListener("click", () => {
    void generate();
  });

  autoBtn.addEventListener("click", () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
      autoBtn.textContent = "Auto: Off";
    } else {
      timer = window.setInterval(() => void generate(), 1600);
      autoBtn.textContent = "Auto: On";
    }
  });

  yawInput.addEventListener("input", () => {
    if (current) drawPreview(canvas, current, Number(yawInput.value) || 0);
  });

  exportBtn.addEventListener("click", () => {
    if (!current) return;
    downloadGlb(current, buildAssetGlb(current));
  });

  void generate();
}

window.addEventListener("DOMContentLoaded", init);
