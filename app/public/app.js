import { CHECK, TYPE, EXTRA, SIDES, SIDE, WHOLE, OFFICE } from './lists.js';
const $ = s => document.querySelector(s), DAY = 86400e3;
/* Everything shown goes through el(), which only ever adds plain text, so typed code can't run. */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v === null || v === undefined || v === false) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false)); return e;
}
const fill = (box, ...kids) => { const b = typeof box === 'string' ? $(box) : box; b.replaceChildren(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false)); };
const btn = (t, onclick, cls = '', more = {}) => el('button', { type: 'button', class: cls, onclick, ...more }, t);
const link = (t, url) => el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener noreferrer' }, t);
const date = t => new Date(t).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', year: 'numeric' });
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- what this device keeps: the open house and anything not sent yet ---------- */
const MEM = {}; let refuses = false;
const raw = k => { if (k in MEM) return MEM[k]; try { return localStorage.getItem('lc:' + k); } catch { return null; } };
const get = k => { try { return JSON.parse(raw(k)); } catch { return null; } };
let leaving = false; // signing out: a late answer from the server must not put a house back on this device
function put(k, v) {
  if (leaving && v !== null) return;
  const s = v === null ? null : JSON.stringify(v);
  try { if (s === null) localStorage.removeItem('lc:' + k); else localStorage.setItem('lc:' + k, s); delete MEM[k]; if (!Object.keys(MEM).length) refuses = false; }
  catch { MEM[k] = s; refuses = true; }
}
const keys = p => { const s = new Set(Object.keys(MEM).filter(k => MEM[k] !== null)); try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('lc:') && MEM[k.slice(3)] !== null) s.add(k.slice(3)); } } catch { /* refused */ } return [...s].filter(k => k.startsWith(p)); };
const unsent = id => get('u:' + id) || { label: '', c: {} };
const waiting = () => keys('u:').reduce((n, k) => n + Object.keys(get(k)?.c || {}).length, 0);
const setUnsent = (id, u) => put('u:' + id, Object.keys(u.c).length ? u : null);

/* ---------- state ---------- */
let H = null, tab = 'house', seq = 0, busy = false, net = '', info = null, result = null, undo = null, catalog = null, catErr = '', find = '', map = null, opening = false, offlineCopy = false, erased = null;
const val = p => { const u = H && unsent(H.id).c[p]; return u ? u.v : H ? H.fields[p]?.v : p === 'notes' ? get('draft')?.v : undefined; };
const text = p => { const v = val(p); return v === null || v === undefined ? '' : String(v); };
const gate = () => { if (!H) return ''; const u = unsent(H.id).c.gate; if (u) return Date.now() - u.at < 14 * DAY ? u.v : ''; return H.gate && H.gate.eraseAt > Date.now() ? H.gate.v : ''; };

