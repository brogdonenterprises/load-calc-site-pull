// Pulls facts for one matched house. Every part answers "ok", "none" (looked, nothing there) or "failed" (couldn't load).
// Nothing here ever asks a county for an owner's name or mailing address: outFields lists are spelled out.
import { sameHouse, normName, normDir, sameLot, lotUnit, spellings } from './address.js';

const OIT = 'https://gis.colorado.gov/Public/rest/services';
export const SVC = {
  address: OIT + '/Address_and_Parcel/Colorado_Public_Addresses/MapServer/0/query',
  parcel: OIT + '/Address_and_Parcel/Colorado_Public_Parcels/MapServer/0/query',
  city: OIT + '/OIT/Colorado_State_Basemap/MapServer/34/query',
  roads: OIT + '/OIT/Colorado_State_Basemap/MapServer/32/query',
  roadsMajor: OIT + '/OIT/Colorado_State_Basemap/MapServer/31/query',
  building: 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/USA_Structures_View/FeatureServer/0/query',
  denver: 'https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_real_property_residential_characteristics/FeatureServer/50/query',
  permits: 'https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_DEV_RESIDENTIALCONSTPERMIT_P/FeatureServer/316/query',
  jefferson: 'https://gisportal.jeffco.us/server2/rest/services/Parcel/MapServer/20/query',
  adams: 'https://services3.arcgis.com/4PNQOtAivErR7nbT/ArcGIS/rest/services/Property_Improvements/FeatureServer/0/query',
};
// One second try: the state's server sometimes answers with a web page instead of data.
export async function ask(url, params, tries = 2) {
  const u = url + '?' + new URLSearchParams({ f: 'json', returnGeometry: 'false', ...params });
  for (let i = 1; ; i++) try {
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.error || !Array.isArray(j.features)) throw new Error('service error');
    j.features.full = !!j.exceededTransferLimit || j.features.length >= +(params.resultRecordCount || Infinity); // there may be more than it sent
    return j.features;
  } catch (e) { if (i >= tries) throw e; }
}
const ADDR = 'County,AddrNum,NumSuf,St_PreMod,PreDir,PreType,StreetName,PostType,PostDir,Building,Unit,PlaceName,Zipcode,Latitude,Longitude';
export const source = {
  list: async where => { const got = await ask(SVC.address, { where, outFields: ADDR, resultRecordCount: 1000 }), rows = got.map(f => f.attributes); rows.full = got.full; return rows; },
  near: async where => { const got = await ask(SVC.address, { where, outFields: ADDR, resultRecordCount: 200 }, 1), rows = got.map(f => f.attributes); rows.full = got.full; return rows; }, // one quick try, for guesses while he types
  dirs: async where => (await ask(SVC.address, { where, outFields: 'PreDir,PostDir', returnDistinctValues: 'true' }))
    .map(f => normDir(f.attributes.PreDir) || normDir(f.attributes.PostDir)),
};
const at = (lon, lat) => ({ geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: 4326, outSR: 4326, spatialRel: 'esriSpatialRelIntersects' });
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const q = s => String(s).replace(/'/g, "''");

const names = h => spellings(h).map(n => `'${q(n)}'`).join(',');

/* geometry, in feet around a point */
const flat = (lat0, lon0) => { const ky = 364567, kx = ky * Math.cos(lat0 * Math.PI / 180); return p => [(p[0] - lon0) * kx, (p[1] - lat0) * ky]; };
const inRing = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [e, f] = ring[j]; if ((b > pt[1]) !== (f > pt[1]) && pt[0] < (e - a) * (pt[1] - b) / (f - b) + a) c = !c; } return c; };
const inside = (pt, g) => (g?.rings || []).reduce((c, r) => c !== inRing(pt, r), false);
const mid = ring => { let a = 0, x = 0, y = 0; const [ox, oy] = ring[0]; for (let i = 1; i < ring.length; i++) { const x1 = ring[i - 1][0] - ox, y1 = ring[i - 1][1] - oy, x2 = ring[i][0] - ox, y2 = ring[i][1] - oy, k = x1 * y2 - x2 * y1; a += k; x += (x1 + x2) * k; y += (y1 + y2) * k; } return a ? [ox + x / (3 * a), oy + y / (3 * a)] : ring[0]; };
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function storiesFrom(h) { h = num(h); return h === null || h <= 0 ? null : h <= 6 ? 1 : h <= 9 ? 2 : 3; }
/* A story count out of the county's own style words, such as "1 and 1/2 Story" or "One and Half Story Fin". Split, bi, tri and multi levels, frames and ranges give no plain count. */
export const words = s => {
  const t = String(s || '').toUpperCase().replace(/\bONE\b/g, '1').replace(/\bTWO\b/g, '2').replace(/\bTHREE\b/g, '3').replace(/(\d)\s*(?:AND|&|\+)?\s*(?:1\/2|HALF|½)/g, '$1.5');
  if (/SPLIT|LEVEL|RAISED|FRAME|\bLT\b|RISE|\d\s*[-+/]\s*\d|\d\+/.test(t)) return null;
  const m = t.match(/(?:^|[^\d.\/])(\d(?:\.5)?)\s*(?:STORY|STORIES|STY)/); return m ? +m[1] : /RANCH/.test(t) ? 1 : null;
};

