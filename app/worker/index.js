import { match, matchPick, guess, label, parse, streetId, norm, apart } from './address.js';
import { source, pull, read } from './facts.js';
import { signedIn, keyOk } from './auth.js';
import * as db from './store.js';
import { fileRecord } from './files.js';

const HEAD = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://basemap.nationalmap.gov https://imagery.nationalmap.gov https://gisportal.jeffco.us; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'strict-transport-security': 'max-age=31536000',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEAD, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const plain = (t, status) => new Response(t, { status, headers: { ...HEAD, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

const tooMany = e => /exceeded.*(limit|quota)|D1_ERROR.*limit/i.test(String(e?.message));
/* Any value at all turns the app off, except blank or 0. */
const off = env => !/^0?$/.test(String(env.OFF ?? '').trim());

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname;
    // Cloudflare's free address also answers without the lock (http), and says so only in a header. Nothing is served that way.
    const open = u.protocol === 'http:' || /"http"/.test(req.headers.get('cf-visitor') || '') || req.headers.get('x-forwarded-proto') === 'http';
    if (open && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) { u.protocol = 'https:'; return new Response(null, { status: 301, headers: { ...HEAD, location: u.href } }); }
    if (off(env)) return plain('This app is turned off.', 503);
    try {
      if (p.startsWith('/backup/')) return await backup(req, env, p);
      if (!(await signedIn(req, env))) return plain('Sign in to use this app.', 403);
      if (p.startsWith('/api/')) return await api(req, env, u, p);
      const r = await env.ASSETS.fetch(req), h = new Headers(r.headers);
      for (const [k, v] of Object.entries(HEAD)) h.set(k, v);
      h.set('cache-control', /html/.test(h.get('content-type') || '') ? 'no-store' : 'no-cache'); // the browser keeps no copy of the page to show after sign-out
      return new Response(r.body, { status: r.status, headers: h });
    } catch (e) {
      const limit = tooMany(e);
      return send({ error: limit ? 'limit' : 'server' }, limit ? 429 : 500);
    }
  },
  async scheduled(_, env) { await db.daily(env, await db.now(env), off(env)); },
};

/* The backup script in Google. One key can only read. The other can only say which warning emails went out. */
async function backup(req, env, p) {
  // This door has no sign-in in front of it, so tries are counted before anything else is done. Google's script needs about 5 in a run.
  if (env.TRIES && !(await env.TRIES.limit({ key: req.headers.get('cf-connecting-ip') || 'none' })).success) return plain('Too many tries. Wait a minute.', 429);
  const t = await db.now(env);
  if (p === '/backup/export' && req.method === 'GET') {
    if (!(await keyOk(req, env.BACKUP_KEY))) return plain('No.', 401);
    const get = async sql => (await env.DB.prepare(sql).all()).results;
    const since = +(new URL(req.url).searchParams.get('log') || 0) || 0;
    const house = await get('SELECT * FROM house'), daily = await db.meta(env, 'daily'), name = await db.dbName(env);
    await db.log(env, t, 'backup copy read').run();
    return send({
      app: 'load-calc', db: name, made: t, count: house.length, house, field: await get('SELECT * FROM field'), pull: await get('SELECT * FROM pull'), search: await get('SELECT * FROM search'), gone: await get('SELECT * FROM gone'),
      log: (await env.DB.prepare('SELECT * FROM log WHERE id>? ORDER BY id LIMIT 5000').bind(since).all()).results,
      warn: house.filter(h => db.dates(h, t).warnDue).map(h => h.id), daily: daily && +daily, began: await db.began(env, t), lateWarn: house.filter(h => db.dates(h, t).late).length,
    });
  }
  if (p === '/backup/report' && req.method === 'POST') {
    if (!(await keyOk(req, env.REPORT_KEY))) return plain('No.', 401);
    const b = await req.json().catch(() => ({})), run = [];
    if (Array.isArray(b.emailed) && b.emailed.length) { // two steps for any number of houses
      const ids = JSON.stringify(b.emailed.slice(0, 5000).map(String)), due = `warned IS NULL AND hold=0 AND opened<=${t - db.KEEP + db.WARN} AND id IN (SELECT value FROM json_each(?1))`;
      run.push(env.DB.prepare(`INSERT INTO log (at,event,house) SELECT ${t},'warning email reported',id FROM house WHERE ${due}`).bind(ids), env.DB.prepare(`UPDATE house SET warned=${t} WHERE ${due}`).bind(ids));
    }
    if (Number.isFinite(b.lastGood)) run.push(db.setMeta(env, 'lastGood', Math.min(b.lastGood, t)), db.setMeta(env, 'copies', +b.copies || 0));
    if (typeof b.problem === 'string') run.push(db.setMeta(env, 'backupProblem', b.problem.slice(0, 200)));
    if (run.length) await env.DB.batch(run);
    return send({ ok: true });
  }
  return plain('No.', 404);
}

