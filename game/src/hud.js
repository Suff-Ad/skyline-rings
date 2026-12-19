// The lit instruments.
//
// Heading tape, airspeed and altitude tapes, the artificial
// horizon, throttle and fuel, the mission panel with its
// minimap, and the warnings a pilot actually flies by. Drawn over
// the scene every frame from the flight state; in cockpit view
// the same instruments sit larger on the glareshield.

import { HUD, PLANE, WORLD } from './config.js';
import { headingDegrees, nextRing, objectiveVector } from './flight.js';
import { clamp } from './random.js';

const FONT_STACK = 'system-ui, "Segoe UI", sans-serif';

/** A rounded instrument panel with a lit edge. */
function drawPanel(g, x, y, w, h) {
  g.fillStyle = HUD.panel;
  g.strokeStyle = HUD.panelEdge;
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(x, y, w, h, 8);
  g.fill();
  g.stroke();
}

/** A small-caps caption inside a panel. */
function drawCaption(g, text, x, y, size = 11, colour = HUD.litDim) {
  g.fillStyle = colour;
  g.font = `600 ${size}px ${FONT_STACK}`;
  g.textAlign = 'left';
  g.fillText(text, x, y);
}

/** The heading tape across the top, current heading boxed at centre. */
function drawCompassTape(g, sim, W) {
  const tapeW = Math.min(430, W * .42);
  const tapeX = W / 2 - tapeW / 2;
  const tapeY = 12;
  drawPanel(g, tapeX, tapeY, tapeW, 40);

  const heading = headingDegrees(sim);
  const pxPerDeg = tapeW / 90;

  g.save();
  g.beginPath();
  g.rect(tapeX + 4, tapeY + 3, tapeW - 8, 34);
  g.clip();
  g.textAlign = 'center';
  const firstTick = Math.floor((heading - 50) / 5) * 5;
  for (let deg = firstTick; deg <= heading + 50; deg += 5) {
    const shown = ((deg % 360) + 360) % 360;
    const tickX = W / 2 + (deg - heading) * pxPerDeg;
    const major = shown % 30 === 0;
    g.strokeStyle = major ? HUD.lit : HUD.litDim;
    g.lineWidth = major ? 1.6 : 1;
    g.beginPath();
    g.moveTo(tickX, tapeY + 30);
    g.lineTo(tickX, tapeY + (major ? 20 : 25));
    g.stroke();
    if (major) {
      const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      g.fillStyle = cardinals[shown] ? HUD.amber : HUD.text;
      g.font = `700 13px ${FONT_STACK}`;
      g.fillText(cardinals[shown] || String(shown / 10), tickX, tapeY + 16);
    }
  }
  g.restore();

  // Current heading in a lit box at the centre of the tape.
  g.fillStyle = '#06222b';
  g.strokeStyle = HUD.lit;
  g.beginPath();
  g.roundRect(W / 2 - 27, tapeY + 24, 54, 22, 4);
  g.fill();
  g.stroke();
  g.fillStyle = HUD.lit;
  g.font = `700 15px ${FONT_STACK}`;
  g.textAlign = 'center';
  g.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, tapeY + 40);
}

