// Looks for keys and passwords in the files and in every past version. node scan.mjs [folder]
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const KEY = [
  ['a private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/], ['a Google key', /AIza[0-9A-Za-z_-]{35}/], ['an Amazon key', /AKIA[0-9A-Z]{16}/], ['a GitHub key', /gh[pousr]_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{40,}/],
  ['an AI key', /sk-[A-Za-z0-9_-]{24,}/], ['an Esri key', /AAPK[0-9A-Za-z_-]{40,}/], ['a sign-in pass', /eyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{15,}/],
  ['a named secret', /(?:api[_-]?key|secret|token|passw(?:or)?d|backup_key|report_key|read_key)["']?\s*[:=]\s*["'`][^"'`\s$]{12,}["'`]/i],
  ['a named secret with no quotes', /(?:^|[\s;])(?:export\s+)?[A-Z0-9_]*(?:API_?KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|READ_KEY|REPORT_KEY|BACKUP_KEY)[A-Z0-9_]*\s*=\s*[^"'\s$<(]{16,}\s*$/], ['a sign-in header', /Bearer\s+[A-Za-z0-9_.~+/-]{20,}/],
  ['a secret handed to a setting', /(?:setProperty|keyOk|secret)\s*\([^)]*["'`](?=[^"'`]*\d)[A-Za-z0-9_.+/~-]{20,}["'`]/], ['a fallback key', /(?:\|\||\?\?)\s*["'`](?=[^"'`]*\d)[A-Za-z0-9_.+/~-]{20,}["'`]/], ['a Google sign-in secret', /GOCSPX-[A-Za-z0-9_-]{20,}/],
  ['a secret typed into a command', /echo\s+(?:-n\s+)?["']?[^\s"'$|]{12,}["']?\s*\|\s*(?:npx\s+)?wrangler/], ['a password with no quotes', /\b(?:passw(?:or)?d|secret|api[_-]?key|token)\s*:\s*(?=[^\s"'`]*\d)(?=[^\s"'`]*[A-Za-z])[^\s"'`,;(){}<>[\]$.]{12,}\s*$/i],
  ['a key', /["']?\b(?:key|auth|authorization)["']?\s*:\s*["'](?=[^"']*\d)(?=[^"']*[A-Za-z])[A-Za-z0-9_.+/-]{24,}["']/i], ['a Cloudflare key', /\bv1\.0-[0-9a-f]{24}-[0-9a-f]{100,}|\bcf(?:ut|at|k)_[A-Za-z0-9]{30,}/],
];
const FAKE = /for-tests-only/; // the made-up keys in test/ say so
export function scan(dir) {
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { maxBuffer: 1 << 29 }).toString(), hits = [];
  const look = (where, text) => { for (const line of text.split('\n')) for (const [what, re] of KEY) if (re.test(line) && !FAKE.test(line)) hits.push({ where, what }); };
  for (const f of git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean)) if (!/\.png$|package-lock/.test(f)) look('file ' + f, execFileSync('cat', [`${dir}/${f}`], { maxBuffer: 1 << 28 }).toString());
  let at = '', words = false; for (const line of git('log', '--all', '-p', '-m', '--no-color', '--format=@@commit %h%n%B').split('\n')) if (line.startsWith('@@commit ')) { at = 'history ' + line.slice(9); words = true; } else if (/^diff --/.test(line)) words = false; else if (words || /^\+/.test(line)) look(at, words ? line : line.slice(1)); // the message, then every added line without its plus sign
  return hits;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const h = scan(process.argv[2] || '.'); for (const x of h) console.log(`${x.what} in ${x.where}`); console.log(h.length ? `${h.length} found.` : 'No keys found in the files or their history.'); process.exit(h.length ? 1 : 0); }
