// Lantern Tide art: everything is drawn with canvas paths at run time.
// No images ship with the game. The cove is one fixed side view — pier on
// the left, open water to the right — and the whole palette slides from
// dawn gold through noon blue to lantern-lit dusk as the day clock runs.

export const W = 1280;
export const H = 900;
export const WATER_Y = 560;          // the surface line
export const PIER_X = 300;           // where the angler stands

// Colour stops across the day. lerpPalette blends between neighbours so
// the light never jumps; weather greys the result afterwards.
const STOPS = [
  { h: 5,  skyTop: '#2c3a5e', skyLow: '#e8906f', sea: '#274b63', seaDeep: '#12293c', sun: '#ffb37a', hill: '#33415e' },
  { h: 8,  skyTop: '#5d9ec9', skyLow: '#f7dcab', sea: '#2e7d96', seaDeep: '#17465e', sun: '#ffe9a8', hill: '#4a6b7a' },
  { h: 13, skyTop: '#3f8fd2', skyLow: '#cfeaf2', sea: '#1f86a8', seaDeep: '#0f4d68', sun: '#fff6cf', hill: '#3d6a72' },
  { h: 17, skyTop: '#4a7fb8', skyLow: '#f2c48d', sea: '#27708e', seaDeep: '#143e55', sun: '#ffd98a', hill: '#3c5870' },
  { h: 19.5, skyTop: '#3a4470', skyLow: '#e07a52', sea: '#1f4a63', seaDeep: '#0e2a3d', sun: '#ff9a5c', hill: '#2c3550' },
  { h: 21.5, skyTop: '#141c38', skyLow: '#4a4470', sea: '#16344a', seaDeep: '#081c2c', sun: '#f4f0dc', hill: '#1c2440' },
];

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const ca = hexRgb(a), cb = hexRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function grey(colour, amount) {
  // colour may be rgb() from mix(); pull the numbers back out.
  const m = colour.match(/\d+/g).map(Number);
  const l = Math.round(0.35 * m[0] + 0.5 * m[1] + 0.15 * m[2]);
  const c = m.map((v) => Math.round(v + (l - v) * amount));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function palette(hour, weatherSky) {
  const h = Math.min(21.5, Math.max(5, hour));
  let a = STOPS[0], b = STOPS[STOPS.length - 1];
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (h >= STOPS[i].h && h <= STOPS[i + 1].h) { a = STOPS[i]; b = STOPS[i + 1]; break; }
  }
  const t = b.h === a.h ? 0 : (h - a.h) / (b.h - a.h);
  const pal = {};
  for (const k of ['skyTop', 'skyLow', 'sea', 'seaDeep', 'sun', 'hill']) pal[k] = mix(a[k], b[k], t);
  const g = [0, 0.12, 0.38, 0.5][weatherSky] || 0;
  if (g) for (const k of Object.keys(pal)) pal[k] = grey(pal[k], g);
  pal.dusk = Math.max(0, Math.min(1, (hour - 18.2) / 2.4)); // lantern glow factor
  pal.dawn = Math.max(0, 1 - Math.abs(hour - 6.4) / 1.8);
  return pal;
}

