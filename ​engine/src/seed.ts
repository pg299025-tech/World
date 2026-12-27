export interface Unit {
  energy: number;
  structure: number;
  age: number;
}

export interface Rules {
  influence: number;
  growth: number;
  threshold: number;
  mutation: number;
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

export function createSeed(seed: number, count = 18): Unit[] {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    energy: rng(),
    structure: rng(),
    age: 0,
  }));
}

export function stepUnits(units: Unit[], rules: Rules, rng: () => number): Unit[] {
  return units.map((u, i) => {
    const neighbors: Unit[] = [];
    if (i > 0) neighbors.push(units[i - 1]);
    if (i < units.length - 1) neighbors.push(units[i + 1]);
    const avg = neighbors.reduce((s, n) => s + n.energy, 0) / Math.max(1, neighbors.length);

    const energy = Math.max(
      0,
      Math.min(
        1,
        u.energy * (1 - rules.influence) +
          avg * rules.influence +
          (u.structure - 0.5) * rules.growth +
          (rng() - 0.5) * 0.05
      )
    );
    const structure = Math.max(0, Math.min(1, u.structure + (energy - rules.threshold) * 0.06));
    return { energy, structure, age: u.age + 1 };
  });
}