const view = h => {
  if (!h) return h;
  // Each part comes from the newest pull that got an answer. A failed pull never hides an older good one.
  const now = h.pulls[0], parts = {}, old = []; // old: which parts are from an earlier pull, that pull's date, and the date the newest try failed
  for (const { at, facts } of h.pulls) for (const [k, v] of Object.entries(facts.parts)) if (!parts[k] || (parts[k].state === 'failed' && v.state !== 'failed')) { if (parts[k]) old.push({ part: k, at, tried: now.at }); parts[k] = v; }
  // The choice is kept as the building itself, not its place in the list, which can change with a new pull.
  const use = (parts.building?.list || []).findIndex(b => b.key && b.key === h.fields['b.use']?.v);
  if (parts.building?.state === 'choose' && use >= 0) parts.building = { ...parts.building, state: 'ok', use, chosen: true };
  const F = now ? { when: now.at, parts } : null;
  return { ...h, pulls: h.pulls.map(p => ({ at: p.at, failed: Object.entries(p.facts.parts).filter(([, v]) => v.state === 'failed').map(([k]) => k), lines: read(h.match || {}, p.facts).lines.map(l => [l.name, l.value, l.sure]) })), old, facts: F, read: read(h.match || { label: h.label }, F) };
};

/* Why a record isn't here: erased, joined to another one, or never known. */
async function gone(env, hid) {
  const g = await db.goneRow(env, hid);
  return g ? send({ error: g.into_id ? 'joined' : 'erased', into: g.into_id || undefined }, 410) : send({ error: 'not found' }, 404);
}

