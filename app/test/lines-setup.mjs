// Turning the Google backup on, Dec 30, 2026: the door that has no sign-in, and the two one-time buttons.
import { readFileSync } from 'node:fs';
import { world, must, has, pull, google, dump, BACKUP, PHOTOS } from './kit.mjs';
import { b } from './lines-causes.mjs';
const I = 'worker/index.js', G = 'gas/backup.gs', J = 'public/app.js';
const L = {};
export default L;
L[160] = { run: async C => { // guessing at the backup door gets cut off, for that address only, and the real door still works
  const { S } = await C.up(world(), { tries: { limit: 20, period: 60 } });
  const knock = (ip, key, path = '/backup/export', o = {}) => S.call(path, { as: '', headers: { 'cf-connecting-ip': ip, ...(key ? { authorization: 'Bearer ' + key } : {}) }, ...o });
  const got = []; for (let i = 0; i < 40; i++) got.push((await knock('203.0.113.9', 'wrong-key-number-000000000' + i, i % 2 ? '/backup/report' : '/backup/export', i % 2 ? { method: 'POST', body: {} } : {})).status);
  must(got[0] === 401 && !got.includes(200), 'the first wrong key got ' + got[0]); must(got.slice(-5).every(s => s === 429), 'never cut off: ' + got.slice(-5));
  must((await knock('203.0.113.9', BACKUP)).status === 429, 'a cut-off address got a copy');
  for (let i = 0; i < 6; i++) must((await knock('198.51.100.7', BACKUP)).status === 200, 'Google\'s script was cut off too');
  must((await dump(S)).log.filter(l => /copy read/.test(l.event)).length === 6, 'a cut-off try was logged as a copy');
  const t = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8'); for (const n of ['[[ratelimits]]', '[[env.test.ratelimits]]']) has(t, n);
},
bad: [b([I, 'if (env.TRIES && !', 'if (false && !']), b([I, "key: req.headers.get('cf-connecting-ip') || 'none'", "key: 'all'"])] };
L[161] = { run: async C => { // makeKeys and turnOn: good keys, never swapped or printed, and nothing runs by itself until one backup worked
  const { S } = await C.up(world()), g = google(C, S, { props: {} }), P = g.G.props, stop = async (o, w) => { let e = ''; try { await g.run(o); } catch (x) { e = x.message; } has(e, w); };
  await stop({ fn: 'makeKeys' }, 'address is missing'); must(!P.READ_KEY, 'keys were made for no app');
  P.APP = 'https://app.example'; await g.run({ fn: 'makeKeys' });
  must(P.READ_KEY.length === 72 && P.REPORT_KEY.length === 72 && P.READ_KEY !== P.REPORT_KEY, 'weak keys'); must(P.EMAIL === 'owner@example.com', 'no email'); must(!g.G.clock?.length, 'it runs by itself already');
  const one = P.READ_KEY; await g.run({ fn: 'makeKeys' }); must(P.READ_KEY === one, 'a second run changed the key');
  const src = C.load(G); for (const m of src.match(/console\.log\([^\n]*/g)) must(!/_KEY|getProperty/.test(m), 'a key could be printed');
  await stop({ fn: 'turnOn', refuse: true }, 'nothing was turned on'); must(!g.G.clock?.length, 'turned on after a failed backup'); must(g.G.mail.length === 1, 'no email about it');
  Object.assign(P, { READ_KEY: BACKUP, REPORT_KEY: 'report-key-for-tests-only-01' }); await g.run({ fn: 'turnOn' }); await g.run({ fn: 'turnOn' });
  must(g.G.clock.join() === 'collect' && g.G.every === 6, 'timers: ' + g.G.clock); must(g.G.files.some(f => /^load-calc-.*json$/.test(f.name)), 'no copy in Drive');
},
bad: [b([G, 'if (!p.getProperty(k)) p.setProperty(k,', 'p.setProperty(k,']), b([G, "if (Number(p.getProperty('LAST_GOOD') || 0) < t)", 'if (false)']), b([G, "if (!ScriptApp.getProjectTriggers().some(function (g) { return g.getHandlerFunction() === 'collect'; })) ", '']), b([G, "console.log('Both keys are made.", "console.log(p.getProperty('READ_KEY') + 'Both keys are made."])] };
L[162] = { run: async C => { // an address opened without the lock (http) is sent to https, with nothing on it
  const { S } = await C.up(world()), ask = (at, headers) => S.mf.dispatchFetch('http://app.example' + at, { redirect: 'manual', headers });
  for (const [at, h] of [['/backup/export', { authorization: 'Bearer ' + BACKUP }], ['/api/list', { 'cf-access-jwt-assertion': S.jwt }], ['/', { 'cf-access-jwt-assertion': S.jwt }]]) { const r = await ask(at, h), t = await r.text(); must(r.status === 301 && r.headers.get('location') === 'https://app.example' + at && !t, `${at} answered ${r.status} over http`); }
  for (const h of [{ 'cf-visitor': '{"scheme":"http"}' }, { 'x-forwarded-proto': 'http' }]) { const r = await S.mf.dispatchFetch('https://app.example/backup/export', { redirect: 'manual', headers: { ...h, authorization: 'Bearer ' + BACKUP } }); must(r.status === 301, 'Cloudflare said http, and it still answered ' + r.status); }
  must(!(await dump(S)).log.length, 'a copy was read over http'); must((await S.mf.dispatchFetch('https://app.example/api/list', { headers: { 'cf-access-jwt-assertion': S.jwt } })).status === 200, 'https stopped working');
},
bad: [b([I, "u.protocol === 'http:' ||", '']), b([I, "|| /\"http\"/.test(req.headers.get('cf-visitor') || '')", '']), b([I, "|| req.headers.get('x-forwarded-proto') === 'http'", '']), b([I, 'if (open && !', "if (!p.startsWith('/backup/') && open && !"])] };
L[163] = { run: async C => { // the map: rough photo at once, a sharp one over it, and the words under it stay true
  const W = world(); W.house({ num: '100', pre: 'E', name: 'PRETEND', type: 'AVE', county: 'Jefferson', muni: null, lon: -105.2, lat: 39.7 }); W.house({ num: '200', pre: 'E', name: 'PRETEND', type: 'AVE', lon: -104.9, lat: 39.7 }); W.house({ num: '300', pre: 'E', name: 'PRETEND', type: 'AVE', lon: -105.05, lat: 39.65 });
  const { D } = await C.up(W), png = readFileSync(new URL('../public/icon.png', import.meta.url)), at = { basemap: 'usgs', imagery: 'usda', gisportal: 'jeffco' };
  const look = async (addr, how = {}) => { const p = await C.device(D, { photo: true, init: '' }), hit = {}, held = []; let sizes = new Set();
    await p.context().route(PHOTOS, async r => { const u = new URL(r.request().url()), k = at[u.host.split('.')[0]]; hit[k] = (hit[k] || 0) + 1; if (k === 'jeffco') sizes.add(u.searchParams.get('format')); if (how[k] === 'down') return r.abort(); if (how[k] === 'slow') await new Promise(x => held.push(x)); await r.fulfill({ contentType: 'image/png', body: png }).catch(() => {}); });
    await pull(p, addr); const says = re => p.waitForFunction(s => new RegExp(s).test(document.querySelector('#mapnote').textContent), re).catch(async () => { throw new Error(`${addr}: wanted "${re}", it says: ${await p.textContent('#mapnote')}`); }); return { p, hit, says, sizes, go: (n = 99) => held.splice(0, n).forEach(f => f()) }; };
  const J1 = await look('100 E Pretend Ave'); await J1.says('used\\.$'); must(J1.hit.jeffco && J1.hit.usgs, 'Jefferson: ' + JSON.stringify(J1.hit)); must(!J1.hit.usda, 'asked for a second sharp photo it didn\'t need'); must([...J1.sizes].join() === 'jpgpng', 'the Jefferson photo would hide the others where it ends');
  const z = await J1.p.evaluate(() => [...document.querySelectorAll('#map .leaflet-tile-pane .leaflet-layer')].map(l => [+l.style.zIndex, new URL(l.querySelector('img').src).host])); must(z.sort((a, c) => a[0] - c[0]).at(-1)[1] === 'gisportal.jeffco.us', 'the sharp photo is underneath: ' + z);
  const D1 = await look('200 E Pretend Ave', { usda: 'slow' }); await D1.says('Getting a sharper photo'); must(!D1.hit.jeffco, 'asked Jefferson for a house it can\'t show'); must(await D1.p.evaluate(() => [...document.querySelectorAll('#map img')].some(i => i.src.includes('basemap') && i.naturalWidth)), 'nothing to see while it waits'); D1.go(1); await D1.p.waitForFunction(() => [...document.querySelectorAll('#map img')].some(i => i.src.includes('imagery') && i.naturalWidth)); has(await D1.p.textContent('#mapnote'), 'Getting a sharper'); D1.go(); await D1.says('used\\.$');
  const N1 = await look('300 E Pretend Ave'); await N1.says('used\\.$'); must(N1.hit.jeffco && N1.hit.usda, 'near the county line: ' + JSON.stringify(N1.hit));
  const J2 = await look('100 E Pretend Ave', { jeffco: 'down' }); await J2.says('used\\.$'); must(J2.hit.usda, 'no second try when Jefferson is down');
  const D2 = await look('200 E Pretend Ave', { usda: 'down' }); await D2.says('blurry');
},
bad: [b([J, 'got.has(k) && !wait.has(k)', 'got.has(k)']), b([J, 'https://gisportal.jeffco.us/image/', 'https://elsewhere.example/image/']), b([J, "if (!J) usda();", 'usda();']), b([J, "if (!J) usda();", '']), b([J, "clear: true, zIndex: 3", 'zIndex: 3']), b([J, "clear: true, zIndex: 3", 'clear: true, zIndex: 0']), b([J, "slow = false; usda();", 'slow = false;']), b([J, 'if (L.latLngBounds(area).contains(pt)) ', '']), b([J, "' The sharper photo couldn\\'t load, so this one is blurry up close.'", "''"]), b([I, ' https://gisportal.jeffco.us;', ';'])] };
