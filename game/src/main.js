// Aurora Post: Polar Run — game state, flight model and main loop.
// You are the fjord's post pilot: thread every glowing mail ring in
// order, then land back on the gravel strip to deliver the sacks.
import { AIRCRAFT, MISSIONS, SCORE } from './config.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { SoundBoard } from './audio.js';
import { RUNWAY, buildRoute, overRunway, startPose, terrainHeight } from './world.js';
import { applyShot, parseShot } from './shots.js';
import { angleDelta, approach, clamp } from './random.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const hud = new Hud(canvas);
const input = new Input(canvas);
const sound = new SoundBoard();

const state = {
  phase: 'menu', // menu | flying | paused | won | crashed
  selectedMission: 0,
  mission: MISSIONS[0],
  rings: [],
  nextRing: 0,
  plane: null,
  score: 0,
  bestScore: 0,
  elapsed: 0,
  time: 0,
  light: 0.6,
  snowfall: 0.3,
  wind: 2,
  windFrom: 1,
  banner: '',
  bannerUntil: 0,
  showTutorial: true,
  debriefLine: '',
  landingGrade: '',
  stallBeepAt: 0,
  shotMode: 0,
};

function freshPlane() {
  const pose = startPose();
  return {
    ...pose,
    bank: 0,
    pitch: 0,
    speed: 0,
    throttle: 0,
    verticalSpeed: 0,
    airborne: false,
    stalled: false,
    hasFlown: false,
  };
}

// Set up a mission from scratch: rings, weather, parked aircraft.
function resetMission(index) {
  state.selectedMission = index;
  state.mission = MISSIONS[index];
  state.rings = buildRoute(state.mission, 7 + index * 13);
  state.nextRing = 0;
  state.plane = freshPlane();
  state.score = 0;
  state.elapsed = 0;
  state.light = state.mission.startLight;
  state.snowfall = state.mission.snowfall;
  state.wind = state.mission.wind;
  state.windFrom = index % 2 === 0 ? 1 : -1;
  state.banner = '';
  state.bannerUntil = 0;
  state.showTutorial = true;
  state.debriefLine = '';
  state.landingGrade = '';
  state.phase = 'flying';
  state.viewShift = 0;
}

function announce(message, seconds = 3.2) {
  state.banner = message;
  state.bannerUntil = state.time + seconds;
}

function startSelectedMission() {
  resetMission(state.selectedMission);
  announce(`${state.mission.name} — full throttle to take off!`, 4);
  sound.wake();
  sound.postHorn();
}

