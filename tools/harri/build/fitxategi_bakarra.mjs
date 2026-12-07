// HARRI fitxategi bakarrean: esbuild-ek modulu guztiak (three barne) bateratzen ditu eta aktiboak data: URI gisa txertatzen dira.
//   NODE_PATH=<esbuild duen node_modules> node tools/harri/build/fitxategi_bakarra.mjs [irteera.html]
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const require = createRequire(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'x.js') : import.meta.url);
const esbuild = require('esbuild');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..'); const H = path.join(ROOT, 'public/harri');
const out = process.argv[2] || path.join(ROOT, 'dist/harri.html');
const vendor = { name: 'vendor', setup(b) {
  b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(H, 'vendor/three.module.min.js') }));
  b.onResolve({ filter: /^three\/addons\// }, a => ({ path: path.join(H, 'vendor/addons', a.path.slice('three/addons/'.length)) }));
} };
const r = await esbuild.build({ entryPoints: [path.join(H, 'src/main.js')], bundle: true, format: 'esm', minify: true, write: false, plugins: [vendor], target: 'es2020', legalComments: 'eof' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const assets = {}; const mime = { '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.png': 'image/png' };
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (mime[path.extname(f)] && !f.startsWith('azala')) assets['./' + path.relative(H, p)] = `data:${mime[path.extname(f)]};base64,` + fs.readFileSync(p).toString('base64'); } };
walk(path.join(H, 'assets'));
let html = fs.readFileSync(path.join(H, 'index.html'), 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '').replace(/<script type="module" src="\.\/src\/main\.js"><\/script>/, () => `<script>window.__HARRI_ASSETS=${JSON.stringify(assets)};</script>\n<script type="module">${js}</script>`);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html);
console.log(out, (fs.statSync(out).size / 1048576).toFixed(2), 'MB', Object.keys(assets).length, 'aktibo');