function set(path, v) {
  if (!H) { put('draft', v ? { v, at: Date.now() } : null); return status(); }
  const u = unsent(H.id), ver = path === 'gate' ? H.gate?.ver || 0 : H.fields[path]?.ver || 0;
  u.label = H.label; u.c[path] = { v, ver: u.c[path]?.ver ?? ver, at: Date.now(), n: (u.c[path]?.n || 0) + 1, clash: u.c[path]?.clash };
  setUnsent(H.id, u); status(); later(500);
}
/* ---------- talking to the server ---------- */
async function api(path, { method = 'GET', body, wait = 15000, signal } = {}) {
  let r;
  try { r = await fetch(path, { method, redirect: 'manual', cache: 'no-store', headers: method === 'GET' ? {} : { 'content-type': 'application/json', 'x-load-calc': '1' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}), signal: signal || AbortSignal.timeout(wait) }); }
  catch { throw { net: navigator.onLine === false ? 'offline' : 'down' }; }
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) throw { net: 'signin' };
  if (r.status === 429) throw { net: 'limit' };
  if (r.status === 503) throw { net: 'off' };
  if (r.status >= 500) throw { net: 'server' };
  const j = await r.json().catch(() => null);
  if (!j) throw { net: 'signin' };
  net = '';
  if (!r.ok) throw { code: r.status, ...j };
  return j;
}
const WHY = { offline: 'No signal', down: 'Can\'t reach the app\'s server', signin: 'You\'re signed out', limit: 'Today\'s free limit is used up', off: 'The app is turned off', server: 'The app\'s server had a problem' };
let timer = 0, sending = false, again = false;
const later = ms => { clearTimeout(timer); timer = setTimeout(flush, ms); };
async function flush() {
  if (sending) { again = true; return; }
  sending = true; again = false;
  try {
    for (const k of keys('u:')) {
      const id = k.slice(2), u = get(k); if (!u) continue;
      const sent = Object.entries(u.c).filter(([p, c]) => p !== 'gate' && !c.clash), g = u.c.gate;
      try {
        if (sent.length) {
          const r = await api('/api/house/' + id, { method: 'PATCH', body: { changes: sent.map(([path, c]) => ({ path, v: c.v, ver: c.ver })) } });
          const now = unsent(id), clash = new Map(r.clashes.map(c => [c.path, c]));
          for (const [p, c] of sent) {
            const f = r.fields[p]; if (!f) continue;
            if (H?.id === id) H.fields[p] = f;
            const n = now.c[p]; if (!n) continue;
            if (clash.has(p)) n.clash = { v: clash.get(p).theirs, ver: clash.get(p).ver };
            else if (n.n === c.n) delete now.c[p]; else n.ver = f.ver;
          }
          setUnsent(id, now); if (H?.id === id) { H.opened = Date.now(); H.warned = null; keep(); } if (r.clashes.length) draw();
        }
        if (g && !g.clash) {
          if (Date.now() - g.at >= 14 * DAY) { const n = unsent(id); delete n.c.gate; setUnsent(id, n); continue; }
          const r = await api('/api/house/' + id + '/gate', { method: 'PUT', body: { v: g.v, ver: g.ver, age: Date.now() - g.at } }), n = unsent(id);
          if (r.clash) n.c.gate.clash = { v: r.clash.theirs, ver: r.clash.ver };
          else { if (H?.id === id) { H.gate = r.gate; keep(); } if (n.c.gate?.n === g.n) delete n.c.gate; else if (n.c.gate) n.c.gate.ver = r.gate?.ver || 0; }
          setUnsent(id, n); if (r.clash) draw();
        }
      } catch (e) {
        if (e.net) { net = e.net; break; }
        if (e.code === 410 || e.code === 404) wasErased(id); else { net = 'server'; break; }
      }
    }
  } finally { sending = false; }
  status(); if (again) later(50); else if (waiting() && net) later(15000);
}
function keep() { if (!H || leaving) return; const { ...c } = H; put('house', c); try { sessionStorage.setItem('lc:open', H.id); } catch { /* fine */ } }
function wasErased(id) {
  const u = unsent(id), saved = get('house');
  if (saved?.id === id) put('house', null);
  if (Object.keys(u.c).length) { if (!erased || erased.id !== id) erased = { id, u }; }
  else setUnsent(id, { c: {} });
  if (H?.id === id) { H = null; result = Object.keys(u.c).length ? null : { gone: true }; }
  draw();
}
function status() {
  const n = waiting(), s = $('#saved');
  let t = H ? 'Saved' : '', bad = false;
  if (refuses) { t = 'This device won\'t save. Keep this page open, and copy your notes out.'; bad = true; }
  else if (n && net) { t = `Not saved. ${WHY[net]}. Not sent yet: ${n}`; bad = true; }
  else if (n) { t = `Not sent yet: ${n}`; }
  else if (!H && get('draft')) t = 'Notes kept on this device until you pull a house';
  else if (offlineCopy) t = 'Saved copy, no signal';
  s.className = bad ? 'bad' : ''; const show = [t]; if (net === 'signin') show.push(' ', el('a', { href: '/', id: 'signin' }, 'Sign in again')); fill(s, ...show);
  $('#go').setAttribute('aria-busy', busy); $('#go').textContent = busy ? 'Pulling' : 'Pull'; count();
}
/* ---------- house ---------- */
function take(h, { fresh } = {}) {
  H = h; offlineCopy = false; erased = erased?.id === h.id ? null : erased;
  if (fresh) { // notes typed before the pull go to the house that was pulled
    const d = get('draft');
    if (d?.v) { const was = text('notes'); set('notes', was && was !== d.v ? was + '\n' + d.v : d.v); put('draft', null); }
  }
  keep(); undo = null;
}
const clear = () => { H = null; result = null; undo = null; offlineCopy = false; put('house', null); try { sessionStorage.removeItem('lc:open'); } catch { /* fine */ } };
let from = '', asked = ''; // a second tap on the same address is ignored; a new address takes over
async function pull(body) {
  const me = ++seq, q = $('#q').value.trim();
  $('#qerr').hidden = true;
  if (!q && !body?.again) { $('#qerr').textContent = 'Type an address first: house number, street and city.'; $('#qerr').hidden = false; $('#q').setAttribute('aria-invalid', 'true'); $('#q').focus(); return; }
  $('#q').removeAttribute('aria-invalid');
  asked = q; const last = H, prev = body?.again ? H : null;
  // The house being left still gets its unsent changes. One that's about to be joined to a confirmed house waits for them.
  if (['old', 'unconfirmed'].includes(last?.status)) await flush(); else flush();
  if (!prev) { clear(); draw(); }
  busy = true; status();
  const steps = [[0, 'Step 1 of 3: finding the house on the state address list'], [2500, 'Step 2 of 3: checking the lot, city limits and building'], [7000, 'Step 3 of 3: waiting on the county\'s records'], [15000, 'Still waiting on the county. Up to a minute.']];
  const ts = steps.map(([ms, t]) => setTimeout(() => { if (me === seq) $('#status').textContent = t; }, ms));
  try {
    const r = await api('/api/pull', { method: 'POST', wait: 90000, body: { q, from: from || undefined, ...body } });
    if (me !== seq) return;
    if (r.house) { from = ''; take(r.house, { fresh: true }); result = r.failed ? { say: r.failed } : r.failedParts?.length && r.again ? { say: 'The new pull didn\'t get everything. Older facts are still here with their dates.' } : null; }
    else { from = ['old', 'unconfirmed'].includes(last?.status) && from ? from : r.from; result = { ...r, q }; }
  } catch (e) {
    if (me !== seq) return;
    if (e.net) { net = e.net; result = { fail: true, q, say: prev ? `The new pull failed. ${WHY[e.net]}. The facts from before are still here.` : `Couldn't look it up. ${WHY[e.net]}. Your notes are kept.` }; }
    else if (e.code === 410 || e.code === 404) wasErased(prev?.id || ''); else result = { fail: true, q, say: e.say || 'Something went wrong. Try again.' };
  } finally { ts.forEach(clearTimeout); if (me === seq) { busy = false; $('#status').textContent = ''; catalog = null; draw(); if (H && !prev) $('#housebox h2')?.scrollIntoView?.({ block: 'start' }); state(); } }
}
async function open(id, how = '?open=1') {
  const me = ++seq; busy = false; $('#status').textContent = '';
  try {
    await flush();
    const r = await api('/api/house/' + id + how); if (me !== seq) return;
    take(r.house); result = null; from = ''; $('#q').value = '';
  } catch (e) {
    if (me !== seq) return;
    if (e.code) { wasErased(id); if (!erased) result = { gone: true }; }
    else { net = e.net; const c = get('house'); if (c?.id === id) { H = c; offlineCopy = true; result = null; } else { result = { fail: true, say: `Couldn't open that house. ${WHY[e.net]}.` }; } }
  }
  if (me === seq) { go('house'); }
}
async function act(path, opt, done) {
  try { const r = await api(path, opt); done(r); } catch (e) { if (e.net) net = e.net; if (e.code === 410) wasErased(H?.id); say('That didn\'t work', e.say || (e.net ? WHY[e.net] + '. Nothing changed.' : 'Nothing changed. Try again.')); }
  catalog = null; draw(); state();
}
async function saveUnconfirmed(typed) {
  try { const r = await api('/api/unconfirmed', { method: 'POST', body: { typed, from } }); from = ''; take(r.house, { fresh: true }); result = null; catalog = null; }
  catch (e) { if (e.net) net = e.net; result = { ...result, note: e.say || (WHY[e.net] || 'It didn\'t save') + '. Try again.' }; }
  draw();
}
/* ---------- pop-ups ---------- */
function dialog(title, body, buttons) {
  const d = $('#dlg'); $('#dlg-t').textContent = title; fill('#dlg-b', body);
  const t0 = performance.now();
  fill('#dlg-x', buttons.map(([t, fn, cls, more]) => btn(t, e => {
    // A double tap on the button that opened this must not answer the question.
    if (/danger/.test(cls || '') && (performance.now() - t0 < 800 || e.detail > 1)) return;
    if (fn && fn() === false) return; d.close();
  }, cls, more)));
  if (!d.open) d.showModal(); return d;
}
const say = (t, b) => dialog(t, [el('p', {}, b)], [['OK', null, 'main']]);
const left = () => { const ck = CHECK.flatMap(g => g[1]).filter(([id]) => val('ck.' + id) !== true).length; return { ck, all: CHECK.flatMap(g => g[1]).length, m: boxes().filter(b => !text(b.path).trim()).length }; };
const contents = () => [text('notes').trim() && 'your notes', many(left().all - left().ck, 'check'), many(boxes(true).filter(b => text(b.path).trim()).length, 'measurement'), many(H.pulls.length, 'dated pull'), gate() && 'the gate code'].filter(Boolean).join(', ');
function askDelete() {
  if (H.hold) return say('This house is on Hold', 'Lift the Hold first. Nothing was erased.');
  const id = H.id;
  dialog(`Erase ${H.label}?`, [el('p', {}, `This erases ${contents()}, on every device. It can't be undone.`), el('p', {}, 'Backups can hold a copy for up to 30 more days.')], [['Keep it', null, ''], ['Erase this house', () => { act('/api/house/' + id, { method: 'DELETE' }, () => { setUnsent(id, { c: {} }); if (H?.id === id) clear(); result = { gone: true }; }); }, 'danger']]);
}
function askDeleteAll() {
  const box = el('input', { type: 'text', id: 'eraseword', autocomplete: 'off', autocapitalize: 'characters', 'aria-describedby': 'eraseerr' }), held = (catalog || []).filter(h => h.hold), err = el('p', { class: 'err', id: 'eraseerr', hidden: true }, 'Type the word ERASE to go ahead.');
  dialog('Erase the whole catalog?', [el('p', {}, `This erases ${many((catalog || []).length - held.length, 'record')} with all notes, checks and measurements, on every device. It can't be undone.`), held.length ? el('p', {}, 'On Hold, so they stay: ' + held.map(h => h.label).join('; ')) : null, el('p', {}, 'Backups can hold a copy for up to 30 more days.'), el('label', { for: 'eraseword' }, 'Type ERASE'), box, err],
    [['Keep everything', null, ''], ['Erase everything', () => { if (box.value.trim().toUpperCase() !== 'ERASE') { err.hidden = false; box.focus(); return false; } act('/api/all', { method: 'DELETE', body: { confirm: 'DELETE ALL' } }, r => {
      const ids = new Set(r.held.map(h => h.id)); for (const k of keys('u:')) if (!ids.has(k.slice(2))) put(k, null); if (H && !ids.has(H.id)) clear(); const s = get('house'); if (s && !ids.has(s.id)) put('house', null);
      setTimeout(() => say('Erased', `${many(r.erased, 'record')} erased. ${r.held.length ? 'Still here because of a Hold: ' + r.held.map(h => h.label).join('; ') + '. ' : ''}Backups last up to 30 more days.`), 50);
    }); }, 'danger']]);
}
function signOut() {
  const n = waiting() + (get('draft') ? 1 : 0);
  const out = async () => { leaving = true; for (const k of keys('')) put(k, null); try { sessionStorage.clear(); for (const c of await caches.keys()) await caches.delete(c); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* fine */ } location.href = '/cdn-cgi/access/logout'; };
  if (!n) return out();
  dialog('You have work that isn\'t saved', [el('p', {}, `${many(n, 'change')} on this device ${n === 1 ? 'hasn\'t' : 'haven\'t'} been sent. Signing out throws ${n === 1 ? 'it' : 'them'} away.`)], [['Stay signed in', null, 'main'], ['Sign out and lose it', () => { out(); }, 'danger']]);
}
/* ---------- copy summary ---------- */
function summary() {
  const r = H.read, L = [], add = (...x) => L.push(...x), T = { ...TYPE, ...EXTRA };
  const F = H.facts, sure = r.lines.filter(l => l.sure), un = r.lines.filter(l => !l.sure), old = new Set(H.old.map(o => o.part));
  add('LOAD CALC SITE PULL', H.label, F ? 'Pulled ' + date(F.when) : 'Address not confirmed. No records pulled.', 'Not a safety inspection. Check these facts another way before you rely on them.', '');
  if (H.status !== 'found') add('CHECK THE HOUSE: this address isn\'t confirmed.', '');
  if (old.size) add('Some facts below are from an older pull: ' + H.old.map(o => `${o.part} (tried again ${date(o.at)}, failed)`).join(', '), '');
  if (sure.length) add('SURE, FROM PUBLIC RECORDS', ...sure.map(l => `- ${l.name}: ${l.value}`), '');
  if (un.length) add('NOT SURE, CHECK ON SITE', ...un.map(l => `- ${l.name}: ${l.value}${l.note ? ` (${l.note})` : ''}`), '');
  const ty = Object.keys(T).filter(k => text('t.' + k).trim());
  if (ty.length) add('YOU TYPED THIS', ...ty.map(k => `- ${T[k]}: ${text('t.' + k).trim()}`), '');
  const B = boxes(true), on = B.filter(b => text(b.path).trim()), off = boxes().filter(b => !text(b.path).trim());
  if (on.length) add('MEASUREMENTS', ...on.map(b => `- ${b.full}: ${text(b.path).trim()}${b.unit ? ' ' + b.unit : ''}${odd(b, text(b.path)) ? '  <- CHECK THIS NUMBER' : ''}`), '');
  if (off.length) add('NOT MEASURED', ...off.map(b => '- ' + b.full), '');
  const ck = CHECK.flatMap(g => g[1]), yes = ck.filter(([id]) => val('ck.' + id) === true), no = ck.filter(([id]) => val('ck.' + id) !== true);
  if (yes.length) add('CHECKED', ...yes.map(c => '- ' + c[1]), '');
  if (no.length) add('NOT CHECKED YET', ...no.map(c => '- ' + c[1]), '');
  if (text('notes').trim()) add('NOTES', text('notes').trim(), '');
  const P = F?.parts.permits; if (P) add('PERMITS', ...permitLines(P), '');
  add('SAFETY', '- Attic: Not safety-checked. Don\'t use this app to decide if an attic is safe to enter.', '- Altitude: Not safety-checked. Furnaces lose heat output at altitude. Use the manual for the exact model. This app gives no number.', '');
  if (F) add(credit(F.when));
  return L.join('\n').trim();
}
const credit = t => `State of Colorado Public addresses were accessed on ${date(t)} from https://gis.colorado.gov/public/rest/services/Address_and_Parcel. Buildings: FEMA USA Structures. Photo: USGS.`;
function permitLines(P) {
  const start = 'Denver\'s online records start June 7, 2015.';
  if (P.state === 'failed') return ['Permits couldn\'t load.'];
  if (P.state === 'closed') return ['This app can only read Denver\'s permits. Use the permit office.'];
  if (P.state === 'none') return ['None on file under this address. ' + start + ' Older ones and some mechanical permits may be missing.'];
  return [start, ...P.list.map(p => `${p.on ? date(p.on) : 'No date'}: ${p.kind || 'Permit'}, ${p.id}${p.unit ? ', unit ' + p.unit : ''}${p.by ? ', ' + p.by : ''}. ${p.canceled ? 'Canceled ' + date(p.canceled) + '.' : p.final ? 'Final ' + date(p.final) + '.' : 'No final date on file.'}`)];
}
function showCopy() {
  const t = summary(), box = el('textarea', { id: 'sumtext', readonly: true, 'aria-label': 'Summary to copy' }), out = el('p', { role: 'status', id: 'copied' }); box.value = t;
  dialog('Copy summary', [el('p', { class: 'small' }, 'This is everything that gets copied.' + (gate() ? ' The gate code is left out.' : '')), box, out], [['Close', null, ''], ['Copy', () => {
    const ok = () => { out.textContent = 'Copied.'; }, no = () => { box.focus(); box.select(); let done = false; try { done = document.execCommand('copy'); } catch { /* fine */ } out.textContent = done ? 'Copied.' : 'This device blocked copying. The text is selected, so press and hold it, then tap Copy.'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(ok, no); else no(); return false;
  }, 'main', { id: 'docopy' }]]);
}
/* ---------- measurements ---------- */
const turned = () => { const v = val('m.turn'); if (v === true || v === false) return v; return /^(NE|SE|SW|NW)/.test(text('t.front').toUpperCase() || H?.facts?.parts.roads?.front || ''); };
function boxes(every) {
  const out = [];
  for (const [s, name] of SIDES) { const on = turned() === (s.length === 2); for (const [k, n, unit, lo, hi] of SIDE) { const path = `m.${s.toLowerCase()}.${k}`; if (on || every || text(path).trim()) out.push({ path, side: s, name: n, full: `${name} ${n.toLowerCase()}`, unit, lo, hi }); } }
  for (const [g, L] of WHOLE) for (const [k, n, unit, lo, hi] of L) out.push({ path: 'm.' + k, group: g, name: n, full: n, unit, lo, hi });
  return out;
}
function odd(b, v) {
  v = String(v).trim(); if (!v) return '';
  const n = /^-?[\d,]*\.?\d+$/.test(v) ? +v.replace(/,/g, '') : NaN;
  if (Number.isNaN(n)) return `"${v}" isn't a plain number. Type only the number, like ${b.lo > 1 ? b.lo * 2 : 24}.`;
  if (n < b.lo || n > b.hi) return `${v} ${b.unit} looks off. Most are ${b.lo} to ${b.hi}. Check it, or leave it if it's right.`;
  return '';
}
function field(b) {
  const id = 'f-' + b.path.replace(/\W/g, '-'), err = el('p', { class: 'err', id: id + '-e', hidden: true }), blank = el('p', { class: 'small' }, 'Not measured');
  const i = el('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', 'data-path': b.path, 'aria-describedby': id + '-e', value: text(b.path) });
  const check = quiet => { const m = odd(b, i.value); if (!quiet || !m) { err.textContent = m; err.hidden = !m; } blank.hidden = !!i.value.trim(); };
  i.addEventListener('input', () => check(true)); i.addEventListener('change', () => check()); check();
  return el('div', {}, el('label', { for: id }, b.side ? b.name : b.name), el('div', { class: 'unit' }, i, el('span', {}, b.unit)), blank, err);
}
/* ---------- drawing ---------- */
const chip = (c, t) => el('span', { class: 'chip ' + c }, t);
function drawNotices() {
  const out = [];
  if (erased) { const u = erased.u; out.push(el('div', { class: 'card bad', id: 'erasedcard' }, el('h2', {}, 'This house was erased on another device'), el('p', {}, `${u.label}. These changes were never sent:`), el('div', { class: 'quote' }, Object.entries(u.c).map(([p, c]) => `${nameOf(p)}: ${c.v === true ? 'checked' : c.v === false ? 'not checked' : c.v}`).join('\n')),
    el('div', { class: 'row end' }, btn('Throw them away', () => { setUnsent(erased.id, { c: {} }); erased = null; draw(); }, 'danger'), btn('Save as a new record', async () => {
      const e = erased; try { const r = await api('/api/unconfirmed', { method: 'POST', body: { typed: e.u.label } }), n = unsent(r.house.id); n.label = r.house.label; for (const [p, c] of Object.entries(e.u.c)) n.c[p] = { v: c.v, ver: r.house.fields[p]?.ver || 0, at: c.at, n: 1 }; setUnsent(r.house.id, n); setUnsent(e.id, { c: {} }); erased = null; take(r.house); catalog = null; flush(); } catch (x) { if (x.net) net = x.net; say('Not saved', (WHY[x.net] || 'Try again') + '. Your changes are still here.'); } draw();
    }, 'main')))); }
  for (const k of keys('u:')) { const id = k.slice(2), u = get(k); for (const [p, c] of Object.entries(u?.c || {})) if (c.clash) out.push(el('div', { class: 'card warn clash' }, el('h2', {}, 'Changed on two devices'), el('p', {}, `${nameOf(p)}, ${u.label}. Which one do you want?`),
    el('div', { class: 'two' }, el('div', {}, el('h3', {}, 'This device'), el('div', { class: 'quote' }, show(c.v))), el('div', {}, el('h3', {}, 'The other device'), el('div', { class: 'quote' }, show(c.clash.v)))),
    el('div', { class: 'row' }, btn('Use this device\'s', () => settle(id, p, c.v)), btn('Use the other one', () => settle(id, p, c.clash.v)), p === 'notes' ? btn('Keep both', () => settle(id, p, c.clash.v + '\n' + c.v), 'main') : null))); }
  if (info?.soon?.length) out.push(el('div', { class: 'card warn', id: 'sooncard' }, el('h2', {}, `${many(info.soon.length, 'house')} will erase soon`), el('p', { class: 'small' }, 'You haven\'t opened these in almost 3 years. Opening one keeps it.'), el('ul', { class: 'list' }, info.soon.map(h => el('li', {}, el('div', { class: 'row' }, el('span', {}, `${h.label}, erases ${date(h.due)}`), btn('Keep', () => act(`/api/house/${h.id}/keep`, { method: 'POST', body: {} }, () => {}), 'main')))))));
  if (info?.late) out.push(el('div', { class: 'card warn' }, el('b', {}, 'The warning email is late.'), ` ${many(info.late, 'house')} passed the date for a warning, and no email has gone out. Nothing erases until 30 days after it does.`));
  if (info?.backup?.stale) out.push(el('div', { class: 'card bad', id: 'backupcard' }, el('b', {}, 'Backups have stopped.'), info.backup.lastGood ? ` The last good copy is from ${date(info.backup.lastGood)}. It's still safe.` : ' No good copy has been made yet.', info.backup.problem ? ' ' + info.backup.problem : ''));
  if (H && get('draft')) out.push(el('div', { class: 'card warn' }, el('b', {}, 'You have notes that aren\'t with a house yet.'), el('div', { class: 'quote' }, get('draft').v), el('div', { class: 'row end' }, btn('Throw them away', () => { put('draft', null); draw(); }, 'danger'), btn('Add them to this house', () => { set('notes', [text('notes'), get('draft').v].filter(Boolean).join('\n')); put('draft', null); draw(); }, 'main'))));
  fill('#notices', out);
}
const show = v => (v === true ? 'Checked' : v === false ? 'Not checked' : v === '' || v === null ? '(empty)' : String(v));
const nameOf = p => p === 'notes' ? 'Notes' : p === 'gate' ? 'Gate code' : p.startsWith('ck.') ? CHECK.flatMap(g => g[1]).find(c => 'ck.' + c[0] === p)?.[1] || p : p.startsWith('t.') ? { ...TYPE, ...EXTRA }[p.slice(2)] : p === 'b.use' ? 'Which building' : p === 'm.turn' ? 'How the house sits' : boxes(true).find(b => b.path === p)?.full || p;
function settle(id, p, v) { const u = unsent(id), c = u.c[p]; if (!c) return; u.c[p] = { v, ver: c.clash.ver, at: c.at, n: c.n + 1 }; setUnsent(id, u); draw(); flush(); }

