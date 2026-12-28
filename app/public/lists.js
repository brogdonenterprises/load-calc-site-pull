// The checklist, the boxes and the permit offices.
export const CHECK = [
  ['Design conditions', [
    ['wx', 'Weather station and outdoor design temps', 'Cool Calc sets these from the address. Confirm the station is the closest one.', 1],
    ['indoor', 'Indoor design temps', '', 1],
    ['orient', 'Which way the front faces', 'The app only guesses. Use a compass.']]],
  ['Size and shape', [
    ['sqft', 'Conditioned square feet, by floor', 'The map outline includes an attached garage. Use the county number and measure.'],
    ['stories', 'Stories and ceiling heights', 'Note vaulted rooms and split levels.'],
    ['bsmt', 'Basement or crawlspace, finished or not', 'Below-grade wall area and insulation.']]],
  ['Glass', [
    ['win', 'Window and glass door area, by side of house', 'Biggest single input after design temps.', 1],
    ['winu', 'Window type (U-value, SHGC), frames, panes', 'Look for the NFRC label or count panes. Note low-E.', 1],
    ['shade', 'Shading: overhangs, screens, trees, blinds', ''],
    ['sky', 'Skylights: size, type, which way they face', 'The satellite photo may be too blurry to show them. Look from inside.', 1]]],
  ['Walls, ceilings and floors', [
    ['ceil', 'Ceiling under attic: insulation R-value, roof color', '', 1],
    ['walls', 'Walls: construction and insulation', ''],
    ['floors', 'Floors over garage or crawlspace', ''],
    ['doors', 'Exterior doors: count and type', ''],
    ['infil', 'Air tightness (tight to loose, or blower door CFM50)', '', 1],
    ['fire', 'Fireplaces: count, wood or gas, damper or sealed glass', 'Not in public records.']]],
  ['Systems and people', [
    ['ducts', 'Duct location, insulation and leakage', 'Attic and garage ducts add a lot of load.', 1],
    ['vent', 'Mechanical ventilation (continuous fans, ERV/HRV)', 'Bath and kitchen fans that run only now and then don\'t count.', 1],
    ['occ', 'Occupants (bedrooms + 1) and appliances', ''],
    ['extra', 'Unusual loads: hot tub, sunroom, big electronics', '']]],
];
// Boxes under each fact, for what you find yourself.
export const TYPE = { year: 'Year built', size: 'Square feet', basement: 'Basement', stories: 'Stories', beds: 'Bedrooms', baths: 'Baths', front: 'Front faces' };
export const EXTRA = { heat: 'Heating and cooling type', glass: 'Windows', fire: 'Fireplaces', sky: 'Skylights' };
export const SIDES = [['N', 'North'], ['NE', 'Northeast'], ['E', 'East'], ['SE', 'Southeast'], ['S', 'South'], ['SW', 'Southwest'], ['W', 'West'], ['NW', 'Northwest']];
// id, name, unit, lowest and highest number that looks normal
export const SIDE = [['win', 'Windows', 'sq ft', 0, 600], ['gd', 'Glass doors', 'sq ft', 0, 400], ['wall', 'Wall length', 'ft', 1, 300], ['over', 'Overhang', 'in', 0, 240]];
export const WHOLE = [
  ['Floors', [['a1', 'Main floor area', 'sq ft', 50, 15000], ['h1', 'Main floor ceiling', 'ft', 6, 40], ['a2', 'Upper floor area', 'sq ft', 0, 15000], ['h2', 'Upper floor ceiling', 'ft', 6, 40], ['a0', 'Basement area', 'sq ft', 0, 15000], ['h0', 'Basement ceiling', 'ft', 5, 40]]],
  ['Insulation and openings', [['rc', 'Attic insulation', 'R', 0, 100], ['rw', 'Wall insulation', 'R', 0, 60], ['rf', 'Floor insulation', 'R', 0, 60], ['rd', 'Duct insulation', 'R', 0, 20], ['sk', 'Skylights', 'sq ft', 0, 300], ['dr', 'Exterior doors', 'count', 0, 20], ['cfm', 'Blower door', 'CFM50', 100, 15000]]],
  ['Design', [['deg', 'Front, by compass', 'degrees', 0, 360], ['ts', 'Summer indoor temp', '°F', 60, 85], ['tw', 'Winter indoor temp', '°F', 55, 80], ['pp', 'People', 'count', 0, 30]]],
];
// Permit offices. Each page was opened Dec 28, 2026. "search" means its own page says you can search permits there.
const pp = { name: 'Pikes Peak Regional Building Department', url: 'https://www.pprbd.org/', search: true };
export const OFFICE = {
  'Denver': { name: 'Denver permits', url: 'https://aca-prod.accela.com/DENVER/Default.aspx', search: true, call: '720-913-1311' },
  'Colorado Springs': pp, 'Fountain': pp, 'Manitou Springs': pp, 'Monument': pp, 'Palmer Lake': pp, 'Woodland Park': pp, 'Calhan': pp, 'Green Mountain Falls': pp, 'El Paso County': pp,
  'Littleton': { name: 'Littleton permits', url: 'https://permit9.littletonco.gov/eTRAKiT/License2Application/Search/permit.aspx', search: true },
  'Lakewood': { name: 'Lakewood Permit Counter', url: 'https://www.lakewoodco.gov/Local-Government/Departments/Public-Works/Building-and-Construction-Permits', call: '303-987-7500' },
  'Centennial': { name: 'Centennial Building Division', url: 'https://www.centennialco.gov/services/permits', call: '303-754-3321' },
  'Aurora': { name: 'Aurora permits', url: 'https://amandacommerce.auroragov.org/BuildingPlanReviewPub/', call: '303-739-7420' },
  'Broomfield': { name: 'Broomfield Building Division', url: 'https://broomfield.org/building', call: '303-438-6370' },
  'Louisville': { name: 'Louisville Building Safety', url: 'https://www.louisvilleco.gov/local-government/government/departments/building-safety/css-online-portal', call: '303-335-4584' },
  'Parker': { name: 'Parker Building Division', url: 'https://www.parkerco.gov/448/Building-Permits', call: '303-841-0353' },
  'Castle Rock': { name: 'Castle Rock Building Division', url: 'https://www.crgov.com/1887/Building', call: '720-733-3527' },
  'Jefferson County': { name: 'Jefferson County Building Safety', url: 'https://www.jeffco.us/2344/Permit-Search', call: '303-271-8260' },
  'Douglas County': { name: 'Douglas County permit search', url: 'https://apps.douglas.co.us/building/services/', search: true },
  'Boulder County': { name: 'Boulder County building permits', url: 'https://bouldercounty.gov/property-and-land/land-use/building/building-permit-search-statistics/', search: true, call: '303-441-3926' },
  'Larimer County': { name: 'Larimer County permit help', url: 'https://www.larimer.gov/citizen-self-serve-help', call: '970-498-7700' },
  'Teller County': { name: 'Teller County permit search', url: 'https://cdd.tellercounty.gov/permitweb/PublicAccess/AddressSearch.aspx', search: true },
  'Park County': { name: 'Park County Building Department', url: 'https://parkcountyco.gov/75/Building', call: '719-836-4255' },
  // Their old links are dead or were never tested, so the app says to call.
  'Arapahoe County': { name: 'Arapahoe County Building Division', call: '720-874-6600' }, 'Englewood': { name: 'Englewood Building Division', call: '303-762-2357' }, 'Castle Pines': { name: 'Castle Pines building office', call: '303-705-0227' },
};
