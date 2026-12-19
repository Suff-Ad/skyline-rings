// Painting the valley: a painter's-algorithm scene renderer.
//
// The world is drawn back to front in fixed strata — sky, ridge
// lines, the patchwork ground, river and road ribbons, the runway,
// then one depth-sorted pass over every prop (trees, buildings,
// rings, traffic, particles) — finishing with the player's own
// aircraft. A single perspective camera serves both views: chase
// sits behind and above the plane, cockpit sits in the seat and
// rolls harder with the airframe. All motion derives from sim.time
// and seeded hashes, so a frozen frame is a pure function of the
// sim state.

import { FIELD_COLOURS, WORLD } from './config.js';
import { clamp, hashCell, lerp, noise1 } from './random.js';
import {
  RIVER_WIDTH, ROAD_WIDTH, TOUCHDOWN_Z,
  groundHeightAt, riverXAt, roadXAt, trafficPosition,
} from './terrain.js';
import { drawChasePlane, drawCockpit, drawTrafficPlane } from './plane.js';

const W = 1280;
const H = 720;
const FOCAL = 1050;
const CELL = 100;

// --- colour helpers ---------------------------------------------------

const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    rgbCache.set(hex, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }
  return rgbCache.get(hex);
}

function mix(hexA, hexB, t) {
  const a = rgb(hexA);
  const b = rgb(hexB);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, '0')}`;
}

function shade(hex, f) {
  const [r, g, b] = rgb(hex);
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

// --- camera -----------------------------------------------------------

function makeCamera(sim, view) {
  const sinH = Math.sin(sim.heading);
  const cosH = Math.cos(sim.heading);
  const chase = view !== 'cockpit';
  const titleCam = view === 'title';
  const back = titleCam ? 58 : chase ? 23 : 0;
  const cam = {
    x: sim.x - sinH * back,
    z: sim.z - cosH * back,
    alt: sim.alt + (titleCam ? 5 : chase ? 5.2 : 1.6),
    sinH,
    cosH,
    horizonY: H * 0.44 + Math.tan(sim.pitch * 0.5) * FOCAL,
    roll: sim.roll * (titleCam ? 0.3 : chase ? 0.34 : 0.9),
    chase,
  };
  cam.project = (x, z, alt) => {
    const dx = x - cam.x;
    const dz = z - cam.z;
    const f = dx * sinH + dz * cosH;
    if (f < 1.5) return null;
    const r = dx * cosH - dz * sinH;
    return {
      x: W / 2 + (r / f) * FOCAL,
      y: cam.horizonY - ((alt - cam.alt) / f) * FOCAL,
      f,
      scale: FOCAL / f,
    };
  };
  // Camera-space triple for clipping ground polygons at the near plane.
  cam.space = (x, z, alt) => {
    const dx = x - cam.x;
    const dz = z - cam.z;
    return {
      r: dx * cosH - dz * sinH,
      v: alt - cam.alt,
      f: dx * sinH + dz * cosH,
    };
  };
  return cam;
}

function projectSpace(cam, p) {
  return {
    x: W / 2 + (p.r / p.f) * FOCAL,
    y: cam.horizonY - (p.v / p.f) * FOCAL,
    f: p.f,
    scale: FOCAL / p.f,
  };
}

/** Clip a camera-space polygon to f >= 3 and fill it. */
function fillClipped(ctx, cam, pts, fill) {
  const NEAR = 3;
  let poly = pts;
  const clipped = [];
  for (let i = 0; i < poly.length; i += 1) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = cur.f >= NEAR;
    const prevIn = prev.f >= NEAR;
    if (curIn !== prevIn) {
      const t = (NEAR - prev.f) / (cur.f - prev.f);
      clipped.push({
        r: lerp(prev.r, cur.r, t),
        v: lerp(prev.v, cur.v, t),
        f: NEAR,
      });
    }
    if (curIn) clipped.push(cur);
  }
  poly = clipped;
  if (poly.length < 3) return false;
  ctx.beginPath();
  poly.forEach((p, i) => {
    const s = projectSpace(cam, p);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

function quadWorld(ctx, cam, corners, fill) {
  return fillClipped(ctx, cam, corners.map(([x, z, a]) => cam.space(x, z, a)), fill);
}

// --- sky, sun, ridges -------------------------------------------------

function drawSky(ctx, sim, cam) {
  const sky = sim.mission.sky;
  const grad = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 30);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(0.55, sky.mid);
  grad.addColorStop(1, sky.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Sun parked east-north-east; its warmth grows on the last mission.
  const rel = wrapAngle(0.5 - sim.heading);
  const sunX = W / 2 + Math.tan(clamp(rel, -1.2, 1.2)) * FOCAL;
  const sunY = cam.horizonY - 205 - sky.warm * 30;
  if (Math.abs(rel) < 1.25) {
    const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 390);
    glow.addColorStop(0, sky.sun);
    glow.addColorStop(0.25, 'rgba(255, 240, 190, 0.42)');
    glow.addColorStop(1, 'rgba(255, 240, 190, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 390, sunY - 390, 780, 780);
    ctx.beginPath();
    ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
    ctx.fillStyle = sky.sun;
    ctx.fill();
    // Warm wash bleeding across the sky toward the sun.
    const wash = ctx.createLinearGradient(sunX, sunY, W / 2, cam.horizonY);
    wash.addColorStop(0, `rgba(255, 190, 110, ${0.22 + sky.warm * 0.25})`);
    wash.addColorStop(1, 'rgba(255, 190, 110, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, cam.horizonY + 10);
    // Flare ghosts strung along the sun-to-centre line.
    for (const [t, r, a] of [[0.32, 16, 0.1], [0.58, 26, 0.07], [0.82, 11, 0.12]]) {
      ctx.beginPath();
      ctx.arc(lerp(sunX, W / 2, t), lerp(sunY, H * 0.52, t), r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(190, 230, 255, ${a})`;
      ctx.fill();
    }
  }

  // Cirrus streaks drifting with the heading.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  for (let k = 0; k < 5; k += 1) {
    const y = 42 + k * 34 + hashCell(k, 17) * 16;
    const x = ((hashCell(k, 23) * 1500 - sim.heading * 260) % 1500 + 1500) % 1500 - 110;
    ctx.beginPath();
    ctx.ellipse(x, y, 150 + hashCell(k, 29) * 120, 5 + hashCell(k, 31) * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Three faceted ridge layers with snow on the high facets.
  const layers = [
    { amp: 120, base: '#93a9c9', snow: 0.9, seed: 300 },
    { amp: 92, base: '#74906e', snow: 0.94, seed: 317 },
    { amp: 64, base: '#5d7d52', snow: 1.05, seed: 331 },
  ];
  layers.forEach((layer, li) => {
    const step = 26;
    const ridge = [];
    for (let x = -step; x <= W + step; x += step) {
      const bearing = sim.heading + (x - W / 2) / FOCAL;
      const hgt = noise1(bearing * 2.1 + li * 7.3, layer.seed) * layer.amp
        + noise1(bearing * 6.3, layer.seed + 4) * layer.amp * 0.34;
      ridge.push([x, cam.horizonY - hgt - (2 - li) * 7, hgt]);
    }
    for (let i = 0; i < ridge.length - 1; i += 1) {
      const [x0, y0] = ridge[i];
      const [x1, y1] = ridge[i + 1];
      const tone = 0.86 + hashCell(i, layer.seed) * 0.26;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1, cam.horizonY + 6);
      ctx.lineTo(x0, cam.horizonY + 6);
      ctx.closePath();
      ctx.fillStyle = shade(mix(layer.base, '#c98d5a', sky.warm * 0.4), tone);
      ctx.fill();
      const isPeak = i > 0 && ridge[i][2] >= ridge[i - 1][2] && ridge[i][2] >= ridge[i + 1][2];
      if (isPeak && ridge[i][2] > layer.amp * layer.snow) {
        ctx.beginPath();
        ctx.moveTo(x0 - 7, y0 + 8);
        ctx.lineTo(x0, y0);
        ctx.lineTo(x0 + 7, y0 + 8);
        ctx.lineTo(x0 + 2.5, y0 + 5);
        ctx.lineTo(x0 - 2.5, y0 + 6.5);
        ctx.closePath();
        ctx.fillStyle = 'rgba(250, 252, 255, 0.92)';
        ctx.fill();
      }
    }
  });

  // Horizon haze softening the join.
  const haze = ctx.createLinearGradient(0, cam.horizonY - 46, 0, cam.horizonY + 30);
  haze.addColorStop(0, 'rgba(255, 255, 255, 0)');
  haze.addColorStop(1, `rgba(255, 246, 225, ${0.3 + sky.warm * 0.25})`);
  ctx.fillStyle = haze;
  ctx.fillRect(0, cam.horizonY - 46, W, 76);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// --- ground patchwork ---------------------------------------------------

