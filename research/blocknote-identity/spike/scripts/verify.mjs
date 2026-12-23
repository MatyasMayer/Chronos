import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (const [w, mobile] of [[1280, false], [390, true]]) {
  const p = await b.newPage(); await p.setViewport({ width: w, height: 844, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2 });
  await p.goto("http://localhost:5199/?theme=black", { waitUntil: "networkidle0" });
  const last = () => p.evaluate(() => { const d = window.editor.document; window.editor.setTextCursorPosition(d[d.length - 1], "end"); window.editor.focus(); });
  await last();
  await p.keyboard.type("See [[Calc"); await sleep(400); await p.keyboard.press("Enter"); await sleep(300);
  out.push(w + " [[ result: " + await p.evaluate(() => JSON.stringify(window.editor.document[window.editor.document.length - 1].content)));
  await p.keyboard.type(" and @Hand"); await sleep(400); await p.keyboard.press("Enter"); await sleep(300);
  out.push(w + " @ result: " + await p.evaluate(() => JSON.stringify(window.editor.document[window.editor.document.length - 1].content.map((c) => c.type + ":" + (c.text || c.props.title)))));
  out.push(w + " roundtrip md: " + await p.evaluate(() => JSON.stringify(window.editor.blocksToMarkdownLossy(window.editor.document).slice(-120))));
  // FAB opens the menu
  await p.evaluate(() => { const d = window.editor.document; window.editor.insertBlocks([{ type: "paragraph" }], d[d.length - 1], "after"); });
  await p.evaluate(() => { const d = window.editor.document; window.editor.setTextCursorPosition(d[d.length - 1], "end"); });
  await p.evaluate(() => document.getElementById("insert-fab").click()); await sleep(500);
  out.push(w + " fab opens slash menu: " + await p.evaluate(() => !!document.querySelector(".bn-suggestion-menu")) + " (fab visible: " + await p.evaluate(() => getComputedStyle(document.getElementById("insert-fab")).display) + ")");
  await p.close();
}
console.log(out.join("\n")); await b.close();
