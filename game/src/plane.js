// The aircraft artwork.
//
// The player's plane from the chase camera — a built-looking
// propeller plane with stripes, glass and navigation lights — the
// cockpit frame for the in-seat view, and the small traffic
// planes. Everything is vector shapes drawn fresh each frame, so
// banking and the spinning propeller are real animation, never
// sprites.

import { clamp } from './random.js';

/**
 * Paint the player's aircraft for the active view. Chase view
 * puts the plane low-centre, banking against the partly-following
 * camera; cockpit view shows only cowling, propeller blur and the
 * canopy frame.
 */
export function drawPlayerPlane(g, cam, sim, viewName) {
  if (viewName === 'cockpit') {
    drawCockpit(g, cam, sim);
    return;
  }
  const W = cam.width;
  const H = cam.height;
  const px = cam.cx;
  const py = cam.cy + H * .17 - sim.pitch * H * .09;
  const span = W * .335;
  g.save();
  g.translate(px, py);
  g.rotate(sim.roll * .52);
  drawChasePlane(g, span, sim);
  g.restore();
}

/** The chase-view plane, centred on the origin, `span` pixels wide. */
function drawChasePlane(g, span, sim) {
  // One unit is one percent of the wingspan.
  const u = span / 100;
  const propAngle = sim.time * (sim.engineOut ? 2.2 : 34);

  // Main wing: a touch of dihedral, red tips, pale centre section.
  const wingGrad = g.createLinearGradient(0, -6 * u, 0, 7 * u);
  wingGrad.addColorStop(0, '#f4f7fa');
  wingGrad.addColorStop(.55, '#c9d4de');
  wingGrad.addColorStop(1, '#93a5b5');
  g.fillStyle = wingGrad;
  g.beginPath();
  g.moveTo(-50 * u, 2.2 * u);
  g.lineTo(-14 * u, -3.4 * u);
  g.lineTo(14 * u, -3.4 * u);
  g.lineTo(50 * u, 2.2 * u);
  g.lineTo(47 * u, 6.4 * u);
  g.lineTo(13 * u, 2.6 * u);
  g.lineTo(-13 * u, 2.6 * u);
  g.lineTo(-47 * u, 6.4 * u);
  g.closePath();
  g.fill();

  // Red tips and the stripes just inboard of them.
  g.fillStyle = '#d23c2e';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 50 * u, 2.2 * u);
    g.lineTo(s * 38 * u, -.6 * u);
    g.lineTo(s * 36 * u, 4.6 * u);
    g.lineTo(s * 47 * u, 6.4 * u);
    g.closePath();
    g.fill();
    g.fillRect(s * 24 * u - (s > 0 ? 0 : 3.4 * u), -1.8 * u, 3.4 * u, 6.2 * u);
  }

  // Aileron hinge lines.
  g.strokeStyle = 'rgba(70,90,110,0.55)';
  g.lineWidth = Math.max(1, u * .5);
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 16 * u, 1.8 * u);
    g.lineTo(s * 44 * u, 5.4 * u);
    g.stroke();
  }

  // Fuselage: a tapered body running away from the camera, cream
  // over the red cheatline.
  const bodyGrad = g.createLinearGradient(-6 * u, 0, 6 * u, 0);
  bodyGrad.addColorStop(0, '#b9c6d2');
  bodyGrad.addColorStop(.35, '#fbfcfd');
  bodyGrad.addColorStop(.62, '#eef3f7');
  bodyGrad.addColorStop(1, '#9fb2c2');
  g.fillStyle = bodyGrad;
  g.beginPath();
  g.moveTo(-5.6 * u, 9 * u);
  g.quadraticCurveTo(-6.4 * u, -6 * u, -3.4 * u, -16 * u);
  g.quadraticCurveTo(0, -19.5 * u, 3.4 * u, -16 * u);
  g.quadraticCurveTo(6.4 * u, -6 * u, 5.6 * u, 9 * u);
  g.quadraticCurveTo(0, 11.5 * u, -5.6 * u, 9 * u);
  g.closePath();
  g.fill();

  g.fillStyle = '#d23c2e';
  g.beginPath();
  g.moveTo(-5.9 * u, 2 * u);
  g.quadraticCurveTo(0, .2 * u, 5.9 * u, 2 * u);
  g.lineTo(5.7 * u, 4.4 * u);
  g.quadraticCurveTo(0, 2.8 * u, -5.7 * u, 4.4 * u);
  g.closePath();
  g.fill();

  // Canopy glass with a sky glint on it.
  const glassGrad = g.createLinearGradient(0, -16 * u, 0, -4 * u);
  glassGrad.addColorStop(0, '#bfe6ff');
  glassGrad.addColorStop(.5, '#4d87b8');
  glassGrad.addColorStop(1, '#274b6e');
  g.fillStyle = glassGrad;
  g.beginPath();
  g.moveTo(-3.5 * u, -4.5 * u);
  g.quadraticCurveTo(-3.8 * u, -13 * u, 0, -15.6 * u);
  g.quadraticCurveTo(3.8 * u, -13 * u, 3.5 * u, -4.5 * u);
  g.quadraticCurveTo(0, -2.6 * u, -3.5 * u, -4.5 * u);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath();
  g.ellipse(-1.3 * u, -11.5 * u, 1.1 * u, 2.6 * u, .3, 0, Math.PI * 2);
  g.fill();

  // Tailplane and fin, with the registration band across the fin.
  g.fillStyle = '#d7e1ea';
  g.beginPath();
  g.moveTo(-17 * u, 10.6 * u);
  g.lineTo(17 * u, 10.6 * u);
  g.lineTo(14.5 * u, 13.4 * u);
  g.lineTo(-14.5 * u, 13.4 * u);
  g.closePath();
  g.fill();
  g.fillStyle = '#d23c2e';
  g.beginPath();
  g.moveTo(-1.6 * u, 12.6 * u);
  g.lineTo(-1.2 * u, 3.4 * u);
  g.quadraticCurveTo(0, 1.6 * u, 1.2 * u, 3.4 * u);
  g.lineTo(1.6 * u, 12.6 * u);
  g.closePath();
  g.fill();
  g.fillStyle = '#f4f7fa';
  g.fillRect(-1.5 * u, 7.4 * u, 3 * u, 1.7 * u);

  // Propeller blur at the nose: a translucent disc, two ghost blades.
  g.save();
  g.translate(0, -17.5 * u);
  g.fillStyle = 'rgba(40,48,58,0.16)';
  g.beginPath();
  g.ellipse(0, 0, 13 * u, 2.6 * u, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(30,38,48,0.5)';
  g.lineWidth = Math.max(1.2, u * .8);
  for (const phase of [0, Math.PI]) {
    const blade = propAngle + phase;
    g.beginPath();
    g.moveTo(Math.cos(blade) * -12.4 * u, Math.sin(blade) * -2.2 * u);
    g.lineTo(Math.cos(blade) * 12.4 * u, Math.sin(blade) * 2.2 * u);
    g.stroke();
  }
  g.restore();

  // Navigation lights: red to port, green to starboard, and a
  // white tail strobe that blinks.
  const strobeOn = Math.sin(sim.time * 6) > .55;
  drawNavLight(g, -49 * u, 3.4 * u, '#ff4b3e', u);
  drawNavLight(g, 49 * u, 3.4 * u, '#39e07a', u);
  if (strobeOn) drawNavLight(g, 0, 12.4 * u, '#ffffff', u * 1.15);

  // Built details: panel seams across the fuselage.
  g.strokeStyle = 'rgba(80,100,120,0.4)';
  g.lineWidth = Math.max(.8, u * .4);
  for (const seamY of [-8 * u, -1 * u]) {
    g.beginPath();
    g.moveTo(-5.4 * u, seamY);
    g.quadraticCurveTo(0, seamY - 1.2 * u, 5.4 * u, seamY);
    g.stroke();
  }

  // Antenna mast and the wire running back to the fin.
  g.strokeStyle = 'rgba(40,52,66,0.8)';
  g.lineWidth = Math.max(.8, u * .45);
  g.beginPath();
  g.moveTo(0, -3.4 * u);
  g.lineTo(0, -6.4 * u);
  g.stroke();
  g.strokeStyle = 'rgba(40,52,66,0.45)';
  g.lineWidth = Math.max(.6, u * .3);
  g.beginPath();
  g.moveTo(0, -6.4 * u);
  g.lineTo(0, 3.2 * u);
  g.stroke();

  // Fixed gear legs and wheels.
  g.fillStyle = '#39434e';
  for (const s of [-1, 1]) {
    g.fillRect(s * 7.4 * u - .5 * u, 5.2 * u, 1 * u, 3.4 * u);
    g.beginPath();
    g.ellipse(s * 7.4 * u, 9.4 * u, 1.5 * u, 1 * u, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Registration on the rear fuselage.
  g.fillStyle = 'rgba(39,75,110,0.85)';
  g.font = `700 ${2.6 * u}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.fillText('SR-36', 0, 8.2 * u);

  // Wingtip vapour streaming off a wing that is working hard.
  if (Math.abs(sim.roll) > .5) {
    const vapour = (Math.abs(sim.roll) - .5) / .65;
    g.strokeStyle = `rgba(255,255,255,${.16 + vapour * .3})`;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      for (let wisp = 0; wisp < 3; wisp++) {
        const phase = (sim.time * 2.4 + wisp / 3) % 1;
        g.lineWidth = (.7 + phase * 1.8) * u;
        g.beginPath();
        g.moveTo(s * 49 * u, 3.4 * u);
        g.quadraticCurveTo(
          s * (49 + phase * 7) * u,
          (3.4 + phase * 6) * u,
          s * (49 + phase * 13) * u,
          (3.4 + phase * 13) * u,
        );
        g.stroke();
      }
    }
  }

  // Exhaust shimmer drifting under the cowling at power.
  if (!sim.engineOut && sim.throttle > .25) {
    g.fillStyle = 'rgba(120,130,140,0.35)';
    for (let puff = 0; puff < 3; puff++) {
      const phase = (sim.time * 3 + puff / 3) % 1;
      g.beginPath();
      g.ellipse(
        (puff - 1) * 2.4 * u,
        12 * u + phase * 9 * u,
        (1.6 + phase * 2.6) * u,
        (1 + phase * 1.6) * u,
        0, 0, Math.PI * 2,
      );
      g.fill();
    }
  }
}

/** A single glowing navigation light. */
function drawNavLight(g, x, y, colour, u) {
  g.save();
  g.shadowBlur = 9;
  g.shadowColor = colour;
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, Math.max(1.4, u * 1.05), 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * The cockpit frame: glareshield and instrument coaming along the
 * bottom, canopy pillars at the edges, cowling and propeller
 * blur ahead. The lit instruments are drawn by the HUD module on
 * top.
 */
function drawCockpit(g, cam, sim) {
  const W = cam.width;
  const H = cam.height;

  // Propeller blur and cowling, kept low so the course stays visible.
  const propAngle = sim.time * (sim.engineOut ? 2.2 : 34);
  g.fillStyle = 'rgba(35,42,52,0.10)';
  g.beginPath();
  g.ellipse(cam.cx, H * .64, W * .115, H * .115, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(25,32,42,0.2)';
  g.lineWidth = Math.max(2, H * .004);
  for (const phase of [0, Math.PI]) {
    const blade = propAngle + phase;
    g.beginPath();
    g.moveTo(cam.cx - Math.cos(blade) * W * .078, H * .64 - Math.sin(blade) * H * .078);
    g.lineTo(cam.cx + Math.cos(blade) * W * .078, H * .64 + Math.sin(blade) * H * .078);
    g.stroke();
  }
  const cowlGrad = g.createLinearGradient(0, H * .7, 0, H * .88);
  cowlGrad.addColorStop(0, '#e8eef4');
  cowlGrad.addColorStop(1, '#8fa3b5');
  g.fillStyle = cowlGrad;
  g.beginPath();
  g.moveTo(cam.cx - W * .068, H * .88);
  g.quadraticCurveTo(cam.cx - W * .055, H * .73, cam.cx, H * .705);
  g.quadraticCurveTo(cam.cx + W * .055, H * .73, cam.cx + W * .068, H * .88);
  g.closePath();
  g.fill();
  g.fillStyle = '#d23c2e';
  g.fillRect(cam.cx - W * .068, H * .825, W * .136, H * .014);

  // Canopy pillars and the header across the top.
  g.fillStyle = '#141c26';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(W * .045, 0);
  g.lineTo(W * .085, H * .8);
  g.lineTo(0, H);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(W, 0);
  g.lineTo(W * .955, 0);
  g.lineTo(W * .915, H * .8);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  g.fillRect(0, 0, W, H * .035);

  // Glareshield sweeping across the bottom of the frame.
  const shieldGrad = g.createLinearGradient(0, H * .8, 0, H);
  shieldGrad.addColorStop(0, '#1d2733');
  shieldGrad.addColorStop(1, '#0a1018');
  g.fillStyle = shieldGrad;
  g.beginPath();
  g.moveTo(0, H);
  g.lineTo(0, H * .9);
  g.quadraticCurveTo(cam.cx, H * .82, W, H * .9);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(140,190,220,0.35)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, H * .9);
  g.quadraticCurveTo(cam.cx, H * .82, W, H * .9);
  g.stroke();

  drawInstrumentPanel(g, cam, sim);

  // A faint reflection sweeping across the canopy glass.
  const sheenGrad = g.createLinearGradient(0, 0, W, H * .5);
  sheenGrad.addColorStop(.32, 'rgba(255,255,255,0)');
  sheenGrad.addColorStop(.45, 'rgba(255,255,255,0.05)');
  sheenGrad.addColorStop(.58, 'rgba(255,255,255,0)');
  g.fillStyle = sheenGrad;
  g.fillRect(0, 0, W, H * .6);
}

/** One round gauge: bezel, tick ring, needle and a small label. */
function drawGauge(g, cx, cy, r, fraction, label, needleColour = '#ffd35e') {
  g.fillStyle = '#0b141d';
  g.strokeStyle = 'rgba(150,180,200,0.55)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  g.strokeStyle = 'rgba(200,230,245,0.75)';
  g.lineWidth = 1;
  for (let t = 0; t <= 10; t++) {
    const tickAngle = Math.PI * .75 + (t / 10) * Math.PI * 1.5;
    const innerR = t % 5 === 0 ? r * .68 : r * .8;
    g.beginPath();
    g.moveTo(cx + Math.cos(tickAngle) * innerR, cy + Math.sin(tickAngle) * innerR);
    g.lineTo(cx + Math.cos(tickAngle) * r * .9, cy + Math.sin(tickAngle) * r * .9);
    g.stroke();
  }

  const needleAngle = Math.PI * .75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  g.strokeStyle = needleColour;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(cx - Math.cos(needleAngle) * r * .18, cy - Math.sin(needleAngle) * r * .18);
  g.lineTo(cx + Math.cos(needleAngle) * r * .74, cy + Math.sin(needleAngle) * r * .74);
  g.stroke();

  g.fillStyle = '#dfe9f0';
  g.beginPath();
  g.arc(cx, cy, r * .11, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = 'rgba(190,225,245,0.85)';
  g.font = `600 ${Math.max(7, r * .24)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.fillText(label, cx, cy + r * .58);
}

/**
 * The panel under the glareshield: four live gauges flanking the
 * HUD's horizon ball, the yoke horns, and a throttle quadrant
 * whose knob follows the power setting.
 */
function drawInstrumentPanel(g, cam, sim) {
  const W = cam.width;
  const H = cam.height;
  const gaugeR = Math.min(34, H * .047);
  const gaugeY = H - gaugeR - 12;

  drawGauge(g, cam.cx - 325, gaugeY, gaugeR, sim.speed / 200, 'KNOTS');
  drawGauge(g, cam.cx - 230, gaugeY, gaugeR, ((sim.alt * 3.28084) % 1000) / 1000, 'ALT FT');
  drawGauge(
    g, cam.cx + 230, gaugeY, gaugeR,
    .5 + clamp((sim.climbRate || 0) / 12, -.5, .5), 'V/S', '#7df3c8',
  );
  drawGauge(
    g, cam.cx + 325, gaugeY, gaugeR,
    sim.fuel / sim.mission.fuel, 'FUEL', sim.fuel < 15 ? '#ff5d5d' : '#ffc857',
  );

  // Yoke horns either side of the horizon ball.
  g.strokeStyle = '#05090f';
  g.lineWidth = Math.max(5, H * .012);
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(cam.cx + s * gaugeR * .8, H + 4);
    g.quadraticCurveTo(
      cam.cx + s * gaugeR * 1.3, H - gaugeR * .55,
      cam.cx + s * gaugeR * 1.95, H - gaugeR * .45,
    );
    g.stroke();
  }

  // Throttle quadrant at the right: slot, track and a red knob.
  const quadX = W * .845;
  const quadY = H * .9;
  g.fillStyle = '#0b141d';
  g.strokeStyle = 'rgba(150,180,200,0.4)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(quadX - 13, quadY - 8, 26, H * .085, 6);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(200,230,245,0.5)';
  g.beginPath();
  g.moveTo(quadX, quadY);
  g.lineTo(quadX, quadY + H * .065);
  g.stroke();
  const knobY = quadY + H * .065 * (1 - sim.throttle);
  g.fillStyle = '#d23c2e';
  g.beginPath();
  g.arc(quadX, knobY, 6.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(190,225,245,0.85)';
  g.font = '600 8px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('THR', quadX, quadY + H * .085 + 4);

  // The maker's placard riveted at the left of the panel.
  g.fillStyle = 'rgba(200,220,235,0.5)';
  g.font = '700 9px system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText('SR-36 · SKYLINE RINGS', 182, H - 16);
}

/** A distant traffic plane: a banked silhouette with a coloured wing. */
export function drawTrafficPlane(g, x, y, size, bank, colour) {
  g.save();
  g.translate(x, y);
  g.rotate(bank);
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(-size, size * .12);
  g.lineTo(-size * .12, -size * .14);
  g.lineTo(size * .12, -size * .14);
  g.lineTo(size, size * .12);
  g.lineTo(size * .86, size * .3);
  g.lineTo(-size * .86, size * .3);
  g.closePath();
  g.fill();
  g.fillStyle = '#eef3f7';
  g.beginPath();
  g.ellipse(0, size * .05, size * .16, size * .42, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
