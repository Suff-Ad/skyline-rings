// The lit instruments.
//
// Heading tape, airspeed and altitude tapes, the artificial
// horizon, throttle and fuel, the mission panel with its minimap,
// and the warnings a pilot actually flies by. Drawn over the scene
// every frame from the flight state; in cockpit view the same
// instruments sit larger on the glareshield.

import { HUD, PLANE, WORLD } from './config.js';
import { headingDegrees, nextRing, objectiveVector } from './flight.js';
import { clamp } from './random.js';

const TYPEFACE = 'system-ui, "Segoe UI", sans-serif';

/** A rounded instrument panel with a lit edge. */
function paintPanel(ctx, x, y, width, height) {
  ctx.fillStyle = HUD.panel;
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 8);
  ctx.fill();
  ctx.stroke();
}

/** A small-caps caption inside a panel. */
function paintCaption(ctx, text, x, y, size = 11, colour = HUD.litDim) {
  ctx.fillStyle = colour;
  ctx.font = `600 ${size}px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(text, x, y);
}

/** The heading tape across the top, current heading boxed at centre. */
function paintCompassTape(ctx, flight, frameW) {
  const tapeWidth = Math.min(430, frameW * 0.42);
  const tapeX = frameW / 2 - tapeWidth / 2;
  const tapeY = 12;
  paintPanel(ctx, tapeX, tapeY, tapeWidth, 40);

  const heading = headingDegrees(flight);
  const pixelsPerDegree = tapeWidth / 90;

  ctx.save();
  ctx.beginPath();
  ctx.rect(tapeX + 4, tapeY + 3, tapeWidth - 8, 34);
  ctx.clip();
  ctx.textAlign = 'center';
  const firstTick = Math.floor((heading - 50) / 5) * 5;
  for (let deg = firstTick; deg <= heading + 50; deg += 5) {
    const shownDeg = ((deg % 360) + 360) % 360;
    const tickX = frameW / 2 + (deg - heading) * pixelsPerDegree;
    const isMajor = shownDeg % 30 === 0;
    ctx.strokeStyle = isMajor ? HUD.lit : HUD.litDim;
    ctx.lineWidth = isMajor ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(tickX, tapeY + 30);
    ctx.lineTo(tickX, tapeY + (isMajor ? 20 : 25));
    ctx.stroke();
    if (isMajor) {
      const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      ctx.fillStyle = cardinals[shownDeg] ? HUD.amber : HUD.text;
      ctx.font = `700 13px ${TYPEFACE}`;
      ctx.fillText(cardinals[shownDeg] || String(shownDeg / 10), tickX, tapeY + 16);
    }
  }
  ctx.restore();

  // Current heading in a lit box at the centre of the tape.
  ctx.fillStyle = '#06222b';
  ctx.strokeStyle = HUD.lit;
  ctx.beginPath();
  ctx.roundRect(frameW / 2 - 27, tapeY + 24, 54, 22, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = HUD.lit;
  ctx.font = `700 15px ${TYPEFACE}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    `${String(Math.round(heading)).padStart(3, '0')}°`,
    frameW / 2,
    tapeY + 40,
  );
}

