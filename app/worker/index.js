import { match, matchPick, label, parse, streetId } from './address.js';
import { source, pull, read } from './facts.js';
import { signedIn, keyOk } from './auth.js';
import * as db from './store.js';
import { fileRecord } from './files.js';

const HEAD = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://basemap.nationalmap.gov; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'strict-transport-security': 'max-age=31536000',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEAD, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const plain = (t, status) => new Response(t, { status, headers: { ...HEAD, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname;
    if (env.OFF === '1') return plain('This app is turned off.', 503);
    try {
      if (p.startsWith('/backup/')) return await backup(req, env, p);
      if (!(await signedIn(req, env))) return plain('Sign in to use this app.', 403);
      if (p.startsWith('/api/')) return await api(req, env, u, p);
      const r = await env.ASSETS.fetch(req), h = new Headers(r.headers);
      for (const [k, v] of Object.entries(HEAD)) h.set(k, v);
      h.set('cache-control', 'no-cache');
      return new Response(r.body, { status: r.status, headers: h });
    } catch (e) {
      const limit = /exceeded.*(limit|quota)|D1_ERROR.*limit/i.test(String(e?.message));
      return send({ error: limit ? 'limit' : 'server' }, limit ? 429 : 500);
    }
  },
  async scheduled(_, env) { if (env.OFF !== '1') await db.daily(env, await db.now(env)); },
};

