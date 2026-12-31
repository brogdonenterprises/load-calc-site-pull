// Helpers for the line checks: opens the real screen, reads what a person would see.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import vm from 'node:vm';
import { world, start, door, BACKUP, REPORT } from './world.js';
export { world, BACKUP, REPORT };
const pw = createRequire(import.meta.url)('playwright');
let browser; export const shut = async () => { await browser?.close(); };
export const must = (ok, say) => { if (!ok) throw new Error(say); };
export const has = (t, s) => must(String(t).includes(s), `expected "${s}" in: ${String(t).replace(/\s+/g, ' ').slice(0, 260)}`);
export const hasnt = (t, s) => must(!String(t).includes(s), `did not expect "${s}" in: ${String(t).replace(/\s+/g, ' ').slice(0, 260)}`);
export const DAY = 86400e3;
export const PHOTOS = /^https:\/\/(basemap\.nationalmap\.gov|imagery\.nationalmap\.gov|gisportal\.jeffco\.us\/image)\//; // every place a photo can come from

export class Ctx {
  constructor(patch = {}) { this.patch = patch; this.end = []; this.errors = []; }
  load(name) { let t = readFileSync(new URL('../' + name, import.meta.url), 'utf8'); for (const [a, b] of this.patch[name] || []) { if (!t.includes(a)) throw new Error('broken copy: not found: ' + a.slice(0, 60)); t = t.replaceAll(a, b); } return t; }
  async up(W, o = {}) { const S = await start(W, { ...o, patch: this.patch }); this.end.push(S.stop); const D = await door(S); this.end.push(D.stop); return { S, D }; }
  async device(D, o = {}) {
    browser ??= await pw.chromium.launch();
    const c = await browser.newContext({ viewport: { width: 820, height: 1100 }, ...o }); this.end.push(() => c.close());
    c.seen = []; c.on('request', r => c.seen.push(r.method() + ' ' + r.url()));
    if (!o.photo) await c.route(PHOTOS, r => r.fulfill({ contentType: 'image/png', body: readFileSync(new URL('../public/icon.png', import.meta.url)) }));
    if (o.init) await c.addInitScript(o.init);
    const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => this.errors.push(e.message));
    p.D = D; await p.goto(D.url); await this.ready(p); return p;
  }
  tool(name) { const at = new URL('../' + name, import.meta.url); return import('data:text/javascript,' + encodeURIComponent(this.load(name).replace(/from '(\.[^']+)'/g, (_, x) => `from '${new URL(x, at).href}'`))); } // a helper script, broken copy or not
  ready = p => p.waitForSelector('body[data-ready]');
  async close() { for (const f of this.end.reverse()) try { await f(); } catch { /* closing */ } if (this.errors.length) throw new Error('the page hit an error: ' + this.errors[0]); }
  async site(html) { const s = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }); await new Promise(r => s.listen(0, '127.0.0.1', r)); this.end.push(() => new Promise(r => { s.closeAllConnections(); s.close(r); })); return 'http://localhost:' + s.address().port; }
}
export const type = async (p, a) => { await go(p, 'house'); await p.fill('#q', a); await p.click('#go'); };
export const pull = async (p, a) => { await type(p, a); await settled(p); };
export const settled = async p => { await p.waitForFunction(() => document.querySelector('#go').getAttribute('aria-busy') !== 'true' && (document.querySelector('#head') || document.querySelector('#answer').children.length)); };
export const go = async (p, t) => { await p.click(`nav [data-tab=${t}]`); if (t === 'catalog') await p.waitForFunction(() => !/Loading/.test(document.querySelector('#rows').textContent)); };
export const saved = p => p.waitForFunction(() => document.querySelector('#saved').textContent === 'Saved').catch(async e => { throw new Error('never saved, it says: ' + await p.textContent('#saved'), { cause: e }); });
export const see = p => p.evaluate(() => document.querySelector('main').innerText);
export const house = p => p.evaluate(() => document.querySelector('#head h2')?.textContent || '');
export const facts = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#facts li')].map(l => [l.dataset.fact, { name: l.querySelector('.n').textContent, v: l.querySelector('.v')?.textContent ?? '', sure: !!l.querySelector('.chip.sure'), note: [...l.querySelectorAll('.note')].map(x => x.textContent).join(' ') }])));
export const options = p => p.$$eval('.opt', b => b.map(x => x.textContent));
export const noFacts = async p => { must(!(await house(p)), 'a house is showing: ' + await house(p)); must(!(await p.$('#facts')), 'facts are showing'); };
export const asks = async (p, ...want) => { await noFacts(p); const o = await options(p); must(await p.isVisible('#said'), 'nothing was asked'); for (const w of want) must(o.some(x => x.includes(w)), `no choice for ${w}: ${o.join(' | ')}`); return o; };
export const copy = async p => { await go(p, 'house'); await p.click('#copy'); const t = await p.inputValue('#sumtext'); await p.click('#dlg-x >> text=Close'); return t; };
export const rows = async p => { await go(p, 'catalog'); return p.$$eval('#rows .list li', l => l.map(x => x.innerText)); };
export const openRow = async (p, t) => { await go(p, 'catalog'); await p.click(`#rows .list button:has-text("${t}")`); await p.waitForFunction(() => !document.querySelector('#t-house').hidden && (document.querySelector('#head') || document.querySelector('#answer').children.length)); };
export const press = async (p, title, b) => { await p.waitForFunction(t => document.querySelector('#dlg').open && document.querySelector('#dlg-t').textContent.includes(t), title); await p.waitForTimeout(850); await p.click(`#dlg-x button:has-text("${b}")`); };
export const okay = async p => { await p.waitForFunction(() => document.querySelector('#dlg').open); const t = await p.textContent('#dlg'); await p.click('#dlg-x button >> nth=-1'); return t; };
export const dump = async S => { const o = {}; for (const t of ['house', 'field', 'pull', 'search', 'gate', 'gone', 'log', 'meta']) o[t] = (await S.DB.prepare('SELECT * FROM ' + t).all()).results; return o; };

