// Added at the owner's request, Dec 30, 2026: guesses under the address box while he types.
import { world, must, has, settled, house, options, dump } from './kit.mjs';
import { E, b, one, later } from './lines-causes.mjs';
const A = 'worker/address.js', J = 'public/app.js', CS = 'public/style.css';
const gs = p => p.$$eval('#guesses li', l => l.map(x => x.textContent));
const typing = async (p, t) => { await p.fill('#q', ''); await p.locator('#q').pressSequentially(t, { delay: 15 }); };
const shows = (p, t) => p.waitForFunction(t => !document.querySelector('#under').hidden && document.querySelector('#under').innerText.includes(t), t);
const calm = p => p.waitForTimeout(400); // a tap right after the list changes is ignored on purpose
const L = {};
export default L;
L[158] = { run: async C => { // the right houses are guessed, whichever way he types them, and nothing typed is saved
  const W = world(), plain = o => W.house(E({ pre: '', type: 'ST', ...o }));
  W.house(E({ num: '100', pre: 'E' })); W.house(E({ num: '100', pre: 'W' })); W.house(E({ num: '1000' }));
  plain({ num: '100', name: 'PRETTY', type: 'LN', county: 'Jefferson', muni: null, city: 'GOLDEN', zip: '80401' });
  plain({ num: '7', name: '8TH' }); plain({ num: '7', name: '84TH' }); W.house(E({ num: '7', pre: 'E', name: 'O\'FAKE', type: 'CT' }));
  for (const unit of ['1', '2', '3']) plain({ num: '55', name: 'UNITTEST', unit, lon: -105, lat: 39.7 });
  plain({ num: '9', name: 'FARTEST', county: 'Mesa', muni: null, lon: -108.5, lat: 39.06 }); plain({ num: '9', name: 'FARTEST', type: 'RD' });
  for (const x of 'ABCDEFGHI') plain({ num: '3', name: 'MANYTEST' + x });
  const { S } = await C.up(W), ask = async q => (await S.call('/api/guess', { method: 'POST', body: { q } })).j;
  const short = async q => { const r = await ask(q); return r.wait ? 'wait' : r.list.map(o => o.label.replace(/, .*/, '')); };
  const is = async (q, ...want) => { const g = await short(q); must(JSON.stringify([...g].sort()) === JSON.stringify(want.sort()), `"${q}" gave ${JSON.stringify(g)}`); };
  for (const q of ['', '100', '100 ', '100 p', '100 e', '100 e p', 'pretend']) must(await short(q) === 'wait', `"${q}" was looked up too soon`);
  await is('100 pre', '100 E Pretend Ave', '100 W Pretend Ave', '100 Pretty Ln');
  for (const q of ['100 e pret', '100 East Pretend', '100 e. pretend aven', '100 E PRETEND AVE', '100 e pretend ave, den', '100 e pretend ave denver co']) await is(q, '100 E Pretend Ave');
  for (const q of ['100 pretty lane gol', '100 pretty golden 804']) await is(q, '100 Pretty Ln');
  await is('100 pretend st'); await is('7 8', '7 8th St', '7 84th St'); await is('7 eighth', '7 8th St'); await is('7 o\'fa', '7 E Ofake Ct'); await is('55 unitt', '55 Unittest St');
  must((await short('9 far'))[0] === '9 Fartest Rd', 'the far one came first');
  const m = await ask('3 many'); must(m.list.length === 6 && m.more, 'more houses fit, and it didn\'t say so'); must(!(await ask('3 manytesta')).more, 'it says more when there\'s one');
  for (const q of ['7 x\' OR \'1\'=\'1', '7 %%', '7 __', '100 ' + 'x'.repeat(300)]) { const r = await ask(q); must(r.wait || !r.list.length, 'odd typing found houses: ' + q.slice(0, 20)); }
  const D = await dump(S); must(!D.search.length && !D.house.length && !D.log.length, 'a guess was saved');
  W.down.add('address'); must((await ask('100 pre')).down, 'the state list was down and it didn\'t say so');
},
bad: [b([A, 'sql(first)}%\'`), words', 'sql(first)}\'`), words']), b([A, 'return i === x.length;', 'return i > 0;']), b([A, 'far(a.pick) - far(b.pick)', 'far(b.pick) - far(a.pick)']), b([A, 'more: list.length > most || !!got.full', 'more: false']), b([A, 'r.num === num && (!m[2]', '(!m[2]'], [A, '`AddrNum=\'${num}\' AND StreetName LIKE \'${sql(first)}', '`StreetName LIKE \'${sql(first)}'])] };

