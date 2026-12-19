// The aircraft artwork.
//
// The player's plane from the chase camera — a built-looking
// propeller plane with stripes, glass and navigation lights — the
// cockpit frame for the in-seat view, and the small traffic planes.
// Everything is vector shapes drawn fresh each frame, so banking
// and the spinning propeller are real animation, never sprites.

import { clamp } from './random.js';

/**
 * Paint the player's aircraft for the active view. Chase view puts
 * the plane low-centre, banking against the partly-following
 * camera; cockpit view shows only cowling, propeller blur and the
 * canopy frame.
 */
export function drawPlayerPlane(ctx, camera, flight, viewName) {
  if (viewName === 'cockpit') {
    paintCockpit(ctx, camera, flight);
    return;
  }
  const frameW = camera.width;
  const frameH = camera.height;
  const planeX = camera.cx;
  const planeY = camera.cy + frameH * 0.17 - flight.pitch * frameH * 0.09;
  const wingspan = frameW * 0.335;
  ctx.save();
  ctx.translate(planeX, planeY);
  ctx.rotate(flight.roll * 0.52);
  paintChasePlane(ctx, wingspan, flight);
  ctx.restore();
}

/** The chase-view plane, centred on the origin, `wingspan` pixels wide. */
function paintChasePlane(ctx, wingspan, flight) {
  // One unit is one percent of the wingspan.
  const unit = wingspan / 100;
  const propSpin = flight.time * (flight.engineOut ? 2.2 : 34);

  // Main wing: a touch of dihedral, red tips, pale centre section.
  const wingShade = ctx.createLinearGradient(0, -6 * unit, 0, 7 * unit);
  wingShade.addColorStop(0, '#f4f7fa');
  wingShade.addColorStop(0.55, '#c9d4de');
  wingShade.addColorStop(1, '#93a5b5');
  ctx.fillStyle = wingShade;
  ctx.beginPath();
  ctx.moveTo(-50 * unit, 2.2 * unit);
  ctx.lineTo(-14 * unit, -3.4 * unit);
  ctx.lineTo(14 * unit, -3.4 * unit);
  ctx.lineTo(50 * unit, 2.2 * unit);
  ctx.lineTo(47 * unit, 6.4 * unit);
  ctx.lineTo(13 * unit, 2.6 * unit);
  ctx.lineTo(-13 * unit, 2.6 * unit);
  ctx.lineTo(-47 * unit, 6.4 * unit);
  ctx.closePath();
  ctx.fill();

  // Red tips and the stripes just inboard of them.
  ctx.fillStyle = '#d23c2e';
  for (const sideSign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sideSign * 50 * unit, 2.2 * unit);
    ctx.lineTo(sideSign * 38 * unit, -0.6 * unit);
    ctx.lineTo(sideSign * 36 * unit, 4.6 * unit);
    ctx.lineTo(sideSign * 47 * unit, 6.4 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(
      sideSign * 24 * unit - (sideSign > 0 ? 0 : 3.4 * unit),
      -1.8 * unit,
      3.4 * unit,
      6.2 * unit,
    );
  }

  // Aileron hinge lines.
  ctx.strokeStyle = 'rgba(70,90,110,0.55)';
  ctx.lineWidth = Math.max(1, unit * 0.5);
  for (const sideSign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sideSign * 16 * unit, 1.8 * unit);
    ctx.lineTo(sideSign * 44 * unit, 5.4 * unit);
    ctx.stroke();
  }

  // Fuselage: a tapered body running away from the camera, cream
  // over the red cheatline.
  const bodyShade = ctx.createLinearGradient(-6 * unit, 0, 6 * unit, 0);
  bodyShade.addColorStop(0, '#b9c6d2');
  bodyShade.addColorStop(0.35, '#fbfcfd');
  bodyShade.addColorStop(0.62, '#eef3f7');
  bodyShade.addColorStop(1, '#9fb2c2');
  ctx.fillStyle = bodyShade;
  ctx.beginPath();
  ctx.moveTo(-5.6 * unit, 9 * unit);
  ctx.quadraticCurveTo(-6.4 * unit, -6 * unit, -3.4 * unit, -16 * unit);
  ctx.quadraticCurveTo(0, -19.5 * unit, 3.4 * unit, -16 * unit);
  ctx.quadraticCurveTo(6.4 * unit, -6 * unit, 5.6 * unit, 9 * unit);
  ctx.quadraticCurveTo(0, 11.5 * unit, -5.6 * unit, 9 * unit);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d23c2e';
  ctx.beginPath();
  ctx.moveTo(-5.9 * unit, 2 * unit);
  ctx.quadraticCurveTo(0, 0.2 * unit, 5.9 * unit, 2 * unit);
  ctx.lineTo(5.7 * unit, 4.4 * unit);
  ctx.quadraticCurveTo(0, 2.8 * unit, -5.7 * unit, 4.4 * unit);
  ctx.closePath();
  ctx.fill();

  // Canopy glass with a sky glint on it.
  const glassShade = ctx.createLinearGradient(0, -16 * unit, 0, -4 * unit);
  glassShade.addColorStop(0, '#bfe6ff');
  glassShade.addColorStop(0.5, '#4d87b8');
  glassShade.addColorStop(1, '#274b6e');
  ctx.fillStyle = glassShade;
  ctx.beginPath();
  ctx.moveTo(-3.5 * unit, -4.5 * unit);
  ctx.quadraticCurveTo(-3.8 * unit, -13 * unit, 0, -15.6 * unit);
  ctx.quadraticCurveTo(3.8 * unit, -13 * unit, 3.5 * unit, -4.5 * unit);
  ctx.quadraticCurveTo(0, -2.6 * unit, -3.5 * unit, -4.5 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-1.3 * unit, -11.5 * unit, 1.1 * unit, 2.6 * unit, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // Tailplane and fin, with the registration band across the fin.
  ctx.fillStyle = '#d7e1ea';
  ctx.beginPath();
  ctx.moveTo(-17 * unit, 10.6 * unit);
  ctx.lineTo(17 * unit, 10.6 * unit);
  ctx.lineTo(14.5 * unit, 13.4 * unit);
  ctx.lineTo(-14.5 * unit, 13.4 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d23c2e';
  ctx.beginPath();
  ctx.moveTo(-1.6 * unit, 12.6 * unit);
  ctx.lineTo(-1.2 * unit, 3.4 * unit);
  ctx.quadraticCurveTo(0, 1.6 * unit, 1.2 * unit, 3.4 * unit);
  ctx.lineTo(1.6 * unit, 12.6 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4f7fa';
  ctx.fillRect(-1.5 * unit, 7.4 * unit, 3 * unit, 1.7 * unit);

  // Propeller blur at the nose: a translucent disc, two ghost blades.
  ctx.save();
  ctx.translate(0, -17.5 * unit);
  ctx.fillStyle = 'rgba(40,48,58,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 13 * unit, 2.6 * unit, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,38,48,0.5)';
  ctx.lineWidth = Math.max(1.2, unit * 0.8);
  for (const phase of [0, Math.PI]) {
    const bladeAngle = propSpin + phase;
    ctx.beginPath();
    ctx.moveTo(Math.cos(bladeAngle) * -12.4 * unit, Math.sin(bladeAngle) * -2.2 * unit);
    ctx.lineTo(Math.cos(bladeAngle) * 12.4 * unit, Math.sin(bladeAngle) * 2.2 * unit);
    ctx.stroke();
  }
  ctx.restore();

  // Navigation lights: red to port, green to starboard, and a
  // white tail strobe that blinks.
  const strobeOn = Math.sin(flight.time * 6) > 0.55;
  paintNavLight(ctx, -49 * unit, 3.4 * unit, '#ff4b3e', unit);
  paintNavLight(ctx, 49 * unit, 3.4 * unit, '#39e07a', unit);
  if (strobeOn) paintNavLight(ctx, 0, 12.4 * unit, '#ffffff', unit * 1.15);

  // Built details: panel seams across the fuselage.
  ctx.strokeStyle = 'rgba(80,100,120,0.4)';
  ctx.lineWidth = Math.max(0.8, unit * 0.4);
  for (const seamY of [-8 * unit, -1 * unit]) {
    ctx.beginPath();
    ctx.moveTo(-5.4 * unit, seamY);
    ctx.quadraticCurveTo(0, seamY - 1.2 * unit, 5.4 * unit, seamY);
    ctx.stroke();
  }

  // Antenna mast and the wire running back to the fin.
  ctx.strokeStyle = 'rgba(40,52,66,0.8)';
  ctx.lineWidth = Math.max(0.8, unit * 0.45);
  ctx.beginPath();
  ctx.moveTo(0, -3.4 * unit);
  ctx.lineTo(0, -6.4 * unit);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(40,52,66,0.45)';
  ctx.lineWidth = Math.max(0.6, unit * 0.3);
  ctx.beginPath();
  ctx.moveTo(0, -6.4 * unit);
  ctx.lineTo(0, 3.2 * unit);
  ctx.stroke();

  // Fixed gear legs and wheels.
  ctx.fillStyle = '#39434e';
  for (const sideSign of [-1, 1]) {
    ctx.fillRect(sideSign * 7.4 * unit - 0.5 * unit, 5.2 * unit, 1 * unit, 3.4 * unit);
    ctx.beginPath();
    ctx.ellipse(sideSign * 7.4 * unit, 9.4 * unit, 1.5 * unit, 1 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Registration on the rear fuselage.
  ctx.fillStyle = 'rgba(39,75,110,0.85)';
  ctx.font = `700 ${2.6 * unit}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SR-36', 0, 8.2 * unit);

  // Wingtip vapour streaming off a wing that is working hard.
  if (Math.abs(flight.roll) > 0.5) {
    const vapourStrength = (Math.abs(flight.roll) - 0.5) / 0.65;
    ctx.strokeStyle = `rgba(255,255,255,${0.16 + vapourStrength * 0.3})`;
    ctx.lineCap = 'round';
    for (const sideSign of [-1, 1]) {
      for (let wisp = 0; wisp < 3; wisp += 1) {
        const phase = (flight.time * 2.4 + wisp / 3) % 1;
        ctx.lineWidth = (0.7 + phase * 1.8) * unit;
        ctx.beginPath();
        ctx.moveTo(sideSign * 49 * unit, 3.4 * unit);
        ctx.quadraticCurveTo(
          sideSign * (49 + phase * 7) * unit,
          (3.4 + phase * 6) * unit,
          sideSign * (49 + phase * 13) * unit,
          (3.4 + phase * 13) * unit,
        );
        ctx.stroke();
      }
    }
  }

  // Exhaust shimmer drifting under the cowling at power.
  if (!flight.engineOut && flight.throttle > 0.25) {
    ctx.fillStyle = 'rgba(120,130,140,0.35)';
    for (let puff = 0; puff < 3; puff += 1) {
      const phase = (flight.time * 3 + puff / 3) % 1;
      ctx.beginPath();
      ctx.ellipse(
        (puff - 1) * 2.4 * unit,
        12 * unit + phase * 9 * unit,
        (1.6 + phase * 2.6) * unit,
        (1 + phase * 1.6) * unit,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
}

/** A single glowing navigation light. */
function paintNavLight(ctx, x, y, colour, unit) {
  ctx.save();
  ctx.shadowBlur = 9;
  ctx.shadowColor = colour;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.4, unit * 1.05), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * The cockpit frame: glareshield and instrument coaming along the
 * bottom, canopy pillars at the edges, cowling and propeller blur
 * ahead. The lit instruments are drawn by the HUD module on top.
 */
function paintCockpit(ctx, camera, flight) {
  const frameW = camera.width;
  const frameH = camera.height;

  // Propeller blur and cowling, kept low so the course stays visible.
  const propSpin = flight.time * (flight.engineOut ? 2.2 : 34);
  ctx.fillStyle = 'rgba(35,42,52,0.10)';
  ctx.beginPath();
  ctx.ellipse(camera.cx, frameH * 0.64, frameW * 0.115, frameH * 0.115, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(25,32,42,0.2)';
  ctx.lineWidth = Math.max(2, frameH * 0.004);
  for (const phase of [0, Math.PI]) {
    const bladeAngle = propSpin + phase;
    ctx.beginPath();
    ctx.moveTo(
      camera.cx - Math.cos(bladeAngle) * frameW * 0.078,
      frameH * 0.64 - Math.sin(bladeAngle) * frameH * 0.078,
    );
    ctx.lineTo(
      camera.cx + Math.cos(bladeAngle) * frameW * 0.078,
      frameH * 0.64 + Math.sin(bladeAngle) * frameH * 0.078,
    );
    ctx.stroke();
  }
  const cowlShade = ctx.createLinearGradient(0, frameH * 0.7, 0, frameH * 0.88);
  cowlShade.addColorStop(0, '#e8eef4');
  cowlShade.addColorStop(1, '#8fa3b5');
  ctx.fillStyle = cowlShade;
  ctx.beginPath();
  ctx.moveTo(camera.cx - frameW * 0.068, frameH * 0.88);
  ctx.quadraticCurveTo(camera.cx - frameW * 0.055, frameH * 0.73, camera.cx, frameH * 0.705);
  ctx.quadraticCurveTo(camera.cx + frameW * 0.055, frameH * 0.73, camera.cx + frameW * 0.068, frameH * 0.88);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d23c2e';
  ctx.fillRect(camera.cx - frameW * 0.068, frameH * 0.825, frameW * 0.136, frameH * 0.014);

  // Canopy pillars and the header across the top.
  ctx.fillStyle = '#141c26';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(frameW * 0.045, 0);
  ctx.lineTo(frameW * 0.085, frameH * 0.8);
  ctx.lineTo(0, frameH);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(frameW, 0);
  ctx.lineTo(frameW * 0.955, 0);
  ctx.lineTo(frameW * 0.915, frameH * 0.8);
  ctx.lineTo(frameW, frameH);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, frameW, frameH * 0.035);

  // Glareshield sweeping across the bottom of the frame.
  const shieldShade = ctx.createLinearGradient(0, frameH * 0.8, 0, frameH);
  shieldShade.addColorStop(0, '#1d2733');
  shieldShade.addColorStop(1, '#0a1018');
  ctx.fillStyle = shieldShade;
  ctx.beginPath();
  ctx.moveTo(0, frameH);
  ctx.lineTo(0, frameH * 0.9);
  ctx.quadraticCurveTo(camera.cx, frameH * 0.82, frameW, frameH * 0.9);
  ctx.lineTo(frameW, frameH);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,220,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, frameH * 0.9);
  ctx.quadraticCurveTo(camera.cx, frameH * 0.82, frameW, frameH * 0.9);
  ctx.stroke();

  paintInstrumentPanel(ctx, camera, flight);

  // A faint reflection sweeping across the canopy glass.
  const sheenShade = ctx.createLinearGradient(0, 0, frameW, frameH * 0.5);
  sheenShade.addColorStop(0.32, 'rgba(255,255,255,0)');
  sheenShade.addColorStop(0.45, 'rgba(255,255,255,0.05)');
  sheenShade.addColorStop(0.58, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheenShade;
  ctx.fillRect(0, 0, frameW, frameH * 0.6);
}

/** One round gauge: bezel, tick ring, needle and a small label. */
function paintGauge(ctx, centreX, centreY, radius, fraction, label, needleColour = '#ffd35e') {
  ctx.fillStyle = '#0b141d';
  ctx.strokeStyle = 'rgba(150,180,200,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(centreX, centreY, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(200,230,245,0.75)';
  ctx.lineWidth = 1;
  for (let tick = 0; tick <= 10; tick += 1) {
    const tickAngle = Math.PI * 0.75 + (tick / 10) * Math.PI * 1.5;
    const innerRadius = tick % 5 === 0 ? radius * 0.68 : radius * 0.8;
    ctx.beginPath();
    ctx.moveTo(
      centreX + Math.cos(tickAngle) * innerRadius,
      centreY + Math.sin(tickAngle) * innerRadius,
    );
    ctx.lineTo(
      centreX + Math.cos(tickAngle) * radius * 0.9,
      centreY + Math.sin(tickAngle) * radius * 0.9,
    );
    ctx.stroke();
  }

  const needleAngle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = needleColour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(
    centreX - Math.cos(needleAngle) * radius * 0.18,
    centreY - Math.sin(needleAngle) * radius * 0.18,
  );
  ctx.lineTo(
    centreX + Math.cos(needleAngle) * radius * 0.74,
    centreY + Math.sin(needleAngle) * radius * 0.74,
  );
  ctx.stroke();

  ctx.fillStyle = '#dfe9f0';
  ctx.beginPath();
  ctx.arc(centreX, centreY, radius * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(190,225,245,0.85)';
  ctx.font = `600 ${Math.max(7, radius * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, centreX, centreY + radius * 0.58);
}

/**
 * The panel under the glareshield: four live gauges flanking the
 * HUD's horizon ball, the yoke horns, and a throttle quadrant
 * whose knob follows the power setting.
 */
function paintInstrumentPanel(ctx, camera, flight) {
  const frameW = camera.width;
  const frameH = camera.height;
  const gaugeRadius = Math.min(34, frameH * 0.047);
  const gaugeY = frameH - gaugeRadius - 12;

  paintGauge(ctx, camera.cx - 325, gaugeY, gaugeRadius, flight.speed / 200, 'KNOTS');
  paintGauge(
    ctx,
    camera.cx - 230,
    gaugeY,
    gaugeRadius,
    ((flight.alt * 3.28084) % 1000) / 1000,
    'ALT FT',
  );
  paintGauge(
    ctx,
    camera.cx + 230,
    gaugeY,
    gaugeRadius,
    0.5 + clamp((flight.climbRate || 0) / 12, -0.5, 0.5),
    'V/S',
    '#7df3c8',
  );
  paintGauge(
    ctx,
    camera.cx + 325,
    gaugeY,
    gaugeRadius,
    flight.fuel / flight.mission.fuel,
    'FUEL',
    flight.fuel < 15 ? '#ff5d5d' : '#ffc857',
  );

  // Yoke horns either side of the horizon ball.
  ctx.strokeStyle = '#05090f';
  ctx.lineWidth = Math.max(5, frameH * 0.012);
  ctx.lineCap = 'round';
  for (const sideSign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(camera.cx + sideSign * gaugeRadius * 0.8, frameH + 4);
    ctx.quadraticCurveTo(
      camera.cx + sideSign * gaugeRadius * 1.3,
      frameH - gaugeRadius * 0.55,
      camera.cx + sideSign * gaugeRadius * 1.95,
      frameH - gaugeRadius * 0.45,
    );
    ctx.stroke();
  }

  // Throttle quadrant at the right: slot, track and a red knob.
  const quadrantX = frameW * 0.845;
  const quadrantY = frameH * 0.9;
  ctx.fillStyle = '#0b141d';
  ctx.strokeStyle = 'rgba(150,180,200,0.4)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(quadrantX - 13, quadrantY - 8, 26, frameH * 0.085, 6);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(200,230,245,0.5)';
  ctx.beginPath();
  ctx.moveTo(quadrantX, quadrantY);
  ctx.lineTo(quadrantX, quadrantY + frameH * 0.065);
  ctx.stroke();
  const knobY = quadrantY + frameH * 0.065 * (1 - flight.throttle);
  ctx.fillStyle = '#d23c2e';
  ctx.beginPath();
  ctx.arc(quadrantX, knobY, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190,225,245,0.85)';
  ctx.font = '600 8px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('THR', quadrantX, quadrantY + frameH * 0.085 + 4);

  // The maker's placard riveted at the left of the panel.
  ctx.fillStyle = 'rgba(200,220,235,0.5)';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SR-36 · SKYLINE RINGS', 182, frameH - 16);
}

/** A distant traffic plane: a banked silhouette with a coloured wing. */
export function drawTrafficPlane(ctx, x, y, size, bank, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bank);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-size, size * 0.12);
  ctx.lineTo(-size * 0.12, -size * 0.14);
  ctx.lineTo(size * 0.12, -size * 0.14);
  ctx.lineTo(size, size * 0.12);
  ctx.lineTo(size * 0.86, size * 0.3);
  ctx.lineTo(-size * 0.86, size * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#eef3f7';
  ctx.beginPath();
  ctx.ellipse(0, size * 0.05, size * 0.16, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