/** A vertical tape — airspeed or altitude — with a boxed current value. */
function drawTape(g, x, y, h, value, step, fmt, title, danger) {
  drawPanel(g, x, y, 74, h);
  drawCaption(g, title, x + 9, y + 17, 10);

  const centreY = y + h / 2 + 6;
  const pxPerUnit = (h - 46) / (step * 6);

  g.save();
  g.beginPath();
  g.rect(x + 3, y + 22, 68, h - 26);
  g.clip();
  g.textAlign = 'right';
  const firstMark = Math.floor((value - step * 3.2) / step) * step;
  for (let mark = firstMark; mark <= value + step * 3.2; mark += step) {
    if (mark < 0) continue;
    const markY = centreY - (mark - value) * pxPerUnit;
    g.strokeStyle = danger !== null && mark < danger ? HUD.warn : HUD.litDim;
    g.beginPath();
    g.moveTo(x + 52, markY);
    g.lineTo(x + 66, markY);
    g.stroke();
    g.fillStyle = HUD.text;
    g.font = `600 11px ${FONT_STACK}`;
    g.fillText(fmt(mark), x + 49, markY + 4);
  }
  g.restore();

  const inDanger = danger !== null && value < danger;
  g.fillStyle = '#06222b';
  g.strokeStyle = inDanger ? HUD.warn : HUD.lit;
  g.beginPath();
  g.roundRect(x + 7, centreY - 12, 60, 24, 4);
  g.fill();
  g.stroke();
  g.fillStyle = inDanger ? HUD.warn : HUD.lit;
  g.font = `700 15px ${FONT_STACK}`;
  g.textAlign = 'center';
  g.fillText(fmt(Math.round(value)), x + 37, centreY + 5);
}

/** The artificial horizon: pitch ladder, aircraft symbol, roll pointer. */
function drawHorizon(g, sim, cx, cy, r) {
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  g.translate(cx, cy);
  g.rotate(-sim.roll);

  const pitchOff = clamp(sim.pitch, -.6, .6) * r * 1.5;
  g.fillStyle = '#2f7fc4';
  g.fillRect(-r * 1.6, -r * 1.6 + pitchOff, r * 3.2, r * 1.6);
  g.fillStyle = '#7a5a34';
  g.fillRect(-r * 1.6, pitchOff, r * 3.2, r * 1.6);

  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-r * 1.6, pitchOff);
  g.lineTo(r * 1.6, pitchOff);
  g.stroke();

  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 1;
  for (const ladderDeg of [-20, -10, 10, 20]) {
    const ladderY = pitchOff - ladderDeg * r * .045;
    const halfW = ladderDeg % 20 === 0 ? r * .34 : r * .2;
    g.beginPath();
    g.moveTo(-halfW, ladderY);
    g.lineTo(halfW, ladderY);
    g.stroke();
  }
  g.restore();

  // Fixed aircraft symbol.
  g.strokeStyle = HUD.amber;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(cx - r * .55, cy);
  g.lineTo(cx - r * .16, cy);
  g.lineTo(cx - r * .1, cy + r * .1);
  g.moveTo(cx + r * .55, cy);
  g.lineTo(cx + r * .16, cy);
  g.lineTo(cx + r * .1, cy + r * .1);
  g.stroke();
  g.fillStyle = HUD.amber;
  g.beginPath();
  g.arc(cx, cy, 2.4, 0, Math.PI * 2);
  g.fill();

  // Roll pointer riding the rim of the ball.
  const pointerAngle = -Math.PI / 2 - sim.roll;
  g.beginPath();
  g.moveTo(cx + Math.cos(pointerAngle) * r * .94, cy + Math.sin(pointerAngle) * r * .94);
  g.lineTo(cx + Math.cos(pointerAngle + .12) * r * 1.08, cy + Math.sin(pointerAngle + .12) * r * 1.08);
  g.lineTo(cx + Math.cos(pointerAngle - .12) * r * 1.08, cy + Math.sin(pointerAngle - .12) * r * 1.08);
  g.closePath();
  g.fill();

  g.strokeStyle = HUD.panelEdge;
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
}

