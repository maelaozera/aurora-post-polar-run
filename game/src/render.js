// Chase-view renderer: a hand-rolled perspective projection over a
// heightfield fjord. Sky, aurora, terrain mesh, settlements, mail rings,
// the home strip and the little red post plane are all drawn with
// Canvas 2D paths — no images, no libraries.
import { PALETTE, VIEW, WORLD } from './config.js';
import { RUNWAY, cabinsNear, terrainHeight, treesNear } from './world.js';
import { clamp, hash2, lerp } from './random.js';

// --- small colour helpers -------------------------------------------------
function rgb(colour) {
  if (colour.startsWith('rgb')) {
    const parts = colour.match(/[\d.]+/g).map(Number);
    return [parts[0], parts[1], parts[2]];
  }
  const n = parseInt(colour.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const ca = rgb(a);
  const cb = rgb(b);
  const r = Math.round(lerp(ca[0], cb[0], t));
  const g = Math.round(lerp(ca[1], cb[1], t));
  const bl = Math.round(lerp(ca[2], cb[2], t));
  return `rgb(${r},${g},${bl})`;
}
// Dim a colour toward deep polar blue as daylight fades.
function shade(hex, light, fog = 0) {
  const lit = mix('#16283f', hex, 0.25 + light * 0.75);
  return fog > 0 ? mix(lit.startsWith('#') ? lit : '#8fb6cc', '#8fb6cc', fog) : lit;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = VIEW.width;
    this.height = VIEW.height;
    canvas.width = this.width;
    canvas.height = this.height;
    this.puffs = []; // exhaust smoke particles
    this.snowflakes = [];
    for (let i = 0; i < 340; i += 1) {
      this.snowflakes.push({
        x: hash2(i, 1, 9) * this.width,
        y: hash2(i, 2, 9) * this.height,
        size: 1 + hash2(i, 3, 9) * 2.6,
        drift: hash2(i, 4, 9) * Math.PI * 2,
      });
    }
    this.projectPoint = null; // set each frame, used by the HUD
  }

  // Build the camera basis from the aircraft pose.
  makeCamera(plane, viewShift = 0) {
    const sinH = Math.sin(plane.heading);
    const cosH = Math.cos(plane.heading);
    const camPitch = -0.045 + plane.pitch * 0.38;
    const cp = Math.cos(camPitch);
    const fwd = [sinH * cp, Math.sin(camPitch), cosH * cp];
    let right = [cosH, 0, -sinH];
    let up = [
      fwd[1] * right[2] - fwd[2] * right[1],
      fwd[2] * right[0] - fwd[0] * right[2],
      fwd[0] * right[1] - fwd[1] * right[0],
    ];
    // Roll the camera part-way with the bank so turns feel physical
    // but the horizon never spins away completely.
    const roll = plane.bank * 0.58;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const rolledRight = right.map((v, i) => v * cr - up[i] * sr);
    const rolledUp = up.map((v, i) => v * cr + right[i] * sr);
    right = rolledRight;
    up = rolledUp;
    const cam = [
      plane.x - sinH * VIEW.cameraBack,
      plane.y + VIEW.cameraUp,
      plane.z - cosH * VIEW.cameraBack,
    ];
    const cx = this.width / 2 + viewShift;
    const cy = this.height / 2;
    const focal = VIEW.focal;
    this.projectPoint = (x, y, z) => {
      const dx = x - cam[0];
      const dy = y - cam[1];
      const dz = z - cam[2];
      const depth = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (depth < 2) return null;
      const side = dx * right[0] + dy * right[1] + dz * right[2];
      const vert = dx * up[0] + dy * up[1] + dz * up[2];
      return {
        x: cx + (side / depth) * focal,
        y: cy - (vert / depth) * focal,
        depth,
        scale: focal / depth,
      };
    };
    return { cam, fwd, right, sinH, cosH };
  }

  draw(state, dt) {
    const { ctx } = this;
    const camera = this.makeCamera(state.plane, state.viewShift || 0);
    this.drawSky(state);
    this.drawTerrain(state, camera);
    this.drawRunway(state);
    this.drawSettlements(state);
    this.drawRings(state);
    this.updatePuffs(state, dt);
    this.drawPlane(state);
    this.drawSnow(state, dt);
    // Soft vignette to seat the scene.
    const grad = ctx.createRadialGradient(640, 360, 420, 640, 360, 820);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(2,10,20,0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  drawSky(state) {
    const { ctx } = this;
    const light = state.light;
    const sky = ctx.createLinearGradient(0, 0, 0, this.height * 0.72);
    sky.addColorStop(0, mix('#040b1e', '#2e6db4', light));
    sky.addColorStop(0.45, mix('#0a1e3d', '#7db3dd', light));
    sky.addColorStop(0.8, mix('#173a5e', '#f2c98a', Math.max(light, 0.25)));
    sky.addColorStop(1, mix('#1d4468', '#f7dcb2', Math.max(light, 0.3)));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);

    // Stars fade in as the light goes.
    const starAlpha = clamp(1 - light * 1.6, 0, 1);
    if (starAlpha > 0.03) {
      for (let i = 0; i < 220; i += 1) {
        const sx = hash2(i, 11, 31) * this.width;
        const sy = hash2(i, 12, 31) * this.height * 0.55;
        const twinkle = 0.6 + 0.4 * Math.sin(state.time * 2 + i);
        ctx.fillStyle = `rgba(235,245,255,${(starAlpha * twinkle * 0.9).toFixed(3)})`;
        const s = hash2(i, 13, 31) > 0.92 ? 2.2 : 1.2;
        ctx.fillRect(sx, sy, s, s);
      }
    }

    this.drawAurora(state, starAlpha);
    this.drawMoonAndSun(state);

    // Slow drifting cloud bands.
    ctx.save();
    for (let i = 0; i < 7; i += 1) {
      const speed = 4 + i * 1.5;
      const cx = ((hash2(i, 21, 7) * 1600 + state.time * speed) % 1700) - 200;
      const cy = 60 + hash2(i, 22, 7) * 190;
      const w = 190 + hash2(i, 23, 7) * 260;
      ctx.fillStyle = `rgba(240,248,255,${0.05 + light * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, w, w * 0.14, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + w * 0.4, cy + 8, w * 0.6, w * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Three shimmering aurora curtains, drawn as glowing sine ribbons.
  drawAurora(state, darkness) {
    if (darkness < 0.05) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bands = [
      { base: 96, amp: 44, hue: PALETTE.auroraGreen, alpha: 0.34, speed: 0.16 },
      { base: 150, amp: 58, hue: '#2fe8c8', alpha: 0.24, speed: 0.11 },
      { base: 64, amp: 30, hue: PALETTE.auroraViolet, alpha: 0.2, speed: 0.2 },
    ];
    for (const band of bands) {
      for (let layer = 0; layer < 3; layer += 1) {
        ctx.beginPath();
        for (let x = -40; x <= this.width + 40; x += 26) {
          const wave =
            Math.sin(x * 0.004 + state.time * band.speed + band.base) * band.amp +
            Math.sin(x * 0.011 - state.time * band.speed * 1.7) * band.amp * 0.35;
          const y = band.base + wave + layer * 17;
          if (x === -40) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        const grad = ctx.createLinearGradient(0, band.base - 60, 0, band.base + 190);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        const col = rgb(band.hue);
        grad.addColorStop(0.35, `rgba(${col[0]},${col[1]},${col[2]},${band.alpha * darkness})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 52 - layer * 12;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      // Vertical rays hanging from the brightest curtain.
      if (band.base === 96) {
        for (let i = 0; i < 46; i += 1) {
          const x = (i / 46) * this.width + Math.sin(state.time * 0.3 + i) * 9;
          const wave = Math.sin(x * 0.004 + state.time * band.speed + band.base) * band.amp;
          const top = band.base + wave - 16;
          const len = 70 + hash2(i, 31, 5) * 90;
          const grad = ctx.createLinearGradient(0, top, 0, top + len);
          grad.addColorStop(0, `rgba(120,255,190,${0.16 * darkness})`);
          grad.addColorStop(1, 'rgba(120,255,190,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(x, top, 3.5, len);
        }
      }
    }
    ctx.restore();
  }

  drawMoonAndSun(state) {
    const { ctx } = this;
    // Moon, high over the fjord.
    const mx = this.width * 0.8;
    const my = 92;
    const glow = ctx.createRadialGradient(mx, my, 8, mx, my, 90);
    glow.addColorStop(0, `rgba(220,235,255,${0.5 * (1 - state.light)})`);
    glow.addColorStop(1, 'rgba(220,235,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(mx - 90, my - 90, 180, 180);
    ctx.fillStyle = mix('#dfe9f5', '#ffffff', state.light);
    ctx.beginPath();
    ctx.arc(mx, my, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,180,205,0.5)';
    ctx.beginPath();
    ctx.arc(mx - 7, my - 4, 4.5, 0, Math.PI * 2);
    ctx.arc(mx + 6, my + 8, 3.4, 0, Math.PI * 2);
    ctx.fill();
    // Low polar sun glow on the horizon at dawn and dusk.
    const sunStrength = clamp(1 - Math.abs(state.light - 0.55) * 2.4, 0, 1);
    if (sunStrength > 0.05) {
      const sx = this.width * 0.24;
      const sy = this.height * 0.52;
      const sun = ctx.createRadialGradient(sx, sy, 4, sx, sy, 300);
      sun.addColorStop(0, `rgba(255,190,110,${0.55 * sunStrength})`);
      sun.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(sx - 300, sy - 300, 600, 600);
    }
  }

  // Heightfield mesh in camera space: rows march away from the plane,
  // columns fan out sideways. Painted far to near.
  drawTerrain(state, camera) {
    const { ctx } = this;
    const plane = state.plane;
    const rows = [];
    let distance = 34;
    while (distance < VIEW.farDistance) {
      rows.push(distance);
      distance *= 1.16;
    }
    const cols = 37;
    const grid = rows.map((d) => {
      const halfWidth = d * 1.08 + 70;
      const points = [];
      for (let c = 0; c < cols; c += 1) {
        const lateral = ((c / (cols - 1)) * 2 - 1) * halfWidth;
        const wx = plane.x + camera.sinH * d + camera.right[0] * lateral;
        const wz = plane.z + camera.cosH * d + camera.right[2] * lateral;
        const ground = terrainHeight(wx, wz);
        const wy = Math.max(ground, WORLD.seaLevel);
        points.push({ screen: this.projectPoint(wx, wy, wz), ground, wx, wz, d });
      }
      return points;
    });

    for (let r = grid.length - 2; r >= 0; r -= 1) {
      const near = grid[r];
      const far = grid[r + 1];
      for (let c = 0; c < cols - 1; c += 1) {
        const a = near[c];
        const b = near[c + 1];
        const dpt = far[c + 1];
        const e = far[c];
        if (!a.screen || !b.screen || !dpt.screen || !e.screen) continue;
        const avgGround = (a.ground + b.ground + dpt.ground + e.ground) / 4;
        ctx.fillStyle = this.terrainColour(avgGround, a, state);
        ctx.beginPath();
        ctx.moveTo(a.screen.x, a.screen.y);
        ctx.lineTo(b.screen.x, b.screen.y);
        ctx.lineTo(dpt.screen.x, dpt.screen.y);
        ctx.lineTo(e.screen.x, e.screen.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  terrainColour(height, sample, state) {
    const light = state.light;
    const fog = clamp(sample.d / VIEW.farDistance, 0, 1) * 0.72;
    const sparkle = hash2(Math.floor(sample.wx / 34), Math.floor(sample.wz / 34), 88);
    let base;
    if (height <= 0.4) {
      // Fjord water: deep teal with aurora sheen in the dark.
      base = mix('#0a3550', '#1d7d96', light);
      if (light < 0.4 && sparkle > 0.72) base = mix(base, '#2fe8a8', 0.18 * (1 - light));
      if (sparkle > 0.93) base = mix(base, '#dff4ff', 0.26); // ice floe glints
    } else if (height < 7) {
      base = mix('#5d6b74', '#c9cfc4', light); // gravel shore
    } else if (height < WORLD.treeLine) {
      base = mix('#14352e', '#2c5f4a', light); // spruce forest
      if (sparkle > 0.6) base = mix(base, '#e8f2f8', 0.15); // snow dusting
    } else if (height < WORLD.snowLine) {
      base = mix('#3d4a5c', '#7d8a99', light); // bare rock
      if (sparkle > 0.45) base = mix(base, '#eef6fc', 0.3);
    } else {
      base = mix('#93a9c4', '#ffffff', light); // snowfields
      if (sparkle > 0.8) base = mix(base, '#cfe4f7', 0.6); // blue shadow drifts
    }
    const horizon = mix('#1d4468', '#bcd9ea', light);
    return mix(base, horizon, fog);
  }

  // The gravel home strip with edge lights, threshold bars and a hangar.
  drawRunway(state) {
    const { ctx } = this;
    const half = WORLD.runwayLength / 2;
    const hw = WORLD.runwayWidth / 2;
    const y = RUNWAY.elevation + 0.4;
    const corner = (along, across) =>
      this.projectPoint(RUNWAY.x + across, y, RUNWAY.z + along);
    const c1 = corner(-half, -hw);
    const c2 = corner(-half, hw);
    const c3 = corner(half, hw);
    const c4 = corner(half, -hw);
    if (!c1 || !c2 || !c3 || !c4) return;
    if (c1.depth > 4200) return;
    ctx.fillStyle = shade('#4c565f', state.light);
    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.lineTo(c4.x, c4.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,248,255,0.75)';
    ctx.lineWidth = Math.max(1, c1.scale * 0.5);
    ctx.stroke();

    // Centreline dashes and threshold piano keys.
    ctx.fillStyle = 'rgba(250,250,240,0.9)';
    for (let along = -half + 26; along < half - 20; along += 44) {
      const p1 = corner(along, -0.9);
      const p2 = corner(along, 0.9);
      const p3 = corner(along + 22, 0.9);
      const p4 = corner(along + 22, -0.9);
      if (!p1 || !p2 || !p3 || !p4) continue;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fill();
    }
    for (const end of [-half + 8, half - 8]) {
      for (let i = -3; i <= 3; i += 1) {
        const p = corner(end, i * 4.2);
        if (!p) continue;
        ctx.fillRect(p.x - p.scale * 1.1, p.y - p.scale * 0.4, p.scale * 2.2, p.scale * 0.8);
      }
    }

    // Amber edge lights, glowing harder as it gets dark.
    const glow = 0.35 + (1 - state.light) * 0.65;
    for (let along = -half; along <= half; along += 46) {
      for (const side of [-hw - 2.5, hw + 2.5]) {
        const p = corner(along, side);
        if (!p) continue;
        const r = clamp(p.scale * 1.5, 1.2, 7);
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
        halo.addColorStop(0, `rgba(255,196,86,${glow})`);
        halo.addColorStop(1, 'rgba(255,196,86,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.drawHangar(state);
    this.drawLighthouse(state);
  }

  drawHangar(state) {
    const { ctx } = this;
    const bx = RUNWAY.x + 74;
    const bz = RUNWAY.z - 120;
    const by = RUNWAY.elevation;
    const pts = [
      this.projectPoint(bx - 22, by, bz - 15),
      this.projectPoint(bx + 22, by, bz - 15),
      this.projectPoint(bx + 22, by + 15, bz - 15),
      this.projectPoint(bx, by + 23, bz - 15),
      this.projectPoint(bx - 22, by + 15, bz - 15),
    ];
    if (pts.some((p) => !p) || pts[0].depth > 2600) return;
    ctx.fillStyle = shade('#8a4a38', state.light);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade('#e8eef4', state.light);
    ctx.beginPath();
    ctx.moveTo(pts[4].x, pts[4].y);
    ctx.lineTo(pts[3].x, pts[3].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[2].x, pts[2].y + pts[2].scale * 2);
    ctx.lineTo(pts[4].x, pts[4].y + pts[4].scale * 2);
    ctx.closePath();
    ctx.fill();
    // Warm door light spilling onto the snow.
    const door = this.projectPoint(bx, by + 6, bz - 15.5);
    if (door) {
      ctx.fillStyle = `rgba(255,205,110,${0.55 + (1 - state.light) * 0.4})`;
      const w = door.scale * 15;
      const h = door.scale * 11;
      ctx.fillRect(door.x - w / 2, door.y - h / 2, w, h);
    }
  }

  drawLighthouse(state) {
    const { ctx } = this;
    const lx = RUNWAY.x - 150;
    const lz = RUNWAY.z + 330;
    const base = this.projectPoint(lx, 4, lz);
    const top = this.projectPoint(lx, 44, lz);
    if (!base || !top || base.depth > 3400) return;
    const w = clamp(base.scale * 5, 2, 26);
    for (let i = 0; i < 4; i += 1) {
      const y1 = lerp(base.y, top.y, i / 4);
      const y2 = lerp(base.y, top.y, (i + 1) / 4);
      ctx.fillStyle = i % 2 === 0 ? shade('#d64545', state.light) : shade('#f4f6f8', state.light);
      ctx.fillRect(base.x - w / 2, y2, w, y1 - y2);
    }
    // Rotating beam sweeping the fjord.
    const beamAngle = state.time * 0.7;
    const beamLen = 240 * clamp(base.scale, 0.2, 1.4);
    const grad = ctx.createLinearGradient(top.x, top.y, top.x + Math.cos(beamAngle) * beamLen, top.y + Math.sin(beamAngle) * beamLen * 0.25);
    grad.addColorStop(0, `rgba(255,240,190,${0.5 * (1 - state.light * 0.6)})`);
    grad.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + Math.cos(beamAngle) * beamLen, top.y + Math.sin(beamAngle) * beamLen * 0.25 - 14);
    ctx.lineTo(top.x + Math.cos(beamAngle) * beamLen, top.y + Math.sin(beamAngle) * beamLen * 0.25 + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(top.x, top.y, clamp(base.scale * 2.4, 2, 9), 0, Math.PI * 2);
    ctx.fill();
  }

  // Cabins with lit windows and spruce trees, far ones first.
  drawSettlements(state) {
    const plane = state.plane;
    const items = [];
    for (const cabin of cabinsNear(plane.x, plane.z, 1500)) {
      items.push({ kind: 'cabin', ...cabin });
    }
    for (const tree of treesNear(plane.x, plane.z, 1250)) {
      items.push({ kind: 'tree', ...tree });
    }
    const projected = [];
    for (const item of items) {
      const p = this.projectPoint(item.x, item.y, item.z);
      if (p && p.depth < 1900 && p.x > -80 && p.x < this.width + 80) {
        projected.push({ item, p });
      }
    }
    projected.sort((a, b) => b.p.depth - a.p.depth);
    for (const { item, p } of projected) {
      if (item.kind === 'tree') this.drawTree(p, item, state);
      else this.drawCabin(p, item, state);
    }
  }

  drawTree(p, tree, state) {
    const { ctx } = this;
    const h = tree.size * p.scale;
    if (h < 3) return;
    const w = h * 0.42;
    ctx.fillStyle = shade('#1d4638', state.light);
    for (let layer = 0; layer < 3; layer += 1) {
      const ly = p.y - (h * layer) / 3;
      const lw = w * (1 - layer * 0.26);
      ctx.beginPath();
      ctx.moveTo(p.x - lw / 2, ly);
      ctx.lineTo(p.x + lw / 2, ly);
      ctx.lineTo(p.x, ly - h * 0.48);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(240,248,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.14, p.y - h * 0.86);
    ctx.lineTo(p.x + w * 0.14, p.y - h * 0.86);
    ctx.lineTo(p.x, p.y - h * 1.14);
    ctx.closePath();
    ctx.fill();
  }

  drawCabin(p, cabin, state) {
    const { ctx } = this;
    const w = clamp(p.scale * 13, 3, 90);
    const h = w * 0.62;
    if (w < 4) return;
    ctx.fillStyle = shade('#6e4630', state.light);
    ctx.fillRect(p.x - w / 2, p.y - h, w, h);
    ctx.fillStyle = shade('#eef4fa', state.light);
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.62, p.y - h);
    ctx.lineTo(p.x + w * 0.62, p.y - h);
    ctx.lineTo(p.x, p.y - h * 1.62);
    ctx.closePath();
    ctx.fill();
    // Two amber windows — somebody is home, waiting for the mail.
    const lit = 0.45 + (1 - state.light) * 0.55;
    ctx.fillStyle = `rgba(255,196,92,${lit})`;
    ctx.fillRect(p.x - w * 0.32, p.y - h * 0.72, w * 0.2, h * 0.34);
    ctx.fillRect(p.x + w * 0.13, p.y - h * 0.72, w * 0.2, h * 0.34);
    void cabin;
  }

  // Mail rings: gold for the next target, teal beyond, faint once passed.
  drawRings(state) {
    const { ctx } = this;
    const ordered = [...state.rings].sort((a, b) => {
      const da = Math.hypot(a.x - state.plane.x, a.z - state.plane.z);
      const db = Math.hypot(b.x - state.plane.x, b.z - state.plane.z);
      return db - da;
    });
    for (const ring of ordered) {
      const p = this.projectPoint(ring.x, ring.y, ring.z);
      if (!p || p.depth > 4600) continue;
      const radius = WORLD.ringRadius * p.scale;
      if (radius < 3) continue;
      const isNext = ring.index === state.nextRing && !ring.passed;
      // Light pillar so the next ring can be found from far away.
      if (isNext) {
        const top = this.projectPoint(ring.x, ring.y + 260, ring.z);
        const bottom = this.projectPoint(ring.x, Math.max(0, ring.y - 190), ring.z);
        if (top && bottom) {
          const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
          grad.addColorStop(0, 'rgba(244,185,66,0)');
          grad.addColorStop(0.5, `rgba(244,185,66,${0.16 + 0.08 * Math.sin(state.time * 3)})`);
          grad.addColorStop(1, 'rgba(244,185,66,0)');
          ctx.fillStyle = grad;
          const w = clamp(radius * 0.5, 3, 60);
          ctx.fillRect(p.x - w / 2, top.y, w, bottom.y - top.y);
        }
      }
      const colour = ring.passed ? 'rgba(150,180,200,0.35)' : isNext ? PALETTE.brass : PALETTE.teal;
      ctx.save();
      ctx.shadowColor = colour;
      ctx.shadowBlur = isNext ? 26 : 12;
      ctx.strokeStyle = colour;
      ctx.lineWidth = clamp(radius * 0.09, 2, 15);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = ring.passed ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.85)';
      ctx.lineWidth = clamp(radius * 0.028, 1, 5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 0.93, 0, Math.PI * 2);
      ctx.stroke();
      // Chevrons marching around the rim point the way through.
      if (!ring.passed && radius > 26) {
        ctx.fillStyle = colour;
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2 + state.time * (isNext ? 0.9 : 0.3);
          const cxp = p.x + Math.cos(a) * radius;
          const cyp = p.y + Math.sin(a) * radius;
          const s = radius * 0.1;
          ctx.save();
          ctx.translate(cxp, cyp);
          ctx.rotate(a + Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(-s, -s * 0.6);
          ctx.lineTo(s, -s * 0.6);
          ctx.lineTo(0, s);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
      if (!ring.passed && radius > 18) {
        ctx.fillStyle = 'rgba(8,26,40,0.72)';
        ctx.beginPath();
        ctx.arc(p.x, p.y - radius - 16, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(ring.index + 1), p.x, p.y - radius - 15);
      }
    }
  }

  updatePuffs(state, dt) {
    const plane = state.plane;
    if (plane.throttle > 0.25 && Math.random() < 0.3) {
      this.puffs.push({
        x: plane.x - Math.sin(plane.heading) * 6,
        y: plane.y + 0.6,
        z: plane.z - Math.cos(plane.heading) * 6,
        age: 0,
        size: 0.55 + plane.throttle * 0.6,
      });
    }
    this.puffs = this.puffs.filter((puff) => (puff.age += dt) < 1.15);
    const { ctx } = this;
    for (const puff of this.puffs) {
      const p = this.projectPoint(puff.x, puff.y + puff.age * 2.4, puff.z);
      if (!p) continue;
      const r = puff.size * (1 + puff.age * 2.2) * p.scale;
      ctx.fillStyle = `rgba(226,236,244,${0.1 * (1 - puff.age / 1.15)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, r), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The post plane herself: red high-wing floatplane, seen from astern.
  drawPlane(state) {
    const { ctx } = this;
    const plane = state.plane;
    const p = this.projectPoint(plane.x, plane.y, plane.z);
    if (!p) return;
    const unit = p.scale; // pixels per metre at the aircraft
    const span = 11.4 * unit;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(plane.bank * 0.42);
    const bodyW = 1.9 * unit;
    const bodyH = 3.4 * unit;

    // Propeller blur disc peeking over the nose.
    const propR = 1.55 * unit;
    const propGrad = ctx.createRadialGradient(0, -bodyH * 0.52, 2, 0, -bodyH * 0.52, propR);
    propGrad.addColorStop(0, 'rgba(30,36,44,0.05)');
    propGrad.addColorStop(0.82, 'rgba(30,36,44,0.16)');
    propGrad.addColorStop(0.97, 'rgba(30,36,44,0.34)');
    propGrad.addColorStop(1, 'rgba(30,36,44,0)');
    ctx.fillStyle = propGrad;
    ctx.beginPath();
    ctx.arc(0, -bodyH * 0.52, propR, 0, Math.PI * 2);
    ctx.fill();
    if (plane.throttle > 0.03) {
      ctx.strokeStyle = 'rgba(40,46,56,0.4)';
      ctx.lineWidth = Math.max(1.5, unit * 0.16);
      const blade = state.time * (14 + plane.throttle * 46);
      for (let i = 0; i < 3; i += 1) {
        const a = blade + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, -bodyH * 0.52);
        ctx.lineTo(Math.cos(a) * propR * 0.96, -bodyH * 0.52 + Math.sin(a) * propR * 0.96);
        ctx.stroke();
      }
    }

    // Main wing with cream tips and a brass leading edge.
    const wingY = -bodyH * 0.34;
    const wingGrad = ctx.createLinearGradient(-span / 2, 0, span / 2, 0);
    wingGrad.addColorStop(0, '#a52a2a');
    wingGrad.addColorStop(0.5, '#d63c32');
    wingGrad.addColorStop(1, '#a52a2a');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-span / 2, wingY + unit * 0.34);
    ctx.quadraticCurveTo(-span * 0.28, wingY - unit * 0.5, -bodyW * 0.4, wingY - unit * 0.42);
    ctx.lineTo(bodyW * 0.4, wingY - unit * 0.42);
    ctx.quadraticCurveTo(span * 0.28, wingY - unit * 0.5, span / 2, wingY + unit * 0.34);
    ctx.quadraticCurveTo(span * 0.3, wingY + unit * 0.62, bodyW * 0.45, wingY + unit * 0.55);
    ctx.lineTo(-bodyW * 0.45, wingY + unit * 0.55);
    ctx.quadraticCurveTo(-span * 0.3, wingY + unit * 0.62, -span / 2, wingY + unit * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.cream;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * span * 0.455, wingY + unit * 0.18, span * 0.045, unit * 0.34, side * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wing struts down to the floats.
    ctx.strokeStyle = 'rgba(70,30,28,0.85)';
    ctx.lineWidth = Math.max(1.2, unit * 0.13);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * span * 0.3, wingY + unit * 0.5);
      ctx.lineTo(side * bodyW * 0.85, bodyH * 0.62);
      ctx.stroke();
    }

    // Fuselage: rounded body, cream cheatline, lit cabin windows.
    const bodyGrad = ctx.createLinearGradient(-bodyW, 0, bodyW, 0);
    bodyGrad.addColorStop(0, '#8f2424');
    bodyGrad.addColorStop(0.5, '#e0493c');
    bodyGrad.addColorStop(1, '#8f2424');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyW * 0.62, bodyH * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.cream;
    ctx.beginPath();
    ctx.ellipse(0, bodyH * 0.16, bodyW * 0.63, bodyH * 0.13, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = `rgba(255,214,130,${0.75 + (1 - state.light) * 0.25})`;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * bodyW * 0.34, -bodyH * 0.3, bodyW * 0.17, bodyH * 0.11, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    // Instrument glow spilling from the cockpit.
    const cockpitGlow = ctx.createRadialGradient(0, -bodyH * 0.34, 2, 0, -bodyH * 0.34, bodyW * 1.15);
    cockpitGlow.addColorStop(0, `rgba(140,255,210,${0.22 + (1 - state.light) * 0.3})`);
    cockpitGlow.addColorStop(1, 'rgba(140,255,210,0)');
    ctx.fillStyle = cockpitGlow;
    ctx.beginPath();
    ctx.arc(0, -bodyH * 0.34, bodyW * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Tailplane and fin with the post horn roundel.
    ctx.fillStyle = '#b03030';
    ctx.beginPath();
    ctx.ellipse(0, bodyH * 0.52, span * 0.21, unit * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d63c32';
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.14, bodyH * 0.58);
    ctx.quadraticCurveTo(0, -bodyH * 0.05, bodyW * 0.3, bodyH * 0.1);
    ctx.lineTo(bodyW * 0.2, bodyH * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.arc(bodyW * 0.05, bodyH * 0.3, unit * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a1f1f';
    ctx.font = `bold ${Math.max(9, unit * 0.5)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✉', bodyW * 0.05, bodyH * 0.31);

    // Twin floats with brass tips.
    for (const side of [-1, 1]) {
      const fx = side * bodyW * 0.92;
      const fy = bodyH * 0.78;
      ctx.strokeStyle = 'rgba(60,44,40,0.9)';
      ctx.lineWidth = Math.max(1.2, unit * 0.14);
      ctx.beginPath();
      ctx.moveTo(side * bodyW * 0.3, bodyH * 0.3);
      ctx.lineTo(fx, fy - unit * 0.3);
      ctx.stroke();
      const floatGrad = ctx.createLinearGradient(fx - unit, 0, fx + unit, 0);
      floatGrad.addColorStop(0, '#7c5a36');
      floatGrad.addColorStop(0.5, '#c99a5b');
      floatGrad.addColorStop(1, '#7c5a36');
      ctx.fillStyle = floatGrad;
      ctx.beginPath();
      ctx.ellipse(fx, fy, unit * 0.52, unit * 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.brass;
      ctx.beginPath();
      ctx.ellipse(fx, fy - unit * 1.28, unit * 0.4, unit * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Navigation lights: red port, green starboard, strobing tail.
    const blink = Math.sin(state.time * 5.2) > 0.55;
    const lights = [
      { x: -span / 2, y: wingY + unit * 0.3, colour: '#ff4444', on: true },
      { x: span / 2, y: wingY + unit * 0.3, colour: '#44ff77', on: true },
      { x: 0, y: bodyH * 0.62, colour: '#ffffff', on: blink },
    ];
    for (const lamp of lights) {
      if (!lamp.on) continue;
      const halo = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, unit * 1.5);
      halo.addColorStop(0, lamp.colour);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, unit * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Falling snow plus speed streaks when the air rushes past.
  drawSnow(state, dt) {
    const { ctx } = this;
    const amount = state.snowfall;
    if (amount > 0.02) {
      const count = Math.floor(this.snowflakes.length * amount);
      ctx.fillStyle = 'rgba(248,252,255,0.88)';
      for (let i = 0; i < count; i += 1) {
        const flake = this.snowflakes[i];
        flake.y += dt * (46 + flake.size * 26);
        flake.x += dt * (state.wind * 7 + Math.sin(state.time * 1.6 + flake.drift) * 22);
        if (flake.y > this.height + 6) {
          flake.y = -6;
          flake.x = Math.random() * this.width;
        }
        if (flake.x > this.width + 6) flake.x = -6;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (state.plane.speed > 38 && state.plane.airborne) {
      ctx.strokeStyle = `rgba(230,245,255,${clamp((state.plane.speed - 38) / 90, 0, 0.4)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i += 1) {
        const a = hash2(i, Math.floor(state.time * 9), 3) * Math.PI * 2;
        const r1 = 300 + hash2(i, 5, 3) * 260;
        const x1 = 640 + Math.cos(a) * r1;
        const y1 = 360 + Math.sin(a) * r1 * 0.62;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + Math.cos(a) * 54, y1 + Math.sin(a) * 34);
        ctx.stroke();
      }
    }
  }
}
