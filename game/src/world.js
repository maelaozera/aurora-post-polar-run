// The polar fjord: terrain height, the home strip, mail-ring routes
// and the little settlements that give the coast its character.
import { WORLD } from './config.js';
import { clamp, fractalNoise, hash2, lerp, makeRng } from './random.js';

// The fjord channel snakes north; its centreline drifts with distance.
export function channelCentre(z) {
  return Math.sin(z * 0.00042) * 620 + Math.sin(z * 0.0011 + 1.7) * 210;
}

// Height of the ground (or sea floor) at a world position, in metres.
// Water sits at sea level; the renderer floods anything below it.
export function terrainHeight(x, z) {
  const offset = Math.abs(x - channelCentre(z));
  const shore = clamp((offset - WORLD.fjordHalfWidth) / 900, 0, 1);
  const ridge = Math.pow(shore, 1.6);
  const crags = fractalNoise(x * 0.0011, z * 0.0011, 41, 4);
  const detail = fractalNoise(x * 0.006, z * 0.006, 97, 3);
  let height = ridge * WORLD.mountainHeight * (0.35 + crags * 0.95);
  height += shore * detail * 46;
  // A flat apron around the home strip so takeoffs are forgiving.
  const stripDist = Math.hypot(x - RUNWAY.x, z - RUNWAY.z);
  const apron = clamp(1 - stripDist / 720, 0, 1);
  height = lerp(height, RUNWAY.elevation, apron * apron);
  // The sea floor dips away from the shoreline.
  if (offset < WORLD.fjordHalfWidth) {
    height = Math.min(height, -14 + detail * 8);
  }
  return height;
}

export function isWater(x, z) {
  return terrainHeight(x, z) <= WORLD.seaLevel + 0.4;
}

// Home strip: a gravel runway on the east shore, heading north.
export const RUNWAY = {
  x: 430,
  z: 0,
  heading: 0, // radians, 0 = north
  elevation: 6,
  name: 'Skerry Post Strip',
};

// Where the aircraft parks at the start of every mission.
export function startPose() {
  return {
    x: RUNWAY.x,
    y: RUNWAY.elevation + 2.2,
    z: RUNWAY.z - WORLD.runwayLength / 2 + 46,
    heading: RUNWAY.heading,
  };
}

// Is a position over the runway surface (with a little margin)?
export function overRunway(x, z, margin = 0) {
  const dx = x - RUNWAY.x;
  const dz = z - RUNWAY.z;
  const along = dz * Math.cos(RUNWAY.heading) + dx * Math.sin(RUNWAY.heading);
  const across = dx * Math.cos(RUNWAY.heading) - dz * Math.sin(RUNWAY.heading);
  return {
    onStrip:
      Math.abs(along) <= WORLD.runwayLength / 2 + margin &&
      Math.abs(across) <= WORLD.runwayWidth / 2 + margin,
    along,
    across,
  };
}

// Build the ring route for a mission: rings follow the fjord north,
// alternating banks, climbing and dipping like a slalom in the sky.
export function buildRoute(mission, seed = 7) {
  const rng = makeRng(seed * 1000 + mission.ringCount * 131);
  const rings = [];
  let z = 950;
  for (let i = 0; i < mission.ringCount; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const swing = 140 + rng() * 260;
    const x = channelCentre(z) + side * swing * (0.45 + rng() * 0.55);
    const y = 95 + rng() * 150 + Math.sin(i * 1.3) * 38;
    rings.push({ x, y, z, passed: false, perfect: false, index: i });
    z += 780 + rng() * 420;
  }
  return rings;
}

// Total route length in metres, for par-time sanity checks.
export function routeLength(rings) {
  let total = 0;
  let prev = { x: RUNWAY.x, z: RUNWAY.z };
  for (const ring of rings) {
    total += Math.hypot(ring.x - prev.x, ring.z - prev.z);
    prev = ring;
  }
  return total + Math.hypot(RUNWAY.x - prev.x, RUNWAY.z - prev.z);
}

// Settlements: clusters of lit cabins on both shores, placed by hash so
// they never move between flights.
export function cabinsNear(x, z, radius) {
  const cabins = [];
  const cell = 260;
  const cx = Math.floor(x / cell);
  const cz = Math.floor(z / cell);
  const span = Math.ceil(radius / cell);
  for (let i = cx - span; i <= cx + span; i += 1) {
    for (let j = cz - span; j <= cz + span; j += 1) {
      if (hash2(i, j, 555) < 0.62) continue; // most cells stay wild
      const px = i * cell + hash2(i, j, 556) * cell;
      const pz = j * cell + hash2(i, j, 557) * cell;
      const h = terrainHeight(px, pz);
      if (h < 2 || h > 70) continue; // cabins hug the shore
      cabins.push({ x: px, y: h, z: pz, turn: hash2(i, j, 558) * Math.PI });
    }
  }
  return cabins;
}

// Spruce trees scattered below the tree line, same hashing trick.
export function treesNear(x, z, radius) {
  const trees = [];
  const cell = 90;
  const cx = Math.floor(x / cell);
  const cz = Math.floor(z / cell);
  const span = Math.ceil(radius / cell);
  for (let i = cx - span; i <= cx + span; i += 1) {
    for (let j = cz - span; j <= cz + span; j += 1) {
      const density = hash2(i, j, 777);
      if (density < 0.45) continue;
      const px = i * cell + hash2(i, j, 778) * cell;
      const pz = j * cell + hash2(i, j, 779) * cell;
      const h = terrainHeight(px, pz);
      if (h < 3 || h > WORLD.treeLine) continue;
      trees.push({ x: px, y: h, z: pz, size: 9 + density * 10 });
    }
  }
  return trees;
}
