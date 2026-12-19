// Aurora Post: Polar Run — shared tuning values for the whole game.
// Everything that a designer might want to tweak lives here so the
// simulation, renderer and HUD all read from one place.

export const VIEW = {
  width: 1280,
  height: 720,
  focal: 820, // perspective focal length in pixels
  cameraBack: 34, // metres the chase camera sits behind the aircraft
  cameraUp: 6.5, // metres the chase camera floats above the aircraft
  farDistance: 5200, // terrain is drawn out to this range
};

export const AIRCRAFT = {
  maxSpeed: 64, // metres per second at full throttle, level flight
  stallSpeed: 17, // below this the wing stops flying
  rotateSpeed: 24, // speed at which the floats leave the strip
  maxBank: 1.05, // radians of roll the pilot can command
  maxPitch: 0.52, // radians of climb or descent
  turnRate: 0.62, // heading change per second at full bank
  climbRate: 15, // vertical metres per second at full pitch and speed
  gravityPull: 9.5, // how hard a stall drags the nose down
  groundClearance: 2.2, // float height above the surface when parked
};

export const WORLD = {
  seaLevel: 0,
  fjordHalfWidth: 340, // open water extends this far from the channel centre
  mountainHeight: 620, // tallest peaks beside the fjord
  snowLine: 150, // above this the ground is always white
  treeLine: 95, // spruce forest grows below this altitude
  runwayLength: 460,
  runwayWidth: 34,
  ringRadius: 34, // mail rings are generous; threading one should feel good
  ringPassDistance: 46, // how close counts as flying through a ring
};

export const SCORE = {
  ringPoints: 1000,
  perfectRingBonus: 250, // threading the middle of a ring
  landingBase: 1500,
  timeBonusPerSecond: 6,
  mailBonus: 400, // delivered without a scratch
};

export const PALETTE = {
  ink: '#0b1c2c',
  panel: 'rgba(8, 26, 40, 0.78)',
  panelEdge: 'rgba(140, 220, 255, 0.55)',
  brass: '#f4b942',
  cream: '#fdf6e3',
  teal: '#2fd4c4',
  auroraGreen: '#59ffb0',
  auroraViolet: '#9a7bff',
  warning: '#ff5d5d',
  good: '#7dff8a',
};

export const MISSIONS = [
  {
    id: 'dawn-patrol',
    name: 'Mission 1 — Dawn Patrol',
    route: 'Skerry Post to Lantern Rock',
    brief: 'Five rings up the fjord in first light. A gentle introduction.',
    ringCount: 5,
    startLight: 0.72, // 0 = deep night, 1 = full day
    wind: 2.5,
    snowfall: 0.25,
    parSeconds: 150,
  },
  {
    id: 'aurora-run',
    name: 'Mission 2 — Aurora Run',
    route: 'Lantern Rock to the Whalebone Strip',
    brief: 'Seven rings under a full aurora. Watch the crosswind.',
    ringCount: 7,
    startLight: 0.16,
    wind: 5.5,
    snowfall: 0.55,
    parSeconds: 210,
  },
  {
    id: 'midnight-mail',
    name: 'Mission 3 — Midnight Mail',
    route: 'The long fjord, end to end',
    brief: 'Nine rings in a snow squall. For post pilots only.',
    ringCount: 9,
    startLight: 0.05,
    wind: 8.5,
    snowfall: 1.0,
    parSeconds: 280,
  },
];