async function api(req, env, u, p) {
  const t = await db.now(env), m = req.method;
  // A page on another site can't add this header, so it can't change anything here.
  if (m !== 'GET' && req.headers.get('x-load-calc') !== '1') return send({ error: 'refused' }, 403);
  const body = m === 'GET' ? {} : await req.json().catch(() => null);
  if (!body) return send({ error: 'bad' }, 400);

  if (p === '/api/state' && m === 'GET') {
    const rows = (await env.DB.prepare('SELECT id,label,opened,warned,hold FROM house').all()).results;
    const d = rows.map(h => ({ ...h, ...db.dates(h, t) }));
    const lastGood = await db.meta(env, 'lastGood'), copies = +(await db.meta(env, 'copies') || 0), daily = await db.meta(env, 'daily'), first = await db.began(env, t);
    return send({
      now: t, test: env.TEST === '1', count: rows.length,
      soon: d.filter(h => h.due).map(h => ({ id: h.id, label: h.label, due: h.due, late: h.due - h.eraseAfter > 2 * 86400e3 || undefined })), late: d.filter(h => h.late).length,
      backup: { lastGood: lastGood && +lastGood, copies, problem: await db.meta(env, 'backupProblem') || '', stale: (rows.length > 0 || copies > 0) && t - (+lastGood || first) > 2 * 86400e3 },
      // The job that erases old houses and gate codes should run every day.
      dailyLate: rows.length > 0 && t - (+daily || first) > 2 * 86400e3 ? +daily || 1 : 0,
    });
  }
  if (p === '/api/list' && m === 'GET') {
    const rows = (await env.DB.prepare("SELECT h.*, (SELECT MAX(at) FROM search s WHERE s.house=h.id) searched, (SELECT typed FROM search s WHERE s.house=h.id ORDER BY at DESC LIMIT 1) typed, (SELECT COUNT(*) FROM pull p WHERE p.house=h.id) pulls, (SELECT COUNT(*) FROM field f WHERE f.house=h.id AND f.path LIKE 'ck.%' AND f.v='true') checks, (SELECT 1 FROM field f WHERE f.house=h.id AND f.path='notes' AND f.v NOT IN ('\"\"','null')) notes FROM house h ORDER BY h.opened DESC").all()).results;
    return send({ now: t, list: rows.map(h => ({ id: h.id, label: h.label, status: h.status, typed: h.typed, searched: h.searched || h.created, opened: h.opened, pulls: h.pulls, checks: h.checks, notes: !!h.notes, hold: !!h.hold, imported: !!h.imported, ...db.dates(h, t) })) });
  }
  if (p === '/api/guess' && m === 'POST') { // nothing typed here is saved, and it's sent in the body so it never shows in an address line
    const q = String(body.q || ''); if (q.length > 200) return send({ list: [] });
    try { return send(await guess(q, source.near)); } catch { return send({ list: [], down: true }); }
  }
  if (p === '/api/pull' && m === 'POST') return req.headers.get('x-steps') ? steps(tell => find(env, body, t, tell)) : find(env, body, t);
  if (p === '/api/unconfirmed' && m === 'POST') {
    const typed = String(body.typed || '').trim(), q = parse(typed), rescue = /^[\w-]{8,60}$/.test(body.rescue || '') ? body.rescue : '';
    if (typed.length > 200) return send({ error: 'bad', say: LONG_ADDR }, 400);
    // Work left over from an erased house always gets a record of its own, so it can't land on somebody else's notes.
    if (rescue && !typed) return send({ error: 'bad' }, 400);
    if (!rescue && (!q.num || q.other)) return send({ error: 'bad', say: 'Type a Colorado address with a house number first.' }, 400);
    const h = await db.ensure(env, { key: rescue ? 'rescue|' + rescue : 'typed|' + norm(typed), status: 'unconfirmed', label: typed }, t);
    await env.DB.batch([env.DB.prepare('INSERT INTO search (house,at,typed,norm) VALUES (?,?,?,?)').bind(h.id, t, typed, norm(typed)), db.log(env, t, 'saved as not confirmed', h.id)]);
    return send({ house: view(await db.full(env, h.id, t)) });
  }
  if (p === '/api/all' && m === 'DELETE') {
    if (body.confirm !== 'DELETE ALL') return send({ error: 'bad' }, 400);
    const r = await db.eraseAll(env, t, { count: +body.count, held: body.held });
    return r ? send(r) : send({ error: 'changed', say: 'The catalog changed since you were asked, so nothing was erased. Look at it again first.' }, 409);
  }
  if (p === '/api/import' && m === 'POST') return bring(env, body, t);
  if (p === '/api/test-clock' && m === 'POST') {
    if (env.TEST !== '1') return send({ error: 'refused' }, 403);
    await db.setMeta(env, 'clock', +body.days * 86400e3).run();
    if (body.daily) await db.daily(env, await db.now(env));
    return send({ now: await db.now(env) });
  }
  const x = p.match(/^\/api\/house\/([0-9a-f-]{36})(?:\/(keep|hold|gate|join))?$/);
  if (!x) return send({ error: 'not found' }, 404);
  const hid = x[1], h = await db.byId(env, hid);
  if (!h) return gone(env, hid);
  if (!x[2] && m === 'GET') {
    if (u.searchParams.get('open') && (h.warned || t - h.opened > 3600e3)) await db.touch(env, hid, t); // looking at it counts as opening it
    return send({ house: view(await db.full(env, hid, t)) });
  }
  if (!x[2] && m === 'PATCH') {
    const r = await db.save(env, hid, Array.isArray(body.changes) ? body.changes.slice(0, 40) : [], t); // the page sends 15 at a time
    return send(r);
  }
  if (!x[2] && m === 'DELETE') {
    if (h.hold) return send({ error: 'hold', say: 'This house is on Hold. Lift the Hold first.' }, 409);
    const ok = await db.erase(env, hid, t);
    return ok ? send({ erased: true }) : send({ error: 'hold' }, 409);
  }
  if (x[2] === 'keep' && m === 'POST') { await db.touch(env, hid, t); await db.log(env, t, 'kept', hid).run(); return send({ house: view(await db.full(env, hid, t)) }); }
  if (x[2] === 'join' && m === 'POST') { // only after he says these notes belong to this house
    if (h.status !== 'found') return send({ error: 'bad' }, 400);
    const ok = await db.become(env, String(body.from || ''), h, t);
    return ok ? send({ house: view(await db.full(env, hid, t)) }) : send({ error: 'both', say: 'This house already has notes, checks or a gate code of its own, so both records stay.' }, 409);
  }
  if (x[2] === 'hold' && m === 'POST') {
    // Lifting a Hold clears any old warning, so a house past its date gets a new 30 days first.
    await env.DB.batch([env.DB.prepare('UPDATE house SET hold=?, warned=NULL WHERE id=?').bind(body.on ? 1 : 0, hid), db.log(env, t, body.on ? 'hold on' : 'hold lifted', hid)]);
    return send({ house: view(await db.full(env, hid, t)) });
  }
  if (x[2] === 'gate' && m === 'PUT') {
    const v = String(body.v || '').slice(0, 200), cur = await env.DB.prepare('SELECT v,ver,erase_at FROM gate WHERE house=? AND erase_at>?').bind(hid, t).first();
    if (cur && cur.ver !== body.ver && cur.v !== v) return send({ clash: { path: 'gate', mine: v, theirs: cur.v, ver: cur.ver, eraseAt: cur.erase_at } });
    if (cur && cur.v === v) return send({ gate: { v, ver: cur.ver, eraseAt: cur.erase_at } }); // the same code keeps its own date
    // Typed offline: the 14 days count from when it was typed.
    const typedAt = Math.min(t, Math.max(t - db.GATE, t - Math.max(0, +body.age || 0)));
    if (!v || typedAt + db.GATE <= t) await env.DB.prepare('DELETE FROM gate WHERE house=?').bind(hid).run();
    else await env.DB.prepare('INSERT INTO gate (house,v,ver,erase_at) VALUES (?1,?2,1,?3) ON CONFLICT(house) DO UPDATE SET v=excluded.v, ver=ver+1, erase_at=excluded.erase_at').bind(hid, v, typedAt + db.GATE).run();
    const g = await env.DB.prepare('SELECT v,ver,erase_at FROM gate WHERE house=?').bind(hid).first();
    return send({ gate: g ? { v: g.v, ver: g.ver, eraseAt: g.erase_at } : null });
  }
  return send({ error: 'not found' }, 404);
}

