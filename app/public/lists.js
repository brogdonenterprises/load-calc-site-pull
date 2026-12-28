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
const pp = { name: 'Pikes Peak Regional Building Department', url: 'https://www.pprbd.org/' };
export const OFFICE = {
  'Denver': { name: 'Denver permits', url: 'https://aca-prod.accela.com/DENVER/Default.aspx' },
  'Colorado Springs': pp, 'Fountain': pp, 'Manitou Springs': pp, 'Monument': pp, 'Palmer Lake': pp, 'Woodland Park': pp, 'El Paso County': pp,
};
