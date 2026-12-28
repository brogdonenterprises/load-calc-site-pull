// Douglas and Boulder publish files instead of a live lookup. tools/county-file.mjs cuts each file into small pieces
// that sit behind the same sign-in as the app. If a county's pieces aren't there, that county is just a link.
import { sameHouse } from './address.js';
export const shard = id => String(Number(String(id).replace(/\D/g, '').slice(-14)) % 1999); // small pieces, about 12 KB each, because the free plan allows little work per look-up
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const NAME = { DOUGLAS: 'Douglas', BOULDER: 'Boulder' };
export async function fileRecord(env, county, h) {
  const read = async p => { const r = await env.ASSETS.fetch('https://files.local/county/' + county.toLowerCase() + '/' + p); if (r.status === 404) return null; if (!r.ok) throw new Error('file'); return r.json(); };
  const about = await read('about.json');
  if (!about) return { state: 'closed' };
  const id = String(h.parcel || '').replace(/\D/g, '');
  if (!id) return { state: 'none', why: 'No parcel number to look up.' };
  const from = `${NAME[county]} County's file dated ${about.date}`, all = ((await read(shard(id) + '.json')) || {})[id] || [];
  if (all[0]?.bad) return { state: 'none', why: `${from} has a damaged row for this lot, so none of it is used.` };
  const rows = all.filter(r => (r.num ? sameHouse(h, r) : h.situsOk && h.unitOk !== false));
  if (!rows.length) return { state: 'none', why: `${from} has no house record under this exact address.` };
  const make = r => ({ year: num(r.year) || null, size: num(r.size) || null, sizeName: about.sizeName, sizeSure: false, basement: num(r.fin) === null || num(r.unfin) === null ? null : (num(r.fin) || 0) + (num(r.unfin) || 0), finished: num(r.fin), stories: num(r.stories) || null, beds: num(r.beds) || null, baths: num(r.baths) === null ? (r.baths || null) : num(r.baths) ? String(num(r.baths)) : null, units: num(r.units), from, style: r.style || '' });
  if (rows.length > 1) return { state: 'many', why: `${from} has ${rows.length} records under this address, so none is used.`, recs: rows.map(make) };
  return { state: 'ok', rec: make(rows[0]) };
}
