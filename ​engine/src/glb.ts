export function buildBoxFieldGlb(heights: number[]): Uint8Array {
  const positions: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const baseVerts = [
    [-0.4, 0, -0.4], [0.4, 0, -0.4], [0.4, 1, -0.4], [-0.4, 1, -0.4],
    [-0.4, 0,  0.4], [0.4, 0,  0.4], [0.4, 1,  0.4], [-0.4, 1,  0.4],
  ];
  const baseTris = [
    0,1,2, 0,2,3, 4,6,5, 4,7,6, 0,3,7, 0,7,4,
    1,5,6, 1,6,2, 3,2,6, 3,6,7, 0,4,5, 0,5,1,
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

  const posBytes = Buffer.from(posBuf.buffer);
  const idxBytes = Buffer.from(idxBuf.buffer);
  const binLen = pad4(posBytes.length + idxBytes.length);
  const bin = Buffer.alloc(binLen);
  posBytes.copy(bin, 0);
  idxBytes.copy(bin, posBytes.length);

  const minX = 0, minY = 0, minZ = -0.4;
  const maxX = Math.max(0, (heights.length - 1) * 1.2 + 0.4);
  const maxY = 3.0, maxZ = 0.4;

  const gltf = {
    asset: { version: "2.0", generator: "world-engine-v0.1" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "EmergentField" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: "VEC3", min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" },
    ],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf));
  const jsonLen = pad4(jsonRaw.length);
  const json = Buffer.alloc(jsonLen, 0x20);
  jsonRaw.copy(json, 0);

  const totalLen = 12 + 8 + jsonLen + 8 + binLen;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonLen, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  json.copy(out, 20);
  out.writeUInt32LE(binLen, 20 + jsonLen);
  out.writeUInt32LE(0x004e4942, 24 + jsonLen);
  bin.copy(out, 28 + jsonLen);
  return new Uint8Array(out);
}

