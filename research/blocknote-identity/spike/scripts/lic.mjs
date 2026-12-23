import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const seen = new Map();
function find(name, from) { let d = from; while (true) { const p = path.join(d, "node_modules", name, "package.json"); if (fs.existsSync(p)) return p; const up = path.dirname(d); if (up === d) return null; d = up; } }
function walk(name, from) {
  const pj = find(name, from); if (!pj) return; const j = JSON.parse(fs.readFileSync(pj, "utf8"));
  const key = j.name + "@" + j.version; if (seen.has(key)) return; seen.set(key, typeof j.license === "string" ? j.license : JSON.stringify(j.license || j.licenses));
  const dir = path.dirname(pj);
  for (const dep of Object.keys(j.dependencies || {})) walk(dep, dir);
  for (const dep of Object.keys(j.peerDependencies || {})) if (!(j.peerDependenciesMeta?.[dep]?.optional)) walk(dep, dir);
}
for (const n of ["@blocknote/core", "@blocknote/react", "@blocknote/shadcn", "react", "react-dom"]) walk(n, process.cwd());
const byLic = {}; for (const [k, v] of seen) (byLic[v] ||= []).push(k);
for (const [l, ks] of Object.entries(byLic)) console.log(l, ks.length, l === "MIT" ? "" : ks.join(", "));
console.log("total", seen.size);
