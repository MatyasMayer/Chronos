import puppeteer from "puppeteer-core";
import fs from "node:fs";
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const theme of ["black", "light"]) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
  await p.goto("http://localhost:5199/?theme=" + theme, { waitUntil: "networkidle0" });
  await p.hover(".bn-block-outer:nth-child(2) .bn-block-content"); await sleep(400);
  const bx = await (await p.$(".bn-side-menu button:last-child")).boundingBox(); await p.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await sleep(600);
  await p.screenshot({ path: "shots/" + theme + "-1280-draghandle.png" });
  await p.close();
}
await b.close();