/** Throttle and fuel bars with numeric readouts. */
function drawPower(g, sim, x, y) {
  drawPanel(g, x, y, 150, 74);

  drawCaption(g, 'THROTTLE', x + 10, y + 17);
  g.fillStyle = 'rgba(125,243,200,0.18)';
  g.fillRect(x + 10, y + 23, 100, 9);
  g.fillStyle = sim.engineOut ? HUD.warn : HUD.lit;
  g.fillRect(x + 10, y + 23, 100 * sim.throttle, 9);
  g.fillStyle = HUD.text;
  g.font = `700 12px ${FONT_STACK}`;
  g.textAlign = 'left';
  g.fillText(`${Math.round(sim.throttle * 100)}%`, x + 116, y + 32);

  drawCaption(g, 'FUEL', x + 10, y + 51);
  g.fillStyle = 'rgba(255,200,87,0.18)';
  g.fillRect(x + 10, y + 57, 100, 9);
  g.fillStyle = sim.fuel < 15 ? HUD.warn : HUD.amber;
  g.fillRect(x + 10, y + 57, 100 * clamp(sim.fuel / sim.mission.fuel, 0, 1), 9);
  g.fillStyle = HUD.text;
  g.fillText(`${Math.ceil(sim.fuel)}`, x + 116, y + 66);
}

/** Score, ring progress, mission clock and the objective line. */
function drawMissionPanel(g, sim, x, y) {
  drawPanel(g, x, y, 196, 108);
  drawCaption(g, `MISSION ${sim.mission.id} · ${sim.mission.name.toUpperCase()}`, x + 10, y + 17, 10);

  g.fillStyle = HUD.text;
  g.font = `700 21px ${FONT_STACK}`;
  g.textAlign = 'left';
  g.fillText(`${sim.score}`, x + 10, y + 42);
  drawCaption(g, 'SCORE', x + 10, y + 56, 9);

  const ringsDone = sim.rings.filter((ring) => ring.passed).length;
  g.fillStyle = HUD.lit;
  g.font = `700 17px ${FONT_STACK}`;
  g.fillText(`${ringsDone}/${sim.rings.length}`, x + 96, y + 42);
  drawCaption(g, 'RINGS', x + 96, y + 56, 9);

  const minutes = Math.floor(sim.time / 60);
  const seconds = Math.floor(sim.time % 60);
  g.fillStyle = HUD.text;
  g.font = `700 17px ${FONT_STACK}`;
  g.fillText(`${minutes}:${String(seconds).padStart(2, '0')}`, x + 150, y + 42);
  drawCaption(g, 'TIME', x + 150, y + 56, 9);

  // One pip per ring: lit when flown, red when missed, amber next.
  for (let i = 0; i < sim.rings.length; i++) {
    const ring = sim.rings[i];
    const pipX = x + 12 + i * 15;
    if (ring.passed) g.fillStyle = HUD.lit;
    else if (ring.missed) g.fillStyle = HUD.warn;
    else if (i === sim.ringIndex) g.fillStyle = HUD.amber;
    else g.fillStyle = 'rgba(125,243,200,0.3)';
    g.beginPath();
    g.arc(pipX, y + 70, 4.6, 0, Math.PI * 2);
    g.fill();
  }

  const objectiveText = nextRing(sim)
    ? `NEXT: RING ${sim.ringIndex + 1}`
    : 'NEXT: LAND ON RUNWAY 36';
  g.fillStyle = HUD.amber;
  g.font = `700 12px ${FONT_STACK}`;
  g.fillText(objectiveText, x + 10, y + 94);
}

/**
 * The minimap: river, runway, town, the course and the plane,
 * north up and centred on the aircraft.
 */