// Deterministic scatter for stars / reeds / sparkles: same cove every day.
export function scatter(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function drawSky(ctx, pal, hour, time, weather) {
  const grad = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, WATER_Y);

  // Stars fade in with the dusk.
  if (pal.dusk > 0.15) {
    const rnd = scatter(41);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * 380, r = rnd() * 1.6 + 0.4;
      ctx.globalAlpha = pal.dusk * (0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i)));
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Sun by day, moon by night: one body crossing the sky on an arc.
  const dayT = Math.min(1, Math.max(0, (hour - 5.5) / 15));
  const sx = 180 + dayT * 920;
  const sy = 470 - Math.sin(dayT * Math.PI) * 360;
  const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 190);
  glow.addColorStop(0, pal.sun);
  glow.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 200, sy - 200, 400, 400);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sx, sy, pal.dusk > 0.7 ? 30 : 42, 0, 7); ctx.fill();
  if (pal.dusk > 0.7) { // bite a crescent out of the moon
    ctx.fillStyle = pal.skyTop;
    ctx.beginPath(); ctx.arc(sx + 16, sy - 8, 26, 0, 7); ctx.fill();
  }

  // Far headlands, two ridges for depth.
  ctx.fillStyle = pal.hill;
  ctx.globalAlpha = 0.55;
  ridge(ctx, 470, 26, 7);
  ctx.globalAlpha = 0.85;
  ridge(ctx, 512, 18, 23);
  ctx.globalAlpha = 1;

  // Clouds drift; drizzle gets a heavier lid.
  const cloudAlpha = weather === 3 ? 0.85 : weather === 2 ? 0.7 : 0.5;
  ctx.fillStyle = weather >= 2 ? '#5a6a7d' : '#ffffff';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 260 + time * (6 + i * 2)) % (W + 320)) - 160;
    const cy = 70 + (i % 3) * 56;
    ctx.globalAlpha = cloudAlpha * (0.7 + (i % 3) * 0.15);
    cloud(ctx, cx, cy, 46 + (i % 3) * 16);
  }
  ctx.globalAlpha = 1;

  // Gulls: two arcs flapping across now and then.
  ctx.strokeStyle = 'rgba(30,40,55,0.75)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 3; i++) {
    const gx = ((time * 26 + i * 430) % (W + 200)) - 100;
    const gy = 120 + i * 44 + Math.sin(time * 1.3 + i * 2) * 10;
    const flap = Math.sin(time * 7 + i * 2.1) * 6;
    ctx.beginPath();
    ctx.moveTo(gx - 13, gy + flap);
    ctx.quadraticCurveTo(gx - 4, gy - 5, gx, gy);
    ctx.quadraticCurveTo(gx + 4, gy - 5, gx + 13, gy + flap);
    ctx.stroke();
  }
}

function ridge(ctx, baseY, amp, seed) {
  const rnd = scatter(seed);
  ctx.beginPath();
  ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 64) ctx.lineTo(x, baseY - rnd() * amp - Math.sin(x * 0.004 + seed) * amp * 0.6);
  ctx.lineTo(W, WATER_Y);
  ctx.closePath();
  ctx.fill();
}

function cloud(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r * 0.62, 0, 7);
  ctx.arc(x + r * 0.55, y + r * 0.12, r * 0.48, 0, 7);
  ctx.arc(x - r * 0.55, y + r * 0.14, r * 0.44, 0, 7);
  ctx.arc(x + r * 0.1, y - r * 0.3, r * 0.5, 0, 7);
  ctx.fill();
}

