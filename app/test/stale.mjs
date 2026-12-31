// Lists broken copies whose code to break is no longer there. Quick, so run it before --broken.
import { readFileSync } from 'node:fs';
import { L as a } from './lines-core.mjs'; import { L as m } from './lines-more.mjs'; import { L as c } from './lines-causes.mjs'; import { L as d } from './lines-causes2.mjs'; import g from './lines-guess.mjs'; import s from './lines-setup.mjs';
let n = 0, all = 0; for (const [k, l] of Object.entries({ ...a, ...m, ...c, ...d, ...g, ...s })) l.bad.forEach((p, i) => { all++; for (const [f, L] of Object.entries(p)) { let t = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); for (const [x, y] of L) { if (!t.includes(x)) { n++; console.log(`${k}(${i + 1}) ${f}: ${x}`); } t = t.replaceAll(x, y); } } });
console.log(`${all} broken copies, ${n} pieces not found.`); process.exit(n ? 1 : 0);
