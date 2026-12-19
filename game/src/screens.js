// The screens around the flying.
//
// The title with its mission cards, the pause and help overlays,
// and the two ways a sortie can end: the crash report and the
// landing debrief. Each one draws over the live scene — behind
// the title, the valley keeps flying on autopilot.

import { HUD, MISSIONS } from './config.js';

const FONT_STACK = 'system-ui, "Segoe UI", sans-serif';

/** A translucent dark wash so overlay text reads over the bright valley. */
function washScene(g, strength = .42) {
  g.fillStyle = `rgba(6, 14, 24, ${strength})`;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
}

/** A panel with a softly lit edge. */
function drawPanel(g, x, y, w, h) {
  g.fillStyle = 'rgba(7, 20, 30, 0.88)';
  g.strokeStyle = HUD.panelEdge;
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(x, y, w, h, 14);
  g.fill();
  g.stroke();
}

/** The winged roundel and wordmark, drawn as vector shapes and type. */
function drawLogo(g, centreX, topY, scale) {
  g.save();
  g.translate(centreX, topY);
  g.scale(scale, scale);

  // Roundel with wings through it.
  g.strokeStyle = HUD.amber;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 21, 0, Math.PI * 2);
  g.stroke();

  g.fillStyle = '#eef3f7';
  g.beginPath();
  g.moveTo(-58, 4);
  g.lineTo(-14, -3);
  g.lineTo(14, -3);
  g.lineTo(58, 4);
  g.lineTo(52, 9);
  g.lineTo(-52, 9);
  g.closePath();
  g.fill();

  g.fillStyle = '#d23c2e';
  g.fillRect(-58, 4, 12, 5);
  g.fillRect(46, 4, 12, 5);
  g.restore();

  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = `800 ${44 * scale}px ${FONT_STACK}`;
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 10;
  g.fillText('SKYLINE RINGS', centreX, topY + 62 * scale);
  g.shadowBlur = 0;

  g.fillStyle = HUD.lit;
  g.font = `600 ${15 * scale}px ${FONT_STACK}`;
  g.fillText('Thread the rings. Mind the fuel. Grease the landing.', centreX, topY + 88 * scale);
}

/** One mission card: name, brief, course facts and the best score so far. */
function drawMissionCard(g, mission, x, y, w, selected, best) {
  g.fillStyle = selected ? 'rgba(18, 52, 66, 0.95)' : 'rgba(7, 20, 30, 0.85)';
  g.strokeStyle = selected ? HUD.amber : HUD.panelEdge;
  g.lineWidth = selected ? 2.2 : 1.2;
  g.beginPath();
  g.roundRect(x, y, w, 118, 12);
  g.fill();
  g.stroke();

  g.textAlign = 'left';
  g.fillStyle = HUD.amber;
  g.font = `800 13px ${FONT_STACK}`;
  g.fillText(`MISSION ${mission.id}`, x + 14, y + 24);

  g.fillStyle = '#ffffff';
  g.font = `700 19px ${FONT_STACK}`;
  g.fillText(mission.name, x + 14, y + 48);

  g.fillStyle = 'rgba(234,252,255,0.85)';
  g.font = `400 12.5px ${FONT_STACK}`;
  wrapText(g, mission.brief, x + 14, y + 68, w - 28, 16);

  const parText = `${Math.floor(mission.parSeconds / 60)}:${String(mission.parSeconds % 60).padStart(2, '0')}`;
  let windText;
  if (mission.wind === 0) windText = 'calm air';
  else if (mission.wind < 4) windText = 'light crosswind';
  else windText = 'gusting crosswind';
  g.fillStyle = HUD.lit;
  g.font = `600 12px ${FONT_STACK}`;
  g.fillText(
    `${mission.ringCount} rings · fuel ${mission.fuel} · par ${parText} · ${windText}${best ? ` · best ${best}` : ''}`,
    x + 14,
    y + 106,
  );
}

/** Simple word wrap for the short mission briefs. */
function wrapText(g, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (g.measureText(candidate).width > maxWidth && line) {
      g.fillText(line, x, lineY);
      line = word;
      lineY += lineHeight;
    } else {
      line = candidate;
    }
  }
  if (line) g.fillText(line, x, lineY);
}

