// The screens around the flying.
//
// The title with its mission cards, the pause and help overlays,
// and the two ways a sortie can end: the crash report and the
// landing debrief. Each one draws over the live scene — behind the
// title, the valley keeps flying on autopilot.

import { HUD, MISSIONS } from './config.js';

const TYPEFACE = 'system-ui, "Segoe UI", sans-serif';

/** A translucent dark wash so overlay text reads over the bright valley. */
function dimScene(ctx, strength = 0.42) {
  ctx.fillStyle = `rgba(6, 14, 24, ${strength})`;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** A panel with a softly lit edge. */
function paintPanel(ctx, x, y, width, height) {
  ctx.fillStyle = 'rgba(7, 20, 30, 0.88)';
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 14);
  ctx.fill();
  ctx.stroke();
}

/** The winged roundel and wordmark, drawn as vector shapes and type. */
function paintLogo(ctx, centreX, topY, scaleFactor) {
  ctx.save();
  ctx.translate(centreX, topY);
  ctx.scale(scaleFactor, scaleFactor);

  // Roundel with wings through it.
  ctx.strokeStyle = HUD.amber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#eef3f7';
  ctx.beginPath();
  ctx.moveTo(-58, 4);
  ctx.lineTo(-14, -3);
  ctx.lineTo(14, -3);
  ctx.lineTo(58, 4);
  ctx.lineTo(52, 9);
  ctx.lineTo(-52, 9);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d23c2e';
  ctx.fillRect(-58, 4, 12, 5);
  ctx.fillRect(46, 4, 12, 5);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${44 * scaleFactor}px ${TYPEFACE}`;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.fillText('SKYLINE RINGS', centreX, topY + 62 * scaleFactor);
  ctx.shadowBlur = 0;

  ctx.fillStyle = HUD.lit;
  ctx.font = `600 ${15 * scaleFactor}px ${TYPEFACE}`;
  ctx.fillText(
    'Thread the rings. Mind the fuel. Grease the landing.',
    centreX,
    topY + 88 * scaleFactor,
  );
}

/** One mission card: name, brief, course facts and the best score so far. */
function paintMissionCard(ctx, mission, x, y, width, isSelected, bestScore) {
  ctx.fillStyle = isSelected
    ? 'rgba(18, 52, 66, 0.95)'
    : 'rgba(7, 20, 30, 0.85)';
  ctx.strokeStyle = isSelected ? HUD.amber : HUD.panelEdge;
  ctx.lineWidth = isSelected ? 2.2 : 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, 118, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = HUD.amber;
  ctx.font = `800 13px ${TYPEFACE}`;
  ctx.fillText(`MISSION ${mission.id}`, x + 14, y + 24);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 19px ${TYPEFACE}`;
  ctx.fillText(mission.name, x + 14, y + 48);

  ctx.fillStyle = 'rgba(234,252,255,0.85)';
  ctx.font = `400 12.5px ${TYPEFACE}`;
  wrapWords(ctx, mission.brief, x + 14, y + 68, width - 28, 16);

  const parText = `${Math.floor(mission.parSeconds / 60)}:${String(mission.parSeconds % 60).padStart(2, '0')}`;
  const windText =
    mission.wind === 0
      ? 'calm air'
      : mission.wind < 4
        ? 'light crosswind'
        : 'gusting crosswind';
  ctx.fillStyle = HUD.lit;
  ctx.font = `600 12px ${TYPEFACE}`;
  ctx.fillText(
    `${mission.ringCount} rings · fuel ${mission.fuel} · par ${parText} · ${windText}${bestScore ? ` · best ${bestScore}` : ''}`,
    x + 14,
    y + 106,
  );
}

/** Simple word wrap for the short mission briefs. */
function wrapWords(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let currentLine = '';
  let lineY = y;
  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && currentLine) {
      ctx.fillText(currentLine, x, lineY);
      currentLine = word;
      lineY += lineHeight;
    } else {
      currentLine = candidate;
    }
  }
  if (currentLine) ctx.fillText(currentLine, x, lineY);
}

/** The control summary shared by the title and help screens. */
function paintControlSummary(ctx, centreX, topY) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(234,252,255,0.92)';
  ctx.font = `600 14px ${TYPEFACE}`;
  ctx.fillText('Steer: ← → ↑ ↓ or A D W S · or move the mouse', centreX, topY);
  ctx.fillText(
    'Throttle: R / F or mouse wheel · Shift: boost · C: cockpit view',
    centreX,
    topY + 22,
  );
  ctx.fillText('P: pause · M: sound · H: help · Enter: fly', centreX, topY + 44);
}

