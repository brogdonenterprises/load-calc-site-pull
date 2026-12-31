// Downloads the two county files and cuts them up, just before the app is put online. Cloudflare runs this as its build step.
// If a county can't be reached or its file looks wrong, that county is left as a link and the rest still goes online.
// node tools/get-counties.mjs [folder]
import { createWriteStream, mkdtempSync, rmSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, skipped } from './county-file.mjs';
const DG = 'https://apps.douglasco.gov/realware/datadownloads/', BO = 'https://assessor.boco.solutions/ASR_PublicDataFiles/';
export const FILES = { douglas: [DG + 'Property_Location.txt', DG + 'Property_Improvements.txt'], boulder: [BO + 'Account_Parcels.csv', BO + 'Buildings.csv'] };
const LEAST = { douglas: 100000, boulder: 90000 }; // Dec 28, 2026 gave 126,290 and 110,149 lots. Far fewer means the file was cut short
async function download(url, to) {
  const r = await fetch(url, { signal: AbortSignal.timeout(240e3) }); if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  const size = +r.headers.get('content-length'), day = new Date(r.headers.get('last-modified') || NaN); if (Number.isNaN(day.getTime())) throw new Error(url + ' has no date');
  await pipeline(Readable.fromWeb(r.body), createWriteStream(to));
  if (size && !r.headers.get('content-encoding') && statSync(to).size !== size) throw new Error(`${url} was cut short`);
  return day;
}
export async function getAll(dir, files = FILES, least = LEAST, say = console.log) {
  const done = {};
  for (const [county, urls] of Object.entries(files)) {
    const t = mkdtempSync(join(tmpdir(), 'county-'));
    try {
      const days = []; for (const [i, u] of urls.entries()) days.push(await download(u, join(t, i + '.txt')));
      const day = new Date(Math.min(...days)).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', year: 'numeric' }); // the older of the two
      const n = await build(county, day, join(t, '0.txt'), join(t, '1.txt'), dir);
      if (n < least[county]) { rmSync(join(dir, county), { recursive: true, force: true }); throw new Error(`only ${n} lots came out`); }
      done[county] = n; say(`${county}: ${n} lots, file dated ${day}, ${skipped.n} rows left out`);
    } catch (e) { done[county] = 0; say(`${county}: LEFT OUT, so the app shows a link for it. ${e.message}`); } finally { rmSync(t, { recursive: true, force: true }); }
  }
  return done;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await getAll(process.argv[2] || 'public/county');
