import puppeteer from "puppeteer-core";
import zlib from "node:zlib"; import fs from "node:fs";
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const p = await b.newPage(); const files = new Set();
p.on("requestfinished", (r) => files.add(new URL(r.url()).pathname));
await p.goto("http://localhost:4173/?theme=black", { waitUntil: "networkidle0" });
const d = await p.evaluate(() => { window.editor.focus(); return 1; });
await new Promise((r) => setTimeout(r, 500));
let tot = 0;
for (const f of files) { if (!f.startsWith("/assets/")) continue; const buf = fs.readFileSync("dist" + f); const g = f.endsWith(".woff2") || f.endsWith(".woff") ? buf.length : zlib.gzipSync(buf, { level: 9 }).length; console.log(f, buf.length, g); tot += g; }
console.log("total gz-ish", tot);
await b.close();
