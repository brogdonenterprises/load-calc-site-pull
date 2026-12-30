// Turning the Google backup on, Dec 30, 2026: the door that has no sign-in, and the two one-time buttons.
import { readFileSync } from 'node:fs';
import { world, must, has, google, dump, BACKUP } from './kit.mjs';
import { b } from './lines-causes.mjs';
const I = 'worker/index.js', G = 'gas/backup.gs';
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
