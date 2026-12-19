// The words around the flying: title, briefing, debrief, pause, help.
//
// Each screen is a painter over whatever the renderer already put
// on the canvas — the title floats over a live golden-hour valley,
// the debrief over the frozen final frame. Panels share one visual
// language: dark glass, cyan edge, amber for the thing that matters.

import { HUD, MISSIONS, SCORING } from './config.js';

const W = 1280;
const H = 720;

function glass(ctx, x, y, w, h, edge = HUD.panelEdge) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = 'rgba(6, 18, 24, 0.84)';
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour, align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px "Trebuchet MS", sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxWidth, size, colour, lineHeight = 22) {
  ctx.font = `${size}px "Trebuchet MS", sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = 'left';
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

function dim(ctx, alpha = 0.35) {
  ctx.fillStyle = `rgba(4, 12, 18, ${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

/**
 * Title screen: the valley at golden hour behind three mission
 * cards. `selected` is the highlighted mission index.
 */
export function drawTitle(ctx, selected) {
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(6, 16, 26, 0.42)');
  shade.addColorStop(0.45, 'rgba(6, 16, 26, 0)');
  shade.addColorStop(1, 'rgba(6, 16, 26, 0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  text(ctx, 'SKYLINE RINGS', 56, 104, 64, '#ffffff');
  text(ctx, 'Thread the rings. Mind the fuel. Grease the landing.', 58, 142, 21, '#ffe2a8', 'left', 'normal');
  text(ctx, 'A valley flight game in three sorties', 58, 172, 15, 'rgba(234, 252, 255, 0.85)', 'left', 'normal');

  // Mission cards along the bottom.
  const cardW = 372;
  const cardH = 196;
  const gap = 26;
  const totalW = cardW * 3 + gap * 2;
  const startX = (W - totalW) / 2;
  const cardY = H - cardH - 74;
  MISSIONS.forEach((mission, i) => {
    const x = startX + i * (cardW + gap);
    const active = i === selected;
    glass(ctx, x, cardY, cardW, cardH, active ? HUD.amber : HUD.panelEdge);
    if (active) {
      ctx.fillStyle = HUD.amber;
      ctx.fillRect(x + 18, cardY + 16, 54, 5);
    }
    text(ctx, `MISSION ${mission.id}`, x + 20, cardY + 46, 13, HUD.litDim);
    text(ctx, mission.name, x + 20, cardY + 78, 27, HUD.text);
    wrap(ctx, mission.brief, x + 20, cardY + 106, cardW - 40, 14.5, 'rgba(234, 252, 255, 0.88)', 20);
    text(ctx, `${mission.ringCount} rings · par ${mission.parSeconds}s`, x + 20, cardY + 160, 14, HUD.lit);
    text(ctx, mission.wind > 0 ? `crosswind ${mission.wind}` : 'calm air', x + cardW - 20, cardY + 160, 14, HUD.litDim, 'right');
    text(ctx, active ? 'ENTER — BRIEFING' : `PRESS ${i + 1}`, x + 20, cardY + 184, 12.5, active ? HUD.amber : HUD.litDim);
  });

  text(ctx, '1/2/3 choose mission · ENTER briefing · H help', W / 2, H - 34, 15, 'rgba(234, 252, 255, 0.9)', 'center', 'normal');
}

/** Pre-flight briefing for one mission. */
export function drawBrief(ctx, mission) {
  dim(ctx, 0.45);
  const w = 680;
  const h = 470;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  glass(ctx, x, y, w, h, HUD.amber);
  text(ctx, `MISSION ${mission.id} — ${mission.name.toUpperCase()}`, x + 36, y + 58, 28, HUD.text);
  wrap(ctx, mission.brief, x + 36, y + 96, w - 72, 17, 'rgba(234, 252, 255, 0.92)', 24);

  const stats = [
    ['Rings', `${mission.ringCount} gates, ${mission.ringRadius} m across`],
    ['Fuel', `${mission.fuel} units — boost drinks it fast`],
    ['Wind', mission.wind > 0 ? `${mission.wind} m/s gusting crosswind` : 'calm'],
    ['Par time', `${mission.parSeconds}s (beat it for time bonus)`],
  ];
  stats.forEach(([k, v], i) => {
    const ry = y + 168 + i * 32;
    text(ctx, k, x + 36, ry, 15, HUD.litDim);
    text(ctx, v, x + 170, ry, 15, HUD.text, 'left', 'normal');
  });

  text(ctx, 'HOW IT SCORES', x + 36, y + 322, 14, HUD.amber);
  const lines = [
    `Each ring pays ${SCORING.ringBase} plus up to ${SCORING.ringCentreBonus} for threading the middle.`,
    `Centred passes build a combo (up to ×${SCORING.comboCap}); a sloppy pass or a miss resets it.`,
    'After the last ring, land on runway 36 — slow, wings level, gentle sink.',
    'A greaser touchdown is worth the most. The hills and rooftops are not.',
  ];
  lines.forEach((line, i) => {
    text(ctx, line, x + 36, y + 350 + i * 25, 14.5, 'rgba(234, 252, 255, 0.88)', 'left', 'normal');
  });

  text(ctx, 'ENTER — TAKE OFF', x + 36, y + h - 28, 17, HUD.lit);
  text(ctx, 'ESC — BACK', x + w - 36, y + h - 28, 15, HUD.litDim, 'right');
}

/** Post-flight debrief with the full score breakdown. */
export function drawDebrief(ctx, sim) {
  dim(ctx, 0.5);
  const w = 620;
  const h = 512;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  const landed = sim.outcome === 'landed';
  glass(ctx, x, y, w, h, landed ? HUD.lit : HUD.warn);

  if (landed) {
    text(ctx, `LANDED — ${sim.landingGrade.toUpperCase()}`, x + 36, y + 62, 32, HUD.lit);
    text(ctx, sim.landingGrade === 'greaser'
      ? 'Butter. The clubhouse applauds.'
      : sim.landingGrade === 'firm'
        ? 'Firm, but the gear held.'
        : 'Rough — the mechanic sends a bill.', x + 36, y + 94, 16, 'rgba(234, 252, 255, 0.9)', 'left', 'normal');
  } else {
    text(ctx, 'SORTIE LOST', x + 36, y + 62, 32, HUD.warn);
    wrap(ctx, sim.crashReason || 'The flight ended early.', x + 36, y + 94, w - 72, 16, 'rgba(234, 252, 255, 0.9)', 22);
  }

  const passed = sim.rings.filter((r) => r.passed).length;
  const missed = sim.rings.filter((r) => r.missed).length;
  text(ctx, `${sim.mission.name} · rings ${passed}/${sim.rings.length} · missed ${missed} · best combo ×${sim.bestCombo}`,
    x + 36, y + 138, 15, HUD.litDim, 'left', 'normal');

  const rows = [
    ['Ring base', sim.scoreParts.base],
    ['Centre bonuses', sim.scoreParts.centre],
    ['Combo bonuses', sim.scoreParts.combo],
    ['Landing', sim.scoreParts.landing],
    ['Time bonus', sim.scoreParts.time],
  ];
  rows.forEach(([k, v], i) => {
    const ry = y + 190 + i * 36;
    text(ctx, k, x + 36, ry, 17, 'rgba(234, 252, 255, 0.88)', 'left', 'normal');
    text(ctx, String(v), x + w - 36, ry, 17, HUD.text, 'right');
    ctx.strokeStyle = 'rgba(120, 230, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 36, ry + 12);
    ctx.lineTo(x + w - 36, ry + 12);
    ctx.stroke();
  });

  text(ctx, 'TOTAL', x + 36, y + 396, 20, HUD.amber);
  text(ctx, String(sim.score), x + w - 36, y + 400, 34, HUD.amber, 'right');

  const mins = Math.floor(sim.time / 60);
  const secs = Math.floor(sim.time % 60);
  text(ctx, `Flight time ${mins}:${String(secs).padStart(2, '0')} · fuel left ${Math.round(sim.fuel)}`,
    x + 36, y + 438, 15, HUD.litDim, 'left', 'normal');
  text(ctx, 'ENTER — BACK TO TITLE', x + 36, y + h - 30, 16, HUD.lit);
}

export function drawPause(ctx) {
  dim(ctx, 0.55);
  glass(ctx, W / 2 - 220, H / 2 - 130, 440, 260);
  text(ctx, 'PAUSED', W / 2, H / 2 - 58, 36, HUD.text, 'center');
  text(ctx, 'P — resume', W / 2, H / 2 - 6, 17, HUD.lit, 'center', 'normal');
  text(ctx, 'H — help', W / 2, H / 2 + 26, 17, HUD.lit, 'center', 'normal');
  text(ctx, 'ESC — abandon sortie', W / 2, H / 2 + 58, 17, HUD.litDim, 'center', 'normal');
}

const HELP_ROWS = [
  ['Steer', 'Arrow keys or WASD (mouse also steers)'],
  ['Throttle', 'R / F, or the mouse wheel'],
  ['Boost', 'Hold Shift — fast, thirsty'],
  ['Cockpit view', 'C toggles chase / cockpit'],
  ['Pause', 'P'],
  ['Mute', 'M'],
  ['Start', 'Enter'],
];

export function drawHelp(ctx) {
  dim(ctx, 0.55);
  const w = 640;
  const h = 480;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  glass(ctx, x, y, w, h);
  text(ctx, 'HOW TO FLY', x + 36, y + 56, 28, HUD.text);
  HELP_ROWS.forEach(([k, v], i) => {
    const ry = y + 104 + i * 34;
    text(ctx, k, x + 36, ry, 16, HUD.lit);
    text(ctx, v, x + 210, ry, 16, 'rgba(234, 252, 255, 0.9)', 'left', 'normal');
  });
  text(ctx, 'FLYING TIPS', x + 36, y + 362, 14, HUD.amber);
  const tips = [
    'Thread rings through the middle: the combo is where the points live.',
    'Below 52 knots with the nose up, the wing stalls — lower the nose.',
    'Watch the PAPI lights on final: two white, two red means on slope.',
    'Land slow, level and gentle for the greaser bonus.',
  ];
  tips.forEach((tip, i) => {
    text(ctx, tip, x + 36, y + 390 + i * 24, 14.5, 'rgba(234, 252, 255, 0.88)', 'left', 'normal');
  });
  text(ctx, 'H or ESC — CLOSE', x + 36, y + h - 26, 15, HUD.litDim);
}