/* County records. Each returns {state, rec?, why?}. A record counts only when its own address line is this house. */
const COUNTY = {
  async DENVER(h) {
    if (!h.parcel || !h.situsOk) return { state: 'none', why: 'No lot matched this address, so no county record is used.' };
    const rows = (await ask(SVC.denver, { where: `SITE_NBR=${+h.num} AND SITE_NAME IN (${names(h)})`, outFields: 'PARID,CD,OFCARD,SITE_NBR,SITE_DIR,SITE_NAME,SITE_MODE,SITE_MORE,AREA_ABG,BSMT_AREA,FBSMT_SQFT,STORY,BED_RMS,FULL_B,HLF_B,CCYRBLT,UNITS' })).map(f => f.attributes);
    return one(rows.filter(r => sameHouse(h, { num: r.SITE_NBR, pre: r.SITE_DIR, name: r.SITE_NAME, type: r.SITE_MODE, unit: r.SITE_MORE }) && r.PARID === h.parcel), r => ({
      year: num(r.CCYRBLT) || null, size: num(r.AREA_ABG) || null, sizeName: '"Area above ground" in the city record', sizeSure: false, basement: num(r.BSMT_AREA), finished: num(r.FBSMT_SQFT), stories: num(r.STORY) || null, beds: num(r.BED_RMS) || null, baths: !num(r.FULL_B) && !num(r.HLF_B) ? null : (num(r.FULL_B) || 0) + ' full, ' + (num(r.HLF_B) || 0) + ' half', units: num(r.UNITS), from: 'City of Denver property records',
    }));
  },
  async JEFFERSON(h) {
    if (!h.parcel) return { state: 'none', why: 'No parcel number to look up.' };
    const rows = (await ask(SVC.jefferson, { where: `PIN='${q(h.parcel)}'`, outFields: 'PIN,PRPSTRNUM,PRPSTRDIR,PRPSTRNAM,PRPSTRTYP,PRPSTRSFX,PRPSTRUNT,STTTYPUSE,STTYRBLT,STTGRSAREA,STTBSTAREA,STTNBRBLDG,STTNBRUNT' })).map(f => f.attributes);
    return one(rows.filter(r => sameHouse(h, { num: r.PRPSTRNUM, pre: r.PRPSTRDIR || r.PRPSTRSFX, name: r.PRPSTRNAM, type: r.PRPSTRTYP, unit: r.PRPSTRUNT })), r => ({
      year: num(r.STTYRBLT) || null, size: num(r.STTGRSAREA) || null, sizeName: '"Gross area" in the county record', sizeSure: true, sizeNote: 'The county counts above-ground and garden-level floors, measured outside. Basement not included.', basement: num(r.STTBSTAREA), finished: null, stories: words(r.STTTYPUSE), beds: null, baths: null, units: num(r.STTNBRUNT), from: 'Jefferson County parcel records', style: r.STTTYPUSE || '',
    }));
  },
  async ADAMS(h) {
    if (!h.parcel) return { state: 'none', why: 'No parcel number to look up.' };
    if (!h.situsOk || !h.unitOk) return { state: 'none', why: h.situsOk ? 'The county\'s record is for the whole lot, not this unit.' : 'The lot\'s address doesn\'t match this house.' };
    const pin = h.parcel.replace(/\D/g, '');
    const rows = (await ask(SVC.adams, { where: `parcelnb='${pin.padStart(13, '0')}'`, outFields: 'parcelnb,bldgid,bltasdesc,proptype,yrblt,sf,bedrooms,baths,bsmntsf,finbsmntsf' })).map(f => f.attributes).filter(r => /RESID/i.test(r.proptype || 'RESID') && String(r.parcelnb).replace(/^0+/, '') === pin.replace(/^0+/, ''));
    return one(rows, r => ({
      year: num(r.yrblt) || null, size: num(r.sf) || null, sizeName: '"SF" in the county record', sizeSure: false, basement: num(r.bsmntsf), finished: num(r.finbsmntsf), stories: words(r.bltasdesc), beds: num(r.bedrooms) || null, baths: num(r.baths) ? String(r.baths) : null, units: /DUPLEX/i.test(r.bltasdesc) ? 2 : /TRI-?PLEX/i.test(r.bltasdesc) ? 3 : /(?:FOUR|4)[- ]?PLEX/i.test(r.bltasdesc) ? 4 : null, from: 'Adams County property records', style: r.bltasdesc || '',
    }));
  },
};
function one(rows, make) {
  if (!rows.length) return { state: 'none', why: 'The county has no house record under this exact address.' };
  if (rows.length > 1) return { state: 'many', why: `The county has ${rows.length} records under this address, so none is used.`, recs: rows.map(make) };
  return { state: 'ok', rec: make(rows[0]) };
}
const FILE = { DOUGLAS: 1, BOULDER: 1 };