/** The title screen: logo, mission cards, controls, launch prompt. */
export function drawTitle(ctx, selectedMissionId, bestScores, elapsed) {
  const frameW = ctx.canvas.width;
  const frameH = ctx.canvas.height;
  dimScene(ctx, 0.3);
  paintLogo(ctx, frameW / 2, frameH * 0.095, Math.min(1.15, frameW / 1100));

  const cardWidth = Math.min(300, frameW * 0.29);
  const cardGap = 16;
  const rowWidth = cardWidth * 3 + cardGap * 2;
  const cardsY = frameH * 0.355;
  MISSIONS.forEach((mission, idx) => {
    paintMissionCard(
      ctx,
      mission,
      frameW / 2 - rowWidth / 2 + idx * (cardWidth + cardGap),
      cardsY,
      cardWidth,
      mission.id === selectedMissionId,
      bestScores[mission.id],
    );
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(234,252,255,0.8)';
  ctx.font = `600 13px ${TYPEFACE}`;
  ctx.fillText('Pick a mission with 1 · 2 · 3 or a click', frameW / 2, cardsY + 142);

  paintControlSummary(ctx, frameW / 2, frameH * 0.8);

  if (Math.sin(elapsed * 3.2) > -0.35) {
    ctx.fillStyle = HUD.amber;
    ctx.font = `800 22px ${TYPEFACE}`;
    ctx.fillText('PRESS ENTER OR CLICK TO FLY', frameW / 2, frameH * 0.925);
  }
}

/** The pause overlay. */
export function drawPause(ctx) {
  const frameW = ctx.canvas.width;
  const frameH = ctx.canvas.height;
  dimScene(ctx, 0.5);
  paintPanel(ctx, frameW / 2 - 190, frameH / 2 - 110, 380, 220);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 30px ${TYPEFACE}`;
  ctx.fillText('PAUSED', frameW / 2, frameH / 2 - 56);

  ctx.fillStyle = 'rgba(234,252,255,0.9)';
  ctx.font = `600 15px ${TYPEFACE}`;
  ctx.fillText('P or Esc — back to the sky', frameW / 2, frameH / 2 - 12);
  ctx.fillText('R — restart the sortie', frameW / 2, frameH / 2 + 16);
  ctx.fillText('Q — quit to the title', frameW / 2, frameH / 2 + 44);
}

/** The help overlay: how a sortie is flown and scored. */
export function drawHelp(ctx) {
  const frameW = ctx.canvas.width;
  const frameH = ctx.canvas.height;
  dimScene(ctx, 0.55);
  const panelWidth = Math.min(620, frameW * 0.86);
  paintPanel(ctx, frameW / 2 - panelWidth / 2, frameH / 2 - 190, panelWidth, 380);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 26px ${TYPEFACE}`;
  ctx.fillText('HOW TO FLY', frameW / 2, frameH / 2 - 148);

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(234,252,255,0.92)';
  ctx.font = `400 15px ${TYPEFACE}`;
  const guidance = [
    'Fly through the gold ring, then the next. Dead-centre pays a bonus.',
    'Bank with ← → (or A/D, or the mouse) to turn; climb and dive with ↑ ↓.',
    'Throttle with R/F or the wheel. Climbing bleeds speed — too slow, you stall.',
    'Fuel burns with power. Shift boosts, and drinks. Run dry and you glide.',
    'After the last ring, land on runway 36: slow, wings level, gentle sink.',
    'A greaser touchdown pays most. Hills, rooftops and hard arrivals end it.',
  ];
  guidance.forEach((line, idx) => {
    ctx.fillText(line, frameW / 2 - panelWidth / 2 + 28, frameH / 2 - 104 + idx * 27);
  });

  paintControlSummary(ctx, frameW / 2, frameH / 2 + 96);

  ctx.textAlign = 'center';
  ctx.fillStyle = HUD.amber;
  ctx.font = `700 15px ${TYPEFACE}`;
  ctx.fillText('H or Esc — back', frameW / 2, frameH / 2 + 162);
}

/** The crash report: what happened, and the sortie's numbers. */
export function drawCrash(ctx, flight) {
  const frameW = ctx.canvas.width;
  const frameH = ctx.canvas.height;
  dimScene(ctx, 0.52);
  paintPanel(ctx, frameW / 2 - 250, frameH / 2 - 180, 500, 360);

  ctx.textAlign = 'center';
  ctx.fillStyle = HUD.warn;
  ctx.font = `800 34px ${TYPEFACE}`;
  ctx.fillText('SORTIE LOST', frameW / 2, frameH / 2 - 126);

  ctx.fillStyle = 'rgba(234,252,255,0.92)';
  ctx.font = `400 16px ${TYPEFACE}`;
  ctx.fillText(flight.crashReason, frameW / 2, frameH / 2 - 92);

  paintDebriefStats(ctx, flight, frameW / 2, frameH / 2 - 48);

  ctx.fillStyle = HUD.amber;
  ctx.font = `800 18px ${TYPEFACE}`;
  ctx.fillText('ENTER — FLY AGAIN · Q — TITLE', frameW / 2, frameH / 2 + 148);
}

/** The landing debrief: grade, score breakdown and what comes next. */
export function drawLanded(ctx, flight, bestScore) {
  const frameW = ctx.canvas.width;
  const frameH = ctx.canvas.height;
  dimScene(ctx, 0.4);
  paintPanel(ctx, frameW / 2 - 260, frameH / 2 - 190, 520, 380);

  ctx.textAlign = 'center';
  ctx.fillStyle = HUD.lit;
  ctx.font = `800 34px ${TYPEFACE}`;
  ctx.fillText('MISSION COMPLETE', frameW / 2, frameH / 2 - 134);

  const gradeLines = {
    greaser: 'A greaser — the passengers applaud.',
    firm: 'A firm arrival, safely down.',
    rough: 'Rough, but she is down in one piece.',
  };
  ctx.fillStyle = HUD.amber;
  ctx.font = `700 17px ${TYPEFACE}`;
  ctx.fillText(gradeLines[flight.landingGrade] || '', frameW / 2, frameH / 2 - 100);

  paintDebriefStats(ctx, flight, frameW / 2, frameH / 2 - 58);

  ctx.fillStyle = 'rgba(234,252,255,0.9)';
  ctx.font = `600 14px ${TYPEFACE}`;
  ctx.fillText(
    bestScore ? `Best on this mission: ${bestScore}` : '',
    frameW / 2,
    frameH / 2 + 132,
  );

  ctx.fillStyle = HUD.amber;
  ctx.font = `800 18px ${TYPEFACE}`;
  ctx.fillText('ENTER — FLY AGAIN · Q — TITLE', frameW / 2, frameH / 2 + 162);
}

/** Debrief numbers shared by both endings: score, rings, time, fuel. */
function paintDebriefStats(ctx, flight, centreX, topY) {
  const ringsFlown = flight.rings.filter((gate) => gate.passed).length;
  const wholeMinutes = Math.floor(flight.time / 60);
  const wholeSeconds = Math.floor(flight.time % 60);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 30px ${TYPEFACE}`;
  ctx.fillText(`${flight.score}`, centreX, topY + 6);

  ctx.fillStyle = HUD.litDim;
  ctx.font = `600 11px ${TYPEFACE}`;
  ctx.fillText('SCORE', centreX, topY + 24);

  ctx.fillStyle = 'rgba(234,252,255,0.92)';
  ctx.font = `600 15px ${TYPEFACE}`;
  ctx.fillText(
    `Rings ${ringsFlown}/${flight.rings.length} · Time ${wholeMinutes}:${String(wholeSeconds).padStart(2, '0')} · Fuel left ${Math.ceil(flight.fuel)} · Best combo ×${flight.bestCombo || 0}`,
    centreX,
    topY + 56,
  );

  paintScoreBreakdown(ctx, flight, centreX, topY + 84);
}

/** The score itemised: what each part of the sortie paid. */
function paintScoreBreakdown(ctx, flight, centreX, topY) {
  const parts = flight.scoreParts || {
    base: 0,
    centre: 0,
    combo: 0,
    landing: 0,
    time: 0,
  };
  const rows = [
    ['Rings threaded', parts.base],
    ['Centre bonuses', parts.centre],
    ['Combo bonuses', parts.combo],
  ];
  if (parts.landing > 0) rows.push([`Landing (${flight.landingGrade})`, parts.landing]);
  if (parts.time > 0) rows.push(['Time bonus', parts.time]);

  ctx.font = `600 13px ${TYPEFACE}`;
  rows.forEach(([label, amount], idx) => {
    const rowY = topY + idx * 20;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(234,252,255,0.75)';
    ctx.fillText(label, centreX + 40, rowY);
    ctx.textAlign = 'left';
    ctx.fillStyle = HUD.lit;
    ctx.fillText(`${amount}`, centreX + 52, rowY);
  });
}