/* Sends the step it's on as it goes, one line each, and the answer as the last line. */
function steps(work) {
  const { readable, writable } = new TransformStream(), w = writable.getWriter(), line = x => w.write(new TextEncoder().encode(JSON.stringify(x) + '\n')).catch(() => {});
  (async () => {
    line({ step: 1 });
    try { const r = await work(n => line({ step: n })); line({ status: r.status, body: await r.json() }); }
    catch (e) { line({ status: tooMany(e) ? 429 : 500, body: { error: 'server' } }); }
    await w.close().catch(() => {});
  })();
  return new Response(readable, { headers: { ...HEAD, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
}
const LONG_ADDR = 'That\'s too long for an address. Type only the house number, street and city.';
/* Could these old words mean this house? Only enough to ask. */
function reads(words, h) {
  const q = parse(words), d = q.pre || q.post;
  return q.num === h.num && (q.names || []).includes(h.name) && q.frac === (h.frac || '') && (!q.type || q.type === h.type) && (!d || d === (h.pre || h.post)) && (!q.unit || q.unit === h.unit) && (!q.city || !h.city || q.city === h.city) && (!q.zip || !h.zip || q.zip === h.zip);
}
/* One search. Every outcome is saved, including "couldn't find it". */
async function find(env, body, t, tell = () => {}) {
  const typed = String(body.q || '').trim(), n = norm(typed), from = body.from ? String(body.from) : '', p = parse(typed);
  if (typed.length > 200) return send({ error: 'bad', say: LONG_ADDR }, 400);
  let r, house;
  const note = async (status, extra) => {
    const h = await db.ensure(env, { key: 'typed|' + n, status, label: typed }, t); // a "not confirmed" house keeps its status and notes
    await env.DB.batch([env.DB.prepare('INSERT INTO search (house,at,typed,norm) VALUES (?,?,?,?)').bind(h.id, t, typed, n), db.log(env, t, 'search: ' + status, h.id)]);
    return send({ ...extra, from: h.id, typed });
  };
  const known = n && await env.DB.prepare("SELECT h.* FROM search s JOIN house h ON h.id=s.house WHERE s.norm=? AND h.status IN ('found','unconfirmed') ORDER BY s.at DESC").bind(n).first();
  if (body.again) { // pull a saved house again
    const h = await db.byId(env, String(body.again));
    if (!h) return gone(env, String(body.again));
    if (!h.match) return send({ error: 'not found' }, 404);
    r = { ok: JSON.parse(h.match), same: h };
  } else {
    if (!typed) return send({ error: 'bad', say: 'Type an address first: house number, street and city.' }, 400);
    try { r = body.pick ? await matchPick(body.pick, source) : await match(typed, source); }
    catch {
      if (known) { await db.touch(env, known.id, t); return send({ house: view(await db.full(env, known.id, t)), failed: 'The state\'s address list didn\'t answer, so this is what was saved before.' }); }
      return note('failed', { fail: true, say: 'The state\'s address list couldn\'t load. Your search is saved. Try again in a minute.' });
    }
  }
  if (known?.status === 'unconfirmed' && (r.bad || r.missing)) { await db.touch(env, known.id, t); return send({ house: view(await db.full(env, known.id, t)), failed: 'Still not on the state address list.' }); }
  if (r.bad) return note('refused', { refused: true, say: r.say });
  if (r.missing) return note('missing', { missing: true, say: r.say });
  if (r.ask) return note('ask', { ask: r.ask });

  const h = r.same ? r.ok : { ...r.ok, unitState: r.unit, typedCity: body.pick?.agreed ? '' : p.city, typedZip: body.pick?.agreed ? '' : p.zip }; // agreed: he was shown that they don't match, and said it's the house
  h.label = label(h);
  tell(2);
  const F = await pull(h, { tell, fileRecord: (c, x) => fileRecord(env, c, x) });
  if (!r.same) {
    const c = read(h, F);
    const P = F.parts.parcel;
    if (P.situsOk) h.label = label({ ...h, city: h.city || P.city, zip: h.zip || P.zip });
    if (c.mismatch) return note('ask', { ask: { why: 'mismatch', say: c.mismatch + ' Is this the house?', options: [{ label: h.label, pick: { ...r.ok, ...(r.unit === 'typed' ? { unit: '', want: r.ok.unit } : {}), whole: true, agreed: true } }] } });
  }
  const par = F.parts.parcel, lot = par.state === 'ok' && par.situsOk ? par.id : '', street = [streetId(h), h.building || '', h.unit || ''].join('|'), key = [h.county, lot, street, ...(lot ? [''] : [h.city || '', h.zip || '', [h.lat, h.lon].map(x => (+x || 0).toFixed(4)).join()])].join('|');
  let join = null;
  if (r.same) house = r.same;
  else {
    // A lot that couldn't load leaves the lot number out of the key, so look for the same address first.
    // Two lots with one address stay two records.
    const near = (await env.DB.prepare("SELECT * FROM house WHERE status='found' AND street=?").bind(street).all()).results
      .filter(x => { const l = x.key.split('|')[1]; return l && lot ? l === lot : !apart(JSON.parse(x.match), h); });
    const same = near.find(x => x.key === key) || (near.length === 1 ? near[0] : null);
    house = await db.ensure(env, { key: same ? same.key : key, status: 'found', label: h.label, match: h, street }, t);
    // A record saved under these same words becomes this house only if the words name one house by themselves: a town or ZIP, and no question asked.
    // Anything else might be another house, so the page asks. Old notes under a matching address are offered too, while this house has none of its own.
    const plain = !body.pick && (p.city || p.zip), empty = !(await env.DB.prepare('SELECT 1 FROM field WHERE house=?1 UNION SELECT 1 FROM gate WHERE house=?1').bind(house.id).first());
    const olds = empty ? (await env.DB.prepare("SELECT id,label FROM house WHERE status='old'").all()).results.filter(o => reads(o.label, h)) : [];
    for (const x of new Set([from, known?.status === 'unconfirmed' ? known.id : '', ...olds.map(o => o.id)])) {
      const o = x && x !== house.id ? await db.byId(env, x) : null; if (!o) continue;
      if (norm(o.label) !== n || !plain || o.status === 'old') { if (['old', 'unconfirmed'].includes(o.status)) join ??= { id: o.id, label: o.label }; else if (norm(o.label) === n) await db.drop(env, x, t); continue; }
      if (!(await db.become(env, x, house, t))) await db.drop(env, x, t);
    }
    const typedOne = await env.DB.prepare('SELECT id FROM house WHERE key=?').bind('typed|' + n).first();
    if (typedOne) await db.drop(env, typedOne.id, t);
  }
  const here = 'WHERE EXISTS (SELECT 1 FROM house WHERE id=?1)'; // a house erased while its records were loading stays erased
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO pull (house,at,facts) SELECT ?1,?2,?3 ${here}`).bind(house.id, t, JSON.stringify(F)),
    env.DB.prepare(`INSERT INTO search (house,at,typed,norm) SELECT ?1,?2,?3,?4 ${here}`).bind(house.id, t, typed || h.label, body.pick ? 'picked|' + n : n || norm(h.label)), // words that needed a question never name one house by themselves
    env.DB.prepare('UPDATE house SET opened=?, warned=NULL WHERE id=?').bind(t, house.id), db.log(env, t, 'pulled', house.id),
  ]);
  const failed = Object.entries(F.parts).filter(([, v]) => v.state === 'failed').map(([k]) => k);
  const saved = await db.full(env, house.id, t);
  return saved ? send({ house: view(saved), again: !!r.same, failedParts: failed, join }) : gone(env, house.id);
}

const count = s => s.split(/\s+/).filter(Boolean).length;
const print = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + '-' + s.length; }; // a short fingerprint, so the same paste twice changes nothing
/* Old notes come in under the address they were first saved with. Running it twice changes nothing. */
async function bring(env, body, t) {
  const list = Array.isArray(body.houses) ? body.houses : [], out = { added: 0, already: 0, more: 0, words: 0, checks: 0, long: [] };
  if (list.length > 8) return send({ error: 'bad', say: 'Too many at once.' }, 400); // the page sends a few at a time
  for (const o of list) {
    const name = String(o.address || '').trim().slice(0, 200) || 'Notes saved without an address', key = 'old|' + String(o.key || norm(name)).slice(0, 300);
    const notes = String(o.notes || ''), cks = (Array.isArray(o.checks) ? o.checks : []).filter(c => /^[a-z]{1,12}$/.test(c)), mark = 'old notes brought in ' + print(notes + '|' + [...cks].sort());
    const had = await env.DB.prepare("SELECT id, (SELECT v FROM field f WHERE f.house=h.id AND path='notes') v, EXISTS (SELECT 1 FROM log l WHERE l.house=h.id AND l.event=?2) seen, (SELECT COUNT(*) FROM json_each(?3) j WHERE NOT EXISTS (SELECT 1 FROM field f WHERE f.house=h.id AND f.path='ck.'||j.value)) newck FROM house h WHERE oldkey=?1").bind(key, mark, JSON.stringify(cks)).first();
    if (had) { // the same address from another device: words and checks it doesn't have yet are added, never dropped
      const was = JSON.parse(had.v || '""') || '', all = [was, notes].filter(Boolean).join('\n'), words = notes.trim() && !was.includes(notes.trim());
      if (had.seen || (!words && !had.newck)) { out.already++; continue; }
      if (JSON.stringify(all).length > db.LONG) { out.long.push(name); continue; }
      await env.DB.batch([
        ...(words ? [env.DB.prepare("INSERT INTO field VALUES (?1,'notes',?2,1,?3) ON CONFLICT(house,path) DO UPDATE SET v=excluded.v, ver=ver+1, at=excluded.at").bind(had.id, JSON.stringify(all), t)] : []),
        env.DB.prepare("INSERT OR IGNORE INTO field (house,path,v,ver,at) SELECT ?1,'ck.'||value,'true',1,?2 FROM json_each(?3)").bind(had.id, t, JSON.stringify(cks)), db.log(env, t, mark, had.id),
      ]);
      out.more++; if (words) out.words += count(notes); out.checks += had.newck; continue;
    }
    const hid = db.id();
    if (JSON.stringify(notes).length > db.LONG) { out.long.push(name); continue; } // never cut: he's told which one didn't fit
    await env.DB.batch([
      env.DB.prepare("INSERT INTO house (id,key,oldkey,status,label,created,opened,imported) VALUES (?1,?2,?2,'old',?3,?4,?4,1)").bind(hid, key, name, t),
      ...(notes ? [env.DB.prepare("INSERT INTO field VALUES (?,'notes',?,1,?)").bind(hid, JSON.stringify(notes), t)] : []),
      env.DB.prepare("INSERT OR IGNORE INTO field (house,path,v,ver,at) SELECT ?1,'ck.'||value,'true',1,?2 FROM json_each(?3)").bind(hid, t, JSON.stringify(cks)),
      db.log(env, t, mark, hid),
    ]);
    out.added++; out.words += count(notes); out.checks += cks.length;
  }
  return send(out);
}
