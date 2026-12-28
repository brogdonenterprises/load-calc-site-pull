// Everything the catalog database does. Times come from now(), which only the test copy can move.
const DAY = 86400e3;
export const KEEP = 3 * 365.25 * DAY, WARN = 30 * DAY, GATE = 14 * DAY;

export async function now(env) {
  if (env.TEST !== '1') return Date.now();
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k='clock'").first();
  return Date.now() + (r ? +r.v : 0);
}
export const id = () => crypto.randomUUID();
export const log = (env, at, event, house = '') => env.DB.prepare('INSERT INTO log (at,event,house) VALUES (?,?,?)').bind(at, event, house);
export const setMeta = (env, k, v) => env.DB.prepare('INSERT INTO meta (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, String(v));
export const meta = async (env, k) => (await env.DB.prepare('SELECT v FROM meta WHERE k=?').bind(k).first())?.v ?? null;

/* Dates for one house. Nothing erases unless the warning email really went out 30 days before. */
export function dates(h, t) {
  const warnAt = h.opened + KEEP - WARN;
  const due = h.hold || !h.warned ? null : Math.max(h.opened + KEEP, h.warned + WARN);
  return { warnAt, due, eraseAfter: h.opened + KEEP, warnDue: !h.hold && !h.warned && t >= warnAt, late: !h.hold && !h.warned && t >= warnAt + 2 * DAY };
}

export async function touch(env, hid, t) {
  await env.DB.prepare('UPDATE house SET opened=?, warned=NULL WHERE id=?').bind(t, hid).run();
}
export const byId = (env, hid) => env.DB.prepare('SELECT * FROM house WHERE id=?').bind(hid).first();
export const wasErased = async (env, hid) => !!(await env.DB.prepare('SELECT 1 FROM gone WHERE id=?').bind(hid).first());

/* Finds or makes the record for a key. Two requests at once still end with one record. */
export async function ensure(env, { key, status, label, match, street = '' }, t) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO house (id,key,status,label,match,created,opened,street) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(key) DO NOTHING').bind(id(), key, status, label, match ? JSON.stringify(match) : null, t, t, street),
    env.DB.prepare('UPDATE house SET status=?, label=?, match=COALESCE(?,match), opened=?, warned=NULL WHERE key=?').bind(status, label, match ? JSON.stringify(match) : null, t, key),
  ]);
  return env.DB.prepare('SELECT * FROM house WHERE key=?').bind(key).first();
}

export async function full(env, hid, t) {
  const h = await byId(env, hid);
  if (!h) return null;
  const [f, p, s, g] = await env.DB.batch([
    env.DB.prepare('SELECT path,v,ver FROM field WHERE house=?').bind(hid),
    env.DB.prepare('SELECT at,facts FROM pull WHERE house=? ORDER BY at DESC, id DESC').bind(hid),
    env.DB.prepare('SELECT at,typed FROM search WHERE house=? ORDER BY at DESC, id DESC LIMIT 20').bind(hid),
    env.DB.prepare('SELECT v,ver,erase_at FROM gate WHERE house=? AND erase_at>?').bind(hid, t),
  ]);
  return {
    id: h.id, status: h.status, label: h.label, match: h.match ? JSON.parse(h.match) : null, created: h.created, opened: h.opened, hold: !!h.hold, imported: !!h.imported, warned: h.warned,
    dates: dates(h, t), fields: Object.fromEntries(f.results.map(r => [r.path, { v: JSON.parse(r.v), ver: r.ver }])),
    pulls: p.results.map(r => ({ at: r.at, facts: JSON.parse(r.facts) })), searches: s.results,
    gate: g.results[0] ? { v: g.results[0].v, ver: g.results[0].ver, eraseAt: g.results[0].erase_at } : null,
  };
}

const PATH = /^(?:notes|ck\.[a-z]{1,12}|t\.[a-z]{1,12}|m\.[a-z0-9.]{1,40}|b\.use)$/;
/* Saves changes one box at a time. A box somebody else changed first isn't overwritten: both versions go back. */
export async function save(env, hid, changes, t) {
  const good = changes.filter(c => PATH.test(c.path) && JSON.stringify(c.v ?? null).length <= 20000);
  if (good.length !== changes.length) return { bad: true };
  const run = [];
  for (const c of good) {
    const v = JSON.stringify(c.v ?? null), ver = Number.isInteger(c.ver) ? c.ver : 0;
    run.push(env.DB.prepare('INSERT INTO field (house,path,v,ver,at) SELECT ?1,?2,?3,1,?4 WHERE ?5=0 AND EXISTS (SELECT 1 FROM house WHERE id=?1) ON CONFLICT(house,path) DO NOTHING').bind(hid, c.path, v, t, ver));
    run.push(env.DB.prepare('UPDATE field SET v=?3, ver=ver+1, at=?4 WHERE house=?1 AND path=?2 AND ver=?5 AND v<>?3').bind(hid, c.path, v, t, ver));
  }
  if (run.length) await env.DB.batch(run);
  const rows = (await env.DB.prepare('SELECT path,v,ver FROM field WHERE house=?').bind(hid).all()).results;
  const fields = {}, clashes = [];
  for (const c of good) {
    const r = rows.find(x => x.path === c.path); if (!r) continue;
    fields[c.path] = { v: JSON.parse(r.v), ver: r.ver };
    if (r.v !== JSON.stringify(c.v ?? null)) clashes.push({ path: c.path, mine: c.v ?? null, theirs: JSON.parse(r.v), ver: r.ver });
  }
  await touch(env, hid, t);
  return { fields, clashes };
}

