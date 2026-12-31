// Everything the catalog database does. Times come from now(), which only the test copy can move.
const DAY = 86400e3;
export const KEEP = 1096 * DAY, // 3 years, counting a leap day, so it's never early
  WARN = 30 * DAY, GATE = 14 * DAY;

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
export const goneRow = (env, hid) => env.DB.prepare('SELECT id, into_id FROM gone WHERE id=?').bind(hid).first();
/* A random name for this database, so the backup script can tell a restored one from the old one. */
export async function dbName(env) { await env.DB.prepare("INSERT OR IGNORE INTO meta (k,v) VALUES ('db',?)").bind(id()).run(); return meta(env, 'db'); }

/* When this database was first used. A restored one starts over, so nothing looks late on its first day. */
export async function began(env, t) { const had = await meta(env, 'began'); if (had) return +had; await env.DB.prepare("INSERT OR IGNORE INTO meta (k,v) VALUES ('began',?)").bind(String(t)).run(); return t; }

/* Finds or makes the record for a key. Two requests at once still end with one record. */
export async function ensure(env, { key, status, label, match, street = '' }, t) { // an answer to a search never turns a saved house back into a search
  await env.DB.batch([
    env.DB.prepare('INSERT INTO house (id,key,status,label,match,created,opened,street) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(key) DO NOTHING').bind(id(), key, status, label, match ? JSON.stringify(match) : null, t, t, street),
    env.DB.prepare("UPDATE house SET status=?1, label=?2, match=COALESCE(?3,match) WHERE key=?5 AND ?4>0 AND (?1 IN ('found','unconfirmed') OR status NOT IN ('found','unconfirmed','old'))").bind(status, label, match ? JSON.stringify(match) : null, t, key),
    env.DB.prepare('UPDATE house SET opened=?, warned=NULL WHERE key=?').bind(t, key),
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
    id: h.id, now: t, status: h.status, label: h.label, match: h.match ? JSON.parse(h.match) : null, created: h.created, opened: h.opened, hold: !!h.hold, imported: !!h.imported, warned: h.warned,
    dates: dates(h, t), fields: Object.fromEntries(f.results.map(r => [r.path, { v: JSON.parse(r.v), ver: r.ver }])),
    pulls: p.results.map(r => ({ at: r.at, facts: JSON.parse(r.facts) })), searches: s.results,
    gate: g.results[0] ? { v: g.results[0].v, ver: g.results[0].ver, eraseAt: g.results[0].erase_at } : null,
  };
}

const PATH = /^(?:notes|ck\.[a-z]{1,12}|t\.[a-z]{1,12}|m\.[a-z0-9.]{1,40}|b\.use)$/;
/* Saves changes one box at a time. A box somebody else changed first isn't overwritten: both versions go back. */
export const LONG = 200000;
const fits = c => JSON.stringify(c.v ?? null).length <= (c.path === 'notes' ? LONG : 20000);
export async function save(env, hid, changes, t) {
  const good = changes.filter(c => PATH.test(c.path) && fits(c)), refused = changes.filter(c => !good.includes(c)).map(c => String(c.path));
  const run = [];
  for (const c of good) {
    const v = JSON.stringify(c.v ?? null), ver = Number.isInteger(c.ver) ? c.ver : 0;
    run.push(env.DB.prepare('INSERT INTO field (house,path,v,ver,at) SELECT ?1,?2,?3,1,?4 WHERE ?5=0 AND EXISTS (SELECT 1 FROM house WHERE id=?1) ON CONFLICT(house,path) DO NOTHING').bind(hid, c.path, v, t, ver));
    run.push(env.DB.prepare('UPDATE field SET v=?3, ver=ver+1, at=?4 WHERE house=?1 AND path=?2 AND (ver=?5 OR v IN (SELECT value FROM json_each(?6))) AND v<>?3').bind(hid, c.path, v, t, ver, JSON.stringify((Array.isArray(c.sent) ? c.sent : []).slice(-3).map(x => JSON.stringify(x ?? null))))); // sent: what this same device sent before without hearing back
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
  return { fields, clashes, refused };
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
/* Anything whose house is gone goes too. */
const strays = env => ['field', 'pull', 'search', 'gate'].map(x => env.DB.prepare(`DELETE FROM ${x} WHERE house NOT IN (SELECT id FROM house)`));
export async function eraseAll(env, t, seen) {
  // He agreed to erase a certain number of records and to keep certain ones. If either changed since, he's asked again.
  const now = (await env.DB.prepare('SELECT id,hold FROM house').all()).results, held = now.filter(h => h.hold).map(h => h.id), n = now.length - held.length;
  if (seen && (seen.count !== n || [...held].sort().join() !== [...(Array.isArray(seen.held) ? seen.held : [])].sort().join())) return null;
  await env.DB.batch([ // one batch, so it's all or nothing
    env.DB.prepare('INSERT OR IGNORE INTO gone (id,at) SELECT id,? FROM house WHERE hold=0').bind(t),
    env.DB.prepare("INSERT INTO log (at,event,house) SELECT ?,'erased by Delete all',id FROM house WHERE hold=0").bind(t),
    ...['field', 'pull', 'search', 'gate'].map(x => env.DB.prepare(`DELETE FROM ${x} WHERE house IN (SELECT id FROM house WHERE hold=0)`)),
    env.DB.prepare('DELETE FROM house WHERE hold=0'), ...strays(env),
  ]);
  return { erased: n, held: (await env.DB.prepare('SELECT id,label FROM house WHERE hold=1').all()).results };
}
/* The daily job. Uses the server's clock, never a device's. */
export async function daily(env, t, off = false) {
  // Gate codes go first and by themselves, so nothing else can hold them up. This runs even while the app is off.
  await env.DB.prepare('DELETE FROM gate WHERE erase_at<=?').bind(t).run();
  if (off) return 0;
  // All of them in one batch, however many there are: the free plan allows only so many database steps in one run.
  const due = `hold=0 AND warned IS NOT NULL AND opened<=${t - KEEP} AND warned<=${t - WARN}`, count = async () => (await env.DB.prepare(`SELECT COUNT(*) n FROM house WHERE ${due}`).first()).n;
  const before = await count(); let left = 0;
  if (before) try {
    await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO gone (id,at) SELECT id,${t} FROM house WHERE ${due}`),
      env.DB.prepare(`INSERT INTO log (at,event,house) SELECT ${t},'erased after 3 years',id FROM house WHERE ${due}`),
      ...['field', 'pull', 'search', 'gate'].map(x => env.DB.prepare(`DELETE FROM ${x} WHERE house IN (SELECT id FROM house WHERE ${due})`)),
      env.DB.prepare(`DELETE FROM house WHERE ${due}`),
    ]);
  } catch { // one bad record stops the batch, so try a few by themselves. Different ones each day, so a bad one can't hold up the rest.
    for (const h of (await env.DB.prepare(`SELECT id,warned,opened FROM house WHERE ${due} ORDER BY RANDOM() LIMIT 4`).all()).results) try { await env.DB.batch(eraseSql(env, h.id, t, 'erased after 3 years', 'AND warned=?2 AND opened=?3', [h.warned, h.opened])); } catch { /* counted below */ }
    left = await count();
  }
  await env.DB.batch([...strays(env), env.DB.prepare('DELETE FROM log WHERE at<?').bind(t - 366 * DAY), log(env, t, left ? `daily check: ${left} could not be erased` : 'daily check ran'), ...(left ? [] : [setMeta(env, 'daily', t)])]);
  return before - left;
}
/* A record saved before the house was confirmed becomes that house, with its notes, gate code and Hold. If the house already has any of its own, both records stay. */
export async function become(env, hid, house, t) {
  const old = await byId(env, hid);
  if (!old || old.id === house.id || !['old', 'unconfirmed'].includes(old.status)) return false;
  const none = "NOT EXISTS (SELECT 1 FROM field WHERE house=?1) AND NOT EXISTS (SELECT 1 FROM gate WHERE house=?1) AND NOT EXISTS (SELECT 1 FROM gone WHERE id=?2)";
  // The list of joined records is written first and only if the house is empty. Every other step looks for that entry, so two taps at once can't mix notes.
  const done = 'EXISTS (SELECT 1 FROM gone WHERE id=?2 AND into_id=?1)', ok = `${done} AND EXISTS (SELECT 1 FROM house WHERE id=?2)`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO gone (id,at,into_id) SELECT ?2,${+t},?1 WHERE ${none}`).bind(house.id, hid),
    ...['field', 'gate', 'search'].map(x => env.DB.prepare(`UPDATE ${x} SET house=?1 WHERE house=?2 AND ${ok}`).bind(house.id, hid)),
    env.DB.prepare(`UPDATE house SET hold=MAX(hold,?3), imported=MAX(imported,?4) WHERE id=?1 AND ${ok}`).bind(house.id, hid, old.hold, old.imported),
    env.DB.prepare(`DELETE FROM house WHERE id=?2 AND ${done}`).bind(house.id, hid),
    env.DB.prepare(`UPDATE house SET oldkey=?3 WHERE id=?1 AND ?3 IS NOT NULL AND ${done}`).bind(house.id, hid, old.oldkey),
    log(env, t, 'joined to the confirmed house', house.id),
  ]);
  return !(await byId(env, hid));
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