function drawMinimap(g, sim, x, y, size) {
  drawPanel(g, x, y, size, size);
  const scale = size / 2500;
  const project = (wx, wz) => [
    x + size / 2 + (wx - sim.x) * scale,
    y + size / 2 - (wz - sim.z) * scale,
  ];

  g.save();
  g.beginPath();
  g.roundRect(x + 3, y + 3, size - 6, size - 6, 6);
  g.clip();

  // A hint of the river.
  g.strokeStyle = 'rgba(90,170,230,0.7)';
  g.lineWidth = 2;
  g.beginPath();
  for (let depth = 0; depth <= 4200; depth += 200) {
    const [mx, my] = project(210 + Math.sin(depth * .0011) * 190, depth);
    if (depth === 0) g.moveTo(mx, my);
    else g.lineTo(mx, my);
  }
  g.stroke();

  // The runway strip.
  const [rwyX, rwyY] = project(WORLD.runway.x, WORLD.runway.z);
  g.fillStyle = '#e8ecf0';
  g.fillRect(rwyX - 2, rwyY - WORLD.runway.length * scale, 4, WORLD.runway.length * scale);

  // The town.
  const [townX, townY] = project(WORLD.town.x, WORLD.town.z);
  g.fillStyle = 'rgba(255,200,120,0.8)';
  g.beginPath();
  g.arc(townX, townY, 4, 0, Math.PI * 2);
  g.fill();

  // The dashed course line threading the rings in order.
  g.strokeStyle = 'rgba(255,200,87,0.4)';
  g.lineWidth = 1.2;
  g.setLineDash([3, 3]);
  g.beginPath();
  for (let i = 0; i < sim.rings.length; i++) {
    const [mx, my] = project(sim.rings[i].x, sim.rings[i].z);
    if (i === 0) g.moveTo(mx, my);
    else g.lineTo(mx, my);
  }
  g.stroke();
  g.setLineDash([]);

  // The rings themselves.
  for (let i = 0; i < sim.rings.length; i++) {
    const ring = sim.rings[i];
    const [mx, my] = project(ring.x, ring.z);
    if (ring.passed) g.strokeStyle = HUD.litDim;
    else if (ring.missed) g.strokeStyle = HUD.warn;
    else if (i === sim.ringIndex) g.strokeStyle = HUD.amber;
    else g.strokeStyle = HUD.lit;
    g.lineWidth = i === sim.ringIndex ? 2 : 1.2;
    g.beginPath();
    g.arc(mx, my, i === sim.ringIndex ? 4.4 : 3, 0, Math.PI * 2);
    g.stroke();
  }

  // The plane as a heading arrow.
  const [px, py] = project(sim.x, sim.z);
  g.save();
  g.translate(px, py);
  g.rotate(sim.heading);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(0, -6);
  g.lineTo(4, 5);
  g.lineTo(0, 2.4);
  g.lineTo(-4, 5);
  g.closePath();
  g.fill();
  g.restore();

  g.restore();
  drawCaption(g, 'N ↑', x + size - 30, y + 15, 10, HUD.amber);
}

/** The combo chip: centred rings in a row pay extra. */
function drawComboChip(g, sim, x, y) {
  if (sim.combo < 2) return;
  drawPanel(g, x, y, 118, 34);
  g.fillStyle = HUD.amber;
  g.font = `800 15px ${FONT_STACK}`;
  g.textAlign = 'left';
  g.fillText(`COMBO ×${sim.combo}`, x + 10, y + 22);
  for (let pip = 0; pip < sim.combo; pip++) {
    g.fillStyle = pip < sim.combo ? '#ff9d3c' : 'rgba(255,157,60,0.25)';
    g.beginPath();
    g.arc(x + 88 + pip * 5, y + 17, 2, 0, Math.PI * 2);
    g.fill();
  }
}

/** Wind readout beside the compass: arrow and knots, relative to the nose. */
function drawWindChip(g, sim, W) {
  const windNow =
    sim.mission.wind * (.7 + .5 * Math.sin(sim.time * .35 + sim.windPhase));
  if (windNow < .4) return;

  const chipX = W / 2 + Math.min(430, W * .42) / 2 + 10;
  drawPanel(g, chipX, 12, 104, 34);

  // The valley wind blows east; show it relative to the nose.
  const relativeAngle = Math.atan2(1, 0) - sim.heading;
  g.save();
  g.translate(chipX + 18, 29);
  g.rotate(relativeAngle + Math.PI / 2);
  g.fillStyle = HUD.lit;
  g.beginPath();
  g.moveTo(0, -8);
  g.lineTo(4.5, 5);
  g.lineTo(-4.5, 5);
  g.closePath();
  g.fill();
  g.restore();

  g.fillStyle = HUD.text;
  g.font = `700 13px ${FONT_STACK}`;
  g.textAlign = 'left';
  g.fillText(`WIND ${Math.round(windNow * 1.94)} kt`, chipX + 30, 33);
}