/* Erase statements for one house. "AND hold=0" is inside each one, so a Hold set a moment earlier still wins. */
function eraseSql(env, hid, t, why, extra = '', args = []) {
  const ok = `EXISTS (SELECT 1 FROM house WHERE id=?1 AND hold=0 ${extra})`;
  const run = sql => env.DB.prepare(sql).bind(hid, ...args);
  return [
    env.DB.prepare(`INSERT OR IGNORE INTO gone (id,at) SELECT ?1,${+t} WHERE ${ok}`).bind(hid, ...args),
    env.DB.prepare(`INSERT INTO log (at,event,house) SELECT ${+t},'${why}',?1 WHERE ${ok}`).bind(hid, ...args),
    ...['field', 'pull', 'search', 'gate'].map(x => run(`DELETE FROM ${x} WHERE house=?1 AND ${ok}`)),
    run(`DELETE FROM house WHERE id=?1 AND hold=0 ${extra}`),
  ];
}
export async function erase(env, hid, t, why = 'erased') {
  await env.DB.batch(eraseSql(env, hid, t, why));
  return !(await byId(env, hid));
}
export async function eraseAll(env, t) {
  const ids = (await env.DB.prepare('SELECT id FROM house WHERE hold=0').all()).results.map(r => r.id);
  for (let i = 0; i < ids.length; i += 10) await env.DB.batch(ids.slice(i, i + 10).flatMap(x => eraseSql(env, x, t, 'erased by Delete all')));
  return { erased: ids.length, held: (await env.DB.prepare('SELECT id,label FROM house WHERE hold=1').all()).results };
}
/* The daily job. Uses the server's clock, never a device's. */
export async function daily(env, t) {
  const rows = (await env.DB.prepare('SELECT * FROM house WHERE hold=0 AND warned IS NOT NULL').all()).results.filter(h => { const d = dates(h, t).due; return d && t >= d; });
  for (const h of rows) await env.DB.batch(eraseSql(env, h.id, t, 'erased after 3 years', 'AND warned=?2 AND opened=?3', [h.warned, h.opened]));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM gate WHERE erase_at<=?').bind(t),
    env.DB.prepare('DELETE FROM log WHERE at<?').bind(t - 366 * DAY),
    log(env, t, 'daily check ran'), setMeta(env, 'daily', t),
  ]);
  return rows.length;
}
/* A record saved before the house was confirmed becomes that house, with its notes. If the house already has notes of its own, both records stay. */
export async function become(env, hid, house, t) {
  const old = await byId(env, hid);
  if (!old || old.id === house.id || !['old', 'unconfirmed'].includes(old.status)) return false;
  const n = async x => (await env.DB.prepare('SELECT COUNT(*) n FROM field WHERE house=?').bind(x).first()).n;
  if (await n(house.id)) return false;
  await env.DB.batch([
    ...['field', 'gate'].map(x => env.DB.prepare(`UPDATE OR IGNORE ${x} SET house=?1 WHERE house=?2`).bind(house.id, hid)),
    env.DB.prepare('UPDATE search SET house=?1 WHERE house=?2').bind(house.id, hid),
    env.DB.prepare('DELETE FROM house WHERE id=?').bind(hid),
    env.DB.prepare('INSERT OR IGNORE INTO gone (id,at) VALUES (?,?)').bind(hid, t),
    env.DB.prepare('UPDATE house SET oldkey=?, hold=MAX(hold,?), imported=? WHERE id=?').bind(old.oldkey, old.hold, old.imported, house.id),
    log(env, t, 'joined to the confirmed house', house.id),
  ]);
  return true;
}
export async function drop(env, hid, t) { // an unanswered search that became a real house: nothing typed is lost because it has no boxes
  const h = await byId(env, hid);
  if (!h || !['ask', 'missing', 'refused', 'failed'].includes(h.status)) return;
  const ok = 'EXISTS (SELECT 1 FROM house WHERE id=?1 AND hold=0) AND NOT EXISTS (SELECT 1 FROM field WHERE house=?1)';
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO gone (id,at) SELECT ?1,${+t} WHERE ${ok}`).bind(hid),
    env.DB.prepare(`DELETE FROM search WHERE house=?1 AND ${ok}`).bind(hid),
    env.DB.prepare(`DELETE FROM house WHERE id=?1 AND ${ok}`).bind(hid),
  ]);
}
