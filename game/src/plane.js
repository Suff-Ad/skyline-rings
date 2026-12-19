// The aircraft themselves: the player's little tourer seen from
// behind, the view over its instrument panel, and the distant
// silhouettes of valley traffic.
//
// Each painter is assembled from small shape helpers — a wing is a
// tapered slab with seams, a gauge is a dial with a needle — so the
// detail (panel lines, gear legs, livery letters, yoke horns)
// reads as construction rather than clip-art. Everything is drawn
// from sim state: bank rolls the airframe, throttle moves the
// quadrant lever, hard banks trail vapour off the tips.

import { clamp } from './random.js';

const LIVERY = {
  cream: '#f3ead8',
  creamShade: '#d9cdb2',
  red: '#c23b2a',
  redDark: '#96291b',
  glass: '#9fd4e8',
  glassDark: '#4d7d96',
  tyre: '#23272c',
  metal: '#8b939c',
};

function slab(ctx, x0, y0, x1, y1, x2, y2, x3, y3, fill) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, fill, alpha = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function seam(ctx, x0, y0, x1, y1, alpha = 0.35) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = `rgba(70, 55, 40, ${alpha})`;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

/**
 * The player's plane from the chase camera: rear three-quarter
 * view, banked with the sim, vapour streaming in hard turns.
 * (cx, cy) is the airframe centre; scale 1 ≈ 340 px wingspan.
 */
