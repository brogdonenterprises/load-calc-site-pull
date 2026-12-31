// A practice copy to press by hand, with made-up houses and a pretend sign-in. node test/play.mjs [port]
// Prints the address. Type a word and Enter: out, down, limit, in (how the server acts), slow, fast, broken, fixed (the county and map services).
import { createInterface } from 'node:readline';
import { world, start, door } from './world.js';
const W = world(), H = (n, o) => W.house({ num: n, pre: 'E', name: 'PRETEND', type: 'AVE', ...o });
W.permit(H('100', { basement: 500, year: 1984 })); H('100', { pre: 'W', year: 1951 }); H('200', { county: 'Jefferson', muni: null, front: 'S' }); H('300', { county: 'Adams', muni: 'Westminster' });
H('400', { unit: '1' }); H('400', { unit: '2', year: 1999 }); H('500', { county: 'Arapahoe', muni: null }); H('600', { record: false }); H('700', { parcel: false });
const S = await start(W, {}), D = await door(S, { port: +process.argv[2] || 0 });
console.log('Open ' + D.url + '\nHouses: 100 E, 100 W, 200 E (Jefferson), 300 E (Adams), 400 E unit 1 and 2, 500 E (Arapahoe, no records), 600 E (no record), 700 E (no lot). All on Pretend Ave, Denver.');
const ALL = ['address', 'parcel', 'city', 'roads', 'building', 'county', 'permits'];
createInterface({ input: process.stdin }).on('line', w => { w = w.trim(); if (['out', 'down', 'limit', 'in'].includes(w)) D.mode = w; else if (w === 'slow') W.slow = Object.fromEntries(ALL.map(k => [k, 3000])); else if (w === 'fast') W.slow = {}; else if (w === 'broken') ALL.forEach(k => W.down.add(k)); else if (w === 'fixed') W.down.clear(); console.log('ok ' + w); });