let made = 0;
/* A pretend Google: Drive folder, email, settings and web calls that land on the test server. */
export function google(ctx, S, G = {}) {
  G.files ??= []; G.mail ??= []; G.props ??= { APP: 'https://app.example', READ_KEY: BACKUP, REPORT_KEY: REPORT, EMAIL: 'owner@example.com' }; G.now ??= 0;
  const file = f => ({ getName: () => f.name, setName: x => { if (G.stuck) throw new Error('cut off'); f.name = x; }, getId: () => f.id, setTrashed: () => { G.files.splice(G.files.indexOf(f), 1); (G.trash ??= []).push(f); }, setContent: t => { f.body = t; }, getBlob: () => ({ getDataAsString: () => f.body }) });
  const iter = L => { let i = 0; L = [...L]; return { hasNext: () => i < L.length, next: () => file(L[i++]) }; };
  const folder = { getId: () => 'folder1', isTrashed: () => !!G.binned, getSharingAccess: () => (G.open ? 'ANYONE' : 'P'), getEditors: () => G.people || [], getViewers: () => [], createFile: (name, body) => { if (G.full) throw new Error('Drive is full'); const f = { id: 'f' + made++, name, body: G.garble ? body.slice(0, 50) : body }; G.files.push(f); return file(f); }, getFiles: () => iter(G.files), getFilesByName: x => iter(G.files.filter(f => f.name === x)) };
  // The script's calls are written as if they wait, so answers are fetched ahead of each run.
  return { G, async run({ block, feed, fn = 'collect', refuse } = {}) {
    const at = Date.now() + G.now * DAY; class D extends Date { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } }
    const posts = [], P = G.props, ask = n => S.call('/backup/export?log=' + n, { as: '', headers: { authorization: 'Bearer ' + P.READ_KEY } }), ahead = { 0: await ask(0) }; if (P.LOG_AT) ahead[P.LOG_AT] = await ask(P.LOG_AT);
    const box = { console, Date: D, JSON, Number, String, Array, Error, PropertiesService: { getScriptProperties: () => ({ getProperty: k => P[k] ?? null, setProperty: (k, v) => { P[k] = v; }, deleteProperty: k => { delete P[k]; } }) },
      UrlFetchApp: { fetch: (u, o) => (u.includes('/export') ? (ex => ({ getResponseCode: () => (refuse ? 401 : ex.status), getContentText: () => (feed ? feed(ex.t) : ex.t) }))(ahead[u.split('log=')[1]]) : (posts.push(o), { getResponseCode: () => 200 })) },
      DriveApp: { Access: { PRIVATE: 'P' }, getFolderById: id => { if (id !== 'folder1') throw new Error('no folder'); return folder; }, createFolder: () => folder }, Drive: { Files: { remove: id => { G.files.splice(G.files.findIndex(f => f.id === id), 1); } } }, Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) }, ScriptApp: { getProjectTriggers: () => (G.clock ??= []).map(n => ({ getHandlerFunction: () => n })), newTrigger: n => ({ timeBased: () => ({ everyHours: h => ({ create: () => { (G.clock ??= []).push(n); G.every = h; } }) }) }) }, Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d, z, f) => new Date(d).toISOString().slice(0, f.length) },
      MailApp: { sendEmail: (to, subject, body) => { if (block) throw new Error('email blocked'); G.mail.push({ to, subject, body }); } } };
    vm.createContext(box); vm.runInContext(ctx.load('gas/backup.gs') + '\n' + fn + '();', box);
    for (const o of posts) { const r = await S.call('/backup/report', { method: 'POST', as: '', headers: { authorization: o.headers.Authorization }, body: JSON.parse(o.payload) }); must(r.status === 200, 'report refused'); }
    return G;
  } };
}
