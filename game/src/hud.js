// The glass cockpit: tapes, chips, warnings and the minimap.
//
// The HUD is a table of independent widgets, each a small painter
// that reads the sim and draws inside its own corner of the glass.
// Adding an instrument means adding a row to the table; nothing
// here keeps state between frames, so the whole overlay is a pure
// function of the flight state — which is what makes the staged
// screenshots honest.

import { HUD, PLANE, WORLD } from './config.js';
import {
  headingDegrees, nextRing, objectiveVector, onFinalApproach,
} from './flight.js';
import { clamp } from './random.js';
import { groundHeightAt, riverXAt } from './terrain.js';

const W = 1280;
const H = 720;

function panel(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fillStyle = HUD.panel;
  ctx.fill();
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour, align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px "Trebuchet MS", sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, fill) {
  ctx.fillStyle = 'rgba(10, 26, 32, 0.85)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1.5, y + 1.5, (w - 3) * clamp(frac, 0, 1), h - 3);
}

// --- widgets -----------------------------------------------------------

function scorePanel(ctx, sim) {
  panel(ctx, 18, 16, 238, 96);
  label(ctx, 'SCORE', 32, 40, 13, HUD.litDim);
  label(ctx, String(sim.score), 32, 70, 30, HUD.text);
  label(ctx, sim.mission.name.toUpperCase(), 32, 94, 12, HUD.lit);
  const mins = Math.floor(sim.time / 60);
  const secs = Math.floor(sim.time % 60);
  label(ctx, `${mins}:${String(secs).padStart(2, '0')}`, 242, 40, 16, HUD.text, 'right');
  label(ctx, `RINGS ${sim.ringIndex}/${sim.rings.length}`, 242, 94, 12, HUD.litDim, 'right');
  // Ring progress pips.
  sim.rings.forEach((ring, i) => {
    const x = 34 + i * 17;
    ctx.beginPath();
    ctx.arc(x, 104, 5, 0, Math.PI * 2);
    ctx.fillStyle = ring.passed ? HUD.lit : ring.missed ? HUD.warn : 'rgba(160, 200, 215, 0.35)';
    ctx.fill();
  });
}

function headingTape(ctx, sim) {
  const cx = W / 2;
  const width = 430;
  panel(ctx, cx - width / 2, 14, width, 52);
  const deg = headingDegrees(sim);
  const pxPerDeg = 3.1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - width / 2 + 6, 18, width - 12, 30);
  ctx.clip();
  const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let d = -70; d <= 70; d += 5) {
    const value = ((Math.round((deg + d) / 5) * 5) % 360 + 360) % 360;
    const x = cx + ((value - deg + 540) % 360 - 180) * pxPerDeg;
    if (x < cx - width / 2 || x > cx + width / 2) continue;
    const major = value % 30 === 0;
    ctx.strokeStyle = HUD.litDim;
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, major ? 34 : 28);
    ctx.stroke();
    if (value % 30 === 0) {
      label(ctx, cardinals[value] || String(value / 10), x, 48, 13, cardinals[value] ? HUD.amber : HUD.text, 'center');
    }
  }
  ctx.restore();
  // Centre caret and digital readout.
  ctx.beginPath();
  ctx.moveTo(cx - 7, 16);
  ctx.lineTo(cx + 7, 16);
  ctx.lineTo(cx, 26);
  ctx.closePath();
  ctx.fillStyle = HUD.amber;
  ctx.fill();
  label(ctx, `${String(Math.round(deg)).padStart(3, '0')}°`, cx, 62, 14, HUD.text, 'center');
}

function tape(ctx, side, value, step, window, format, dangerBelow = null) {
  const x = side === 'left' ? 26 : W - 92;
  const cy = H / 2;
  const height = 300;
  panel(ctx, x, cy - height / 2, 66, height);
  const pxPerUnit = height / (window * 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, cy - height / 2 + 4, 60, height - 8);
  ctx.clip();
  const start = Math.floor((value - window) / step) * step;
  for (let v = start; v <= value + window; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? HUD.warn : HUD.litDim;
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(side === 'left' ? x + 44 : x + 22, y);
    ctx.lineTo(side === 'left' ? x + 60 : x + 6, y);
    ctx.stroke();
    if (major) label(ctx, format(v), side === 'left' ? x + 40 : x + 26, y + 4, 12, HUD.text, side === 'left' ? 'right' : 'left');
  }
  ctx.restore();
  // Digital window at the centre.
  ctx.fillStyle = 'rgba(6, 18, 24, 0.95)';
  ctx.fillRect(x + 4, cy - 15, 58, 30);
  ctx.strokeStyle = HUD.amber;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 4, cy - 15, 58, 30);
  label(ctx, format(Math.round(value)), x + 33, cy + 6, 17, HUD.text, 'center');
}

