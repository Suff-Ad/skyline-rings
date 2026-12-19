// The valley painter: a pseudo-3D chase camera over patchwork fields.
//
// World points pass through a pinhole camera that sits behind the
// plane — or in the seat — and rolls partly with it, so banking
// tilts the horizon while the aircraft still visibly banks
// against it. Every shape is a canvas path: no images, no network.

import { WORLD } from './config.js';
import {
  FIELD_CELL, fieldColourAt, groundHeightAt,
  riverCenterAt, roadCenterAt,
  RIVER_HALF_WIDTH, ROAD_HALF_WIDTH,
} from './terrain.js';
import { clamp, hashCell, lerp, noise1 } from './random.js';
import { drawPlayerPlane, drawTrafficPlane } from './plane.js';

/** Camera offsets for the two views: behind the tail, or in the seat. */
export const CAMERAS = {
  chase: { back: 27, up: 7.5, rollFollow: .55 },
  cockpit: { back: 1.5, up: 2.4, rollFollow: .85 },
};

/** Build the per-frame camera from the flight state and canvas size. */
export function makeCamera(sim, width, height, viewName) {
  const offsets = CAMERAS[viewName] || CAMERAS.chase;
  const sinH = Math.sin(sim.heading);
  const cosH = Math.cos(sim.heading);
  return {
    width,
    height,
    cx: width / 2,
    cy: height * .46,
    focal: height * 1.05,
    camX: sim.x - sinH * offsets.back,
    camZ: sim.z - cosH * offsets.back,
    camAlt: sim.alt + offsets.up,
    sinH,
    cosH,
    pitchShift: Math.tan(sim.pitch) * height * .5,
    rollCam: sim.roll * offsets.rollFollow,
    viewName,
  };
}

/**
 * Project a world point into screen space, or return null when it
 * sits behind the camera. Screen points carry `d`, the forward
 * distance, for haze calculations.
 */
export function project(cam, worldX, worldY, worldZ) {
  const dx = worldX - cam.camX;
  const dz = worldZ - cam.camZ;
  const forward = dx * cam.sinH + dz * cam.cosH;
  if (forward < 2) return null;
  const rightward = dx * cam.cosH - dz * cam.sinH;
  let sx = cam.cx + (rightward / forward) * cam.focal;
  let sy = cam.cy - ((worldY - cam.camAlt) / forward) * cam.focal + cam.pitchShift;
  if (cam.rollCam !== 0) {
    const relX = sx - cam.cx;
    const relY = sy - cam.cy;
    const cosRoll = Math.cos(-cam.rollCam);
    const sinRoll = Math.sin(-cam.rollCam);
    sx = cam.cx + relX * cosRoll - relY * sinRoll;
    sy = cam.cy + relX * sinRoll + relY * cosRoll;
  }
  return { x: sx, y: sy, d: forward };
}

/** Parse a '#rrggbb' or 'rgb(r,g,b)' colour into [r, g, b]. */
function parseColour(text) {
  if (text.startsWith('#')) {
    const packed = parseInt(text.slice(1), 16);
    return [(packed >> 16) & 0xff, (packed >> 8) & 0xff, packed & 0xff];
  }
  const channels = text.match(/\d+/g) || [0, 0, 0];
  return [Number(channels[0]), Number(channels[1]), Number(channels[2])];
}

/** Blend two colours ('#rrggbb' or 'rgb(...)') by t in [0, 1]. */
function mixColours(colourA, colourB, amount) {
  const from = parseColour(colourA);
  const to = parseColour(colourB);
  const r = Math.round(lerp(from[0], to[0], amount));
  const gCh = Math.round(lerp(from[1], to[1], amount));
  const b = Math.round(lerp(from[2], to[2], amount));
  return `rgb(${r},${gCh},${b})`;
}

/** Push a colour toward the horizon haze as distance grows. */
function hazed(hexColour, distance, hazeColour) {
  const amount = clamp((distance - 1400) / 5600, 0, .45);
  if (amount <= 0) return hexColour;
  return mixColours(hexColour, hazeColour, amount);
}

/** Fill a projected quad; silently skip it when a corner is behind. */
function quad(g, a, b, c, d, style) {
  if (!a || !b || !c || !d) return;
  g.fillStyle = style;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.lineTo(c.x, c.y);
  g.lineTo(d.x, d.y);
  g.closePath();
  g.fill();
}

/**
 * The sky: mission gradient, the sun with its glow and flare
 * ghosts, high cirrus, and three parallax mountain layers.
 */
function drawSky(g, cam, sim) {
  const W = cam.width;
  const H = cam.height;
  const sky = sim.mission.sky;

  const skyGrad = g.createLinearGradient(0, 0, 0, H * .72);
  skyGrad.addColorStop(0, sky.top);
  skyGrad.addColorStop(.55, sky.mid);
  skyGrad.addColorStop(1, sky.horizon);
  g.fillStyle = skyGrad;
  g.fillRect(0, 0, W, H);

  // The sun holds a fixed azimuth in the east-north-east, so
  // turning the plane sweeps it across the sky.
  const sunAzimuth = .7;
  let sunRel = sunAzimuth - sim.heading;
  while (sunRel > Math.PI) sunRel -= Math.PI * 2;
  while (sunRel < -Math.PI) sunRel += Math.PI * 2;
  if (Math.abs(sunRel) < 1.35) {
    const sunX = cam.cx + Math.tan(sunRel) * cam.focal;
    const sunY = cam.cy - cam.focal * .34 + cam.pitchShift;

    // A broad warm wash first, so that quarter of sky feels sunlit.
    const wash = g.createRadialGradient(sunX, sunY, 10, sunX, sunY, H * .95);
    wash.addColorStop(0, `rgba(255,236,180,${.22 + sky.warm * .22})`);
    wash.addColorStop(1, 'rgba(255,236,180,0)');
    g.fillStyle = wash;
    g.fillRect(sunX - H * .95, sunY - H * .95, H * 1.9, H * 1.9);

    const glow = g.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * .42);
    glow.addColorStop(0, 'rgba(255,244,190,0.85)');
    glow.addColorStop(.25, 'rgba(255,230,160,0.35)');
    glow.addColorStop(1, 'rgba(255,230,160,0)');
    g.fillStyle = glow;
    g.fillRect(sunX - H * .42, sunY - H * .42, H * .84, H * .84);

    g.fillStyle = sky.sun;
    g.beginPath();
    g.arc(sunX, sunY, H * .032, 0, Math.PI * 2);
    g.fill();

    // Two faint flare ghosts along the sun-to-centre axis.
    for (const ghostT of [.42, .78]) {
      const ghostX = sunX + (cam.cx - sunX) * ghostT;
      const ghostY = sunY + (cam.cy - sunY) * ghostT;
      g.strokeStyle = 'rgba(255,240,200,0.13)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(ghostX, ghostY, H * (.02 + ghostT * .025), 0, Math.PI * 2);
      g.stroke();
    }
  }

  drawCirrus(g, cam, sim);

  // Where flat ground at the view distance lands on screen: the
  // base line the mountain layers stand on.
  const farPoint = project(
    cam,
    cam.camX + cam.sinH * WORLD.viewDistance,
    0,
    cam.camZ + cam.cosH * WORLD.viewDistance,
  );
  const horizonY = farPoint ? farPoint.y : cam.cy + cam.pitchShift;
  drawMountainLayer(g, cam, sim, horizonY, .115, '#7d9cc4', 1.1, false);
  drawMountainLayer(g, cam, sim, horizonY, .085, '#5b7fae', 1.9, false);
  drawMountainLayer(g, cam, sim, horizonY, .05, '#46648c', 3.1, true);

  // A soft haze band over the junction melts ridge and fields together.
  const hazeBand = g.createLinearGradient(0, horizonY - H * .055, 0, horizonY + H * .045);
  hazeBand.addColorStop(0, 'rgba(207,233,247,0)');
  hazeBand.addColorStop(.55, 'rgba(207,233,247,0.2)');
  hazeBand.addColorStop(1, 'rgba(207,233,247,0)');
  g.fillStyle = hazeBand;
  g.fillRect(0, horizonY - H * .055, W, H * .1);
}