L[159] = { run: async C => { // on the screen: taps, keys, units, old answers, no signal, and a phone's width
  const W = world(); W.house(E()); W.house(E({ num: '100', pre: 'W' })); W.house(E({ num: '200' }));
  for (const unit of ['1', '2']) W.house(E({ num: '55', pre: '', name: 'UNITTEST', type: 'ST', unit, lon: -105.3, lat: 39.7 }));
  const { p, D, S } = await one(C, W), hidden = () => p.isHidden('#under');
  await typing(p, '100 pre'); await shows(p, '100 E Pretend Ave'); must((await gs(p)).length === 2, 'guesses: ' + await gs(p));
  for (const l of await p.$$('#guesses li')) must((await l.boundingBox()).height >= 48, 'a guess is too small to tap');
  must(!(await dump(S)).search.length, 'typing saved a search');
  await calm(p); await p.click('#guesses li:has-text("100 E")'); await settled(p); has(await house(p), '100 E Pretend Ave'); must(await hidden(), 'the guesses stayed up');
  must((await dump(S)).search.length === 1, 'one house was picked, and it saved ' + (await dump(S)).search.length);
  await typing(p, '200 e pre'); await shows(p, '200 E'); await p.keyboard.press('ArrowDown'); must(await p.getAttribute('#q', 'aria-activedescendant') === 'g0', 'the arrow key didn\'t mark one'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /200 E/.test(document.querySelector('#head h2')?.textContent));
  await typing(p, '100 pre'); await shows(p, '100 W'); await p.keyboard.press('Escape'); must(await hidden(), 'Escape didn\'t close it'); must(await p.inputValue('#q') === '100 pre', 'Escape changed his words');
  await typing(p, '100 pre'); await shows(p, '100 W'); await p.click('h1'); must(await hidden(), 'a tap somewhere else didn\'t close it');
  await typing(p, '55 unitt'); await shows(p, '55 Unittest'); await calm(p); await p.click('#guesses li'); await p.waitForSelector('.opt'); must((await options(p)).filter(o => /Unit [12]/.test(o)).length === 2, 'it didn\'t ask which unit');
  await typing(p, '100 zzz'); await shows(p, 'No match on the state list');
  await typing(p, '100 pre'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); must(await hidden(), 'guesses came up over the answer');
  const hold = later(); let k = 0; await p.route('**/api/guess', async r => { if (!k++) await hold.wait; await r.continue().catch(() => {}); });
  await typing(p, '100 e pre'); await p.waitForTimeout(350); await typing(p, '200 pre'); await shows(p, '200 E'); hold.go(); await calm(p); must((await gs(p)).every(x => /^200/.test(x)), 'an old answer replaced the new one: ' + await gs(p)); await p.unroute('**/api/guess');
  D.mode = 'down'; await typing(p, '100 pre'); await shows(p, 'No guesses right now'); must(await p.inputValue('#q') === '100 pre', 'his words were lost'); D.mode = 'in';
  const q = await C.device(D, { viewport: { width: 375, height: 667 } }); await typing(q, '100 pre'); await shows(q, '100 W'); const at = s => q.locator(s).boundingBox(), x = await at('#under'), y = await at('#q'), z = await at('#go');
  must(x.x >= 0 && x.x + x.width <= 375, 'off the side of a phone'); must(x.y >= Math.max(y.y + y.height, z.y + z.height), 'it covers the box or the Pull button');
  if (process.env.SHOT) { await q.screenshot({ path: process.env.SHOT + '-phone.png' }); await typing(p, '100 pre'); await shows(p, '100 W'); await p.screenshot({ path: process.env.SHOT + '-ipad.png' }); }
},
bad: [b([J, 'G.stop.signal }).finally(() => clearTimeout(slow)); if (me !== G.n) return;', 'undefined }).finally(() => clearTimeout(slow));']), b([J, 'noGuess(); $(\'#qerr\').hidden = true;', '$(\'#qerr\').hidden = true;']), b([J, 'takeGuess(G.list[G.on]);', ';']), b([J, 'e.key === \'Escape\' &&', 'e.key === \'Nope\' &&']), b([J, 'pull({ pick: o.pick, q: o.label })', 'pull({ q: \'100 Pretend Ave\' })']), b([CS, '#guesses li{display:flex;align-items:center;min-height:48px;padding:10px 14px', '#guesses li{display:flex;align-items:center;padding:2px 14px']), b([J, 'for (const t of [\'pointerdown\', \'focusin\'])', 'for (const t of [])'])] };
