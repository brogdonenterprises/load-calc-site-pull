import { CHECK, TYPE, EXTRA, SIDES, SIDE, WHOLE, OFFICE, SAFE, STOP } from './lists.js';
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

const uid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
/* Each tab keeps its own notes that aren't with a house yet. */
let TAB = ''; try { TAB = sessionStorage.getItem('lc:tab') || ''; } catch { /* fine */ } TAB ||= uid();
const draft = () => get('draft:' + TAB), setDraft = v => put('draft:' + TAB, v);
/* A tab holds a lock while it's open, so notes from a closed tab can be told from notes in another open one. */
async function claim() {
  const L = navigator.locks, hold = id => new Promise(ok => { L.request('lc-tab-' + id, { ifAvailable: true }, k => { ok(!!k); return k ? new Promise(() => {}) : undefined; }).catch(() => ok(true)); });
  if (L && !(await hold(TAB))) { TAB = uid(); await hold(TAB); } // a copied tab starts with the same name
  try { sessionStorage.setItem('lc:tab', TAB); } catch { /* fine */ }
  const live = L ? new Set((await L.query()).held.map(k => k.name)) : new Set();
  for (const k of keys('draft:')) if (k !== 'draft:' + TAB && !live.has('lc-tab-' + k.slice(6))) { const d = get(k); if (d?.v) { if (draft()?.v) park(d); else setDraft(d); } put(k, null); }
}

/* ---------- state ---------- */
let H = null, join = null, back = null, mine = 0, tab = 'house', seq = 0, busy = false, net = '', info = null, result = null, undo = null, catalog = null, catErr = '', find = '', map = null, opening = false, offlineCopy = false, erased = null, skew = null, lost = '', tapAt = -1e9;
const shown = {}; // what each box on this screen last showed, so words that came from another tab aren't written over unseen
const saw = () => { for (const b of document.querySelectorAll('[data-path]')) if (b.type !== 'checkbox') shown[b.dataset.path] = b.value; };
const once = fn => e => { if (e.detail > 1 || performance.now() - tapAt < 500) return; tapAt = performance.now(); fn(e); }; // the next card slides under the finger, so a double tap must not press it too
const val = p => { const u = H && unsent(H.id).c[p]; return u ? u.v : H ? H.fields[p]?.v : p === 'notes' ? draft()?.v : undefined; };
const text = p => { const v = val(p); return v === null || v === undefined ? '' : String(v); };
const clock = (h = H) => Date.now() + (skew ?? h?.skew ?? 0); // the server's time, so a wrong clock on this device can't hide or keep a code
const gate = () => { if (!H) return ''; const u = unsent(H.id).c.gate; if (u) return clock() - u.at < 14 * DAY ? u.v : ''; return H.gate && H.gate.eraseAt > clock() ? H.gate.v : ''; };
const norm = s => String(s || '').replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ').toUpperCase().replace(/[^A-Z0-9/#]+/g, ' ').trim();
const parked = () => get('parked') || [], park = d => put('parked', [...parked(), { ...d, id: uid() }]), unpark = id => { const L = parked().filter(d => d.id !== id); put('parked', L.length ? L : null); }; // notes typed for one address when another was pulled

