// Skyline Rings — shared numbers.
//
// World scale, the flight envelope, scoring, the three missions and
// the palettes all live in this one file as plain constants. The
// simulation, the painters and the instruments read from here; this
// module itself never runs any part of the game.

/**
 * One simulation tick, in seconds. The scene is drawn straight from
 * the simulated state — at 60 Hz there is nothing to interpolate.
 */
export const STEP = 1 / 60;

/**
 * The valley in metres. North is +Z, east is +X, and the floor of
 * the valley sits at height zero.
 */
export const WORLD = {
  // How wide the gentle valley floor is before the hills take over.
  valleyHalfWidth: 900,
  hillStart: 850,
  hillMaxHeight: 88,
  // How far ahead the ground painter reaches.
  viewDistance: 7000,
  // Strip 36, pointing north.
  runway: { x: -260, z: 400, length: 620, width: 46, heading: 0 },
  town: { x: 330, z: 1500, radius: 330 },
};

/** What the little propeller plane can and cannot do. Speeds in knots. */
export const PLANE = {
  // Below minSpeed the wing gives up entirely.
  minSpeed: 38,
  stallSpeed: 52,
  maxSpeed: 185,
  cruiseSpeed: 118,
  // Bank and pitch limits, in radians.
  maxRoll: 1.15,
  maxPitch: 0.62,
  // Heading change per second at full bank, scaled by airspeed.
  turnRate: 0.85,
  // Soft ceiling in metres: above it the nose eases back down.
  ceiling: 620,
  startAltitude: 120,
  startSpeed: 105,
};

/**
 * Points. A ring is worth its base plus a centre bonus that fades
 * to nothing at the rim. Threading rings near the middle builds a
 * combo — each centred pass adds a step (up to the cap), while a
 * sloppy pass or a miss knocks the combo back to zero.
 */
export const SCORING = {
  ringBase: 100,
  ringCentreBonus: 60,
  comboCentredMin: 0.6,
  comboSloppyMax: 0.3,
  comboStep: 12,
  comboCap: 6,
  missPenalty: 0,
  landingBase: 300,
  landingGradeBonus: { greaser: 200, firm: 100, rough: 40 },
  timeBonusPerSecond: 2,
};

/**
 * Three missions over the same valley. Each one flies lower and
 * tighter than the last, with a crosswind picking up and the light
 * warming toward golden hour.
 */
export const MISSIONS = [
  {
    id: 1,
    name: 'Valley Circuit',
    brief: 'Eight wide rings over the fields. Learn the valley, then land.',
    ringCount: 8,
    ringRadius: 30,
    ringAltitude: [70, 150],
    fuel: 100,
    wind: 0,
    parSeconds: 150,
    sky: {
      top: '#2e6fd8',
      mid: '#79b5ee',
      horizon: '#cfe9f7',
      sun: '#fff3c4',
      warm: 0,
    },
  },
  {
    id: 2,
    name: 'River Run',
    brief: 'Ten rings hugging the river bends, lower and tighter. Mind the town.',
    ringCount: 10,
    ringRadius: 24,
    ringAltitude: [45, 110],
    fuel: 96,
    wind: 2.2,
    parSeconds: 165,
    sky: {
      top: '#2a63c4',
      mid: '#6fb0e8',
      horizon: '#d8ecf2',
      sun: '#ffedb8',
      warm: 0.25,
    },
  },
  {
    id: 3,
    name: 'Canyon Rush',
    brief: 'Twelve small rings through the golden-hour hills in a gusting crosswind.',
    ringCount: 12,
    ringRadius: 19,
    ringAltitude: [55, 170],
    fuel: 100,
    wind: 5.5,
    parSeconds: 180,
    sky: {
      top: '#3a4f9e',
      mid: '#7d8fd0',
      horizon: '#f7c98a',
      sun: '#ffd98a',
      warm: 0.8,
    },
  },
];

/** The farmland patchwork: greens, golds and ploughed browns. */
export const FIELD_COLOURS = [
  '#6fae4e',
  '#7fbc55',
  '#5d9c44',
  '#8fca63',
  '#a9c95c',
  '#c9bd5f',
  '#d9b45c',
  '#b98d4f',
  '#7aa95a',
  '#679e4b',
  '#94c269',
  '#c4a35a',
];

/** Glass-cockpit colours: lit cyan-green over near-black panels. */
export const HUD = {
  panel: 'rgba(6, 18, 24, 0.78)',
  panelEdge: 'rgba(120, 230, 255, 0.55)',
  lit: '#7df3c8',
  litDim: '#3f9d7d',
  amber: '#ffc857',
  warn: '#ff5d5d',
  text: '#eafcff',
};
