// The valley painter: a pseudo-3D chase camera over patchwork fields.
//
// World points pass through a pinhole camera that sits behind the
// plane — or in the seat — and rolls partly with it, so banking
// tilts the horizon while the aircraft still visibly banks against
// it. Every shape is a canvas path: no images, no network.

import { WORLD } from './config.js';
import {
  FIELD_CELL,
  fieldColourAt,
  groundHeightAt,
  riverCenterAt,
  roadCenterAt,
  RIVER_HALF_WIDTH,
  ROAD_HALF_WIDTH,
} from './terrain.js';
import { clamp, hashCell, lerp, noise1 } from './random.js';
import { drawPlayerPlane, drawTrafficPlane } from './plane.js';

/** Camera offsets for the two views: behind the tail, or in the seat. */
export const CAMERAS = {
  chase: { back: 27, up: 7.5, rollFollow: 0.55 },
  cockpit: { back: 1.5, up: 2.4, rollFollow: 0.85 },
};

/** Build the per-frame camera from the flight state and canvas size. */
export function makeCamera(flight, width, height, viewName) {
  const offsets = CAMERAS[viewName] || CAMERAS.chase;
  const sinH = Math.sin(flight.heading);
  const cosH = Math.cos(flight.heading);
  return {
    width,
    height,
    cx: width / 2,
    cy: height * 0.46,
    focal: height * 1.05,
    camX: flight.x - sinH * offsets.back,
    camZ: flight.z - cosH * offsets.back,
    camAlt: flight.alt + offsets.up,
    sinH,
    cosH,
    pitchShift: Math.tan(flight.pitch) * height * 0.5,
    rollCam: flight.roll * offsets.rollFollow,
    viewName,
  };
}

/**
 * Project a world point into screen space, or return null when it
 * sits behind the camera. Screen points carry `d`, the forward
 * distance, for haze calculations.
 */
export function project(camera, worldX, worldY, worldZ) {
  const deltaX = worldX - camera.camX;
  const deltaZ = worldZ - camera.camZ;
  const forward = deltaX * camera.sinH + deltaZ * camera.cosH;
  if (forward < 2) return null;
  const rightward = deltaX * camera.cosH - deltaZ * camera.sinH;
  let screenX = camera.cx + (rightward / forward) * camera.focal;
  let screenY =
    camera.cy -
    ((worldY - camera.camAlt) / forward) * camera.focal +
    camera.pitchShift;
  if (camera.rollCam !== 0) {
    const relX = screenX - camera.cx;
    const relY = screenY - camera.cy;
    const cosRoll = Math.cos(-camera.rollCam);
    const sinRoll = Math.sin(-camera.rollCam);
    screenX = camera.cx + relX * cosRoll - relY * sinRoll;
    screenY = camera.cy + relX * sinRoll + relY * cosRoll;
  }
  return { x: screenX, y: screenY, d: forward };
}

/** Parse a '#rrggbb' or 'rgb(r,g,b)' colour into [r, g, b]. */
function parseRgb(colourText) {
  if (colourText.startsWith('#')) {
    const packed = parseInt(colourText.slice(1), 16);
    return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255];
  }
  const channels = colourText.match(/\d+/g) || [0, 0, 0];
  return [Number(channels[0]), Number(channels[1]), Number(channels[2])];
}

/** Blend two colours ('#rrggbb' or 'rgb(...)') by t in [0, 1]. */
function blendColours(colourA, colourB, amount) {
  const from = parseRgb(colourA);
  const to = parseRgb(colourB);
  const red = Math.round(lerp(from[0], to[0], amount));
  const green = Math.round(lerp(from[1], to[1], amount));
  const blue = Math.round(lerp(from[2], to[2], amount));
  return `rgb(${red},${green},${blue})`;
}

/** Push a colour toward the horizon haze as distance grows. */
function applyHaze(hexColour, distance, hazeColour) {
  const blendAmount = clamp((distance - 1400) / 5600, 0, 0.45);
  if (blendAmount <= 0) return hexColour;
  return blendColours(hexColour, hazeColour, blendAmount);
}

/** Fill a projected quad; silently skip it when a corner is behind. */
function fillQuad(ctx, cornerA, cornerB, cornerC, cornerD, fillStyle) {
  if (!cornerA || !cornerB || !cornerC || !cornerD) return;
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(cornerA.x, cornerA.y);
  ctx.lineTo(cornerB.x, cornerB.y);
  ctx.lineTo(cornerC.x, cornerC.y);
  ctx.lineTo(cornerD.x, cornerD.y);
  ctx.closePath();
  ctx.fill();
}

/**
 * The sky: mission gradient, the sun with its glow and flare
 * ghosts, high cirrus, and three parallax mountain layers.
 */
function paintSky(ctx, camera, flight) {
  const frameW = camera.width;
  const frameH = camera.height;
  const skyPalette = flight.mission.sky;

  const skyGradient = ctx.createLinearGradient(0, 0, 0, frameH * 0.72);
  skyGradient.addColorStop(0, skyPalette.top);
  skyGradient.addColorStop(0.55, skyPalette.mid);
  skyGradient.addColorStop(1, skyPalette.horizon);
  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, frameW, frameH);

  // The sun holds a fixed azimuth in the east-north-east, so
  // turning the plane sweeps it across the sky.
  const sunAzimuth = 0.7;
  let sunRelative = sunAzimuth - flight.heading;
  while (sunRelative > Math.PI) sunRelative -= Math.PI * 2;
  while (sunRelative < -Math.PI) sunRelative += Math.PI * 2;
  if (Math.abs(sunRelative) < 1.35) {
    const sunX = camera.cx + Math.tan(sunRelative) * camera.focal;
    const sunY = camera.cy - camera.focal * 0.34 + camera.pitchShift;

    // A broad warm wash first, so that quarter of sky feels sunlit.
    const wash = ctx.createRadialGradient(
      sunX,
      sunY,
      10,
      sunX,
      sunY,
      frameH * 0.95,
    );
    wash.addColorStop(0, `rgba(255,236,180,${0.22 + skyPalette.warm * 0.22})`);
    wash.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(sunX - frameH * 0.95, sunY - frameH * 0.95, frameH * 1.9, frameH * 1.9);

    const glow = ctx.createRadialGradient(
      sunX,
      sunY,
      4,
      sunX,
      sunY,
      frameH * 0.42,
    );
    glow.addColorStop(0, 'rgba(255,244,190,0.85)');
    glow.addColorStop(0.25, 'rgba(255,230,160,0.35)');
    glow.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - frameH * 0.42, sunY - frameH * 0.42, frameH * 0.84, frameH * 0.84);

    ctx.fillStyle = skyPalette.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, frameH * 0.032, 0, Math.PI * 2);
    ctx.fill();

    // Two faint flare ghosts along the sun-to-centre axis.
    for (const ghostT of [0.42, 0.78]) {
      const ghostX = sunX + (camera.cx - sunX) * ghostT;
      const ghostY = sunY + (camera.cy - sunY) * ghostT;
      ctx.strokeStyle = 'rgba(255,240,200,0.13)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(ghostX, ghostY, frameH * (0.02 + ghostT * 0.025), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  paintCirrus(ctx, camera, flight);

  // Where flat ground at the view distance lands on screen: the
  // base line the mountain layers stand on.
  const farPoint = project(
    camera,
    camera.camX + camera.sinH * WORLD.viewDistance,
    0,
    camera.camZ + camera.cosH * WORLD.viewDistance,
  );
  const horizonBaseY = farPoint ? farPoint.y : camera.cy + camera.pitchShift;
  paintMountainLayer(ctx, camera, flight, horizonBaseY, 0.115, '#7d9cc4', 1.1, false);
  paintMountainLayer(ctx, camera, flight, horizonBaseY, 0.085, '#5b7fae', 1.9, false);
  paintMountainLayer(ctx, camera, flight, horizonBaseY, 0.05, '#46648c', 3.1, true);

  // A soft haze band over the junction melts ridge and fields together.
  const hazeBand = ctx.createLinearGradient(
    0,
    horizonBaseY - frameH * 0.055,
    0,
    horizonBaseY + frameH * 0.045,
  );
  hazeBand.addColorStop(0, 'rgba(207,233,247,0)');
  hazeBand.addColorStop(0.55, 'rgba(207,233,247,0.2)');
  hazeBand.addColorStop(1, 'rgba(207,233,247,0)');
  ctx.fillStyle = hazeBand;
  ctx.fillRect(0, horizonBaseY - frameH * 0.055, frameW, frameH * 0.1);
}

