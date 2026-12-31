// A pretend outside world plus the real server code, for tests. Houses here are made up.
import { Miniflare } from 'miniflare';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { webcrypto as wc } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const TEAM = 'pretend.cloudflareaccess.com', AUD = 'pretend-app', OWNER = 'owner@example.com', BACKUP = 'read-key-for-tests-only-0001', REPORT = 'report-key-for-tests-only-01';
const pair = await wc.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await wc.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
const b = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export async function pass(over = {}, head = {}) {
  const s = Math.floor(Date.now() / 1000), t = b({ alg: 'RS256', kid: 'k1', ...head }) + '.' + b({ aud: [AUD], iss: 'https://' + TEAM, email: OWNER, exp: s + 3600, iat: s, ...over });
  return t + '.' + Buffer.from(await wc.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(t))).toString('base64url');
}

/* ---- the pretend map ---- */
const FT = 1 / 364567, sq = (lon, lat, w, d = w) => { const a = w * FT / 2 / Math.cos(lat * Math.PI / 180), c = d * FT / 2; return [[lon - a, lat - c], [lon - a, lat + c], [lon + a, lat + c], [lon + a, lat - c], [lon - a, lat - c]]; };
const inR = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
let n = 0;
export function world() {
  const W = { list: [], parcels: [], buildings: [], cities: [], roads: [], denver: [], jeffco: [], adams: [], permits: [], down: new Set(), slow: {}, seen: [], garbage: new Set() };
  /* Adds a house. at = grid spot, so houses never overlap unless asked. */
  W.house = (o) => {
    const i = n++, lon = o.lon ?? -105 + (i % 40) * 0.004, lat = o.lat ?? 39.7 + Math.floor(i / 40) * 0.004;
    const h = { county: 'Denver', num: '100', pre: '', name: 'MAPLE', type: 'ST', post: '', unit: '', city: '', zip: '', lotCity: 'DENVER', lotZip: '80299', muni: 'Denver', pid: 'P' + String(1000 + i), lot: 150, year: 1970, size: 1500, basement: 0, finished: 0, stories: 1, beds: 3, height: 5, front: 'W', ...o, lon, lat };
    if (h.listed !== false) W.list.push({ County: h.county, AddrNum: h.num, NumSuf: h.frac || null, St_PreMod: null, PreDir: h.pre || null, PreType: h.preType || null, StreetName: h.name, PostType: h.type || null, PostDir: h.post || null, Building: h.bldg || null, Unit: h.unit || null, PlaceName: h.city || null, Zipcode: h.zip || null, Latitude: h.lat, Longitude: h.lon });
    const line = [h.num, h.frac, h.pre, h.preType, h.name, h.type, h.post].filter(Boolean).join(' ') + (h.unit ? ' UNIT ' + h.unit : '');
    if (h.parcel !== false) W.parcels.push({ a: { OBJECTID: W.parcels.length + 1, countyName: h.county, parcel_id: h.pid, account: null, situsAdd: h.situs ?? line, sitAddCty: h.lotCity, sitAddZip: h.lotZip, landSqft: h.lot * h.lot, URL: 'https://assessor.example/' + h.pid, owner: 'SECRET OWNER', ownerAdd: 'SECRET MAIL' }, r: sq(lon, lat, h.lot) });
    if (h.building !== false) W.buildings.push({ a: { SQFEET: h.foot ?? h.size + 400, HEIGHT: h.height, OCC_CLS: 'Residential', IMAGE_DATE: 1600000000000 }, r: sq(lon, lat, 40) });
    if (h.muni) W.cities.push({ a: { cityname: h.muni }, r: sq(lon, lat, 600) });
    const d = { W: [-90, 0, 0, 1], E: [90, 0, 0, 1], N: [0, 90, 1, 0], S: [0, -90, 1, 0] }[h.front], k = FT / Math.cos(lat * Math.PI / 180);
    if (d && h.road !== false) W.roads.push({ a: { ROUTENAME: [h.pre, h.name, h.type].filter(Boolean).join(' ') }, l: [[lon + d[0] * k - d[2] * 300 * k, lat + d[1] * FT - d[3] * 300 * FT], [lon + d[0] * k + d[2] * 300 * k, lat + d[1] * FT + d[3] * 300 * FT]] });
    if (h.record !== false) {
      if (h.county === 'Denver') W.denver.push({ PARID: h.pid, CD: 1, OFCARD: 1, SITE_NBR: +h.num, SITE_DIR: h.pre || null, SITE_NAME: h.name, SITE_MODE: h.type, SITE_MORE: h.unit || null, AREA_ABG: h.size, BSMT_AREA: h.basement, FBSMT_SQFT: h.finished, STORY: h.stories, BED_RMS: h.beds, FULL_B: 2, HLF_B: 1, CCYRBLT: h.year, UNITS: h.units || 1, OWNER: 'SECRET OWNER' });
      if (h.county === 'Jefferson') W.jeffco.push({ PIN: h.pid, PRPSTRNUM: h.num.padStart(5, '0'), PRPSTRDIR: h.pre || null, PRPSTRNAM: h.name, PRPSTRTYP: h.type, PRPSTRSFX: h.post || null, PRPSTRUNT: h.unit || null, STTTYPUSE: h.stories === 1 ? '1 Story/Ranch' : h.stories + ' Story', STTYRBLT: h.year, STTGRSAREA: h.size, STTBSTAREA: h.basement, STTNBRBLDG: 1, STTNBRUNT: h.units || 1, OWNNAM: 'SECRET OWNER' });
      if (h.county === 'Adams') W.adams.push({ parcelnb: h.pid.replace(/\D/g, '').padStart(13, '0'), bldgid: 1, bltasdesc: 'Ranch 1 Story', proptype: 'Residential', yrblt: h.year, sf: h.size, bedrooms: h.beds, baths: 2, bsmntsf: h.basement, finbsmntsf: h.finished });
    }
    return h;
  };
  W.permit = (h, o = {}) => W.permits.push({ ADDRESS_NUMBER: +h.num, ADDRESS_STREETDIR: h.pre || null, ADDRESS_STREETNAME: h.name, ADDRESS_STREETTYPE: h.type, ADDRESS_UNIT: h.unit || null, DATE_ISSUED: 1700000000000, PERMIT_NUM: 'PRETEND-1', CLASS: 'Addition', VALUATION: 9000, CONTRACTOR_NAME: 'Pretend Builders', FINAL_DATE: null, CANCEL: null, ...o });
  return W;
}
/* A small reader for the WHERE lines the server sends. Anything it doesn't know is an error, like the real services. */
const test = (where, a) => where === '1=1' || where.split(/ AND /).every(c => {
  if (/^\(.* OR .*\)$/.test(c)) return c.slice(1, -1).split(' OR ').some(x => test(x, a));
  let m = c.match(/^(\w+) IN \((.+)\)$/); if (m) return m[2].match(/'(?:[^']|'')*'/g).some(x => test(m[1] + '=' + x, a));
  m = c.match(/^(\w+) LIKE '((?:[^'%]|'')*)'$/); if (m) return String(a[m[1]] ?? '').toUpperCase() === m[2].toUpperCase();
  m = c.match(/^(\w+) LIKE '% ((?:[^'%]|'')*)'$/); if (m) return String(a[m[1]] ?? '').toUpperCase().endsWith(' ' + m[2].toUpperCase());
  m = c.match(/^(\w+)='((?:[^']|'')*)'$/); if (m) return String(a[m[1]] ?? '').toUpperCase() === m[2].replace(/''/g, "'").toUpperCase() && typeof a[m[1]] !== 'number';
  m = c.match(/^(\w+)=(\d+)$/); if (m) return a[m[1]] === +m[2];
  m = c.match(/^(\w+) LIKE '(%?)((?:[^'%]|'')*)%'$/); if (m) { const v = String(a[m[1]] ?? '').toUpperCase(), q = m[3].replace(/''/g, "'").toUpperCase(); return m[2] ? v.includes(q) : v.startsWith(q); }
  throw new Error('where: ' + c);
});
const PARTS = [['address', /Colorado_Public_Addresses/, 'list'], ['parcel', /Colorado_Public_Parcels/, 'parcels'], ['city', /MapServer\/34\//, 'cities'], ['roads', /MapServer\/3[12]\//, 'roads'], ['building', /USA_Structures/, 'buildings'], ['county', /FeatureServer\/50\/|jeffco|Property_Improvements/, null], ['permits', /FeatureServer\/316\//, 'permits']];
export async function outside(W, req) {
  const u = new URL(req.url), q = u.searchParams;
  if (u.host === TEAM) return Response.json({ keys: [jwk] });
  W.seen.push(u.host + u.pathname + decodeURIComponent(u.search));
  const part = PARTS.find(x => x[1].test(u.href)); if (!part) return new Response('blocked: ' + u.host, { status: 599 });
  if (W.slow[part[0]]) await new Promise(r => setTimeout(r, W.slow[part[0]]));
  if (W.down.has(part[0])) return new Response('<!DOCTYPE html>busy', { status: 200 });
  const T = part[2] ? W[part[2]] : /50\//.test(u.pathname) ? W.denver : /jeffco/.test(u.host) ? W.jeffco : W.adams;
  if (part[0] === 'roads' && /\/31\//.test(u.pathname)) return Response.json({ features: [] });
  let rows = T.map(x => (x.a ? x : { a: x }));
  try { if (q.get('where')) rows = rows.filter(x => test(q.get('where'), x.a)); } catch (e) { return Response.json({ error: { code: 400, message: e.message } }); }
  if (q.get('objectIds')) rows = rows.filter(x => String(x.a.OBJECTID) === q.get('objectIds'));
  const g = q.get('geometry')?.split(',').map(Number);
  if (g?.length === 2) rows = rows.filter(x => inR(g, x.r));
  if (g?.length === 4) rows = rows.filter(x => (x.r || x.l).some((p, i, L) => (p[0] >= g[0] && p[0] <= g[2] && p[1] >= g[1] && p[1] <= g[3]) || (x.l && i && Math.min(p[0], L[i - 1][0]) <= g[2] && Math.max(p[0], L[i - 1][0]) >= g[0] && Math.min(p[1], L[i - 1][1]) <= g[3] && Math.max(p[1], L[i - 1][1]) >= g[1])));
  const want = q.get('outFields').split(','), all = want[0] === '*';
  for (const f of want) if (!all && rows.length && !(f in rows[0].a)) return Response.json({ error: { code: 400, message: 'no field ' + f } });
  let feats = rows.map(x => ({ attributes: all ? x.a : Object.fromEntries(want.map(f => [f, x.a[f]])), ...(q.get('returnGeometry') === 'true' ? { geometry: x.r ? { rings: [x.r] } : { paths: [x.l] } } : {}) }));
  if (q.get('returnDistinctValues')) feats = [...new Map(feats.map(f => [JSON.stringify(f), f])).values()];
  const cap = +q.get('resultRecordCount') || 2000; // the real services stop at a limit too
  return Response.json({ features: feats.slice(0, cap), ...(feats.length > cap ? { exceededTransferLimit: true } : {}) });
}

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', json: 'application/json', webmanifest: 'application/manifest+json' };
/* Starts the real server. patch = {file: [[find, replace], ...]} makes a broken copy of the server or the page. */
export async function start(W, { vars = {}, tries, patch = {}, port, files = {} } = {}) {
  const fix = (name, text) => { for (const [a, c] of patch[name] || []) { if (!text.includes(a)) throw new Error('broken copy: not found in ' + name + ': ' + a.slice(0, 60)); text = text.replaceAll(a, c); } return text; };
  for (const f of Object.keys(patch)) if (/^public\//.test(f)) fix(f, readFileSync(join(root, f), 'utf8')); // a broken copy that doesn't apply is found here, not as a page that won't load
  const mods = readdirSync(join(root, 'worker')).filter(f => f.endsWith('.js')).sort((a, z) => (z === 'index.js') - (a === 'index.js'));
  const mf = new Miniflare({
    port, modules: mods.map(f => ({ type: 'ESModule', path: f, contents: fix('worker/' + f, readFileSync(join(root, 'worker', f), 'utf8')) })), modulesRoot: '/',
    compatibilityDate: '2026-08-01', d1Databases: ['DB'], ...(tries ? { ratelimits: { TRIES: { namespace_id: '1', simple: tries } } } : {}), bindings: { TEAM, AUD, OWNER, BACKUP_KEY: BACKUP, REPORT_KEY: REPORT, TEST: '1', ...vars },
    outboundService: r => outside(W, r),
    serviceBindings: { ASSETS: r => { let p = new URL(r.url).pathname; if (p in files) return new Response(files[p], { headers: { 'content-type': 'application/json' } }); if (p === '/') p = '/index.html'; const f = join(root, 'public', p); if (p.includes('..') || !existsSync(f) || !statSync(f).isFile()) return new Response('Not found', { status: 404 }); const x = f.split('.').pop(), d = readFileSync(f); return new Response(/png/.test(x) ? d : fix('public' + p, d.toString()), { headers: { 'content-type': MIME[x] || 'application/octet-stream' } }); } },
  });
  const url = await mf.ready, DB = await mf.getD1Database('DB');
  for (const s of readFileSync(join(root, 'schema.sql'), 'utf8').replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await DB.prepare(s).run();
  const jwt = await pass();
  const call = async (path, { method = 'GET', body, headers = {}, as = jwt } = {}) => { const r = await mf.dispatchFetch(url.origin + path, { method, headers: { ...(as ? { 'cf-access-jwt-assertion': as } : {}), ...(method !== 'GET' ? { 'x-load-calc': '1' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = null; } return { status: r.status, j, t }; };
  return { mf, url, DB, call, jwt, pull: (q, x = {}) => call('/api/pull', { method: 'POST', body: { q, ...x } }), clock: (days, daily = false) => call('/api/test-clock', { method: 'POST', body: { days, daily } }), stop: () => mf.dispose() };
}
/* A stand-in for Cloudflare's front door: adds the signed pass, and can be told to act signed out, down or over the limit. */
export async function door(S, { port = 0 } = {}) {
  const D = { mode: 'in', log: [], hold: null };
  const srv = createServer((q, s) => { serve(q, s).catch(() => q.socket.destroy()); });
  const serve = async (q, s) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    D.log.push(q.method + ' ' + q.url);
    if (D.mode === 'down') return q.socket.destroy();
    if (D.mode === 'out' ) { s.writeHead(302, { location: 'https://' + TEAM + '/login' }); return s.end(); }
    if (D.mode === 'limit') { s.writeHead(429); return s.end('limit'); }
    if (D.hold && q.url.startsWith('/api')) await D.hold;
    const h = { ...q.headers }; delete h.connection; delete h.host; delete h['transfer-encoding']; delete h['content-length'];
    if (D.mode === 'in') h['cf-access-jwt-assertion'] = S.jwt;
    const r = await S.mf.dispatchFetch(S.url.origin + q.url, { method: q.method, headers: h, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(chunks), redirect: 'manual' });
    const o = Object.fromEntries(r.headers); delete o['content-encoding']; delete o['content-length']; delete o['strict-transport-security'];
    s.writeHead(r.status, o); if (r.body) for await (const c of r.body) s.write(c); s.end();
  };
  await new Promise(r => srv.listen(port, '127.0.0.1', r));
  D.url = 'http://localhost:' + srv.address().port; D.stop = () => { srv.closeAllConnections(); return new Promise(r => srv.close(r)); };
  return D;
}