function cellColour(ix, iz, avgH) {
  const pick = Math.floor(hashCell(ix, iz) * FIELD_COLOURS.length);
  let colour = FIELD_COLOURS[pick];
  const jitter = 0.9 + hashCell(ix * 7 + 1, iz * 3 + 2) * 0.2;
  colour = shade(colour, jitter);
  if (avgH > 3) {
    const t = clamp(avgH / 70, 0, 1);
    colour = mix('#6d8f57', '#8a7a63', t);
    colour = shade(colour, jitter);
  }
  return { colour, pick };
}

function drawGround(ctx, sim, cam) {
  const cxCell = Math.floor(cam.x / CELL);
  const czCell = Math.floor(cam.z / CELL);
  const cells = [];
  for (let ix = cxCell - 36; ix <= cxCell + 36; ix += 1) {
    for (let iz = czCell - 8; iz <= czCell + 74; iz += 1) {
      const mx = ix * CELL + CELL / 2;
      const mz = iz * CELL + CELL / 2;
      const mid = cam.space(mx, mz, 0);
      if (mid.f < -160 || mid.f > WORLD.viewDistance) continue;
      if (Math.abs(mid.r) > mid.f * 0.92 + 320) continue;
      cells.push({ ix, iz, f: mid.f });
    }
  }
  cells.sort((a, b) => b.f - a.f);

  for (const cell of cells) {
    const { ix, iz } = cell;
    const x0 = ix * CELL;
    const z0 = iz * CELL;
    const corners = [
      [x0, z0], [x0 + CELL, z0], [x0 + CELL, z0 + CELL], [x0, z0 + CELL],
    ].map(([x, z]) => [x, z, groundHeightAt(x, z)]);
    const avgH = corners.reduce((sum, c) => sum + c[2], 0) / 4;
    const { colour, pick } = cellColour(ix, iz, avgH);
    if (!quadWorld(ctx, cam, corners, colour)) continue;

    // Distance fog toward the horizon colour.
    const fog = clamp((cell.f - 2400) / 4600, 0, 1) * 0.55;
    if (fog > 0.02) {
      ctx.globalAlpha = fog;
      quadWorld(ctx, cam, corners, sim.mission.sky.horizon);
      ctx.globalAlpha = 1;
    }

    if (cell.f > 1500 || avgH > 6) continue;
    const midP = cam.project(x0 + CELL / 2, z0 + CELL / 2, avgH);
    if (!midP) continue;

    // A pond glinting in some fields.
    if (hashCell(ix * 3 + 1, iz * 5 + 2) < 0.07) {
      const px = x0 + 26 + hashCell(ix, iz * 9) * 48;
      const pz = z0 + 26 + hashCell(ix * 9, iz) * 48;
      const pp = cam.project(px, pz, avgH);
      if (pp) {
        ctx.beginPath();
        ctx.ellipse(pp.x, pp.y, 17 * pp.scale, 7 * pp.scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(126, 200, 232, 0.88)';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(pp.x - 5 * pp.scale, pp.y - 1.5 * pp.scale, 5 * pp.scale, 1.8 * pp.scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fill();
      }
    }

    // Crop rows across the ploughed browns.
    if (pick === 7 || pick === 11) {
      ctx.strokeStyle = 'rgba(70, 48, 26, 0.35)';
      ctx.lineWidth = Math.max(1, midP.scale * 0.7);
      for (let row = 1; row <= 4; row += 1) {
        const rz = z0 + row * 20;
        const a = cam.project(x0 + 4, rz, avgH);
        const b = cam.project(x0 + CELL - 4, rz, avgH);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // A broken hedgerow along the south edge of some fields.
    if (hashCell(ix * 5 + 3, iz * 7 + 4) < 0.42) {
      ctx.strokeStyle = 'rgba(46, 84, 38, 0.8)';
      ctx.lineWidth = Math.max(1.2, midP.scale * 1.1);
      ctx.setLineDash([Math.max(3, midP.scale * 5), Math.max(2, midP.scale * 3)]);
      const a = cam.project(x0 + 2, z0 + 2, avgH);
      const b = cam.project(x0 + CELL - 2, z0 + 2, avgH);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Grass speckle when skimming low, denser in the near field.
    if (cell.f < 750) {
      const tufts = cell.f < 320 ? 12 : 5;
      for (let k = 0; k < tufts; k += 1) {
        const sx = x0 + hashCell(ix * 31 + k, iz * 17) * CELL;
        const sz = z0 + hashCell(ix * 13, iz * 29 + k) * CELL;
        const sp = cam.project(sx, sz, avgH);
        if (!sp) continue;
        ctx.fillStyle = k % 2 ? 'rgba(255, 255, 230, 0.4)' : 'rgba(30, 70, 26, 0.4)';
        const tw = Math.max(1.4, sp.scale * 0.9);
        ctx.fillRect(sp.x, sp.y, tw, tw * 1.7);
      }
    }
  }
}

// --- ribbons: river, road, runway --------------------------------------

function drawRibbon(ctx, cam, centreAt, width, zFrom, zTo, step, fill) {
  const samples = [];
  for (let z = zFrom; z <= zTo; z += step) samples.push(z);
  for (let i = samples.length - 2; i >= 0; i -= 1) {
    const zA = samples[i];
    const zB = samples[i + 1];
    const a = centreAt(zA);
    const b = centreAt(zB);
    const mid = cam.space((a + b) / 2, (zA + zB) / 2, 0);
    if (mid.f < -80 || mid.f > WORLD.viewDistance) continue;
    quadWorld(ctx, cam, [
      [a - width / 2, zA, 0.15], [a + width / 2, zA, 0.15],
      [b + width / 2, zB, 0.15], [b - width / 2, zB, 0.15],
    ], fill);
  }
}

function drawRiver(ctx, sim, cam) {
  const zFrom = Math.floor((cam.z - 300) / 60) * 60;
  const zTo = cam.z + 7200;
  drawRibbon(ctx, cam, riverXAt, RIVER_WIDTH, zFrom, zTo, 60, '#4aa3d8');
  drawRibbon(ctx, cam, riverXAt, RIVER_WIDTH * 0.55, zFrom, zTo, 60, '#63b6e4');
  // Sun sparkle dancing on the surface.
  for (let z = zFrom; z <= zTo; z += 60) {
    const idx = Math.round(z / 60);
    if (hashCell(idx, 991) > 0.55) continue;
    const x = riverXAt(z) + (hashCell(idx, 997) - 0.5) * RIVER_WIDTH * 0.6;
    const p = cam.project(x, z, 0.3);
    if (!p || p.f > 3200) continue;
    const twinkle = 0.3 + 0.3 * Math.sin(sim.time * 2.7 + idx * 1.3);
    ctx.fillStyle = `rgba(255, 255, 255, ${twinkle})`;
    ctx.fillRect(p.x - 3 * p.scale, p.y, 6 * p.scale, Math.max(1, p.scale * 0.5));
  }
}

const CARS = [
  { lane: 6, speed: 17, off: 900, colour: '#d84f35' },
  { lane: -6, speed: -14, off: 2700, colour: '#e8e4da' },
  { lane: 6, speed: 20, off: 4500, colour: '#2f6fd0' },
];

function drawRoad(ctx, sim, cam) {
  const zFrom = Math.floor((cam.z - 300) / 80) * 80;
  const zTo = cam.z + 7200;
  drawRibbon(ctx, cam, roadXAt, ROAD_WIDTH, zFrom, zTo, 80, '#4b4f55');
  // Centre dashes.
  for (let z = zFrom; z <= zTo; z += 80) {
    if (Math.round(z / 80) % 2) continue;
    const a = roadXAt(z);
    const b = roadXAt(z + 34);
    quadWorld(ctx, cam, [
      [a - 0.5, z, 0.25], [a + 0.5, z, 0.25], [b + 0.5, z + 34, 0.25], [b - 0.5, z + 34, 0.25],
    ], 'rgba(240, 240, 220, 0.75)');
  }
  // Three cars with their headlights on.
  for (const car of CARS) {
    const span = 7600;
    const z = (((car.off + sim.time * car.speed) % span) + span) % span - 200;
    const x = roadXAt(z) + car.lane;
    const p = cam.project(x, z, 0.6);
    if (!p || p.f > 3400) continue;
    const wpx = 4.6 * p.scale;
    const hpx = 2.1 * p.scale;
    const dir = car.speed > 0 ? 1 : -1;
    ctx.fillStyle = 'rgba(255, 244, 190, 0.2)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + dir * hpx * 1.6, wpx * 0.8, hpx * 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car.colour;
    ctx.fillRect(p.x - wpx / 2, p.y - hpx / 2, wpx, hpx);
    ctx.fillStyle = 'rgba(20, 30, 40, 0.75)';
    ctx.fillRect(p.x - wpx * 0.3, p.y - hpx * 0.3, wpx * 0.6, hpx * 0.45);
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(p.x - wpx * 0.42, p.y + dir * hpx * 0.42, wpx * 0.16, Math.max(1, hpx * 0.14));
    ctx.fillRect(p.x + wpx * 0.26, p.y + dir * hpx * 0.42, wpx * 0.16, Math.max(1, hpx * 0.14));
  }
}

function drawRunway(ctx, sim, cam) {
  const r = WORLD.runway;
  const x0 = r.x - r.width / 2;
  const x1 = r.x + r.width / 2;
  const z0 = r.z;
  const z1 = r.z + r.length;
  quadWorld(ctx, cam, [[x0, z0, 0.2], [x1, z0, 0.2], [x1, z1, 0.2], [x0, z1, 0.2]], '#3d4148');

  const stripe = (xa, za, xb, zb, fill) => quadWorld(ctx, cam, [
    [xa, za, 0.3], [xb, za, 0.3], [xb, zb, 0.3], [xa, zb, 0.3],
  ], fill);

  // Edge lines and threshold piano keys.
  stripe(x0 + 0.6, z0, x0 + 1.6, z1, 'rgba(245, 245, 240, 0.85)');
  stripe(x1 - 1.6, z0, x1 - 0.6, z1, 'rgba(245, 245, 240, 0.85)');
  for (let k = 0; k < 6; k += 1) {
    const bx = x0 + 3 + k * ((r.width - 6) / 6);
    stripe(bx, z0 + 4, bx + 3.4, z0 + 26, 'rgba(245, 245, 240, 0.92)');
  }
  // Touchdown bars either side of the aiming point.
  stripe(r.x - 13, TOUCHDOWN_Z - 16, r.x - 5, TOUCHDOWN_Z + 16, 'rgba(245, 245, 240, 0.92)');
  stripe(r.x + 5, TOUCHDOWN_Z - 16, r.x + 13, TOUCHDOWN_Z + 16, 'rgba(245, 245, 240, 0.92)');
  // Centreline dashes.
  for (let z = z0 + 52; z < z1 - 20; z += 62) {
    stripe(r.x - 0.55, z, r.x + 0.55, z + 30, 'rgba(245, 245, 240, 0.8)');
  }

  // The big 36, readable on approach.
  const numP = cam.project(r.x, z0 + 36, 0.3);
  const numQ = cam.project(r.x, z0 + 70, 0.3);
  if (numP && numQ && numP.f < 2600) {
    const angle = Math.atan2(numQ.y - numP.y, numQ.x - numP.x);
    ctx.save();
    ctx.translate(numP.x, numP.y);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(1, 0.5);
    ctx.font = `bold ${clamp(13.5 * numP.scale, 5, 110)}px "Trebuchet MS", sans-serif`;
    ctx.fillStyle = 'rgba(245, 245, 240, 0.95)';
    ctx.textAlign = 'center';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }

  // PAPI: four boxes beside the touchdown point, glidepath-true.
  const dist = TOUCHDOWN_Z - sim.z;
  const ideal = Math.max(0, dist) * 0.0524;
  const diff = sim.alt - ideal;
  const whites = dist < -40 ? 2 : diff > 7 ? 4 : diff > 2.2 ? 3 : diff > -2.2 ? 2 : diff > -7 ? 1 : 0;
  for (let k = 0; k < 4; k += 1) {
    const px = x0 - 5 - k * 3.4;
    const p = cam.project(px, TOUCHDOWN_Z, 1.1);
    if (!p) continue;
    const s = clamp(2.2 * p.scale, 2, 30);
    const lit = k < whites ? '#ffffff' : '#ff3b30';
    ctx.fillStyle = lit === '#ffffff' ? 'rgba(255, 255, 255, 0.3)' : 'rgba(255, 59, 48, 0.3)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, s * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#20262c';
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    ctx.fillStyle = lit;
    ctx.fillRect(p.x - s * 0.32, p.y - s * 0.32, s * 0.64, s * 0.64);
  }
}

// --- airfield furniture -------------------------------------------------

function drawHangar(ctx, cam) {
  const r = WORLD.runway;
  const hx = r.x - 96;
  const hz = r.z + 190;
  const w = 42;
  const d = 30;
  const h = 13;
  const c = [
    cam.project(hx - w / 2, hz - d / 2, 0), cam.project(hx + w / 2, hz - d / 2, 0),
    cam.project(hx + w / 2, hz + d / 2, 0), cam.project(hx - w / 2, hz + d / 2, 0),
    cam.project(hx - w / 2, hz - d / 2, h), cam.project(hx + w / 2, hz - d / 2, h),
    cam.project(hx + w / 2, hz + d / 2, h), cam.project(hx - w / 2, hz + d / 2, h),
  ];
  if (c.some((p) => !p)) return;
  const face = (pts, fill) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  face([c[0], c[1], c[5], c[4]], '#7d8a93'); // south wall
  face([c[1], c[2], c[6], c[5]], '#67737c'); // east wall
  // Quonset roof: an arc of facets from eave to eave.
  const roofPts = [];
  for (let k = 0; k <= 6; k += 1) {
    const t = k / 6;
    const p = cam.project(hx - w / 2 + w * t, hz - d / 2, h + Math.sin(t * Math.PI) * 6);
    const q = cam.project(hx - w / 2 + w * t, hz + d / 2, h + Math.sin(t * Math.PI) * 6);
    if (p && q) roofPts.push([p, q]);
  }
  for (let k = 0; k < roofPts.length - 1; k += 1) {
    face([roofPts[k][0], roofPts[k + 1][0], roofPts[k + 1][1], roofPts[k][1]], k % 2 ? '#98a4ac' : '#8b979f');
  }
  // Door shadow on the south face.
  const doorA = cam.project(hx - 13, hz - d / 2 - 0.2, 0);
  const doorB = cam.project(hx + 13, hz - d / 2 - 0.2, 9);
  if (doorA && doorB) {
    ctx.fillStyle = 'rgba(24, 32, 38, 0.8)';
    ctx.fillRect(doorA.x, doorB.y, doorB.x - doorA.x, doorA.y - doorB.y);
  }
}

function drawWindsock(ctx, sim, cam) {
  const r = WORLD.runway;
  const px = r.x + 58;
  const pz = r.z + 128;
  const base = cam.project(px, pz, 0);
  const top = cam.project(px, pz, 9);
  if (!base || !top) return;
  ctx.strokeStyle = '#e8eef2';
  ctx.lineWidth = Math.max(1.4, top.scale * 0.35);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  // The sock streams downwind (eastward), fluttering on the gust.
  const flutter = Math.sin(sim.time * 3.1) * 0.12 + Math.sin(sim.time * 7.7) * 0.05;
  const len = 6.5 * top.scale;
  const ang = flutter - 0.06;
  const stripes = ['#ff7a2f', '#f5f2ea', '#ff7a2f', '#f5f2ea'];
  let sx = top.x;
  let sy = top.y;
  stripes.forEach((colour, k) => {
    const segLen = len * (0.3 - k * 0.045);
    const ex = sx + Math.cos(ang) * segLen;
    const ey = sy + Math.sin(ang) * segLen + k * 0.7 * top.scale;
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(1.4, top.scale * (1.5 - k * 0.28));
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    sx = ex;
    sy = ey;
  });
}

// --- prop painters (depth-sorted pass) -----------------------------------

function groundShadow(ctx, cam, x, z, radiusM, alpha) {
  const p = cam.project(x, z, groundHeightAt(x, z) + 0.2);
  if (!p) return;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, radiusM * p.scale, radiusM * p.scale * 0.36, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(18, 34, 20, ${alpha})`;
  ctx.fill();
}

function paintTree(ctx, cam, tree) {
  const gh = groundHeightAt(tree.x, tree.z);
  const base = cam.project(tree.x, tree.z, gh);
  if (!base) return;
  groundShadow(ctx, cam, tree.x + 3.5, tree.z - 2, 4.6 * tree.s, 0.2);
  const hPx = 9.5 * tree.s * base.scale;
  const wPx = 6.4 * tree.s * base.scale;
  ctx.fillStyle = '#5d4630';
  ctx.fillRect(base.x - wPx * 0.07, base.y - hPx * 0.3, wPx * 0.14, hPx * 0.3);
  if (tree.kind === 'pine') {
    const greens = ['#2e6b3c', '#35804a', '#3f9155'];
    for (let tier = 0; tier < 3; tier += 1) {
      const ty = base.y - hPx * (0.24 + tier * 0.26);
      const tw = wPx * (1 - tier * 0.24);
      ctx.beginPath();
      ctx.moveTo(base.x - tw / 2, ty);
      ctx.lineTo(base.x + tw / 2, ty);
      ctx.lineTo(base.x, ty - hPx * 0.34);
      ctx.closePath();
      ctx.fillStyle = greens[tier];
      ctx.fill();
    }
  } else {
    const tone = 0.85 + tree.tone * 0.3;
    const blobs = [[0, -0.62, 0.5], [-0.3, -0.48, 0.36], [0.3, -0.5, 0.38]];
    for (const [ox, oy, rr] of blobs) {
      ctx.beginPath();
      ctx.arc(base.x + ox * wPx, base.y + oy * hPx, rr * wPx, 0, Math.PI * 2);
      ctx.fillStyle = shade('#4c8a3f', tone);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(base.x - wPx * 0.16, base.y - hPx * 0.7, wPx * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 220, 0.18)';
    ctx.fill();
  }
}

function paintBuilding(ctx, cam, b) {
  const x0 = b.x - b.w / 2;
  const x1 = b.x + b.w / 2;
  const z0 = b.z - b.d / 2;
  const z1 = b.z + b.d / 2;
  const p = {
    sw: cam.project(x0, z0, 0), se: cam.project(x1, z0, 0),
    ne: cam.project(x1, z1, 0), nw: cam.project(x0, z1, 0),
    swT: cam.project(x0, z0, b.h), seT: cam.project(x1, z0, b.h),
    neT: cam.project(x1, z1, b.h), nwT: cam.project(x0, z1, b.h),
  };
  if (Object.values(p).some((v) => !v)) return;
  const face = (pts, fill) => {
    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  groundShadow(ctx, cam, b.x + 4, b.z - 3, Math.max(b.w, b.d) * 0.62, 0.16);
  if (cam.z < b.z) face([p.sw, p.se, p.seT, p.swT], shade(b.wall, 1.02));
  else face([p.ne, p.nw, p.nwT, p.neT], shade(b.wall, 0.88));
  if (cam.x < b.x) face([p.sw, p.nw, p.nwT, p.swT], shade(b.wall, 0.8));
  else face([p.se, p.ne, p.neT, p.seT], shade(b.wall, 0.94));
  face([p.swT, p.seT, p.neT, p.nwT], b.roof);
  // Lit windows on the south face when close.
  if (cam.z < b.z && p.sw.f < 950) {
    ctx.fillStyle = 'rgba(255, 230, 160, 0.75)';
    const cols = 3;
    const rows = Math.max(1, Math.floor(b.h / 7));
    for (let cxI = 0; cxI < cols; cxI += 1) {
      for (let ry = 0; ry < rows; ry += 1) {
        if (hashCell(Math.round(b.x) + cxI * 7, Math.round(b.z) + ry * 13) < 0.45) continue;
        const wx = lerp(p.sw.x, p.se.x, (cxI + 0.5) / cols);
        const wy = lerp(p.swT.y, p.sw.y, (ry + 0.5) / rows);
        const ws = Math.max(1.6, p.sw.scale * 1.6);
        ctx.fillRect(wx - ws / 2, wy - ws / 2, ws, ws * 1.2);
      }
    }
  }
}

function paintFarm(ctx, cam, farm) {
  const gh = groundHeightAt(farm.x, farm.z);
  const base = cam.project(farm.x, farm.z, gh);
  if (!base) return;
  const s = farm.scale * base.scale;
  groundShadow(ctx, cam, farm.x + 5, farm.z - 3, 15 * farm.scale, 0.15);
  // Barn: walls plus a gambrel-ish roof line.
  const bw = 17 * s;
  const bh = 8.5 * s;
  ctx.fillStyle = farm.barn;
  ctx.fillRect(base.x - bw / 2, base.y - bh, bw, bh);
  ctx.beginPath();
  ctx.moveTo(base.x - bw * 0.58, base.y - bh);
  ctx.lineTo(base.x - bw * 0.2, base.y - bh - 4.6 * s);
  ctx.lineTo(base.x + bw * 0.2, base.y - bh - 4.6 * s);
  ctx.lineTo(base.x + bw * 0.58, base.y - bh);
  ctx.closePath();
  ctx.fillStyle = '#6e5548';
  ctx.fill();
  ctx.fillStyle = 'rgba(240, 235, 220, 0.9)';
  ctx.fillRect(base.x - bw * 0.12, base.y - bh * 0.72, bw * 0.24, bh * 0.72);
  // Silo beside the barn.
  if (farm.silo) {
    const sx = base.x + bw * 0.72;
    ctx.fillStyle = '#c7ced4';
    ctx.fillRect(sx - 2.6 * s, base.y - 13 * s, 5.2 * s, 13 * s);
    ctx.beginPath();
    ctx.ellipse(sx, base.y - 13 * s, 2.6 * s, 1.6 * s, 0, Math.PI, 0);
    ctx.fillStyle = '#9aa4ac';
    ctx.fill();
  }
  // Hay bales scattered by the farm's own seed.
  for (let k = 0; k < farm.bales; k += 1) {
    const bx = farm.x + (hashCell(farm.baleSeed, k * 3 + 1) - 0.5) * 90;
    const bz = farm.z + (hashCell(farm.baleSeed, k * 5 + 2) - 0.5) * 70;
    const bp = cam.project(bx, bz, gh);
    if (!bp) continue;
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y - 1.1 * bp.scale, 1.7 * bp.scale, 1.15 * bp.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#dcb45e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 110, 40, 0.6)';
    ctx.lineWidth = Math.max(1, bp.scale * 0.3);
    ctx.stroke();
  }
}

function paintTurbine(ctx, sim, cam, t) {
  const gh = groundHeightAt(t.x, t.z);
  const base = cam.project(t.x, t.z, gh);
  const hub = cam.project(t.x, t.z, gh + t.h);
  if (!base || !hub) return;
  ctx.strokeStyle = '#eef2f4';
  ctx.lineWidth = Math.max(1.4, hub.scale * 0.8);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(hub.x, hub.y);
  ctx.stroke();
  const blade = t.h * 0.42 * hub.scale;
  ctx.lineWidth = Math.max(1.2, hub.scale * 0.5);
  for (let k = 0; k < 3; k += 1) {
    const a = t.phase + sim.time * t.spin + (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, Math.max(1.6, hub.scale * 0.7), 0, Math.PI * 2);
  ctx.fillStyle = '#dfe6ea';
  ctx.fill();
}

function paintCloud(ctx, sim, cam, cloud) {
  const driftX = Math.sin(sim.time * 0.02 + cloud.drift) * 9;
  const p = cam.project(cloud.x + driftX, cloud.z, cloud.alt);
  if (!p) return;
  const warm = sim.mission.sky.warm;
  const body = mix('#ffffff', '#f2b98a', warm * 0.55);
  const s = cloud.s * p.scale;
  ctx.globalAlpha = 0.88 * clamp(1.18 - p.f / 5200, 0.38, 1);
  for (let k = 0; k < cloud.puffs; k += 1) {
    const ox = (k - (cloud.puffs - 1) / 2) * s * 0.52;
    const oy = Math.sin(k * 2.3 + cloud.drift) * s * 0.08;
    ctx.beginPath();
    ctx.ellipse(p.x + ox, p.y + oy, s * 0.42, s * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + s * 0.14, s * 0.62, s * 0.13, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(120, 140, 160, 0.35)';
  ctx.fill();
  ctx.globalAlpha = 1;
}

function ringPoints(cam, ring, radiusScale = 1) {
  const pts = [];
  for (let k = 0; k < 28; k += 1) {
    const a = (k / 28) * Math.PI * 2;
    const p = cam.project(
      ring.x + Math.cos(a) * ring.radius * radiusScale,
      ring.z,
      ring.alt + Math.sin(a) * ring.radius * radiusScale,
    );
    if (!p) return null;
    pts.push(p);
  }
  return pts;
}

function paintRing(ctx, sim, cam, ring, isNext) {
  const centre = cam.project(ring.x, ring.z, ring.alt);
  if (!centre) return;
  const pts = ringPoints(cam, ring);
  if (!pts) return;
  const trace = () => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
  };
  if (isNext) {
    trace();
    ctx.fillStyle = 'rgba(255, 210, 77, 0.09)';
    ctx.fill();
    // A pulsing halo breathing around the gate.
    const halo = ringPoints(cam, ring, 1.07 + Math.sin(sim.time * 3) * 0.03);
    if (halo) {
      ctx.beginPath();
      halo.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255, 210, 77, 0.4)';
      ctx.lineWidth = clamp(centre.scale * 1.1, 1.5, 10);
      ctx.stroke();
    }
  }
  trace();
  ctx.strokeStyle = isNext
    ? '#ffd24d'
    : ring.passed
      ? 'rgba(55, 224, 176, 0.6)'
      : ring.missed
        ? 'rgba(255, 107, 107, 0.55)'
        : 'rgba(207, 232, 242, 0.28)';
  ctx.lineWidth = clamp(centre.scale * (isNext ? 1.9 : 1.3), 2, 30);
  ctx.stroke();
  if (isNext || ring.passed) {
    trace();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = clamp(centre.scale * 0.5, 1, 7);
    ctx.stroke();
  }
  if (isNext) {
    // A bobbing chevron above the gate.
    const bob = Math.sin(sim.time * 2.6) * 4;
    const top = cam.project(ring.x, ring.z, ring.alt + ring.radius + 7);
    if (top) {
      const cs = clamp(top.scale * 3.4, 5, 34);
      ctx.beginPath();
      ctx.moveTo(top.x - cs, top.y - cs * 0.7 + bob);
      ctx.lineTo(top.x + cs, top.y - cs * 0.7 + bob);
      ctx.lineTo(top.x, top.y + bob);
      ctx.closePath();
      ctx.fillStyle = '#ffd24d';
      ctx.fill();
    }
  }
}

const PARTICLE_COLOURS = {
  spark: '#ffd24d',
  ember: '#ff8c42',
  puff: 'rgba(190, 196, 200, 0.55)',
  smoke: 'rgba(70, 74, 78, 0.5)',
  debris: '#8a5a34',
};

function paintParticles(ctx, sim, cam) {
  for (const w of sim.fx.waves) {
    const t = w.age / w.life;
    const eased = 1 - (1 - t) * (1 - t);
    const pts = ringPoints(cam, { x: w.x, z: w.z, alt: w.alt, radius: w.maxRadius * eased });
    if (!pts) continue;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = w.tone === 'gold'
      ? `rgba(255, 210, 77, ${(1 - t) * 0.85})`
      : `rgba(55, 224, 176, ${(1 - t) * 0.85})`;
    ctx.lineWidth = clamp(2.4 * (1 - t) + 0.6, 0.6, 3);
    ctx.stroke();
  }
  for (const p of sim.fx.particles) {
    const s = cam.project(p.x, p.z, p.alt);
    if (!s) continue;
    const fade = 1 - p.age / p.life;
    const size = clamp(p.size * s.scale, 1, 42);
    ctx.globalAlpha = clamp(fade * 1.15, 0, 1);
    ctx.fillStyle = PARTICLE_COLOURS[p.kind] || '#ffffff';
    if (p.kind === 'debris') {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(p.spin + p.age * 3);
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(s.x, s.y, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function paintBirds(ctx, sim, cam) {
  ctx.strokeStyle = 'rgba(30, 42, 52, 0.8)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 6; k += 1) {
    const bx = sim.x + Math.sin(sim.time * 0.21 + k * 2.1) * 170 + (k - 2.5) * 34;
    const bz = sim.z + 270 + k * 41 + Math.sin(sim.time * 0.17 + k) * 26;
    const balt = sim.alt + 20 + Math.sin(sim.time * 0.9 + k * 1.4) * 4;
    const p = cam.project(bx, bz, balt);
    if (!p || p.f > 900) continue;
    const flap = Math.sin(sim.time * 10 + k * 1.7) * 5;
    const wpx = clamp(2.6 * p.scale, 3, 22);
    ctx.beginPath();
    ctx.moveTo(p.x - wpx, p.y + flap);
    ctx.quadraticCurveTo(p.x - wpx * 0.4, p.y - 3, p.x, p.y);
    ctx.quadraticCurveTo(p.x + wpx * 0.4, p.y - 3, p.x + wpx, p.y + flap);
    ctx.stroke();
  }
}

function paintTrail(ctx, sim, cam) {
  if (sim.trail.length < 3) return;
  ctx.lineCap = 'round';
  for (let i = 1; i < sim.trail.length; i += 1) {
    const a = sim.trail[i - 1];
    const b = sim.trail[i];
    const pa = cam.project(a.x, a.z, a.alt);
    const pb = cam.project(b.x, b.z, b.alt);
    if (!pa || !pb) continue;
    const fade = i / sim.trail.length;
    ctx.strokeStyle = `rgba(248, 252, 255, ${fade * 0.4})`;
    ctx.lineWidth = clamp(pb.scale * (0.4 + fade * 0.7), 1, 9);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }
}

// --- the scene ------------------------------------------------------------

export function drawScene(ctx, sim, view) {
  const cam = makeCamera(sim, view);

  // Deterministic screen shake from the fx state.
  const bucket = Math.floor(sim.time * 28);
  const shakeX = (hashCell(bucket, 7) - 0.5) * sim.fx.shake * 24;
  const shakeY = (hashCell(bucket, 13) - 0.5) * sim.fx.shake * 17;

  ctx.save();
  ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
  ctx.rotate(-cam.roll);
  ctx.translate(-W / 2, -H / 2);

  drawSky(ctx, sim, cam);
  drawGround(ctx, sim, cam);
  drawRiver(ctx, sim, cam);
  drawRoad(ctx, sim, cam);
  drawRunway(ctx, sim, cam);
  drawHangar(ctx, cam);
  drawWindsock(ctx, sim, cam);

  // Cloud shadows pooled on the fields.
  for (const cloud of sim.clouds) {
    const driftX = Math.sin(sim.time * 0.02 + cloud.drift) * 9;
    const p = cam.project(cloud.x + driftX, cloud.z, 0.4);
    if (!p || p.f > 5200) continue;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, cloud.s * 0.75 * p.scale, cloud.s * 0.3 * p.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 40, 30, 0.15)';
    ctx.fill();
  }

  // One depth-sorted pass over everything standing in the world.
  const props = [];
  const addProp = (x, z, alt, draw) => {
    const s = cam.space(x, z, alt);
    if (s.f < 4 || s.f > WORLD.viewDistance) return;
    if (Math.abs(s.r) > s.f * 0.95 + 260) return;
    props.push({ f: s.f, draw });
  };
  for (const tree of sim.trees) addProp(tree.x, tree.z, 0, () => paintTree(ctx, cam, tree));
  for (const b of sim.town) addProp(b.x, b.z, 0, () => paintBuilding(ctx, cam, b));
  for (const farm of sim.farms) addProp(farm.x, farm.z, 0, () => paintFarm(ctx, cam, farm));
  for (const t of sim.turbines) addProp(t.x, t.z, 0, () => paintTurbine(ctx, sim, cam, t));
  for (const cloud of sim.clouds) addProp(cloud.x, cloud.z, cloud.alt, () => paintCloud(ctx, sim, cam, cloud));
  sim.rings.forEach((ring, i) => {
    addProp(ring.x, ring.z, ring.alt, () => paintRing(ctx, sim, cam, ring, i === sim.ringIndex));
  });
  for (const plane of sim.traffic) {
    const pos = trafficPosition(plane, sim.time);
    addProp(pos.x, pos.z, pos.alt, () => {
      const p = cam.project(pos.x, pos.z, pos.alt);
      if (!p) return;
      drawTrafficPlane(ctx, p.x, p.y, clamp(p.scale * 0.34, 0.05, 3.2), wrapAngle(plane.heading - sim.heading), plane.colour);
    });
  }
  props.sort((a, b) => b.f - a.f);
  for (const prop of props) prop.draw();

  paintBirds(ctx, sim, cam);
  if (cam.chase) paintTrail(ctx, sim, cam);
  paintParticles(ctx, sim, cam);

  // The player's ground shadow, tightening as the plane descends.
  if (cam.chase) {
    const gh = groundHeightAt(sim.x, sim.z);
    const sp = cam.project(sim.x, sim.z, gh + 0.2);
    if (sp) {
      const alpha = clamp(0.34 - (sim.alt - gh) * 0.0012, 0.05, 0.34);
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, 8.5 * sp.scale, 3 * sp.scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(15, 28, 18, ${alpha})`;
      ctx.fill();
    }
  }

  ctx.restore();

  // The aircraft itself rides above the shaken world.
  if (cam.chase) {
    const p = cam.project(sim.x, sim.z, sim.alt);
    if (p) drawChasePlane(ctx, sim, p.x + shakeX, p.y + shakeY, clamp(p.scale * 0.031, 0.4, 2.4));
  } else {
    drawCockpit(ctx, sim, W, H);
  }

  // Score flash: a breath of gold after a good ring.
  if (sim.fx.flash > 0.01) {
    ctx.fillStyle = `rgba(255, 214, 110, ${sim.fx.flash * 0.13})`;
    ctx.fillRect(0, 0, W, H);
  }
}