/** A vertical tape — airspeed or altitude — with a boxed current value. */
function paintTape(ctx, x, y, height, value, stepSize, formatValue, title, dangerBelow) {
  paintPanel(ctx, x, y, 74, height);
  paintCaption(ctx, title, x + 9, y + 17, 10);

  const centreY = y + height / 2 + 6;
  const pixelsPerUnit = (height - 46) / (stepSize * 6);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 22, 68, height - 26);
  ctx.clip();
  ctx.textAlign = 'right';
  const firstMark = Math.floor((value - stepSize * 3.2) / stepSize) * stepSize;
  for (let mark = firstMark; mark <= value + stepSize * 3.2; mark += stepSize) {
    if (mark < 0) continue;
    const markY = centreY - (mark - value) * pixelsPerUnit;
    ctx.strokeStyle =
      dangerBelow !== null && mark < dangerBelow ? HUD.warn : HUD.litDim;
    ctx.beginPath();
    ctx.moveTo(x + 52, markY);
    ctx.lineTo(x + 66, markY);
    ctx.stroke();
    ctx.fillStyle = HUD.text;
    ctx.font = `600 11px ${TYPEFACE}`;
    ctx.fillText(formatValue(mark), x + 49, markY + 4);
  }
  ctx.restore();

  const inDanger = dangerBelow !== null && value < dangerBelow;
  ctx.fillStyle = '#06222b';
  ctx.strokeStyle = inDanger ? HUD.warn : HUD.lit;
  ctx.beginPath();
  ctx.roundRect(x + 7, centreY - 12, 60, 24, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = inDanger ? HUD.warn : HUD.lit;
  ctx.font = `700 15px ${TYPEFACE}`;
  ctx.textAlign = 'center';
  ctx.fillText(formatValue(Math.round(value)), x + 37, centreY + 5);
}

/** The artificial horizon: pitch ladder, aircraft symbol, roll pointer. */
function paintHorizon(ctx, flight, centreX, centreY, radius) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(centreX, centreY, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(centreX, centreY);
  ctx.rotate(-flight.roll);

  const pitchOffset = clamp(flight.pitch, -0.6, 0.6) * radius * 1.5;
  ctx.fillStyle = '#2f7fc4';
  ctx.fillRect(-radius * 1.6, -radius * 1.6 + pitchOffset, radius * 3.2, radius * 1.6);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-radius * 1.6, pitchOffset, radius * 3.2, radius * 1.6);

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-radius * 1.6, pitchOffset);
  ctx.lineTo(radius * 1.6, pitchOffset);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1;
  for (const ladderDeg of [-20, -10, 10, 20]) {
    const ladderY = pitchOffset - ladderDeg * radius * 0.045;
    const halfWidth = ladderDeg % 20 === 0 ? radius * 0.34 : radius * 0.2;
    ctx.beginPath();
    ctx.moveTo(-halfWidth, ladderY);
    ctx.lineTo(halfWidth, ladderY);
    ctx.stroke();
  }
  ctx.restore();

  // Fixed aircraft symbol.
  ctx.strokeStyle = HUD.amber;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(centreX - radius * 0.55, centreY);
  ctx.lineTo(centreX - radius * 0.16, centreY);
  ctx.lineTo(centreX - radius * 0.1, centreY + radius * 0.1);
  ctx.moveTo(centreX + radius * 0.55, centreY);
  ctx.lineTo(centreX + radius * 0.16, centreY);
  ctx.lineTo(centreX + radius * 0.1, centreY + radius * 0.1);
  ctx.stroke();
  ctx.fillStyle = HUD.amber;
  ctx.beginPath();
  ctx.arc(centreX, centreY, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Roll pointer riding the rim of the ball.
  const pointerAngle = -Math.PI / 2 - flight.roll;
  ctx.beginPath();
  ctx.moveTo(
    centreX + Math.cos(pointerAngle) * radius * 0.94,
    centreY + Math.sin(pointerAngle) * radius * 0.94,
  );
  ctx.lineTo(
    centreX + Math.cos(pointerAngle + 0.12) * radius * 1.08,
    centreY + Math.sin(pointerAngle + 0.12) * radius * 1.08,
  );
  ctx.lineTo(
    centreX + Math.cos(pointerAngle - 0.12) * radius * 1.08,
    centreY + Math.sin(pointerAngle - 0.12) * radius * 1.08,
  );
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(centreX, centreY, radius, 0, Math.PI * 2);
  ctx.stroke();
}