/** High cirrus: long thin streaks far above the cumulus. */
function paintCirrus(ctx, camera, flight) {
  const frameW = camera.width;
  const frameH = camera.height;
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  for (let streak = 0; streak < 6; streak += 1) {
    const streakX = ((flight.time * 1.1 + streak * 373) % (frameW * 1.5)) - frameW * 0.25;
    const streakY =
      frameH * (0.06 + hashCell(streak, 77) * 0.2) + camera.pitchShift * 0.6;
    const streakLength = frameW * (0.16 + hashCell(streak, 31) * 0.22);
    ctx.beginPath();
    ctx.ellipse(
      streakX,
      streakY,
      streakLength,
      frameH * 0.008 + hashCell(streak, 9) * frameH * 0.008,
      -0.03,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

/**
 * One parallax mountain layer: faceted slopes lit on their eastern
 * faces, with snow caps on the tallest peaks when asked.
 */
function paintMountainLayer(
  ctx,
  camera,
  flight,
  baseY,
  heightFraction,
  baseColour,
  parallaxFactor,
  withSnow,
) {
  const frameW = camera.width;
  const frameH = camera.height;
  const scrollOffset = flight.heading * parallaxFactor * 10;

  const ridgePoints = [];
  for (let screenX = -20; screenX <= frameW + 20; screenX += 26) {
    const sampleT = (screenX / frameW) * 9 + scrollOffset;
    const peakHeight =
      (noise1(sampleT, withSnow ? 21 : 13) * 0.65 +
        noise1(sampleT * 2.7, 5) * 0.35) *
      frameH *
      heightFraction *
      2.2;
    ridgePoints.push({ x: screenX, y: baseY - peakHeight, peak: peakHeight });
  }

  // Slopes facing the eastern sun catch light; the others fall dark.
  const litFace = blendColours(baseColour, '#ffffff', 0.16);
  const darkFace = blendColours(baseColour, '#16283e', 0.22);
  for (let idx = 0; idx < ridgePoints.length - 1; idx += 1) {
    const pointA = ridgePoints[idx];
    const pointB = ridgePoints[idx + 1];
    ctx.fillStyle = pointB.y < pointA.y ? litFace : darkFace;
    ctx.beginPath();
    ctx.moveTo(pointA.x, baseY + 30);
    ctx.lineTo(pointA.x, pointA.y);
    ctx.lineTo(pointB.x, pointB.y);
    ctx.lineTo(pointB.x, baseY + 30);
    ctx.closePath();
    ctx.fill();
  }

  if (withSnow) {
    ctx.fillStyle = 'rgba(245,250,255,0.92)';
    for (let idx = 1; idx < ridgePoints.length - 1; idx += 1) {
      const peak = ridgePoints[idx];
      const isSummit =
        peak.peak > frameH * 0.085 &&
        peak.y < ridgePoints[idx - 1].y &&
        peak.y < ridgePoints[idx + 1].y;
      if (!isSummit) continue;
      ctx.beginPath();
      ctx.moveTo(peak.x - 13, peak.y + 11);
      ctx.lineTo(peak.x, peak.y - 1);
      ctx.lineTo(peak.x + 13, peak.y + 11);
      ctx.lineTo(peak.x + 5, peak.y + 7);
      ctx.lineTo(peak.x, peak.y + 12);
      ctx.lineTo(peak.x - 5, peak.y + 7);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * The patchwork ground: bands of field cells from the nose to the
 * horizon, every corner lifted by the real terrain height so the
 * hills carry relief.
 */
function paintGround(ctx, camera, flight) {
  const hazeColour = flight.mission.sky.horizon;

  // Underlay first: hazed field colour from the horizon down, so
  // no sky ever shows through at the far bands or frame edges. Its
  // top edge follows the rolled horizon, not a straight line.
  const farPointAt = (lateral) =>
    project(
      camera,
      camera.camX + camera.sinH * WORLD.viewDistance + camera.cosH * lateral,
      0,
      camera.camZ + camera.cosH * WORLD.viewDistance - camera.sinH * lateral,
    );
  const farLeft = farPointAt(-Math.tan(0.9) * WORLD.viewDistance);
  const farRight = farPointAt(Math.tan(0.9) * WORLD.viewDistance);
  ctx.fillStyle = applyHaze('#5d8a58', 3000, hazeColour);
  ctx.beginPath();
  ctx.moveTo(-4, (farLeft ? farLeft.y : camera.cy) - 3);
  ctx.lineTo(camera.width + 4, (farRight ? farRight.y : camera.cy) - 3);
  ctx.lineTo(camera.width + 4, camera.height + 4);
  ctx.lineTo(-4, camera.height + 4);
  ctx.closePath();
  ctx.fill();

  const distanceBands = [];
  let bandStart = 10;
  while (bandStart < WORLD.viewDistance) {
    const bandEnd = bandStart + Math.max(6, bandStart * 0.12);
    distanceBands.push([bandStart, bandEnd]);
    bandStart = bandEnd;
  }

  // Lateral cells are spaced by view angle rather than metres, so
  // each cell covers about the same screen width and the frame
  // edges never streak. The field of view reaches past the screen
  // corners so a hard bank never bares the underlay.
  const halfFieldOfView = 0.97;
  const cellsAcross = 50;

  for (let bandIdx = distanceBands.length - 1; bandIdx >= 0; bandIdx -= 1) {
    const [nearDist, farDist] = distanceBands[bandIdx];
    for (let cellIdx = 0; cellIdx < cellsAcross; cellIdx += 1) {
      const angle0 = -halfFieldOfView + (cellIdx / cellsAcross) * halfFieldOfView * 2;
      const angle1 =
        -halfFieldOfView + ((cellIdx + 1) / cellsAcross) * halfFieldOfView * 2;

      const projectedCorners = [
        [Math.tan(angle0) * nearDist, nearDist],
        [Math.tan(angle1) * nearDist, nearDist],
        [Math.tan(angle1) * farDist, farDist],
        [Math.tan(angle0) * farDist, farDist],
      ].map(([lateral, distance]) => {
        const worldX = camera.camX + camera.sinH * distance + camera.cosH * lateral;
        const worldZ = camera.camZ + camera.cosH * distance - camera.sinH * lateral;
        return project(camera, worldX, groundHeightAt(worldX, worldZ), worldZ);
      });

      const midDistance = (nearDist + farDist) / 2;
      const midLateral = Math.tan((angle0 + angle1) / 2) * midDistance;
      const midX = camera.camX + camera.sinH * midDistance + camera.cosH * midLateral;
      const midZ = camera.camZ + camera.cosH * midDistance - camera.sinH * midLateral;

      // Rising ground darkens toward forest green so the hills read
      // as wooded slopes; only the highest far ridges blue off, and
      // gently, so the patchwork still reads through the distance.
      const midHeight = groundHeightAt(midX, midZ);
      const baseColour = fieldColourAt(midX, midZ);
      const cellCol = Math.floor(midX / FIELD_CELL);
      const cellRow = Math.floor(midZ / FIELD_CELL);
      const brightnessJitter = hashCell(cellCol * 3 + 1, cellRow * 5 + 2);
      let cellColour = blendColours(
        baseColour,
        brightnessJitter > 0.5 ? '#ffffff' : '#20301a',
        Math.abs(brightnessJitter - 0.5) * 0.16,
      );
      if (midHeight > 16) {
        cellColour = blendColours(
          cellColour,
          '#527a42',
          clamp((midHeight - 16) / 85, 0, 0.5),
        );
      }
      if (midHeight > 55 && nearDist > 1400) {
        const blueAmount =
          clamp((midHeight - 55) / 70, 0, 0.34) *
          clamp((nearDist - 1400) / 2600, 0, 1);
        cellColour = blendColours(cellColour, '#64809f', blueAmount);
      }

      fillQuad(
        ctx,
        projectedCorners[0],
        projectedCorners[1],
        projectedCorners[2],
        projectedCorners[3],
        applyHaze(cellColour, nearDist, hazeColour),
      );
      paintFieldDetail(ctx, projectedCorners, cellCol, cellRow, nearDist, baseColour);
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
function paintFieldDetail(ctx, corners, cellCol, cellRow, nearDist, cellColour) {
  if (!corners[0] || !corners[1] || !corners[2] || !corners[3]) return;
  const [nearLeft, nearRight, farRight, farLeft] = corners;
  const interpolate = (pointA, pointB, amount) => ({
    x: lerp(pointA.x, pointB.x, amount),
    y: lerp(pointA.y, pointB.y, amount),
  });

  // A pond in the rare wet cell: a soft ellipse of sky-blue water.
  const pondRoll =
    hashCell(cellCol * 31 + 7, cellRow * 17 + 3) * 0.6 +
    hashCell(cellCol * 13 + 1, cellRow * 29 + 5) * 0.4;
  if (nearDist < 1500 && pondRoll > 0.965) {
    const pondX = (nearLeft.x + farRight.x) / 2;
    const pondY = (nearLeft.y + farRight.y) / 2;
    const pondRadiusX = Math.abs(farRight.x - nearLeft.x) * 0.24;
    const pondRadiusY = Math.max(1.5, Math.abs(farRight.y - nearLeft.y) * 0.24);
    ctx.fillStyle = '#5ea8dd';
    ctx.beginPath();
    ctx.ellipse(pondX, pondY, pondRadiusX, pondRadiusY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,250,255,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(
      pondX - pondRadiusX * 0.25,
      pondY - pondRadiusY * 0.3,
      pondRadiusX * 0.4,
      pondRadiusY * 0.35,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    return;
  }

  if (nearDist >= 750) return;

  // Crop rows only on ploughed browns and golds, and only a whisper.
  const isPloughed = ['#d9b45c', '#b98d4f', '#c9bd5f', '#c4a35a'].includes(cellColour);
  const cropRoll = hashCell(cellCol * 7 + 4, cellRow * 3 + 8);
  if (isPloughed && cropRoll > 0.45) {
    ctx.strokeStyle = 'rgba(90,64,30,0.10)';
    ctx.lineWidth = 1;
    for (const rowT of [0.3, 0.5, 0.7]) {
      const nearPoint = interpolate(nearLeft, nearRight, rowT);
      const farPoint = interpolate(farLeft, farRight, rowT);
      ctx.beginPath();
      ctx.moveTo(
        lerp(nearPoint.x, farPoint.x, 0.18),
        lerp(nearPoint.y, farPoint.y, 0.18),
      );
      ctx.lineTo(
        lerp(nearPoint.x, farPoint.x, 0.82),
        lerp(nearPoint.y, farPoint.y, 0.82),
      );
      ctx.stroke();
    }
  }

  // A hedgerow along the far boundary of some fields: a thick
  // dark-green seam, broken per cell so seams never rule one line
  // across the whole valley.
  if (hashCell(cellCol + cellRow * 131, cellRow - cellCol * 57) > 0.86) {
    ctx.strokeStyle = 'rgba(34,66,32,0.5)';
    ctx.lineWidth = clamp(900 / nearDist, 1.2, 4);
    ctx.beginPath();
    ctx.moveTo(lerp(farLeft.x, farRight.x, 0.08), lerp(farLeft.y, farRight.y, 0.08));
    ctx.lineTo(lerp(farLeft.x, farRight.x, 0.92), lerp(farLeft.y, farRight.y, 0.92));
    ctx.stroke();
  }

  // Grass speckle on the nearest ground, so a low pass never
  // crosses one flat wash of colour.
  if (nearDist < 300) {
    ctx.strokeStyle = 'rgba(40,70,30,0.28)';
    ctx.lineWidth = 1.2;
    for (let blade = 0; blade < 5; blade += 1) {
      const acrossU = hashCell(cellCol * 19 + blade, cellRow * 23);
      const depthV = hashCell(cellCol * 23, cellRow * 19 + blade);
      const bladeTop = interpolate(
        interpolate(nearLeft, nearRight, acrossU),
        interpolate(farLeft, farRight, acrossU),
        depthV,
      );
      ctx.beginPath();
      ctx.moveTo(bladeTop.x, bladeTop.y);
      ctx.lineTo(bladeTop.x + 1.5, bladeTop.y - 3.5);
      ctx.stroke();
    }
  }

  // The faintest cell seam, nearest ground only.
  if (nearDist < 420) {
    ctx.strokeStyle = 'rgba(30,50,25,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(nearLeft.x, nearLeft.y);
    ctx.lineTo(nearRight.x, nearRight.y);
    ctx.stroke();
  }
}

/** A world-space ribbon (river or road) as projected quads along Z. */
function paintRibbon(ctx, camera, flight, centreAt, halfWidth, ribbonColour, dashColour) {
  const hazeColour = flight.mission.sky.horizon;
  const firstZ = Math.floor((camera.camZ - 200) / 60) * 60;
  for (let depth = firstZ; depth < camera.camZ + WORLD.viewDistance; depth += 60) {
    const centreNear = centreAt(depth);
    const centreFar = centreAt(depth + 60);
    const segment = [
      project(
        camera,
        centreNear - halfWidth,
        groundHeightAt(centreNear - halfWidth, depth) + 0.4,
        depth,
      ),
      project(
        camera,
        centreNear + halfWidth,
        groundHeightAt(centreNear + halfWidth, depth) + 0.4,
        depth,
      ),
      project(
        camera,
        centreFar + halfWidth,
        groundHeightAt(centreFar + halfWidth, depth + 60) + 0.4,
        depth + 60,
      ),
      project(
        camera,
        centreFar - halfWidth,
        groundHeightAt(centreFar - halfWidth, depth + 60) + 0.4,
        depth + 60,
      ),
    ];
    if (segment.some((point) => point && point.d > WORLD.viewDistance)) continue;
    fillQuad(
      ctx,
      segment[0],
      segment[1],
      segment[2],
      segment[3],
      applyHaze(ribbonColour, segment[0] ? segment[0].d : 4000, hazeColour),
    );
    if (dashColour && Math.floor(depth / 60) % 2 === 0) {
      const dashA = project(camera, centreNear - 1.1, groundHeightAt(centreNear, depth) + 0.6, depth + 8);
      const dashB = project(camera, centreNear + 1.1, groundHeightAt(centreNear, depth) + 0.6, depth + 8);
      const dashC = project(camera, centreFar + 1.1, groundHeightAt(centreFar, depth + 60) + 0.6, depth + 38);
      const dashD = project(camera, centreFar - 1.1, groundHeightAt(centreFar, depth + 60) + 0.6, depth + 38);
      fillQuad(ctx, dashA, dashB, dashC, dashD, dashColour);
    }
  }
}

/** Sun glints skating on the river, drifting downstream. */
function paintRiverSparkle(ctx, camera, flight) {
  const firstZ = Math.floor((camera.camZ - 100) / 90) * 90;
  ctx.strokeStyle = 'rgba(235,248,255,0.55)';
  ctx.lineCap = 'round';
  for (let depth = firstZ; depth < camera.camZ + 2600; depth += 90) {
    const phase = hashCell(Math.floor(depth / 90), 41);
    const glintZ = depth + ((flight.time * 14 + phase * 90) % 90);
    const glintX =
      riverCenterAt(glintZ) + (phase - 0.5) * RIVER_HALF_WIDTH * 1.1;
    const glintStart = project(camera, glintX - 4, groundHeightAt(glintX, glintZ) + 0.8, glintZ);
    const glintEnd = project(camera, glintX + 4, groundHeightAt(glintX, glintZ) + 0.8, glintZ + 7);
    if (!glintStart || !glintEnd) continue;
    ctx.lineWidth = clamp(300 / glintStart.d, 0.8, 2.6);
    ctx.beginPath();
    ctx.moveTo(glintStart.x, glintStart.y);
    ctx.lineTo(glintEnd.x, glintEnd.y);
    ctx.stroke();
  }
}

/** Three little cars trundling along the valley road, headlights on. */
function paintRoadCars(ctx, camera, flight) {
  const roadCars = [
    { speed: 11, offset: 300, colour: '#d8574a', lane: 3.4 },
    { speed: -9, offset: 1500, colour: '#e8b13c', lane: -3.4 },
    { speed: 13, offset: 2600, colour: '#eef3f7', lane: 3.4 },
  ];
  for (const car of roadCars) {
    const routeSpan = 4600;
    let carZ = (car.offset + flight.time * car.speed) % routeSpan;
    if (carZ < 0) carZ += routeSpan;
    carZ -= 200;
    const carX = roadCenterAt(carZ) + car.lane;
    const carPoint = project(camera, carX, groundHeightAt(carX, carZ) + 1.6, carZ);
    if (!carPoint || carPoint.d > 2400) continue;
    const carScale = clamp(900 / carPoint.d, 1.6, 9);
    ctx.fillStyle = car.colour;
    ctx.beginPath();
    ctx.roundRect(
      carPoint.x - carScale * 0.55,
      carPoint.y - carScale * 0.42,
      carScale * 1.1,
      carScale * 0.62,
      carScale * 0.2,
    );
    ctx.fill();
    ctx.fillStyle = 'rgba(30,40,55,0.85)';
    ctx.fillRect(
      carPoint.x - carScale * 0.34,
      carPoint.y - carScale * 0.62,
      carScale * 0.68,
      carScale * 0.26,
    );
    ctx.fillStyle = 'rgba(255,240,190,0.9)';
    ctx.beginPath();
    ctx.arc(carPoint.x - carScale * 0.3, carPoint.y + carScale * 0.08, Math.max(0.7, carScale * 0.11), 0, Math.PI * 2);
    ctx.arc(carPoint.x + carScale * 0.3, carPoint.y + carScale * 0.08, Math.max(0.7, carScale * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * The runway strip: threshold keys, touchdown bars, numerals,
 * PAPI lights and the edge lights down both sides.
 */
function paintRunway(ctx, camera, flight) {
  const strip = WORLD.runway;
  const westEdge = strip.x - strip.width / 2;
  const eastEdge = strip.x + strip.width / 2;
  const thresholdZ = strip.z;
  const farEndZ = strip.z + strip.length;
  const stripPoint = (x, z, lift = 0.5) =>
    project(camera, x, groundHeightAt(x, z) + lift, z);

  fillQuad(
    ctx,
    stripPoint(westEdge, thresholdZ),
    stripPoint(eastEdge, thresholdZ),
    stripPoint(eastEdge, farEndZ),
    stripPoint(westEdge, farEndZ),
    '#3c4148',
  );

  // Threshold piano keys.
  for (let keyIdx = 0; keyIdx < 6; keyIdx += 1) {
    const keyWest = westEdge + 3 + keyIdx * ((strip.width - 6) / 6);
    const keyEast = keyWest + (strip.width - 6) / 12;
    fillQuad(
      ctx,
      stripPoint(keyWest, thresholdZ + 4, 0.7),
      stripPoint(keyEast, thresholdZ + 4, 0.7),
      stripPoint(keyEast, thresholdZ + 26, 0.7),
      stripPoint(keyWest, thresholdZ + 26, 0.7),
      '#e8ecf0',
    );
  }

  // Runway numerals just past the threshold, squashed by perspective.
  const numeralCentre = stripPoint(strip.x, thresholdZ + 76, 0.7);
  if (numeralCentre && numeralCentre.d < 1200) {
    const numeralSize = clamp((30 / numeralCentre.d) * camera.focal, 4, 56);
    ctx.save();
    ctx.translate(numeralCentre.x, numeralCentre.y);
    ctx.scale(1, 0.5);
    ctx.fillStyle = 'rgba(232,236,240,0.92)';
    ctx.font = `800 ${numeralSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('3 6', 0, numeralSize * 0.34);
    ctx.restore();
  }

  // Touchdown-zone bars: three pairs either side of the centreline.
  for (const barZ of [thresholdZ + 96, thresholdZ + 140, thresholdZ + 184]) {
    fillQuad(
      ctx,
      stripPoint(strip.x - 12, barZ, 0.7),
      stripPoint(strip.x - 4, barZ, 0.7),
      stripPoint(strip.x - 4, barZ + 22, 0.7),
      stripPoint(strip.x - 12, barZ + 22, 0.7),
      '#e8ecf0',
    );
    fillQuad(
      ctx,
      stripPoint(strip.x + 4, barZ, 0.7),
      stripPoint(strip.x + 12, barZ, 0.7),
      stripPoint(strip.x + 12, barZ + 22, 0.7),
      stripPoint(strip.x + 4, barZ + 22, 0.7),
      '#e8ecf0',
    );
  }

  // Centreline dashes.
  for (let dashZ = thresholdZ + 44; dashZ < farEndZ - 30; dashZ += 46) {
    fillQuad(
      ctx,
      stripPoint(strip.x - 1, dashZ, 0.7),
      stripPoint(strip.x + 1, dashZ, 0.7),
      stripPoint(strip.x + 1, dashZ + 24, 0.7),
      stripPoint(strip.x - 1, dashZ + 24, 0.7),
      '#e8ecf0',
    );
  }

  paintPapiLights(ctx, camera, flight, stripPoint);

  // Edge lights: warm dots down both sides, brighter on final.
  const onFinal = flight.ringIndex >= flight.rings.length;
  for (let lightZ = thresholdZ; lightZ <= farEndZ; lightZ += 52) {
    for (const lightX of [westEdge - 2, eastEdge + 2]) {
      const lightPoint = stripPoint(lightX, lightZ, 1);
      if (!lightPoint) continue;
      const lightSize = clamp(160 / lightPoint.d, 1, 5);
      ctx.fillStyle = onFinal ? '#ffd98a' : '#cfe6ff';
      ctx.beginPath();
      ctx.arc(lightPoint.x, lightPoint.y, lightSize, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * The four PAPI boxes left of the threshold. Each flips white or
 * red with the pilot's glidepath angle, so two-and-two means on
 * the slope — the language every real runway speaks.
 */
function paintPapiLights(ctx, camera, flight, stripPoint) {
  const strip = WORLD.runway;
  const aimingPoint = { x: strip.x, z: strip.z + 60 };
  const distanceToThreshold = Math.hypot(
    flight.x - aimingPoint.x,
    flight.z - aimingPoint.z,
  );
  const glideAngle =
    (Math.atan2(
      flight.alt - groundHeightAt(aimingPoint.x, aimingPoint.z),
      Math.max(30, distanceToThreshold),
    ) *
      180) /
    Math.PI;
  const flipAngles = [2.5, 2.83, 3.17, 3.5];

  for (let boxIdx = 0; boxIdx < 4; boxIdx += 1) {
    const boxPoint = stripPoint(
      strip.x - strip.width / 2 - 9 - boxIdx * 5.5,
      strip.z + 60,
      1.4,
    );
    if (!boxPoint) continue;
    const boxScale = clamp(700 / boxPoint.d, 1.6, 7);
    ctx.fillStyle = '#20262e';
    ctx.fillRect(
      boxPoint.x - boxScale * 0.7,
      boxPoint.y - boxScale * 0.45,
      boxScale * 1.4,
      boxScale * 0.9,
    );
    ctx.save();
    ctx.shadowBlur = boxScale * 1.6;
    const showsWhite = glideAngle >= flipAngles[boxIdx];
    ctx.shadowColor = showsWhite ? '#ffffff' : '#ff4b3e';
    ctx.fillStyle = showsWhite ? '#ffffff' : '#ff4b3e';
    ctx.beginPath();
    ctx.arc(boxPoint.x, boxPoint.y, boxScale * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** The town: shaded boxes with lit windows, farthest first. */
function paintTown(ctx, camera, flight) {
  const byDistance = [...flight.town].sort((buildingA, buildingB) => {
    const distA = Math.hypot(buildingA.x - camera.camX, buildingA.z - camera.camZ);
    const distB = Math.hypot(buildingB.x - camera.camX, buildingB.z - camera.camZ);
    return distB - distA;
  });

  for (const building of byDistance) {
    const baseHeight = groundHeightAt(building.x, building.z);
    const westX = building.x - building.w / 2;
    const eastX = building.x + building.w / 2;
    const southZ = building.z - building.d / 2;
    const northZ = building.z + building.d / 2;
    const roofHeight = baseHeight + building.h;
    const corners = {
      sw: project(camera, westX, baseHeight, southZ),
      se: project(camera, eastX, baseHeight, southZ),
      ne: project(camera, eastX, baseHeight, northZ),
      nw: project(camera, westX, baseHeight, northZ),
      tsw: project(camera, westX, roofHeight, southZ),
      tse: project(camera, eastX, roofHeight, southZ),
      tne: project(camera, eastX, roofHeight, northZ),
      tnw: project(camera, westX, roofHeight, northZ),
    };
    if (!corners.sw || !corners.se || !corners.ne || !corners.nw) continue;

    const skyWarmth = flight.mission.sky.warm;
    const sunlitWall = `rgb(${Math.round(lerp(196, 226, building.tint))},${Math.round(lerp(182, 198, building.tint))},${Math.round(lerp(164, 168, building.tint))})`;
    const shadedWall = `rgb(${Math.round(lerp(138, 168, building.tint))},${Math.round(lerp(128, 142, building.tint))},${Math.round(lerp(118, 122, building.tint))})`;
    const roofColour = building.tint > 0.5 ? '#9c5a44' : '#5d6d7c';

    // A ground shadow so the box sits on the fields, not above them.
    fillQuad(
      ctx,
      project(camera, westX - 3, baseHeight + 0.3, southZ - 3),
      project(camera, eastX + 7, baseHeight + 0.3, southZ - 3),
      project(camera, eastX + 7, baseHeight + 0.3, northZ + 7),
      project(camera, westX - 3, baseHeight + 0.3, northZ + 7),
      'rgba(40,60,35,0.35)',
    );

    // South face toward the approaching pilot, plus the side face.
    fillQuad(ctx, corners.sw, corners.se, corners.tse, corners.tsw, sunlitWall);
    if (camera.camX < building.x) {
      fillQuad(ctx, corners.sw, corners.nw, corners.tnw, corners.tsw, shadedWall);
    } else {
      fillQuad(ctx, corners.se, corners.ne, corners.tne, corners.tse, shadedWall);
    }
    fillQuad(ctx, corners.tsw, corners.tse, corners.tne, corners.tnw, roofColour);

    // Windows across the south face.
    const windowRows = Math.max(1, Math.floor(building.h / 11));
    const windowCols = Math.max(1, Math.floor(building.w / 10));
    ctx.fillStyle =
      skyWarmth > 0.4 ? 'rgba(255,214,130,0.95)' : 'rgba(190,225,245,0.85)';
    for (let rowIdx = 0; rowIdx < windowRows; rowIdx += 1) {
      for (let colIdx = 0; colIdx < windowCols; colIdx += 1) {
        const litRoll = hashCell(
          Math.round(building.x) + colIdx * 3,
          Math.round(building.z) + rowIdx * 7,
        );
        if (litRoll < 0.45) continue;
        const acrossFrac = (colIdx + 0.5) / windowCols;
        const upFrac = (rowIdx + 0.5) / windowRows;
        const windowX = lerp(corners.sw.x, corners.se.x, acrossFrac);
        const windowY = lerp(
          lerp(corners.sw.y, corners.se.y, acrossFrac),
          lerp(corners.tsw.y, corners.tse.y, acrossFrac),
          upFrac,
        );
        const windowSize = clamp(220 / corners.sw.d, 0.6, 3.4);
        ctx.fillRect(
          windowX - windowSize / 2,
          windowY - windowSize / 2,
          windowSize,
          windowSize * 1.3,
        );
      }
    }
  }
}

/** Trees near the flight path: pines and round oaks, farthest first. */
function paintTrees(ctx, camera, flight) {
  const nearbyTrees = flight.trees
    .map((tree) => ({
      tree,
      distance: Math.hypot(tree.x - camera.camX, tree.z - camera.camZ),
    }))
    .filter(({ distance }) => distance < 1900)
    .sort((entryA, entryB) => entryB.distance - entryA.distance);

  for (const { tree } of nearbyTrees) {
    const baseHeight = groundHeightAt(tree.x, tree.z);
    const footPoint = project(camera, tree.x, baseHeight, tree.z);
    const topPoint = project(camera, tree.x, baseHeight + tree.size, tree.z);
    if (!footPoint || !topPoint) continue;
    const heightPx = footPoint.y - topPoint.y;
    if (heightPx < 2.5) continue;
    const widthPx = heightPx * 0.34;

    // A soft shadow pool east of the trunk, so the tree stands in sun.
    ctx.fillStyle = 'rgba(34,54,28,0.30)';
    ctx.beginPath();
    ctx.ellipse(
      footPoint.x + widthPx * 0.35,
      footPoint.y + 1,
      widthPx * 1.05,
      Math.max(1, heightPx * 0.07),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    ctx.fillStyle = '#5d4630';
    ctx.fillRect(
      footPoint.x - Math.max(0.6, widthPx * 0.07),
      footPoint.y - heightPx * 0.16,
      Math.max(1.2, widthPx * 0.14),
      heightPx * 0.16,
    );

    const foliage = tree.tint > 0.5 ? '#3d6b33' : '#2f5c2e';
    if (tree.oak) {
      // Round canopy: three overlapping crowns, lit on top.
      ctx.fillStyle = foliage;
      ctx.beginPath();
      ctx.arc(footPoint.x, footPoint.y - heightPx * 0.52, widthPx * 1.02, 0, Math.PI * 2);
      ctx.arc(footPoint.x - widthPx * 0.55, footPoint.y - heightPx * 0.4, widthPx * 0.66, 0, Math.PI * 2);
      ctx.arc(footPoint.x + widthPx * 0.55, footPoint.y - heightPx * 0.4, widthPx * 0.66, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(190,230,150,0.24)';
      ctx.beginPath();
      ctx.arc(footPoint.x - widthPx * 0.2, footPoint.y - heightPx * 0.66, widthPx * 0.5, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.fillStyle = foliage;
    ctx.beginPath();
    ctx.moveTo(footPoint.x - widthPx, footPoint.y - heightPx * 0.12);
    ctx.lineTo(footPoint.x, footPoint.y - heightPx * 0.62);
    ctx.lineTo(footPoint.x + widthPx, footPoint.y - heightPx * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(footPoint.x - widthPx * 0.68, footPoint.y - heightPx * 0.48);
    ctx.lineTo(footPoint.x, topPoint.y);
    ctx.lineTo(footPoint.x + widthPx * 0.68, footPoint.y - heightPx * 0.48);
    ctx.closePath();
    ctx.fill();
  }
}

/** Farmsteads: red barn with white gable, a silo, hay bales on the apron. */
function paintFarms(ctx, camera, flight) {
  const byDistance = [...flight.farms].sort(
    (farmA, farmB) =>
      Math.hypot(farmB.x - camera.camX, farmB.z - camera.camZ) -
      Math.hypot(farmA.x - camera.camX, farmA.z - camera.camZ),
  );

  for (const farm of byDistance) {
    const baseHeight = groundHeightAt(farm.x, farm.z);
    const cosAngle = Math.cos(farm.angle);
    const sinAngle = Math.sin(farm.angle);
    const localPoint = (localX, localZ, lift = 0) =>
      project(
        camera,
        farm.x + localX * cosAngle - localZ * sinAngle,
        baseHeight + lift,
        farm.z + localX * sinAngle + localZ * cosAngle,
      );
    const centrePoint = localPoint(0, 0);
    if (!centrePoint || centrePoint.d > 3200) continue;

    // Dirt apron under the buildings.
    fillQuad(
      ctx,
      localPoint(-26, -20, 0.3),
      localPoint(30, -20, 0.3),
      localPoint(30, 22, 0.3),
      localPoint(-26, 22, 0.3),
      'rgba(176,150,104,0.55)',
    );

    // Barn: red walls, pale gabled roof, dark door.
    const barnHalfW = 13;
    const barnHalfD = 9;
    const barnHeight = 7;
    const sw = localPoint(-barnHalfW, -barnHalfD);
    const se = localPoint(barnHalfW, -barnHalfD);
    const ne = localPoint(barnHalfW, barnHalfD);
    const nw = localPoint(-barnHalfW, barnHalfD);
    const tsw = localPoint(-barnHalfW, -barnHalfD, barnHeight);
    const tse = localPoint(barnHalfW, -barnHalfD, barnHeight);
    const tne = localPoint(barnHalfW, barnHalfD, barnHeight);
    const tnw = localPoint(-barnHalfW, barnHalfD, barnHeight);
    const ridgeSouth = localPoint(0, -barnHalfD, barnHeight + 4);
    const ridgeNorth = localPoint(0, barnHalfD, barnHeight + 4);
    if (sw && se && ne && nw && tsw && tse && tne && tnw && ridgeSouth && ridgeNorth) {
      fillQuad(ctx, sw, se, tse, tsw, '#b23a2c');
      fillQuad(ctx, se, ne, tne, tse, '#93301f');
      fillQuad(ctx, tsw, ridgeSouth, ridgeNorth, tnw, '#e8e2d4');
      fillQuad(ctx, ridgeSouth, tse, tne, ridgeNorth, '#cfc6b2');
      ctx.fillStyle = '#5e2418';
      const doorWidth = (se.x - sw.x) * 0.3;
      const doorHeight = (sw.y - tsw.y) * 0.66;
      ctx.fillRect(sw.x + (se.x - sw.x) * 0.35, sw.y - doorHeight, doorWidth, doorHeight);
    }

    // Silo: a pale cylinder with a domed cap beside the barn.
    const siloFoot = localPoint(barnHalfW + 8, -4);
    const siloTop = localPoint(barnHalfW + 8, -4, 15);
    if (siloFoot && siloTop) {
      const siloWidth = clamp(500 / siloFoot.d, 1.5, 10);
      ctx.fillStyle = '#c8ccd2';
      ctx.fillRect(
        siloFoot.x - siloWidth / 2,
        siloTop.y,
        siloWidth,
        siloFoot.y - siloTop.y,
      );
      ctx.fillStyle = '#9aa1a9';
      ctx.beginPath();
      ctx.arc(siloTop.x, siloTop.y, siloWidth / 2, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,100,112,0.5)';
      ctx.lineWidth = 1;
      for (let band = 1; band < 4; band += 1) {
        const bandY = lerp(siloTop.y, siloFoot.y, band / 4);
        ctx.beginPath();
        ctx.moveTo(siloFoot.x - siloWidth / 2, bandY);
        ctx.lineTo(siloFoot.x + siloWidth / 2, bandY);
        ctx.stroke();
      }
    }

    // Hay bales: golden rounds scattered on the apron.
    ctx.fillStyle = '#d9b45c';
    for (const [baleX, baleZ] of [[-18, 10], [-8, 16], [16, 14]]) {
      const balePoint = localPoint(baleX, baleZ, 1.2);
      if (!balePoint) continue;
      const baleRadius = clamp(260 / balePoint.d, 0.8, 4.5);
      ctx.beginPath();
      ctx.arc(balePoint.x, balePoint.y, baleRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Wind turbines on the shoulders: white towers, blades turning. */
function paintTurbines(ctx, camera, flight) {
  for (const turbine of flight.turbines) {
    const baseHeight = groundHeightAt(turbine.x, turbine.z);
    const footPoint = project(camera, turbine.x, baseHeight, turbine.z);
    const hubPoint = project(camera, turbine.x, baseHeight + 46, turbine.z);
    if (!footPoint || !hubPoint || footPoint.d > 5200) continue;

    ctx.strokeStyle = 'rgba(240,246,250,0.95)';
    ctx.lineWidth = clamp(900 / footPoint.d, 1.2, 4.5);
    ctx.beginPath();
    ctx.moveTo(footPoint.x, footPoint.y);
    ctx.lineTo(hubPoint.x, hubPoint.y);
    ctx.stroke();

    const bladeLength = clamp((21 / footPoint.d) * camera.focal, 4, 60);
    const rotorAngle = turbine.phase + flight.time * 0.9;
    ctx.lineWidth = clamp(500 / footPoint.d, 1, 3);
    for (let bladeIdx = 0; bladeIdx < 3; bladeIdx += 1) {
      const bladeAngle = rotorAngle + bladeIdx * ((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(hubPoint.x, hubPoint.y);
      ctx.lineTo(
        hubPoint.x + Math.cos(bladeAngle) * bladeLength,
        hubPoint.y + Math.sin(bladeAngle) * bladeLength,
      );
      ctx.stroke();
    }
    ctx.fillStyle = '#f4f8fb';
    ctx.beginPath();
    ctx.arc(hubPoint.x, hubPoint.y, Math.max(1.2, bladeLength * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Cloud shadows: soft dark pools sliding over the fields. */
function paintCloudShadows(ctx, camera, flight) {
  for (const cloud of flight.clouds) {
    const drift = (flight.time * 3.2) % 4000;
    // Shadows fall a little east of their cloud.
    const shadowX = cloud.x + drift * 0.14 + 60;
    const shadowGround = groundHeightAt(shadowX, cloud.z);
    const shadowPoint = project(camera, shadowX, shadowGround + 0.6, cloud.z);
    if (!shadowPoint || shadowPoint.d > 4200) continue;
    const shadowRadius = (cloud.size / shadowPoint.d) * camera.focal * 0.85;
    if (shadowRadius < 4) continue;
    const shadowGradient = ctx.createRadialGradient(
      shadowPoint.x,
      shadowPoint.y,
      2,
      shadowPoint.x,
      shadowPoint.y,
      shadowRadius,
    );
    shadowGradient.addColorStop(0, 'rgba(30,52,34,0.20)');
    shadowGradient.addColorStop(1, 'rgba(30,52,34,0)');
    ctx.fillStyle = shadowGradient;
    ctx.save();
    ctx.translate(shadowPoint.x, shadowPoint.y);
    ctx.scale(1, 0.32);
    ctx.translate(-shadowPoint.x, -shadowPoint.y);
    ctx.beginPath();
    ctx.arc(shadowPoint.x, shadowPoint.y, shadowRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * The plane's own shadow racing over the fields below — the
 * pilot's altimeter of last resort.
 */
function paintPlaneShadow(ctx, camera, flight) {
  const groundBelow = groundHeightAt(flight.x, flight.z);
  const heightAbove = flight.alt - groundBelow;
  if (heightAbove < 2 || heightAbove > 420) return;
  const shadowCentre = project(
    camera,
    flight.x + heightAbove * 0.22,
    groundBelow + 0.5,
    flight.z,
  );
  const wingtipA = project(camera, flight.x - 6, groundBelow + 0.5, flight.z);
  const wingtipB = project(camera, flight.x + 6, groundBelow + 0.5, flight.z);
  if (!shadowCentre || !wingtipA || !wingtipB) return;
  const shadowRadius = Math.max(4, Math.abs(wingtipB.x - wingtipA.x) * 0.62);
  const shadowAlpha = clamp(0.42 - heightAbove * 0.0011, 0.07, 0.42);
  const shadowGradient = ctx.createRadialGradient(
    shadowCentre.x,
    shadowCentre.y,
    1,
    shadowCentre.x,
    shadowCentre.y,
    shadowRadius,
  );
  shadowGradient.addColorStop(0, `rgba(24,40,24,${shadowAlpha})`);
  shadowGradient.addColorStop(1, 'rgba(24,40,24,0)');
  ctx.fillStyle = shadowGradient;
  ctx.save();
  ctx.translate(shadowCentre.x, shadowCentre.y);
  ctx.rotate(-flight.heading * 0.4);
  ctx.scale(1, 0.34);
  ctx.translate(-shadowCentre.x, -shadowCentre.y);
  ctx.beginPath();
  ctx.arc(shadowCentre.x, shadowCentre.y, shadowRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Airfield dressing: a hangar with a curved roof, and a windsock. */
function paintAirfield(ctx, camera, flight) {
  const strip = WORLD.runway;
  const hangarX = strip.x + 95;
  const hangarZ = strip.z + 130;
  const baseHeight = groundHeightAt(hangarX, hangarZ);
  const hangarHalfW = 58 / 2;
  const hangarHalfD = 40 / 2;
  const hangarHeight = 15;
  const corners = {
    sw: project(camera, hangarX - hangarHalfW, baseHeight, hangarZ - hangarHalfD),
    se: project(camera, hangarX + hangarHalfW, baseHeight, hangarZ - hangarHalfD),
    ne: project(camera, hangarX + hangarHalfW, baseHeight, hangarZ + hangarHalfD),
    nw: project(camera, hangarX - hangarHalfW, baseHeight, hangarZ + hangarHalfD),
    tsw: project(camera, hangarX - hangarHalfW, baseHeight + hangarHeight, hangarZ - hangarHalfD),
    tse: project(camera, hangarX + hangarHalfW, baseHeight + hangarHeight, hangarZ - hangarHalfD),
    tne: project(camera, hangarX + hangarHalfW, baseHeight + hangarHeight, hangarZ + hangarHalfD),
    tnw: project(camera, hangarX - hangarHalfW, baseHeight + hangarHeight, hangarZ + hangarHalfD),
    ridgeS: project(camera, hangarX, baseHeight + hangarHeight + 7, hangarZ - hangarHalfD),
    ridgeN: project(camera, hangarX, baseHeight + hangarHeight + 7, hangarZ + hangarHalfD),
  };
  if (
    corners.sw && corners.se && corners.ne && corners.nw &&
    corners.tsw && corners.tse && corners.tne && corners.tnw &&
    corners.ridgeS && corners.ridgeN
  ) {
    fillQuad(ctx, corners.sw, corners.se, corners.tse, corners.tsw, '#8d9aa6');
    fillQuad(ctx, corners.se, corners.ne, corners.tne, corners.tse, '#75828e');
    fillQuad(ctx, corners.tsw, corners.ridgeS, corners.ridgeN, corners.tnw, '#5f6d7a');
    fillQuad(ctx, corners.ridgeS, corners.tse, corners.tne, corners.ridgeN, '#6d7c8a');
    // Hangar doors on the south face.
    ctx.fillStyle = '#46525e';
    const doorWidth = (corners.se.x - corners.sw.x) * 0.24;
    const doorHeight = (corners.sw.y - corners.tsw.y) * 0.72;
    ctx.fillRect(
      corners.sw.x + (corners.se.x - corners.sw.x) * 0.14,
      corners.sw.y - doorHeight,
      doorWidth,
      doorHeight,
    );
    ctx.fillRect(
      corners.sw.x + (corners.se.x - corners.sw.x) * 0.6,
      corners.sw.y - doorHeight,
      doorWidth,
      doorHeight,
    );
  }

  // Windsock: pole plus an orange cone streaming with the wind.
  const sockX = strip.x - 52;
  const sockZ = strip.z + 40;
  const sockBase = groundHeightAt(sockX, sockZ);
  const sockFoot = project(camera, sockX, sockBase, sockZ);
  const sockTop = project(camera, sockX, sockBase + 9, sockZ);
  if (sockFoot && sockTop) {
    ctx.strokeStyle = '#e8ecf0';
    ctx.lineWidth = Math.max(1, 60 / sockFoot.d);
    ctx.beginPath();
    ctx.moveTo(sockFoot.x, sockFoot.y);
    ctx.lineTo(sockTop.x, sockTop.y);
    ctx.stroke();
    const streamLength = 3.4 + Math.sin(flight.time * 2.6) * 0.5;
    const sockTip = project(
      camera,
      sockX + streamLength,
      sockBase + 8.4 + Math.sin(flight.time * 3.4) * 0.3,
      sockZ,
    );
    if (sockTip) {
      ctx.fillStyle = '#f07f2e';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y - 2);
      ctx.lineTo(sockTip.x, sockTip.y);
      ctx.lineTo(sockTop.x, sockTop.y + 2);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** Cumulus clouds: soft overlapping puffs, farthest first. */
function paintClouds(ctx, camera, flight) {
  const byDistance = [...flight.clouds].sort((cloudA, cloudB) => {
    const distA = Math.hypot(cloudA.x - camera.camX, cloudA.z - camera.camZ);
    const distB = Math.hypot(cloudB.x - camera.camX, cloudB.z - camera.camZ);
    return distB - distA;
  });

  for (const cloud of byDistance) {
    const drift = (flight.time * 3.2) % 4000;
    const cloudX = cloud.x + drift * 0.14;
    const centrePoint = project(camera, cloudX, cloud.alt, cloud.z);
    if (!centrePoint || centrePoint.d > 6000) continue;
    const cloudScale = (cloud.size / centrePoint.d) * camera.focal * 0.5;
    if (cloudScale < 3) continue;

    // At golden hour the cumulus catch warm light on top and shade
    // violet underneath.
    const skyWarmth = flight.mission.sky.warm;
    const undersideColour =
      skyWarmth > 0.4 ? 'rgba(146,124,158,0.55)' : 'rgba(178,196,220,0.55)';
    const litColour =
      skyWarmth > 0.4 ? 'rgba(255,226,188,0.88)' : 'rgba(255,255,255,0.85)';

    ctx.fillStyle = undersideColour;
    ctx.beginPath();
    ctx.ellipse(
      centrePoint.x,
      centrePoint.y + cloudScale * 0.2,
      cloudScale * 1.02,
      cloudScale * 0.3,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    ctx.fillStyle = litColour;
    for (let puffIdx = 0; puffIdx < cloud.puffs; puffIdx += 1) {
      const offsetX =
        (hashCell(Math.round(cloud.seed), puffIdx) - 0.5) * cloudScale * 1.6;
      const offsetY =
        (hashCell(puffIdx, Math.round(cloud.seed)) - 0.5) * cloudScale * 0.34;
      const puffRadius =
        cloudScale *
        (0.34 + hashCell(puffIdx * 3, Math.round(cloud.seed)) * 0.24);
      ctx.beginPath();
      ctx.ellipse(
        centrePoint.x + offsetX,
        centrePoint.y + offsetY,
        puffRadius * 1.45,
        puffRadius * 0.6,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
}

/**
 * The ring course: the next ring glows gold with a light pillar;
 * later rings wait their turn in teal.
 */
function paintRings(ctx, camera, flight) {
  const drawOrder = flight.rings
    .map((gate, index) => ({ gate, index }))
    .filter(({ gate }) => !gate.passed && !gate.missed)
    .sort(
      (entryA, entryB) =>
        Math.hypot(entryB.gate.x - camera.camX, entryB.gate.z - camera.camZ) -
        Math.hypot(entryA.gate.x - camera.camX, entryA.gate.z - camera.camZ),
    );

  for (const { gate, index } of drawOrder) {
    const centrePoint = project(camera, gate.x, gate.alt, gate.z);
    if (!centrePoint) continue;
    const isNext = index === flight.ringIndex;
    const radiusPx = (gate.radius / centrePoint.d) * camera.focal;
    if (radiusPx < 2) continue;

    if (isNext) {
      // A light pillar from the fields up to the ring, findable from afar.
      const footPoint = project(
        camera,
        gate.x,
        groundHeightAt(gate.x, gate.z),
        gate.z,
      );
      if (footPoint) {
        const pillarGradient = ctx.createLinearGradient(
          0,
          centrePoint.y,
          0,
          footPoint.y,
        );
        pillarGradient.addColorStop(0, 'rgba(255,210,90,0.30)');
        pillarGradient.addColorStop(1, 'rgba(255,210,90,0.02)');
        ctx.fillStyle = pillarGradient;
        const pillarHalfWidth = Math.max(2, radiusPx * 0.16);
        ctx.fillRect(
          centrePoint.x - pillarHalfWidth,
          centrePoint.y,
          pillarHalfWidth * 2,
          footPoint.y - centrePoint.y,
        );
      }
    }

    const pulseScale = isNext ? 1 + Math.sin(flight.time * 4) * 0.045 : 1;

    // A soft inner glow so the gate reads as a doorway of light.
    if (isNext) {
      const innerGlow = ctx.createRadialGradient(
        centrePoint.x,
        centrePoint.y,
        radiusPx * 0.1,
        centrePoint.x,
        centrePoint.y,
        radiusPx,
      );
      innerGlow.addColorStop(0, 'rgba(255,220,120,0.05)');
      innerGlow.addColorStop(0.8, 'rgba(255,210,90,0.13)');
      innerGlow.addColorStop(1, 'rgba(255,210,90,0)');
      ctx.fillStyle = innerGlow;
      ctx.beginPath();
      ctx.arc(centrePoint.x, centrePoint.y, radiusPx * pulseScale, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.shadowBlur = isNext ? 26 : 8;
    ctx.shadowColor = isNext ? '#ffcf5e' : '#3fd8c8';
    ctx.strokeStyle = isNext ? '#ffd35e' : 'rgba(63,216,200,0.75)';
    ctx.lineWidth = clamp(radiusPx * 0.14, 2, 16);
    ctx.beginPath();
    ctx.arc(centrePoint.x, centrePoint.y, radiusPx * pulseScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = isNext
      ? 'rgba(255,255,255,0.9)'
      : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = clamp(radiusPx * 0.05, 1, 5);
    ctx.beginPath();
    ctx.arc(centrePoint.x, centrePoint.y, radiusPx * pulseScale * 0.86, 0, Math.PI * 2);
    ctx.stroke();

    if (isNext && radiusPx > 12) {
      // Marching dashes just outside the rim, turning slowly.
      ctx.save();
      ctx.strokeStyle = 'rgba(255,233,168,0.85)';
      ctx.lineWidth = clamp(radiusPx * 0.045, 1.2, 4);
      ctx.setLineDash([radiusPx * 0.34, radiusPx * 0.22]);
      ctx.lineDashOffset = -flight.time * radiusPx * 0.55;
      ctx.beginPath();
      ctx.arc(centrePoint.x, centrePoint.y, radiusPx * pulseScale * 1.09, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Sparkles orbiting the gate like fireflies in the slipstream.
      ctx.fillStyle = 'rgba(255,240,190,0.9)';
      for (let sparkIdx = 0; sparkIdx < 5; sparkIdx += 1) {
        const orbitAngle = flight.time * 1.7 + sparkIdx * ((Math.PI * 2) / 5);
        const sparkX = centrePoint.x + Math.cos(orbitAngle) * radiusPx * 1.02;
        const sparkY = centrePoint.y + Math.sin(orbitAngle) * radiusPx * 1.02;
        const sparkRadius = clamp(radiusPx * 0.05, 1, 3.4);
        ctx.beginPath();
        ctx.arc(sparkX, sparkY, sparkRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ring number tag above the rim.
    if (radiusPx > 16) {
      ctx.fillStyle = isNext ? '#ffe9a8' : 'rgba(220,255,250,0.8)';
      ctx.font = `700 ${clamp(radiusPx * 0.42, 10, 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(
        String(index + 1),
        centrePoint.x,
        centrePoint.y - radiusPx * pulseScale - 8,
      );
    }
  }
}

/** Friendly traffic and the bird flock: small life in the valley sky. */
function paintTraffic(ctx, camera, flight) {
  for (const trafficPlane of flight.traffic.planes) {
    const orbitAngle = trafficPlane.phase + flight.time * trafficPlane.speed;
    const planeX = trafficPlane.cx + Math.cos(orbitAngle) * trafficPlane.radius;
    const planeZ = trafficPlane.cz + Math.sin(orbitAngle) * trafficPlane.radius;
    const planePoint = project(camera, planeX, trafficPlane.alt, planeZ);
    if (!planePoint || planePoint.d > 4200) continue;
    const planeSize = clamp((16 / planePoint.d) * camera.focal, 3, 46);
    drawTrafficPlane(
      ctx,
      planePoint.x,
      planePoint.y,
      planeSize,
      Math.sign(trafficPlane.speed) * 0.5,
      trafficPlane.colour,
    );
  }

  // Birds circle the river bend south of town.
  const flockX = riverCenterAt(900) + Math.cos(flight.time * 0.11) * 130;
  const flockZ = 900 + Math.sin(flight.time * 0.11) * 130;
  ctx.strokeStyle = 'rgba(30,40,55,0.85)';
  ctx.lineWidth = 1.6;
  for (const bird of flight.traffic.birds) {
    const birdPoint = project(
      camera,
      flockX + bird.offset,
      bird.alt + Math.sin(flight.time * 0.9 + bird.phase) * 3,
      flockZ + bird.offset * 0.6,
    );
    if (!birdPoint || birdPoint.d > 1600) continue;
    const wingFlap = Math.sin(flight.time * 9 + bird.phase) * 3.2;
    const birdScale = clamp(260 / birdPoint.d, 1.4, 6);
    ctx.beginPath();
    ctx.moveTo(birdPoint.x - birdScale, birdPoint.y + wingFlap * 0.4);
    ctx.quadraticCurveTo(
      birdPoint.x - birdScale * 0.4,
      birdPoint.y - wingFlap,
      birdPoint.x,
      birdPoint.y,
    );
    ctx.quadraticCurveTo(
      birdPoint.x + birdScale * 0.4,
      birdPoint.y - wingFlap,
      birdPoint.x + birdScale,
      birdPoint.y + wingFlap * 0.4,
    );
    ctx.stroke();
  }
}

/** Wingtip contrails traced from the recorded flight path. */
function paintContrails(ctx, camera, flight) {
  if (flight.trail.length < 4) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineCap = 'round';
  for (const sideSign of [-1, 1]) {
    ctx.beginPath();
    let pathStarted = false;
    for (const trailPoint of flight.trail) {
      const pointAge = flight.time - trailPoint.t;
      if (pointAge > 1.7) continue;
      const projected = project(camera, trailPoint.x, trailPoint.alt, trailPoint.z);
      if (!projected) continue;
      const lateralOffset = sideSign * clamp(900 / projected.d, 2, 26);
      if (!pathStarted) {
        ctx.moveTo(projected.x + lateralOffset, projected.y);
        pathStarted = true;
      } else {
        ctx.lineTo(projected.x + lateralOffset, projected.y);
      }
    }
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

/** The effects layer: sparks, smoke and shockwaves. */
function paintParticles(ctx, camera, flight) {
  const effects = flight.fx;
  if (!effects) return;
  for (const particle of effects.particles) {
    const lifeFraction = particle.life / particle.ttl;
    const particlePoint = project(camera, particle.x, particle.y, particle.z);
    if (!particlePoint) continue;

    if (particle.kind === 'wave') {
      const waveRadiusPx =
        ((particle.size * (1 + lifeFraction * 0.9)) / particlePoint.d) *
        camera.focal;
      ctx.strokeStyle = `rgba(${particle.colour},${(1 - lifeFraction) * 0.8})`;
      ctx.lineWidth = clamp(waveRadiusPx * 0.06, 1, 5);
      ctx.beginPath();
      ctx.arc(particlePoint.x, particlePoint.y, waveRadiusPx, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }

    const sizePx = clamp((particle.size / particlePoint.d) * camera.focal, 0.8, 26);
    if (particle.kind === 'spark') {
      ctx.save();
      ctx.shadowBlur = sizePx * 2.2;
      ctx.shadowColor = `rgba(${particle.colour},0.9)`;
      ctx.fillStyle = `rgba(${particle.colour},${1 - lifeFraction * lifeFraction})`;
      ctx.beginPath();
      ctx.arc(particlePoint.x, particlePoint.y, sizePx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const grownRadius = sizePx * (1 + lifeFraction * 2.6);
      const smokeGradient = ctx.createRadialGradient(
        particlePoint.x,
        particlePoint.y,
        1,
        particlePoint.x,
        particlePoint.y,
        grownRadius,
      );
      smokeGradient.addColorStop(
        0,
        `rgba(${particle.colour},${0.34 * (1 - lifeFraction)})`,
      );
      smokeGradient.addColorStop(1, `rgba(${particle.colour},0)`);
      ctx.fillStyle = smokeGradient;
      ctx.beginPath();
      ctx.arc(particlePoint.x, particlePoint.y, grownRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Speed streaks at the frame edges when the plane is really moving. */
function paintSpeedStreaks(ctx, camera, flight) {
  if (flight.speed < 122) return;
  const streakStrength = clamp((flight.speed - 122) / 55, 0, 1);
  const frameW = camera.width;
  const frameH = camera.height;
  const tickIndex = Math.floor(flight.time * 24);
  ctx.strokeStyle = `rgba(255,255,255,${0.05 + streakStrength * 0.09})`;
  ctx.lineCap = 'round';
  const streakCount = Math.round(6 + streakStrength * 12);
  for (let streakIdx = 0; streakIdx < streakCount; streakIdx += 1) {
    const streakAngle = hashCell(streakIdx, tickIndex) * Math.PI * 2;
    const streakRadius =
      Math.min(frameW, frameH) * (0.34 + hashCell(tickIndex, streakIdx) * 0.22);
    const streakX = camera.cx + Math.cos(streakAngle) * streakRadius * 1.35;
    const streakY = camera.cy + Math.sin(streakAngle) * streakRadius;
    const streakLength =
      14 + streakStrength * 30 * hashCell(streakIdx * 3, tickIndex);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(streakX, streakY);
    ctx.lineTo(
      streakX + Math.cos(streakAngle) * streakLength,
      streakY + Math.sin(streakAngle) * streakLength * 0.7,
    );
    ctx.stroke();
  }
}

/** A whisper of vignette, so the frame feels photographed. */
function paintVignette(ctx, camera) {
  const frameW = camera.width;
  const frameH = camera.height;
  const vignetteGradient = ctx.createRadialGradient(
    camera.cx,
    camera.cy,
    Math.min(frameW, frameH) * 0.42,
    camera.cx,
    camera.cy,
    Math.max(frameW, frameH) * 0.72,
  );
  vignetteGradient.addColorStop(0, 'rgba(4,10,20,0)');
  vignetteGradient.addColorStop(1, 'rgba(4,10,20,0.17)');
  ctx.fillStyle = vignetteGradient;
  ctx.fillRect(0, 0, frameW, frameH);
}

/**
 * Paint the whole scene for one frame: sky, ground, river and
 * road, runway, town, clouds, rings, traffic, contrails, then the
 * player's own aircraft (or cockpit frame) in front.
 */
export function drawScene(ctx, flight, viewName) {
  const camera = makeCamera(
    flight,
    ctx.canvas.width,
    ctx.canvas.height,
    viewName,
  );
  paintSky(ctx, camera, flight);
  paintGround(ctx, camera, flight);
  paintRibbon(ctx, camera, flight, riverCenterAt, RIVER_HALF_WIDTH + 7, '#2f6d9e', null);
  paintRibbon(ctx, camera, flight, riverCenterAt, RIVER_HALF_WIDTH, '#3f8fd2', null);
  paintRiverSparkle(ctx, camera, flight);
  paintRibbon(ctx, camera, flight, roadCenterAt, ROAD_HALF_WIDTH, '#565d66', '#e8e4d2');
  paintRoadCars(ctx, camera, flight);
  paintCloudShadows(ctx, camera, flight);
  paintRunway(ctx, camera, flight);
  paintAirfield(ctx, camera, flight);
  paintFarms(ctx, camera, flight);
  paintTrees(ctx, camera, flight);
  paintTown(ctx, camera, flight);
  paintTurbines(ctx, camera, flight);
  if (viewName !== 'cockpit') paintPlaneShadow(ctx, camera, flight);
  paintClouds(ctx, camera, flight);
  paintRings(ctx, camera, flight);
  paintTraffic(ctx, camera, flight);
  paintContrails(ctx, camera, flight);
  paintParticles(ctx, camera, flight);
  paintSpeedStreaks(ctx, camera, flight);
  drawPlayerPlane(ctx, camera, flight, viewName);
  paintVignette(ctx, camera);
  return camera;
}