/** The control summary shared by the title and help screens. */
function drawControlSummary(g, centreX, topY) {
  g.textAlign = 'center';
  g.fillStyle = 'rgba(234,252,255,0.92)';
  g.font = `600 14px ${FONT_STACK}`;
  g.fillText('Steer: ← → ↑ ↓ or A D W S · or move the mouse', centreX, topY);
  g.fillText('Throttle: R / F or mouse wheel · Shift: boost · C: cockpit view', centreX, topY + 22);
  g.fillText('P: pause · M: sound · H: help · Enter: fly', centreX, topY + 44);
}

/** The title screen: logo, mission cards, controls, launch prompt. */
export function drawTitle(g, selectedId, bestScores, elapsed) {
  const W = g.canvas.width;
  const H = g.canvas.height;
  washScene(g, .3);
  drawLogo(g, W / 2, H * .095, Math.min(1.15, W / 1100));

  const cardW = Math.min(300, W * .29);
  const cardGap = 16;
  const rowW = cardW * 3 + cardGap * 2;
  const cardsY = H * .355;
  for (let i = 0; i < MISSIONS.length; i++) {
    const mission = MISSIONS[i];
    drawMissionCard(
      g,
      mission,
      W / 2 - rowW / 2 + i * (cardW + cardGap),
      cardsY,
      cardW,
      mission.id === selectedId,
      bestScores[mission.id],
    );
  }

  g.textAlign = 'center';
  g.fillStyle = 'rgba(234,252,255,0.8)';
  g.font = `600 13px ${FONT_STACK}`;
  g.fillText('Pick a mission with 1 · 2 · 3 or a click', W / 2, cardsY + 142);

  drawControlSummary(g, W / 2, H * .8);

  if (Math.sin(elapsed * 3.2) > -.35) {
    g.fillStyle = HUD.amber;
    g.font = `800 22px ${FONT_STACK}`;
    g.fillText('PRESS ENTER OR CLICK TO FLY', W / 2, H * .925);
  }
}

/** The pause overlay. */
export function drawPause(g) {
  const W = g.canvas.width;
  const H = g.canvas.height;
  washScene(g, .5);
  drawPanel(g, W / 2 - 190, H / 2 - 110, 380, 220);

  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = `800 30px ${FONT_STACK}`;
  g.fillText('PAUSED', W / 2, H / 2 - 56);

  g.fillStyle = 'rgba(234,252,255,0.9)';
  g.font = `600 15px ${FONT_STACK}`;
  g.fillText('P or Esc — back to the sky', W / 2, H / 2 - 12);
  g.fillText('R — restart the sortie', W / 2, H / 2 + 16);
  g.fillText('Q — quit to the title', W / 2, H / 2 + 44);
}

/** The help overlay: how a sortie is flown and scored. */
export function drawHelp(g) {
  const W = g.canvas.width;
  const H = g.canvas.height;
  washScene(g, .55);
  const panelW = Math.min(620, W * .86);
  drawPanel(g, W / 2 - panelW / 2, H / 2 - 190, panelW, 380);

  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = `800 26px ${FONT_STACK}`;
  g.fillText('HOW TO FLY', W / 2, H / 2 - 148);

  g.textAlign = 'left';
  g.fillStyle = 'rgba(234,252,255,0.92)';
  g.font = `400 15px ${FONT_STACK}`;
  const guidance = [
    'Fly through the gold ring, then the next. Dead-centre pays a bonus.',
    'Bank with ← → (or A/D, or the mouse) to turn; climb and dive with ↑ ↓.',
    'Throttle with R/F or the wheel. Climbing bleeds speed — too slow, you stall.',
    'Fuel burns with power. Shift boosts, and drinks. Run dry and you glide.',
    'After the last ring, land on runway 36: slow, wings level, gentle sink.',
    'A greaser touchdown pays most. Hills, rooftops and hard arrivals end it.',
  ];
  for (let i = 0; i < guidance.length; i++) {
    g.fillText(guidance[i], W / 2 - panelW / 2 + 28, H / 2 - 104 + i * 27);
  }

  drawControlSummary(g, W / 2, H / 2 + 96);

  g.textAlign = 'center';
  g.fillStyle = HUD.amber;
  g.font = `700 15px ${FONT_STACK}`;
  g.fillText('H or Esc — back', W / 2, H / 2 + 162);
}

