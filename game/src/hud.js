// Heads-up display and screens: analogue gauges with lit dials, a
// compass ribbon, a circular fjord minimap, mission banner, and the
// title / pause / debrief panels. Drawn over the 3D view each frame.
import { MISSIONS, PALETTE } from './config.js';
import { RUNWAY, channelCentre } from './world.js';
import { clamp } from './random.js';

const DEG = 180 / Math.PI;

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = PALETTE.cream, align = 'left', weight = '600') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Hud {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.width = canvas.width;
    this.height = canvas.height;
  }

  draw(state, projectPoint) {
    const { ctx } = this;
    if (state.phase === 'menu') {
      this.drawMenu(state);
      return;
    }
    this.drawCompass(state);
    this.drawMissionBar(state);
    this.drawGauges(state);
    this.drawMinimap(state);
    this.drawTargetMarker(state, projectPoint);
    if (state.banner && state.time < state.bannerUntil) this.drawBanner(state);
    if (state.plane.stalled && state.phase === 'flying') this.drawStallWarning(state);
    if (state.showTutorial) this.drawTutorial(state);
    if (state.phase === 'paused') this.drawPause(state);
    if (state.phase === 'won' || state.phase === 'crashed') this.drawDebrief(state);
    void ctx;
  }

  // --- flight instruments -------------------------------------------------
  drawCompass(state) {
    const { ctx } = this;
    const cx = this.width / 2;
    panel(ctx, cx - 210, 14, 420, 44, 12);
    const headingDeg = ((state.plane.heading * DEG) % 360 + 360) % 360;
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - 202, 18, 404, 36, 9);
    ctx.clip();
    for (let d = -70; d <= 70; d += 5) {
      const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
      const x = cx + d * 2.7 - ((headingDeg % 5) * 2.7);
      const major = deg % 45 === 0;
      ctx.strokeStyle = major ? PALETTE.brass : 'rgba(220,240,255,0.55)';
      ctx.lineWidth = major ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x, major ? 30 : 37);
      ctx.stroke();
      if (major) text(ctx, labels[deg], x, 25, 15, PALETTE.brass, 'center', '800');
      else if (deg % 30 === 0) text(ctx, String(deg / 10).padStart(2, '0'), x, 26, 11, 'rgba(220,240,255,0.8)', 'center');
    }
    ctx.restore();
    // Lubber line and digital heading.
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.moveTo(cx - 8, 58);
    ctx.lineTo(cx + 8, 58);
    ctx.lineTo(cx, 48);
    ctx.closePath();
    ctx.fill();
    text(ctx, `HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, cx, 74, 17, PALETTE.cream, 'center', '800');
  }

  drawMissionBar(state) {
    const { ctx } = this;
    panel(ctx, 16, 14, 330, 86, 12);
    text(ctx, state.mission.name.toUpperCase(), 32, 36, 16, PALETTE.brass, 'left', '800');
    const total = state.rings.length;
    const done = state.rings.filter((r) => r.passed).length;
    text(ctx, `✉ Rings ${done} / ${total}`, 32, 62, 19, PALETTE.cream, 'left', '700');
    // Ring pips.
    for (let i = 0; i < total; i += 1) {
      const x = 178 + i * 19;
      ctx.beginPath();
      ctx.arc(x, 62, 7, 0, Math.PI * 2);
      ctx.fillStyle = state.rings[i].passed ? PALETTE.good : i === state.nextRing ? PALETTE.brass : 'rgba(160,200,225,0.4)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    text(ctx, `Score ${state.score.toLocaleString('en-US')}`, 32, 86, 16, '#bfe6ff', 'left', '700');
    text(ctx, `⏱ ${formatTime(state.elapsed)}`, 330, 86, 16, '#bfe6ff', 'right', '700');
    // Wind readout, top right.
    panel(ctx, this.width - 216, 14, 200, 52, 12);
    const windDir = state.windFrom > 0 ? 'from W' : 'from E';
    text(ctx, `🌬 Wind ${state.mission.wind.toFixed(0)} m/s ${windDir}`, this.width - 116, 40, 16, PALETTE.cream, 'center', '700');
  }

  // Three brass-rimmed analogue dials plus digital ALT / SPD readouts.
  drawGauges(state) {
    const { ctx } = this;
    const plane = state.plane;
    const baseY = this.height - 92;
    panel(ctx, 16, baseY - 86, 372, 168, 16);
    const knots = plane.speed * 1.944;
    const feet = Math.max(0, plane.y * 3.281);
    this.dial(86, baseY, 56, 'KNOTS', knots / 140, `${Math.round(knots)}`, PALETTE.teal);
    this.artificialHorizon(202, baseY, 56, plane);
    this.dial(318, baseY, 56, 'ALT FT', (feet % 1000) / 1000, `${Math.round(feet)}`, PALETTE.brass);
    text(ctx, `ALT ${Math.round(feet)} ft`, 86, baseY + 66, 16, PALETTE.cream, 'center', '800');
    text(ctx, `SPD ${Math.round(knots)} kt`, 318, baseY + 66, 16, PALETTE.cream, 'center', '800');
    const vsi = plane.verticalSpeed * 196.85;
    const vsiText = `${vsi >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(vsi))} fpm`;
    text(ctx, vsiText, 202, baseY + 66, 15, vsi < -700 ? PALETTE.warning : '#bfe6ff', 'center', '700');

    // Throttle lever on the right edge.
    const tx = this.width - 58;
    panel(ctx, tx - 22, this.height - 300, 44, 216, 12);
    text(ctx, 'THR', tx, this.height - 316, 13, PALETTE.brass, 'center', '800');
    const trackTop = this.height - 282;
    const trackBottom = this.height - 104;
    ctx.fillStyle = 'rgba(120,170,205,0.35)';
    ctx.fillRect(tx - 5, trackTop, 10, trackBottom - trackTop);
    const fillY = trackBottom - plane.throttle * (trackBottom - trackTop);
    ctx.fillStyle = plane.throttle > 0.85 ? PALETTE.warning : PALETTE.brass;
    ctx.fillRect(tx - 5, fillY, 10, trackBottom - fillY);
    ctx.fillStyle = PALETTE.cream;
    ctx.beginPath();
    ctx.roundRect(tx - 16, fillY - 7, 32, 14, 5);
    ctx.fill();
    text(ctx, `${Math.round(plane.throttle * 100)}%`, tx, this.height - 88, 15, PALETTE.cream, 'center', '800');
  }

  dial(cx, cy, radius, label, fraction, value, colour) {
    const { ctx } = this;
    const rim = ctx.createRadialGradient(cx - radius * 0.4, cy - radius * 0.4, radius * 0.2, cx, cy, radius);
    rim.addColorStop(0, '#3d5a74');
    rim.addColorStop(0.8, '#14293d');
    rim.addColorStop(1, '#c9973f');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a1d2e';
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 7, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i <= 10; i += 1) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const inner = radius - (i % 5 === 0 ? 20 : 15);
      ctx.strokeStyle = i % 5 === 0 ? PALETTE.cream : 'rgba(200,230,250,0.6)';
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (radius - 10), cy + Math.sin(a) * (radius - 10));
      ctx.stroke();
    }
    const needle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needle) * 10, cy - Math.sin(needle) * 10);
    ctx.lineTo(cx + Math.cos(needle) * (radius - 16), cy + Math.sin(needle) * (radius - 16));
    ctx.stroke();
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, label, cx, cy + radius * 0.44, 11, 'rgba(200,230,250,0.85)', 'center', '700');
    text(ctx, value, cx, cy - radius * 0.42, 19, PALETTE.cream, 'center', '800');
  }

  artificialHorizon(cx, cy, radius, plane) {
    const { ctx } = this;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.bank);
    const pitchOffset = clamp(plane.pitch, -0.6, 0.6) * radius * 1.15;
    ctx.fillStyle = '#2e7fc2';
    ctx.fillRect(-radius * 1.4, -radius * 1.4 + pitchOffset, radius * 2.8, radius * 1.4);
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(-radius * 1.4, pitchOffset, radius * 2.8, radius * 1.4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-radius * 1.4, pitchOffset);
    ctx.lineTo(radius * 1.4, pitchOffset);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.4;
    for (const step of [-2, -1, 1, 2]) {
      const y = pitchOffset + step * radius * 0.24;
      const w = radius * (step % 2 === 0 ? 0.42 : 0.28);
      ctx.beginPath();
      ctx.moveTo(-w, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed aircraft symbol and brass rim.
    ctx.strokeStyle = PALETTE.brass;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.62, cy);
    ctx.lineTo(cx - radius * 0.18, cy);
    ctx.lineTo(cx - radius * 0.18, cy + radius * 0.14);
    ctx.moveTo(cx + radius * 0.62, cy);
    ctx.lineTo(cx + radius * 0.18, cy);
    ctx.lineTo(cx + radius * 0.18, cy + radius * 0.14);
    ctx.stroke();
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9973f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, 'HORIZON', cx, cy + radius * 0.72, 10, 'rgba(255,255,255,0.85)', 'center', '700');
  }

  // Circular chart of the fjord: channel, rings, strip and the plane.
  drawMinimap(state) {
    const { ctx } = this;
    const cx = this.width - 118;
    const cy = this.height - 118;
    const radius = 96;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7,28,44,0.82)';
    ctx.fill();
    ctx.clip();
    const scale = radius / 3600; // chart covers about 7 km
    const toMap = (x, z) => [
      cx + (x - state.plane.x) * scale,
      cy - (z - state.plane.z) * scale,
    ];
    // Fjord channel ribbon.
    ctx.strokeStyle = 'rgba(47,160,200,0.75)';
    ctx.lineWidth = 680 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let z = state.plane.z - 3800; z <= state.plane.z + 3800; z += 260) {
      const [mx, my] = toMap(channelCentre(z), z);
      if (z === state.plane.z - 3800) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();
    // Route line through remaining rings.
    ctx.strokeStyle = 'rgba(244,185,66,0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    const [px, py] = toMap(state.plane.x, state.plane.z);
    ctx.moveTo(px, py);
    for (const ring of state.rings) {
      if (ring.passed) continue;
      const [rx, ry] = toMap(ring.x, ring.z);
      ctx.lineTo(rx, ry);
    }
    const [hx, hy] = toMap(RUNWAY.x, RUNWAY.z);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.setLineDash([]);
    // Home strip.
    ctx.fillStyle = '#e8f2f8';
    ctx.fillRect(hx - 2.5, hy - 13, 5, 26);
    text(ctx, '⌂', hx + 12, hy, 15, PALETTE.cream, 'center', '800');
    // Rings.
    for (const ring of state.rings) {
      const [rx, ry] = toMap(ring.x, ring.z);
      ctx.beginPath();
      ctx.arc(rx, ry, ring.index === state.nextRing ? 8 : 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = ring.passed ? 'rgba(150,180,200,0.5)' : ring.index === state.nextRing ? PALETTE.brass : PALETTE.teal;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    // The aircraft, as a little brass arrow.
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.plane.heading);
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, 'N', cx, cy - radius - 13, 15, PALETTE.brass, 'center', '800');
    const next = state.rings[state.nextRing];
    if (next && !next.passed) {
      const dist = Math.hypot(next.x - state.plane.x, next.z - state.plane.z);
      text(ctx, `Ring ${next.index + 1} · ${(dist / 1000).toFixed(1)} km`, cx, cy + radius + 16, 15, PALETTE.cream, 'center', '700');
    } else {
      const dist = Math.hypot(RUNWAY.x - state.plane.x, RUNWAY.z - state.plane.z);
      text(ctx, `Land · ${(dist / 1000).toFixed(1)} km`, cx, cy + radius + 16, 15, PALETTE.good, 'center', '700');
    }
  }

  // Edge arrow pointing at the next ring when it is off-screen.
  drawTargetMarker(state, projectPoint) {
    if (!projectPoint) return;
    const target = state.rings[state.nextRing] && !state.rings[state.nextRing].passed
      ? state.rings[state.nextRing]
      : { x: RUNWAY.x, y: RUNWAY.elevation + 30, z: RUNWAY.z };
    const p = projectPoint(target.x, target.y, target.z);
    const { ctx } = this;
    if (p && p.x > 70 && p.x < this.width - 70 && p.y > 90 && p.y < this.height - 70) {
      // On-screen diamond reticle.
      ctx.strokeStyle = PALETTE.brass;
      ctx.lineWidth = 2.4;
      const s = 17 + Math.sin(state.time * 4) * 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s);
      ctx.lineTo(p.x + s, p.y);
      ctx.lineTo(p.x, p.y + s);
      ctx.lineTo(p.x - s, p.y);
      ctx.closePath();
      ctx.stroke();
      return;
    }
    const bearing = Math.atan2(target.x - state.plane.x, target.z - state.plane.z);
    let rel = bearing - state.plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const ax = this.width / 2 + Math.sin(rel) * 430;
    const ay = 150 + (Math.cos(rel) < 0 ? 380 : 0);
    ctx.save();
    ctx.translate(clamp(ax, 60, this.width - 60), ay);
    ctx.rotate(rel);
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(13, 12);
    ctx.lineTo(0, 5);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawBanner(state) {
    const { ctx } = this;
    const fade = clamp((state.bannerUntil - state.time) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    panel(ctx, this.width / 2 - 280, 108, 560, 56, 14);
    text(ctx, state.banner, this.width / 2, 137, 24, PALETTE.brass, 'center', '800');
    ctx.restore();
  }

  drawStallWarning(state) {
    if (Math.sin(state.time * 9) < -0.25) return;
    const { ctx } = this;
    panel(ctx, this.width / 2 - 150, this.height - 210, 300, 52, 12);
    text(ctx, '⚠ STALL — nose down!', this.width / 2, this.height - 183, 22, PALETTE.warning, 'center', '900');
  }

  drawTutorial(state) {
    const { ctx } = this;
    panel(ctx, 404, this.height - 58, 472, 44, 12);
    const hint = state.plane.airborne
      ? 'W/S pitch · A/D bank · Q/E rudder · Shift throttle'
      : 'Shift = throttle · W = climb · thread gold rings';
    text(ctx, hint, 640, this.height - 35, 15.5, PALETTE.cream, 'center', '600');
  }

  // --- screens --------------------------------------------------------------
  drawMenu(state) {
    const { ctx } = this;
    // Dim the parked plane scene behind the title card.
    ctx.fillStyle = 'rgba(4,16,30,0.34)';
    ctx.fillRect(0, 0, this.width, this.height);
    panel(ctx, 56, 48, 652, 624, 22);
    const menuCx = 382;
    text(ctx, '✉  AURORA POST', menuCx, 112, 54, PALETTE.cream, 'center', '900');
    text(ctx, 'P O L A R   R U N', menuCx, 158, 29, PALETTE.brass, 'center', '800');
    text(ctx, 'Fly the mail through glowing rings over an Arctic fjord,', menuCx, 198, 18, '#cfe8fa', 'center', '500');
    text(ctx, 'then bring her home to the gravel strip. Mind the stall.', menuCx, 224, 18, '#cfe8fa', 'center', '500');

    MISSIONS.forEach((mission, i) => {
      const y = 272 + i * 86;
      const selected = i === state.selectedMission;
      ctx.beginPath();
      ctx.roundRect(96, y, 572, 74, 14);
      ctx.fillStyle = selected ? 'rgba(244,185,66,0.2)' : 'rgba(20,48,72,0.65)';
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.brass : 'rgba(140,200,240,0.4)';
      ctx.lineWidth = selected ? 2.6 : 1.3;
      ctx.stroke();
      text(ctx, `${i + 1}`, 134, y + 37, 30, selected ? PALETTE.brass : '#9fc6e2', 'center', '900');
      text(ctx, mission.name, 168, y + 24, 21, PALETTE.cream, 'left', '800');
      text(ctx, mission.brief, 168, y + 50, 15, '#b9d9ee', 'left', '500');
      text(ctx, `${mission.ringCount} rings`, 644, y + 37, 17, PALETTE.teal, 'right', '800');
    });

    const pulse = 0.75 + 0.25 * Math.sin(state.time * 3.2);
    ctx.save();
    ctx.globalAlpha = pulse;
    text(ctx, 'Press 1 · 2 · 3 to choose — ENTER to take off', menuCx, 556, 22, PALETTE.good, 'center', '800');
    ctx.restore();
    text(ctx, 'W/S pitch · A/D bank · Q/E rudder · Shift/Ctrl throttle', menuCx, 592, 16, '#b9d9ee', 'center', '600');
    text(ctx, 'drag mouse to steer · P pause · M mute', menuCx, 618, 16, '#b9d9ee', 'center', '600');
    text(ctx, 'Best score this session: ' + state.bestScore.toLocaleString('en-US'), menuCx, 646, 15, '#8fb6d4', 'center', '600');
  }

  drawPause(state) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(4,16,30,0.5)';
    ctx.fillRect(0, 0, this.width, this.height);
    panel(ctx, 430, 232, 420, 256, 20);
    text(ctx, '⏸  PAUSED', this.width / 2, 292, 40, PALETTE.cream, 'center', '900');
    text(ctx, state.mission.name, this.width / 2, 338, 19, PALETTE.brass, 'center', '700');
    text(ctx, 'P or Esc — resume', this.width / 2, 386, 19, '#cfe8fa', 'center', '600');
    text(ctx, 'R — restart mission', this.width / 2, 420, 19, '#cfe8fa', 'center', '600');
    text(ctx, 'Esc twice / Q — back to menu', this.width / 2, 454, 19, '#cfe8fa', 'center', '600');
  }

  drawDebrief(state) {
    const { ctx } = this;
    const won = state.phase === 'won';
    ctx.fillStyle = won ? 'rgba(6,30,24,0.42)' : 'rgba(34,10,10,0.48)';
    ctx.fillRect(0, 0, this.width, this.height);
    panel(ctx, 342, 120, 596, 480, 22);
    text(ctx, won ? '✉  MAIL DELIVERED!' : '💥  DOWN IN THE SNOW', this.width / 2, 182, 40, won ? PALETTE.good : PALETTE.warning, 'center', '900');
    text(ctx, state.debriefLine || '', this.width / 2, 228, 19, '#cfe8fa', 'center', '600');
    const rows = [
      ['Rings threaded', `${state.rings.filter((r) => r.passed).length} / ${state.rings.length}`],
      ['Perfect centres', `${state.rings.filter((r) => r.perfect).length}`],
      ['Flight time', formatTime(state.elapsed)],
      ['Landing', state.landingGrade || '—'],
      ['Final score', state.score.toLocaleString('en-US')],
      ['Session best', state.bestScore.toLocaleString('en-US')],
    ];
    rows.forEach(([label, value], i) => {
      const y = 282 + i * 42;
      text(ctx, label, 430, y, 19, '#b9d9ee', 'left', '600');
      text(ctx, value, 850, y, 20, PALETTE.cream, 'right', '800');
      if (i < rows.length - 1) {
        ctx.strokeStyle = 'rgba(140,200,240,0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(430, y + 21);
        ctx.lineTo(850, y + 21);
        ctx.stroke();
      }
    });
    const pulse = 0.75 + 0.25 * Math.sin(state.time * 3.2);
    ctx.save();
    ctx.globalAlpha = pulse;
    text(ctx, 'ENTER — fly again      Esc — mission menu', this.width / 2, 562, 20, PALETTE.brass, 'center', '800');
    ctx.restore();
  }
}