function speedTape(ctx, sim) {
  tape(ctx, 'left', sim.speed, 10, 62, (v) => String(v), PLANE.stallSpeed);
  label(ctx, 'KT', 59, H / 2 - 168, 12, HUD.litDim, 'center');
}

function altTape(ctx, sim) {
  tape(ctx, 'right', sim.alt * 3.281, 100, 620, (v) => String(v));
  label(ctx, 'FT', W - 59, H / 2 - 168, 12, HUD.litDim, 'center');
}

function horizonBall(ctx, sim) {
  const cx = 168;
  const cy = 592;
  const r = 48;
  panel(ctx, cx - r - 12, cy - r - 12, (r + 12) * 2, (r + 12) * 2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-sim.roll);
  const pitchOff = clamp(sim.pitch, -0.6, 0.6) * 46;
  ctx.fillStyle = '#3f7fc4';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchOff, r * 3, r * 1.5);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.5, pitchOff, r * 3, r * 1.5);
  ctx.strokeStyle = '#eafcff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.5, pitchOff);
  ctx.lineTo(r * 1.5, pitchOff);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  for (const ladder of [-20, -10, 10, 20]) {
    const y = pitchOff - ladder * 1.15;
    ctx.beginPath();
    ctx.moveTo(-16, y);
    ctx.lineTo(16, y);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = HUD.amber;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy);
  ctx.lineTo(cx - 9, cy);
  ctx.moveTo(cx + 9, cy);
  ctx.lineTo(cx + 26, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = HUD.amber;
  ctx.fill();
  // Bank pointer.
  const bx = cx + Math.sin(sim.roll) * (r - 4);
  const by = cy - Math.cos(sim.roll) * (r - 4);
  ctx.beginPath();
  ctx.arc(bx, by, 4, 0, Math.PI * 2);
  ctx.fillStyle = HUD.lit;
  ctx.fill();
}

function powerCluster(ctx, sim) {
  const x = 262;
  const y = 618;
  panel(ctx, x - 12, y - 34, 286, 92);
  label(ctx, 'THR', x, y - 12, 12, HUD.litDim);
  bar(ctx, x + 42, y - 24, 150, 13, sim.throttle, HUD.lit);
  label(ctx, `${Math.round(sim.throttle * 100)}%`, x + 200, y - 12, 13, HUD.text);
  label(ctx, 'FUEL', x, y + 18, 12, HUD.litDim);
  const fuelFill = sim.fuel < 15
    ? (Math.floor(sim.time * 2.4) % 2 ? HUD.warn : HUD.amber)
    : HUD.amber;
  bar(ctx, x + 42, y + 6, 150, 13, sim.fuel / 100, fuelFill);
  label(ctx, String(Math.round(sim.fuel)), x + 200, y + 18, 13, HUD.text);
  const vs = sim.climbRate || 0;
  label(ctx, 'V/S', x, y + 46, 12, HUD.litDim);
  label(ctx, `${vs >= 0 ? '▲' : '▼'} ${Math.abs(vs).toFixed(1)} m/s`, x + 42, y + 46, 14, vs >= 0 ? HUD.lit : HUD.amber);
  if (sim.engineOut) label(ctx, 'ENGINE OUT', x + 150, y + 46, 13, HUD.warn);
}