export async function pull(h, env) {
  const F = { when: Date.now(), parts: {} }, P = F.parts;
  const wait = new Set(), tell = () => { if (wait.size === 1 && wait.has('county')) env?.tell?.(3); }; // only the county is left
  const part = async (name, fn) => { wait.add(name); try { P[name] = await fn(); } catch { P[name] = { state: 'failed' }; } wait.delete(name); tell(); return P[name]; };
  const pt = [h.lon, h.lat], here = at(h.lon, h.lat);
  const parcel = part('parcel', async () => {
    const rows = (await ask(SVC.parcel, { ...here, outFields: 'OBJECTID,countyName,parcel_id,account,situsAdd,sitAddCty,sitAddZip,landSqft,URL' }))
      .filter(f => !/^CNTY_/.test(f.attributes.parcel_id || '') && (f.attributes.parcel_id || f.attributes.account));
    const same = f => sameLot(h, f.attributes.situsAdd);
    if (!rows.length) return { state: 'none' };
    const hits = rows.filter(f => same(f) === true), unknown = rows.filter(f => same(f) === null);
    const units = h.unit ? hits.filter(f => lotUnit(f.attributes.situsAdd) === h.unit) : [];
    const pickd = units.length === 1 ? units[0] : hits.length === 1 ? hits[0] : !hits.length && unknown.length === 1 && rows.length === 1 ? unknown[0] : null;
    if (!pickd) return hits.length > 1 ? { state: 'many', count: hits.length } : { state: 'mismatch' };
    const a = pickd.attributes;
    // The shape is asked for by itself: Denver's filler parcel covers the whole city and takes half a minute to send.
    const shape = (await ask(SVC.parcel, { objectIds: a.OBJECTID, returnGeometry: 'true', outSR: 4326, outFields: 'OBJECTID' }))[0]?.geometry;
    return { state: 'ok', id: a.parcel_id || a.account, county: a.countyName || '', situs: a.situsAdd || '', situsOk: same(pickd) === true, unitOk: !h.unit || lotUnit(a.situsAdd) === h.unit, city: String(a.sitAddCty || '').toUpperCase().trim(), zip: String(a.sitAddZip || '').slice(0, 5), lot: num(a.landSqft), url: /^https:\/\//i.test(a.URL || '') ? a.URL : '', shape: shape?.rings?.length ? { rings: shape.rings } : null };
  });
  const city = part('city', async () => { const r = await ask(SVC.city, { ...here, outFields: 'cityname' }); return r.length ? { state: 'ok', name: r[0].attributes.cityname } : { state: 'none' }; });
  const par = await parcel;
  const lot = par.state === 'ok' ? par.shape : null;
  const house = { ...h, parcel: par.state === 'ok' ? par.id : '', situsOk: par.situsOk, unitOk: par.unitOk !== false };
  const pad = 0.0022;
  const [, , roads] = await Promise.all([
    city,
    part('building', async () => {
      if (par.state === 'failed') return { state: 'failed', why: 'The lot couldn\'t load, so no building is used.' };
      if (!lot || !par.situsOk) return { state: 'noparcel', why: 'No lot matched this address, so no building is used.' };
      const xs = lot.rings.flat().map(p => p[0]), ys = lot.rings.flat().map(p => p[1]);
      const all = (await ask(SVC.building, { geometry: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].join(','), geometryType: 'esriGeometryEnvelope', inSR: 4326, outSR: 4326, spatialRel: 'esriSpatialRelIntersects', returnGeometry: 'true', outFields: 'SQFEET,HEIGHT,OCC_CLS,IMAGE_DATE' }))
        .filter(f => f.geometry?.rings?.length && inside(mid(f.geometry.rings[0]), lot));
      if (!all.length) return { state: 'none' };
      const B = all.map(f => ({ sqft: Math.round(num(f.attributes.SQFEET) || 0), stories: storiesFrom(f.attributes.HEIGHT), year: f.attributes.IMAGE_DATE ? new Date(f.attributes.IMAGE_DATE).getUTCFullYear() : null, ring: f.geometry.rings[0], key: Math.round(num(f.attributes.SQFEET) || 0) + '@' + f.geometry.rings[0][0].map(n => (+n).toFixed(6)).join(), hit: inside(pt, f.geometry) })).sort((a, b) => b.sqft - a.sqft);
      const hit = B.findIndex(b => b.hit), big = B.filter(b => b.sqft >= 500);
      // One house and small sheds is clear. Two house-sized buildings, with the address on neither, is not.
      const use = hit >= 0 && (B[hit].sqft >= 500 || big.length === 0) ? hit : big.length === 1 ? B.indexOf(big[0]) : B.length === 1 ? 0 : -1;
      return { state: use >= 0 ? 'ok' : 'choose', use, list: B, others: B.length - 1, twoHouses: big.length > 1 };
    }),
    part('roads', async () => {
      const box = { geometry: [h.lon - pad, h.lat - pad, h.lon + pad, h.lat + pad].join(','), geometryType: 'esriGeometryEnvelope', inSR: 4326, outSR: 4326, spatialRel: 'esriSpatialRelIntersects', returnGeometry: 'true', outFields: 'ROUTENAME' };
      const got = (await Promise.all([ask(SVC.roads, box), ask(SVC.roadsMajor, { ...box, outFields: '*' })])).flat();
      return { state: got.length ? 'ok' : 'none', got };
    }),
    part('county', async () => {
      const C = String(h.county || '').toUpperCase();
      if (COUNTY[C]) { if (par.state === 'failed') return { state: 'failed' }; return { ...(await COUNTY[C](house)), county: C }; }
      if (FILE[C] && par.state === 'failed') return { state: 'failed' };
      if (FILE[C] && env?.fileRecord) return { ...(await env.fileRecord(C, house)), county: C };
      return { state: 'closed', county: C };
    }),
    part('permits', async () => {
      const C = await city;
      if (C.state === 'failed') return { state: 'failed' };
      if (C.name !== 'Denver') return { state: 'closed' };
      const got = await ask(SVC.permits, { where: `ADDRESS_NUMBER=${+h.num} AND ADDRESS_STREETNAME IN (${names(h)})`, outFields: 'ADDRESS_NUMBER,ADDRESS_STREETNAME,DATE_ISSUED,PERMIT_NUM,CLASS,VALUATION,FINAL_DATE,CANCEL,ADDRESS_STREETDIR,ADDRESS_STREETTYPE,ADDRESS_UNIT', orderByFields: 'DATE_ISSUED DESC', resultRecordCount: 1000 });
      const rows = got.map(f => f.attributes)
        .filter(r => sameHouse(h, { num: r.ADDRESS_NUMBER, pre: r.ADDRESS_STREETDIR, name: r.ADDRESS_STREETNAME, type: r.ADDRESS_STREETTYPE, unit: r.ADDRESS_UNIT }, !!h.unit));
      if (got.full && !rows.length) return { state: 'failed' }; // a cut-off list can't prove there are none
      return { state: rows.length ? 'ok' : 'none', more: got.full || undefined, list: rows.map(r => ({ on: r.DATE_ISSUED, id: r.PERMIT_NUM, kind: r.CLASS, value: num(r.VALUATION), final: r.FINAL_DATE || null, canceled: r.CANCEL || null, unit: r.ADDRESS_UNIT || '' })) };
    }),
  ]);
  // Which way the front faces: from the house toward the street it's named for. Always a guess.
  if (roads.state === 'ok') {
    const b = P.building.state === 'ok' ? P.building.list[P.building.use] : null, from = b ? mid(b.ring) : pt, f = flat(from[1], from[0]);
    let best = null, other = Infinity;
    for (const r of roads.got) {
      const name = String(r.attributes.ROUTENAME || '').toUpperCase().trim(); if (!name) continue;
      const w = name.replace(/^(N|S|E|W)\s+/, ''), mine = normName(w).startsWith(h.name + ' ') || normName(w) === h.name;
      for (const path of r.geometry?.paths || []) for (let i = 1; i < path.length; i++) {
        const [x1, y1] = f(path[i - 1]), [x2, y2] = f(path[i]), l = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = l ? Math.max(0, Math.min(1, -(x1 * (x2 - x1) + y1 * (y2 - y1)) / l)) : 0, x = x1 + t * (x2 - x1), y = y1 + t * (y2 - y1), d = Math.hypot(x, y);
        if (mine) { if (!best || d < best.d) best = { d, x, y }; } else other = Math.min(other, d);
      }
    }
    if (best && best.d < 500) { const deg = (Math.atan2(best.x, best.y) * 180 / Math.PI + 360) % 360; P.roads = { state: 'ok', front: DIRS[Math.round(deg / 45) % 8], deg: Math.round(deg), corner: other < 130 }; }
    else P.roads = { state: 'none' };
  }
  return F;
}