/** Throttle and fuel bars with numeric readouts. */
function paintPower(ctx, flight, x, y) {
  paintPanel(ctx, x, y, 150, 74);

  paintCaption(ctx, 'THROTTLE', x + 10, y + 17);
  ctx.fillStyle = 'rgba(125,243,200,0.18)';
  ctx.fillRect(x + 10, y + 23, 100, 9);
  ctx.fillStyle = flight.engineOut ? HUD.warn : HUD.lit;
  ctx.fillRect(x + 10, y + 23, 100 * flight.throttle, 9);
  ctx.fillStyle = HUD.text;
  ctx.font = `700 12px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(flight.throttle * 100)}%`, x + 116, y + 32);

  paintCaption(ctx, 'FUEL', x + 10, y + 51);
  ctx.fillStyle = 'rgba(255,200,87,0.18)';
  ctx.fillRect(x + 10, y + 57, 100, 9);
  ctx.fillStyle = flight.fuel < 15 ? HUD.warn : HUD.amber;
  ctx.fillRect(
    x + 10,
    y + 57,
    100 * clamp(flight.fuel / flight.mission.fuel, 0, 1),
    9,
  );
  ctx.fillStyle = HUD.text;
  ctx.fillText(`${Math.ceil(flight.fuel)}`, x + 116, y + 66);
}

