// One small interface over Chrome (puppeteer-core) and WebKit (playwright-core).
import puppeteer from 'puppeteer-core'; import { mkdtempSync, rmSync } from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process';
export const PORT = +(process.env.PORT ?? 54870); const ROOT = path.resolve('profiles'); import { mkdirSync } from 'node:fs'; mkdirSync(ROOT, { recursive: true });
const fakeClock = (ms) => { const real = Date.now; window.__offset = ms; Date.now = () => real() + window.__offset; };
export const device = async (kind, dir = mkdtempSync(ROOT + '/' + kind + '-')) => { let b, pid;
  if (kind === 'chrome') { b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: dir, args: ['--no-first-run', '--disable-extensions'] }); pid = b.process().pid; }
  else { const { webkit } = await import('playwright-core'); b = await webkit.launchPersistentContext(dir, { headless: true }); }
  const d = { dir, kind, b, version: kind === 'chrome' ? await b.version() : 'WebKit ' + b.browser()?.version(),
    tab: async (q = {}, clock = 0, wait = true) => { const p = await b.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); if (kind === 'chrome') await p.evaluateOnNewDocument(fakeClock, clock); else await p.addInitScript(fakeClock, clock);
      await p.goto(`http://localhost:${PORT}/?` + new URLSearchParams(q)); if (wait) await p.waitForFunction(() => window.ready, kind === 'chrome' ? { timeout: 15000 } : undefined, kind === 'chrome' ? undefined : { timeout: 15000 });
      p.offline = (x) => (kind === 'chrome' ? p.setOfflineMode(x) : p.context().setOffline(x)); p.crash = async () => { if (kind !== 'chrome') return p.close(); const s = await p.createCDPSession(); s.send('Page.crash').catch(() => {}); await new Promise((r) => setTimeout(r, 150)); await p.close().catch(() => {}); }; return p; },
    kill: async () => { if (pid) { try { execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' }); } catch {} await new Promise((r) => setTimeout(r, 300)); } else await b.close(); },
    close: async () => { await b.close().catch(() => {}); }, wipe: async () => { await b.close().catch(() => {}); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} } };
  return d; };