export function drawChasePlane(ctx, sim, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(sim.roll * 0.65);
  ctx.scale(scale, scale);
  const lift = clamp(-sim.pitch, -0.5, 0.5) * 26;
  ctx.translate(0, lift);

  // Propeller disc, seen past the fuselage.
  const propAngle = sim.time * 37;
  ellipse(ctx, 0, -34, 74, 74, '#dfe9ee', 0.13);
  ctx.save();
  ctx.translate(0, -34);
  ctx.rotate(propAngle);
  ctx.strokeStyle = 'rgba(40, 44, 50, 0.35)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-70, 0);
  ctx.lineTo(70, 0);
  ctx.stroke();
  ctx.restore();

  // Main wing: one tapered slab, red tips, seams and aileron lines.
  slab(ctx, -176, -6, 176, -6, 150, 30, -150, 30, LIVERY.cream);
  slab(ctx, -176, -6, -138, -4, -124, 28, -150, 30, LIVERY.red);
  slab(ctx, 176, -6, 138, -4, 124, 28, 150, 30, LIVERY.red);
  slab(ctx, -176, -6, 176, -6, 168, 2, -168, 2, LIVERY.creamShade);
  for (const sx of [-96, -52, 52, 96]) seam(ctx, sx, -4, sx * 0.88, 28);
  seam(ctx, -150, 18, -60, 18, 0.3);
  seam(ctx, 60, 18, 150, 18, 0.3);

  // Livery letters across the right wing.
  ctx.save();
  ctx.translate(88, 12);
  ctx.rotate(-0.03);
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = LIVERY.redDark;
  ctx.textAlign = 'center';
  ctx.fillText('SR-36', 0, 0);
  ctx.restore();

  // Navigation lights on the tips.
  ellipse(ctx, -174, 6, 5, 5, '#ff4b4b', 0.9);
  ellipse(ctx, 174, 6, 5, 5, '#3dff7a', 0.9);

  // Tail feathers, nearest the camera: fin up, stabiliser across.
  slab(ctx, -86, 52, 86, 52, 70, 70, -70, 70, LIVERY.cream);
  slab(ctx, -86, 52, -58, 52, -52, 68, -70, 70, LIVERY.red);
  slab(ctx, 86, 52, 58, 52, 52, 68, 70, 70, LIVERY.red);
  slab(ctx, -7, 54, 7, 54, 5, -16, -9, -12, LIVERY.red);
  seam(ctx, 0, 50, -2, -8, 0.3);

  // Fuselage: a shaded barrel with a glasshouse on top.
  const bodyGrad = ctx.createLinearGradient(-30, 0, 30, 0);
  bodyGrad.addColorStop(0, LIVERY.creamShade);
  bodyGrad.addColorStop(0.45, LIVERY.cream);
  bodyGrad.addColorStop(1, LIVERY.creamShade);
  ctx.beginPath();
  ctx.ellipse(0, 8, 30, 62, 0, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  slab(ctx, -30, 22, 30, 22, 28, 34, -28, 34, LIVERY.red);
  for (const sy of [-28, 2, 44]) {
    ctx.beginPath();
    ctx.ellipse(0, sy, 29 - Math.abs(sy) * 0.12, 7, 0, 0.15, Math.PI - 0.15);
    ctx.strokeStyle = 'rgba(70, 55, 40, 0.3)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
  ellipse(ctx, 0, -30, 19, 26, LIVERY.glassDark);
  ellipse(ctx, -5, -38, 10, 16, LIVERY.glass, 0.85);
  seam(ctx, 0, -56, 0, -8, 0.45);

  // Antenna mast and its wire back to the fin.
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.lineTo(0, -66);
  ctx.strokeStyle = LIVERY.tyre;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  seam(ctx, 0, -66, -4, -14, 0.5);

  // Fixed gear: legs, spats and wheels below the wing roots.
  for (const side of [-1, 1]) {
    slab(ctx, side * 34, 26, side * 44, 26, side * 52, 62, side * 42, 62, LIVERY.metal);
    ellipse(ctx, side * 48, 68, 10, 13, LIVERY.tyre);
    ellipse(ctx, side * 48, 68, 4.5, 6, LIVERY.metal);
    slab(ctx, side * 38, 56, side * 58, 56, side * 56, 66, side * 40, 66, LIVERY.red);
  }
  ellipse(ctx, 0, 72, 6, 8, LIVERY.tyre);

  // Wingtip vapour in a hard bank: twin ribbons curling away,
  // drawn last so they stream over the fields behind.
  const bank = Math.abs(sim.roll);
  if (bank > 0.48) {
    const strength = clamp((bank - 0.48) * 2.2, 0, 1);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      const tipX = side * 170;
      ctx.moveTo(tipX, 14);
      for (let k = 1; k <= 8; k += 1) {
        const wobble = Math.sin(sim.time * 9 + k * 1.7 + side) * 3.2 * k * 0.4;
        ctx.lineTo(tipX + side * k * 6 + wobble, 14 + k * 16);
      }
      ctx.strokeStyle = `rgba(248, 252, 255, ${0.8 * strength})`;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = `rgba(248, 252, 255, ${0.35 * strength})`;
      ctx.lineWidth = 15;
      ctx.stroke();
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------
// Cockpit: cowling, prop arc, panel with four gauges, yoke,
// throttle quadrant, maker's placard and a sheen on the glass.
// ---------------------------------------------------------------------

function gauge(ctx, x, y, r, label, value, frac, warnAt = null) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#10181d';
  ctx.fill();
  ctx.strokeStyle = '#5d707c';
  ctx.lineWidth = 3;
  ctx.stroke();
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  for (let k = 0; k <= 10; k += 1) {
    const a = a0 + (a1 - a0) * (k / 10);
    const inner = k % 5 === 0 ? r - 13 : r - 8;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
    ctx.strokeStyle = warnAt !== null && k / 10 <= warnAt ? '#ff5d5d' : '#cfe8f2';
    ctx.lineWidth = k % 5 === 0 ? 2.4 : 1.3;
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * clamp(frac, 0, 1);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(na) * (r - 12), y + Math.sin(na) * (r - 12));
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ellipse(ctx, x, y, 4.5, 4.5, '#8b939c');
  ctx.fillStyle = '#cfe8f2';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#7df3c8';
  ctx.fillText(value, x, y + r * 0.52 + 19);
}

export function drawCockpit(ctx, sim, W, H) {
  const cx = W / 2;

  // Prop arc and spinner, blurred by speed.
  ellipse(ctx, cx, H * 0.42, 215, 215, '#e8f2f6', 0.09);
  ctx.save();
  ctx.translate(cx, H * 0.42);
  ctx.rotate(sim.time * 41);
  ctx.strokeStyle = 'rgba(30, 34, 40, 0.28)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-205, 0);
  ctx.lineTo(205, 0);
  ctx.stroke();
  ctx.restore();

  // Cowling hump rising from the panel.
  const cowl = ctx.createLinearGradient(0, H * 0.62, 0, H);
  cowl.addColorStop(0, LIVERY.red);
  cowl.addColorStop(1, LIVERY.redDark);
  ctx.beginPath();
  ctx.moveTo(cx - 150, H * 0.72);
  ctx.quadraticCurveTo(cx, H * 0.56, cx + 150, H * 0.72);
  ctx.lineTo(cx + 190, H);
  ctx.lineTo(cx - 190, H);
  ctx.closePath();
  ctx.fillStyle = cowl;
  ctx.fill();
  ellipse(ctx, cx, H * 0.64, 26, 14, '#7c2013');

  // Instrument panel slab.
  const panel = ctx.createLinearGradient(0, H * 0.68, 0, H);
  panel.addColorStop(0, '#26313a');
  panel.addColorStop(1, '#131c22');
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H * 0.76);
  ctx.quadraticCurveTo(cx, H * 0.64, W, H * 0.76);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = panel;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, H * 0.76);
  ctx.quadraticCurveTo(cx, H * 0.64, W, H * 0.76);
  ctx.strokeStyle = 'rgba(160, 200, 215, 0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Four gauges: knots, altitude feet, vertical speed, fuel.
  const gy = H * 0.845;
  gauge(ctx, cx - 290, gy, 54, 'KNOTS', String(Math.round(sim.speed)), sim.speed / 200);
  gauge(ctx, cx - 100, gy, 54, 'ALT FT', String(Math.round(sim.alt * 3.281)), (sim.alt * 3.281) / 2000);
  gauge(ctx, cx + 100, gy, 54, 'V/S', (sim.climbRate >= 0 ? '+' : '') + (sim.climbRate || 0).toFixed(1), ((sim.climbRate || 0) + 15) / 30);
  gauge(ctx, cx + 290, gy, 54, 'FUEL', String(Math.round(sim.fuel)), sim.fuel / 100, 0.18);

  // Compass ball above the panel centre.
  ellipse(ctx, cx, H * 0.705, 30, 20, '#10181d');
  ctx.strokeStyle = '#5d707c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, H * 0.705, 30, 20, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#cfe8f2';
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  const deg = Math.round(((sim.heading * 180) / Math.PI % 360 + 360) % 360);
  ctx.fillText(String(deg).padStart(3, '0') + '°', cx, H * 0.705 + 5);

  // Yoke: column and twin horns.
  ctx.strokeStyle = '#42525e';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, H * 0.99);
  ctx.lineTo(cx, H * 0.92);
  ctx.stroke();
  ctx.lineWidth = 10;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx, H * 0.925);
    ctx.quadraticCurveTo(cx + side * 46, H * 0.9, cx + side * 62, H * 0.925);
    ctx.stroke();
  }
  ellipse(ctx, cx, H * 0.922, 15, 11, '#1d262e');

  // Throttle quadrant on the right.
  const qx = cx + 440;
  const qy = H * 0.82;
  ctx.fillStyle = '#0c1116';
  ctx.fillRect(qx - 16, qy - 52, 32, 104);
  ctx.strokeStyle = '#5d707c';
  ctx.lineWidth = 2;
  ctx.strokeRect(qx - 16, qy - 52, 32, 104);
  const leverY = qy + 44 - sim.throttle * 88;
  ctx.strokeStyle = '#cfe8f2';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(qx, qy + 48);
  ctx.lineTo(qx, leverY);
  ctx.stroke();
  ellipse(ctx, qx, leverY, 11, 11, '#e8eef2');
  ctx.fillStyle = '#cfe8f2';
  ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
  ctx.fillText('THR', qx, qy + 74);

  // Maker's placard on the left.
  const px = cx - 440;
  ctx.fillStyle = '#c9a45c';
  ctx.fillRect(px - 62, qy - 34, 124, 58);
  ctx.strokeStyle = '#7c5f24';
  ctx.lineWidth = 2;
  ctx.strokeRect(px - 62, qy - 34, 124, 58);
  ctx.fillStyle = '#3a2c10';
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.fillText('SKYLINE SR-36', px, qy - 10);
  ctx.font = '11px "Trebuchet MS", sans-serif';
  ctx.fillText('VALLEY AERO CLUB', px, qy + 8);

  // Canopy frame pillars and a sheen across the glass.
  ctx.fillStyle = 'rgba(16, 24, 30, 0.85)';
  slab(ctx, 0, 0, 120, 0, 46, H * 0.42, 0, H * 0.5, 'rgba(16, 24, 30, 0.85)');
  slab(ctx, W, 0, W - 120, 0, W - 46, H * 0.42, W, H * 0.5, 'rgba(16, 24, 30, 0.85)');
  const sheen = ctx.createLinearGradient(0, 0, W * 0.7, H * 0.5);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.03)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W * 0.55, 0);
  ctx.lineTo(W * 0.2, H * 0.55);
  ctx.lineTo(0, H * 0.4);
  ctx.closePath();
  ctx.fill();
}

/**
 * A distant traffic plane: fuselage, wing bar and tail, rotated to
 * its screen heading and tinted per aircraft.
 */
export function drawTrafficPlane(ctx, x, y, size, angle, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  slab(ctx, -16, -2, 16, -2, 13, 3, -13, 3, colour);
  ellipse(ctx, 0, 0, 4.5, 11, colour);
  slab(ctx, -6, 9, 6, 9, 5, 12, -5, 12, colour);
  ellipse(ctx, 0, -8, 2.4, 3.4, 'rgba(230, 244, 250, 0.8)');
  ctx.restore();
}
