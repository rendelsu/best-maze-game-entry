// LANTERNFALL tuning: twelve floors, three drowned places, four tools.
// The lantern is the clock: oil burns with time and with every wrong turn,
// so a dead end is never free — but dead ends are where the oil is kept.

export const TILE = 44;               // world pixels per maze cell
export const PLAYER_RADIUS = 13;
export const PLAYER_SPEED = 232;      // px/s, answers in the same frame
export const DASH_SPEED = 430;
export const DASH_OIL_COST = 2.2;     // oil per second of dashing
export const OIL_MAX = 100;
export const OIL_BURN_PER_SEC = 0.62; // the lantern never stops drinking
export const OIL_BURN_PER_STEP = 0.045;
export const FLASK_OIL = 26;
export const WARDEN_HIT_OIL = 14;
export const LANTERN_RADIUS = 5.4;    // cells of clear sight at full oil
export const FLARE_RADIUS = 9;
export const FLARE_SECONDS = 2.6;

// Three places the water took, each with its own palette. The dawn gate is
// always gold: whatever the floor, the way out reads at a glance.
export const THEMES = [
  {
    id: 'hedge', name: 'The Sunken Hedge',
    wall: '#1d4632', wallTop: '#2e6b4a', wallEdge: '#12301f',
    floor: '#0d1f16', floorAlt: '#10261b', path: '#c9a86a',
    accent: '#7fe0a8', fog: '#050d08', water: '#1b5f6e',
  },
  {
    id: 'stone', name: 'The Drowned Vault',
    wall: '#33415e', wallTop: '#4a5d85', wallEdge: '#1c2740',
    floor: '#101827', floorAlt: '#141f31', path: '#d8c08a',
    accent: '#8fd0ff', fog: '#060a14', water: '#1d4e6e',
  },
  {
    id: 'ember', name: 'The Ember Cisterns',
    wall: '#5e2f26', wallTop: '#8a4636', wallEdge: '#3a1a12',
    floor: '#1d100c', floorAlt: '#261511', path: '#e8c88a',
    accent: '#ffb37f', fog: '#0f0605', water: '#6e3a1d',
  },
];

// Twelve floors: the maze grows, loops tighten, wardens wake, gates lock.
// braid = share of dead ends knocked through into loops (routes, escapes).
export const FLOORS = [
  { name: 'First Water',        cols: 15, rows: 11, braid: 0.55, wardens: 0, gates: 0, flasks: 5, flares: 2, theme: 0 },
  { name: 'The Long Hedge',     cols: 17, rows: 13, braid: 0.50, wardens: 0, gates: 1, flasks: 5, flares: 2, theme: 0 },
  { name: 'Gate of Reeds',      cols: 19, rows: 13, braid: 0.45, wardens: 1, gates: 1, flasks: 6, flares: 2, theme: 0 },
  { name: 'Vault of Bells',     cols: 21, rows: 15, braid: 0.42, wardens: 1, gates: 1, flasks: 6, flares: 3, theme: 1 },
  { name: 'The Sunken Stair',   cols: 23, rows: 15, braid: 0.40, wardens: 2, gates: 2, flasks: 7, flares: 3, theme: 1 },
  { name: 'Where Maps End',     cols: 25, rows: 17, braid: 0.36, wardens: 2, gates: 2, flasks: 7, flares: 3, theme: 1 },
  { name: 'Cistern of Sparks',  cols: 27, rows: 17, braid: 0.34, wardens: 3, gates: 2, flasks: 8, flares: 3, theme: 2 },
  { name: 'The Ember Rows',     cols: 29, rows: 19, braid: 0.32, wardens: 3, gates: 3, flasks: 8, flares: 4, theme: 2 },
  { name: 'Ash and Current',    cols: 31, rows: 19, braid: 0.30, wardens: 4, gates: 3, flasks: 9, flares: 4, theme: 2 },
  { name: 'The Ninth Bell',     cols: 33, rows: 21, braid: 0.28, wardens: 4, gates: 3, flasks: 9, flares: 4, theme: 1 },
  { name: 'Before the Dawn',    cols: 35, rows: 23, braid: 0.26, wardens: 5, gates: 4, flasks: 10, flares: 5, theme: 0 },
  { name: 'LANTERNFALL',        cols: 39, rows: 25, braid: 0.24, wardens: 6, gates: 4, flasks: 11, flares: 5, theme: 2 },
];

export const SCORE = {
  floorClear: 1000,
  oilLeftPerPoint: 12,     // each oil point left at the gate
  flask: 60,
  key: 150,
  secret: 400,             // the gilded dead-end cache
  parBonusPerSec: 8,       // beating par time
  stepPenalty: 1,          // every counted step costs a point
};

export function parSeconds(floor) {
  // Calibrated against walking the true route: a clean run beats par,
  // a run with two wrong turns and a warden does not.
  return Math.round((floor.cols * floor.rows) / 22) + 12;
}
