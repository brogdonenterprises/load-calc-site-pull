// Cuts a county's public file into small pieces for the app. Never reads an owner file.
// node tools/county-file.mjs douglas "Nov 2, 2026" Property_Location.txt Property_Improvements.txt public/county
// node tools/county-file.mjs boulder "Dec 28, 2026" Account_Parcels.csv Buildings.csv public/county
import { createReadStream, mkdirSync, writeFileSync, rmSync, readFileSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { shard } from '../worker/files.js';
export function split(line, sep) { const out = []; let c = '', q = false; for (let i = 0; i < line.length; i++) { const x = line[i]; if (q) { if (x === '"') { if (line[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && !c.trim()) { q = true; c = ''; } else if (x === sep) { out.push(c.trim()); c = ''; } else c += x; } out.push(c.trim()); return out; }
const key = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
// Douglas's files have no heading row. This is the column order on its download page, checked against the files Dec 28, 2026.
const ORDER = {
  loc: { of: 21, names: ['Account_No', 'Account_Type_Code', 'State_Parcel_No', 'Address_No', 'Pre_Directional_Code', 'Street_Name', 'Street_Type_Code', 'Unit_No'], ok: r => /^[\dA-Z]*$/i.test(r.stateparcelno) && /^\d*$/.test(r.addressno) && /^(N|S|E|W|NE|NW|SE|SW)?$/i.test(r.predirectionalcode) },
  imp: { of: 39, names: ['Account_No', 'Building_ID', 'Style', 'Occupancy_Code', 'Built_As_code', 'Built_As', 'Quality_Code', 'Property_Type_Code', 'Improvement_Type_Code', 'Completion_Percent', 'Unit_Type', 'No_of_Fireplace', 'Total_Garage_SF', 'Walkout_Basement_Flag', 'Total_Porch_SF', 'Total_Finished_Basement_SF', 'Total_Unfinished_Basement_SF', 'Roof_Construction_Type', 'Built_as_SF', 'Exterior_Construction', 'Interior_Construction', 'No_of_Story', 'Roof_Material_Code', 'Floor_Material_Type_Code', 'No_of_Bedrooms', 'No_of_Bathrooms', 'Built_Year', 'Remodeled_Year', 'Length_of_Mobile_Home', 'Width_of_Mobile_Home', 'Average_Story_Height', 'No_Of_Unit'], ok: r => /^[YN]?$/.test(r.walkoutbasementflag) && /^(0?|1[789]\d\d|20\d\d)$/.test(r.builtyear) && /^\d*(\.\d+)?$/.test(r.builtassf + r.nooffireplace) && +r.noofbedrooms < 400 },
};
/* Rows that don't fit their columns are left out and counted. Their house then shows "not listed" instead of a wrong number. */
export const skipped = { n: 0 };
const whole = (l, sep) => l.split(sep).filter(c => /^\s*"/.test(c) && !/"\s*$/.test(c.replace(/^\s*"/, ''))).length > l.split(sep).filter(c => !/^\s*"/.test(c) && /"\s*$/.test(c)).length; // a quoted cell is still open, so it goes on to the next line
/* bad collects the record number of every row that's left out, so the rest of that house can be left out too. */
async function* rows(file, need, order, fits = () => true, bad = new Set(), id = need[0]) {
  if (/owner|mail/i.test(file.split('/').pop())) throw new Error(file + ' looks like an owner file. This app never uses one.');
  let head, sep, n = 0, odd = 0, open = [];
  const read = line => {
    const v = split(line, sep), r = {}; head.forEach((h, i) => { r[h] = v[i] ?? ''; });
    return { r, ok: v.length === (order && head.length === order.names.length ? order.of : head.length) && (!order || order.ok(r)) && fits(r) };
  };
  const take = lines => { // a cell can run over a few lines. If joining them doesn't make a good row, a quote mark went astray, so each line is read by itself
    const one = read(lines.join(' ')), all = one.ok || lines.length === 1 ? [one] : lines.map(read); n += all.length;
    return all.filter(x => { if (!x.ok) { odd++; if (x.r[key(id)]) bad.add(x.r[key(id)]); } return x.ok; }).map(x => x.r);
  };
  for await (const raw of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    let line = raw;
    if (!line.trim() && !open.length) continue;
    if (!head) { line = line.replace(/^\uFEFF/, ''); sep = ['|', '\t', ','].find(s => line.includes(s));
      const first = split(line, sep);
      if (order && !first.map(key).includes(key(need[0]))) { if (first.length !== order.of) throw new Error(`${file} has ${first.length} columns, not ${order.of}. The county changed its file.`); head = order.names.map(key); }
    }
    if (!head) { head = split(line, sep).map(key); for (const n of need) if (!head.includes(key(n))) throw new Error(`${file} has no "${n}" column. The county changed its file. It has: ${head.join(', ')}`); if (head.some(h => /owner|mailing/.test(h))) throw new Error(file + ' holds owner names. Use a file without them.'); continue; }
    open.push(line);
    if (whole(open.join(' '), sep) && open.length < 6) continue;
    yield* take(open); open = [];
  }
  if (open.length) yield* take(open);
  skipped.n += odd;
  if (odd > n / 200) throw new Error(`${odd} of ${n} rows in ${file} don't fit their columns. The county changed its file. Nothing was changed.`);
}
const push = (m, k, v) => { (m.get(k) || m.set(k, []).get(k)).push(v); };
const DAMAGED = [{ bad: 1 }]; // the app says "not listed" for this lot, and why
/* A number no house has is a slip in the file, so it's left blank. */
const sane = (v, lo, hi) => (v !== '' && +v >= lo && +v <= hi ? v : ''), YEAR = new Date().getFullYear() + 1;
const tidy = b => ({ ...b, year: sane(b.year, 1800, YEAR), size: sane(b.size, 1, 60000), stories: sane(b.stories, 0.5, 5), beds: sane(b.beds, 0, 30), fin: sane(b.fin, 0, 30000), unfin: sane(b.unfin, 0, 30000), baths: /^[\d.]*$/.test(b.baths) ? sane(b.baths, 0, 30) : b.baths });
export const COUNTY = {
  async douglas(loc, imp) {
    const by = new Map(), out = new Map(), bad = new Set(), lots = new Set(), seen = new Set();
    for await (const r of rows(imp, ['Account_No', 'Built_Year', 'Built_as_SF', 'No_of_Story', 'No_of_Bedrooms', 'No_of_Bathrooms', 'Total_Finished_Basement_SF', 'Total_Unfinished_Basement_SF', 'Property_Type_Code'], ORDER.imp, undefined, bad)) if (!/garage|shed|barn/i.test(r.builtas || '') && /res|condo|town|dup|trip|mobile|^$/i.test(r.propertytypecode)) {
      const b = tidy({ year: r.builtyear, size: r.builtassf, stories: r.noofstory, beds: r.noofbedrooms, baths: r.noofbathrooms, fin: r.totalfinishedbasementsf, unfin: r.totalunfinishedbasementsf, units: r.noofunit, style: r.style }), same = JSON.stringify([r.accountno, r.buildingid, b]);
      if (!seen.has(same)) { seen.add(same); push(by, r.accountno, b); } // two houses that match in every way still have their own building numbers
    }
    seen.clear();
    for await (const r of rows(loc, ['Account_No', 'State_Parcel_No', 'Address_No', 'Pre_Directional_Code', 'Street_Name', 'Street_Type_Code', 'Unit_No'], ORDER.loc, undefined, lots, 'State_Parcel_No')) {
      const id = r.stateparcelno.replace(/\D/g, ''), a = { num: r.addressno, pre: r.predirectionalcode, name: r.streetname, type: r.streettypecode, unit: r.unitno }, same = JSON.stringify([r.accountno, id, a]); if (!id || seen.has(same)) continue; seen.add(same);
      if (bad.has(r.accountno)) lots.add(id); else for (const b of by.get(r.accountno) || []) push(out, id, { ...a, ...b });
    }
    for (const id of lots) if (/^\d{6,}$/.test(id.replace(/\D/g, ''))) out.set(id.replace(/\D/g, ''), DAMAGED);
    return { out, sizeName: '"Built as" square feet' };
  },
  // One row per kind of basement, so a house can have several rows. No addresses in these files: the app uses one only when the parcel's own address is the house.
  async boulder(parcels, buildings) {
    const by = new Map(), out = new Map(), bad = new Set(), lots = new Set(), seen = new Set(), kind = /finished area|lower lvl/i;
    for await (const r of rows(buildings, ['strap', 'bld_num', 'designCodeDscr', 'bldgClassDscr', 'builtYear', 'bsmtSF', 'bsmtTypeDscr', 'nbrBedRoom', 'nbrThreeQtrBaths', 'nbrFullBaths', 'nbrHalfBaths', 'TotalFinishedSF', 'UnitCount'], null, r => [r.totalfinishedsf, r.bsmtsf, r.nbrbedroom, r.nbrfullbaths, r.nbrthreeqtrbaths, r.nbrhalfbaths].every(x => /^\d*(\.\d+)?$/.test(x)) && /^(0?|1[789]\d\d|20\d\d)$/.test(r.builtyear) && r.strap, bad)) {
      if (!/res |res$|resid|single fam|condos|manufactured|dup/i.test(r.bldgclassdscr) || /non-res/i.test(r.bldgclassdscr) || !(+r.totalfinishedsf > 0)) continue;
      const a = by.get(r.strap) || by.set(r.strap, new Map()).get(r.strap);
      const facts = { year: r.builtyear, size: r.totalfinishedsf, stories: /^1.story/i.test(r.designcodedscr) ? '1' : '', beds: r.nbrbedroom, baths: [[r.nbrfullbaths, 'full'], [r.nbrthreeqtrbaths, 'three-quarter'], [r.nbrhalfbaths, 'half']].filter(x => +x[0] > 0).map(x => +x[0] + ' ' + x[1]).join(', '), units: r.unitcount, style: r.designcodedscr }, same = JSON.stringify(facts);
      const b = a.get(r.bldnum) || a.set(r.bldnum, { ...facts, same, base: new Map() }).get(r.bldnum);
      if (b.same !== same || (!r.bldnum && b.base.size)) bad.add(r.strap); // rows for one building that disagree, or rows that don't say which building
      if (kind.test(r.bsmttypedscr) ? !(+r.bsmtsf > 0) : +r.bsmtsf > 0 || !/^0?$/.test(r.bsmttypedscr)) b.unsure = true; // a kind of basement this loader doesn't know, so it says not listed
      else if (+r.bsmtsf > 0) b.base.set(r.bsmttypedscr + r.bsmtsf, [/unfinished/i.test(r.bsmttypedscr) ? 'unfin' : 'fin', +r.bsmtsf]); // the same row can repeat for a second garage
    }
    for await (const r of rows(parcels, ['strap', 'Parcelno'], null, undefined, lots, 'Parcelno')) {
      const id = r.parcelno.replace(/\D/g, ''); if (!id || seen.has(r.strap + '|' + id)) continue; seen.add(r.strap + '|' + id);
      if (bad.has(r.strap)) lots.add(id); else for (const { base, unsure, same, ...b } of by.get(r.strap)?.values() || []) { const t = { fin: 0, unfin: 0 }; for (const [k, v] of base.values()) t[k] += v; if (unsure) t.fin = t.unfin = ''; push(out, id, tidy({ ...b, ...t })); }
    }
    for (const id of lots) if (/^\d{6,}$/.test(id.replace(/\D/g, ''))) out.set(id.replace(/\D/g, ''), DAMAGED);
    return { out, sizeName: '"Total finished" square feet' };
  },
};
/* A real day on the calendar, and not one that hasn't come yet. */
const realDay = s => { const m = /^([A-Z][a-z]{2}) (\d{1,2}), (20\d\d)$/.exec(s || ''), d = m && new Date(s + ' 12:00 UTC'); return !!d && d.getUTCDate() === +m[2] && d.getTime() < Date.now() + 86400e3; };
export async function build(county, date, a, b, dir, smaller) {
  if (!Object.hasOwn(COUNTY, county)) throw new Error('This county has no file loader: ' + county);
  if (!realDay(date)) throw new Error('Give the date on the county\'s file, like "Nov 2, 2026".');
  skipped.n = 0; const { out, sizeName } = await COUNTY[county](a, b), files = new Map();
  if (!out.size) throw new Error('No houses came out. Nothing was changed.');
  let had = 0; try { had = JSON.parse(readFileSync(`${dir}/${county}/about.json`, 'utf8')).houses; } catch { /* first load */ }
  if (out.size < had * 0.9 && smaller !== '--smaller') throw new Error(`Only ${out.size} lots came out, and the last file had ${had}. The download may be cut short. Nothing was changed. If it's right, add --smaller at the end.`);
  for (const [id, r] of out) { const s = shard(id); (files.get(s) || files.set(s, {}).get(s))[id] = r; }
  const good = `${dir}/${county}`, d = good + '.new'; rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true });
  for (const [s, v] of files) writeFileSync(`${d}/${s}.json`, JSON.stringify(v));
  writeFileSync(`${d}/about.json`, JSON.stringify({ date, sizeName, houses: out.size }));
  rmSync(good, { recursive: true, force: true }); renameSync(d, good); return out.size; // the old set stays until the new one is whole
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(await build(...process.argv.slice(2)), 'lots written.', skipped.n, 'rows left out because they didn\'t fit their columns.');
