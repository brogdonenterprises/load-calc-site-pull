// Reads a typed Colorado address and matches it to the state's address list.
// Rule: when more than one house could fit, ask. Never pick for the person.

const DIR = { N: 'N', NORTH: 'N', S: 'S', SOUTH: 'S', E: 'E', EAST: 'E', W: 'W', WEST: 'W', NE: 'NE', NORTHEAST: 'NE', NW: 'NW', NORTHWEST: 'NW', SE: 'SE', SOUTHEAST: 'SE', SW: 'SW', SOUTHWEST: 'SW' };
const TYPE_WORDS = {
  ST: 'ST STREET STR', AVE: 'AVE AVENUE AV AVEN', DR: 'DR DRIVE DRV', RD: 'RD ROAD', WAY: 'WAY WY', CT: 'CT COURT CRT', PL: 'PL PLACE', CIR: 'CIR CIRCLE CR CIRC',
  LN: 'LN LANE', BLVD: 'BLVD BOULEVARD BLV', TRL: 'TRL TRAIL TR', PKWY: 'PKWY PARKWAY PKY PW', PT: 'PT POINT', VW: 'VW VIEW', LOOP: 'LOOP LP', HTS: 'HTS HEIGHTS',
  GRV: 'GRV GROVE', TER: 'TER TERRACE TERR', WALK: 'WALK', HWY: 'HWY HIGHWAY', RUN: 'RUN', PATH: 'PATH', MALL: 'MALL', CTR: 'CTR CENTER', ALY: 'ALY ALLEY', RDG: 'RDG RIDGE',
  BAY: 'BAY', CRES: 'CRES CRESCENT', EXPY: 'EXPY EXPRESSWAY', VIS: 'VIS VISTA', PLZ: 'PLZ PLAZA', GRN: 'GRN GREEN', SQ: 'SQ SQUARE', PARK: 'PARK', CV: 'CV COVE', SPUR: 'SPUR', ROW: 'ROW', GLN: 'GLN GLEN', CLOSE: 'CLOSE', PASS: 'PASS',
};
const TYPE = {};
for (const [k, v] of Object.entries(TYPE_WORDS)) for (const w of v.split(' ')) TYPE[w] = k;
const STATES = new Set('AL AK AZ AR CA CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
const STATE_NAMES = ['ALABAMA', 'ALASKA', 'ARIZONA', 'ARKANSAS', 'CALIFORNIA', 'CONNECTICUT', 'DELAWARE', 'FLORIDA', 'GEORGIA', 'HAWAII', 'IDAHO', 'ILLINOIS', 'INDIANA', 'IOWA', 'KANSAS', 'KENTUCKY', 'LOUISIANA', 'MAINE', 'MARYLAND', 'MASSACHUSETTS', 'MICHIGAN', 'MINNESOTA', 'MISSISSIPPI', 'MISSOURI', 'MONTANA', 'NEBRASKA', 'NEVADA', 'NEW HAMPSHIRE', 'NEW JERSEY', 'NEW MEXICO', 'NEW YORK', 'NORTH CAROLINA', 'NORTH DAKOTA', 'OHIO', 'OKLAHOMA', 'OREGON', 'PENNSYLVANIA', 'RHODE ISLAND', 'SOUTH CAROLINA', 'SOUTH DAKOTA', 'TENNESSEE', 'TEXAS', 'UTAH', 'VERMONT', 'VIRGINIA', 'WASHINGTON', 'WEST VIRGINIA', 'WISCONSIN', 'WYOMING'];
export const CITIES = ['HIGHLANDS RANCH', 'CASTLE ROCK', 'CASTLE PINES', 'LONE TREE', 'WHEAT RIDGE', 'GREENWOOD VILLAGE', 'CHERRY HILLS VILLAGE', 'COMMERCE CITY', 'FEDERAL HEIGHTS', 'COLORADO SPRINGS', 'FORT COLLINS', 'WOODLAND PARK', 'MANITOU SPRINGS', 'PALMER LAKE', 'BUFFALO CREEK', 'INDIAN HILLS', 'MOUNTAIN VIEW', 'BOW MAR', 'KEN CARYL', 'COLUMBINE VALLEY', 'ESTES PARK', 'IDAHO SPRINGS', 'DEER TRAIL',
  'DENVER', 'AURORA', 'LITTLETON', 'LAKEWOOD', 'ARVADA', 'CENTENNIAL', 'PARKER', 'ENGLEWOOD', 'GOLDEN', 'WESTMINSTER', 'EVERGREEN', 'MORRISON', 'LARKSPUR', 'CONIFER', 'BENNETT', 'SEDALIA', 'FRANKTOWN', 'EDGEWATER', 'PINE', 'BYERS', 'STRASBURG', 'WATKINS', 'KITTREDGE', 'FOXFIELD', 'IDLEDALE', 'LOUVIERS', 'ELBERT', 'SHERIDAN', 'LAKESIDE', 'ROXBOROUGH', 'BOULDER', 'BAILEY', 'BROOMFIELD', 'ELIZABETH', 'GLENDALE', 'THORNTON', 'NORTHGLENN', 'BRIGHTON', 'HENDERSON', 'LONGMONT', 'LAFAYETTE', 'LOUISVILLE', 'SUPERIOR', 'ERIE', 'LYONS', 'NEDERLAND', 'NIWOT', 'LOVELAND', 'GREELEY', 'WINDSOR', 'BERTHOUD', 'PUEBLO', 'FOUNTAIN', 'MONUMENT', 'GUNBARREL', 'DACONO', 'FREDERICK', 'FIRESTONE'];

const clean = v => { const s = String(v ?? '').trim(); return s === '<Null>' || s === '0' ? '' : s.toUpperCase(); };
export const normDir = v => DIR[clean(v)] || '';
// The list glues a direction onto some types ("PKWYN", "RD W") and doubles some ("AVCT").
export function normType(v) {
  const s = clean(v).replace(/\./g, '');
  if (!s) return '';
  if (TYPE[s]) return TYPE[s];
  const m = s.match(/^([A-Z]+?)\s*([NSEW])$/);
  return m && TYPE[m[1]] ? TYPE[m[1]] : s;
}
const HWY = /\b(?:COLORADO|STATE|US|U S|U\.S\.|CO|SH|INTERSTATE)?\s*(?:HWY|HIGHWAY|ROUTE)\b/g;
export function normName(v) {
  return clean(v).replace(/[.']/g, '').replace(/-/g, ' ')
    .replace(/\b(?:COUNTY\s+(?:ROAD|RD)|CTY\s+RD|C\s*R)\s+(?=\d)/g, 'CR ')
    .replace(HWY, ' HWY').replace(/\bSAINT\b/g, 'ST').replace(/\bMOUNT\b/g, 'MT').replace(/\bMOUNTAIN\b/g, 'MTN')
    .replace(/\s+/g, ' ').trim();
}
const normUnit = v => clean(v).replace(/^(?:APT|APARTMENT|UNIT|STE|SUITE|NO|#)\.?\s*#?\s*/, '').replace(/^#/, '').replace(/\s+/g, ' ').trim();
const FRAC = { '1/2': '1/2', '#1/2': '1/2', '½': '1/2', '.5': '1/2', '1/4': '1/4', '¼': '1/4', '3/4': '3/4', '¾': '3/4' };
const normFrac = v => FRAC[clean(v)] || clean(v);
const normBldg = v => clean(v).replace(/^(?:BUILDING|BLDG)\.?\s*#?\s*/, '').replace(/\s+/g, ' ').trim();
/* What was typed, as one key: 12½ and 12 1/2 are the same words, and 12 isn't. */
export const norm = s => String(s || '').replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ').toUpperCase().replace(/[^A-Z0-9/#]+/g, ' ').trim();
const cityName = v => clean(v).replace(/,?\s*CO\.?$/, '').replace(/^LONETREE$/, 'LONE TREE').replace(/^UNINC.*/, '').trim();

export function parse(typed) {
  let s = String(typed || '').replace(/[\u2018\u2019]/g, "'").replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').toUpperCase().replace(/\s+/g, ' ').trim();
  const out = { typed: String(typed || '').trim(), num: '', frac: '', pre: '', name: '', type: '', post: '', unit: '', city: '', zip: '' };
  s = s.replace(/,?\s*\b(?:USA|UNITED STATES)\.?$/, '').trim();
  let m = s.match(/(?:^|[\s,])(\d{5})(?:-?\d{4})?$/);
  if (m && s.length > m[0].length) { out.zip = m[1]; s = s.slice(0, m.index).replace(/[\s,]+$/, ''); }
  if (/(?:,|\s)\s*(?:CO|COLO|COLORADO)\.?$/.test(s) && !/^\d+\s+(?:[NSEW]\s+)?COLORADO$/.test(s)) s = s.replace(/[\s,]+(?:CO|COLO|COLORADO)\.?$/, '');
  else {
    const last = s.match(/[\s,]([A-Z]{2})\.?$/);
    // CT, NE, LA and the like are also street words, so a two-letter state only counts after a comma or before a ZIP.
    if (last && STATES.has(last[1]) && (out.zip || /,\s*[A-Z]{2}\.?$/.test(s)) && !(DIR[last[1]] || TYPE[last[1]]) ) return { ...out, other: last[1] };
    if (last && STATES.has(last[1]) && /,[^,]+,\s*[A-Z]{2}\.?$/.test(s)) return { ...out, other: last[1] };
    if (last && STATES.has(last[1]) && out.zip && !/^8[01]/.test(out.zip)) return { ...out, other: last[1] };
    for (const n of STATE_NAMES) if (new RegExp(`,\\s*${n}$`).test(s)) return { ...out, other: n };
  }
  if (out.zip && !/^8[01]/.test(out.zip)) return { ...out, other: 'ZIP ' + out.zip };
  s = s.replace(/[\s,]+$/, '');
  // City: after the last comma, or a city we know at the end.
  const bits = s.split(',').map(x => x.trim()).filter(Boolean);
  if (bits.length > 1) {
    const tail = bits[bits.length - 1];
    if (!/^(?:#|APT|UNIT|STE|SUITE)/.test(tail) && !/\d/.test(tail)) { out.city = cityName(tail); bits.pop(); }
    s = bits.join(' ');
  }
  s = s.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (!out.city) for (const c of CITIES) if (s.endsWith(' ' + c)) {
    const before = s.slice(0, -c.length).trim();
    const w = before.split(' ').filter(x => !DIR[x]);
    // "100 Golden" or "1 Pine St" are streets, not cities: something street-like must come first.
    if (w.length >= 2) { out.city = c; s = before; }
    break;
  }
  m = s.match(/\s(?:#|APT\.?|APARTMENT|UNIT|STE\.?|SUITE)\s*#?\s*([A-Z0-9-]+)$/);
  if (m) { out.unit = normUnit(m[1]); s = s.slice(0, m.index).trim(); }
  else if ((m = s.match(/\s(RM|ROOM|LOT|BLDG|TRLR|FL)\s+([A-Z0-9-]+)$/))) { out.unit = (m[1] === 'ROOM' ? 'RM' : m[1]) + ' ' + m[2]; s = s.slice(0, m.index).trim(); }
  m = s.match(/^(\d+)(?:\s*-\s*([A-Z0-9]))?([A-Z])?(?:\s+(1\/2|1\/4|3\/4))?\s+(.+)$/);
  if (!m) return out;
  out.num = String(+m[1]);
  if (!out.unit && (m[2] || m[3])) out.unit = m[2] || m[3];
  out.frac = m[4] || '';
  let w = m[5].replace(/\./g, '').split(' ');
  if (w.length > 1 && DIR[w[0]] && !(w.length === 2 && TYPE[w[1]] && w[0].length > 2)) out.pre = DIR[w.shift()];
  // "12 S. W. Elm" is rare. "38th Ave W" is common: a direction at the end.
  if (w.length > 1 && DIR[w[w.length - 1]]) out.post = DIR[w.pop()];
  const isHwy = /^(?:COUNTY|CTY|CR|C|STATE|US|U|CO|SH|HWY|HIGHWAY|COLORADO|INTERSTATE)$/.test(w[0]) && /^\d+[A-Z]?$/.test(w[w.length - 1]);
  if (!isHwy && w.length > 1 && TYPE[w[w.length - 1]]) out.type = TYPE[w.pop()];
  else if (!isHwy && w.length > 2 && TYPE[w[w.length - 2]] && !out.unit && /^[A-Z0-9]{1,4}$/.test(w[w.length - 1]) && /\d|^[A-Z]$/.test(w[w.length - 1])) { out.unit = w.pop(); out.type = TYPE[w.pop()]; }
  if (out.type && !out.post && w.length > 1 && DIR[w[w.length - 1]] && w[w.length - 1].length < 3) out.post = DIR[w.pop()];
  out.name = normName(w.join(' '));
  if (/^\d+$/.test(out.name) && !isHwy) { const n = +out.name; out.name += n % 100 > 10 && n % 100 < 14 ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] || 'TH'; }
  const spelled = { FIRST: '1ST', SECOND: '2ND', THIRD: '3RD', FOURTH: '4TH', FIFTH: '5TH', SIXTH: '6TH', SEVENTH: '7TH', EIGHTH: '8TH', NINTH: '9TH', TENTH: '10TH', ELEVENTH: '11TH', TWELFTH: '12TH', THIRTEENTH: '13TH' };
  out.names = spelled[out.name] ? [out.name, spelled[out.name]] : [out.name];
  return out;
}

export function fromRow(a) {
  const pre = clean(a.St_PreMod), preType = clean(a.PreType);
  const name = normName([pre, preType === 'CR' ? 'CR' : preType, a.StreetName].filter(Boolean).join(' '));
  return {
    num: clean(a.AddrNum).replace(/^0+(?=\d)/, ''), frac: normFrac(a.NumSuf), pre: normDir(a.PreDir), name, type: normType(a.PostType), post: normDir(a.PostDir) || (clean(a.PostType).match(/^[A-Z]{2,}\s*([NSEW])$/) && !TYPE[clean(a.PostType)] ? clean(a.PostType).slice(-1) : ''),
    unit: normUnit(a.Unit), building: normBldg(a.Building), city: cityName(a.PlaceName), zip: clean(a.Zipcode).slice(0, 5), county: clean(a.County),
    lon: a.Longitude, lat: a.Latitude,
  };
}
const nice = s => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/(\d)(St|Nd|Rd|Th)\b/g, (_, d, t) => d + t.toLowerCase());
export function label(r, unit = true) {
  const line = [r.num, r.frac, r.pre, nice(r.name).replace(/^Cr /, 'County Rd ').replace(/^Hwy /, 'Hwy '), r.type && nice(r.type), r.post].filter(Boolean).join(' ') + (unit && r.building ? ' Bldg ' + r.building : '') + (unit && r.unit ? (/^(?:RM|BLDG|LOT|TRLR|STE|FL)\b/.test(r.unit) ? ' ' : ' Unit ') + r.unit : '');
  return line + ', ' + (r.city ? nice(r.city) : /^(?:DENVER|BROOMFIELD)$/i.test(r.county) ? nice(r.county) : nice(r.county) + ' County') + ', CO' + (r.zip ? ' ' + r.zip : '');
}
export const streetId = r => [r.num, r.frac, r.pre, r.name, r.type, r.post, r.county].join('|');
const home = r => [r.building, r.unit].filter(Boolean).join('|'); // which door at that address
/* Two towns in one county can both have a 15 Elm St. A row with no city counts as the only town listed for that address. */
const places = R => new Set(R.map(r => { const id = streetId(r), towns = new Set(R.filter(x => x.city && streetId(x) === id).map(x => x.city)); return id + '|' + (r.city || (towns.size === 1 ? [...towns][0] : '')); }));

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[b.length];
}
const core = n => n.replace(/^(?:CR|HWY|ST|MT|OLD) /, '').split(' ').sort((a, b) => b.length - a.length)[0] || '';
const sql = s => s.replace(/'/g, "''").replace(/[%_]/g, '');
const dirOk = (p, r) => { const t = [p.pre, p.post].filter(Boolean).sort().join(), h = [r.pre, r.post].filter(Boolean).sort().join(); return t === h; };

/* list(where) returns rows from the state list. dirs(where) returns the directions a street has.
   Result: {bad}, {ask:{why,options}}, {missing} or {ok:row, checks} */
export async function match(typed, { list, dirs }) {
  const p = parse(typed);
  if (p.other) return { bad: 'state', say: `That looks like it's outside Colorado (${p.other}). This app only covers Colorado.`, p };
  if (!p.num || !p.name) return { bad: 'incomplete', say: 'Type the full address: house number, street and city.', p };
  let rows = [];
  for (const n of p.names) rows = rows.concat(await list(`AddrNum='${sql(p.num)}' AND StreetName LIKE '%${sql(core(n))}%'`));
  let R = rows.map(fromRow).filter(r => p.names.includes(r.name) && r.frac === p.frac);
  if (!R.length) {
    // "Hwy 74" and "County Rd 74" stay different streets. Only the spelling is allowed to slip.
    const first = p.name[0];
    const all = /\d/.test(p.name) ? [] : (await list(`AddrNum='${sql(p.num)}' AND StreetName LIKE '${sql(first)}%'`)).map(a => { rows.push(a); return fromRow(a); });
    R = all.filter(r => p.names.includes(r.name) && r.frac === p.frac); // same name once marks like O'Fallon's are set aside
    const near = R.length ? [] : all.filter(r => r.frac === p.frac && distance(r.name, p.name) <= (p.name.length > 5 ? 2 : 1) && (!p.type || r.type === p.type) && (!p.city || !r.city || r.city === p.city));
    const opts = houses(near);
    if (opts.length) return { ask: { why: 'spelling', say: 'That exact street isn\'t on the state list. Did you mean one of these?', options: opts }, p };
    if (!R.length) return { missing: true, say: 'Couldn\'t confirm this house on the state address list. Check the spelling, or save it as "not confirmed."', p };
  }
  const reasons = [];
  if (p.type) { const t = R.filter(r => r.type === p.type); if (t.length) R = t; else reasons.push('type'); }
  else if (new Set(R.map(r => r.type)).size > 1) reasons.push('type');
  const noDir = !p.pre && !p.post;
  if (!noDir) { const d = R.filter(r => dirOk(p, r)); if (d.length) R = d; else reasons.push('direction'); }
  // City and ZIP narrow the list, but only against rows that have one. A row with neither is never ruled out here.
  const cityHit = p.city ? R.filter(r => r.city === p.city) : [], zipHit = p.zip ? R.filter(r => r.zip === p.zip) : [];
  if (cityHit.length || zipHit.length) {
    const both = cityHit.filter(r => !p.zip || !r.zip || r.zip === p.zip);
    if (both.length) R = both;
    else if (zipHit.length && !cityHit.length) R = zipHit;
    else if (cityHit.length) R = cityHit;
  }
  if (noDir) {
    const seen = new Set();
    for (const c of new Set(R.map(r => r.county))) {
      const names = new Set(rows.map(a => clean(a.StreetName)).filter(n => R.some(r => r.name.endsWith(normName(n)))));
      for (const n of names) for (const d of await dirs(`County='${sql(c)}' AND StreetName='${sql(n)}'`, R.find(r => r.county === c)?.type)) seen.add(d);
    }
    if (seen.size > 1) reasons.push('direction');
  }
  if (places(R).size > 1) reasons.push('house');
  R = [...R].sort((a, b) => !!b.city - !!a.city || !!b.zip - !!a.zip); // the fullest row speaks for the house
  if (reasons.length) {
    const all = houses(R), many = all.length > 12;
    return { ask: { why: reasons[0], say: many ? `${all.length} houses fit. Add the city or ZIP and pull again.` : askWords(reasons[0], p), options: many ? [] : all }, p };
  }
  const units = [...new Set(R.map(r => r.unit).filter(Boolean))], doors = new Set(R.map(home).filter(Boolean));
  if (p.unit) {
    const u = R.filter(r => r.unit === p.unit);
    if (new Set(u.map(home)).size > 1) return { ask: { why: 'unit', say: `More than one building here has a unit ${p.unit}. Which one?`, options: unitList(u) }, p };
    if (u.length) return { ok: u[0], unit: 'found', p };
    if (units.length) return { ask: { why: 'unit', say: `Unit ${p.unit} isn't on the state list for this address. Which one is it?`, options: unitList(R) }, p };
    return { ok: { ...R[0], unit: p.unit }, unit: 'typed', p };
  }
  if (units.length || doors.size > 1) return { ask: { why: 'unit', say: 'This address has more than one unit. Which one?', options: unitList(R) }, p };
  return { ok: R[0], unit: 'none', p };
}
const askWords = (w, p) => ({
  type: p.type ? 'That street type isn\'t on the state list at this number. Is it one of these?' : 'More than one street has this name. Which one?',
  direction: p.pre || p.post ? 'That N, S, E or W isn\'t on the state list at this number. Is it one of these?' : 'This street has more than one direction, and a neighbor\'s house could have the same number. Which one?',
  house: 'More than one house fits. Which one?',
}[w]);
function houses(R) { const m = new Map(); for (const r of R) if (!m.has(streetId(r) + r.city)) m.set(streetId(r) + r.city, { label: label(r, false), pick: pickOf({ ...r, unit: '', building: '' }) }); return [...m.values()]; }
// Units, plus the whole building when the list has the address by itself too.
function unitList(R) { const bare = R.find(r => !home(r)); return unitsOnly(R.filter(home)).concat(bare ? [{ label: 'The whole building', pick: { ...pickOf(bare), whole: true } }] : []); }
function unitsOnly(R) { const m = new Map(); for (const r of R) if (!m.has(home(r))) m.set(home(r), { label: label(r), pick: pickOf(r) }); return [...m.values()]; }
const pickOf = r => ({ num: r.num, frac: r.frac, pre: r.pre, name: r.name, type: r.type, post: r.post, unit: r.unit, building: r.building, city: r.city, county: r.county, lon: r.lon, lat: r.lat });

/* A tapped option is looked up again on the state list, so the page can't invent a house. */
export async function matchPick(k, { list }) {
  const rows = (await list(`AddrNum='${sql(String(k.num))}' AND StreetName LIKE '%${sql(core(String(k.name)))}%'`)).map(fromRow)
    .filter(r => ['num', 'frac', 'pre', 'name', 'type', 'post', 'county', 'city'].every(f => (r[f] || '') === (k[f] || '')));
  if (!rows.length) return { missing: true, say: 'Couldn\'t confirm this house on the state address list.' };
  if (k.typedUnit && !rows.some(r => r.unit)) return { ok: { ...rows[0], unit: String(k.unit).slice(0, 20) }, unit: 'typed' };
  if (k.unit || k.building) { const u = rows.find(r => r.unit === (k.unit || '') && r.building === (k.building || '')); return u ? { ok: u, unit: 'found' } : { missing: true, say: 'Couldn\'t confirm that unit.' }; }
  if (rows.some(r => r.unit) || new Set(rows.map(home).filter(Boolean)).size > 1) {
    const bare = rows.find(r => !home(r));
    if (k.whole && bare) return { ok: bare, unit: 'whole' };
    return { ask: { why: 'unit', say: 'This address has more than one unit. Which one?', options: unitList(rows) } };
  }
  return { ok: rows[0], unit: 'none' };
}
/* Does a county's own address line name this same house? A half number or a unit only the record has makes it another house. */
export function sameHouse(h, s, needUnit = true) {
  const half = FRAC[clean(s.unit)] || normFrac(s.frac), unit = FRAC[clean(s.unit)] ? '' : normUnit(s.unit);
  return h.num === String(+s.num || '') && (h.frac || '') === half && h.name === normName(s.name) && (h.pre || h.post) === (normDir(s.pre) || normDir(s.post)) && (!h.type || !normType(s.type) || h.type === normType(s.type)) && (!needUnit || (h.unit || '') === unit);
}
/* Reads a lot's one-line address: "100 E MAPLE CT UNIT B" or "100 E MAPLE CT B". Null when it isn't an address. */
export function readLine(v) {
  const m = clean(v).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim().match(/^0*(\d+)(?:\s+(1\/2|1\/4|3\/4))?\s+(.+)$/); if (!m) return null;
  let w = m[3], unit = ''; const u = w.match(/\s(?:(?:UNIT|APT|STE|SUITE)\s*#?|#)\s*([A-Z0-9/-]+)$/); if (u) { unit = u[1]; w = w.slice(0, u.index); }
  w = w.split(' '); const out = { num: m[1], frac: m[2] || '', pre: '', post: '', type: '', unit: '' };
  if (w.length > 1 && DIR[w[0]] && !(w.length === 2 && TYPE[w[1]] && w[0].length > 2)) out.pre = DIR[w.shift()];
  if (/^(?:CR|HWY) \d/.test(normName(w.join(' ')).trim())) return { ...out, name: normName(w.join(' ')), unit: normUnit(unit) }; // "COUNTY RD 82E" is all name
  if (w.length > 2 && DIR[w[w.length - 1]] && w[w.length - 1].length > 2 && TYPE[w[w.length - 2]]) out.post = DIR[w.pop()];
  const end = () => { const t = w.length > 1 && TYPE[w[w.length - 1]]; if (t) { out.type = t; w.pop(); } return !!t; };
  if (!end() && w.length > 2 && /^(?:\d[A-Z0-9-]*|[A-Z]|[A-Z]-?\d+)$/.test(w[w.length - 1])) { // something after the street type: a direction or a unit
    const last = w[w.length - 1]; let i = w.length - 1; if (TYPE[w[i - 1]] && i > 1) { w.pop(); if (DIR[last]) out.maybe = last; else unit ||= last; end(); }
  }
  return { ...out, name: normName(w.join(' ')), unit: normUnit(unit) };
}
/* true: the lot is this house. false: it's another one. null: the lot has no address to compare. */
export function sameLot(h, v) {
  const s = readLine(v); if (!s) return null;
  if (s.num !== h.num || s.frac !== (h.frac || '') || (s.name !== h.name && s.name !== normName(h.name + ' ' + h.type))) return false;
  if (s.type && h.type && s.type !== h.type) return false;
  const mine = h.pre || h.post, its = s.pre || s.post;
  if (its ? its !== mine : mine && s.maybe !== mine) return false;
  const unit = s.unit || (s.maybe && s.maybe !== h.post ? s.maybe : '');
  if (unit && unit !== (h.unit || '')) return false;
  return true;
}
export const lotUnit = v => { const s = readLine(v); return s ? s.unit || s.maybe || '' : ''; };
