import puppeteer from "puppeteer-core";
import fs from "node:fs"; import path from "node:path";
import { pathToFileURL } from "node:url"; const S = pathToFileURL(path.resolve("shots")).href;
fs.mkdirSync("out", { recursive: true });
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--allow-file-access-from-files"] });
// a panel = crop (x,y,w,h in the source png px) drawn at css scale s, with a caption
const panel = (src, x, y, w, h, s, cap) => `<figure style="margin:0;position:relative;width:${w * s}px;height:${h * s}px;overflow:hidden;outline:1px solid #666"><img src="${S}/${src}.png" style="position:absolute;left:${-x * s}px;top:${-y * s}px;width:${(src.includes("-390-") ? 780 : 1280) * s}px"><figcaption style="position:absolute;left:0;top:0;padding:2px 8px;background:#e8e;background:#ffd400;color:#000;font:600 14px Arial">${cap}</figcaption></figure>`;
async function comp(name, html, W, H) {
  fs.writeFileSync("out/" + name + ".html", `<body style="margin:0;background:#777;display:flex;gap:10px;padding:10px;align-items:flex-start;width:${W}px">${html}</body>`);
  const p = await b.newPage(); await p.setViewport({ width: W, height: H });
  await p.goto(pathToFileURL(path.resolve("out/" + name + ".html")).href); await new Promise((r) => setTimeout(r, 400));
  await p.screenshot({ path: "out/" + name + ".jpg", type: "jpeg", quality: 74, fullPage: true }); await p.close();
}
for (const t of ["black", "light"]) {
  const a = t + "-1280";
  await comp(a, panel(a + "-slash", 260, 0, 750, 800, 1, "slash menu") + `<div style="display:grid;gap:10px">` + panel(a + "-sidemenu", 210, 60, 750, 270, 1, "side menu: + and drag handle") + panel(a + "-toolbar", 260, 60, 750, 270, 1, "formatting toolbar") + panel(a + "-mention", 260, 230, 750, 270, 1, "@ item link") + `</div>`, 1540, 820);
  const c = t + "-390";
  await comp(c, panel(c + "-slash", 0, 0, 780, 1688, 0.5, "slash menu") + panel(c + "-sidemenu", 0, 0, 780, 1688, 0.5, "drag handle + Insert button") + panel(c + "-toolbar", 0, 0, 780, 1040, 0.5, "toolbar above keyboard (emulated)") + panel(c + "-mention", 0, 0, 780, 1688, 0.5, "@ item link"), 1620, 864);
}
await comp("handle-menus", panel("black-1280-draghandle", 100, 60, 700, 260, 1, "black: drag handle menu") + panel("light-1280-draghandle", 100, 60, 700, 260, 1, "light: drag handle menu"), 1440, 290);
await b.close();