/* Turns the raw parts into lines for the screen, the catalog and the copy. sure: true, false, or null for "you typed this". */
export function read(h, F, typed = {}) {
  const P = F?.parts || {}, L = [], add = (id, name, value, sure, note = '') => L.push({ id, name, value, sure, note });
  if (!F) return { lines: [], addressSure: false, check: '' };
  const par = P.parcel || {}, c = P.county || {}, rec = c.state === 'ok' ? c.rec : null;
  const b = P.building?.state === 'ok' ? P.building.list[P.building.use] : null;
  // City and ZIP as typed, against every place that lists them.
  const cities = [h.city, par.situsOk && par.city, P.city?.name].filter(Boolean).map(s => s.toUpperCase()), zips = [h.zip, par.situsOk && par.zip].filter(Boolean);
  const t = h.typedCity, z = h.typedZip, bad = [], blind = [];
  if (t) (cities.length ? !cities.includes(t) && bad.push(`city "${t}" (records say ${[...new Set(cities)].join(' or ')})`) : blind.push('city'));
  if (z) (zips.length ? !zips.includes(z) && bad.push(`ZIP ${z} (records say ${[...new Set(zips)].join(' or ')})`) : blind.push('ZIP'));
  const addressSure = !bad.length && !blind.length && h.unitState !== 'typed' && par.situsOk === true;
  const why = blind.length ? `${blind.join(' and ')} not checked: the records don't list one` : h.unitState === 'typed' ? 'the records don\'t list this unit' : par.state === 'failed' ? 'the lot couldn\'t load' : par.situsOk ? '' : par.state === 'ok' ? 'the lot record has no address to compare' : 'no lot matched this address';
  add('address', 'Address', h.label, addressSure, addressSure ? 'State address list and lot record agree' : 'Not sure: ' + why);
  const office = P.city?.state === 'ok' ? P.city.name : P.city?.state === 'none' ? `${title(h.county)} County (outside city limits)` : null;
  add('office', 'Permit office', office || 'Not known', !!office, office ? 'State city limits map, not the mailing city' : 'City limits couldn\'t load');
  const fail = 'Couldn\'t load', miss = c.state === 'failed' ? fail : 'Not found', note = c.state === 'failed' ? 'The county\'s records didn\'t answer. Try again.' : c.state === 'closed' ? `${title(c.county || h.county || '')} County has no records this app can read. Use the assessor link, then type it in.` : c.why || '';
  const fact = (id, name, v, sure, n) => add(id, name, v ?? (c.state === 'closed' || c.state === 'ok' ? 'Not listed' : miss), v !== null && v !== undefined && sure, v !== null && v !== undefined ? n : rec ? `${rec.from} don't list it` : note);
  fact('year', 'Year built', rec?.year ? String(rec.year) : null, true, rec?.from);
  fact('size', rec?.sizeName ? 'Square feet: ' + rec.sizeName : 'Square feet', rec?.size ? rec.size.toLocaleString('en-US') + ' sq ft' : null, rec?.sizeSure, rec ? rec.from + (rec.sizeNote ? '. ' + rec.sizeNote : '. I couldn\'t confirm what the county counts, so measure it.') : '');
  fact('basement', 'Basement', !rec || rec.basement === null ? null : rec.basement === 0 ? 'None on record' : `${rec.basement.toLocaleString('en-US')} sq ft` + (rec.finished !== null ? `, ${rec.finished.toLocaleString('en-US')} finished` : ', finished part not listed'), rec?.basement !== 0 && rec?.finished !== null, rec?.basement === 0 ? rec.from + '. The record shows none, but a blank looks the same. Check on site.' : rec?.from);
  const map = b?.stories, cs = rec?.stories;
  if (cs && map && Math.round(cs) !== map) add('stories', 'Stories', `County says ${cs}. Map height suggests ${map}.`, false, 'They disagree. Check on site.');
  else if (cs) add('stories', 'Stories', String(cs), true, rec.from);
  else if (map) add('stories', 'Stories', String(map), false, 'Guess from the roof height on the map');
  else add('stories', 'Stories', 'Not known', false, P.building?.state === 'failed' ? 'Building map couldn\'t load' : 'No county count, and no roof height on the map');
  fact('beds', 'Bedrooms', rec && rec.beds !== null ? String(rec.beds) : null, true, rec?.from);
  fact('baths', 'Baths', rec && rec.baths !== null ? rec.baths : null, true, rec?.from);
  if (rec?.units > 1) add('units', 'Shared walls', `The record shows ${rec.units} units`, false, 'Shared walls change the load. Check on site.');
  const B = P.building || {};
  if (b) add('footprint', 'Building outline on the map', `${b.sqft.toLocaleString('en-US')} sq ft`, false, `Includes an attached garage${b.year ? `. Photo from ${b.year}` : ''}.${B.others ? ` ${B.others} other building${B.others > 1 ? 's' : ''} on this lot.` : ''}`);
  else add('footprint', 'Building outline on the map', B.state === 'none' ? 'No building found on this lot' : B.state === 'choose' ? `${B.list.length} buildings on this lot. Which one is it?` : B.state === 'noparcel' ? 'Not shown' : fail, false, B.why || (B.state === 'none' ? 'New houses may be missing from the map.' : ''));
  const R = P.roads || {};
  add('front', 'Front faces', R.state === 'ok' ? `${R.front}, a guess` : R.state === 'failed' ? fail : 'Not known', false, R.state === 'ok' ? `Toward the named street${R.corner ? '. This may be a corner lot' : ''}. Check with a compass.` : 'Check with a compass.');
  add('parcel', 'Lot', par.state === 'ok' ? `${par.id}${par.lot ? `, ${Math.round(par.lot).toLocaleString('en-US')} sq ft` : ''}` : par.state === 'failed' ? fail : par.state === 'many' ? `${par.count} lot records at this address` : par.state === 'mismatch' ? 'The lot here has a different address, so it isn\'t used' : 'None found', par.state === 'ok' && par.situsOk === true, 'State parcel map');
  // If the address itself isn't sure, nothing found through it can be.
  if (!addressSure) for (const l of L) if (l.sure) { l.sure = false; l.note = 'The address isn\'t sure, so this isn\'t. ' + l.note; }
  return { lines: L, addressSure, mismatch: bad.length ? `The address found doesn't match the ${bad.join(' or the ')}.` : '', assessor: par.situsOk ? par.url : '', office };
}
const title = s => String(s).toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