function set(path, v) {
  if (!H) { setDraft(v ? { v, at: Date.now(), for: draft()?.for || lost || $('#q').value.trim() } : null); return status(); }
  const u = unsent(H.id), was = u.c[path], ver = was?.ver ?? (path === 'gate' ? H.gate?.ver || 0 : H.fields[path]?.ver || 0), now = path === 'gate' ? gate() : text(path);
  // Another tab changed this box and this one was still showing the old words: keep both, and ask.
  const other = typeof v === 'string' && !was?.clash && shown[path] !== undefined && now && now !== shown[path] && now !== v ? { v: now, ver, here: true, at: was?.at } : was?.clash;
  u.label = H.label; u.c[path] = { v, ver, at: clock(), n: uid(), clash: other, sent: was?.sent }; if (typeof v === 'string') shown[path] = v;
  const flag = document.querySelector('.refused'); setUnsent(H.id, u); if (flag || (other && !was?.clash)) drawNotices(); status(); later(500);
}
/* ---------- talking to the server ---------- */
async function api(path, { method = 'GET', body, wait = 15000, signal, step } = {}) {
  let r;
  try { r = await fetch(path, { method, redirect: 'manual', cache: 'no-store', headers: method === 'GET' ? {} : { 'content-type': 'application/json', 'x-load-calc': '1', ...(step ? { 'x-steps': '1' } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}), signal: signal || AbortSignal.timeout(wait) }); }
  catch { throw { net: navigator.onLine === false ? 'offline' : 'down' }; }
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) throw { net: 'signin' };
  if (r.status === 429) throw { net: 'limit' };
  if (r.status === 503) throw { net: 'off' };
  if (r.status >= 500) throw { net: 'server' };
  if (r.status === 413) throw { code: 413 };
  const steps = /ndjson/.test(r.headers.get('content-type') || ''); let code = r.status, j = null;
  try {
    if (steps) { // a pull says which step it's on, then gives its answer
      const read = r.body.getReader(), dec = new TextDecoder(); let s = '';
      for (;;) { const { done, value } = await read.read(); s += dec.decode(value || new Uint8Array(), { stream: !done }); const L = s.split('\n'); s = L.pop(); for (const l of L) { const x = JSON.parse(l); if (x.step) step?.(x.step); else ({ status: code, body: j } = x); } if (done) break; }
      if (!j) throw 0;
    } else j = await r.json();
  } catch (e) { if (steps || e?.name === 'TimeoutError') throw { net: navigator.onLine === false ? 'offline' : 'down' }; }
  if (!j) throw { net: 'signin' };
  if (code === 429) throw { net: 'limit' };
  if (code >= 500) throw { net: 'server' };
  net = ''; const at = j.now || j.house?.now; if (at) skew = at - Date.now();
  if (code >= 400) throw { code, ...j };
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
      const id = k.slice(2), u = get(k); if (!u || leaving) continue;
      const all = Object.entries(u.c).filter(([p, c]) => p !== 'gate' && !c.clash && !c.refused), sent = all.slice(0, 15), g = u.c.gate;
      if (all.length > 15) again = true; // the rest go in the next round
      try {
        if (sent.length) {
          const r = await api('/api/house/' + id, { method: 'PATCH', body: (() => { // each try is remembered, so an answer that got lost isn't mistaken for another device
            const n = unsent(id), out = sent.map(([path, c]) => ({ path, v: c.v, ver: c.ver, sent: c.sent })); for (const [p, c] of sent) if (n.c[p]) n.c[p].sent = [...(c.sent || []), c.v].slice(-3); setUnsent(id, n); return { changes: out };
          })() });
          mine++; const now = unsent(id), clash = new Map(r.clashes.map(c => [c.path, c]));
          for (const [p, c] of sent) {
            const f = r.fields[p], n = now.c[p];
            if (n) delete n.sent;
            if (r.refused?.includes(p) && n && n.n === c.n) n.refused = true;
            if (!f) continue;
            if (H?.id === id && !(H.fields[p]?.ver > f.ver)) H.fields[p] = f;
            const kept = get('house'); if (H?.id !== id && kept?.id === id && !(kept.fields[p]?.ver > f.ver)) { kept.fields[p] = f; put('house', kept); } // "Back to" opens this copy
            if (!n) continue;
            if (clash.has(p)) n.clash = { v: clash.get(p).theirs, ver: clash.get(p).ver };
            else if (n.n === c.n) delete now.c[p]; else n.ver = f.ver;
          }
          setUnsent(id, now); if (H?.id === id) { H.opened = Date.now(); H.warned = null; keep(); } if (r.clashes.length || r.refused?.length) draw();
        }
        if (g && !g.clash && !g.refused) {
          if (skew === null) await api('/api/state'); // the server's clock decides, not this device's
          if (clock() - g.at >= 14 * DAY) { const n = unsent(id); delete n.c.gate; setUnsent(id, n); continue; }
          const r = await api('/api/house/' + id + '/gate', { method: 'PUT', body: { v: g.v, ver: g.ver, age: clock() - g.at } }), n = unsent(id);
          mine++;
          if (r.clash && n.c.gate) n.c.gate.clash = { v: r.clash.theirs, ver: r.clash.ver, at: r.clash.eraseAt - 14 * DAY };
          else { if (H?.id === id) { H.gate = r.gate; keep(); } if (n.c.gate?.n === g.n) delete n.c.gate; else if (n.c.gate) n.c.gate.ver = r.gate?.ver || 0; }
          setUnsent(id, n); if (r.clash) draw();
        }
      } catch (e) {
        if (e.net) { net = e.net; break; }
        if (e.code === 410 || e.code === 404) { if (!(await wasErased(id, e))) again = true; }
        else { const n = unsent(id); for (const [p] of sent.length ? sent : [['gate']]) if (n.c[p]) n.c[p].refused = true; setUnsent(id, n); draw(); } // this one is wrong; the other houses still go
      }
    }
  } finally { sending = false; }
  status(); if (again) later(50); else if (waiting() && net) later(15000);
}
function keep() { if (!H || leaving) return; put('house', H); try { sessionStorage.setItem('lc:open', H.id); } catch { /* fine */ } }
/* The server no longer has this record: erased, joined to its confirmed house, or not known at all. True once it's dealt with here. */
async function wasErased(id, e = {}) {
  const u = unsent(id), saved = get('house'), name = H?.id === id ? H.label : ''; if (back?.id === id) back = null;
  if (e.into) { // joined: work typed here goes on to the confirmed house
    const n = unsent(e.into); n.label = n.label || u.label;
    for (const [p, c] of Object.entries(u.c)) if (!n.c[p]) n.c[p] = c; else if (n.c[p].v !== c.v) { if (p === 'notes') n.c[p].v += '\n' + c.v; else n.c[p].clash ??= { v: c.v, ver: n.c[p].ver, here: true, at: c.at }; n.c[p].n = uid(); } // two answers for one box: he picks
    setUnsent(e.into, n); setUnsent(id, { c: {} }); if (saved?.id === id) put('house', null);
    if (H?.id === id) { H = null; await open(e.into); } return false;
  }
  if (e.code === 404 && saved?.id === id) { // not on the erase list, so what this device still has is offered back
    for (const [p, f] of Object.entries(saved.fields)) if (!u.c[p] && f.v !== null && f.v !== '' && f.v !== false) u.c[p] = { v: f.v, ver: 0, at: clock(), n: uid() };
    u.label = u.label || saved.label; setUnsent(id, u);
  }
  if (saved?.id === id) put('house', null);
  if (Object.keys(u.c).length) { if (!erased || erased.id !== id) erased = { id, u, lost: e.code === 404 }; }
  else setUnsent(id, { c: {} });
  if (name) lost = name; // words he keeps typing were meant for that house
  if (H?.id === id) { H = null; result = Object.keys(u.c).length ? null : { gone: true }; }
  draw(); return true;
}
async function rescue() {
  const e = erased, u = unsent(e.id), me = ++seq;
  u.token = u.token || Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join(''); put('u:' + e.id, u); // the same token on a second try finds the same new record
  try {
    const r = await api('/api/unconfirmed', { method: 'POST', body: { typed: u.label || 'Saved notes', rescue: u.token } }), n = unsent(r.house.id); n.label = r.house.label;
    for (const [p, c] of Object.entries(unsent(e.id).c)) n.c[p] = { v: c.v, ver: (p === 'gate' ? r.house.gate : r.house.fields[p])?.ver || 0, at: c.at, n: uid() };
    setUnsent(r.house.id, n); setUnsent(e.id, { c: {} }); erased = null; catalog = null; if (me === seq) { take(r.house); result = null; } flush();
  } catch (x) { if (x.net) net = x.net; say('Not saved', (WHY[x.net] || x.say || 'Try again') + '. Your changes are still here.'); }
  draw();
}
function status() {
  if (leaving) return;
  const n = waiting(), s = $('#saved'), no = keys('u:').some(k => Object.values(get(k)?.c || {}).some(c => c.refused));
  let t = H ? 'Saved' : '', bad = false;
  if (refuses) { t = 'This device won\'t save. Keep this page open, and copy your notes out.'; bad = true; }
  else if (no) { t = 'Not saved. Something typed can\'t be saved. See the note on the page.'; bad = true; }
  else if (n && net) { t = `Not saved. ${WHY[net]}. Not sent yet: ${n}`; bad = true; }
  else if (n) { t = `Not sent yet: ${n}`; }
  else if (!H && draft()) t = 'Notes kept on this device until you pull a house';
  else if (offlineCopy) t = 'Saved copy, no signal';
  s.className = bad ? 'bad' : ''; const show = [t]; if (net === 'signin') show.push(' ', el('a', { href: '/', id: 'signin' }, 'Sign in again')); fill(s, ...show);
  $('#go').setAttribute('aria-busy', busy); $('#go').textContent = busy ? 'Pulling' : 'Pull'; count();
}
/* ---------- house ---------- */
const skewed = h => { h.skew = h.now ? h.now - Date.now() : 0; return h; };
function take(h, { fresh, words = asked } = {}) {
  H = skewed(h); back = null; lost = ''; offlineCopy = false; erased = erased?.id === h.id ? null : erased;
  if (fresh) { // notes typed before the pull go to the house that was pulled
    const d = draft();
    if (d?.v && norm(d.for) !== norm(words)) { park(d); setDraft(null); } // typed for another address, so he's asked
    else if (d?.v) { const was = text('notes'); set('notes', was && was !== d.v ? was + '\n' + d.v : d.v); setDraft(null); }
  }
  keep(); undo = null;
}
const clear = keepCopy => { H = null; result = null; undo = null; join = null; offlineCopy = false; if (keepCopy) return; put('house', null); try { sessionStorage.removeItem('lc:open'); } catch { /* fine */ } };
let from = '', asked = ''; // a second tap on the same address is ignored; a new address takes over
async function pull(body) {
  const me = ++seq, q = $('#q').value.trim();
  noGuess(); $('#qerr').hidden = true;
  if (!q && !body?.again) { $('#qerr').textContent = 'Type an address first: house number, street and city.'; $('#qerr').hidden = false; $('#q').setAttribute('aria-invalid', 'true'); $('#q').focus(); return; }
  $('#q').removeAttribute('aria-invalid');
  const dr = draft(), words = body?.q || q;
  // Notes typed just before this pull go with it. Older ones, or ones for another address, are set aside and he's asked.
  if (dr?.v && !body?.again) { if (!dr.for && Date.now() - dr.at < 30 * 60e3) setDraft({ ...dr, for: words }); else if (norm(dr.for) !== norm(words)) { park(dr); setDraft(null); } }
  asked = q; const last = H, prev = body?.again ? H : null;
  // The house being left still gets its unsent changes. One that's about to be joined to a confirmed house waits for them.
  if (['old', 'unconfirmed'].includes(last?.status)) await flush(); else flush();
  if (me !== seq) return; // he went somewhere else while it was saving
  if (!prev) { back = last ? { id: last.id, label: last.label } : back; clear(true); draw(); } // the last house stays on the device until the server answers
  join = null; busy = true; status();
  const STEP = { 1: 'Step 1 of 3: finding the house on the state address list', 2: 'Step 2 of 3: checking the lot, city limits and building', 3: 'Step 3 of 3: waiting on the county\'s records' }; let on = 1;
  const step = n => { on = n; if (me === seq) $('#status').textContent = STEP[n]; }, ts = [setTimeout(() => { if (me === seq) $('#status').textContent = STEP[on] + '. It\'s slow today. This can take up to a minute.'; }, 15000)]; step(1); // the server says when each step starts
  try {
    const r = await api('/api/pull', { method: 'POST', wait: 90000, step, body: { q, from: from || undefined, ...body } });
    if (me !== seq) return;
    if (!prev) { back = null; put('house', null); try { sessionStorage.removeItem('lc:open'); } catch { /* fine */ } }
    if (r.house) { from = ''; take(r.house, { fresh: !prev, words }); join = r.join ? { ...r.join, into: r.house.id } : null; result = r.failed ? { say: r.failed } : r.failedParts?.length && r.again ? { say: 'The new pull didn\'t get everything. Older facts are still here with their dates.' } : null; }
    else { from = ['old', 'unconfirmed'].includes(last?.status) && from ? from : r.from; result = { ...r, q }; }
  } catch (e) {
    if (me !== seq) return;
    if (e.net) { net = e.net; result = { fail: true, q, say: prev ? `The new pull failed. ${WHY[e.net]}. The facts from before are still here.` : `Couldn't look it up. ${WHY[e.net]}. Your notes are kept.` }; }
    else if (e.code === 410 || e.code === 404) await wasErased(prev?.id || '', e); else result = { fail: true, q, say: e.say || 'Something went wrong. Try again.' };
  } finally { ts.forEach(clearTimeout); if (me === seq) { busy = false; $('#status').textContent = ''; catalog = null; draw(); if (H && !prev) $('#housebox h2')?.scrollIntoView?.({ block: 'start' }); state(); } }
}
async function open(id, how = '?open=1', name = '') {
  const me = ++seq, typed = $('#q').value, words = `Opening ${name || 'your last house'}…`; busy = false; $('#status').textContent = words; if (tab === 'catalog') fill('#rows', el('p', { role: 'status' }, words));
  try {
    await flush();
    const r = await api('/api/house/' + id + how); if (me !== seq) return;
    take(r.house); result = null; from = ''; if ($('#q').value === typed) $('#q').value = ''; // an address typed while it opened stays
  } catch (e) {
    if (me !== seq) return;
    if (e.code) { if (await wasErased(id, e) && !erased) result = { gone: true }; if (e.into) return me === seq ? open(e.into, how, name) : undefined; }
    else { net = e.net; const c = get('house'); if (c?.id === id && e.net !== 'signin') { H = c; offlineCopy = true; result = null; } else { if (H && H.id !== id) back = { id: H.id, label: H.label }; H = null; result = { fail: true, reopen: id, name, say: `Couldn't open ${name || 'that house'}. ${WHY[e.net]}.` }; } }
  }
  if (me === seq) { $('#status').textContent = ''; go('house'); }
}
async function act(path, opt, done) {
  const id = H?.id, hid = path.split('/')[3] || '';
  try { const r = await api(path, opt); mine++; done(r); } catch (e) { if (e.net) net = e.net; if (e.code === 410 && id && path.includes(id)) await wasErased(id, e);
    if (e.code === 410 && !e.into && hid) { if (back?.id === hid) back = null; say('Already erased', 'That one was erased before you tapped. Nothing else changed.'); } else say('That didn\'t work', e.say || (e.net === 'down' || e.net === 'server' ? WHY[e.net] + ', so it may have gone through anyway. Look before you try again.' : e.net ? WHY[e.net] + '. Nothing changed.' : 'Nothing changed. Try again.')); }
  catalog = null; draw(); state();
}
async function saveUnconfirmed(typed) {
  const me = ++seq;
  try { const r = await api('/api/unconfirmed', { method: 'POST', body: { typed, from } }); if (me !== seq) { catalog = null; return draw(); } from = ''; take(r.house, { fresh: true, words: typed }); result = null; catalog = null; }
  catch (e) { if (me !== seq) return; if (e.net) net = e.net; result = { ...result, note: e.say || (WHY[e.net] || 'It didn\'t save') + '. Try again.' }; }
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
const left = () => { const ck = CHECK.flatMap(g => g[1]).filter(([id]) => val('ck.' + id) !== true).length; return { ck, all: CHECK.flatMap(g => g[1]).length, m: boxes().filter(b => !text(b.path).trim() || Number.isNaN(number(text(b.path)))).length }; };
const contents = () => [text('notes').trim() && 'your notes', many(left().all - left().ck, 'check'), many(boxes(true).filter(b => text(b.path).trim()).length, 'measurement'), many(H.pulls.length, 'dated pull'), gate() && 'the gate code'].filter(Boolean).join(', ');
function askDelete() {
  if (H.hold) return say('This house is on Hold', 'Lift the Hold first. Nothing was erased.');
  const id = H.id, names = new Set([H.label, ...(H.searches || []).map(s => s.typed)].map(norm)), aside = parked().filter(d => names.has(norm(d.for)));
  dialog(`Erase ${H.label}?`, [el('p', {}, `This erases ${contents()}, on every device. It can't be undone.`), aside.length ? [el('p', {}, 'It also throws away the notes set aside for this address:'), aside.map(d => el('div', { class: 'quote' }, d.v))] : null, el('p', {}, 'Backups can hold a copy for up to 30 more days.')], [['Keep it', null, ''], ['Erase this house', () => { act('/api/house/' + id, { method: 'DELETE' }, () => { setUnsent(id, { c: {} }); for (const d of aside) unpark(d.id); if (back?.id === id) back = null; if (names.has(norm($('#q').value))) $('#q').value = ''; if (H?.id === id) clear(); result = { gone: true }; }); }, 'danger']]);
}
async function askDeleteAll() {
  try { catalog = (await api('/api/list')).list; } catch (e) { if (e.net) net = e.net; status(); return say('Nothing was erased', `The catalog couldn't load, so there's nothing to show you first. ${WHY[e.net] || 'Try again'}.`); } // always asks about what's there now
  const aside = [...parked(), ...keys('draft:').map(get)].filter(d => d?.v);
  const box = el('input', { type: 'text', id: 'eraseword', autocomplete: 'off', autocapitalize: 'characters', 'aria-describedby': 'eraseerr' }), held = (catalog || []).filter(h => h.hold), err = el('p', { class: 'err', id: 'eraseerr', hidden: true }, 'Type the word ERASE to go ahead.');
  dialog('Erase the whole catalog?', [el('p', {}, `This erases ${many((catalog || []).length - held.length, 'record')} with all notes, checks and measurements, on every device. It can't be undone.`), held.length ? el('p', {}, 'On Hold, so they stay: ' + held.map(h => h.label).join('; ')) : null, aside.length ? el('p', {}, `It also throws away ${many(aside.length, 'note')} on this device that ${aside.length === 1 ? 'isn\'t' : 'aren\'t'} with a house yet.`) : null, el('p', {}, 'Backups can hold a copy for up to 30 more days.'), el('label', { for: 'eraseword' }, 'Type ERASE'), box, err],
    [['Keep everything', null, ''], ['Erase everything', () => { if (box.value.trim().toUpperCase() !== 'ERASE') { err.hidden = false; box.focus(); return false; } act('/api/all', { method: 'DELETE', body: { confirm: 'DELETE ALL', count: catalog.length - held.length, held: held.map(h => h.id) } }, r => {
      const ids = new Set(r.held.map(h => h.id)); for (const k of keys('u:')) if (!ids.has(k.slice(2))) put(k, null); for (const k of keys('draft:')) put(k, null); put('parked', null); erased = null; $('#q').value = ''; if (back && !ids.has(back.id)) back = null; if (H && !ids.has(H.id)) clear(); const s = get('house'); if (s && !ids.has(s.id)) put('house', null);
      setTimeout(() => say('Erased', `${many(r.erased, 'record')} erased. ${r.held.length ? 'Still here because of a Hold: ' + r.held.map(h => h.label).join('; ') + '. ' : ''}Backups last up to 30 more days.`), 50);
    }); }, 'danger']]);
}
function signOut() {
  const n = waiting() + keys('draft:').length + parked().length;
  const out = async () => {
    try { await api('/api/state', { wait: 8000 }); } catch (e) { if (['offline', 'down', 'server'].includes(e.net)) return say('Still signed in', WHY[e.net] + ', so you can\'t sign out yet. Nothing was cleared. Lock the screen until you can.'); }
    leaving = true; tabs?.postMessage('out'); for (const k of keys('')) put(k, null); H = null; map?.remove(); for (const e of document.querySelectorAll('input,textarea')) e.value = ''; document.body.replaceChildren(el('main', {}, el('p', {}, 'Signing out…'))); // nothing left for the Back button to show
    try { sessionStorage.clear(); for (const c of await caches.keys()) await caches.delete(c); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* fine */ } location.href = '/cdn-cgi/access/logout'; };
  if (!n) return out();
  dialog('You have work that isn\'t saved', [el('p', {}, `${many(n, 'change')} on this device ${n === 1 ? 'hasn\'t' : 'haven\'t'} been sent. Signing out throws ${n === 1 ? 'it' : 'them'} away.`)], [['Stay signed in', null, 'main'], ['Sign out and lose it', () => { out(); }, 'danger']]);
}
/* ---------- copy summary ---------- */
function summary() {
  const r = H.read, L = [], add = (...x) => L.push(...x), T = { ...TYPE, ...EXTRA };
  const F = H.facts, sure = r.lines.filter(l => l.sure), un = r.lines.filter(l => !l.sure), old = new Set(H.old.map(o => o.part));
  add('LOAD CALC SITE PULL', H.label, F ? 'Pulled ' + date(F.when) : 'Address not confirmed. No records pulled.', 'Not a safety inspection. Check these facts another way before you rely on them.', '');
  if (H.status !== 'found') add('CHECK THE HOUSE: this address isn\'t confirmed.', '');
  if (old.size) add('SOME FACTS ARE FROM AN OLDER PULL', ...H.old.map(o => `- ${PART[o.part]}: from ${date(o.at)}. The pull on ${date(o.tried)} couldn't load it.`), '');
  if (sure.length) add('SURE, FROM PUBLIC RECORDS', ...sure.map(l => `- ${l.name}: ${l.value}${l.note ? ` (${l.note})` : ''}${differs(l) ? `  <- YOU TYPED ${text('t.' + l.id).trim()}. THEY DON'T MATCH, SO CHECK` : ''}`), '');
  if (un.length) add('NOT SURE, CHECK ON SITE', ...un.map(l => `- ${l.name}: ${l.value}${l.note ? ` (${l.note})` : ''}`), '');
  const two = Object.entries(unsent(H.id).c).filter(([p, c]) => c.clash && p !== 'gate');
  if (two.length) add('CHANGED ON TWO DEVICES, NOT SETTLED YET', ...two.map(([p, c]) => `- ${nameOf(p)}: this device has "${show(c.v)}", the other has "${show(c.clash.v)}"`), '');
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
  add('SAFETY', ...SAFE.map(([n, t]) => `- ${n}: Not safety-checked. Don't use. ${t}`), '');
  if (F) add(credit(F.when));
  return L.join('\n').trim();
}
const plainWords = s => String(s).toLowerCase().replace(/,(?=\d{3})/g, '').replace(/sq\s*ft|square feet/g, '').trim();
const differs = l => { const a = plainWords(text('t.' + l.id)), b = plainWords(l.value); return !!a && a !== b && !(/^[\d.]+$/.test(a) && +a === +b); };
const credit = t => `State of Colorado Public addresses were accessed on ${date(t)} from https://gis.colorado.gov/public/rest/services/Address_and_Parcel. Buildings: FEMA USA Structures. Photo: USGS, USDA, and Jefferson County and DRCOG 2022 (CC BY 3.0).`;
function permitLines(P) {
  const start = 'Denver\'s online records start June 7, 2015.';
  if (P.state === 'failed') return ['Permits couldn\'t load.'];
  if (P.state === 'closed') return ['This app can only read Denver\'s permits. Use the permit office.'];
  if (P.state === 'none') return ['None on file under this address. ' + start + ' Older ones and some mechanical permits may be missing.'];
  return [start, ...(P.more ? ['The city\'s list was cut off, so there may be more permits than these.'] : []), ...P.list.map(p => `${p.on ? date(p.on) : 'No date'}: ${p.kind || 'Permit'}, ${p.id}${p.unit ? ', unit ' + p.unit : ''}. ${p.canceled ? 'Canceled ' + date(p.canceled) + '.' : p.final ? 'Final ' + date(p.final) + '.' : 'No final date on file.'}`)];
}
/* The code can be typed a little differently in the notes, like "44 71" or "4471#", so only its letters and digits count. */
function codeIn(code) {
  const bare = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, ''), all = bare(code), digits = all.replace(/\D/g, ''), look = [all, digits].filter(x => x.length > 2);
  const typed = [...text('notes').split('\n'), ...Object.keys({ ...TYPE, ...EXTRA }).map(k => text('t.' + k)), ...boxes(true).map(b => text(b.path)), ...Object.values(unsent(H.id).c).map(c => c.clash?.v)].filter(x => typeof x === 'string');
  return !!all && typed.some(s => (look.length ? look.some(x => bare(s).includes(x)) : s.toLowerCase().split(/[^a-z0-9]+/).includes(all)));
}
function showCopy() {
  const t = summary(), box = el('textarea', { id: 'sumtext', readonly: true, 'aria-label': 'Summary to copy' }), out = el('p', { role: 'status', id: 'copied' }); box.value = t;
  const code = gate().trim(), slip = codeIn(code);
  dialog('Copy summary', [slip ? el('p', { class: 'err', id: 'slip' }, 'The gate code looks like it\'s also typed somewhere in this copy, such as your notes. Take it out before you share this.') : null, el('p', { class: 'small' }, 'This is everything that gets copied.' + (code && !slip ? ' The gate code box is left out.' : '')), box, out], [['Close', null, ''], ['Copy', () => {
    const ok = () => { out.textContent = 'Copied.'; }, no = () => { box.focus(); box.select(); let done = false; try { done = document.execCommand('copy'); } catch { /* fine */ } out.textContent = done ? 'Copied.' : 'This device blocked copying. The text is selected, so press and hold it, then tap Copy.'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(ok, no); else no(); return false;
  }, 'main', { id: 'docopy' }]]);
  box.setSelectionRange(0, 0); box.scrollTop = 0; $('#dlg').scrollTop = 0;
}
/* ---------- measurements ---------- */
const turned = () => { const v = val('m.turn'); if (v === true || v === false) return v; return /^(NE|SE|SW|NW)/.test(text('t.front').toUpperCase() || H?.facts?.parts.roads?.front || ''); };
function boxes(every) {
  const out = [];
  for (const [s, name] of SIDES) { const on = turned() === (s.length === 2); for (const [k, n, unit, lo, hi] of SIDE) { const path = `m.${s.toLowerCase()}.${k}`; if (on || every || text(path).trim()) out.push({ path, side: s, name: n, full: `${name} ${n.toLowerCase()}`, unit, lo, hi }); } }
  for (const [g, L] of WHOLE) for (const [k, n, unit, lo, hi, stop] of L) out.push({ path: 'm.' + k, group: g, name: n, full: n, unit, lo, hi, stop });
  return out;
}
const number = v => { v = String(v).trim(); return /^-?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?$/.test(v) && /\d/.test(v) ? +v.replace(/,/g, '') : NaN; };
function odd(b, v) {
  v = String(v).trim(); if (!v) return '';
  const n = number(v);
  if (Number.isNaN(n)) return `"${v}" isn't a plain number. Type only the number, like ${b.lo > 1 ? b.lo * 2 : 24}.`;
  if (n < b.lo || n > b.hi) return `${v} ${b.unit} looks off. Most are ${b.lo} to ${b.hi}. Check it, or leave it if it's right.`;
  return '';
}
function field(b) {
  const id = 'f-' + b.path.replace(/\W/g, '-'), err = el('p', { class: 'err', id: id + '-e', hidden: true }), blank = el('p', { class: 'small' }, 'Not measured');
  const i = el('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', 'data-path': b.path, 'aria-describedby': id + '-e', value: text(b.path) });
  const check = quiet => { const m = odd(b, i.value); if (!quiet || !m) { err.textContent = m; err.hidden = !m; } blank.hidden = !!i.value.trim(); };
  i.addEventListener('input', () => check(true)); i.addEventListener('change', () => check()); check();
  return el('div', {}, el('label', { for: id }, b.name), el('div', { class: 'unit' }, i, el('span', {}, b.unit)), blank, err, b.stop ? [chip('stop', STOP), el('p', { class: 'small' }, b.stop)] : null);
}
/* ---------- drawing ---------- */
const chip = (c, t) => el('span', { class: 'chip ' + c }, t);
function drawNotices() {
  if (leaving) return;
  const out = [];
  if (erased) { const u = unsent(erased.id); out.push(el('div', { class: 'card bad', id: 'erasedcard' }, el('h2', {}, erased.lost ? 'The app doesn\'t have this house anymore' : 'This house was erased on another device, or its 3 years ran out'), el('p', {}, erased.lost ? `${u.label}. It isn't on the erased list either, so something may have gone wrong. This device still has:` : `${u.label}. These changes were never sent:`), el('div', { class: 'quote' }, Object.entries(u.c).map(([p, c]) => `${nameOf(p)}: ${c.v === true ? 'checked' : c.v === false ? 'not checked' : c.v}`).join('\n')),
    el('div', { class: 'row end' }, btn('Throw them away', once(() => { setUnsent(erased.id, { c: {} }); erased = null; draw(); }), 'danger'), btn('Save as a new record', once(rescue), 'main')))); }
  expire();
  for (const k of keys('u:')) { const id = k.slice(2), u = get(k); for (const [p, c] of Object.entries(u?.c || {})) if (c.clash) out.push(el('div', { class: 'card warn clash' }, el('h2', {}, c.clash.here ? 'Typed in two places' : 'Changed on two devices'), el('p', {}, `${nameOf(p)}, ${u.label}. Which one do you want?`),
    el('div', { class: 'two' }, el('div', {}, el('h3', {}, c.clash.here ? 'Typed last' : 'This device'), el('div', { class: 'quote', 'data-mine': id + '|' + p }, show(c.v))), el('div', {}, el('h3', {}, c.clash.here ? 'Typed before' : 'The other device'), el('div', { class: 'quote' }, show(c.clash.v)))),
    el('div', { class: 'row' }, btn(c.clash.here ? 'Use the last one' : 'Use this device\'s', once(() => settle(id, p, 'mine'))), btn('Use the other one', once(() => settle(id, p, 'other'))), p === 'notes' ? btn('Keep both', once(() => settle(id, p, 'both')), 'main') : null))); }
  if (info?.soon?.length) out.push(el('div', { class: 'card warn', id: 'sooncard' }, el('h2', {}, `${many(info.soon.length, 'house')} will erase soon`), el('p', { class: 'small' }, 'You haven\'t opened these in almost 3 years. Opening one keeps it.'), info.soon.some(h => h.late) ? el('p', {}, 'The warning email went out late, so these get a full 30 days from that email instead of erasing on their 3-year date.') : null, el('ul', { class: 'list' }, info.soon.map(h => el('li', {}, el('div', { class: 'row' }, el('span', {}, `${h.label}, erases ${date(h.due)}`), btn('Keep', () => act(`/api/house/${h.id}/keep`, { method: 'POST', body: {} }, () => {}), 'main')))))));
  if (info?.late) out.push(el('div', { class: 'card warn' }, el('b', {}, 'The warning email is late.'), ` ${many(info.late, 'house')} passed the date for a warning, and no email has gone out. Nothing erases until 30 days after it does.`));
  if (info?.backup?.stale) out.push(el('div', { class: 'card bad', id: 'backupcard' }, el('b', {}, 'Backups have stopped.'), info.backup.lastGood ? ` The last good copy is from ${date(info.backup.lastGood)}. It's still safe.` : ' No good copy has been made yet.', info.backup.problem ? ' ' + info.backup.problem : ''));
  if (info?.dailyLate) out.push(el('div', { class: 'card bad', id: 'latecard' }, el('b', {}, 'The daily erase check has stopped.'), info.dailyLate > 1 ? ` It last ran ${date(info.dailyLate)}.` : ' It has never run.', ' Old houses and gate codes may be staying too long.'));
  if (join && H?.id === join.into) out.push(el('div', { class: 'card warn', id: 'joincard' }, el('h2', {}, 'Is this the same house?'), el('p', {}, `You saved notes as "${join.label}". Do they belong to ${H.label}?`), el('div', { class: 'row end' }, btn('Keep them apart', once(() => { join = null; draw(); })), btn('Yes, join them', once(() => { const j = join; join = null; drawNotices(); act(`/api/house/${j.into}/join`, { method: 'POST', body: { from: j.id } }, r => { if (H?.id === j.into) take(r.house); }); }), 'main'))));
  for (const k of keys('u:')) { const id = k.slice(2), u = get(k); for (const [p, c] of Object.entries(u?.c || {})) if (c.refused) out.push(el('div', { class: 'card bad refused' }, el('b', {}, `${nameOf(p)} for ${u.label} can't be saved.`), ' It\'s too long or has something the app can\'t keep. Copy it out or shorten it. It\'s still on this device.', H?.id === id ? null : el('div', { class: 'row' }, btn('Open that house', () => open(id))))); }
  parked().forEach(d => { const gone = () => unpark(d.id); out.push(el('div', { class: 'card warn parked' }, el('b', {}, d.for ? `Notes you typed for ${d.for}` : 'Notes you typed with no address'), el('div', { class: 'quote' }, d.v), el('p', { class: 'small' }, H ? `The open house is ${H.label}.` : 'Pull that address, then add them.'), el('div', { class: 'row end' }, btn('Throw them away', once(() => dialog('Throw these notes away?', [el('div', { class: 'quote' }, d.v), el('p', {}, 'It can\'t be undone.')], [['Keep them', null, ''], ['Throw them away', () => { gone(); draw(); }, 'danger']]))), H ? btn('Add them to this house', once(() => { if (!parked().some(x => x.id === d.id)) return draw(); set('notes', [text('notes'), d.v].filter(Boolean).join('\n')); gone(); draw(); }), 'main') : null))); });
  const dr = H && draft(); if (dr) out.push(el('div', { class: 'card warn' }, el('b', {}, `You have notes that aren't with a house yet.${dr.for ? ` You typed them for ${dr.for}.` : ' No address was typed with them.'}`), el('div', { class: 'quote' }, dr.v), el('p', { class: 'small' }, `The open house is ${H.label}.`), el('div', { class: 'row end' }, btn('Throw them away', once(() => { setDraft(null); draw(); }), 'danger'), btn('Add them to this house', once(() => { set('notes', [text('notes'), draft()?.v].filter(Boolean).join('\n')); setDraft(null); draw(); }), 'main'))));
  fill('#notices', out);
}
const show = v => (v === true ? 'Checked' : v === false ? 'Not checked' : v === '' || v === null ? '(empty)' : String(v));
const nameOf = p => p === 'notes' ? 'Notes' : p === 'gate' ? 'Gate code' : p.startsWith('ck.') ? CHECK.flatMap(g => g[1]).find(c => 'ck.' + c[0] === p)?.[1] || p : p.startsWith('t.') ? { ...TYPE, ...EXTRA }[p.slice(2)] : p === 'b.use' ? 'Which building' : p === 'm.turn' ? 'How the house sits' : boxes(true).find(b => b.path === p)?.full || p;
/* Uses what the box holds now, not what it held when the card was drawn. The other code keeps the date it was typed. */
function settle(id, p, which) { const u = unsent(id), c = u.c[p]; if (!c?.clash) return draw(); const o = c.clash; u.c[p] = { v: which === 'mine' ? c.v : which === 'other' ? o.v : o.v + '\n' + c.v, ver: o.ver, at: which === 'other' && o.at ? o.at : c.at, n: uid() }; setUnsent(id, u); document.activeElement?.blur(); draw(); flush(); }
/* Gate codes past their 14 days leave this device too, both versions of one. Only once the server has said what time it is. */
function expire() {
  if (skew === null) return;
  for (const k of keys('u:')) { const u = get(k), g = u?.c.gate; if (!g) continue; const old = x => clock() - x.at >= 14 * DAY; if (!old(g) && !(g.clash?.at && old(g.clash))) continue; if (old(g)) { if (g.clash && !old(g.clash)) u.c.gate = { v: g.clash.v, ver: g.clash.ver, at: g.clash.at, n: uid() }; else delete u.c.gate; } else delete g.clash; put(k, Object.keys(u.c).length ? u : null); }
  const c = get('house'); if (c?.gate && c.gate.eraseAt <= clock()) { c.gate = null; put('house', c); }
  if (H?.gate && H.gate.eraseAt <= clock()) { H.gate = null; const g = $('#gate'); if (g && !unsent(H.id).c.gate) g.value = ''; }
}

function drawAnswer() {
  const r = result, out = [];
  if (r?.gone) out.push(el('div', { class: 'card', id: 'gone' }, el('b', {}, 'That house was erased.'), ' Nothing from it is on this device.'));
  else if (r) out.push(el('div', { class: 'card warn', id: 'said' }, r.ask ? el('h2', {}, 'Which house?') : r.missing ? el('h2', {}, 'House not confirmed') : r.refused ? el('h2', {}, 'Can\'t look that up') : null, el('p', {}, r.ask?.say || r.say), r.note ? el('p', { class: 'err' }, r.note) : null,
    r.ask ? el('div', { class: 'opts' }, r.ask.options.map(o => btn(o.label, () => pull({ pick: o.pick, q: r.typed }), 'opt')), btn(r.ask.options.length ? 'None of these' : 'It isn\'t listed', () => { result = { missing: true, q: r.typed, say: 'You can save it as "not confirmed" with your notes. No records get pulled, so no other house\'s facts can mix in.' }; draw(); })) : null,
    r.fail ? el('div', { class: 'row' }, btn('Try again', () => (r.reopen ? open(r.reopen, '?open=1', r.name) : H ? pull({ again: H.id }) : pull()), 'main'), back && !H ? btn('Back to ' + back.label, () => { const b = back, c = get('house'); if (c?.id !== b.id) return open(b.id, '?open=1', b.label); take(c); offlineCopy = !!net; result = null; draw(); refresh(); }, '', { id: 'back' }) : null) : null,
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
    stale.length ? el('p', { class: 'err' }, `The pull on ${date(stale[0].tried)} couldn't load ${stale.map(o => PART[o.part]).join(', ')}. What you see for ${stale.length === 1 ? 'that' : 'those'} is from the pull on ${[...new Set(stale.map(o => date(o.at)))].join(' and ')}.`) : null,
    el('div', { class: 'row' }, btn('Copy summary', showCopy, 'main', { id: 'copy' }), H.match ? btn('Pull again', () => pull({ again: H.id }), '', { id: 'again' }) : btn('Find this house', () => { from = H.id; $('#q').value = H.label; $('#q').focus(); $('#q').scrollIntoView({ block: 'center' }); }))));
  const shown = new Set(), li = (l) => { shown.add(l.id); const typed = text('t.' + l.id).trim(); return el('li', { 'data-fact': l.id }, el('div', { class: 'n' }, l.name), el('span', { class: 'v' }, l.value), chip(l.sure ? 'sure' : 'unsure', l.sure ? '✓ Sure' : '? Not sure'), l.note ? el('p', { class: 'note' }, l.note) : null,
    l.id === 'footprint' && P.building?.list?.length > 1 && P.building.state !== 'ok' ? el('div', { class: 'opts' }, P.building.list.map(b => btn(`${b.sqft.toLocaleString('en-US')} sq ft building${b.stories ? ', ' + many(b.stories, 'story').replace('storys', 'stories') : ''}`, () => choose(b.key)))) : null,
    TYPE[l.id] ? typeBox(l.id, TYPE[l.id], typed, l.sure) : null); };
  const typeBox = (k, name, typed, sure) => { const id = 't-' + k, c = el('span', { class: 'chip typed', hidden: !typed }, 'You typed this'); const more = btn('Type my own', () => { inner.hidden = false; more.hidden = true; inner.querySelector('input').focus(); }, 'small'), inner = el('div', { hidden: !!sure && !typed }, el('label', { for: id, class: 'small' }, `${name}, from you`), el('input', { type: 'text', id, 'data-path': 't.' + k, value: text('t.' + k), autocomplete: 'off', placeholder: 'Type what you find', oninput: e => { c.hidden = !e.target.value.trim(); } }), ' ', c); more.hidden = !(sure && !typed); more.setAttribute('aria-label', name + ': type my own'); return el('div', {}, more, inner); };
  const lines = r.lines.map(li), rest = Object.entries({ ...TYPE, ...EXTRA }).filter(([k]) => !shown.has(k)).map(([k, name]) => el('li', { 'data-fact': k }, el('div', { class: 'n' }, name), EXTRA[k] ? el('p', { class: 'note' }, 'Not in public records. Check on site.') : null, typeBox(k, name, text('t.' + k).trim())));
  const facts = el('div', { class: 'card' }, el('h2', {}, 'Facts'), el('ul', { class: 'facts', id: 'facts' }, lines, rest));
  const off = r.office && OFFICE[r.office.replace(/ \(outside.*/, '')];
  const side = el('div', {}, F ? el('div', { class: 'card' }, el('h2', {}, 'Lot and roof'), el('div', { id: 'map', role: 'img', 'aria-label': 'Satellite photo with the lot and building outlined' }), el('p', { class: 'small', id: 'mapnote' }, 'Blue is the lot. Orange is the building used.')) : null,
    F ? el('div', { class: 'card', id: 'permits' }, el('h2', {}, 'Permits'), P.permits ? permitLines(P.permits).map(t => el('p', {}, t)) : null, el('div', { class: 'row' }, off?.url ? link('Open ' + off.name, off.url) : null, off?.call ? el('p', {}, `${off.url ? 'Or call' : `Call the ${off.name} for permits:`} `, el('a', { href: 'tel:' + off.call.replace(/\D/g, '') }, off.call)) : off ? null : el('p', {}, r.office ? `Call the ${r.office.replace(/ \(outside.*/, '')} building office for permits. This app has no tested link for it.` : 'The permit office isn\'t known yet.'), off && !off.search && off.url ? el('p', { class: 'small' }, 'This page doesn\'t say you can look up old permits. You may have to call.') : null, r.assessor ? link('Open the assessor\'s page', r.assessor) : null)) : null,
    el('div', { class: 'card', id: 'safety' }, el('h2', {}, 'Safety'), el('p', {}, 'This app isn\'t a safety inspection.'), SAFE.map(([n, t]) => el('p', {}, chip('stop', STOP), ' ', el('b', {}, n + ': '), t))));
  box.push(el('div', { class: 'split' }, facts, side));
  const g = unsent(H.id).c.gate, when = g ? g.at + 14 * DAY : H.gate?.eraseAt;
  more.push(el('div', { class: 'card' }, el('label', { for: 'gate' }, 'Gate code'), el('input', { type: 'text', id: 'gate', 'data-path': 'gate', autocomplete: 'off', value: gate() }), el('p', { class: 'small', id: 'gatenote' }, gate() ? `Erases ${date(when)}. Never copied or backed up.` : 'Erases 14 days after you type it. Never copied or backed up. Keep codes out of Notes.')),
    el('div', { class: 'card' }, el('h2', {}, 'This record'), el('div', { class: 'row' }, btn(H.hold ? 'Lift the Hold' : 'Hold', () => act(`/api/house/${H.id}/hold`, { method: 'POST', body: { on: !H.hold } }, r => { if (H?.id === r.house.id) take(r.house); }), '', { id: 'hold' }), btn('Erase this house', askDelete, 'danger', { id: 'del' })), el('p', { class: 'small' }, 'Hold stops a house from being erased by any button or date.')),
    H.pulls.length ? el('details', { class: 'card', id: 'pulls' }, el('summary', {}, many(H.pulls.length, 'dated pull')), H.pulls.map(p => el('div', {}, el('h3', {}, date(p.at) + (p.failed.length ? `, couldn't load ${p.failed.map(x => PART[x]).join(', ')}` : '')), el('p', { class: 'small' }, p.lines.map(l => `${l[0]}: ${l[1]}${l[2] ? '' : ' (not sure)'}`).join('. '))))) : null);
  fill('#housebox', box); fill('#morebox', more); if (F) drawMap(P);
}
const PART = { parcel: 'the lot', city: 'city limits', building: 'the building map', roads: 'the street map', county: 'the county record', permits: 'permits' };
async function choose(key) { const id = H.id; set('b.use', key); await flush(); if (!net && H?.id === id) { try { const r = await api('/api/house/' + id); if (H?.id === id) { H = skewed(r.house); keep(); } } catch { /* shown by status */ } } draw(); }
function drawMap(P) {
  map?.remove(); map = null; if (!window.L || !$('#map') || tab !== 'house') return;
  const m = map = L.map('map', { scrollWheelZoom: false, attributionControl: true, zoomAnimation: false }), pt = [H.match.lat, H.match.lon];
  // A quick, rough photo first. A sharper one lands on top: Jefferson County's 6-inch photo where it reaches, a 1-foot government one elsewhere.
  const photo = (url, name, o = {}) => new (L.TileLayer.extend({ getTileUrl(c) { const s = this.getTileSize().x, a = m.options.crs, at = (x, y) => a.project(a.pointToLatLng(L.point(x * s, y * s), c.z)), nw = at(c.x, c.y), se = at(c.x + 1, c.y + 1); return `${url}?bbox=${nw.x},${se.y},${se.x},${nw.y}&bboxSR=3857&imageSR=3857&size=512,512&format=jpg${o.clear ? 'png' : ''}&f=image`; } }))('', { maxZoom: 20, attribution: name, ...o });
  const J = /^jefferson$/i.test(H.match.county), got = new Set(), wait = new Set(); let slow = true;
  const note = () => { const n = $('#mapnote'); if (map !== m || !n) return; const on = k => got.has(k) && !wait.has(k), sharp = on('usda') || (J && on('jeffco')); n.textContent = 'Blue is the lot. Orange is the building used.' + (sharp ? '' : wait.size ? ' Getting a sharper photo. This can take up to half a minute.' : got.size ? ' The sharper photo couldn\'t load, so this one is blurry up close.' : ' The photo couldn\'t load. The outlines still show.'); };
  const add = (k, l) => { wait.add(k); l.on('tileload', () => { got.add(k); note(); }).on('load', () => { wait.delete(k); if (k === 'jeffco' && J && !got.has(k) && slow) { slow = false; usda(); } note(); }).addTo(m); };
  const usda = () => add('usda', photo('https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage', 'USDA', { tileSize: 512, zIndex: 2 }));
  const flip = r => r.map(([x, y]) => [y, x]); let b = null;
  if (P.parcel?.shape) { const s = L.polygon(P.parcel.shape.rings.map(flip), { color: '#2f7bff', weight: 3, fill: false }).addTo(m); b = s.getBounds(); }
  const u = P.building?.state === 'ok' ? P.building.list[P.building.use] : null; if (u) L.polygon(flip(u.ring), { color: '#ff8a00', weight: 3, fillOpacity: .12 }).addTo(m);
  m.setView(pt, 19); if (b) m.fitBounds(b, { maxZoom: 19, padding: [12, 12] });
  add('usgs', photo('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export', 'USGS The National Map', { zIndex: 1 })); if (!J) usda();
  const area = [[39.12, -105.411], [39.93, -105.034]]; if (L.latLngBounds(area).contains(pt)) add('jeffco', photo('https://gisportal.jeffco.us/image/rest/services/DRAPP/DRAPP2022/ImageServer/exportImage', 'Jefferson County and DRCOG 2022 (CC BY 3.0)', { clear: true, zIndex: 3, bounds: area })); note();
}
function drawChecks() {
  if (!H) return fill('#t-checks', blank('No house open', 'The checklist belongs to one house. Pull an address or open one from your catalog.'));
  const l = left(), done = l.all - l.ck;
  fill('#t-checks', el('div', { class: 'card' }, el('h2', {}, H.label), el('p', { id: 'progress' }, leftWords()), el('div', { class: 'bar' }, el('i', { style: `width:${100 * done / l.all}%` })), el('div', { class: 'row' }, btn('Clear checks', clearChecks, '', { id: 'clear', disabled: !done }), undo?.id === H.id ? btn('Undo', () => { for (const c of undo.list) set('ck.' + c, true); undo = null; draw(); }, 'main', { id: 'undo' }) : null)),
    el('div', { class: 'cols' }, CHECK.map(([g, L]) => el('div', { class: 'card' }, el('h3', {}, g), L.map(([id, t, hint, big, stop]) => el('label', { class: 'ck' }, el('input', { type: 'checkbox', 'data-path': 'ck.' + id, checked: val('ck.' + id) === true }), el('span', {}, t, big ? [' ', chip('unsure', 'Matters most')] : null, hint ? el('small', {}, hint) : null, stop ? [' ', chip('stop', STOP), el('small', {}, stop)] : null)))))));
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
  if (leaving) return;
  const box = $('#t-catalog');
  if (!box.firstChild) fill(box, el('div', { class: 'card' }, el('h2', {}, 'Catalog'), el('label', { for: 'cq' }, 'Search by street, city or what you typed'), el('input', { type: 'text', id: 'cq', autocomplete: 'off', value: find, oninput: e => { find = e.target.value; rows(); } }), el('div', { id: 'rows' })), el('div', { id: 'care' }));
  rows(); care();
}
function rows() {
  const w = find.toLowerCase().split(/\s+/).filter(Boolean), L = (catalog || []).filter(h => w.every(x => (h.label + ' ' + (h.typed || '')).toLowerCase().includes(x)));
  fill('#rows', catErr ? [el('p', { class: 'err' }, `Couldn't load the catalog. ${catErr}.`), btn('Try again', loadCatalog, 'main')] : !catalog ? el('p', {}, 'Loading…') : !catalog.length ? [el('p', {}, el('b', {}, 'Nothing here yet.'), ' Every address you pull is saved here by itself, found or not.'), btn('Pull an address', () => { go('house'); $('#q').focus(); }, 'main')] : !L.length ? el('p', {}, `No matches for "${find}".`) :
    el('ul', { class: 'list' }, L.map(h => el('li', {}, btn([el('b', {}, h.label), KIND[h.status] ? chip('unsure', KIND[h.status]) : chip('sure', 'Found'), ' ', h.hold ? [chip('typed', 'On Hold'), ' '] : null, h.due ? [chip('stop', 'Erases ' + date(h.due)), ' '] : null, el('span', { class: 'small' }, `Searched ${date(h.searched)}${h.pulls ? ', ' + many(h.pulls, 'pull') : ''}${h.checks ? ', ' + many(h.checks, 'check') : ''}${h.notes ? ', has notes' : ''}`)], () => pickRow(h))))));
}
function pickRow(h) { if (['ask', 'missing', 'refused', 'failed'].includes(h.status)) { clear(); go('house'); $('#q').value = h.typed || h.label; from = h.id; result = { say: `You searched this on ${date(h.searched)}: ${KIND[h.status].toLowerCase()}. Tap Pull to try it again.` , note: null }; draw(); extraErase(h); } else open(h.id, '?open=1', h.label); }
function extraErase(h) { $('#said')?.append(el('div', { class: 'row end' }, btn('Erase this search', () => dialog(`Erase the search "${h.label}"?`, [el('p', {}, 'It can\'t be undone.')], [['Keep it', null, ''], ['Erase this search', () => { act('/api/house/' + h.id, { method: 'DELETE' }, () => { from = ''; result = { gone: true }; }); }, 'danger']]), 'danger'))); }
function care() {
  const b = info?.backup, had = $('#old'); if (had && had === document.activeElement) return; // never redraw under someone pasting
  fill('#care', el('div', { class: 'card' }, el('h2', {}, 'Bring in old notes'), el('p', { class: 'small' }, 'On the old page, tap "Copy my saved notes", then paste here.'), el('label', { for: 'old' }, 'Old notes'), el('textarea', { id: 'old', rows: 3 }), el('p', { class: 'err', id: 'olderr', hidden: true }), el('div', { class: 'row' }, btn('Bring them in', bringIn, 'main', { id: 'bring' }))),
    el('div', { class: 'card' }, el('h2', {}, 'Backups and erasing'), el('p', {}, b ? (b.lastGood ? `Last good backup: ${date(b.lastGood)}. ${many(b.copies, 'copy').replace('copys', 'copies')} kept.` : 'No backup yet.') : 'Backup status couldn\'t load.'), el('p', { class: 'small' }, 'A house erases 3 years after you last open it, with a 30-day warning here and by email. Hold stops that.'), el('div', { class: 'row' }, btn('Sign out', signOut, '', { id: 'signout' }), btn('Erase the whole catalog', askDeleteAll, 'danger', { id: 'delall', disabled: !catalog?.length }))));
  if (had?.value) $('#old').value = had.value;
}
function readOld(t) { const m = t.match(/LOADCALC1:([A-Za-z0-9+/=\s]+)/); if (!m) return null; try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/\s/g, '')), c => c.charCodeAt(0)))); } catch { return null; } }
async function bringIn() {
  const d = readOld($('#old').value), err = $('#olderr'); err.hidden = true;
  if (!Array.isArray(d?.houses)) { err.textContent = $('#old').value.trim() ? 'That isn\'t the whole copy. Tap "Copy my saved notes" on the old page again, and paste everything.' : 'Paste the notes from the old page first.'; err.hidden = false; return; }
  const sum = { added: 0, already: 0, more: 0, words: 0, checks: 0, long: [] }, b = $('#bring'); let sent = 0;
  b.disabled = true;
  const done = why => { setTimeout(() => say(why ? 'Not all of it came in' : 'Old notes are in', `${why ? why + ` ${many(d.houses.length - sent, 'record')} still to go. Your paste is still in the box, so tap "Bring them in" again. ` : ''}${many(sum.added, 'record')} added with ${many(sum.words, 'word')} and ${many(sum.checks, 'check')}. ${sum.already ? `${many(sum.already, 'record')} ${sum.already === 1 ? 'was' : 'were'} already here. ` : ''}${sum.more ? `${many(sum.more, 'record')} ${sum.more === 1 ? 'was' : 'were'} already here with different notes, so the new words were added under the old ones. ` : ''}${sum.long.length ? `Too long to bring in, so keep them on the old page: ${sum.long.join('; ')}. ` : ''}The copy had ${many(d.houses.length, 'record')}. Each is marked "Check the house." Look through the notes for gate codes and move them to their own box.`), 50); b.disabled = false; loadCatalog(); state(); };
  try { // a few at a time, and safe to repeat: a record that's already in is never added twice
    for (; sent < d.houses.length; sent = Math.min(sent + 8, d.houses.length)) { const r = await api('/api/import', { method: 'POST', body: { ...d, houses: d.houses.slice(sent, sent + 8) }, wait: 60000 }); for (const k of ['added', 'already', 'more', 'words', 'checks']) sum[k] += r[k]; sum.long.push(...(r.long || [])); }
    $('#old').value = ''; done();
  } catch (e) { if (e.net) net = e.net; done((e.say || WHY[e.net] || 'Something went wrong') + '.'); }
}
function count() {
  if (leaving) return;
  const l = H && left(); $('#n-house').textContent = H ? 'open' : ''; $('#n-checks').textContent = l ? `${l.ck} left` : ''; $('#n-measure').textContent = l ? `${l.m} left` : ''; $('#n-catalog').textContent = info ? many(info.count, 'record') : '';
  if (H && tab === 'checks' && $('#progress')) { $('#progress').textContent = leftWords(); $('#t-checks .bar i').style.width = 100 * (l.all - l.ck) / l.all + '%'; if ($('#clear')) $('#clear').disabled = l.ck === l.all; }
}
function draw() {
  if (leaving) return;
  const a = document.activeElement?.id, s = document.activeElement?.selectionStart;
  drawNotices(); drawAnswer(); drawHouse(); if (tab === 'checks') drawChecks(); if (tab === 'measure') drawMeasure(); if (tab === 'catalog') { drawCatalog(); if (!catalog) loadCatalog(); }
  $('#credit').textContent = H?.facts ? credit(H.facts.when) : ''; status(); saw();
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
/* Guesses under the address box. They only fill in the typing: the app still looks the house up on the state list. */
const G = { n: 0, list: [], on: -1, at: 0, timer: 0, stop: null };
function noGuess() { G.n++; clearTimeout(G.timer); G.stop?.abort(); G.list = []; G.on = -1; $('#under').hidden = true; $('#q').setAttribute('aria-expanded', 'false'); $('#q').removeAttribute('aria-activedescendant'); }
function showGuess(list, note) {
  G.list = list; G.on = -1; G.at = Date.now(); $('#q').removeAttribute('aria-activedescendant');
  fill('#guesses', list.map((o, i) => el('li', { role: 'option', id: 'g' + i, 'aria-selected': 'false', onclick: () => { if (Date.now() - G.at > 350) takeGuess(o); } }, o.label))); // a tap just as the list changes could land on the wrong house
  $('#guessnote').textContent = note; $('#under').hidden = !list.length && !note; $('#q').setAttribute('aria-expanded', String(!!list.length));
}
function takeGuess(o) { $('#q').value = o.label; noGuess(); $('#q').blur(); pull({ pick: o.pick, q: o.label }); }
function mark(i) { G.on = i; document.querySelectorAll('#guesses li').forEach((l, j) => l.setAttribute('aria-selected', String(i === j))); if (i < 0) $('#q').removeAttribute('aria-activedescendant'); else { $('#q').setAttribute('aria-activedescendant', 'g' + i); $('#g' + i).scrollIntoView({ block: 'nearest' }); } }
async function guess() {
  const q = $('#q').value.trim(), me = ++G.n; G.stop?.abort(); if (!/^\d+\s+\S/.test(q)) return noGuess();
  G.stop = new AbortController();
  try {
    const slow = setTimeout(() => G.stop?.abort('slow'), 7000), r = await api('/api/guess', { method: 'POST', body: { q }, signal: G.stop.signal }).finally(() => clearTimeout(slow)); if (me !== G.n) return;
    if (r.wait) return noGuess();
    showGuess(r.list, r.down ? 'No guesses right now. Type the whole address and tap Pull.' : !r.list.length ? 'No match on the state list so far. Keep typing, or tap Pull.' : r.more ? 'More houses fit. Keep typing to narrow it.' : '');
  } catch { if (me === G.n) showGuess([], 'No guesses right now. Type the whole address and tap Pull.'); }
}
$('#q').addEventListener('input', () => { $('#qerr').hidden = true; clearTimeout(G.timer); if (!$('#q').value.trim()) return noGuess(); G.timer = setTimeout(guess, 250); });
$('#q').addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#under').hidden) { e.preventDefault(); noGuess(); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && G.list.length) { e.preventDefault(); const n = G.list.length + 1; mark((G.on + 1 + (e.key === 'ArrowDown' ? 1 : n - 1)) % n - 1); }
  else if (e.key === 'Enter' && G.on >= 0) { e.preventDefault(); takeGuess(G.list[G.on]); }
});
for (const t of ['pointerdown', 'focusin']) document.addEventListener(t, e => { if (!e.target.closest?.('#q,#under')) noGuess(); });
document.querySelectorAll('nav [data-tab]').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));
document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('#dlg').open) { e.preventDefault(); go('house'); $('#q').focus(); } });
async function state() { try { info = await api('/api/state'); $('#testbar').hidden = !info.test; } catch (e) { if (e.net) net = e.net; } drawNotices(); count(); if (tab === 'catalog') care(); }
/* Checks the open house with the server, so an erased one never stays on screen. */
async function refresh() {
  if (opening || busy) return; opening = true;
  try {
    await flush();
    if (H) {
      const id = H.id, m = mine, r = await api('/api/house/' + id + '?open=1');
      if (H?.id === id && m === mine) { // a save that finished meanwhile is newer than this answer
        const typing = document.activeElement?.dataset?.path; H = skewed(r.house); offlineCopy = false; keep();
        if (typing) { // the boxes stay in place under the keyboard, but always show what the app now holds
          for (const b of document.querySelectorAll('[data-path]')) { const p = b.dataset.path, v = p === 'gate' ? gate() : text(p); if (b.type === 'checkbox') b.checked = val(p) === true; else if (b.value !== v) b.value = v; }
          drawNotices(); status(); saw();
        } else draw();
      }
    }
    else if (back) { const id = back.id; try { await api('/api/house/' + id); } catch (e) { if (!e.code) throw e; await wasErased(id, e); } } // the house a "Back to" button would open
    await state();
  } catch (e) { if (e.code && H) await wasErased(H.id, e); else if (e.net) { net = e.net; status(); } }
  opening = false;
}
addEventListener('online', refresh); addEventListener('offline', () => { net = 'offline'; status(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); else flush(); });
/* Another tab saved or typed something: show it here, except in the box being typed in. */
addEventListener('storage', () => {
  if (leaving) return;
  const c = get('house');
  if (H && c?.id === H.id) { for (const [p, f] of Object.entries(c.fields)) if (!(H.fields[p]?.ver >= f.ver)) H.fields[p] = f; if (c.gate && !(H.gate?.ver >= c.gate.ver)) H.gate = c.gate; }
  for (const b of document.querySelectorAll('[data-path]')) if (b !== document.activeElement) { const p = b.dataset.path; if (b.type === 'checkbox') b.checked = val(p) === true; else { const v = p === 'gate' ? gate() : text(p); if (b.value !== v) b.value = v; shown[p] = v; } }
  drawNotices(); status();
});
/* Signing out in one tab clears the others, and a page the Back button brings back starts over. */
const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('lc') : null;
if (tabs) tabs.onmessage = () => { leaving = true; H = null; try { sessionStorage.clear(); } catch { /* fine */ } document.body.replaceChildren(el('main', {}, el('div', { class: 'card' }, el('h1', {}, 'Signed out'), el('p', {}, 'You signed out in another tab.'), el('a', { class: 'btn', href: '/' }, 'Sign in')))); }; // no reload here: it could beat the sign-out and bring the house back
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60000);
(async () => {
  try { localStorage.setItem('lc:try', '1'); localStorage.removeItem('lc:try'); } catch { refuses = true; }
  await claim(); const c = get('house');
  if (c?.gate && c.gate.eraseAt <= Math.max(Date.now(), clock(c))) { c.gate = null; put('house', c); } // only a copy: the server has the real one and its date
  let id = c?.id; try { id = sessionStorage.getItem('lc:open') || id; } catch { /* fine */ }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  draw(); if (id) await open(id);
  await flush(); await state(); draw(); document.body.dataset.ready = '1';
})();
