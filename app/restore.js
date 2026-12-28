// Turns a backup file into SQL for a NEW, empty database. Houses on the newest erase list stay erased.
// Use: node restore.js backup.json newest-backup.json > restore.sql
// The files hold real addresses and notes: work in a private folder, not in the code folder, and erase them after.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const COLS = { house: ['id', 'key', 'status', 'label', 'match', 'created', 'opened', 'warned', 'hold', 'imported', 'street', 'oldkey'], field: ['house', 'path', 'v', 'ver', 'at'], pull: ['house', 'at', 'facts'], search: ['house', 'at', 'typed', 'norm'] };
const q = v => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
const day = t => new Date(t).toLocaleString('en-US', { timeZone: 'America/Denver', dateStyle: 'medium', timeStyle: 'short' });
export function restore(copy, newest) {
  for (const [n, c] of [['backup', copy], ['newest backup', newest]]) for (const t of ['house', 'field', 'pull', 'search', 'gone']) if (!Array.isArray(c?.[t])) throw new Error(`The ${n} file is missing its "${t}" part, so it can't be used.`);
  const list = new Map([...copy.gone, ...newest.gone].map(g => [g.id, g])), out = [], notes = [];
  // A record that was joined to another house wasn't erased. It comes back unless the house it joined was erased.
  const erased = id => { const seen = new Set(); let g = list.get(id); while (g?.into_id && !seen.has(g.id)) { seen.add(g.id); g = list.get(g.into_id); } return !!g && !g.into_id; };
  const held = new Set(newest.house.filter(h => h.hold).map(h => h.id)), back = new Set(copy.house.filter(h => !erased(h.id)).map(h => h.id));
  for (const t of Object.keys(COLS)) for (const r of copy[t]) if (back.has(t === 'house' ? r.id : r.house)) out.push(`INSERT INTO ${t} (${COLS[t].join(',')}) VALUES (${COLS[t].map(c => q(c === 'warned' ? null : c === 'hold' ? (r.hold || held.has(r.id) ? 1 : 0) : r[c])).join(',')});`);
  for (const g of list.values()) if (!back.has(g.id)) out.push(`INSERT INTO gone (id,at,into_id) VALUES (${q(g.id)},${q(g.at)},${q(g.into_id)});`);
  const joined = copy.house.filter(h => back.has(h.id) && list.has(h.id)).length, newer = newest.house.filter(h => !copy.house.some(x => x.id === h.id)).length;
  notes.push(`The erase list is from ${day(newest.made)}. Anything erased after that comes back, so erase it again.`);
  if (joined) notes.push(`${joined} came back as separate records. They were joined to a confirmed house after this backup.`);
  if (newer) notes.push(`${newer} records in the newest backup are not in this one, so they won't be there.`);
  return { sql: out, houses: back.size, dropped: copy.house.length - back.size, notes };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [a, b] = process.argv.slice(2); if (!a || !b) { console.error('Give the backup file, then the newest backup file.'); process.exit(1); }
  const r = restore(JSON.parse(readFileSync(a, 'utf8')), JSON.parse(readFileSync(b, 'utf8')));
  console.log(r.sql.join('\n')); console.error([`${r.houses} records to put back, ${r.dropped} left out because they were erased.`, ...r.notes].join('\n'));
}
