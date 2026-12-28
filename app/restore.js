// Turns a backup file into SQL for a NEW, empty database. Houses on the newest erase list stay erased.
// Use: node restore.js backup.json newest-backup.json > restore.sql
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const COLS = { house: ['id', 'key', 'status', 'label', 'match', 'created', 'opened', 'warned', 'hold', 'imported', 'street', 'oldkey'], field: ['house', 'path', 'v', 'ver', 'at'], pull: ['house', 'at', 'facts'], search: ['house', 'at', 'typed', 'norm'], gone: ['id', 'at'] };
const q = v => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
export function restore(copy, newest) {
  const gone = new Map([...copy.gone, ...newest.gone].map(g => [g.id, g])), out = [];
  for (const t of ['house', 'field', 'pull', 'search']) for (const r of copy[t]) if (!gone.has(t === 'house' ? r.id : r.house)) out.push(`INSERT INTO ${t} (${COLS[t].join(',')}) VALUES (${COLS[t].map(c => q(c === 'warned' ? null : r[c])).join(',')});`);
  for (const g of gone.values()) out.push(`INSERT INTO gone (id,at) VALUES (${q(g.id)},${q(g.at)});`);
  return { sql: out, houses: copy.house.filter(h => !gone.has(h.id)).length, dropped: copy.house.filter(h => gone.has(h.id)).length };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [a, b] = process.argv.slice(2); if (!a || !b) { console.error('Give the backup file, then the newest backup file.'); process.exit(1); }
  const r = restore(JSON.parse(readFileSync(a, 'utf8')), JSON.parse(readFileSync(b, 'utf8')));
  console.log(r.sql.join('\n')); console.error(`${r.houses} records to put back, ${r.dropped} left out because they were erased.`);
}