/** Score, ring progress, mission clock and the objective line. */
function paintMissionPanel(ctx, flight, x, y) {
  paintPanel(ctx, x, y, 196, 108);
  paintCaption(
    ctx,
    `MISSION ${flight.mission.id} · ${flight.mission.name.toUpperCase()}`,
    x + 10,
    y + 17,
    10,
  );

  ctx.fillStyle = HUD.text;
  ctx.font = `700 21px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(`${flight.score}`, x + 10, y + 42);
  paintCaption(ctx, 'SCORE', x + 10, y + 56, 9);

  const ringsDone = flight.rings.filter((gate) => gate.passed).length;
  ctx.fillStyle = HUD.lit;
  ctx.font = `700 17px ${TYPEFACE}`;
  ctx.fillText(`${ringsDone}/${flight.rings.length}`, x + 96, y + 42);
  paintCaption(ctx, 'RINGS', x + 96, y + 56, 9);

  const wholeMinutes = Math.floor(flight.time / 60);
  const wholeSeconds = Math.floor(flight.time % 60);
  ctx.fillStyle = HUD.text;
  ctx.font = `700 17px ${TYPEFACE}`;
  ctx.fillText(
    `${wholeMinutes}:${String(wholeSeconds).padStart(2, '0')}`,
    x + 150,
    y + 42,
  );
  paintCaption(ctx, 'TIME', x + 150, y + 56, 9);

  // One pip per ring: lit when flown, red when missed, amber next.
  flight.rings.forEach((gate, idx) => {
    const pipX = x + 12 + idx * 15;
    ctx.fillStyle = gate.passed
      ? HUD.lit
      : gate.missed
        ? HUD.warn
        : idx === flight.ringIndex
          ? HUD.amber
          : 'rgba(125,243,200,0.3)';
    ctx.beginPath();
    ctx.arc(pipX, y + 70, 4.6, 0, Math.PI * 2);
    ctx.fill();
  });

  const objectiveText = nextRing(flight)
    ? `NEXT: RING ${flight.ringIndex + 1}`
    : 'NEXT: LAND ON RUNWAY 36';
  ctx.fillStyle = HUD.amber;
  ctx.font = `700 12px ${TYPEFACE}`;
  ctx.fillText(objectiveText, x + 10, y + 94);
}

/**
 * The minimap: river, runway, town, the course and the plane,
 * north up and centred on the aircraft.
 */
function paintMinimap(ctx, flight, x, y, size) {
  paintPanel(ctx, x, y, size, size);
  const mapScale = size / 2500;
  const project = (worldX, worldZ) => [
    x + size / 2 + (worldX - flight.x) * mapScale,
    y + size / 2 - (worldZ - flight.z) * mapScale,
  ];

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 6);
  ctx.clip();

  // A hint of the river.
  ctx.strokeStyle = 'rgba(90,170,230,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let depth = 0; depth <= 4200; depth += 200) {
    const [mapX, mapY] = project(210 + Math.sin(depth * 0.0011) * 190, depth);
    if (depth === 0) ctx.moveTo(mapX, mapY);
    else ctx.lineTo(mapX, mapY);
  }
  ctx.stroke();

  // The runway strip.
  const [runwayX, runwayY] = project(WORLD.runway.x, WORLD.runway.z);
  ctx.fillStyle = '#e8ecf0';
  ctx.fillRect(
    runwayX - 2,
    runwayY - WORLD.runway.length * mapScale,
    4,
    WORLD.runway.length * mapScale,
  );

  // The town.
  const [townX, townY] = project(WORLD.town.x, WORLD.town.z);
  ctx.fillStyle = 'rgba(255,200,120,0.8)';
  ctx.beginPath();
  ctx.arc(townX, townY, 4, 0, Math.PI * 2);
  ctx.fill();

  // The dashed course line threading the rings in order.
  ctx.strokeStyle = 'rgba(255,200,87,0.4)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  flight.rings.forEach((gate, idx) => {
    const [mapX, mapY] = project(gate.x, gate.z);
    if (idx === 0) ctx.moveTo(mapX, mapY);
    else ctx.lineTo(mapX, mapY);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // The rings themselves.
  flight.rings.forEach((gate, idx) => {
    const [mapX, mapY] = project(gate.x, gate.z);
    ctx.strokeStyle = gate.passed
      ? HUD.litDim
      : gate.missed
        ? HUD.warn
        : idx === flight.ringIndex
          ? HUD.amber
          : HUD.lit;
    ctx.lineWidth = idx === flight.ringIndex ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(mapX, mapY, idx === flight.ringIndex ? 4.4 : 3, 0, Math.PI * 2);
    ctx.stroke();
  });

  // The plane as a heading arrow.
  const [planeX, planeY] = project(flight.x, flight.z);
  ctx.save();
  ctx.translate(planeX, planeY);
  ctx.rotate(flight.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(4, 5);
  ctx.lineTo(0, 2.4);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
  paintCaption(ctx, 'N ↑', x + size - 30, y + 15, 10, HUD.amber);
}

/** The combo chip: centred rings in a row pay extra. */
function paintComboChip(ctx, flight, x, y) {
  if (flight.combo < 2) return;
  paintPanel(ctx, x, y, 118, 34);
  ctx.fillStyle = HUD.amber;
  ctx.font = `800 15px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(`COMBO ×${flight.combo}`, x + 10, y + 22);
  for (let pip = 0; pip < flight.combo; pip += 1) {
    ctx.fillStyle = pip < flight.combo ? '#ff9d3c' : 'rgba(255,157,60,0.25)';
    ctx.beginPath();
    ctx.arc(x + 88 + pip * 5, y + 17, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Wind readout beside the compass: arrow and knots, relative to the nose. */
function paintWindChip(ctx, flight, frameW) {
  const windNow =
    flight.mission.wind *
    (0.7 + 0.5 * Math.sin(flight.time * 0.35 + flight.windPhase));
  if (windNow < 0.4) return;

  const chipX = frameW / 2 + Math.min(430, frameW * 0.42) / 2 + 10;
  paintPanel(ctx, chipX, 12, 104, 34);

  // The valley wind blows east; show it relative to the nose.
  const relativeAngle = Math.atan2(1, 0) - flight.heading;
  ctx.save();
  ctx.translate(chipX + 18, 29);
  ctx.rotate(relativeAngle + Math.PI / 2);
  ctx.fillStyle = HUD.lit;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(4.5, 5);
  ctx.lineTo(-4.5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = HUD.text;
  ctx.font = `700 13px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(`WIND ${Math.round(windNow * 1.94)} kt`, chipX + 30, 33);
}

/**
 * The landing checklist on final: speed, sink and bank chips that
 * light green inside the touchdown envelope, so the grade is
 * never a surprise.
 */
function paintLandingChecklist(ctx, flight, frameW, frameH) {
  if (nextRing(flight) || flight.outcome) return;
  const checks = [
    ['SPD', flight.speed < 96],
    ['SINK', (flight.climbRate || 0) > -6],
    ['BANK', Math.abs(flight.roll) < 0.3],
  ];
  const chipWidth = 76;
  const rowWidth = chipWidth * 3 + 16;
  let chipX = frameW / 2 - rowWidth / 2;
  const chipsY = frameH - 152;

  ctx.font = `700 12px ${TYPEFACE}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = HUD.amber;
  ctx.fillText('LANDING — RWY 36', frameW / 2, chipsY - 8);

  for (const [checkName, isOk] of checks) {
    ctx.fillStyle = isOk ? 'rgba(20,70,45,0.85)' : 'rgba(80,40,20,0.85)';
    ctx.strokeStyle = isOk ? HUD.lit : HUD.amber;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(chipX, chipsY, chipWidth, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isOk ? HUD.lit : HUD.amber;
    ctx.fillText(`${isOk ? '✓' : '·'} ${checkName}`, chipX + chipWidth / 2, chipsY + 17);
    chipX += chipWidth + 8;
  }
}

/** Centre reticle with the objective arrow and distance readout. */
function paintObjectiveCue(ctx, flight, frameW, frameH) {
  const centreX = frameW / 2;
  const centreY = frameH * 0.46;

  ctx.strokeStyle = 'rgba(234,252,255,0.75)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(centreX, centreY, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(centreX - 22, centreY);
  ctx.lineTo(centreX - 15, centreY);
  ctx.moveTo(centreX + 15, centreY);
  ctx.lineTo(centreX + 22, centreY);
  ctx.stroke();

  const { distance, relativeBearing, isRunway } = objectiveVector(flight);

  // An arrow orbiting the reticle, pointing at the objective.
  const arrowX = centreX + Math.sin(relativeBearing) * 44;
  const arrowY = centreY - Math.cos(relativeBearing) * 44;
  ctx.save();
  ctx.translate(arrowX, arrowY);
  ctx.rotate(relativeBearing);
  ctx.fillStyle = HUD.amber;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const distanceText = `${isRunway ? 'RWY' : 'RING'} ${
    distance >= 1000
      ? `${(distance / 1000).toFixed(1)} km`
      : `${Math.round(distance)} m`
  }`;
  ctx.font = `700 13px ${TYPEFACE}`;
  const pillWidth = ctx.measureText(distanceText).width + 18;
  ctx.fillStyle = 'rgba(6,18,24,0.72)';
  ctx.beginPath();
  ctx.roundRect(centreX - pillWidth / 2, centreY + 72, pillWidth, 20, 6);
  ctx.fill();
  ctx.fillStyle = HUD.text;
  ctx.textAlign = 'center';
  ctx.fillText(distanceText, centreX, centreY + 86);
}

/** Flashing warnings and the ring-scored popup. */
function paintWarnings(ctx, flight, frameW, frameH) {
  const active = [];
  if (flight.stalled) active.push(['STALL — NOSE DOWN', HUD.warn]);
  if (flight.engineOut) {
    active.push(['ENGINE OUT — GLIDE TO THE RUNWAY', HUD.warn]);
  } else if (flight.fuel < 15) {
    active.push(['LOW FUEL', HUD.amber]);
  }
  if (flight.alt < 26 && (flight.climbRate || 0) < -4 && !flight.outcome) {
    active.push(['PULL UP', HUD.warn]);
  }
  if (flight.speed < PLANE.stallSpeed + 8 && !flight.stalled) {
    active.push(['SPEED LOW', HUD.amber]);
  }

  active.forEach(([warningText, warningColour], idx) => {
    if (Math.sin(flight.time * 7 + idx) < -0.55) return; // blink
    ctx.font = `800 19px ${TYPEFACE}`;
    ctx.textAlign = 'center';
    const pillWidth = ctx.measureText(warningText).width + 34;
    paintPanel(ctx, frameW / 2 - pillWidth / 2, frameH * 0.2 + idx * 40, pillWidth, 32);
    ctx.fillStyle = warningColour;
    ctx.fillText(warningText, frameW / 2, frameH * 0.2 + idx * 40 + 22);
  });

  // The ring popup: pops in with a scale kick, fades over two seconds.
  if (flight.lastRing && flight.time - flight.lastRing.at < 2) {
    const popupAge = flight.time - flight.lastRing.at;
    const popupAlpha = clamp(1 - popupAge / 2, 0, 1);
    const scaleKick = 1 + Math.max(0, 0.35 - popupAge * 1.9);
    ctx.globalAlpha = popupAlpha;
    ctx.textAlign = 'center';
    if (flight.lastRing.points > 0) {
      ctx.fillStyle = HUD.lit;
      ctx.font = `800 ${(30 + flight.lastRing.centred * 10) * scaleKick}px ${TYPEFACE}`;
      ctx.fillText(`+${flight.lastRing.points}`, frameW / 2, frameH * 0.245 - popupAge * 14);
      ctx.font = `700 14px ${TYPEFACE}`;
      ctx.fillStyle = HUD.amber;
      const praiseLine =
        flight.lastRing.centred > 0.72 ? 'THROUGH THE MIDDLE!' : 'RING CLEAR';
      const comboSuffix =
        flight.lastRing.combo >= 2 ? ` · COMBO ×${flight.lastRing.combo}` : '';
      ctx.fillText(
        praiseLine + comboSuffix,
        frameW / 2,
        frameH * 0.245 + 24 - popupAge * 14,
      );
    } else {
      ctx.fillStyle = HUD.warn;
      ctx.font = '800 24px ' + TYPEFACE;
      ctx.fillText('RING MISSED', frameW / 2, frameH * 0.245 - popupAge * 14);
    }
    ctx.globalAlpha = 1;
  }
}

/** Draw every instrument for the current frame. */
export function drawHud(ctx, flight, viewName) {
  const frameW = ctx.canvas.width;
  const frameH = ctx.canvas.height;

  paintCompassTape(ctx, flight, frameW);
  paintWindChip(ctx, flight, frameW);
  paintMissionPanel(ctx, flight, 14, 12);
  paintComboChip(ctx, flight, 222, 12);
  paintMinimap(ctx, flight, frameW - 164, 12, 150);

  const tapeHeight = Math.min(300, frameH * 0.44);
  paintTape(
    ctx,
    14,
    frameH / 2 - tapeHeight / 2,
    tapeHeight,
    flight.speed,
    10,
    (value) => `${value}`,
    'KNOTS',
    PLANE.stallSpeed,
  );
  paintTape(
    ctx,
    frameW - 88,
    frameH / 2 - tapeHeight / 2,
    tapeHeight,
    flight.alt * 3.28084,
    100,
    (value) => `${value}`,
    'FEET',
    null,
  );

  const horizonRadius = viewName === 'cockpit' ? 62 : 50;
  paintHorizon(ctx, flight, frameW / 2, frameH - horizonRadius - 16, horizonRadius);
  paintPower(ctx, flight, 14, frameH - 88);

  // Vertical-speed readout beside the horizon ball.
  paintPanel(ctx, frameW / 2 + horizonRadius + 14, frameH - 88, 118, 74);
  paintCaption(ctx, 'CLIMB', frameW / 2 + horizonRadius + 24, frameH - 71);
  ctx.fillStyle = (flight.climbRate || 0) >= 0 ? HUD.lit : HUD.amber;
  ctx.font = `700 17px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(
    `${(flight.climbRate || 0) >= 0 ? '+' : ''}${Math.round((flight.climbRate || 0) * 196.85)}`,
    frameW / 2 + horizonRadius + 24,
    frameH - 46,
  );
  paintCaption(ctx, 'FT/MIN', frameW / 2 + horizonRadius + 24, frameH - 30, 9);

  paintObjectiveCue(ctx, flight, frameW, frameH);
  paintLandingChecklist(ctx, flight, frameW, frameH);
  paintWarnings(ctx, flight, frameW, frameH);
}
