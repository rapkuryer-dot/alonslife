#!/usr/bin/env node
/**
 * Extract reference player/camera logic from https://samsy.ninja/
 * Usage: node scripts/extract-samsy.mjs
 */
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";

const BASE = "https://samsy.ninja";
const OUT = join(import.meta.dirname, "samsy-reference");

const PATTERNS = [
  { name: "eA-shader", start: "const eA=", end: 'eA.node="colorNode";' },
  { name: "player-init", start: 'dp.init("./vrm/owo7.vrm"', end: "}})}}const mn=new Pu0" },
  { name: "movement", start: "Mo.length()>0){Mo.normalize();", end: "this.capsule.rotation.set(0,-d,0)}" },
  { name: "player-controls", start: "class Eu0{", end: "updateSpeedMultiplier(e){" },
  { name: "player-class", start: "class p40", end: "class f40" },
];

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.text();
}

function extractBlock(source, { start, end }) {
  const i = source.indexOf(start);
  if (i < 0) throw new Error(`Start not found: ${start}`);
  const j = source.indexOf(end, i);
  if (j < 0) throw new Error(`End not found: ${end}`);
  return source.slice(i, j + end.length);
}

mkdirSync(OUT, { recursive: true });

console.log("Fetching samsy.ninja main bundle...");
const mainJs = await fetchText(`${BASE}/assets/js/main-ITpbzWAg.js`);
writeFileSync(join(OUT, "main-ITpbzWAg.js"), mainJs);

console.log("Fetching owo7.vrm...");
const vrmRes = await fetch(`${BASE}/vrm/owo7.vrm`, {
  headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
});
if (!vrmRes.ok) throw new Error(`vrm -> ${vrmRes.status}`);
writeFileSync(join(OUT, "owo7.vrm"), Buffer.from(await vrmRes.arrayBuffer()));

const summary = {};
for (const pattern of PATTERNS) {
  const block = extractBlock(mainJs, pattern);
  const file = join(OUT, `${pattern.name}.txt`);
  writeFileSync(file, block);
  summary[pattern.name] = block.length;
  console.log(`  ${pattern.name}: ${block.length} chars -> ${file}`);
}

writeFileSync(
  join(OUT, "summary.json"),
  JSON.stringify({ source: BASE, extractedAt: new Date().toISOString(), blocks: summary }, null, 2)
);

console.log(`Done. Reference files in ${OUT}`);
