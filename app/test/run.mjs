// Lines 1 to 83 are the approved list. 101 to 132 check the causes the first outside round found, 133 and up the second.
// node test/run.mjs [line numbers] [--broken] [--jobs=3]
// Without --broken: every line on the good copy. With it: every line must FAIL on each of its broken copies.
import { Ctx, shut } from './kit.mjs';
import { L as core } from './lines-core.mjs';
const more = await import('./lines-more.mjs').then(m => m.L).catch(e => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
import { L as causes } from './lines-causes.mjs';
import { L as causes2 } from './lines-causes2.mjs';
import guess from './lines-guess.mjs';
import setup2 from './lines-setup.mjs';
const L = { ...core, ...more, ...causes, ...causes2, ...guess, ...setup2 }, a = process.argv.slice(2), broken = a.includes('--broken'), jobs = +(a.find(x => x.startsWith('--jobs='))?.slice(7) || 3), pick = a.filter(x => /^\d+$/.test(x));
const todo = Object.keys(L).filter(n => !pick.length || pick.includes(n)).flatMap(n => (broken ? L[n].bad.map((patch, i) => ({ n, patch, i: i + 1 })) : [{ n }]));
let clip = Promise.resolve(); // one shared clipboard, so lines that copy take turns
const CLIP = new Set(['1', '2', '67', '70', '71']);
const out = [], t0 = Date.now();
await Promise.all(Array.from({ length: jobs }, async () => { while (todo.length) { const { n, patch, i } = todo.shift(), C = new Ctx(patch); let err = '', why = '', free = () => {}; if (CLIP.has(n)) { const was = clip; clip = new Promise(r => { free = r; }); await was; } const up = C.up.bind(C); C.up = async (...x) => { const r = await up(...x); C.first ??= r.S; return r; }; C.S0 = async () => C.first; try { await Promise.race([L[n].run(C), new Promise((_, no) => setTimeout(() => no(new Error('took over 100 seconds')), 100000))]); } catch (e) { why = e.stack; err = e.message.split('\n')[0]; } try { await C.close(); } catch (e) { err ||= e.message; } free();
  const setup = /broken copy: not found|SyntaxError|failed to start|is not defined|is not a function/.test(err); if (process.env.V && err) console.error(n, i || '', why); const ok = broken ? !!err && !setup : !err; out.push({ n, ok }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${i ? ' broken copy ' + i : ''}${err ? '  ' + err.slice(0, 330) : broken ? '  this copy is broken and the check passed it' : ''}`); } }));
await shut(); const bad = out.filter(o => !o.ok); console.log(`\n${out.length - bad.length} of ${out.length} ${broken ? 'broken copies were caught' : 'lines pass'}, ${Math.round((Date.now() - t0) / 1000)}s. ${bad.length ? 'Look at: ' + bad.map(b => b.n).join(' ') : ''}`); process.exit(bad.length ? 1 : 0);