/**
 * The landing checklist on final: speed, sink and bank chips that
 * light green inside the touchdown envelope, so the grade is
 * never a surprise.
 */
function drawLandingChecklist(g, sim, W, H) {
  if (nextRing(sim) || sim.outcome) return;
  const checks = [
    ['SPD', sim.speed < 96],
    ['SINK', (sim.climbRate || 0) > -6],
    ['BANK', Math.abs(sim.roll) < .3],
  ];
  const chipW = 76;
  const rowW = chipW * 3 + 16;
  let chipX = W / 2 - rowW / 2;
  const chipsY = H - 152;

  g.font = `700 12px ${FONT_STACK}`;
  g.textAlign = 'center';
  g.fillStyle = HUD.amber;
  g.fillText('LANDING — RWY 36', W / 2, chipsY - 8);

  for (const [name, ok] of checks) {
    g.fillStyle = ok ? 'rgba(20,70,45,0.85)' : 'rgba(80,40,20,0.85)';
    g.strokeStyle = ok ? HUD.lit : HUD.amber;
    g.lineWidth = 1.2;
    g.beginPath();
    g.roundRect(chipX, chipsY, chipW, 26, 6);
    g.fill();
    g.stroke();
    g.fillStyle = ok ? HUD.lit : HUD.amber;
    g.fillText(`${ok ? '✓' : '·'} ${name}`, chipX + chipW / 2, chipsY + 17);
    chipX += chipW + 8;
  }
}

/** Centre reticle with the objective arrow and distance readout. */
function drawObjectiveCue(g, sim, W, H) {
  const cx = W / 2;
  const cy = H * .46;

  g.strokeStyle = 'rgba(234,252,255,0.75)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(cx, cy, 13, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 22, cy);
  g.lineTo(cx - 15, cy);
  g.moveTo(cx + 15, cy);
  g.lineTo(cx + 22, cy);
  g.stroke();

  const { distance, relativeBearing, isRunway } = objectiveVector(sim);

  // An arrow orbiting the reticle, pointing at the objective.
  const arrowX = cx + Math.sin(relativeBearing) * 44;
  const arrowY = cy - Math.cos(relativeBearing) * 44;
  g.save();
  g.translate(arrowX, arrowY);
  g.rotate(relativeBearing);
  g.fillStyle = HUD.amber;
  g.beginPath();
  g.moveTo(0, -8);
  g.lineTo(5.5, 6);
  g.lineTo(-5.5, 6);
  g.closePath();
  g.fill();
  g.restore();

  const rangeText = distance >= 1000
    ? `${(distance / 1000).toFixed(1)} km`
    : `${Math.round(distance)} m`;
  const distanceText = `${isRunway ? 'RWY' : 'RING'} ${rangeText}`;
  g.font = `700 13px ${FONT_STACK}`;
  const pillW = g.measureText(distanceText).width + 18;
  g.fillStyle = 'rgba(6,18,24,0.72)';
  g.beginPath();
  g.roundRect(cx - pillW / 2, cy + 72, pillW, 20, 6);
  g.fill();
  g.fillStyle = HUD.text;
  g.textAlign = 'center';
  g.fillText(distanceText, cx, cy + 86);
}