/** The crash report: what happened, and the sortie's numbers. */
export function drawCrash(g, sim) {
  const W = g.canvas.width;
  const H = g.canvas.height;
  washScene(g, .52);
  drawPanel(g, W / 2 - 250, H / 2 - 180, 500, 360);

  g.textAlign = 'center';
  g.fillStyle = HUD.warn;
  g.font = `800 34px ${FONT_STACK}`;
  g.fillText('SORTIE LOST', W / 2, H / 2 - 126);

  g.fillStyle = 'rgba(234,252,255,0.92)';
  g.font = `400 16px ${FONT_STACK}`;
  g.fillText(sim.crashReason, W / 2, H / 2 - 92);

  drawDebriefStats(g, sim, W / 2, H / 2 - 48);

  g.fillStyle = HUD.amber;
  g.font = `800 18px ${FONT_STACK}`;
  g.fillText('ENTER — FLY AGAIN · Q — TITLE', W / 2, H / 2 + 148);
}

/** The landing debrief: grade, score breakdown and what comes next. */
export function drawLanded(g, sim, best) {
  const W = g.canvas.width;
  const H = g.canvas.height;
  washScene(g, .4);
  drawPanel(g, W / 2 - 260, H / 2 - 190, 520, 380);

  g.textAlign = 'center';
  g.fillStyle = HUD.lit;
  g.font = `800 34px ${FONT_STACK}`;
  g.fillText('MISSION COMPLETE', W / 2, H / 2 - 134);

  const gradeLines = {
    greaser: 'A greaser — the passengers applaud.',
    firm: 'A firm arrival, safely down.',
    rough: 'Rough, but she is down in one piece.',
  };
  g.fillStyle = HUD.amber;
  g.font = `700 17px ${FONT_STACK}`;
  g.fillText(gradeLines[sim.landingGrade] || '', W / 2, H / 2 - 100);

  drawDebriefStats(g, sim, W / 2, H / 2 - 58);

  g.fillStyle = 'rgba(234,252,255,0.9)';
  g.font = `600 14px ${FONT_STACK}`;
  g.fillText(best ? `Best on this mission: ${best}` : '', W / 2, H / 2 + 132);

  g.fillStyle = HUD.amber;
  g.font = `800 18px ${FONT_STACK}`;
  g.fillText('ENTER — FLY AGAIN · Q — TITLE', W / 2, H / 2 + 162);
}

/** Debrief numbers shared by both endings: score, rings, time, fuel. */
function drawDebriefStats(g, sim, centreX, topY) {
  const ringsFlown = sim.rings.filter((ring) => ring.passed).length;
  const minutes = Math.floor(sim.time / 60);
  const seconds = Math.floor(sim.time % 60);

  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = `800 30px ${FONT_STACK}`;
  g.fillText(`${sim.score}`, centreX, topY + 6);

  g.fillStyle = HUD.litDim;
  g.font = `600 11px ${FONT_STACK}`;
  g.fillText('SCORE', centreX, topY + 24);

  g.fillStyle = 'rgba(234,252,255,0.92)';
  g.font = `600 15px ${FONT_STACK}`;
  g.fillText(
    `Rings ${ringsFlown}/${sim.rings.length} · Time ${minutes}:${String(seconds).padStart(2, '0')} · Fuel left ${Math.ceil(sim.fuel)} · Best combo ×${sim.bestCombo || 0}`,
    centreX,
    topY + 56,
  );

  drawScoreBreakdown(g, sim, centreX, topY + 84);
}

/** The score itemised: what each part of the sortie paid. */
function drawScoreBreakdown(g, sim, centreX, topY) {
  const parts = sim.scoreParts || { base: 0, centre: 0, combo: 0, landing: 0, time: 0 };
  const rows = [
    ['Rings threaded', parts.base],
    ['Centre bonuses', parts.centre],
    ['Combo bonuses', parts.combo],
  ];
  if (parts.landing > 0) rows.push([`Landing (${sim.landingGrade})`, parts.landing]);
  if (parts.time > 0) rows.push(['Time bonus', parts.time]);

  g.font = `600 13px ${FONT_STACK}`;
  for (let i = 0; i < rows.length; i++) {
    const rowY = topY + i * 20;
    g.textAlign = 'right';
    g.fillStyle = 'rgba(234,252,255,0.75)';
    g.fillText(rows[i][0], centreX + 40, rowY);
    g.textAlign = 'left';
    g.fillStyle = HUD.lit;
    g.fillText(`${rows[i][1]}`, centreX + 52, rowY);
  }
}