export function drawWater(ctx, pal, time, spotId) {
  const grad = ctx.createLinearGradient(0, WATER_Y, 0, H);
  grad.addColorStop(0, pal.sea);
  grad.addColorStop(1, pal.seaDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, WATER_Y, W, H - WATER_Y);

  // Sun glitter path on the surface.
  const rnd = scatter(97);
  ctx.fillStyle = pal.sun;
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = WATER_Y + 6 + rnd() * 150;
    const wob = Math.sin(time * 2.2 + i * 1.7) * 14;
    ctx.globalAlpha = 0.05 + rnd() * 0.16;
    ctx.fillRect(x + wob, y, 16 + rnd() * 42, 2.4);
  }
  ctx.globalAlpha = 1;

  // Lantern light spills onto the water as dusk falls: a wavering column
  // of gold under the pier lamp, brighter the darker it gets.
  if (pal.dusk > 0.05) {
    ctx.fillStyle = '#ffbe5a';
    for (let i = 0; i < 26; i++) {
      const y = WATER_Y + 14 + i * 11;
      const wob = Math.sin(time * 2.6 + i * 1.4) * (6 + i * 0.8);
      ctx.globalAlpha = pal.dusk * (0.34 - i * 0.011);
      ctx.fillRect(84 - 26 - i * 1.6 + wob, y, 52 + i * 3.2, 3.4);
    }
    ctx.globalAlpha = 1;
  }

  // Rolling surface line.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = WATER_Y + Math.sin(x * 0.02 + time * 1.8) * 3 + Math.sin(x * 0.005 - time) * 2;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Underwater light shafts and drifting motes.
  ctx.fillStyle = 'rgba(190,230,240,0.05)';
  for (let i = 0; i < 5; i++) {
    const x = 420 + i * 190 + Math.sin(time * 0.3 + i) * 24;
    ctx.beginPath();
    ctx.moveTo(x, WATER_Y);
    ctx.lineTo(x + 70, WATER_Y);
    ctx.lineTo(x + 150, H);
    ctx.lineTo(x + 30, H);
    ctx.fill();
  }

  // The cove floor: sand shelf in the shallows, dark drop at the deep.
  ctx.fillStyle = spotId === 'deep' ? 'rgba(8,24,36,0.55)' : 'rgba(216,190,140,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 60);
  ctx.quadraticCurveTo(560, H - 110, 900, H - (spotId === 'deep' ? 26 : 84));
  ctx.quadraticCurveTo(1120, H - 60, W, H - 44);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Seaweed swaying on the floor.
  ctx.strokeStyle = 'rgba(46,110,84,0.8)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const wr = scatter(53);
  for (let i = 0; i < 16; i++) {
    const x = 380 + wr() * 860;
    const tall = 40 + wr() * 80;
    const sway = Math.sin(time * 1.1 + i * 1.3) * 12;
    ctx.beginPath();
    ctx.moveTo(x, H - 34);
    ctx.quadraticCurveTo(x + sway * 0.4, H - 34 - tall * 0.6, x + sway, H - 34 - tall);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

// Reeds frame the middle spot; they also mark where snags live.
export function drawReeds(ctx, time, active) {
  const rnd = scatter(71);
  for (let i = 0; i < 42; i++) {
    const x = 760 + rnd() * 430;
    const tall = 90 + rnd() * 130;
    const sway = Math.sin(time * 0.9 + i) * (active ? 7 : 4);
    ctx.strokeStyle = i % 3 ? '#3f6b46' : '#54855a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, WATER_Y + 46);
    ctx.quadraticCurveTo(x + sway * 0.5, WATER_Y + 46 - tall * 0.6, x + sway, WATER_Y + 46 - tall);
    ctx.stroke();
    if (i % 4 === 0) { // cattail head
      ctx.fillStyle = '#6b4a2f';
      ctx.beginPath();
      ctx.ellipse(x + sway, WATER_Y + 40 - tall, 5, 15, sway * 0.02, 0, 7);
      ctx.fill();
    }
  }
}

export function drawPier(ctx, pal, time) {
  // Deck planks.
  ctx.fillStyle = '#7a5a3c';
  ctx.fillRect(0, WATER_Y - 64, 372, 18);
  ctx.fillStyle = '#8d6b47';
  for (let x = 4; x < 368; x += 44) ctx.fillRect(x, WATER_Y - 64, 38, 7);
  // Posts down into the water, with ripple rings.
  ctx.fillStyle = '#5e452c';
  for (const x of [36, 150, 268, 352]) {
    ctx.fillRect(x, WATER_Y - 52, 16, 150);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x + 8, WATER_Y + 8 + Math.sin(time * 2 + x) * 2, 26, 6, 0, 0, 7);
    ctx.stroke();
  }
  // The harbour lantern on its post: lit stronger as dusk falls.
  const lx = 84, ly = WATER_Y - 196;
  ctx.fillStyle = '#4c3a26';
  ctx.fillRect(lx - 4, ly, 8, 132);
  const glowR = 60 + pal.dusk * 150;
  const glow = ctx.createRadialGradient(lx, ly - 12, 4, lx, ly - 12, glowR);
  glow.addColorStop(0, `rgba(255,190,90,${0.35 + pal.dusk * 0.5})`);
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - glowR, ly - 12 - glowR, glowR * 2, glowR * 2);
  ctx.fillStyle = '#2e2a26';
  ctx.fillRect(lx - 15, ly - 34, 30, 40);
  ctx.fillStyle = pal.dusk > 0.1 ? '#ffca6a' : '#c9b98a';
  ctx.fillRect(lx - 10, ly - 29, 20, 30);
  ctx.fillStyle = '#2e2a26';
  ctx.beginPath();
  ctx.moveTo(lx - 19, ly - 34); ctx.lineTo(lx, ly - 50); ctx.lineTo(lx + 19, ly - 34);
  ctx.closePath(); ctx.fill();
  // A bucket and a coiled rope: the day's kit.
  ctx.fillStyle = '#9a4a38';
  ctx.beginPath();
  ctx.moveTo(196, WATER_Y - 64); ctx.lineTo(204, WATER_Y - 98); ctx.lineTo(240, WATER_Y - 98); ctx.lineTo(248, WATER_Y - 64);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(150, WATER_Y - 68, 30, 8, 0, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(150, WATER_Y - 73, 22, 6, 0, 0, 7); ctx.stroke();
}