/** Flashing warnings and the ring-scored popup. */
function drawWarnings(g, sim, W, H) {
  const active = [];
  if (sim.stalled) active.push(['STALL — NOSE DOWN', HUD.warn]);
  if (sim.engineOut) {
    active.push(['ENGINE OUT — GLIDE TO THE RUNWAY', HUD.warn]);
  } else if (sim.fuel < 15) {
    active.push(['LOW FUEL', HUD.amber]);
  }
  if (sim.alt < 26 && (sim.climbRate || 0) < -4 && !sim.outcome) {
    active.push(['PULL UP', HUD.warn]);
  }
  if (sim.speed < PLANE.stallSpeed + 8 && !sim.stalled) {
    active.push(['SPEED LOW', HUD.amber]);
  }

  for (let i = 0; i < active.length; i++) {
    const [text, colour] = active[i];
    if (Math.sin(sim.time * 7 + i) < -.55) continue; // blink
    g.font = `800 19px ${FONT_STACK}`;
    g.textAlign = 'center';
    const pillW = g.measureText(text).width + 34;
    drawPanel(g, W / 2 - pillW / 2, H * .2 + i * 40, pillW, 32);
    g.fillStyle = colour;
    g.fillText(text, W / 2, H * .2 + i * 40 + 22);
  }

  // The ring popup: pops in with a scale kick, fades over two seconds.
  if (sim.lastRing && sim.time - sim.lastRing.at < 2) {
    const age = sim.time - sim.lastRing.at;
    const alpha = clamp(1 - age / 2, 0, 1);
    const kick = 1 + Math.max(0, .35 - age * 1.9);
    g.globalAlpha = alpha;
    g.textAlign = 'center';
    if (sim.lastRing.points > 0) {
      g.fillStyle = HUD.lit;
      g.font = `800 ${(30 + sim.lastRing.centred * 10) * kick}px ${FONT_STACK}`;
      g.fillText(`+${sim.lastRing.points}`, W / 2, H * .245 - age * 14);
      g.font = `700 14px ${FONT_STACK}`;
      g.fillStyle = HUD.amber;
      const praise = sim.lastRing.centred > .72 ? 'THROUGH THE MIDDLE!' : 'RING CLEAR';
      const comboSuffix = sim.lastRing.combo >= 2 ? ` · COMBO ×${sim.lastRing.combo}` : '';
      g.fillText(praise + comboSuffix, W / 2, H * .245 + 24 - age * 14);
    } else {
      g.fillStyle = HUD.warn;
      g.font = '800 24px ' + FONT_STACK;
      g.fillText('RING MISSED', W / 2, H * .245 - age * 14);
    }
    g.globalAlpha = 1;
  }
}

/** Draw every instrument for the current frame. */
export function drawHud(g, sim, viewName) {
  const W = g.canvas.width;
  const H = g.canvas.height;

  drawCompassTape(g, sim, W);
  drawWindChip(g, sim, W);
  drawMissionPanel(g, sim, 14, 12);
  drawComboChip(g, sim, 222, 12);
  drawMinimap(g, sim, W - 164, 12, 150);

  const tapeH = Math.min(300, H * .44);
  drawTape(g, 14, H / 2 - tapeH / 2, tapeH, sim.speed, 10, (v) => `${v}`, 'KNOTS', PLANE.stallSpeed);
  drawTape(g, W - 88, H / 2 - tapeH / 2, tapeH, sim.alt * 3.28084, 100, (v) => `${v}`, 'FEET', null);

  const horizonR = viewName === 'cockpit' ? 62 : 50;
  drawHorizon(g, sim, W / 2, H - horizonR - 16, horizonR);
  drawPower(g, sim, 14, H - 88);

  // Vertical-speed readout beside the horizon ball.
  drawPanel(g, W / 2 + horizonR + 14, H - 88, 118, 74);
  drawCaption(g, 'CLIMB', W / 2 + horizonR + 24, H - 71);
  g.fillStyle = (sim.climbRate || 0) >= 0 ? HUD.lit : HUD.amber;
  g.font = `700 17px ${FONT_STACK}`;
  g.textAlign = 'left';
  g.fillText(
    `${(sim.climbRate || 0) >= 0 ? '+' : ''}${Math.round((sim.climbRate || 0) * 196.85)}`,
    W / 2 + horizonR + 24,
    H - 46,
  );
  drawCaption(g, 'FT/MIN', W / 2 + horizonR + 24, H - 30, 9);

  drawObjectiveCue(g, sim, W, H);
  drawLandingChecklist(g, sim, W, H);
  drawWarnings(g, sim, W, H);
}
