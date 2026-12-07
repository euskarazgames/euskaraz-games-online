#!/usr/bin/env node
// node tools/test/shot.js URL OUTDIR [W H WAITMS] — pantaila-argazkia eta kontsolako erroreak
const { chromium } = require('playwright');
(async () => {
  const [url, out = '/tmp/harri', W = 1280, H = 720, wait = 6000] = process.argv.slice(2);
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: +W, height: +H } });
  const errs = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + ' ' + (e.stack||'').split('\n').slice(1,3).join(' ')));
  await p.goto(url); await p.waitForTimeout(+wait);
  await p.screenshot({ path: out + '/shot.png' });
  const snap = await p.evaluate(() => window.__HARRI && window.__HARRI.snap());
  console.log(JSON.stringify(snap && { ...snap, blocks: undefined, targets: undefined }));
  console.log(errs.slice(0, 15).join('\n'));
  await b.close();
})();