// --- flight model -----------------------------------------------------------
function updateFlight(dt) {
  const plane = state.plane;
  const controls = input.readControls();
  state.elapsed += dt;

  // Throttle lever moves at a human pace.
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);

  // Control surfaces ease toward the pilot's input.
  const targetBank = controls.roll * AIRCRAFT.maxBank;
  plane.bank = approach(plane.bank, targetBank, dt * 2.4);
  let targetPitch = controls.pitch * AIRCRAFT.maxPitch;
  plane.stalled = plane.airborne && plane.speed < AIRCRAFT.stallSpeed;
  if (plane.stalled) {
    targetPitch = -0.42; // the nose drops whether you like it or not
    if (state.time > state.stallBeepAt) {
      sound.stallWarning();
      state.stallBeepAt = state.time + 0.55;
    }
  }
  plane.pitch = approach(plane.pitch, targetPitch, dt * (plane.stalled ? 1.6 : 1.9));

  // Airspeed chases throttle, trades against climb and drag in turns.
  const targetSpeed =
    plane.throttle * AIRCRAFT.maxSpeed -
    Math.sin(plane.pitch) * 26 -
    Math.abs(plane.bank) * 4;
  const accel = plane.airborne ? 0.32 : 0.55;
  plane.speed = approach(plane.speed, Math.max(0, targetSpeed), dt * AIRCRAFT.maxSpeed * accel * 0.14 + dt * 3.2);
  if (!plane.airborne && plane.throttle < 0.05) {
    plane.speed = approach(plane.speed, 0, dt * 9); // brakes / gravel drag
  }

  // Heading follows bank, plus a dab of rudder.
  if (plane.speed > 6) {
    const turn = Math.sin(plane.bank) * AIRCRAFT.turnRate + controls.yaw * 0.22;
    plane.heading += turn * dt * clamp(plane.speed / 30, 0.35, 1.15);
  }

  // Wind pushes the aircraft sideways, stronger in the squall missions.
  const gust = Math.sin(state.time * 0.7) * 0.4 + Math.sin(state.time * 1.9) * 0.25;
  const windX = state.windFrom * state.wind * (0.75 + gust);

  const forwardX = Math.sin(plane.heading) * plane.speed;
  const forwardZ = Math.cos(plane.heading) * plane.speed;
  plane.x += (forwardX + windX * (plane.airborne ? 1 : 0.12)) * dt;
  plane.z += forwardZ * dt;

  // Vertical: pitch climbs, stall sinks, ground holds you up.
  const groundHere = Math.max(terrainHeight(plane.x, plane.z), 0);
  const surfaceY = groundHere + AIRCRAFT.groundClearance;
  if (!plane.airborne) {
    plane.y = surfaceY;
    plane.verticalSpeed = 0;
    if (plane.speed > AIRCRAFT.rotateSpeed && plane.pitch > 0.08) {
      plane.airborne = true;
      plane.hasFlown = true;
      announce('Airborne! Thread the gold ring.', 3);
    }
  } else {
    const lift = clamp(plane.speed / AIRCRAFT.maxSpeed, 0, 1);
    plane.verticalSpeed =
      Math.sin(plane.pitch) * AIRCRAFT.climbRate * (0.35 + lift) -
      (plane.stalled ? AIRCRAFT.gravityPull : 0) -
      Math.abs(plane.bank) * 1.6;
    plane.y += plane.verticalSpeed * dt;
    plane.y = Math.min(plane.y, 780); // soft ceiling over the fjord
    if (plane.y <= surfaceY) {
      plane.y = surfaceY;
      touchDown(groundHere);
    }
  }

  checkRingPass();
  updateDaylight(dt);
  sound.update(plane.throttle, plane.speed, plane.airborne);
}

function touchDown(groundHere) {
  const plane = state.plane;
  const strip = overRunway(plane.x, plane.z, 6);
  const sink = -plane.verticalSpeed;
  const headingError = Math.abs(angleDelta(plane.heading, RUNWAY.heading));
  const gentle = sink < 5.5 && Math.abs(plane.bank) < 0.32;
  const aligned = headingError < 0.5 || Math.abs(angleDelta(plane.heading, RUNWAY.heading + Math.PI)) < 0.5;

  if (!gentle || plane.speed > 52) {
    crash(sink >= 5.5 ? 'You slammed her down too hard.' : 'Too fast and banked — she cartwheeled.');
    return;
  }
  if (strip.onStrip && aligned) {
    plane.airborne = false;
    plane.pitch = 0;
    plane.bank = approach(plane.bank, 0, 0.4);
    sound.touchdown(true);
    if (state.nextRing >= state.rings.length && plane.hasFlown) {
      finishMission(sink, strip);
    } else if (plane.hasFlown) {
      announce('Back on the strip — but rings remain! Take off again.', 4);
    }
    return;
  }
  if (groundHere <= 0.4) {
    // A floatplane can alight on the fjord, then taxi-takeoff again.
    plane.airborne = false;
    plane.pitch = 0;
    sound.touchdown(true);
    announce('Down on the water. Full throttle and climb away!', 3.6);
    return;
  }
  crash('Rough ground — the floats dug in and she nosed over.');
}

function finishMission(sink, strip) {
  const timeBonus = Math.max(0, Math.round((state.mission.parSeconds - state.elapsed) * SCORE.timeBonusPerSecond));
  const centreBonus = Math.max(0, Math.round(500 - Math.abs(strip.across) * 22));
  const softBonus = Math.max(0, Math.round(500 - sink * 95));
  state.score += SCORE.landingBase + SCORE.mailBonus + timeBonus + centreBonus + softBonus;
  state.landingGrade =
    sink < 2 && Math.abs(strip.across) < 6 ? 'Greased it ★★★' :
    sink < 3.6 ? 'Smooth ★★' : 'Firm but fair ★';
  state.debriefLine = `${state.mission.route} — every sack accounted for.`;
  state.bestScore = Math.max(state.bestScore, state.score);
  state.phase = 'won';
}