function drawAnswer() {
  const r = result, out = [];
  if (r?.gone) out.push(el('div', { class: 'card', id: 'gone' }, el('b', {}, 'That house was erased.'), ' Nothing from it is on this device.'));
  else if (r) out.push(el('div', { class: 'card warn', id: 'said' }, r.ask ? el('h2', {}, 'Which house?') : r.missing ? el('h2', {}, 'House not confirmed') : r.refused ? el('h2', {}, 'Can\'t look that up') : null, el('p', {}, r.ask?.say || r.say), r.note ? el('p', { class: 'err' }, r.note) : null,
    r.ask ? el('div', { class: 'opts' }, r.ask.options.map(o => btn(o.label, () => pull({ pick: o.pick, q: r.typed }), 'opt')), btn(r.ask.options.length ? 'None of these' : 'It isn\'t listed', () => { result = { missing: true, q: r.typed, say: 'You can save it as "not confirmed" with your notes. No records get pulled, so no other house\'s facts can mix in.' }; draw(); })) : null,
    r.fail ? el('div', { class: 'row' }, btn('Try again', () => (H ? pull({ again: H.id }) : pull()), 'main')) : null,
    r.missing ? el('div', { class: 'row' }, btn('Save as not confirmed', () => saveUnconfirmed(r.typed || r.q), 'main')) : null));
  fill('#answer', out);
}
function drawHouse() {
  const box = [], more = [];
  $('#notefor').textContent = H ? `Notes for ${H.label}` : 'Notes'; const n = $('#notes'); if (document.activeElement !== n || n.dataset.for !== (H?.id || '')) n.value = text('notes'); n.dataset.for = H?.id || '';
  if (!H) { fill('#housebox'); fill('#morebox'); map?.remove(); map = null; return; }
  const F = H.facts, P = F?.parts || {}, r = H.read, stale = H.old;
  box.push(el('div', { class: 'card', id: 'head' }, el('h2', {}, H.label),
    el('p', {}, H.status !== 'found' ? chip('unsure', H.imported ? 'Old notes. Check the house' : 'Not confirmed') : r.addressSure ? chip('sure', 'Right house') : chip('unsure', 'Address not sure'), ' ', H.hold ? chip('typed', 'On Hold') : null, ' ', offlineCopy ? chip('unsure', 'Saved copy, no signal') : null),
    el('p', { class: 'small' }, F ? `Pulled ${date(F.when)}.` : 'No records pulled for this address.', H.dates?.eraseAfter && !H.hold ? ` Erases 3 years after you last open it, with a 30-day warning.` : '', H.hold ? ' It can\'t be erased until you lift the Hold.' : ''),
    H.imported ? el('p', { class: 'small' }, 'These notes came from the old page. Look through them for a gate code and move it to its own box below.') : null,
    stale.length ? el('p', { class: 'err' }, `The pull on ${date(stale[0].at)} couldn't load ${stale.map(o => PART[o.part]).join(', ')}. What you see for ${stale.length === 1 ? 'that' : 'those'} is from an earlier pull.`) : null,
    el('div', { class: 'row' }, btn('Copy summary', showCopy, 'main', { id: 'copy' }), H.match ? btn('Pull again', () => pull({ again: H.id }), '', { id: 'again' }) : btn('Find this house', () => { from = H.id; $('#q').value = H.label; $('#q').focus(); $('#q').scrollIntoView({ block: 'center' }); }))));
  const shown = new Set(), li = (l) => { shown.add(l.id); const typed = text('t.' + l.id).trim(); return el('li', { 'data-fact': l.id }, el('div', { class: 'n' }, l.name), el('span', { class: 'v' }, l.value), chip(l.sure ? 'sure' : 'unsure', l.sure ? '✓ Sure' : '? Not sure'), l.note ? el('p', { class: 'note' }, l.note) : null,
    l.id === 'footprint' && P.building?.list?.length > 1 && P.building.state !== 'ok' ? el('div', { class: 'opts' }, P.building.list.map((b, i) => btn(`${b.sqft.toLocaleString('en-US')} sq ft building${b.stories ? ', ' + many(b.stories, 'story').replace('storys', 'stories') : ''}`, () => choose(i)))) : null,
    TYPE[l.id] ? typeBox(l.id, TYPE[l.id], typed, l.sure) : null); };
  const typeBox = (k, name, typed, sure) => { const id = 't-' + k, c = el('span', { class: 'chip typed', hidden: !typed }, 'You typed this'); const more = btn('Type my own', () => { inner.hidden = false; more.hidden = true; inner.querySelector('input').focus(); }, 'small'), inner = el('div', { hidden: !!sure && !typed }, el('label', { for: id, class: 'small' }, `${name}, from you`), el('input', { type: 'text', id, 'data-path': 't.' + k, value: text('t.' + k), autocomplete: 'off', placeholder: 'Type what you find', oninput: e => { c.hidden = !e.target.value.trim(); } }), ' ', c); more.hidden = !(sure && !typed); more.setAttribute('aria-label', name + ': type my own'); return el('div', {}, more, inner); };
  const lines = r.lines.map(li), rest = Object.entries({ ...TYPE, ...EXTRA }).filter(([k]) => !shown.has(k)).map(([k, name]) => el('li', { 'data-fact': k }, el('div', { class: 'n' }, name), EXTRA[k] ? el('p', { class: 'note' }, 'Not in public records. Check on site.') : null, typeBox(k, name, text('t.' + k).trim())));
  const facts = el('div', { class: 'card' }, el('h2', {}, 'Facts'), el('ul', { class: 'facts', id: 'facts' }, lines, rest));
  const off = r.office && OFFICE[r.office.replace(/ \(outside.*/, '')];
  const side = el('div', {}, F ? el('div', { class: 'card' }, el('h2', {}, 'Lot and roof'), el('div', { id: 'map', role: 'img', 'aria-label': 'Satellite photo with the lot and building outlined' }), el('p', { class: 'small', id: 'mapnote' }, 'Blue is the lot. Orange is the building used. The photo can be blurry up close.')) : null,
    F ? el('div', { class: 'card', id: 'permits' }, el('h2', {}, 'Permits'), P.permits ? permitLines(P.permits).map(t => el('p', {}, t)) : null, el('div', { class: 'row' }, off?.url ? link('Open ' + off.name, off.url) : null, off?.call ? el('p', {}, `${off.url ? 'Or call' : `Call the ${off.name} for permits:`} `, el('a', { href: 'tel:' + off.call.replace(/\D/g, '') }, off.call)) : off ? null : el('p', {}, r.office ? `Call the ${r.office.replace(/ \(outside.*/, '')} building office for permits. This app has no tested link for it.` : 'The permit office isn\'t known yet.'), off && !off.search && off.url ? el('p', { class: 'small' }, 'This page doesn\'t say you can look up old permits. You may have to call.') : null, r.assessor ? link('Open the assessor\'s page', r.assessor) : null)) : null,
    el('div', { class: 'card', id: 'safety' }, el('h2', {}, 'Safety'), el('p', {}, 'This app isn\'t a safety inspection.'), el('p', {}, chip('stop', 'Not safety-checked. Don\'t use.'), ' ', el('b', {}, 'Attic: '), 'heat, wiring, falls and old insulation can hurt you. This app can\'t tell you an attic is safe to enter.'), el('p', {}, chip('stop', 'Not safety-checked. Don\'t use.'), ' ', el('b', {}, 'Altitude: '), 'furnaces lose heat output at altitude. Use the manual for the exact model. This app gives no number.')));
  box.push(el('div', { class: 'split' }, facts, side));
  const g = unsent(H.id).c.gate, when = g ? g.at + 14 * DAY : H.gate?.eraseAt;
  more.push(el('div', { class: 'card' }, el('label', { for: 'gate' }, 'Gate code'), el('input', { type: 'text', id: 'gate', 'data-path': 'gate', autocomplete: 'off', value: gate() }), el('p', { class: 'small', id: 'gatenote' }, gate() ? `Erases ${date(when)}. Never copied or backed up.` : 'Erases 14 days after you type it. Never copied or backed up. Keep codes out of Notes.')),
    el('div', { class: 'card' }, el('h2', {}, 'This record'), el('div', { class: 'row' }, btn(H.hold ? 'Lift the Hold' : 'Hold', () => act(`/api/house/${H.id}/hold`, { method: 'POST', body: { on: !H.hold } }, r => take(r.house)), '', { id: 'hold' }), btn('Erase this house', askDelete, 'danger', { id: 'del' })), el('p', { class: 'small' }, 'Hold stops a house from being erased by any button or date.')),
    H.pulls.length ? el('details', { class: 'card', id: 'pulls' }, el('summary', {}, many(H.pulls.length, 'dated pull')), H.pulls.map(p => el('div', {}, el('h3', {}, date(p.at) + (p.failed.length ? `, couldn't load ${p.failed.map(x => PART[x]).join(', ')}` : '')), el('p', { class: 'small' }, p.lines.map(l => `${l[0]}: ${l[1]}${l[2] ? '' : ' (not sure)'}`).join('. '))))) : null);
  fill('#housebox', box); fill('#morebox', more); if (F) drawMap(P);
}
const PART = { parcel: 'the lot', city: 'city limits', building: 'the building map', roads: 'the street map', county: 'the county record', permits: 'permits' };
async function choose(i) { set('b.use', i); await flush(); if (!net && H) { try { const r = await api('/api/house/' + H.id); H = r.house; keep(); } catch { /* shown by status */ } } draw(); }
function drawMap(P) {
  map?.remove(); map = null; if (!window.L || !$('#map') || tab !== 'house') return;
  const m = map = L.map('map', { scrollWheelZoom: false, attributionControl: true, zoomAnimation: false }), pt = [H.match.lat, H.match.lon];
  const Photo = L.TileLayer.extend({ getTileUrl(c) { const s = 256, a = this._map.options.crs, z = c.z, nw = a.project(a.pointToLatLng(L.point(c.x * s, c.y * s), z)), se = a.project(a.pointToLatLng(L.point((c.x + 1) * s, (c.y + 1) * s), z)); return `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?bbox=${nw.x},${se.y},${se.x},${nw.y}&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image`; } });
  let bad = 0; new Photo('', { maxZoom: 20, attribution: 'USGS The National Map' }).on('tileerror', () => { if (!bad++ && $('#mapnote')) $('#mapnote').textContent = 'The photo couldn\'t load. The outlines still show.'; }).addTo(m);
  const flip = r => r.map(([x, y]) => [y, x]); let b = null;
  if (P.parcel?.shape) { const s = L.polygon(P.parcel.shape.rings.map(flip), { color: '#2f7bff', weight: 3, fill: false }).addTo(m); b = s.getBounds(); }
  const u = P.building?.state === 'ok' ? P.building.list[P.building.use] : null; if (u) L.polygon(flip(u.ring), { color: '#ff8a00', weight: 3, fillOpacity: .12 }).addTo(m);
  m.setView(pt, 19); if (b) m.fitBounds(b, { maxZoom: 19, padding: [12, 12] });
}
function drawChecks() {
  if (!H) return fill('#t-checks', blank('No house open', 'The checklist belongs to one house. Pull an address or open one from your catalog.'));
  const l = left(), done = l.all - l.ck;
  fill('#t-checks', el('div', { class: 'card' }, el('h2', {}, H.label), el('p', { id: 'progress' }, leftWords()), el('div', { class: 'bar' }, el('i', { style: `width:${100 * done / l.all}%` })), el('div', { class: 'row' }, btn('Clear checks', clearChecks, '', { id: 'clear', disabled: !done }), undo?.id === H.id ? btn('Undo', () => { for (const c of undo.list) set('ck.' + c, true); undo = null; draw(); }, 'main', { id: 'undo' }) : null)),
    el('div', { class: 'cols' }, CHECK.map(([g, L]) => el('div', { class: 'card' }, el('h3', {}, g), L.map(([id, t, hint, big]) => el('label', { class: 'ck' }, el('input', { type: 'checkbox', 'data-path': 'ck.' + id, checked: val('ck.' + id) === true }), el('span', {}, t, big ? [' ', chip('unsure', 'Matters most')] : null, hint ? el('small', {}, hint) : null)))))));
}
function leftWords() { const l = left(); return `${l.all - l.ck} of ${l.all} checked. ${l.m ? `${many(l.m, 'box').replace('boxs', 'boxes')} not measured yet.` : 'Every box has a number.'}${l.ck || l.m ? '' : ' Look them over before you use Cool Calc.'}`; }
function clearChecks() { const list = CHECK.flatMap(g => g[1]).map(c => c[0]).filter(c => val('ck.' + c) === true); undo = { id: H.id, list }; for (const c of list) set('ck.' + c, false); draw(); }
function drawMeasure() {
  if (!H) return fill('#t-measure', blank('No house open', 'Measurements belong to one house. Pull an address or open one from your catalog.'));
  const B = boxes(), sides = SIDES.filter(([s]) => B.some(b => b.side === s));
  fill('#t-measure', el('div', { class: 'card' }, el('h2', {}, H.label), el('p', {}, 'Which way do the walls face?'), el('div', { class: 'row' }, [[false, 'N, E, S, W'], [true, 'NE, SE, SW, NW']].map(([v, t]) => btn((turned() === v ? '✓ ' : '') + t, () => { set('m.turn', v); draw(); }, turned() === v ? 'main' : '', { 'aria-pressed': String(turned() === v) }))), el('p', { class: 'small' }, 'Use a compass. A side with numbers in it always stays on the page.')),
    sides.map(([s, name]) => el('div', { class: 'card', 'data-side': s }, el('h3', {}, name + ' side'), el('div', { class: 'boxes' }, B.filter(b => b.side === s).map(field)))),
    WHOLE.map(([g]) => el('div', { class: 'card' }, el('h3', {}, g), el('div', { class: 'boxes' }, B.filter(b => b.group === g).map(field)))));
}
const blank = (t, b) => el('div', { class: 'card' }, el('h2', {}, t), el('p', {}, b), el('div', { class: 'row' }, btn('Pull an address', () => { go('house'); $('#q').focus(); }, 'main')));
const KIND = { found: null, ask: 'More than one house fit', missing: 'Not found', refused: 'Couldn\'t look it up', failed: 'Lookup failed', unconfirmed: 'Not confirmed', old: 'Check the house' };
async function loadCatalog() {
  try { const r = await api('/api/list'); catalog = r.list; catErr = ''; } catch (e) { net = e.net || ''; catErr = WHY[e.net] || 'Something went wrong'; }
  if (tab === 'catalog') drawCatalog(); status();
}
function drawCatalog() {
  const box = $('#t-catalog');
  if (!box.firstChild) fill(box, el('div', { class: 'card' }, el('h2', {}, 'Catalog'), el('label', { for: 'cq' }, 'Search by street, city or what you typed'), el('input', { type: 'text', id: 'cq', autocomplete: 'off', value: find, oninput: e => { find = e.target.value; rows(); } }), el('div', { id: 'rows' })), el('div', { id: 'care' }));
  rows(); care();
}
function rows() {
  const w = find.toLowerCase().split(/\s+/).filter(Boolean), L = (catalog || []).filter(h => w.every(x => (h.label + ' ' + (h.typed || '')).toLowerCase().includes(x)));
  fill('#rows', catErr ? [el('p', { class: 'err' }, `Couldn't load the catalog. ${catErr}.`), btn('Try again', loadCatalog, 'main')] : !catalog ? el('p', {}, 'Loading…') : !catalog.length ? [el('p', {}, el('b', {}, 'Nothing here yet.'), ' Every address you pull is saved here by itself, found or not.'), btn('Pull an address', () => { go('house'); $('#q').focus(); }, 'main')] : !L.length ? el('p', {}, `No matches for "${find}".`) :
    el('ul', { class: 'list' }, L.map(h => el('li', {}, btn([el('b', {}, h.label), KIND[h.status] ? chip('unsure', KIND[h.status]) : chip('sure', 'Found'), ' ', h.hold ? [chip('typed', 'On Hold'), ' '] : null, h.due ? [chip('stop', 'Erases ' + date(h.due)), ' '] : null, el('span', { class: 'small' }, `Searched ${date(h.searched)}${h.pulls ? ', ' + many(h.pulls, 'pull') : ''}${h.checks ? ', ' + many(h.checks, 'check') : ''}${h.notes ? ', has notes' : ''}`)], () => pickRow(h))))));
}
function pickRow(h) { if (['ask', 'missing', 'refused', 'failed'].includes(h.status)) { clear(); go('house'); $('#q').value = h.typed || h.label; from = h.id; result = { say: `You searched this on ${date(h.searched)}: ${KIND[h.status].toLowerCase()}. Tap Pull to try it again.` , note: null }; draw(); extraErase(h); } else open(h.id); }
function extraErase(h) { $('#said')?.append(el('div', { class: 'row end' }, btn('Erase this search', () => dialog(`Erase the search "${h.label}"?`, [el('p', {}, 'It can\'t be undone.')], [['Keep it', null, ''], ['Erase this search', () => { act('/api/house/' + h.id, { method: 'DELETE' }, () => { from = ''; result = { gone: true }; }); }, 'danger']]), 'danger'))); }
function care() {
  const b = info?.backup;
  fill('#care', el('div', { class: 'card' }, el('h2', {}, 'Bring in old notes'), el('p', { class: 'small' }, 'On the old page, tap "Copy my saved notes", then paste here.'), el('label', { for: 'old' }, 'Old notes'), el('textarea', { id: 'old', rows: 3 }), el('p', { class: 'err', id: 'olderr', hidden: true }), el('div', { class: 'row' }, btn('Bring them in', bringIn, 'main', { id: 'bring' }))),
    el('div', { class: 'card' }, el('h2', {}, 'Backups and erasing'), el('p', {}, b ? (b.lastGood ? `Last good backup: ${date(b.lastGood)}. ${many(b.copies, 'copy').replace('copys', 'copies')} kept.` : 'No backup yet.') : 'Backup status couldn\'t load.'), el('p', { class: 'small' }, 'A house erases 3 years after you last open it, with a 30-day warning here and by email. Hold stops that.'), el('div', { class: 'row' }, btn('Sign out', signOut, '', { id: 'signout' }), btn('Erase the whole catalog', askDeleteAll, 'danger', { id: 'delall', disabled: !catalog?.length }))));
}
function readOld(t) { const m = t.match(/LOADCALC1:([A-Za-z0-9+/=\s]+)/); if (!m) return null; try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/\s/g, '')), c => c.charCodeAt(0)))); } catch { return null; } }
function bringIn() {
  const d = readOld($('#old').value), err = $('#olderr'); err.hidden = true;
  if (!d?.houses) { err.textContent = $('#old').value.trim() ? 'That isn\'t the whole copy. Tap "Copy my saved notes" on the old page again, and paste everything.' : 'Paste the notes from the old page first.'; err.hidden = false; return; }
  act('/api/import', { method: 'POST', body: d }, r => { $('#old').value = ''; setTimeout(() => say('Old notes are in', `${many(r.added, 'record')} added with ${many(r.words, 'word')} and ${many(r.checks, 'check')}. ${r.already ? `${many(r.already, 'record')} ${r.already === 1 ? 'was' : 'were'} already here. ` : ''}The copy had ${many(d.houses.length, 'record')}. Each is marked "Check the house." Look through the notes for gate codes and move them to their own box.`), 50); setTimeout(loadCatalog, 0); });
}
function count() {
  const l = H && left(); $('#n-house').textContent = H ? 'open' : ''; $('#n-checks').textContent = l ? `${l.ck} left` : ''; $('#n-measure').textContent = l ? `${l.m} left` : ''; $('#n-catalog').textContent = info ? many(info.count, 'record') : '';
  if (H && tab === 'checks' && $('#progress')) { $('#progress').textContent = leftWords(); $('#t-checks .bar i').style.width = 100 * (l.all - l.ck) / l.all + '%'; if ($('#clear')) $('#clear').disabled = l.ck === l.all; }
}
function draw() {
  const a = document.activeElement?.id, s = document.activeElement?.selectionStart;
  drawNotices(); drawAnswer(); drawHouse(); if (tab === 'checks') drawChecks(); if (tab === 'measure') drawMeasure(); if (tab === 'catalog') { drawCatalog(); if (!catalog) loadCatalog(); }
  $('#credit').textContent = H?.facts ? credit(H.facts.when) : ''; status();
  if (a && a !== document.activeElement?.id) { const e = document.getElementById(a); if (e && e.matches('input,textarea') && !$('#dlg').open) { e.focus({ preventScroll: true }); try { e.setSelectionRange(s, s); } catch { /* fine */ } } }
}
const spot = {};
function go(t) {
  if (t !== tab) spot[tab] = scrollY; const was = tab; tab = t;
  for (const x of ['house', 'checks', 'measure', 'catalog']) { $('#t-' + x).hidden = x !== t; const b = $(`nav [data-tab=${x}]`); if (x === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  if (t === 'catalog') catalog = catalog && was === 'catalog' ? catalog : null; draw(); scrollTo(0, was === t ? 0 : spot[t] || 0);
}
/* ---------- start ---------- */
document.addEventListener('input', e => { const p = e.target.dataset?.path; if (!p || e.target.type === 'checkbox') return; if (p === 'gate') { set('gate', e.target.value); $('#gatenote').textContent = e.target.value ? `Erases ${date(Date.now() + 14 * DAY)}. Never copied or backed up.` : 'Erases 14 days after you type it. Never copied or backed up. Keep codes out of Notes.'; } else set(p, e.target.value); });
document.addEventListener('change', e => { const p = e.target.dataset?.path; if (p && e.target.type === 'checkbox') { undo = null; set(p, e.target.checked); $('#undo')?.remove(); } });
$('#find').addEventListener('submit', e => { e.preventDefault(); if (!busy || $('#q').value.trim() !== asked) pull(); });
$('#q').addEventListener('input', () => { $('#qerr').hidden = true; });
document.querySelectorAll('nav [data-tab]').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));
document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('#dlg').open) { e.preventDefault(); go('house'); $('#q').focus(); } });
async function state() { try { info = await api('/api/state'); $('#testbar').hidden = !info.test; } catch (e) { if (e.net) net = e.net; } drawNotices(); count(); if (tab === 'catalog') care(); }
/* Checks the open house with the server, so an erased one never stays on screen. */
async function refresh() {
  if (opening || busy) return; opening = true;
  try {
    await flush();
    if (H) { const id = H.id, r = await api('/api/house/' + id); if (H?.id === id) { const typing = document.activeElement?.dataset?.path; H = r.house; offlineCopy = false; keep(); if (typing) { drawNotices(); status(); } else draw(); } }
    await state();
  } catch (e) { if (e.code && H) wasErased(H.id); else if (e.net) { net = e.net; status(); } }
  opening = false;
}
addEventListener('online', refresh); addEventListener('offline', () => { net = 'offline'; status(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); else flush(); });
addEventListener('storage', () => status());
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60000);
(async () => {
  try { localStorage.setItem('lc:try', '1'); localStorage.removeItem('lc:try'); } catch { refuses = true; }
  for (const k of keys('u:')) { const u = get(k); if (u?.c.gate && Date.now() - u.c.gate.at >= 14 * DAY) { delete u.c.gate; put(k, Object.keys(u.c).length ? u : null); } }
  const c = get('house'); if (c?.gate && c.gate.eraseAt <= Date.now()) { c.gate = null; put('house', c); }
  let id = c?.id; try { id = sessionStorage.getItem('lc:open') || id; } catch { /* fine */ }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  draw(); if (id) { $('#status').textContent = 'Opening your last house…'; await open(id, '?open=1'); } $('#status').textContent = '';
  await flush(); await state(); draw(); document.body.dataset.ready = '1';
})();
