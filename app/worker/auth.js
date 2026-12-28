// Cloudflare Access puts a signed pass on every request. This checks it again here,
// so the app stays shut even if an address slips past the sign-in screen.
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = s => JSON.parse(new TextDecoder().decode(b64(s)));
let keys = { at: 0, from: '', list: [] };

async function key(env, kid) {
  const now = Date.now();
  const fresh = keys.from === env.TEAM && now - keys.at < 3600e3;
  if (!fresh || (!keys.list.some(k => k.kid === kid) && now - keys.at > 30e3)) {
    const r = await fetch(`https://${env.TEAM}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('certs');
    keys = { at: now, from: env.TEAM, list: (await r.json()).keys || [] };
  }
  const k = keys.list.find(k => k.kid === kid);
  return k && crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}

/* True only for a pass that is signed, for this app, in date, and for the one owner. */
export async function signedIn(req, env) {
  if (!env.TEAM || !env.AUD || !env.OWNER) return false;
  const pass = req.headers.get('cf-access-jwt-assertion') || '';
  const p = pass.split('.');
  if (p.length !== 3) return false;
  try {
    const head = json(p[0]), body = json(p[1]), s = Date.now() / 1000;
    if (head.alg !== 'RS256') return false;
    const k = await key(env, head.kid);
    if (!k || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, b64(p[2]), new TextEncoder().encode(p[0] + '.' + p[1])))) return false;
    return [].concat(body.aud).includes(env.AUD) && body.iss === `https://${env.TEAM}` && body.exp > s && !(body.nbf > s + 60)
      && String(body.email || '').toLowerCase() === env.OWNER.toLowerCase();
  } catch { return false; }
}

export async function keyOk(req, secret) {
  const got = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!secret || secret.length < 24 || !got) return false;
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([h(got), h(secret)]);
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
