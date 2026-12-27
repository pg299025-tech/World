import fs from "node:fs";
import path from "node:path";
import { createSeed, stepUnits } from "../engine/dist/seed.js";
import { buildBoxFieldGlb } from "../engine/dist/glb.js";

fs.mkdirSync("out", { recursive: true });

const configs = [
  ["world_a", { influence: 0.15, growth: 0.04, threshold: 0.5, mutation: 0.001 }],
  ["world_b", { influence: 0.25, growth: 0.06, threshold: 0.45, mutation: 0.015 }],
  ["world_c", { influence: 0.35, growth: 0.02, threshold: 0.55, mutation: 0.05 }],
];

for (const [name, rules] of configs) {
  let units = createSeed(42, 18);
  const rng = () => Math.random();
  for (let g = 0; g < 40; g++) units = stepUnits(units, rules, rng);
  const glb = buildBoxFieldGlb(units.map((u) => u.structure));
  fs.writeFileSync(path.join("out", `${name}.glb`), glb);
}

