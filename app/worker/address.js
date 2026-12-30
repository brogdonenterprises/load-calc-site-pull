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
const normUnit = v => clean(v).replace(/^(?:APARTMENT|APT|UNIT|SUITE|(?:STE|NO)(?=[.\s#\d])|#)\.?\s*#?\s*/, '').replace(/^#/, '').replace(/\s+/g, ' ').trim();
const FRAC = { '1/2': '1/2', '#1/2': '1/2', '½': '1/2', '.5': '1/2', '1/4': '1/4', '¼': '1/4', '3/4': '3/4', '¾': '3/4' };
const normFrac = v => FRAC[clean(v)] || clean(v);
const normBldg = v => clean(v).replace(/^(?:BUILDING|BLDG)\.?\s*#?\s*/, '').replace(/\s+/g, ' ').trim();
/* What was typed, as one key: 12½ and 12 1/2 are the same words, and 12 isn't. */
export const norm = s => String(s || '').replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ').toUpperCase().replace(/[^A-Z0-9/#]+/g, ' ').trim();
const cityName = v => clean(v).replace(/,?\s*CO\.?$/, '').replace(/^LONETREE$/, 'LONE TREE').replace(/^UNINC.*/, '').trim();

// "E St" and "North Ave" are streets named for a letter or a direction. "E Park" is Park, on the east side.
const isStreet = w => w.length === 2 && TYPE[w[1]] && (w[0].length > 2 || /^(?:ST|AVE|RD|DR|LN|CT|PL|BLVD|CIR)$/.test(TYPE[w[1]]));

export function parse(typed) {
  let s = String(typed || '').replace(/[\u2018\u2019]/g, "'").replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').toUpperCase().replace(/\s+/g, ' ').trim();
  const out = { typed: String(typed || '').trim(), num: '', frac: '', pre: '', name: '', type: '', post: '', unit: '', building: '', city: '', county: '', zip: '' };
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
    // "Cheyenne WY" after a comma, or "Chicago IL" after a street: the words before the state are its city.
    const tail = s.match(/,\s*[A-Z][A-Z .'-]*\s([A-Z]{2})\.?$/), words = s.split(/[\s,]+/);
    if (tail && STATES.has(tail[1])) return { ...out, other: tail[1] };
    if (last && STATES.has(last[1]) && !DIR[last[1]] && !TYPE[last[1]] && words.slice(2, -2).some(w => TYPE[w])) return { ...out, other: last[1] };
    for (const n of STATE_NAMES) if (new RegExp(`,(?:[^,]*\\s)?\\s*${n}$`).test(s)) return { ...out, other: n };
  }
  if (out.zip && !/^8[01]/.test(out.zip)) return { ...out, other: 'ZIP ' + out.zip };
  s = s.replace(/[\s,]+$/, '');
  // City: after the last comma, or a city we know at the end.
  const bits = s.split(',').map(x => x.trim()).filter(Boolean);
  if (bits.length > 1) {
    const tail = bits[bits.length - 1];
    if (!/^(?:#|APT|UNIT|STE|SUITE)/.test(tail) && !/\d/.test(tail)) { if (/ COUNTY$/.test(tail)) out.county = tail.slice(0, -7).trim(); else out.city = cityName(tail); bits.pop(); }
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
  m = s.match(/\s(?:#|APT\.?|APARTMENT|UNIT|STE\.?|SUITE)\s*(?:#|NO\.?\s*(?=\d))?\s*([A-Z0-9-]+)$/);
  if (m) { out.unit = normUnit(m[1]); s = s.slice(0, m.index).trim(); }
  const b = s.match(/\s(?:BLDG|BUILDING)\.?\s*#?\s*([A-Z0-9-]+)$/);
  if (b) { out.building = b[1]; s = s.slice(0, b.index).trim(); }
  else if (!m && (m = s.match(/\s(RM|ROOM|LOT|TRLR|FL)\s+([A-Z0-9-]+)$/))) { out.unit = (m[1] === 'ROOM' ? 'RM' : m[1]) + ' ' + m[2]; s = s.slice(0, m.index).trim(); }
  m = s.match(/^(\d+)(?:\s*-\s*([A-Z0-9]))?([A-Z])?(?:\s+(1\/2|1\/4|3\/4))?\s+(.+)$/);
  if (!m) return out;
  out.num = String(+m[1]);
  if (m[3] && DIR[m[3]] && !m[2] && !DIR[m[5].split(' ')[0]]) out.pre = DIR[m[3]]; // "100E Maple" is 100 East
  else if (!out.unit && (m[2] || m[3])) out.unit = m[2] || m[3];
  out.frac = m[4] || '';
  let w = m[5].replace(/\./g, '').split(' ');
  if (w.length > 1 && DIR[w[0]] && !isStreet(w)) out.pre = DIR[w.shift()];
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
  const county = clean(a.County);
  return {
    num: clean(a.AddrNum).replace(/^0+(?=\d)/, ''), frac: normFrac(a.NumSuf), pre: normDir(a.PreDir), name, type: normType(a.PostType), post: normDir(a.PostDir) || (clean(a.PostType).match(/^[A-Z]{2,}\s*([NSEW])$/) && !TYPE[clean(a.PostType)] ? clean(a.PostType).slice(-1) : ''),
    unit: normUnit(a.Unit), building: normBldg(a.Building), raw: clean(a.StreetName), city: cityName(a.PlaceName) || (/^(?:DENVER|BROOMFIELD)$/.test(county) ? county : ''), zip: clean(a.Zipcode).slice(0, 5), county, // those two counties are each one city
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
/* Two places in one county can both have a 15 Elm St. Rows are two places when the town, ZIP or spot on the map says so.
   A blank town is never taken for the listed one unless the spot or the ZIP agrees. */
const spot = r => Number.isFinite(r.lat) && Number.isFinite(r.lon);
const feet = (a, b) => Math.hypot((a.lat - b.lat) * 364567, (a.lon - b.lon) * 364567 * Math.cos(a.lat * Math.PI / 180));
export function apart(a, b) {
  if ((a.city && b.city && a.city !== b.city) || (a.zip && b.zip && a.zip !== b.zip)) return true;
  if (a.city && a.zip && a.city === b.city && a.zip === b.zip) return false; // one address can cover a large park or complex
  return spot(a) && spot(b) ? feet(a, b) > 2000 : !(a.zip && a.zip === b.zip) && (a.city || '') !== (b.city || '');
}
function places(R) {
  const out = [];
  for (const r of fullest(R)) { const g = out.find(g => streetId(g[0]) === streetId(r) && g.every(x => !apart(x, r))); if (g) g.push(r); else out.push([r]); }
  return out;
}
const fullest = R => [...R].sort((a, b) => !!b.city - !!a.city || !!b.zip - !!a.zip); // the fullest row speaks for the house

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
  let rows = [], cut = false;
  for (const n of p.names) { const got = await named(list, p.num, n); cut ||= got.full; rows = rows.concat(got); }
  const mine = r => r.num === p.num && p.names.includes(r.name) && r.frac === p.frac;
  let R = rows.map(fromRow).filter(mine);
  if (!R.length) {
    // "Hwy 74" and "County Rd 74" stay different streets. Only the spelling is allowed to slip.
    const first = p.name[0];
    const got = /\d/.test(p.name) ? [] : await list(`AddrNum='${sql(p.num)}' AND StreetName LIKE '${sql(first)}%'`); cut ||= got.full;
    const all = got.map(a => { rows.push(a); return fromRow(a); });
    R = all.filter(mine); // same name once marks like O'Fallon's are set aside
    const near = R.length ? [] : all.filter(r => r.num === p.num && r.frac === p.frac && distance(r.name, p.name) <= (p.name.length > 5 ? 2 : 1) && (!p.type || r.type === p.type) && (!p.city || !r.city || r.city === p.city));
    const opts = houses(near, p);
    if (opts.length) return { ask: { why: 'spelling', say: 'That exact street isn\'t on the state list. Did you mean one of these?', options: opts }, p };
    if (!R.length && !cut) return { missing: true, say: 'Couldn\'t confirm this house on the state address list. Check the spelling, or save it as "not confirmed."', p };
  }
  if (cut) return { ask: { why: 'toomany', say: 'The state list has more houses at this number than it can send at once, so a look-alike could be missing. Type the whole street name, or save it as "not confirmed."', options: [] }, p };
  const reasons = [];
  if (p.type) { const t = R.filter(r => r.type === p.type); if (t.length) R = t; else reasons.push('type'); }
  else if (new Set(R.map(r => r.type)).size > 1) reasons.push('type');
  const noDir = !p.pre && !p.post;
  if (!noDir) { const d = R.filter(r => dirOk(p, r)); if (d.length) R = d; else reasons.push('direction'); }
  // City and ZIP narrow the list, but only against rows that have one. A row with neither is never ruled out here.
  const fits = f => r => !p[f] || !r[f] || r[f] === p[f], city = fits('city'), zip = fits('zip');
  R = [R.filter(r => city(r) && zip(r) && fits('county')(r)), R.filter(r => p.city && r.city === p.city), R.filter(r => p.zip && r.zip === p.zip), R].find(x => x.length);
  if (noDir) {
    const seen = new Set();
    for (const c of new Set(R.map(r => r.county))) {
      const names = new Set(rows.map(a => clean(a.StreetName)).filter(n => R.some(r => r.name.endsWith(normName(n)))));
      for (const n of names) for (const d of await dirs(`County='${sql(c)}' AND StreetName='${sql(n)}'`, R.find(r => r.county === c)?.type)) seen.add(d);
    }
    if (seen.size > 1) reasons.push('direction');
  }
  if (places(R).length > 1) reasons.push('house');
  R = fullest(R);
  if (reasons.length) {
    const all = houses(R, p), many = all.length > 12;
    return { ask: { why: reasons[0], say: many ? `${all.length} houses fit. Add the city or ZIP and pull again.` : askWords(reasons[0], p), options: many ? [] : all }, p };
  }
  return { ...door(R, p.unit, p.building), p };
}
/* Which door at one address. The typed unit and building are kept until the list confirms them or says it doesn't have them. */
function door(R, unit, building, whole) {
  if (building) {
    const b = R.filter(r => r.building === building);
    if (b.length) R = b;
    else if (R.some(r => r.building)) return { ask: { why: 'unit', say: `Building ${building} isn't on the state list for this address. Which one is it?`, options: unitList(R) } };
    else unit = ['BLDG ' + building, unit].filter(Boolean).join(' ');
  }
  const doors = new Set(R.map(home).filter(Boolean)), bare = R.find(r => !home(r));
  if (unit) {
    const u = R.filter(r => r.unit === unit);
    if (new Set(u.map(home)).size > 1) return { ask: { why: 'unit', say: `More than one building here has a unit ${unit}. Which one?`, options: unitList(u) } };
    if (u.length) return { ok: u[0], unit: 'found' };
    if (R.some(r => r.unit)) return { ask: { why: 'unit', say: `Unit ${unit} isn't on the state list for this address. Which one is it?`, options: unitList(R) } };
    if (doors.size > 1) return { ask: { why: 'unit', say: `This address has more than one building, and the list doesn't say which one has unit ${unit}. Which building?`, options: unitsOnly(R.filter(home)).map(o => ({ ...o, pick: { ...o.pick, want: unit } })) } };
    return { ok: { ...R[0], unit }, unit: 'typed' };
  }
  if (whole && bare) return { ok: bare, unit: 'whole' };
  if (building && doors.size === 1) return { ok: R[0], unit: 'found' };
  if (R.some(r => r.unit) || doors.size > 1) return { ask: { why: 'unit', say: 'This address has more than one unit. Which one?', options: unitList(R) } };
  return { ok: R[0], unit: 'none' };
}
/* Every row at this number whose street has this word. A cut-off answer is asked for again with whole words only. */
async function named(list, num, name) {
  const w = sql(core(name)), at = `AddrNum='${sql(num)}' AND `, got = await list(at + `StreetName LIKE '%${w}%'`);
  return got.full ? list(at + `(StreetName='${w}' OR StreetName LIKE '${w} %' OR StreetName LIKE '% ${w}' OR StreetName LIKE '% ${w} %')`) : got;
}
const askWords = (w, p) => ({
  type: p.type ? 'That street type isn\'t on the state list at this number. Is it one of these?' : 'More than one street has this name. Which one?',
  direction: p.pre || p.post ? 'That N, S, E or W isn\'t on the state list at this number. Is it one of these?' : 'This street has more than one direction, and a neighbor\'s house could have the same number. Which one?',
  house: 'More than one house fits. Which one?',
}[w]);
/* One choice for each place. What he typed for the unit goes along, and no two choices read the same. */
function houses(R, p) {
  const all = places(R).map(g => ({ r: g[0], label: label(g[0], false) }));
  const same = o => all.filter(x => x.label === o.label).length > 1, add = f => { for (const [o, t] of all.filter(same).map(o => [o, f(o.r)])) o.label += t; };
  add(r => ` (${nice(r.county)} County)`); add(r => (spot(r) ? ` (map spot ${r.lat.toFixed(4)}, ${r.lon.toFixed(4)})` : ''));
  return all.map(o => ({ label: o.label, pick: { ...pickOf({ ...o.r, unit: '', building: '' }), want: p.unit, wantBldg: p.building } }));
}
// Units, plus the whole building when the list has the address by itself too.
function unitList(R) { const bare = R.find(r => !home(r)); return unitsOnly(R.filter(home)).concat(bare ? [{ label: 'The whole building', pick: { ...pickOf(bare), whole: true } }] : []); }
function unitsOnly(R) { const m = new Map(); for (const r of R) if (!m.has(home(r))) m.set(home(r), { label: label(r), pick: pickOf(r) }); return [...m.values()]; }
const pickOf = r => ({ num: r.num, frac: r.frac, pre: r.pre, name: r.name, type: r.type, post: r.post, unit: r.unit, building: r.building, city: r.city, zip: r.zip, county: r.county, lon: r.lon, lat: r.lat });

/* A tapped option is looked up again on the state list, so the page can't invent a house. */
export async function matchPick(k, { list }) {
  const got = await named(list, String(k.num), String(k.name)), str = v => String(v || '').slice(0, 20);
  const rows = fullest(got.map(fromRow).filter(r => ['num', 'frac', 'pre', 'name', 'type', 'post', 'county'].every(f => (r[f] || '') === (k[f] || '')) && !apart(r, k)));
  if (!rows.length) return { missing: true, say: 'Couldn\'t confirm this house on the state address list.' };
  if (k.want || k.wantBldg) return door(rows, str(k.want), str(k.building || k.wantBldg));
  if (k.unit || k.building) { const u = rows.find(r => r.unit === (k.unit || '') && r.building === (k.building || '')); return u ? { ok: u, unit: 'found' } : { missing: true, say: 'Couldn\'t confirm that unit.' }; }
  return door(rows, '', '', k.whole);
}
/* Name and type as one, so "Mountain View" matches however a list splits it. A line that leaves the type off isn't a match: "100 Maple" could be the Ct or the St. */
const street = (name, type) => normName([name, type].filter(Boolean).join(' ')).split(' ').map(w => TYPE[w] || w).join(' ');
/* Every way a list might spell this street. */
export function spellings(h) {
  const out = new Set([h.name, h.raw || h.name]);
  for (const [a, b] of [['MTN', 'MOUNTAIN'], ['MT', 'MOUNT'], ['ST', 'SAINT']]) for (const n of [...out]) out.add(n.replace(new RegExp(`\\b${a}\\b`, 'g'), b)).add(n.replace(new RegExp(`\\b${b}\\b`, 'g'), a));
  return [...out];
}
/* Does a county's own address line name this same house? A half number or a unit only the record has makes it another house. */
export function sameHouse(h, s, needUnit = true) {
  const half = FRAC[clean(s.unit)] || normFrac(s.frac), unit = FRAC[clean(s.unit)] ? '' : normUnit(s.unit);
  return h.num === String(+s.num || '') && (h.frac || '') === half && street(h.name, h.type) === street(s.name, normType(s.type)) && (h.pre || h.post) === (normDir(s.pre) || normDir(s.post)) && (!needUnit || (h.unit || '') === unit);
}
/* Reads a lot's one-line address: "100 E MAPLE CT UNIT B" or "100 E MAPLE CT B". Null when it isn't an address. */
export function readLine(v) {
  const m = clean(v).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim().match(/^0*(\d+)(?:\s+(1\/2|1\/4|3\/4))?\s+(.+)$/); if (!m) return null;
  let w = m[3], unit = ''; const u = w.match(/\s(?:(?:UNIT|APT|STE|SUITE)\s*#?|#)\s*([A-Z0-9/-]+)$/); if (u) { unit = u[1]; w = w.slice(0, u.index); }
  w = w.split(' '); const out = { num: m[1], frac: m[2] || '', pre: '', post: '', type: '', unit: '' };
  if (w.length > 1 && DIR[w[0]] && !isStreet(w)) out.pre = DIR[w.shift()];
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
  if (s.num !== h.num || s.frac !== (h.frac || '') || street(s.name, s.type) !== street(h.name, h.type)) return false;
  const mine = h.pre || h.post, its = s.pre || s.post;
  if (its ? its !== mine : mine && s.maybe !== mine) return false;
  const unit = s.unit || (s.maybe && s.maybe !== h.post ? s.maybe : '');
  if (unit && unit !== (h.unit || '')) return false;
  return true;
}
export const lotUnit = v => { const s = readLine(v); return s ? s.unit || s.maybe || '' : ''; };

/* Guesses while he types, from the state list, nearest Denver first. Only a help for typing: a tapped guess is looked up again like any other choice.
   near(where) returns rows. Result: {list:[{label,pick}], more}, or {wait:true} when there isn't enough typed yet. */
const spelledOut = { FIRST: '1ST', SECOND: '2ND', THIRD: '3RD', FOURTH: '4TH', FIFTH: '5TH', SIXTH: '6TH', SEVENTH: '7TH', EIGHTH: '8TH', NINTH: '9TH', TENTH: '10TH' };
const bare = s => String(s || '').toUpperCase().replace(/[.']/g, '').split(/[^A-Z0-9/]+/).filter(Boolean);
export async function guess(typed, near, most = 6) {
  const all = String(typed || '').toUpperCase().replace(/[\u2018\u2019]/g, "'").replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').replace(/#/g, ' UNIT '), m = all.match(/^\s*(\d{1,6})(?:\s+(1\/2|1\/4|3\/4))?\s+(.+)$/);
  if (!m) return { wait: true };
  const num = String(+m[1]), w = m[3].replace(/[^A-Z0-9'/]+/g, ' ').trim().split(' '), dir = w.length > 1 && DIR[w[0]] && !isStreet(w);
  let first = w[dir ? 1 : 0] || ''; first = spelledOut[first] || first;
  if (first.replace(/[^A-Z0-9]/g, '').length < (/^\d/.test(first) ? 1 : 2)) return { wait: true };
  const got = await near(`AddrNum='${num}' AND StreetName LIKE '${sql(first)}%'`), words = bare(w.map(x => spelledOut[x] || x).join(' '));
  // Every word typed has to start a word of the address, in order. "E", "East", "Ave" and "Avenue" all count.
  const says = (r, x) => {
    const d = v => Object.keys(DIR).filter(k => DIR[k] === v), t = v => (TYPE_WORDS[v] || v).split(' '), one = v => bare(v).map(y => [y]);
    const T = [...(r.pre ? [d(r.pre)] : []), ...one(r.raw), ...(r.type ? [t(r.type)] : []), ...(r.post ? [d(r.post)] : []), ...(r.building ? [['BLDG', 'BUILDING'], ...one(r.building)] : []), ...(r.unit ? [['UNIT', 'APT', 'STE', 'SUITE'], ...one(r.unit)] : []), ...one(r.city), ...one(r.county), ['CO', 'COLORADO'], ...one(r.zip)];
    let i = 0; for (const o of T) if (i < x.length && o.some(y => y.startsWith(x[i]) && (!/^\d{5}$/.test(y) || x[i].length > 2))) i++; return i === x.length;
  };
  const far = r => (spot(r) ? feet(r, { lat: 39.7392, lon: -104.9903 }) : Infinity);
  const R = got.map(fromRow).filter(r => r.num === num && (!m[2] || r.frac === m[2]) && says(r, words)), unit = parse(typed).unit;
  const list = houses(R.sort((a, b) => far(a) - far(b)), { unit, building: '' }).sort((a, b) => far(a.pick) - far(b.pick));
  return { list: list.slice(0, most), more: list.length > most || !!got.full };
}