/* The backup script in Google. One key can only read. The other can only say which warning emails went out. */
async function backup(req, env, p) {
  const t = await db.now(env);
  if (p === '/backup/export' && req.method === 'GET') {
    if (!(await keyOk(req, env.BACKUP_KEY))) return plain('No.', 401);
    const get = async sql => (await env.DB.prepare(sql).all()).results;
    const since = +(new URL(req.url).searchParams.get('log') || 0) || 0;
    const house = await get('SELECT * FROM house'), daily = await db.meta(env, 'daily');
    return send({
      app: 'load-calc', made: t, count: house.length, house, field: await get('SELECT * FROM field'), pull: await get('SELECT * FROM pull'), search: await get('SELECT * FROM search'), gone: await get('SELECT * FROM gone'),
      log: (await env.DB.prepare('SELECT * FROM log WHERE id>? ORDER BY id LIMIT 5000').bind(since).all()).results,
      warn: house.filter(h => db.dates(h, t).warnDue).map(h => h.id), daily: daily && +daily,
    });
  }
  if (p === '/backup/report' && req.method === 'POST') {
    if (!(await keyOk(req, env.REPORT_KEY))) return plain('No.', 401);
    const b = await req.json().catch(() => ({})), run = [];
    for (const x of (Array.isArray(b.emailed) ? b.emailed : []).slice(0, 5000)) {
      const h = await db.byId(env, String(x));
      if (h && db.dates(h, t).warnDue) run.push(env.DB.prepare('UPDATE house SET warned=? WHERE id=? AND warned IS NULL AND hold=0 AND opened=?').bind(t, h.id, h.opened), db.log(env, t, 'warning email reported', h.id));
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
  const now = h.pulls[0], parts = {}, old = [];
  for (const { at, facts } of h.pulls) for (const [k, v] of Object.entries(facts.parts)) if (!parts[k] || (parts[k].state === 'failed' && v.state !== 'failed')) { if (parts[k]) old.push({ part: k, at }); parts[k] = v; }
  const use = h.fields['b.use']?.v;
  if (parts.building?.state === 'choose' && Number.isInteger(use) && parts.building.list[use]) parts.building = { ...parts.building, state: 'ok', use, chosen: true };
  const F = now ? { when: now.at, parts } : null;
  return { ...h, pulls: h.pulls.map(p => ({ at: p.at, failed: Object.entries(p.facts.parts).filter(([, v]) => v.state === 'failed').map(([k]) => k), lines: read(h.match || {}, p.facts).lines.map(l => [l.name, l.value, l.sure]) })), old, facts: F, read: read(h.match || { label: h.label }, F) };
};
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9/#]+/g, ' ').trim();

async function api(req, env, u, p) {
  const t = await db.now(env), m = req.method;
  // A page on another site can't add this header, so it can't change anything here.
  if (m !== 'GET' && req.headers.get('x-load-calc') !== '1') return send({ error: 'refused' }, 403);
  const body = m === 'GET' ? {} : await req.json().catch(() => null);
  if (!body) return send({ error: 'bad' }, 400);

  if (p === '/api/state' && m === 'GET') {
    const rows = (await env.DB.prepare('SELECT id,label,opened,warned,hold FROM house').all()).results;
    const d = rows.map(h => ({ ...h, ...db.dates(h, t) }));
    const lastGood = await db.meta(env, 'lastGood');
    return send({
      now: t, test: env.TEST === '1', count: rows.length,
      soon: d.filter(h => h.due).map(h => ({ id: h.id, label: h.label, due: h.due })), late: d.filter(h => h.late).length,
      backup: { lastGood: lastGood && +lastGood, copies: +(await db.meta(env, 'copies') || 0), problem: await db.meta(env, 'backupProblem') || '', stale: rows.length > 0 && t - Math.max(+lastGood || 0, lastGood ? 0 : Math.min(...rows.map(r => r.opened))) > 2 * 86400e3 },
    });
  }
  if (p === '/api/list' && m === 'GET') {
    const rows = (await env.DB.prepare("SELECT h.*, (SELECT MAX(at) FROM search s WHERE s.house=h.id) searched, (SELECT typed FROM search s WHERE s.house=h.id ORDER BY at DESC LIMIT 1) typed, (SELECT COUNT(*) FROM pull p WHERE p.house=h.id) pulls, (SELECT COUNT(*) FROM field f WHERE f.house=h.id AND f.path LIKE 'ck.%' AND f.v='true') checks, (SELECT 1 FROM field f WHERE f.house=h.id AND f.path='notes' AND f.v NOT IN ('\"\"','null')) notes FROM house h ORDER BY h.opened DESC").all()).results;
    return send({ now: t, list: rows.map(h => ({ id: h.id, label: h.label, status: h.status, typed: h.typed, searched: h.searched || h.created, opened: h.opened, pulls: h.pulls, checks: h.checks, notes: !!h.notes, hold: !!h.hold, imported: !!h.imported, ...db.dates(h, t) })) });
  }
  if (p === '/api/pull' && m === 'POST') return find(env, body, t);
  if (p === '/api/unconfirmed' && m === 'POST') {
    const typed = String(body.typed || '').trim().slice(0, 200), q = parse(typed);
    if (!q.num || q.other) return send({ error: 'bad', say: 'Type a Colorado address with a house number first.' }, 400);
    const h = await db.ensure(env, { key: 'typed|' + norm(typed), status: 'unconfirmed', label: typed }, t);
    await env.DB.batch([env.DB.prepare('INSERT INTO search (house,at,typed,norm) VALUES (?,?,?,?)').bind(h.id, t, typed, norm(typed)), db.log(env, t, 'saved as not confirmed', h.id)]);
    if (body.from && body.from !== h.id) await db.drop(env, String(body.from), t);
    return send({ house: view(await db.full(env, h.id, t)) });
  }
  if (p === '/api/all' && m === 'DELETE') {
    if (body.confirm !== 'DELETE ALL') return send({ error: 'bad' }, 400);
    return send(await db.eraseAll(env, t));
  }
  if (p === '/api/import' && m === 'POST') return bring(env, body, t);
  if (p === '/api/test-clock' && m === 'POST') {
    if (env.TEST !== '1') return send({ error: 'refused' }, 403);
    await db.setMeta(env, 'clock', +body.days * 86400e3).run();
    if (body.daily) await db.daily(env, await db.now(env));
    return send({ now: await db.now(env) });
  }
  const x = p.match(/^\/api\/house\/([0-9a-f-]{36})(?:\/(keep|hold|gate))?$/);
  if (!x) return send({ error: 'not found' }, 404);
  const hid = x[1], h = await db.byId(env, hid);
  if (!h) return send({ error: (await db.wasErased(env, hid)) ? 'erased' : 'not found' }, (await db.wasErased(env, hid)) ? 410 : 404);
  if (!x[2] && m === 'GET') {
    if (u.searchParams.get('open')) await db.touch(env, hid, t);
    return send({ house: view(await db.full(env, hid, t)) });
  }
  if (!x[2] && m === 'PATCH') {
    const r = await db.save(env, hid, Array.isArray(body.changes) ? body.changes.slice(0, 200) : [], t);
    if (r.bad) return send({ error: 'bad', say: 'That is too long to save.' }, 400);
    return send(r);
  }
  if (!x[2] && m === 'DELETE') {
    if (h.hold) return send({ error: 'hold', say: 'This house is on Hold. Lift the Hold first.' }, 409);
    const ok = await db.erase(env, hid, t);
    return ok ? send({ erased: true }) : send({ error: 'hold' }, 409);
  }
  if (x[2] === 'keep' && m === 'POST') { await db.touch(env, hid, t); await db.log(env, t, 'kept', hid).run(); return send({ house: view(await db.full(env, hid, t)) }); }
  if (x[2] === 'hold' && m === 'POST') {
    // Lifting a Hold clears any old warning, so a house past its date gets a new 30 days first.
    await env.DB.batch([env.DB.prepare('UPDATE house SET hold=?, warned=NULL WHERE id=?').bind(body.on ? 1 : 0, hid), db.log(env, t, body.on ? 'hold on' : 'hold lifted', hid)]);
    return send({ house: view(await db.full(env, hid, t)) });
  }
  if (x[2] === 'gate' && m === 'PUT') {
    const v = String(body.v || '').slice(0, 200), cur = await env.DB.prepare('SELECT v,ver FROM gate WHERE house=? AND erase_at>?').bind(hid, t).first();
    if (cur && cur.ver !== body.ver && cur.v !== v) return send({ clash: { path: 'gate', mine: v, theirs: cur.v, ver: cur.ver } });
    // Typed offline: the 14 days count from when it was typed.
    const typedAt = Math.min(t, Math.max(t - db.GATE, t - Math.max(0, +body.age || 0)));
    if (!v || typedAt + db.GATE <= t) await env.DB.prepare('DELETE FROM gate WHERE house=?').bind(hid).run();
    else await env.DB.prepare('INSERT INTO gate (house,v,ver,erase_at) VALUES (?1,?2,1,?3) ON CONFLICT(house) DO UPDATE SET v=excluded.v, ver=ver+1, erase_at=excluded.erase_at').bind(hid, v, typedAt + db.GATE).run();
    const g = await env.DB.prepare('SELECT v,ver,erase_at FROM gate WHERE house=?').bind(hid).first();
    return send({ gate: g ? { v: g.v, ver: g.ver, eraseAt: g.erase_at } : null });
  }
  return send({ error: 'not found' }, 404);
}

/* One search. Every outcome is saved, including "couldn't find it". */
async function find(env, body, t) {
  const typed = String(body.q || '').trim().slice(0, 200), n = norm(typed), from = body.from ? String(body.from) : '';
  let r, house;
  const note = async (status, extra) => {
    const h = await db.ensure(env, { key: 'typed|' + n, status, label: typed }, t);
    await env.DB.batch([env.DB.prepare('INSERT INTO search (house,at,typed,norm) VALUES (?,?,?,?)').bind(h.id, t, typed, n), db.log(env, t, 'search: ' + status, h.id)]);
    return send({ ...extra, from: h.id, typed });
  };
  const known = n && await env.DB.prepare("SELECT h.* FROM search s JOIN house h ON h.id=s.house WHERE s.norm=? AND h.status IN ('found','unconfirmed') ORDER BY s.at DESC").bind(n).first();
  if (body.again) { // pull a saved house again
    const h = await db.byId(env, String(body.again));
    if (!h?.match) return send({ error: 'not found' }, 404);
    r = { ok: JSON.parse(h.match), same: h };
  } else {
    if (!typed) return send({ error: 'bad', say: 'Type an address first: house number, street and city.' }, 400);
    try { r = body.pick ? await matchPick(body.pick, source) : await match(typed, source); }
    catch {
      if (known) return send({ house: view(await db.full(env, known.id, t)), failed: 'The state\'s address list didn\'t answer, so this is what was saved before.' });
      return note('failed', { fail: true, say: 'The state\'s address list couldn\'t load. Your search is saved. Try again in a minute.' });
    }
  }
  if (known?.status === 'unconfirmed' && !r.ok) { await db.touch(env, known.id, t); return send({ house: view(await db.full(env, known.id, t)), failed: 'Still not on the state address list.' }); }
  if (r.bad) return note('refused', { refused: true, say: r.say });
  if (r.missing) return note('missing', { missing: true, say: r.say });
  if (r.ask) return note('ask', { ask: r.ask });

  const h = r.same ? r.ok : { ...r.ok, unitState: r.unit, typedCity: body.pick ? '' : r.p.city, typedZip: body.pick ? '' : r.p.zip };
  h.label = label(h);
  const F = await pull(h, { fileRecord: (c, x) => fileRecord(env, c, x) });
  if (!r.same) {
    const c = read(h, F);
    const P = F.parts.parcel;
    if (P.situsOk) h.label = label({ ...h, city: h.city || P.city, zip: h.zip || P.zip });
    if (c.mismatch) return note('ask', { ask: { why: 'mismatch', say: c.mismatch + ' Is this the house?', options: [{ label: h.label, pick: { ...r.ok, whole: true } }] } });
  }
  const par = F.parts.parcel, lot = par.state === 'ok' && par.situsOk ? par.id : '', street = [streetId(h), h.unit || ''].join('|'), key = [h.county, lot, street].join('|');
  if (r.same) house = r.same;
  else {
    // A lot that couldn't load leaves the lot number out of the key, so look for the same address first.
    // Two lots with one address stay two records.
    const near = (await env.DB.prepare("SELECT * FROM house WHERE status='found' AND street=?").bind(street).all()).results
      .filter(x => { const l = x.key.split('|')[1]; return l === lot || ((!l || !lot) && (JSON.parse(x.match).city || '') === (h.city || '')); });
    const same = near.find(x => x.key === key) || (near.length === 1 ? near[0] : null);
    house = await db.ensure(env, { key: same ? same.key : key, status: 'found', label: h.label, match: h, street }, t);
    for (const x of new Set([from, known?.status === 'unconfirmed' ? known.id : ''])) if (x && x !== house.id && !(await db.become(env, x, house, t))) await db.drop(env, x, t);
    const typedOne = await env.DB.prepare('SELECT id FROM house WHERE key=?').bind('typed|' + n).first();
    if (typedOne) await db.drop(env, typedOne.id, t);
  }
  await env.DB.batch([
    env.DB.prepare('INSERT INTO pull (house,at,facts) VALUES (?,?,?)').bind(house.id, t, JSON.stringify(F)),
    env.DB.prepare('INSERT INTO search (house,at,typed,norm) VALUES (?,?,?,?)').bind(house.id, t, typed || h.label, n || norm(h.label)),
    env.DB.prepare('UPDATE house SET opened=?, warned=NULL WHERE id=?').bind(t, house.id), db.log(env, t, 'pulled', house.id),
  ]);
  const failed = Object.entries(F.parts).filter(([, v]) => v.state === 'failed').map(([k]) => k);
  return send({ house: view(await db.full(env, house.id, t)), again: !!r.same, failedParts: failed });
}

/* Old notes come in under the address they were first saved with. Running it twice changes nothing. */
async function bring(env, body, t) {
  const list = Array.isArray(body.houses) ? body.houses.slice(0, 500) : [], out = { added: 0, already: 0, words: 0, checks: 0 };
  for (const o of list) {
    const name = String(o.address || '').trim().slice(0, 200) || 'Notes saved without an address', key = 'old|' + String(o.key || norm(name)).slice(0, 300);
    const had = await env.DB.prepare('SELECT id FROM house WHERE oldkey=?').bind(key).first();
    if (had) { out.already++; continue; }
    const hid = db.id(), notes = String(o.notes || '').slice(0, 19000), cks = (Array.isArray(o.checks) ? o.checks : []).filter(c => /^[a-z]{1,12}$/.test(c));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO house (id,key,oldkey,status,label,created,opened,imported) VALUES (?1,?2,?2,'old',?3,?4,?4,1)").bind(hid, key, name, t),
      ...(notes ? [env.DB.prepare("INSERT INTO field VALUES (?,'notes',?,1,?)").bind(hid, JSON.stringify(notes), t)] : []),
      ...cks.map(c => env.DB.prepare('INSERT INTO field VALUES (?,?,?,1,?)').bind(hid, 'ck.' + c, 'true', t)),
      db.log(env, t, 'old notes brought in', hid),
    ]);
    out.added++; out.words += notes.split(/\s+/).filter(Boolean).length; out.checks += cks.length;
  }
  return send(out);
}