/** High cirrus: long thin streaks far above the cumulus. */
function drawCirrus(g, cam, sim) {
  const W = cam.width;
  const H = cam.height;
  g.fillStyle = 'rgba(255,255,255,0.13)';
  for (let s = 0; s < 6; s++) {
    const sx = ((sim.time * 1.1 + s * 373) % (W * 1.5)) - W * .25;
    const sy = H * (.06 + hashCell(s, 77) * .2) + cam.pitchShift * .6;
    const len = W * (.16 + hashCell(s, 31) * .22);
    g.beginPath();
    g.ellipse(sx, sy, len, H * .008 + hashCell(s, 9) * H * .008, -.03, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * One parallax mountain layer: faceted slopes lit on their
 * eastern faces, with snow caps on the tallest peaks when asked.
 */
function drawMountainLayer(g, cam, sim, baseY, heightFrac, baseColour, parallax, snow) {
  const W = cam.width;
  const H = cam.height;
  const scroll = sim.heading * parallax * 10;

  const ridge = [];
  for (let sx = -20; sx <= W + 20; sx += 26) {
    const sampleT = (sx / W) * 9 + scroll;
    const peakH =
      (noise1(sampleT, snow ? 21 : 13) * .65 + noise1(sampleT * 2.7, 5) * .35) *
      H * heightFrac * 2.2;
    ridge.push({ x: sx, y: baseY - peakH, peak: peakH });
  }

  // Slopes facing the eastern sun catch light; the others fall dark.
  const litFace = mixColours(baseColour, '#ffffff', .16);
  const darkFace = mixColours(baseColour, '#16283e', .22);
  for (let i = 0; i < ridge.length - 1; i++) {
    const a = ridge[i];
    const b = ridge[i + 1];
    g.fillStyle = b.y < a.y ? litFace : darkFace;
    g.beginPath();
    g.moveTo(a.x, baseY + 30);
    g.lineTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.lineTo(b.x, baseY + 30);
    g.closePath();
    g.fill();
  }

  if (snow) {
    g.fillStyle = 'rgba(245,250,255,0.92)';
    for (let i = 1; i < ridge.length - 1; i++) {
      const peak = ridge[i];
      const summit =
        peak.peak > H * .085 && peak.y < ridge[i - 1].y && peak.y < ridge[i + 1].y;
      if (!summit) continue;
      g.beginPath();
      g.moveTo(peak.x - 13, peak.y + 11);
      g.lineTo(peak.x, peak.y - 1);
      g.lineTo(peak.x + 13, peak.y + 11);
      g.lineTo(peak.x + 5, peak.y + 7);
      g.lineTo(peak.x, peak.y + 12);
      g.lineTo(peak.x - 5, peak.y + 7);
      g.closePath();
      g.fill();
    }
  }
}

/**
 * The patchwork ground: bands of field cells from the nose to the
 * horizon, every corner lifted by the real terrain height so the
 * hills carry relief.
 */
function drawGround(g, cam, sim) {
  const hazeColour = sim.mission.sky.horizon;

  // Underlay first: hazed field colour from the horizon down, so
  // no sky ever shows through at the far bands or frame edges.
  // Its top edge follows the rolled horizon, not a straight line.
  const farPointAt = (lateral) =>
    project(
      cam,
      cam.camX + cam.sinH * WORLD.viewDistance + cam.cosH * lateral,
      0,
      cam.camZ + cam.cosH * WORLD.viewDistance - cam.sinH * lateral,
    );
  const farLeft = farPointAt(-Math.tan(.9) * WORLD.viewDistance);
  const farRight = farPointAt(Math.tan(.9) * WORLD.viewDistance);
  g.fillStyle = hazed('#5d8a58', 3000, hazeColour);
  g.beginPath();
  g.moveTo(-4, (farLeft ? farLeft.y : cam.cy) - 3);
  g.lineTo(cam.width + 4, (farRight ? farRight.y : cam.cy) - 3);
  g.lineTo(cam.width + 4, cam.height + 4);
  g.lineTo(-4, cam.height + 4);
  g.closePath();
  g.fill();

  const bands = [];
  let bandStart = 10;
  while (bandStart < WORLD.viewDistance) {
    const bandEnd = bandStart + Math.max(6, bandStart * .12);
    bands.push([bandStart, bandEnd]);
    bandStart = bandEnd;
  }

  // Lateral cells are spaced by view angle rather than metres, so
  // each cell covers about the same screen width and the frame
  // edges never streak. The field of view reaches past the screen
  // corners so a hard bank never bares the underlay.
  const halfFov = .97;
  const cellsAcross = 50;

  for (let bandIdx = bands.length - 1; bandIdx >= 0; bandIdx--) {
    const [nearDist, farDist] = bands[bandIdx];
    for (let cellIdx = 0; cellIdx < cellsAcross; cellIdx++) {
      const angle0 = -halfFov + (cellIdx / cellsAcross) * halfFov * 2;
      const angle1 = -halfFov + ((cellIdx + 1) / cellsAcross) * halfFov * 2;

      const corners = [
        [Math.tan(angle0) * nearDist, nearDist],
        [Math.tan(angle1) * nearDist, nearDist],
        [Math.tan(angle1) * farDist, farDist],
        [Math.tan(angle0) * farDist, farDist],
      ].map(([lat, dist]) => {
        const wx = cam.camX + cam.sinH * dist + cam.cosH * lat;
        const wz = cam.camZ + cam.cosH * dist - cam.sinH * lat;
        return project(cam, wx, groundHeightAt(wx, wz), wz);
      });

      const midDist = (nearDist + farDist) / 2;
      const midLat = Math.tan((angle0 + angle1) / 2) * midDist;
      const midX = cam.camX + cam.sinH * midDist + cam.cosH * midLat;
      const midZ = cam.camZ + cam.cosH * midDist - cam.sinH * midLat;

      // Rising ground darkens toward forest green so the hills
      // read as wooded slopes; only the highest far ridges blue
      // off, and gently, so the patchwork still reads through.
      const midH = groundHeightAt(midX, midZ);
      const baseColour = fieldColourAt(midX, midZ);
      const cellCol = Math.floor(midX / FIELD_CELL);
      const cellRow = Math.floor(midZ / FIELD_CELL);
      const jitter = hashCell(cellCol * 3 + 1, cellRow * 5 + 2);
      let cellColour = mixColours(
        baseColour,
        jitter > .5 ? '#ffffff' : '#20301a',
        Math.abs(jitter - .5) * .16,
      );
      if (midH > 16) {
        cellColour = mixColours(cellColour, '#527a42', clamp((midH - 16) / 85, 0, .5));
      }
      if (midH > 55 && nearDist > 1400) {
        const blueAmount =
          clamp((midH - 55) / 70, 0, .34) * clamp((nearDist - 1400) / 2600, 0, 1);
        cellColour = mixColours(cellColour, '#64809f', blueAmount);
      }

      quad(g, corners[0], corners[1], corners[2], corners[3], hazed(cellColour, nearDist, hazeColour));
      drawFieldDetail(g, corners, cellCol, cellRow, nearDist, baseColour);
    }
  }
}

/**
 * The close-up life of one field cell: crop rows on ploughed
 * fields, a dark hedgerow along some boundaries, the odd pond
 * catching the sky, and grass speckle on the nearest ground. All
 * derived from the cell hash, so the valley is identical on every
 * visit.
 */
function drawFieldDetail(g, corners, cellCol, cellRow, nearDist, cellColour) {
  if (!corners[0] || !corners[1] || !corners[2] || !corners[3]) return;
  const [nearLeft, nearRight, farRight, farLeft] = corners;
  const interp = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

  // A pond in the rare wet cell: a soft ellipse of sky-blue water.
  const pondRoll =
    hashCell(cellCol * 31 + 7, cellRow * 17 + 3) * .6 +
    hashCell(cellCol * 13 + 1, cellRow * 29 + 5) * .4;
  if (nearDist < 1500 && pondRoll > .965) {
    const pondX = (nearLeft.x + farRight.x) / 2;
    const pondY = (nearLeft.y + farRight.y) / 2;
    const pondRx = Math.abs(farRight.x - nearLeft.x) * .24;
    const pondRy = Math.max(1.5, Math.abs(farRight.y - nearLeft.y) * .24);
    g.fillStyle = '#5ea8dd';
    g.beginPath();
    g.ellipse(pondX, pondY, pondRx, pondRy, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(240,250,255,0.45)';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(pondX - pondRx * .25, pondY - pondRy * .3, pondRx * .4, pondRy * .35, 0, 0, Math.PI * 2);
    g.stroke();
    return;
  }

  if (nearDist >= 750) return;

  // Crop rows only on ploughed browns and golds, and only a whisper.
  const ploughed = ['#d9b45c', '#b98d4f', '#c9bd5f', '#c4a35a'].includes(cellColour);
  const cropRoll = hashCell(cellCol * 7 + 4, cellRow * 3 + 8);
  if (ploughed && cropRoll > .45) {
    g.strokeStyle = 'rgba(90,64,30,0.10)';
    g.lineWidth = 1;
    for (const rowT of [.3, .5, .7]) {
      const nearPt = interp(nearLeft, nearRight, rowT);
      const farPt = interp(farLeft, farRight, rowT);
      g.beginPath();
      g.moveTo(lerp(nearPt.x, farPt.x, .18), lerp(nearPt.y, farPt.y, .18));
      g.lineTo(lerp(nearPt.x, farPt.x, .82), lerp(nearPt.y, farPt.y, .82));
      g.stroke();
    }
  }

  // A hedgerow along the far boundary of some fields: a thick
  // dark-green seam, broken per cell so seams never rule one line
  // across the whole valley.
  if (hashCell(cellCol + cellRow * 131, cellRow - cellCol * 57) > .86) {
    g.strokeStyle = 'rgba(34,66,32,0.5)';
    g.lineWidth = clamp(900 / nearDist, 1.2, 4);
    g.beginPath();
    g.moveTo(lerp(farLeft.x, farRight.x, .08), lerp(farLeft.y, farRight.y, .08));
    g.lineTo(lerp(farLeft.x, farRight.x, .92), lerp(farLeft.y, farRight.y, .92));
    g.stroke();
  }

  // Grass speckle on the nearest ground, so a low pass never
  // crosses one flat wash of colour.
  if (nearDist < 300) {
    g.strokeStyle = 'rgba(40,70,30,0.28)';
    g.lineWidth = 1.2;
    for (let blade = 0; blade < 5; blade++) {
      const u = hashCell(cellCol * 19 + blade, cellRow * 23);
      const v = hashCell(cellCol * 23, cellRow * 19 + blade);
      const top = interp(interp(nearLeft, nearRight, u), interp(farLeft, farRight, u), v);
      g.beginPath();
      g.moveTo(top.x, top.y);
      g.lineTo(top.x + 1.5, top.y - 3.5);
      g.stroke();
    }
  }

  // The faintest cell seam, nearest ground only.
  if (nearDist < 420) {
    g.strokeStyle = 'rgba(30,50,25,0.05)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(nearLeft.x, nearLeft.y);
    g.lineTo(nearRight.x, nearRight.y);
    g.stroke();
  }
}

/** A world-space ribbon (river or road) as projected quads along Z. */
function drawRibbon(g, cam, sim, centreAt, halfWidth, colour, dashColour) {
  const hazeColour = sim.mission.sky.horizon;
  const firstZ = Math.floor((cam.camZ - 200) / 60) * 60;
  for (let depth = firstZ; depth < cam.camZ + WORLD.viewDistance; depth += 60) {
    const cNear = centreAt(depth);
    const cFar = centreAt(depth + 60);
    const seg = [
      project(cam, cNear - halfWidth, groundHeightAt(cNear - halfWidth, depth) + .4, depth),
      project(cam, cNear + halfWidth, groundHeightAt(cNear + halfWidth, depth) + .4, depth),
      project(cam, cFar + halfWidth, groundHeightAt(cFar + halfWidth, depth + 60) + .4, depth + 60),
      project(cam, cFar - halfWidth, groundHeightAt(cFar - halfWidth, depth + 60) + .4, depth + 60),
    ];
    if (seg.some((p) => p && p.d > WORLD.viewDistance)) continue;
    quad(g, seg[0], seg[1], seg[2], seg[3], hazed(colour, seg[0] ? seg[0].d : 4000, hazeColour));
    if (dashColour && Math.floor(depth / 60) % 2 === 0) {
      const dA = project(cam, cNear - 1.1, groundHeightAt(cNear, depth) + .6, depth + 8);
      const dB = project(cam, cNear + 1.1, groundHeightAt(cNear, depth) + .6, depth + 8);
      const dC = project(cam, cFar + 1.1, groundHeightAt(cFar, depth + 60) + .6, depth + 38);
      const dD = project(cam, cFar - 1.1, groundHeightAt(cFar, depth + 60) + .6, depth + 38);
      quad(g, dA, dB, dC, dD, dashColour);
    }
  }
}

/** Sun glints skating on the river, drifting downstream. */
function drawRiverSparkle(g, cam, sim) {
  const firstZ = Math.floor((cam.camZ - 100) / 90) * 90;
  g.strokeStyle = 'rgba(235,248,255,0.55)';
  g.lineCap = 'round';
  for (let depth = firstZ; depth < cam.camZ + 2600; depth += 90) {
    const phase = hashCell(Math.floor(depth / 90), 41);
    const glintZ = depth + ((sim.time * 14 + phase * 90) % 90);
    const glintX = riverCenterAt(glintZ) + (phase - .5) * RIVER_HALF_WIDTH * 1.1;
    const start = project(cam, glintX - 4, groundHeightAt(glintX, glintZ) + .8, glintZ);
    const end = project(cam, glintX + 4, groundHeightAt(glintX, glintZ) + .8, glintZ + 7);
    if (!start || !end) continue;
    g.lineWidth = clamp(300 / start.d, .8, 2.6);
    g.beginPath();
    g.moveTo(start.x, start.y);
    g.lineTo(end.x, end.y);
    g.stroke();
  }
}

/** Three little cars trundling along the valley road, headlights on. */
function drawRoadCars(g, cam, sim) {
  const cars = [
    { speed: 11, offset: 300, colour: '#d8574a', lane: 3.4 },
    { speed: -9, offset: 1500, colour: '#e8b13c', lane: -3.4 },
    { speed: 13, offset: 2600, colour: '#eef3f7', lane: 3.4 },
  ];
  for (const car of cars) {
    const span = 4600;
    let carZ = (car.offset + sim.time * car.speed) % span;
    if (carZ < 0) carZ += span;
    carZ -= 200;
    const carX = roadCenterAt(carZ) + car.lane;
    const pt = project(cam, carX, groundHeightAt(carX, carZ) + 1.6, carZ);
    if (!pt || pt.d > 2400) continue;
    const scale = clamp(900 / pt.d, 1.6, 9);
    g.fillStyle = car.colour;
    g.beginPath();
    g.roundRect(pt.x - scale * .55, pt.y - scale * .42, scale * 1.1, scale * .62, scale * .2);
    g.fill();
    g.fillStyle = 'rgba(30,40,55,0.85)';
    g.fillRect(pt.x - scale * .34, pt.y - scale * .62, scale * .68, scale * .26);
    g.fillStyle = 'rgba(255,240,190,0.9)';
    g.beginPath();
    g.arc(pt.x - scale * .3, pt.y + scale * .08, Math.max(.7, scale * .11), 0, Math.PI * 2);
    g.arc(pt.x + scale * .3, pt.y + scale * .08, Math.max(.7, scale * .11), 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * The runway strip: threshold keys, touchdown bars, numerals,
 * PAPI lights and the edge lights down both sides.
 */
function drawRunway(g, cam, sim) {
  const strip = WORLD.runway;
  const west = strip.x - strip.width / 2;
  const east = strip.x + strip.width / 2;
  const thrZ = strip.z;
  const farZ = strip.z + strip.length;
  const pt = (x, z, lift = .5) => project(cam, x, groundHeightAt(x, z) + lift, z);

  quad(g, pt(west, thrZ), pt(east, thrZ), pt(east, farZ), pt(west, farZ), '#3c4148');

  // Threshold piano keys.
  for (let k = 0; k < 6; k++) {
    const keyWest = west + 3 + k * ((strip.width - 6) / 6);
    const keyEast = keyWest + (strip.width - 6) / 12;
    quad(
      g,
      pt(keyWest, thrZ + 4, .7), pt(keyEast, thrZ + 4, .7),
      pt(keyEast, thrZ + 26, .7), pt(keyWest, thrZ + 26, .7),
      '#e8ecf0',
    );
  }

  // Runway numerals just past the threshold, squashed by perspective.
  const numCentre = pt(strip.x, thrZ + 76, .7);
  if (numCentre && numCentre.d < 1200) {
    const numSize = clamp((30 / numCentre.d) * cam.focal, 4, 56);
    g.save();
    g.translate(numCentre.x, numCentre.y);
    g.scale(1, .5);
    g.fillStyle = 'rgba(232,236,240,0.92)';
    g.font = `800 ${numSize}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.fillText('3 6', 0, numSize * .34);
    g.restore();
  }

  // Touchdown-zone bars: three pairs either side of the centreline.
  for (const barZ of [thrZ + 96, thrZ + 140, thrZ + 184]) {
    quad(
      g,
      pt(strip.x - 12, barZ, .7), pt(strip.x - 4, barZ, .7),
      pt(strip.x - 4, barZ + 22, .7), pt(strip.x - 12, barZ + 22, .7),
      '#e8ecf0',
    );
    quad(
      g,
      pt(strip.x + 4, barZ, .7), pt(strip.x + 12, barZ, .7),
      pt(strip.x + 12, barZ + 22, .7), pt(strip.x + 4, barZ + 22, .7),
      '#e8ecf0',
    );
  }

  // Centreline dashes.
  for (let dashZ = thrZ + 44; dashZ < farZ - 30; dashZ += 46) {
    quad(
      g,
      pt(strip.x - 1, dashZ, .7), pt(strip.x + 1, dashZ, .7),
      pt(strip.x + 1, dashZ + 24, .7), pt(strip.x - 1, dashZ + 24, .7),
      '#e8ecf0',
    );
  }

  drawPapiLights(g, cam, sim, pt);

  // Edge lights: warm dots down both sides, brighter on final.
  const onFinal = sim.ringIndex >= sim.rings.length;
  for (let lightZ = thrZ; lightZ <= farZ; lightZ += 52) {
    for (const lightX of [west - 2, east + 2]) {
      const lp = pt(lightX, lightZ, 1);
      if (!lp) continue;
      const size = clamp(160 / lp.d, 1, 5);
      g.fillStyle = onFinal ? '#ffd98a' : '#cfe6ff';
      g.beginPath();
      g.arc(lp.x, lp.y, size, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/**
 * The four PAPI boxes left of the threshold. Each flips white or
 * red with the pilot's glidepath angle, so two-and-two means on
 * the slope — the language every real runway speaks.
 */
function drawPapiLights(g, cam, sim, pt) {
  const strip = WORLD.runway;
  const aim = { x: strip.x, z: strip.z + 60 };
  const distToAim = Math.hypot(sim.x - aim.x, sim.z - aim.z);
  const glideAngle =
    (Math.atan2(sim.alt - groundHeightAt(aim.x, aim.z), Math.max(30, distToAim)) * 180) / Math.PI;
  const flipAngles = [2.5, 2.83, 3.17, 3.5];

  for (let i = 0; i < 4; i++) {
    const bp = pt(strip.x - strip.width / 2 - 9 - i * 5.5, strip.z + 60, 1.4);
    if (!bp) continue;
    const scale = clamp(700 / bp.d, 1.6, 7);
    g.fillStyle = '#20262e';
    g.fillRect(bp.x - scale * .7, bp.y - scale * .45, scale * 1.4, scale * .9);
    g.save();
    g.shadowBlur = scale * 1.6;
    const white = glideAngle >= flipAngles[i];
    g.shadowColor = white ? '#ffffff' : '#ff4b3e';
    g.fillStyle = white ? '#ffffff' : '#ff4b3e';
    g.beginPath();
    g.arc(bp.x, bp.y, scale * .42, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

/** The town: shaded boxes with lit windows, farthest first. */
function drawTown(g, cam, sim) {
  const sorted = [...sim.town].sort((a, b) => {
    const distA = Math.hypot(a.x - cam.camX, a.z - cam.camZ);
    const distB = Math.hypot(b.x - cam.camX, b.z - cam.camZ);
    return distB - distA;
  });

  for (const b of sorted) {
    const baseH = groundHeightAt(b.x, b.z);
    const westX = b.x - b.w / 2;
    const eastX = b.x + b.w / 2;
    const southZ = b.z - b.d / 2;
    const northZ = b.z + b.d / 2;
    const roofH = baseH + b.h;
    const c = {
      sw: project(cam, westX, baseH, southZ),
      se: project(cam, eastX, baseH, southZ),
      ne: project(cam, eastX, baseH, northZ),
      nw: project(cam, westX, baseH, northZ),
      tsw: project(cam, westX, roofH, southZ),
      tse: project(cam, eastX, roofH, southZ),
      tne: project(cam, eastX, roofH, northZ),
      tnw: project(cam, westX, roofH, northZ),
    };
    if (!c.sw || !c.se || !c.ne || !c.nw) continue;

    const warmth = sim.mission.sky.warm;
    const sunlitWall = `rgb(${Math.round(lerp(196, 226, b.tint))},${Math.round(lerp(182, 198, b.tint))},${Math.round(lerp(164, 168, b.tint))})`;
    const shadedWall = `rgb(${Math.round(lerp(138, 168, b.tint))},${Math.round(lerp(128, 142, b.tint))},${Math.round(lerp(118, 122, b.tint))})`;
    const roofColour = b.tint > .5 ? '#9c5a44' : '#5d6d7c';

    // A ground shadow so the box sits on the fields, not above them.
    quad(
      g,
      project(cam, westX - 3, baseH + .3, southZ - 3),
      project(cam, eastX + 7, baseH + .3, southZ - 3),
      project(cam, eastX + 7, baseH + .3, northZ + 7),
      project(cam, westX - 3, baseH + .3, northZ + 7),
      'rgba(40,60,35,0.35)',
    );

    // South face toward the approaching pilot, plus the side face.
    quad(g, c.sw, c.se, c.tse, c.tsw, sunlitWall);
    if (cam.camX < b.x) quad(g, c.sw, c.nw, c.tnw, c.tsw, shadedWall);
    else quad(g, c.se, c.ne, c.tne, c.tse, shadedWall);
    quad(g, c.tsw, c.tse, c.tne, c.tnw, roofColour);

    // Windows across the south face.
    const rows = Math.max(1, Math.floor(b.h / 11));
    const cols = Math.max(1, Math.floor(b.w / 10));
    g.fillStyle = warmth > .4 ? 'rgba(255,214,130,0.95)' : 'rgba(190,225,245,0.85)';
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const litRoll = hashCell(Math.round(b.x) + col * 3, Math.round(b.z) + row * 7);
        if (litRoll < .45) continue;
        const across = (col + .5) / cols;
        const up = (row + .5) / rows;
        const winX = lerp(c.sw.x, c.se.x, across);
        const winY = lerp(lerp(c.sw.y, c.se.y, across), lerp(c.tsw.y, c.tse.y, across), up);
        const winSize = clamp(220 / c.sw.d, .6, 3.4);
        g.fillRect(winX - winSize / 2, winY - winSize / 2, winSize, winSize * 1.3);
      }
    }
  }
}

/** Trees near the flight path: pines and round oaks, farthest first. */
function drawTrees(g, cam, sim) {
  const nearby = sim.trees
    .map((tree) => ({
      tree,
      distance: Math.hypot(tree.x - cam.camX, tree.z - cam.camZ),
    }))
    .filter(({ distance }) => distance < 1900)
    .sort((a, b) => b.distance - a.distance);

  for (const { tree } of nearby) {
    const baseH = groundHeightAt(tree.x, tree.z);
    const foot = project(cam, tree.x, baseH, tree.z);
    const top = project(cam, tree.x, baseH + tree.size, tree.z);
    if (!foot || !top) continue;
    const hPx = foot.y - top.y;
    if (hPx < 2.5) continue;
    const wPx = hPx * .34;

    // A soft shadow pool east of the trunk, so the tree stands in sun.
    g.fillStyle = 'rgba(34,54,28,0.30)';
    g.beginPath();
    g.ellipse(foot.x + wPx * .35, foot.y + 1, wPx * 1.05, Math.max(1, hPx * .07), 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#5d4630';
    g.fillRect(
      foot.x - Math.max(.6, wPx * .07), foot.y - hPx * .16,
      Math.max(1.2, wPx * .14), hPx * .16,
    );

    const foliage = tree.tint > .5 ? '#3d6b33' : '#2f5c2e';
    if (tree.oak) {
      // Round canopy: three overlapping crowns, lit on top.
      g.fillStyle = foliage;
      g.beginPath();
      g.arc(foot.x, foot.y - hPx * .52, wPx * 1.02, 0, Math.PI * 2);
      g.arc(foot.x - wPx * .55, foot.y - hPx * .4, wPx * .66, 0, Math.PI * 2);
      g.arc(foot.x + wPx * .55, foot.y - hPx * .4, wPx * .66, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(190,230,150,0.24)';
      g.beginPath();
      g.arc(foot.x - wPx * .2, foot.y - hPx * .66, wPx * .5, 0, Math.PI * 2);
      g.fill();
      continue;
    }

    g.fillStyle = foliage;
    g.beginPath();
    g.moveTo(foot.x - wPx, foot.y - hPx * .12);
    g.lineTo(foot.x, foot.y - hPx * .62);
    g.lineTo(foot.x + wPx, foot.y - hPx * .12);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(foot.x - wPx * .68, foot.y - hPx * .48);
    g.lineTo(foot.x, top.y);
    g.lineTo(foot.x + wPx * .68, foot.y - hPx * .48);
    g.closePath();
    g.fill();
  }
}

/** Farmsteads: red barn with white gable, a silo, hay bales on the apron. */
function drawFarms(g, cam, sim) {
  const sorted = [...sim.farms].sort(
    (a, b) =>
      Math.hypot(b.x - cam.camX, b.z - cam.camZ) -
      Math.hypot(a.x - cam.camX, a.z - cam.camZ),
  );

  for (const farm of sorted) {
    const baseH = groundHeightAt(farm.x, farm.z);
    const cosA = Math.cos(farm.angle);
    const sinA = Math.sin(farm.angle);
    const lp = (lx, lz, lift = 0) =>
      project(cam, farm.x + lx * cosA - lz * sinA, baseH + lift, farm.z + lx * sinA + lz * cosA);
    const centre = lp(0, 0);
    if (!centre || centre.d > 3200) continue;

    // Dirt apron under the buildings.
    quad(g, lp(-26, -20, .3), lp(30, -20, .3), lp(30, 22, .3), lp(-26, 22, .3), 'rgba(176,150,104,0.55)');

    // Barn: red walls, pale gabled roof, dark door.
    const halfW = 13;
    const halfD = 9;
    const barnH = 7;
    const sw = lp(-halfW, -halfD);
    const se = lp(halfW, -halfD);
    const ne = lp(halfW, halfD);
    const nw = lp(-halfW, halfD);
    const tsw = lp(-halfW, -halfD, barnH);
    const tse = lp(halfW, -halfD, barnH);
    const tne = lp(halfW, halfD, barnH);
    const tnw = lp(-halfW, halfD, barnH);
    const ridgeS = lp(0, -halfD, barnH + 4);
    const ridgeN = lp(0, halfD, barnH + 4);
    if (sw && se && ne && nw && tsw && tse && tne && tnw && ridgeS && ridgeN) {
      quad(g, sw, se, tse, tsw, '#b23a2c');
      quad(g, se, ne, tne, tse, '#93301f');
      quad(g, tsw, ridgeS, ridgeN, tnw, '#e8e2d4');
      quad(g, ridgeS, tse, tne, ridgeN, '#cfc6b2');
      g.fillStyle = '#5e2418';
      const doorW = (se.x - sw.x) * .3;
      const doorH = (sw.y - tsw.y) * .66;
      g.fillRect(sw.x + (se.x - sw.x) * .35, sw.y - doorH, doorW, doorH);
    }

    // Silo: a pale cylinder with a domed cap beside the barn.
    const siloFoot = lp(halfW + 8, -4);
    const siloTop = lp(halfW + 8, -4, 15);
    if (siloFoot && siloTop) {
      const siloW = clamp(500 / siloFoot.d, 1.5, 10);
      g.fillStyle = '#c8ccd2';
      g.fillRect(siloFoot.x - siloW / 2, siloTop.y, siloW, siloFoot.y - siloTop.y);
      g.fillStyle = '#9aa1a9';
      g.beginPath();
      g.arc(siloTop.x, siloTop.y, siloW / 2, Math.PI, 0);
      g.fill();
      g.strokeStyle = 'rgba(90,100,112,0.5)';
      g.lineWidth = 1;
      for (let band = 1; band < 4; band++) {
        const bandY = lerp(siloTop.y, siloFoot.y, band / 4);
        g.beginPath();
        g.moveTo(siloFoot.x - siloW / 2, bandY);
        g.lineTo(siloFoot.x + siloW / 2, bandY);
        g.stroke();
      }
    }

    // Hay bales: golden rounds scattered on the apron.
    g.fillStyle = '#d9b45c';
    for (const [bx, bz] of [[-18, 10], [-8, 16], [16, 14]]) {
      const bp = lp(bx, bz, 1.2);
      if (!bp) continue;
      const baleR = clamp(260 / bp.d, .8, 4.5);
      g.beginPath();
      g.arc(bp.x, bp.y, baleR, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Wind turbines on the shoulders: white towers, blades turning. */
function drawTurbines(g, cam, sim) {
  for (const turbine of sim.turbines) {
    const baseH = groundHeightAt(turbine.x, turbine.z);
    const foot = project(cam, turbine.x, baseH, turbine.z);
    const hub = project(cam, turbine.x, baseH + 46, turbine.z);
    if (!foot || !hub || foot.d > 5200) continue;

    g.strokeStyle = 'rgba(240,246,250,0.95)';
    g.lineWidth = clamp(900 / foot.d, 1.2, 4.5);
    g.beginPath();
    g.moveTo(foot.x, foot.y);
    g.lineTo(hub.x, hub.y);
    g.stroke();

    const bladeLen = clamp((21 / foot.d) * cam.focal, 4, 60);
    const rotor = turbine.phase + sim.time * .9;
    g.lineWidth = clamp(500 / foot.d, 1, 3);
    for (let i = 0; i < 3; i++) {
      const bladeAngle = rotor + i * ((Math.PI * 2) / 3);
      g.beginPath();
      g.moveTo(hub.x, hub.y);
      g.lineTo(hub.x + Math.cos(bladeAngle) * bladeLen, hub.y + Math.sin(bladeAngle) * bladeLen);
      g.stroke();
    }
    g.fillStyle = '#f4f8fb';
    g.beginPath();
    g.arc(hub.x, hub.y, Math.max(1.2, bladeLen * .07), 0, Math.PI * 2);
    g.fill();
  }
}

/** Cloud shadows: soft dark pools sliding over the fields. */
function drawCloudShadows(g, cam, sim) {
  for (const cloud of sim.clouds) {
    const drift = (sim.time * 3.2) % 4000;
    // Shadows fall a little east of their cloud.
    const shadowX = cloud.x + drift * .14 + 60;
    const groundH = groundHeightAt(shadowX, cloud.z);
    const pt = project(cam, shadowX, groundH + .6, cloud.z);
    if (!pt || pt.d > 4200) continue;
    const radius = (cloud.size / pt.d) * cam.focal * .85;
    if (radius < 4) continue;
    const grad = g.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, radius);
    grad.addColorStop(0, 'rgba(30,52,34,0.20)');
    grad.addColorStop(1, 'rgba(30,52,34,0)');
    g.fillStyle = grad;
    g.save();
    g.translate(pt.x, pt.y);
    g.scale(1, .32);
    g.translate(-pt.x, -pt.y);
    g.beginPath();
    g.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

/**
 * The plane's own shadow racing over the fields below — the
 * pilot's altimeter of last resort.
 */
function drawPlaneShadow(g, cam, sim) {
  const groundBelow = groundHeightAt(sim.x, sim.z);
  const heightAbove = sim.alt - groundBelow;
  if (heightAbove < 2 || heightAbove > 420) return;
  const centre = project(cam, sim.x + heightAbove * .22, groundBelow + .5, sim.z);
  const tipA = project(cam, sim.x - 6, groundBelow + .5, sim.z);
  const tipB = project(cam, sim.x + 6, groundBelow + .5, sim.z);
  if (!centre || !tipA || !tipB) return;
  const radius = Math.max(4, Math.abs(tipB.x - tipA.x) * .62);
  const alpha = clamp(.42 - heightAbove * .0011, .07, .42);
  const grad = g.createRadialGradient(centre.x, centre.y, 1, centre.x, centre.y, radius);
  grad.addColorStop(0, `rgba(24,40,24,${alpha})`);
  grad.addColorStop(1, 'rgba(24,40,24,0)');
  g.fillStyle = grad;
  g.save();
  g.translate(centre.x, centre.y);
  g.rotate(-sim.heading * .4);
  g.scale(1, .34);
  g.translate(-centre.x, -centre.y);
  g.beginPath();
  g.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Airfield dressing: a hangar with a curved roof, and a windsock. */
function drawAirfield(g, cam, sim) {
  const strip = WORLD.runway;
  const hangarX = strip.x + 95;
  const hangarZ = strip.z + 130;
  const baseH = groundHeightAt(hangarX, hangarZ);
  const halfW = 58 / 2;
  const halfD = 40 / 2;
  const hangarH = 15;
  const c = {
    sw: project(cam, hangarX - halfW, baseH, hangarZ - halfD),
    se: project(cam, hangarX + halfW, baseH, hangarZ - halfD),
    ne: project(cam, hangarX + halfW, baseH, hangarZ + halfD),
    nw: project(cam, hangarX - halfW, baseH, hangarZ + halfD),
    tsw: project(cam, hangarX - halfW, baseH + hangarH, hangarZ - halfD),
    tse: project(cam, hangarX + halfW, baseH + hangarH, hangarZ - halfD),
    tne: project(cam, hangarX + halfW, baseH + hangarH, hangarZ + halfD),
    tnw: project(cam, hangarX - halfW, baseH + hangarH, hangarZ + halfD),
    ridgeS: project(cam, hangarX, baseH + hangarH + 7, hangarZ - halfD),
    ridgeN: project(cam, hangarX, baseH + hangarH + 7, hangarZ + halfD),
  };
  if (
    c.sw && c.se && c.ne && c.nw &&
    c.tsw && c.tse && c.tne && c.tnw &&
    c.ridgeS && c.ridgeN
  ) {
    quad(g, c.sw, c.se, c.tse, c.tsw, '#8d9aa6');
    quad(g, c.se, c.ne, c.tne, c.tse, '#75828e');
    quad(g, c.tsw, c.ridgeS, c.ridgeN, c.tnw, '#5f6d7a');
    quad(g, c.ridgeS, c.tse, c.tne, c.ridgeN, '#6d7c8a');
    // Hangar doors on the south face.
    g.fillStyle = '#46525e';
    const doorW = (c.se.x - c.sw.x) * .24;
    const doorH = (c.sw.y - c.tsw.y) * .72;
    g.fillRect(c.sw.x + (c.se.x - c.sw.x) * .14, c.sw.y - doorH, doorW, doorH);
    g.fillRect(c.sw.x + (c.se.x - c.sw.x) * .6, c.sw.y - doorH, doorW, doorH);
  }

  // Windsock: pole plus an orange cone streaming with the wind.
  const sockX = strip.x - 52;
  const sockZ = strip.z + 40;
  const sockBase = groundHeightAt(sockX, sockZ);
  const sockFoot = project(cam, sockX, sockBase, sockZ);
  const sockTop = project(cam, sockX, sockBase + 9, sockZ);
  if (sockFoot && sockTop) {
    g.strokeStyle = '#e8ecf0';
    g.lineWidth = Math.max(1, 60 / sockFoot.d);
    g.beginPath();
    g.moveTo(sockFoot.x, sockFoot.y);
    g.lineTo(sockTop.x, sockTop.y);
    g.stroke();
    const streamLen = 3.4 + Math.sin(sim.time * 2.6) * .5;
    const sockTip = project(
      cam,
      sockX + streamLen,
      sockBase + 8.4 + Math.sin(sim.time * 3.4) * .3,
      sockZ,
    );
    if (sockTip) {
      g.fillStyle = '#f07f2e';
      g.beginPath();
      g.moveTo(sockTop.x, sockTop.y - 2);
      g.lineTo(sockTip.x, sockTip.y);
      g.lineTo(sockTop.x, sockTop.y + 2);
      g.closePath();
      g.fill();
    }
  }
}

/** Cumulus clouds: soft overlapping puffs, farthest first. */
function drawClouds(g, cam, sim) {
  const sorted = [...sim.clouds].sort((a, b) => {
    const distA = Math.hypot(a.x - cam.camX, a.z - cam.camZ);
    const distB = Math.hypot(b.x - cam.camX, b.z - cam.camZ);
    return distB - distA;
  });

  for (const cloud of sorted) {
    const drift = (sim.time * 3.2) % 4000;
    const cloudX = cloud.x + drift * .14;
    const centre = project(cam, cloudX, cloud.alt, cloud.z);
    if (!centre || centre.d > 6000) continue;
    const scale = (cloud.size / centre.d) * cam.focal * .5;
    if (scale < 3) continue;

    // At golden hour the cumulus catch warm light on top and
    // shade violet underneath.
    const warmth = sim.mission.sky.warm;
    const underside = warmth > .4 ? 'rgba(146,124,158,0.55)' : 'rgba(178,196,220,0.55)';
    const lit = warmth > .4 ? 'rgba(255,226,188,0.88)' : 'rgba(255,255,255,0.85)';

    g.fillStyle = underside;
    g.beginPath();
    g.ellipse(centre.x, centre.y + scale * .2, scale * 1.02, scale * .3, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = lit;
    for (let i = 0; i < cloud.puffs; i++) {
      const offX = (hashCell(Math.round(cloud.seed), i) - .5) * scale * 1.6;
      const offY = (hashCell(i, Math.round(cloud.seed)) - .5) * scale * .34;
      const puffR = scale * (.34 + hashCell(i * 3, Math.round(cloud.seed)) * .24);
      g.beginPath();
      g.ellipse(centre.x + offX, centre.y + offY, puffR * 1.45, puffR * .6, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/**
 * The ring course: the next ring glows gold with a light pillar;
 * later rings wait their turn in teal.
 */
function drawRings(g, cam, sim) {
  const drawOrder = sim.rings
    .map((gate, index) => ({ gate, index }))
    .filter(({ gate }) => !gate.passed && !gate.missed)
    .sort(
      (a, b) =>
        Math.hypot(b.gate.x - cam.camX, b.gate.z - cam.camZ) -
        Math.hypot(a.gate.x - cam.camX, a.gate.z - cam.camZ),
    );

  for (const { gate, index } of drawOrder) {
    const centre = project(cam, gate.x, gate.alt, gate.z);
    if (!centre) continue;
    const isNext = index === sim.ringIndex;
    const radiusPx = (gate.radius / centre.d) * cam.focal;
    if (radiusPx < 2) continue;

    if (isNext) {
      // A light pillar from the fields up to the ring, findable from afar.
      const foot = project(cam, gate.x, groundHeightAt(gate.x, gate.z), gate.z);
      if (foot) {
        const pillarGrad = g.createLinearGradient(0, centre.y, 0, foot.y);
        pillarGrad.addColorStop(0, 'rgba(255,210,90,0.30)');
        pillarGrad.addColorStop(1, 'rgba(255,210,90,0.02)');
        g.fillStyle = pillarGrad;
        const pillarHalf = Math.max(2, radiusPx * .16);
        g.fillRect(centre.x - pillarHalf, centre.y, pillarHalf * 2, foot.y - centre.y);
      }
    }

    const pulse = isNext ? 1 + Math.sin(sim.time * 4) * .045 : 1;

    // A soft inner glow so the gate reads as a doorway of light.
    if (isNext) {
      const glow = g.createRadialGradient(
        centre.x, centre.y, radiusPx * .1,
        centre.x, centre.y, radiusPx,
      );
      glow.addColorStop(0, 'rgba(255,220,120,0.05)');
      glow.addColorStop(.8, 'rgba(255,210,90,0.13)');
      glow.addColorStop(1, 'rgba(255,210,90,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(centre.x, centre.y, radiusPx * pulse, 0, Math.PI * 2);
      g.fill();
    }

    g.save();
    g.shadowBlur = isNext ? 26 : 8;
    g.shadowColor = isNext ? '#ffcf5e' : '#3fd8c8';
    g.strokeStyle = isNext ? '#ffd35e' : 'rgba(63,216,200,0.75)';
    g.lineWidth = clamp(radiusPx * .14, 2, 16);
    g.beginPath();
    g.arc(centre.x, centre.y, radiusPx * pulse, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    g.strokeStyle = isNext ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.35)';
    g.lineWidth = clamp(radiusPx * .05, 1, 5);
    g.beginPath();
    g.arc(centre.x, centre.y, radiusPx * pulse * .86, 0, Math.PI * 2);
    g.stroke();

    if (isNext && radiusPx > 12) {
      // Marching dashes just outside the rim, turning slowly.
      g.save();
      g.strokeStyle = 'rgba(255,233,168,0.85)';
      g.lineWidth = clamp(radiusPx * .045, 1.2, 4);
      g.setLineDash([radiusPx * .34, radiusPx * .22]);
      g.lineDashOffset = -sim.time * radiusPx * .55;
      g.beginPath();
      g.arc(centre.x, centre.y, radiusPx * pulse * 1.09, 0, Math.PI * 2);
      g.stroke();
      g.restore();

      // Sparkles orbiting the gate like fireflies in the slipstream.
      g.fillStyle = 'rgba(255,240,190,0.9)';
      for (let i = 0; i < 5; i++) {
        const orbit = sim.time * 1.7 + i * ((Math.PI * 2) / 5);
        const sx = centre.x + Math.cos(orbit) * radiusPx * 1.02;
        const sy = centre.y + Math.sin(orbit) * radiusPx * 1.02;
        const sparkR = clamp(radiusPx * .05, 1, 3.4);
        g.beginPath();
        g.arc(sx, sy, sparkR, 0, Math.PI * 2);
        g.fill();
      }
    }

    // Ring number tag above the rim.
    if (radiusPx > 16) {
      g.fillStyle = isNext ? '#ffe9a8' : 'rgba(220,255,250,0.8)';
      g.font = `700 ${clamp(radiusPx * .42, 10, 30)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillText(String(index + 1), centre.x, centre.y - radiusPx * pulse - 8);
    }
  }
}

/** Friendly traffic and the bird flock: small life in the valley sky. */
function drawTraffic(g, cam, sim) {
  for (const tp of sim.traffic.planes) {
    const orbit = tp.phase + sim.time * tp.speed;
    const px = tp.cx + Math.cos(orbit) * tp.radius;
    const pz = tp.cz + Math.sin(orbit) * tp.radius;
    const pt = project(cam, px, tp.alt, pz);
    if (!pt || pt.d > 4200) continue;
    const size = clamp((16 / pt.d) * cam.focal, 3, 46);
    drawTrafficPlane(g, pt.x, pt.y, size, Math.sign(tp.speed) * .5, tp.colour);
  }

  // Birds circle the river bend south of town.
  const flockX = riverCenterAt(900) + Math.cos(sim.time * .11) * 130;
  const flockZ = 900 + Math.sin(sim.time * .11) * 130;
  g.strokeStyle = 'rgba(30,40,55,0.85)';
  g.lineWidth = 1.6;
  for (const bird of sim.traffic.birds) {
    const pt = project(
      cam,
      flockX + bird.offset,
      bird.alt + Math.sin(sim.time * .9 + bird.phase) * 3,
      flockZ + bird.offset * .6,
    );
    if (!pt || pt.d > 1600) continue;
    const flap = Math.sin(sim.time * 9 + bird.phase) * 3.2;
    const scale = clamp(260 / pt.d, 1.4, 6);
    g.beginPath();
    g.moveTo(pt.x - scale, pt.y + flap * .4);
    g.quadraticCurveTo(pt.x - scale * .4, pt.y - flap, pt.x, pt.y);
    g.quadraticCurveTo(pt.x + scale * .4, pt.y - flap, pt.x + scale, pt.y + flap * .4);
    g.stroke();
  }
}

/** Wingtip contrails traced from the recorded flight path. */
function drawContrails(g, cam, sim) {
  if (sim.trail.length < 4) return;
  g.strokeStyle = 'rgba(255,255,255,0.34)';
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    let started = false;
    for (const tp of sim.trail) {
      const age = sim.time - tp.t;
      if (age > 1.7) continue;
      const pt = project(cam, tp.x, tp.alt, tp.z);
      if (!pt) continue;
      const lateral = s * clamp(900 / pt.d, 2, 26);
      if (!started) {
        g.moveTo(pt.x + lateral, pt.y);
        started = true;
      } else {
        g.lineTo(pt.x + lateral, pt.y);
      }
    }
    g.lineWidth = 1.6;
    g.stroke();
  }
}

/** The effects layer: sparks, smoke and shockwaves. */
function drawParticles(g, cam, sim) {
  const fx = sim.fx;
  if (!fx) return;
  for (const p of fx.particles) {
    const frac = p.life / p.ttl;
    const pt = project(cam, p.x, p.y, p.z);
    if (!pt) continue;

    if (p.kind === 'wave') {
      const waveR = ((p.size * (1 + frac * .9)) / pt.d) * cam.focal;
      g.strokeStyle = `rgba(${p.colour},${(1 - frac) * .8})`;
      g.lineWidth = clamp(waveR * .06, 1, 5);
      g.beginPath();
      g.arc(pt.x, pt.y, waveR, 0, Math.PI * 2);
      g.stroke();
      continue;
    }

    const sizePx = clamp((p.size / pt.d) * cam.focal, .8, 26);
    if (p.kind === 'spark') {
      g.save();
      g.shadowBlur = sizePx * 2.2;
      g.shadowColor = `rgba(${p.colour},0.9)`;
      g.fillStyle = `rgba(${p.colour},${1 - frac * frac})`;
      g.beginPath();
      g.arc(pt.x, pt.y, sizePx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    } else {
      const grownR = sizePx * (1 + frac * 2.6);
      const grad = g.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, grownR);
      grad.addColorStop(0, `rgba(${p.colour},${.34 * (1 - frac)})`);
      grad.addColorStop(1, `rgba(${p.colour},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(pt.x, pt.y, grownR, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Speed streaks at the frame edges when the plane is really moving. */
function drawSpeedStreaks(g, cam, sim) {
  if (sim.speed < 122) return;
  const strength = clamp((sim.speed - 122) / 55, 0, 1);
  const W = cam.width;
  const H = cam.height;
  const tick = Math.floor(sim.time * 24);
  g.strokeStyle = `rgba(255,255,255,${.05 + strength * .09})`;
  g.lineCap = 'round';
  const count = Math.round(6 + strength * 12);
  for (let i = 0; i < count; i++) {
    const angle = hashCell(i, tick) * Math.PI * 2;
    const radius = Math.min(W, H) * (.34 + hashCell(tick, i) * .22);
    const sx = cam.cx + Math.cos(angle) * radius * 1.35;
    const sy = cam.cy + Math.sin(angle) * radius;
    const len = 14 + strength * 30 * hashCell(i * 3, tick);
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + Math.cos(angle) * len, sy + Math.sin(angle) * len * .7);
    g.stroke();
  }
}

/** A whisper of vignette, so the frame feels photographed. */
function drawVignette(g, cam) {
  const W = cam.width;
  const H = cam.height;
  const grad = g.createRadialGradient(
    cam.cx, cam.cy, Math.min(W, H) * .42,
    cam.cx, cam.cy, Math.max(W, H) * .72,
  );
  grad.addColorStop(0, 'rgba(4,10,20,0)');
  grad.addColorStop(1, 'rgba(4,10,20,0.17)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}

/**
 * Paint the whole scene for one frame: sky, ground, river and
 * road, runway, town, clouds, rings, traffic, contrails, then the
 * player's own aircraft (or cockpit frame) in front.
 */
export function drawScene(g, sim, viewName) {
  const cam = makeCamera(sim, g.canvas.width, g.canvas.height, viewName);
  drawSky(g, cam, sim);
  drawGround(g, cam, sim);
  drawRibbon(g, cam, sim, riverCenterAt, RIVER_HALF_WIDTH + 7, '#2f6d9e', null);
  drawRibbon(g, cam, sim, riverCenterAt, RIVER_HALF_WIDTH, '#3f8fd2', null);
  drawRiverSparkle(g, cam, sim);
  drawRibbon(g, cam, sim, roadCenterAt, ROAD_HALF_WIDTH, '#565d66', '#e8e4d2');
  drawRoadCars(g, cam, sim);
  drawCloudShadows(g, cam, sim);
  drawRunway(g, cam, sim);
  drawAirfield(g, cam, sim);
  drawFarms(g, cam, sim);
  drawTrees(g, cam, sim);
  drawTown(g, cam, sim);
  drawTurbines(g, cam, sim);
  if (viewName !== 'cockpit') drawPlaneShadow(g, cam, sim);
  drawClouds(g, cam, sim);
  drawRings(g, cam, sim);
  drawTraffic(g, cam, sim);
  drawContrails(g, cam, sim);
  drawParticles(g, cam, sim);
  drawSpeedStreaks(g, cam, sim);
  drawPlayerPlane(g, cam, sim, viewName);
  drawVignette(g, cam);
  return cam;
}