// The angler: a small figure whose rod arm follows the cast/fight pose.
// pose: { rodAngle, lean, reelSpin } — main.js drives it.
export function drawAngler(ctx, pose, time) {
  const x = PIER_X, feet = WATER_Y - 64;
  const lean = pose.lean || 0;
  const hipY = feet - 62, shY = feet - 118;
  const shX = x + lean * 22;
  ctx.lineCap = 'round';
  // Legs and boots.
  ctx.strokeStyle = '#3c4a5a';
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(x - 4, hipY); ctx.lineTo(x - 14, feet - 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 6, hipY); ctx.lineTo(x + 22, feet - 4); ctx.stroke();
  ctx.fillStyle = '#2c2620';
  ctx.fillRect(x - 26, feet - 8, 24, 8);
  ctx.fillRect(x + 12, feet - 8, 26, 8);
  // Coat.
  ctx.fillStyle = '#c95f3a';
  ctx.beginPath();
  ctx.moveTo(shX - 17, shY);
  ctx.lineTo(shX + 19, shY);
  ctx.lineTo(x + 16, hipY + 12);
  ctx.lineTo(x - 15, hipY + 12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a84a2c';
  ctx.fillRect(shX - 17, shY + 34, 36, 7); // belt
  // Head, hat, scarf.
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(shX + 3, shY - 22, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#e0b84f';
  ctx.beginPath(); ctx.ellipse(shX + 3, shY - 34, 26, 7, -0.08, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(shX + 3, shY - 36, 15, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = '#38618c';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(shX - 2, shY - 6);
  ctx.quadraticCurveTo(shX - 26 - Math.sin(time * 3) * 4, shY + 8, shX - 34 - Math.sin(time * 3 + 1) * 6, shY + 26);
  ctx.stroke();
  // Arms to the rod grip; the far arm cranks the reel while fighting.
  const gripX = shX + 34, gripY = shY + 26 + lean * 8;
  ctx.strokeStyle = '#c95f3a';
  ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(shX + 10, shY + 10); ctx.lineTo(gripX, gripY); ctx.stroke();
  const crank = pose.reelSpin || 0;
  ctx.beginPath();
  ctx.moveTo(shX + 6, shY + 16);
  ctx.lineTo(gripX - 8 + Math.cos(crank) * 10, gripY + 16 + Math.sin(crank) * 10);
  ctx.stroke();
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(gripX, gripY, 7, 0, 7); ctx.fill();
  // The rod itself, bent by pose.bend (0 straight .. 1 doubled over).
  const ang = pose.rodAngle;
  const len = 300;
  const bend = pose.bend || 0;
  const tipX = gripX + Math.cos(ang) * len - bend * 60;
  const tipY = gripY + Math.sin(ang) * len + bend * 90;
  const midX = gripX + Math.cos(ang) * len * 0.55;
  const midY = gripY + Math.sin(ang) * len * 0.55 + bend * 26;
  ctx.strokeStyle = '#5e452c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(gripX - Math.cos(ang) * 34, gripY - Math.sin(ang) * 34);
  ctx.quadraticCurveTo(midX, midY, tipX, tipY);
  ctx.stroke();
  ctx.strokeStyle = '#8d6b47';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(midX, midY); ctx.quadraticCurveTo((midX + tipX) / 2, (midY + tipY) / 2, tipX, tipY); ctx.stroke();
  // Reel.
  ctx.fillStyle = '#333c46';
  ctx.beginPath(); ctx.arc(gripX - 4, gripY + 14, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#c9d4dc';
  ctx.beginPath(); ctx.arc(gripX - 4, gripY + 14, 5, 0, 7); ctx.fill();
  ctx.lineCap = 'butt';
  return { tipX, tipY, gripX, gripY };
}

// One fish, painted from its species row. size is body length in px;
// flip faces it left; wiggle bends the tail for swimming / fighting.
export function drawFish(ctx, sp, x, y, size, flip, wiggle, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -1 : 1, 1);
  ctx.globalAlpha = alpha;
  const L = size, Hh = size * (sp.shape === 'flat' ? 0.46 : sp.shape === 'eel' ? 0.2 : 0.4);
  const tailSwing = Math.sin(wiggle) * L * 0.14;
  // Tail fin.
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-L * 0.42, 0);
  ctx.lineTo(-L * 0.68, -Hh * 0.75 + tailSwing);
  ctx.lineTo(-L * 0.6, tailSwing * 0.6);
  ctx.lineTo(-L * 0.68, Hh * 0.75 + tailSwing);
  ctx.closePath(); ctx.fill();
  // Body silhouette by shape.
  ctx.fillStyle = sp.body;
  ctx.beginPath();
  if (sp.shape === 'eel') {
    ctx.moveTo(-L * 0.55, tailSwing * 0.7);
    ctx.quadraticCurveTo(-L * 0.1, -Hh, L * 0.35, -Hh * 0.4);
    ctx.quadraticCurveTo(L * 0.58, 0, L * 0.35, Hh * 0.4);
    ctx.quadraticCurveTo(-L * 0.1, Hh, -L * 0.55, tailSwing * 0.7);
  } else if (sp.shape === 'flat') {
    ctx.ellipse(0, 0, L * 0.52, Hh * 0.55, 0, 0, 7);
  } else {
    ctx.moveTo(-L * 0.5, 0);
    ctx.quadraticCurveTo(-L * 0.1, -Hh * 0.72, L * 0.3, -Hh * 0.42);
    ctx.quadraticCurveTo(L * 0.56, -Hh * 0.1, L * 0.54, 0);
    ctx.quadraticCurveTo(L * 0.56, Hh * 0.16, L * 0.3, Hh * 0.46);
    ctx.quadraticCurveTo(-L * 0.1, Hh * 0.72, -L * 0.5, 0);
  }
  ctx.fill();
  // Belly light.
  ctx.fillStyle = sp.belly;
  ctx.globalAlpha = alpha * 0.85;
  ctx.beginPath();
  ctx.ellipse(L * 0.08, Hh * 0.26, L * 0.36, Hh * 0.3, 0, 0, Math.PI);
  ctx.fill();
  ctx.globalAlpha = alpha;
  // Dorsal fin; spiky fish get a row of spines instead.
  ctx.fillStyle = sp.fin;
  if (sp.shape === 'spiky') {
    for (let i = 0; i < 6; i++) {
      const fx = -L * 0.34 + i * L * 0.13;
      ctx.beginPath();
      ctx.moveTo(fx, -Hh * 0.42);
      ctx.lineTo(fx + L * 0.05, -Hh * 0.85);
      ctx.lineTo(fx + L * 0.1, -Hh * 0.4);
      ctx.closePath(); ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(-L * 0.18, -Hh * 0.5);
    ctx.quadraticCurveTo(L * 0.05, -Hh * 0.95, L * 0.24, -Hh * 0.42);
    ctx.quadraticCurveTo(L * 0.02, -Hh * 0.34, -L * 0.18, -Hh * 0.5);
    ctx.fill();
  }
  // Pectoral fin, gill curve, eye, mouth.
  ctx.beginPath();
  ctx.ellipse(L * 0.12, Hh * 0.24, L * 0.13, Hh * 0.2, 0.7 + Math.sin(wiggle) * 0.25, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = Math.max(1.4, L * 0.018);
  ctx.beginPath();
  ctx.arc(L * 0.3, 0, Hh * 0.42, -1.1, 1.1);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(L * 0.38, -Hh * 0.14, Math.max(2.4, L * 0.045), 0, 7); ctx.fill();
  ctx.fillStyle = '#16202a';
  ctx.beginPath(); ctx.arc(L * 0.4, -Hh * 0.14, Math.max(1.4, L * 0.026), 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.arc(L * 0.5, Hh * 0.1, L * 0.055, 0.4, 2.4);
  ctx.stroke();
  // Species marks: perch stripes, koi cap, catfish whiskers, moon glow.
  if (sp.id === 'perch' || sp.id === 'king') {
    ctx.strokeStyle = sp.id === 'king' ? 'rgba(247,215,116,0.85)' : 'rgba(90,55,15,0.55)';
    ctx.lineWidth = L * 0.05;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-L * 0.28 + i * L * 0.17, -Hh * 0.46);
      ctx.quadraticCurveTo(-L * 0.24 + i * L * 0.17, 0, -L * 0.28 + i * L * 0.17, Hh * 0.46);
      ctx.stroke();
    }
  }
  if (sp.id === 'koi') {
    ctx.fillStyle = '#c94f38';
    ctx.beginPath(); ctx.ellipse(L * 0.36, -Hh * 0.3, L * 0.13, Hh * 0.24, 0.3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-L * 0.12, Hh * 0.1, L * 0.16, Hh * 0.3, -0.4, 0, 7); ctx.fill();
  }
  if (sp.id === 'catfish') {
    ctx.strokeStyle = '#2c3040';
    ctx.lineWidth = Math.max(1.6, L * 0.02);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(L * 0.5, Hh * 0.08);
      ctx.quadraticCurveTo(L * 0.72, Hh * 0.2 * s, L * 0.8, Hh * 0.55 * s);
      ctx.stroke();
    }
  }
  if (sp.id === 'moonfish' || sp.id === 'eel') {
    ctx.fillStyle = 'rgba(220,245,255,0.5)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(-L * 0.3 + i * L * 0.16, Math.sin(i * 2.2) * Hh * 0.2, Math.max(1.6, L * 0.025), 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

// The bobber: red top, white belly, a stem that dips when fish test it.
export function drawBobber(ctx, x, y, dip) {
  ctx.save();
  ctx.translate(x, y + dip * 14);
  ctx.strokeStyle = '#e8e2d4';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -22); ctx.stroke();
  ctx.fillStyle = '#d23c2a';
  ctx.beginPath(); ctx.arc(0, 0, 11, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#f4efe2';
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#d23c2a';
  ctx.beginPath(); ctx.arc(0, -24, 4.5, 0, 7); ctx.fill();
  ctx.restore();
  // Ripple rings around it.
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 2; i++) {
    const r = 20 + i * 16 + Math.sin(performance.now() * 0.004 + i * 2) * 4;
    ctx.beginPath();
    ctx.ellipse(x, y + 8, r, r * 0.24, 0, 0, 7);
    ctx.stroke();
  }
}

// Rounded panel with a soft shadow: every card and menu sits on one.
export function panel(ctx, x, y, w, h, fill = 'rgba(16,30,44,0.88)', edge = 'rgba(255,214,140,0.55)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 18);
  ctx.stroke();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function text(ctx, str, x, y, size, colour = '#f4efe2', align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