function crash(reason) {
  state.debriefLine = reason;
  state.landingGrade = '—';
  state.bestScore = Math.max(state.bestScore, state.score);
  state.phase = 'crashed';
  sound.crash();
}

function checkRingPass() {
  const ring = state.rings[state.nextRing];
  if (!ring || ring.passed) return;
  const plane = state.plane;
  const dist = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
  if (dist > 46) return;
  ring.passed = true;
  ring.perfect = dist < 17;
  const points = SCORE.ringPoints + (ring.perfect ? SCORE.perfectRingBonus : 0);
  state.score += points;
  state.nextRing += 1;
  sound.ringChime(ring.perfect);
  if (state.nextRing >= state.rings.length) {
    announce('Last ring! Bring her home to the strip ⌂', 4.2);
  } else {
    announce(
      ring.perfect
        ? `Ring ${ring.index + 1} — perfect centre! +${points.toLocaleString('en-US')}`
        : `Ring ${ring.index + 1} threaded! +${points.toLocaleString('en-US')}`,
      3,
    );
  }
}

// Daylight slowly cycles so a long mission sees the sky change.
function updateDaylight(dt) {
  const cycle = Math.sin(state.elapsed * 0.008 + state.mission.startLight * 4);
  const target = clamp(state.mission.startLight + cycle * 0.16, 0.04, 0.92);
  state.light = approach(state.light, target, dt * 0.01);
}

// --- phase handling -----------------------------------------------------------
function updateMenu() {
  state.viewShift = 318; // keep the parked plane clear of the menu card
  if (input.tapped('1')) { state.selectedMission = 0; sound.wake(); sound.click(); }
  if (input.tapped('2')) { state.selectedMission = 1; sound.wake(); sound.click(); }
  if (input.tapped('3')) { state.selectedMission = 2; sound.wake(); sound.click(); }
  if (input.tapped('enter', ' ')) startSelectedMission();
  // Gentle idle: prop ticking over on the strip behind the menu.
  state.plane.throttle = approach(state.plane.throttle, 0.3, 0.01);
}

function updateFlying(dt) {
  if (input.tapped('p', 'escape')) {
    state.phase = 'paused';
    sound.click();
    return;
  }
  if (input.tapped('m')) sound.toggleMute();
  if (input.tapped('h')) state.showTutorial = !state.showTutorial;
  if (state.elapsed > 26) state.showTutorial = false;
  updateFlight(dt);
}

function updatePaused() {
  if (input.tapped('p', 'escape')) state.phase = 'flying';
  else if (input.tapped('r')) startSelectedMission();
  else if (input.tapped('q')) {
    resetMission(state.selectedMission);
    state.phase = 'menu';
  }
}

function updateDebrief() {
  if (input.tapped('enter', ' ')) startSelectedMission();
  else if (input.tapped('escape')) {
    resetMission(state.selectedMission);
    state.phase = 'menu';
  }
  // Let the parked / wrecked plane settle.
  state.plane.throttle = approach(state.plane.throttle, 0, 0.02);
  state.plane.bank = approach(state.plane.bank, state.phase === 'crashed' ? 0.5 : 0, 0.01);
}

// --- boot and loop --------------------------------------------------------------
resetMission(0);
state.phase = 'menu';
state.shotMode = parseShot(window.location.search);
if (state.shotMode) {
  applyShot(state, state.shotMode, resetMission);
  if (state.shotMode > 1) state.phase = 'flying';
}
window.addEventListener('pointerdown', () => sound.wake(), { once: true });
window.addEventListener('keydown', () => sound.wake(), { once: true });

let lastStamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastStamp) / 1000, 0.001, 0.05);
  lastStamp = now;
  state.time += dt;
  if (state.shotMode) {
    // Screenshot scenes hold their pose; only weather and lights move.
    state.plane.throttle = state.plane.throttle;
  } else if (state.phase === 'menu') updateMenu();
  else if (state.phase === 'flying') updateFlying(dt);
  else if (state.phase === 'paused') updatePaused();
  else updateDebrief();
  renderer.draw(state, dt);
  hud.draw(state, renderer.projectPoint);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
