// Deterministic screenshot scenes, selected with ?shot=1..4.
// Each scene parks the simulation in a photogenic moment — menu on the
// strip, chasing a gold ring, banking under the aurora, final approach —
// so the entry screenshots always show the real game at its best.
import { RUNWAY, channelCentre } from './world.js';

// Scene names, in shots.json order, for anyone browsing the code.
export const SHOT_NAMES = ['menu-runway', 'ring-chase', 'aurora-bank', 'final-approach'];

export function parseShot(search) {
  const params = new URLSearchParams(search);
  const raw = (params.get('shot') || '').toLowerCase();
  const named = { start: 1, menu: 1, play: 2, flight: 2, aurora: 3, end: 4, landing: 4 };
  if (named[raw]) return named[raw];
  const n = Number.parseInt(raw, 10);
  return n >= 1 && n <= 4 ? n : 0;
}

function aimAt(plane, target) {
  plane.heading = Math.atan2(target.x - plane.x, target.z - plane.z);
}

export function applyShot(state, shot, resetMission) {
  if (shot === 1) {
    // Title screen over the parked plane, aurora already dancing.
    resetMission(1);
    state.phase = 'menu';
    state.selectedMission = 1;
    state.light = 0.14;
    state.snowfall = 0.35;
    state.time = 9.6;
    state.plane.throttle = 0.32;
    state.viewShift = 318; // parked plane and strip clear of the menu card
    state.bestScore = 8450;
    return;
  }
  if (shot === 2) {
    // Chase view, gold ring dead ahead, full instrument panel lit.
    resetMission(0);
    const ring = state.rings[1];
    state.rings[0].passed = true;
    state.rings[0].perfect = true;
    state.nextRing = 1;
    state.score = 1250;
    state.elapsed = 64;
    state.light = 0.5;
    state.snowfall = 0.3;
    state.time = 21.3;
    Object.assign(state.plane, {
      x: ring.x - 46,
      y: ring.y - 6,
      z: ring.z - 330,
      bank: 0.16,
      pitch: 0.05,
      speed: 43,
      throttle: 0.82,
      airborne: true,
      verticalSpeed: 3.2,
    });
    aimAt(state.plane, ring);
    state.banner = 'Ring 1 threaded — perfect centre! +1,250';
    state.bannerUntil = state.time + 30;
    state.showTutorial = true;
    return;
  }
  if (shot === 3) {
    // Hard bank over the fjord under a full aurora curtain.
    resetMission(1);
    for (let i = 0; i < 3; i += 1) state.rings[i].passed = true;
    state.nextRing = 3;
    state.score = 3400;
    state.elapsed = 118;
    state.light = 0.07;
    state.snowfall = 0.5;
    state.time = 34.8;
    const ring = state.rings[3];
    Object.assign(state.plane, {
      x: channelCentre(ring.z - 520) + 120,
      y: ring.y + 42,
      z: ring.z - 520,
      bank: 0.74,
      pitch: 0.1,
      speed: 49,
      throttle: 0.9,
      airborne: true,
      verticalSpeed: 5.1,
    });
    aimAt(state.plane, ring);
    state.plane.heading -= 0.24; // ring sits clear of the wing
    state.banner = 'Aurora Run — ring 4 ahead, mind the crosswind';
    state.bannerUntil = state.time + 30;
    state.showTutorial = false;
    return;
  }
  // Shot 4: final approach to the lamplit gravel strip.
  resetMission(0);
  for (const ring of state.rings) ring.passed = true;
  state.rings[1].perfect = true;
  state.rings[3].perfect = true;
  state.nextRing = state.rings.length;
  state.score = 5750;
  state.elapsed = 141;
  state.light = 0.22;
  state.snowfall = 0.4;
  state.time = 47.2;
  Object.assign(state.plane, {
    x: RUNWAY.x + 58,
    y: RUNWAY.elevation + 118,
    z: RUNWAY.z - 540,
    heading: -0.1,
    bank: -0.08,
    pitch: -0.13,
    speed: 31,
    throttle: 0.36,
    airborne: true,
    verticalSpeed: -4.4,
  });
  state.banner = 'All mail aboard — final approach, Skerry Post';
  state.bannerUntil = state.time + 30;
  state.showTutorial = true;
}
