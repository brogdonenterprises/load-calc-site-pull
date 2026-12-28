// Cuts a county's public file into small pieces for the app. Never reads an owner file.
// node tools/county-file.mjs douglas "Nov 2, 2026" Property_Location.txt Property_Improvements.txt public/county
// node tools/county-file.mjs boulder "Dec 28, 2026" Account_Parcels.csv Buildings.csv public/county
import { createReadStream, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { shard } from '../worker/files.js';
export function split(line, sep) { const out = []; let c = '', q = false; for (let i = 0; i < line.length; i++) { const x = line[i]; if (q) { if (x === '"') { if (line[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && !c.trim()) { q = true; c = ''; } else if (x === sep) { out.push(c.trim()); c = ''; } else c += x; } out.push(c.trim()); return out; }
const key = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
async function* rows(file, need) {
  let head, sep;
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    if (!head) { sep = ['|', '\t', ','].find(s => line.includes(s)); head = split(line.replace(/^\uFEFF/, ''), sep).map(key); for (const n of need) if (!head.includes(key(n))) throw new Error(`${file} has no "${n}" column. The county changed its file. It has: ${head.join(', ')}`); if (head.some(h => /owner|mailing/.test(h))) throw new Error(file + ' holds owner names. Use a file without them.'); continue; }
    const v = split(line, sep), r = {}; head.forEach((h, i) => { r[h] = v[i] ?? ''; }); yield r;
  }
}
const add = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
export const COUNTY = {
  async douglas(loc, imp) {
    const by = new Map(), out = new Map();
    for await (const r of rows(imp, ['Account_No', 'Built_Year', 'Built_as_SF', 'No_of_Story', 'No_of_Bedrooms', 'No_of_Bathrooms', 'Total_Finished_Basement_SF', 'Total_Unfinished_Basement_SF', 'Property_Type_Code'])) if (!/garage|shed|barn/i.test(r.builtas || '') && /res|condo|town|dup|mobile|^$/i.test(r.propertytypecode)) add(by, r.accountno, { year: r.builtyear, size: r.builtassf, stories: r.noofstory, beds: r.noofbedrooms, baths: r.noofbathrooms, fin: r.totalfinishedbasementsf, unfin: r.totalunfinishedbasementsf, units: r.noofunit, style: r.style });
    for await (const r of rows(loc, ['Account_No', 'State_Parcel_No', 'Address_No', 'Pre_Directional_Code', 'Street_Name', 'Street_Type_Code', 'Unit_No'])) { const id = r.stateparcelno.replace(/\D/g, ''); if (id && by.has(r.accountno)) for (const b of by.get(r.accountno)) add(out, id, { num: r.addressno, pre: r.predirectionalcode, name: r.streetname, type: r.streettypecode, unit: r.unitno, ...b }); }
    return { out, sizeName: '"Built as" square feet' };
  },
};
export async function build(county, date, a, b, dir) {
  const { out, sizeName } = await COUNTY[county](a, b), files = new Map();
  if (!out.size) throw new Error('No houses came out. Nothing was changed.');
  for (const [id, r] of out) { const s = shard(id); (files.get(s) || files.set(s, {}).get(s))[id] = r; }
  const d = `${dir}/${county}`; rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true });
  for (const [s, v] of files) writeFileSync(`${d}/${s}.json`, JSON.stringify(v));
  writeFileSync(`${d}/about.json`, JSON.stringify({ date, sizeName, houses: out.size })); return out.size;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(await build(...process.argv.slice(2)), 'lots written');