function missionPanel(ctx, sim) {
  const x = W - 252;
  const y = 16;
  const w = 234;
  const h = 262;
  panel(ctx, x, y, w, h);
  label(ctx, sim.mission.name.toUpperCase(), x + 14, y + 26, 15, HUD.text);
  const ring = nextRing(sim);
  label(ctx, ring ? `NEXT RING ${sim.ringIndex + 1}/${sim.rings.length}` : 'LAND ON RWY 36', x + 14, y + 48, 12, HUD.lit);
  label(ctx, `PAR ${sim.mission.parSeconds}s`, x + w - 14, y + 48, 12, HUD.litDim, 'right');

  // Minimap: river, course line, town, strip and the plane.
  const mx = x + 14;
  const my = y + 60;
  const mw = w - 28;
  const mh = h - 78;
  ctx.fillStyle = 'rgba(10, 30, 26, 0.9)';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = HUD.panelEdge;
  ctx.strokeRect(mx, my, mw, mh);
  const mapX = (wx) => mx + ((wx + 950) / 1900) * mw;
  const mapY = (wz) => my + mh - ((wz + 250) / 6900) * mh;
  ctx.beginPath();
  for (let z = -200; z <= 6600; z += 160) {
    const px = mapX(riverXAt(z));
    const py = mapY(z);
    if (z === -200) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(90, 170, 230, 0.65)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Dashed course line through the gates.
  ctx.beginPath();
  sim.rings.forEach((r, i) => {
    const px = mapX(r.x);
    const py = mapY(r.z);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = 'rgba(234, 252, 255, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.setLineDash([]);
  sim.rings.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(mapX(r.x), mapY(r.z), i === sim.ringIndex ? 5 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = i === sim.ringIndex ? HUD.amber : r.passed ? HUD.lit : r.missed ? HUD.warn : 'rgba(220, 240, 248, 0.8)';
    ctx.fill();
  });
  // Town and runway.
  ctx.fillStyle = 'rgba(230, 210, 170, 0.85)';
  ctx.fillRect(mapX(WORLD.town.x) - 4, mapY(WORLD.town.z) - 4, 8, 8);
  ctx.fillStyle = '#eafcff';
  ctx.fillRect(mapX(WORLD.runway.x) - 2, mapY(WORLD.runway.z + WORLD.runway.length), 4, mapY(WORLD.runway.z) - mapY(WORLD.runway.z + WORLD.runway.length));
  // The plane as a heading triangle.
  const px = mapX(sim.x);
  const py = mapY(sim.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(sim.heading);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 5);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fillStyle = HUD.amber;
  ctx.fill();
  ctx.restore();
  label(ctx, 'N', mx + mw - 10, my + 15, 12, HUD.text, 'center');
}

function objectiveArrow(ctx, sim) {
  const obj = objectiveVector(sim);
  const cx = W / 2;
  const cy = 118;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(obj.relativeBearing);
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(10, 8);
  ctx.lineTo(0, 3);
  ctx.lineTo(-10, 8);
  ctx.closePath();
  ctx.fillStyle = obj.isRunway ? HUD.lit : HUD.amber;
  ctx.fill();
  ctx.restore();
  const distText = obj.distance >= 1000
    ? `${(obj.distance / 1000).toFixed(1)} km`
    : `${Math.round(obj.distance)} m`;
  label(ctx, obj.isRunway ? `RWY 36 · ${distText}` : `RING ${sim.ringIndex + 1} · ${distText}`, cx, cy + 34, 14, HUD.text, 'center');
}

function comboChip(ctx, sim) {
  if (sim.combo <= 0) return;
  const cx = W / 2;
  const y = 158;
  const kick = sim.lastRing ? 1 + 0.3 * Math.exp(-(sim.time - sim.lastRing.at) * 5) : 1;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(kick, kick);
  panel(ctx, -74, -17, 148, 34);
  label(ctx, `COMBO ×${sim.combo}`, 0, 2, 17, HUD.amber, 'center');
  for (let k = 0; k < 6; k += 1) {
    ctx.beginPath();
    ctx.arc(-42 + k * 17, 11, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = k < sim.combo ? HUD.amber : 'rgba(160, 200, 215, 0.3)';
    ctx.fill();
  }
  ctx.restore();
}

function windChip(ctx, sim) {
  const gust = sim.mission.wind * (0.7 + 0.5 * Math.sin(sim.time * 0.35 + sim.windPhase));
  panel(ctx, 18, 124, 150, 34);
  label(ctx, 'WIND', 30, 146, 12, HUD.litDim);
  // The valley wind always blows eastward; show it relative to the nose.
  const rel = Math.PI / 2 - sim.heading;
  ctx.save();
  ctx.translate(88, 141);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 5);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fillStyle = HUD.lit;
  ctx.fill();
  ctx.restore();
  label(ctx, `${gust.toFixed(1)}`, 104, 147, 15, HUD.text);
}

function landingChecklist(ctx, sim) {
  if (!onFinalApproach(sim) || sim.outcome) return;
  const x = 806;
  const y = 300;
  panel(ctx, x, y, 234, 118);
  label(ctx, 'LANDING CHECK', x + 14, y + 26, 13, HUD.lit);
  const rows = [
    ['SPD', `${Math.round(sim.speed)} kt`, sim.speed < 96 ? 'ok' : sim.speed < 110 ? 'warn' : 'bad'],
    ['SINK', `${(sim.climbRate || 0).toFixed(1)} m/s`, (sim.climbRate || 0) > -4.6 ? 'ok' : (sim.climbRate || 0) > -6 ? 'warn' : 'bad'],
    ['BANK', `${Math.round(Math.abs(sim.roll) * 57.3)}°`, Math.abs(sim.roll) < 0.3 ? 'ok' : Math.abs(sim.roll) < 0.45 ? 'warn' : 'bad'],
  ];
  rows.forEach(([name, value, state], i) => {
    const ry = y + 52 + i * 24;
    ctx.beginPath();
    ctx.arc(x + 24, ry - 5, 6, 0, Math.PI * 2);
    ctx.fillStyle = state === 'ok' ? '#3dff7a' : state === 'warn' ? HUD.amber : HUD.warn;
    ctx.fill();
    label(ctx, name, x + 40, ry, 14, HUD.text);
    label(ctx, value, x + 220, ry, 14, HUD.lit, 'right');
  });
}

function scorePopup(ctx, sim) {
  const last = sim.lastRing;
  if (!last) return;
  const age = sim.time - last.at;
  if (age > 1.9) return;
  const cx = W / 2;
  const cy = 238;
  const alpha = age < 1.2 ? 1 : 1 - (age - 1.2) / 0.7;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  if (last.points > 0) {
    const kick = 1 + 0.55 * Math.exp(-age * 5);
    ctx.translate(cx, cy);
    ctx.scale(kick, kick);
    label(ctx, `+${last.points}`, 0, 0, 40, HUD.amber, 'center');
    ctx.scale(1 / kick, 1 / kick);
    ctx.translate(-cx, -cy);
    const centredPct = Math.round(last.centred * 100);
    label(ctx, last.centred >= 0.6 ? `CENTRED ${centredPct}%` : `THREADED ${centredPct}%`, cx, cy + 30, 16, HUD.lit, 'center');
    if (last.combo > 0) label(ctx, `COMBO ×${last.combo}`, cx, cy + 54, 15, HUD.amber, 'center');
  } else {
    label(ctx, 'MISSED', cx, cy, 32, HUD.warn, 'center');
    label(ctx, 'combo reset', cx, cy + 28, 14, HUD.text, 'center');
  }
  ctx.restore();
}

function warnings(ctx, sim) {
  if (sim.outcome) return;
  const flashOn = Math.floor(sim.time * 2.2) % 2 === 0;
  const active = [];
  if (sim.stalled) active.push(['STALL', HUD.warn]);
  const clearance = sim.alt - groundHeightAt(sim.x, sim.z);
  if (clearance < 42 && (sim.climbRate || 0) < -5.5) active.push(['PULL UP', HUD.warn]);
  if (sim.engineOut) active.push(['ENGINE OUT', HUD.warn]);
  else if (sim.fuel < 15) active.push(['LOW FUEL', HUD.amber]);
  active.forEach(([text, colour], i) => {
    if (!flashOn && colour === HUD.warn) return;
    const y = 196 + i * 38;
    panel(ctx, W / 2 - 95, y - 24, 190, 34);
    label(ctx, text, W / 2, y, 20, colour, 'center');
  });
}

function flightPathMarker(ctx, sim) {
  const cx = W / 2;
  const cy = H / 2 - clamp((sim.climbRate || 0) * 2.2, -46, 46);
  ctx.strokeStyle = 'rgba(125, 243, 200, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.moveTo(cx + 10, cy);
  ctx.lineTo(cx + 24, cy);
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx, cy - 17);
  ctx.stroke();
}

const WIDGETS = [
  scorePanel,
  headingTape,
  speedTape,
  altTape,
  horizonBall,
  powerCluster,
  missionPanel,
  objectiveArrow,
  comboChip,
  windChip,
  landingChecklist,
  flightPathMarker,
  scorePopup,
  warnings,
];

export function drawHud(ctx, sim, view = 'chase') {
  for (const widget of WIDGETS) {
    // The cockpit panel already carries gauges and a throttle
    // quadrant, so the glass duplicates stand down in that view.
    if (view === 'cockpit' && (widget === powerCluster || widget === horizonBall)) continue;
    widget(ctx, sim);
  }
}
