// Lantern Tide — one day of fishing in a lantern-lit cove.
//
// The loop a player feels: pick a spot and bait, hold to charge the cast,
// watch the bobber through false nibbles, strike on the real plunge, then
// fight the fish on a tension line — reel while it rests, give line while
// it runs, and never let the needle bury itself in the red. Every cast
// eats daylight, so the day itself is the timer: land 420 coins of fish
// before lantern time (21:00) for the harbour bonus, spend the takings
// on rods, line and bait, and come back tomorrow for the one that got away.
//
// This file owns state and rules. data.js is the catalogue, art.js paints,
// audio.js synthesises every sound. No assets, no network.

import { SPECIES, SPOTS, BAITS, RODS, LINES, DAY, WEATHERS, MILESTONES } from './data.js';
import { W, H, WATER_Y, PIER_X, palette, drawSky, drawWater, drawReeds, drawPier, drawAngler, drawFish, drawBobber, panel, roundRect, text, scatter } from './art.js';
import { unlockAudio, toggleMute, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('pond');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

// ---- deterministic seed (screenshots and tests pin it via ?seed=) ----
const params = new URLSearchParams(location.search);
let rngState = (Number(params.get('seed')) || (Date.now() % 2147483647)) >>> 0;
function rnd() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
}
const rand = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

// ---- game state ----
const G = {
  mode: 'title',        // title | ready | charging | casting | waiting | bite | fight | caught | dayend
  panel: null,          // null | shop | log | help
  paused: false,
  time: 0,
  day: 1,
  hour: DAY.startHour,
  weather: WEATHERS[0],
  coins: DAY.startCoins,
  spot: 0,
  bait: 0, rod: 0, line: 0,
  ownedBait: [true, false, false, false],
  ownedRod: [true, false, false],
  ownedLine: [true, false, false],
  catches: [],          // today's {species, kg, value, hour}
  milestonesDone: new Set(),
  collection: {},       // species id -> {count, bestKg} across all days
  totalValue: 0,
  casts: 0,
  bestDayValue: 0,
  message: '',
  messageT: 0,
  power: 0, powerDir: 1,
  castT: 0, castFrom: null, castTo: null,
  bobber: { x: 0, y: WATER_Y, dip: 0 },
  castFrac: 0,
  waitT: 0, nibbleT: 0, biteT: 0,
  fish: null,           // the hooked fish and the fight around it
  lastCatch: null,
  particles: [],
  floaters: [],
  buttons: [],
  holding: false,
  reelSpin: 0,
  gullT: 9,
  shake: 0,
};

function say(msg) {
  G.message = msg;
  G.messageT = 3.2;
  statusEl.textContent = msg;
}

function spot() { return SPOTS[G.spot]; }
function bait() { return BAITS[G.bait]; }
function rod() { return RODS[G.rod]; }
function lineGear() { return LINES[G.line]; }
function clockText() {
  const h = Math.floor(G.hour);
  const m = Math.floor((G.hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function rarityLabel(sp) {
  if (sp.rarity <= 1) return 'LEGENDARY';
  if (sp.rarity <= 3.5) return 'RARE';
  if (sp.rarity <= 7) return 'UNCOMMON';
  return 'COMMON';
}

// ---- choosing which fish takes the bait ----
// Spot, hour, cast depth and bait luck all bend the rarity table.
function chooseFish() {
  const hour = G.hour;
  let total = 0;
  const weights = SPECIES.map((sp) => {
    const [from, to] = sp.hours;
    const inHours = from <= to ? (hour >= from && hour <= to) : (hour >= from || hour <= to);
    const hourFactor = inHours ? 1 : 0.04;
    const depthMatch = Math.exp(-((sp.depth - G.castFrac) ** 2) / 0.09) + 0.12;
    const luck = bait().luck + G.weather.luck;
    const w = Math.pow(sp.rarity, 1 - luck * 0.32) * (sp.spots[spot().id] ?? 0.2) * hourFactor * depthMatch;
    total += w;
    return w;
  });
  let roll = rnd() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

function rollFish() {
  const sp = chooseFish();
  // Weight skews small; a trophy is the top few percent of the range.
  const t = Math.pow(rnd(), 1.6);
  const kg = sp.kg[0] + t * (sp.kg[1] - sp.kg[0]);
  const value = Math.max(2, Math.round(kg * sp.price * (0.9 + rnd() * 0.25)));
  return { sp, kg, value, trophy: t > 0.93 };
}

// ---- the cast ----
function startCharge() {
  if (G.mode !== 'ready' || G.panel || G.paused) return;
  G.mode = 'charging';
  G.power = 0;
  G.powerDir = 1;
}
function releaseCast() {
  if (G.mode !== 'charging') return;
  const reach = spot().castRange * rod().cast;
  G.castFrac = Math.min(1, G.power * reach);
  const targetX = 470 + G.castFrac * 700;
  G.castFrom = { x: PIER_X + 250, y: WATER_Y - 330 };
  G.castTo = { x: targetX, y: WATER_Y + 4 };
  G.castT = 0;
  G.mode = 'casting';
  G.casts++;
  sfx.castWhoosh();
  advanceClock(DAY.minutesPerCast);
}
function landCast() {
  G.bobber.x = G.castTo.x;
  G.bobber.y = WATER_Y + 4;
  sfx.plop();
  splash(G.bobber.x, WATER_Y + 6, 14, 0.7);
  // A long cast into the reeds can tangle before anything bites.
  if (spot().snag > 0 && G.castFrac > 0.72 && rnd() < spot().snag) {
    say('Snagged in the reeds! The cast is wasted — try a shorter throw here.');
    sfx.escape();
    G.mode = 'ready';
    return;
  }
  const base = rand(2.2, 5.2) * bait().wait * G.weather.wait;
  G.waitT = base;
  G.nibbleT = rand(0.9, 1.8);
  G.mode = 'waiting';
  say('The bobber settles. Watch it — strike only on the real plunge!');
}

function advanceClock(minutes) {
  G.hour += minutes / 60;
  if (G.hour >= DAY.endHour && G.mode !== 'fight' && G.mode !== 'caught') endDay();
}

function endDay() {
  G.mode = 'dayend';
  G.panel = null;
  G.bestDayValue = Math.max(G.bestDayValue, G.totalValue);
  if (G.totalValue >= DAY.target) {
    G.coins += DAY.bonus;
    sfx.fanfare(true);
  } else {
    sfx.fanfare(false);
  }
  say(`Lantern time. Today was worth ${G.totalValue} coins.`);
}

function nextDay() {
  G.day++;
  G.hour = DAY.startHour;
  G.weather = pick(WEATHERS);
  G.catches = [];
  G.milestonesDone = new Set();
  G.totalValue = 0;
  G.casts = 0;
  G.mode = 'ready';
  say(`Day ${G.day}: ${G.weather.name.toLowerCase()}. Target ${DAY.target} coins of fish by 21:00.`);
}

// ---- bite and fight ----
function strike() {
  if (G.mode === 'waiting') {
    // Struck at a nibble: the fish spooks and the wait restarts longer.
    say('Too eager — that was only a nibble. The fish spooked.');
    sfx.escape();
    splash(G.bobber.x, WATER_Y + 6, 8, 0.5);
    G.waitT = rand(3, 6) * bait().wait;
    G.nibbleT = rand(1, 2);
    G.bobber.dip = 0;
    return;
  }
  if (G.mode !== 'bite') return;
  const rolled = rollFish();
  const startDist = Math.max(240, G.bobber.x - PIER_X - 60);
  G.fish = {
    ...rolled,
    dist: startDist,
    startDist,
    tension: 0.25,
    surge: 0,           // seconds of run remaining
    surgeWarn: 0,       // telegraph before a run
    restT: rand(1.2, 2.4),
    stamina: 1,
    leap: 0,
    y: WATER_Y + 90 + rolled.sp.depth * 150,
    wiggle: 0,
    fightT: 0,
  };
  G.mode = 'fight';
  G.shake = 6;
  sfx.hookSet();
  sfx.splashBig();
  splash(G.bobber.x, WATER_Y + 4, 30, 1.2);
  say(`Hooked! Something ${rolled.sp.fight > 0.6 ? 'strong' : 'lively'} is on — hold to reel, release when it runs!`);
}

function loseFish(reason) {
  const name = G.fish ? G.fish.sp.name : 'fish';
  G.fish = null;
  G.mode = 'ready';
  if (reason === 'snap') {
    sfx.snap();
    say(`The line snapped! The ${name} keeps your hook as a souvenir. Stronger line would hold it.`);
  } else {
    sfx.escape();
    say(`The ${name} shook free and is gone.`);
  }
  if (G.hour >= DAY.endHour) endDay();
}

function landFish() {
  const f = G.fish;
  const isNew = !G.collection[f.sp.id];
  G.collection[f.sp.id] = G.collection[f.sp.id] || { count: 0, bestKg: 0 };
  G.collection[f.sp.id].count++;
  G.collection[f.sp.id].bestKg = Math.max(G.collection[f.sp.id].bestKg, f.kg);
  const entry = { sp: f.sp, kg: f.kg, value: f.value, hour: G.hour, isNew, trophy: f.trophy };
  G.catches.push(entry);
  G.totalValue += f.value;
  G.coins += f.value;
  G.lastCatch = entry;
  G.fish = null;
  G.mode = 'caught';
  sfx.splashBig();
  sfx.fanfare(f.sp.rarity <= 3.5 || f.trophy);
  sfx.coin();
  splash(PIER_X + 130, WATER_Y - 30, 36, 1.3);
  sparkle(PIER_X + 130, WATER_Y - 130, f.sp.rarity <= 3.5 ? 26 : 10);
  say(`Caught a ${f.sp.name}, ${f.kg.toFixed(2)} kg, worth ${f.value} coins. Catch #${G.catches.length} today.`);
  for (const m of MILESTONES) {
    if (!G.milestonesDone.has(m.id) && m.test(G)) {
      G.milestonesDone.add(m.id);
      G.coins += m.bonus;
      floater(`${m.label} +${m.bonus} coins`, W / 2, 240, '#9fe8a8');
      sfx.coin();
    }
  }
}

function updateFight(dt) {
  const f = G.fish;
  f.fightT += dt;
  f.wiggle += dt * (6 + f.sp.fight * 8);
  const maxTension = lineGear().strength;
  const control = rod().control;

  // The fish rests, warns, then runs. Reading the warning is the game.
  if (f.surge > 0) {
    f.surge -= dt;
    f.dist += dt * (46 + f.sp.fight * 95) * (0.5 + f.stamina * 0.5);
    if (G.holding) f.tension += dt * (0.85 + f.sp.fight * 0.9) / control;
    if (rnd() < dt * 6) splash(fishX(), WATER_Y + 4, 5, 0.7);
    if (f.surge <= 0) f.restT = rand(1.4, 2.8) / (0.6 + f.sp.fight);
  } else if (f.surgeWarn > 0) {
    f.surgeWarn -= dt;
    if (f.surgeWarn <= 0) {
      f.surge = rand(0.7, 1.5) * (0.6 + f.sp.fight);
      f.leap = 1;
      sfx.splashBig();
      splash(fishX(), WATER_Y + 2, 22, 1.1);
    }
  } else {
    f.restT -= dt;
    if (f.restT <= 0 && f.stamina > 0.08) {
      f.surgeWarn = 0.55;
      say('It is gathering itself — ease off the reel!');
      sfx.tensionWarn();
    }
  }

  if (G.holding) {
    const reelRate = (58 + control * 26) * (f.surge > 0 ? 0.25 : 1);
    f.dist -= dt * reelRate;
    if (f.surge <= 0) f.tension += dt * (0.16 + f.sp.fight * 0.22) / control;
    f.stamina = Math.max(0, f.stamina - dt * 0.045 * control);
    G.reelSpin += dt * 14;
    if (rnd() < dt * 9) sfx.reelTick();
    if (f.tension > maxTension * 0.72 && rnd() < dt * 2.2) sfx.rodCreak();
  } else {
    f.tension -= dt * 0.55;
    if (f.surge <= 0) f.dist += dt * 7; // it drifts back if you daydream
  }
  f.tension = Math.max(0, f.tension);
  f.leap = Math.max(0, f.leap - dt * 1.6);
  f.y = WATER_Y + 80 + f.sp.depth * 160 + Math.sin(f.wiggle * 0.6) * 16;

  if (f.tension >= maxTension) return loseFish('snap');
  if (f.dist > f.startDist + 190) return loseFish('escaped');
  if (f.fightT > 75) return loseFish('escaped');
  if (f.dist <= 46) return landFish();
}

function fishX() {
  return PIER_X + 70 + (G.fish ? G.fish.dist : 0);
}

// ---- particles and floating words ----
function splash(x, y, n, power) {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x, y,
      vx: rand(-90, 90) * power,
      vy: rand(-260, -60) * power,
      life: rand(0.4, 0.9), t: 0, r: rand(1.6, 4.2), kind: 'drop',
    });
  }
}
function sparkle(x, y, n) {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x: x + rand(-70, 70), y: y + rand(-60, 40),
      vx: rand(-24, 24), vy: rand(-50, -12),
      life: rand(0.7, 1.5), t: 0, r: rand(2, 4.6), kind: 'spark',
    });
  }
}
function floater(str, x, y, colour = '#ffe9a8') {
  G.floaters.push({ str, x, y, colour, t: 0 });
}

// ---- shop ----
function buyOrSelect(kind, index) {
  const table = kind === 'bait' ? BAITS : kind === 'rod' ? RODS : LINES;
  const owned = kind === 'bait' ? G.ownedBait : kind === 'rod' ? G.ownedRod : G.ownedLine;
  const item = table[index];
  if (owned[index]) {
    if (kind === 'bait') G.bait = index;
    if (kind === 'rod') G.rod = index;
    if (kind === 'line') G.line = index;
    sfx.page();
    say(`${item.name} equipped.`);
    return;
  }
  if (G.coins < item.price) {
    sfx.denied();
    say(`Not enough coins for ${item.name} (${item.price}). The fish are out there.`);
    return;
  }
  G.coins -= item.price;
  owned[index] = true;
  if (kind === 'bait') G.bait = index;
  if (kind === 'rod') G.rod = index;
  if (kind === 'line') G.line = index;
  sfx.buy();
  floater(`-${item.price} coins`, W / 2, 150, '#ffb37a');
  say(`Bought the ${item.name}. ${item.blurb}`);
}

// ---- input ----
function pressAction() {
  unlockAudio();
  if (G.paused || G.panel) return;
  if (G.mode === 'title') return startDay();
  if (G.mode === 'dayend') return nextDay();
  if (G.mode === 'caught') { G.mode = G.hour >= DAY.endHour ? 'dayend' : 'ready'; if (G.mode === 'dayend') endDay(); return; }
  if (G.mode === 'ready') return startCharge();
  if (G.mode === 'waiting' || G.mode === 'bite') return strike();
}
function releaseAction() {
  if (G.mode === 'charging') releaseCast();
}
function startDay() {
  G.mode = 'ready';
  G.weather = pick(WEATHERS);
  say(`Day ${G.day}, ${G.weather.name.toLowerCase()}. Land ${DAY.target} coins of fish by 21:00 for the ${DAY.bonus}-coin harbour bonus.`);
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  unlockAudio();
  if (k === ' ' || k === 'enter') {
    e.preventDefault();
    G.holding = true;
    pressAction();
  } else if (k === '1' || k === '2' || k === '3') {
    if (G.mode === 'ready' || G.mode === 'title') {
      G.spot = Number(k) - 1;
      sfx.page();
      say(`${spot().name}: ${spot().blurb}`);
    }
  } else if (k === 'arrowleft' || k === 'a') {
    if (G.mode === 'ready') { G.spot = (G.spot + 2) % 3; say(`${spot().name}: ${spot().blurb}`); }
  } else if (k === 'arrowright' || k === 'd') {
    if (G.mode === 'ready') { G.spot = (G.spot + 1) % 3; say(`${spot().name}: ${spot().blurb}`); }
  } else if (k === 'q' || k === 'e') {
    cycleBait(k === 'e' ? 1 : -1);
  } else if (k === 'b') {
    togglePanel('shop');
  } else if (k === 'l' || k === 'tab') {
    e.preventDefault();
    togglePanel('log');
  } else if (k === 'h') {
    togglePanel('help');
  } else if (k === 'm') {
    say(toggleMute() ? 'Sound off.' : 'Sound on.');
  } else if (k === 'p' || k === 'escape') {
    if (G.panel) G.panel = null;
    else if (G.mode !== 'title') G.paused = !G.paused;
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    G.holding = false;
    releaseAction();
  }
});

function cycleBait(dir) {
  for (let step = 1; step <= BAITS.length; step++) {
    const i = (G.bait + dir * step + BAITS.length * 2) % BAITS.length;
    if (G.ownedBait[i]) {
      G.bait = i;
      sfx.page();
      say(`Bait: ${bait().name}. ${bait().blurb}`);
      return;
    }
  }
}
function togglePanel(name) {
  if (G.mode === 'fight' || G.mode === 'bite' || G.mode === 'charging') {
    say('Not while a fish is on!');
    return;
  }
  G.panel = G.panel === name ? null : name;
  sfx.page();
}

// Pointer: buttons first, otherwise the canvas is the big friendly control.
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  const p = canvasPos(e);
  for (const b of G.buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      b.fn();
      return;
    }
  }
  G.holding = true;
  pressAction();
});
window.addEventListener('pointerup', () => {
  G.holding = false;
  releaseAction();
});

// ---- simulation step ----
function update(dt) {
  G.time += dt;
  G.messageT = Math.max(0, G.messageT - dt);
  G.shake = Math.max(0, G.shake - dt * 18);
  G.gullT -= dt;
  if (G.gullT <= 0) { sfx.gull(); G.gullT = rand(11, 26); }

  // Daylight trickles even between casts.
  if (['ready', 'waiting', 'bite'].includes(G.mode) && !G.panel && !G.paused) {
    G.hour += dt / 240; // 4 real minutes of dawdling = 1 game hour
    if (G.hour >= DAY.endHour) endDay();
  }

  if (!G.paused && !G.panel) {
    if (G.mode === 'charging') {
      G.power += G.powerDir * dt * 0.95;
      if (G.power >= 1) { G.power = 1; G.powerDir = -1; }
      if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
    } else if (G.mode === 'casting') {
      G.castT += dt / 0.85;
      if (G.castT >= 1) landCast();
    } else if (G.mode === 'waiting') {
      G.waitT -= dt;
      G.nibbleT -= dt;
      G.bobber.dip = Math.max(0, G.bobber.dip - dt * 3);
      if (G.nibbleT <= 0 && G.waitT > 0.6) {
        G.bobber.dip = rand(0.35, 0.7);   // a testing nibble, not the bite
        sfx.nibble();
        splash(G.bobber.x, WATER_Y + 8, 3, 0.35);
        G.nibbleT = rand(1.1, 2.6);
      }
      if (G.waitT <= 0) {
        G.mode = 'bite';
        G.biteT = 0.95;
        G.bobber.dip = 1.6;
        sfx.strike();
        splash(G.bobber.x, WATER_Y + 4, 16, 0.9);
        say('The bobber plunges — STRIKE! (Space / click)');
      }
    } else if (G.mode === 'bite') {
      G.biteT -= dt;
      G.bobber.dip = 1.6 + Math.sin(G.time * 26) * 0.25;
      if (G.biteT <= 0) {
        G.mode = 'ready';
        G.bobber.dip = 0;
        sfx.escape();
        say('Too slow — it took the bait and left. Cast again.');
        if (G.hour >= DAY.endHour) endDay();
      }
    } else if (G.mode === 'fight') {
      updateFight(dt);
    }
  }

  for (const p of G.particles) {
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'drop') p.vy += 620 * dt;
  }
  G.particles = G.particles.filter((p) => p.t < p.life && p.y < H + 20);
  for (const f of G.floaters) { f.t += dt; f.y -= dt * 34; }
  G.floaters = G.floaters.filter((f) => f.t < 1.8);
}

// ---- drawing ----
function resize() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.width = Math.round(W * scale * (window.devicePixelRatio || 1));
  canvas.height = Math.round(H * scale * (window.devicePixelRatio || 1));
  canvas.style.width = `${Math.round(W * scale)}px`;
  canvas.style.height = `${Math.round(H * scale)}px`;
  canvas.style.left = `${Math.round((window.innerWidth - W * scale) / 2)}px`;
  canvas.style.top = `${Math.round((window.innerHeight - H * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', resize);
resize();

function button(x, y, w, h, label, fn, opts = {}) {
  const hover = false;
  ctx.fillStyle = opts.fill || (opts.active ? '#c95f3a' : 'rgba(28,48,68,0.92)');
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = opts.edge || 'rgba(255,214,140,0.6)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 12);
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 19, opts.colour || '#f4efe2', 'center', 700);
  G.buttons.push({ x, y, w, h, fn });
  return hover;
}

function drawScene() {
  const pal = palette(G.hour, G.weather.sky);
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake) * 0.4, rand(-G.shake, G.shake) * 0.4);
  drawSky(ctx, pal, G.hour, G.time, G.weather.sky);
  drawWater(ctx, pal, G.time, spot().id);
  drawAmbientFish(pal);
  if (G.spot === 1) drawReeds(ctx, G.time, true);
  else drawReeds(ctx, G.time, false);
  drawPier(ctx, pal, G.time);

  // Rain, when the day rolled drizzle.
  if (G.weather.id === 'drizzle') {
    ctx.strokeStyle = 'rgba(200,225,240,0.4)';
    ctx.lineWidth = 1.6;
    const rr = scatter(Math.floor(G.time * 24));
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const x = rr() * W, y = rr() * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 5, y + 17);
    }
    ctx.stroke();
  }

  // Rod pose from the current mode.
  let rodAngle = -0.62, bend = 0.06, lean = 0;
  if (G.mode === 'charging') { rodAngle = -0.62 - G.power * 0.75; bend = G.power * 0.35; lean = -G.power * 0.5; }
  if (G.mode === 'casting') { const t = G.castT; rodAngle = -1.35 + t * 1.15; bend = 0.3 * (1 - t); lean = t * 0.7; }
  if (G.mode === 'waiting' || G.mode === 'bite') { rodAngle = -0.5; bend = G.mode === 'bite' ? 0.4 : 0.12; }
  if (G.mode === 'fight' && G.fish) {
    bend = Math.min(1, G.fish.tension / lineGear().strength) * 0.95;
    rodAngle = -0.72;
    lean = -bend * 0.55;
  }
  if (G.mode === 'caught') { rodAngle = -1.15; bend = 0.2; }
  const rodTip = drawAngler(ctx, { rodAngle, bend, lean, reelSpin: G.mode === 'fight' && G.holding ? G.reelSpin : 0 }, G.time);

  drawLineAndFish(rodTip);
  drawParticles();
  ctx.restore();
}

// Shadowy fish cruising under the surface sell the living water.
function drawAmbientFish(pal) {
  const rndA = scatter(1234);
  for (let i = 0; i < 7; i++) {
    const speed = 14 + rndA() * 22;
    const dir = i % 2 ? 1 : -1;
    const span = W + 240;
    let x = (rndA() * span + G.time * speed * dir) % span;
    if (x < 0) x += span;
    x -= 120;
    const y = WATER_Y + 90 + rndA() * 230 + Math.sin(G.time * 0.8 + i * 2) * 12;
    const sp = SPECIES[Math.floor(rndA() * 8)];
    drawFish(ctx, sp, x, y, 54 + rndA() * 60, dir < 0, G.time * 5 + i * 2, 0.32);
  }
}

function drawLineAndFish(rodTip) {
  const lineTo = (x, y, sag) => {
    ctx.strokeStyle = 'rgba(240,246,250,0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(rodTip.tipX, rodTip.tipY);
    ctx.quadraticCurveTo((rodTip.tipX + x) / 2, Math.max(rodTip.tipY, y) + sag, x, y);
    ctx.stroke();
  };
  if (G.mode === 'casting') {
    const t = G.castT;
    const x = G.castFrom.x + (G.castTo.x - G.castFrom.x) * t;
    const y = G.castFrom.y + (G.castTo.y - G.castFrom.y) * t - Math.sin(t * Math.PI) * 190;
    lineTo(x, y, 26 * (1 - t));
    drawBobber(ctx, x, y, 0);
  } else if (G.mode === 'waiting' || G.mode === 'bite') {
    lineTo(G.bobber.x, WATER_Y - 16 + G.bobber.dip * 12, 34);
    drawBobber(ctx, G.bobber.x, WATER_Y + 2, G.bobber.dip);
    if (G.mode === 'bite') {
      // The strike ring: shrinking circle, big exclamation.
      const r = 30 + G.biteT * 74;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(G.bobber.x, WATER_Y - 6, r, 0, 7); ctx.stroke();
      text(ctx, '!', G.bobber.x, WATER_Y - 92, 64, '#ffd166', 'center', 900);
    }
  } else if (G.mode === 'fight' && G.fish) {
    const f = G.fish;
    const fx = fishX();
    const leapY = f.leap > 0 ? Math.sin(Math.min(1, f.leap) * Math.PI) * -150 : 0;
    const fy = f.y + leapY;
    // Taut line, humming with tension.
    const hum = Math.sin(G.time * 40) * f.tension * 2.4;
    ctx.strokeStyle = f.tension > lineGear().strength * 0.78 ? '#ff7a5c' : 'rgba(240,246,250,0.92)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(rodTip.tipX, rodTip.tipY);
    ctx.quadraticCurveTo((rodTip.tipX + fx) / 2, (rodTip.tipY + fy) / 2 + hum, fx - 30, fy - 8);
    ctx.stroke();
    const size = 74 + Math.min(150, f.kg * 26);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(f.leap > 0 ? -0.5 * Math.sin(f.leap * Math.PI) : Math.sin(f.wiggle * 0.7) * 0.14);
    ctx.translate(-fx, -fy);
    drawFish(ctx, f.sp, fx, fy, size, true, f.wiggle, f.leap > 0 ? 1 : 0.92);
    ctx.restore();
    if (f.surgeWarn > 0) {
      text(ctx, 'IT RUNS — RELEASE!', fx, fy - 96, 30, '#ffd166', 'center', 900);
    }
  } else if (G.mode === 'caught' && G.lastCatch) {
    const c = G.lastCatch;
    const bob = Math.sin(G.time * 3.2) * 7;
    lineTo(PIER_X + 190, WATER_Y - 210 + bob, 6);
    drawFish(ctx, c.sp, PIER_X + 215, WATER_Y - 196 + bob, 120 + Math.min(110, c.kg * 22), true, G.time * 7, 1);
  }
}

function drawParticles() {
  for (const p of G.particles) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.kind === 'spark' ? '#ffd166' : '#dff2fa';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of G.floaters) {
    ctx.globalAlpha = 1 - f.t / 1.8;
    text(ctx, f.str, f.x, f.y, 26, f.colour, 'center', 800);
  }
  ctx.globalAlpha = 1;
}

// ---- HUD ----
function drawHud() {
  // Top bar: day, clock, weather, coins, catch count, today's worth.
  ctx.fillStyle = 'rgba(10,22,36,0.82)';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = 'rgba(255,214,140,0.5)';
  ctx.fillRect(0, 64, W, 2);
  text(ctx, `Day ${G.day}`, 26, 33, 24, '#ffd98a', 'left', 800);
  text(ctx, clockText(), 128, 33, 26, '#f4efe2', 'left', 800);
  // Daylight arc bar.
  const dayFrac = Math.min(1, Math.max(0, (G.hour - DAY.startHour) / (DAY.endHour - DAY.startHour)));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, 222, 24, 150, 16, 8); ctx.fill();
  ctx.fillStyle = dayFrac > 0.85 ? '#ff9a5c' : '#ffd166';
  roundRect(ctx, 222, 24, Math.max(14, 150 * dayFrac), 16, 8); ctx.fill();
  text(ctx, G.weather.name, 392, 33, 19, '#bcd6e4', 'left', 600);
  text(ctx, `Coins ${G.coins}`, 610, 33, 23, '#ffe9a8', 'left', 800);
  text(ctx, `Caught ${G.catches.length}`, 790, 33, 23, '#f4efe2', 'left', 800);
  text(ctx, `Today ${G.totalValue} / ${DAY.target}`, 970, 33, 23, G.totalValue >= DAY.target ? '#9fe8a8' : '#f4efe2', 'left', 800);
  // Target progress sliver.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, 970, 50, 220, 7, 4); ctx.fill();
  ctx.fillStyle = '#7ed492';
  roundRect(ctx, 970, 50, 220 * Math.min(1, G.totalValue / DAY.target), 7, 4); ctx.fill();

  // Spot + bait + gear strip, clickable.
  if (G.mode !== 'title') {
    SPOTS.forEach((s, i) => {
      button(24 + i * 196, 78, 184, 42, `${s.key} ${s.name}`, () => {
        if (G.mode === 'ready') { G.spot = i; say(`${s.name}: ${s.blurb}`); sfx.page(); }
      }, { active: G.spot === i, size: 17 });
    });
    button(624, 78, 210, 42, `Bait: ${bait().name}`, () => cycleBait(1), { size: 17 });
    button(848, 78, 130, 42, 'Shop (B)', () => togglePanel('shop'), { size: 17, active: G.panel === 'shop' });
    button(990, 78, 130, 42, 'Log (L)', () => togglePanel('log'), { size: 17, active: G.panel === 'log' });
    button(1132, 78, 124, 42, isMuted() ? 'Muted (M)' : 'Sound (M)', () => say(toggleMute() ? 'Sound off.' : 'Sound on.'), { size: 17 });
  }

  // Message toast.
  if (G.messageT > 0 && G.message) {
    ctx.globalAlpha = Math.min(1, G.messageT);
    const w = Math.min(980, 60 + G.message.length * 10.5);
    panel(ctx, (W - w) / 2, 132, w, 48, 'rgba(12,26,40,0.88)');
    text(ctx, G.message, W / 2, 157, 20, '#f7ecd2', 'center', 650);
    ctx.globalAlpha = 1;
  }

  // Bottom hint, always telling the player the next verb.
  const hints = {
    title: 'Click or press Space to start the day',
    ready: 'Hold Space / mouse to charge the cast, release to throw  ·  1-3 spot  ·  Q/E bait  ·  B shop  ·  L log',
    charging: 'Release to cast — further casts reach deeper fish',
    casting: '…',
    waiting: 'Nibbles are lies. Strike (Space / click) only when the bobber plunges!',
    bite: 'STRIKE NOW!',
    fight: 'Hold to reel · release while it runs · keep tension out of the red',
    caught: 'Space / click to fish on',
    dayend: 'Space / click for the next day',
  };
  ctx.fillStyle = 'rgba(10,22,36,0.78)';
  ctx.fillRect(0, H - 46, W, 46);
  text(ctx, hints[G.mode] || '', W / 2, H - 22, 19, '#d8e6ee', 'center', 600);
}

function drawPowerMeter() {
  if (G.mode !== 'charging') return;
  const x = PIER_X - 40, y = 250, w = 300, h = 30;
  panel(ctx, x - 16, y - 46, w + 32, 104);
  text(ctx, 'CAST POWER', x + w / 2, y - 24, 19, '#ffd98a', 'center', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  // Depth zones: near = surface fish, far = bottom fish.
  const zones = ['#7ed492', '#ffd166', '#ff9a5c'];
  zones.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x + (w / 3) * i, y, w / 3, h);
    ctx.globalAlpha = 1;
  });
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x, y, w * G.power, h, 10); ctx.fill();
  text(ctx, 'surface        mid-water        the deep', x + w / 2, y + h + 20, 15, '#bcd6e4', 'center', 600);
}

function drawTension() {
  if (G.mode !== 'fight' || !G.fish) return;
  const f = G.fish;
  const x = 390, y = 268, w = 560, h = 34;
  const maxT = lineGear().strength;
  panel(ctx, x - 20, y - 52, w + 40, 128);
  text(ctx, 'LINE TENSION', x, y - 28, 19, '#ffd98a', 'left', 800);
  text(ctx, f.surge > 0 ? 'IT IS RUNNING — GIVE LINE!' : f.surgeWarn > 0 ? 'about to run…' : G.holding ? 'reeling…' : 'hold to reel', x + w, y - 28, 19, f.surge > 0 ? '#ff9a5c' : '#bcd6e4', 'right', 750);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  const frac = Math.min(1, f.tension / maxT);
  ctx.fillStyle = frac > 0.78 ? '#e84a30' : frac > 0.55 ? '#ffb84d' : '#7ed492';
  roundRect(ctx, x, y, Math.max(10, w * frac), h, 10); ctx.fill();
  // The snap point.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + w - 3, y - 6, 4, h + 12);
  text(ctx, 'SNAP', x + w, y + h + 18, 14, '#ff9a8a', 'right', 800);
  // Distance-to-pier progress: the fish silhouette creeps home.
  const prog = 1 - Math.max(0, f.dist - 46) / Math.max(1, f.startDist - 46);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y + h + 30, w, 14, 7); ctx.fill();
  ctx.fillStyle = '#6fc3df';
  roundRect(ctx, x, y + h + 30, w * Math.min(1, prog), 14, 7); ctx.fill();
  text(ctx, `to the pier ${Math.max(0, Math.round(f.dist / 14))} m`, x, y + h + 18, 15, '#bcd6e4', 'left', 650);
}

// ---- panels: title, caught card, shop, log, help, day end, pause ----
function drawTitle() {
  ctx.fillStyle = 'rgba(8,18,30,0.42)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 290, 120, 700, 560, 'rgba(13,28,44,0.92)');
  text(ctx, 'LANTERN TIDE', W / 2, 196, 76, '#ffd98a', 'center', 900);
  text(ctx, 'one cove · one day · one fish worth telling about', W / 2, 248, 22, '#bcd6e4', 'center', 600);
  // A hero fish under the title.
  drawFish(ctx, SPECIES[11], W / 2, 340, 230, false, G.time * 4, 1);
  const lines = [
    'Hold Space (or mouse) to charge, release to cast. Further = deeper fish.',
    'Strike only when the bobber truly plunges — nibbles are lies.',
    'Reel while it rests, give line while it runs. Mind the red.',
    `Land ${DAY.target} coins of fish by 21:00 for the ${DAY.bonus}-coin harbour bonus.`,
    'Spend takings on bait, rods and line. Dawn and dusk fish best.',
  ];
  lines.forEach((l, i) => text(ctx, l, W / 2, 446 + i * 34, 20, '#e9e2cf', 'center', 600));
  button(W / 2 - 170, 632, 340, 58, 'Start fishing', () => { unlockAudio(); startDay(); }, { fill: '#c95f3a', size: 25 });
}

function drawCaught() {
  if (G.mode !== 'caught' || !G.lastCatch) return;
  const c = G.lastCatch;
  const x = 700, y = 210, w = 470, h = 400;
  panel(ctx, x, y, w, h, 'rgba(13,28,44,0.94)', c.sp.rarity <= 3.5 ? '#ffd166' : 'rgba(255,214,140,0.55)');
  text(ctx, c.isNew ? 'NEW SPECIES!' : 'CAUGHT!', x + w / 2, y + 40, 30, c.isNew ? '#9fe8a8' : '#ffd98a', 'center', 900);
  drawFish(ctx, c.sp, x + w / 2, y + 138, 205, false, G.time * 5, 1);
  text(ctx, c.sp.name, x + w / 2, y + 232, 36, '#f4efe2', 'center', 850);
  text(ctx, `${rarityLabel(c.sp)}${c.trophy ? ' · TROPHY SIZE' : ''}`, x + w / 2, y + 276, 18, c.sp.rarity <= 3.5 ? '#ffd166' : '#bcd6e4', 'center', 800);
  text(ctx, `${c.kg.toFixed(2)} kg   ·   worth ${c.value} coins`, x + w / 2, y + 310, 24, '#ffe9a8', 'center', 750);
  text(ctx, c.sp.note, x + w / 2, y + 344, 17, '#bcd6e4', 'center', 550);
  text(ctx, `Catch #${G.catches.length} today · today is worth ${G.totalValue} coins`, x + w / 2, y + 372, 17, '#9fe8a8', 'center', 700);
}

function gearColumn(x, title, table, owned, equipped, kind) {
  text(ctx, title, x + 150, 238, 23, '#ffd98a', 'center', 850);
  table.forEach((item, i) => {
    const y = 264 + i * 108;
    const isOwned = owned[i];
    const isEq = equipped === i;
    ctx.fillStyle = isEq ? 'rgba(201,95,58,0.32)' : 'rgba(255,255,255,0.06)';
    roundRect(ctx, x, y, 300, 96, 14); ctx.fill();
    ctx.strokeStyle = isEq ? '#ffb37a' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, 300, 96, 14); ctx.stroke();
    text(ctx, item.name, x + 16, y + 26, 20, '#f4efe2', 'left', 750);
    text(ctx, item.blurb, x + 16, y + 54, 15, '#bcd6e4', 'left', 550);
    const label = isEq ? 'EQUIPPED' : isOwned ? 'Equip' : `${item.price} coins`;
    button(x + 170, y + 62, 114, 28, label, () => buyOrSelect(kind, i), {
      size: 15,
      fill: isEq ? 'rgba(90,90,90,0.6)' : undefined,
      colour: !isOwned && G.coins < item.price ? '#ff9a8a' : '#f4efe2',
    });
  });
}

function drawShop() {
  ctx.fillStyle = 'rgba(6,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 110, 130, 1060, 640, 'rgba(13,28,44,0.96)');
  text(ctx, 'THE HARBOUR SHOP', W / 2, 176, 36, '#ffd98a', 'center', 900);
  text(ctx, `Coins ${G.coins}   ·   caught ${G.catches.length} today   ·   today is worth ${G.totalValue} coins (target ${DAY.target})`, W / 2, 210, 20, '#e9e2cf', 'center', 700);
  gearColumn(150, 'BAIT — bends the odds', BAITS, G.ownedBait, G.bait, 'bait');
  gearColumn(490, 'ROD — cast & control', RODS, G.ownedRod, G.rod, 'rod');
  gearColumn(830, 'LINE — how much tension', LINES, G.ownedLine, G.line, 'line');
  button(W / 2 - 130, 706, 260, 46, 'Back to the water (B)', () => { G.panel = null; }, { fill: '#c95f3a', size: 18 });
}

function drawLog() {
  ctx.fillStyle = 'rgba(6,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 110, 110, 1060, 680, 'rgba(13,28,44,0.96)');
  text(ctx, "THE ANGLER'S LOG", W / 2, 156, 36, '#ffd98a', 'center', 900);
  text(ctx, `Today: ${G.catches.length} fish worth ${G.totalValue} coins · target ${DAY.target} by 21:00 · coins ${G.coins}`, W / 2, 190, 20, '#e9e2cf', 'center', 700);
  // Species grid: silhouettes until discovered.
  SPECIES.forEach((sp, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 150 + col * 258, y = 222 + row * 118;
    const known = G.collection[sp.id];
    ctx.fillStyle = known ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)';
    roundRect(ctx, x, y, 242, 104, 14); ctx.fill();
    drawFish(ctx, sp, x + 66, y + 44, 104, false, G.time * 3 + i, known ? 1 : 0.16);
    text(ctx, known ? sp.name : '???', x + 128, y + 32, 17, known ? '#f4efe2' : '#7d93a5', 'left', 750);
    text(ctx, known ? `x${known.count} · best ${known.bestKg.toFixed(2)} kg` : rarityLabel(sp).toLowerCase() + ' · undiscovered', x + 128, y + 58, 14, '#bcd6e4', 'left', 550);
    text(ctx, `${sp.price} coins/kg`, x + 128, y + 80, 14, '#ffe9a8', 'left', 600);
  });
  // Today's list, newest last, two columns of small print.
  const y0 = 222 + 3 * 118 + 16;
  text(ctx, "Today's catch:", 150, y0, 19, '#ffd98a', 'left', 800);
  if (G.catches.length === 0) {
    text(ctx, 'Nothing yet. The cove is waiting.', 150, y0 + 30, 17, '#bcd6e4', 'left', 550);
  } else {
    G.catches.slice(-12).forEach((c, i) => {
      const x = 150 + (i % 2) * 500;
      const y = y0 + 30 + Math.floor(i / 2) * 26;
      const hh = Math.floor(c.hour), mm = Math.floor((c.hour - hh) * 60);
      text(ctx, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}  ${c.sp.name}  ${c.kg.toFixed(2)} kg  ·  ${c.value} coins`, x, y, 16, '#e9e2cf', 'left', 550);
    });
  }
  button(W / 2 - 130, 724, 260, 46, 'Back to the water (L)', () => { G.panel = null; }, { fill: '#c95f3a', size: 18 });
}

function drawHelp() {
  ctx.fillStyle = 'rgba(6,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 290, 150, 700, 600, 'rgba(13,28,44,0.96)');
  text(ctx, 'HOW TO FISH', W / 2, 204, 38, '#ffd98a', 'center', 900);
  const rows = [
    ['Hold + release Space / mouse', 'charge and cast (further = deeper)'],
    ['Space / click on the plunge', 'strike — nibbles are false alarms'],
    ['Hold during the fight', 'reel in; tension climbs'],
    ['Release when it runs', 'give line or the tackle snaps'],
    ['1 / 2 / 3 or ← →', 'choose your spot'],
    ['Q / E', 'cycle owned bait'],
    ['B / L / H', 'shop / log / this help'],
    ['P or Esc · M', 'pause · mute'],
    ['', ''],
    ['Dawn and dusk feed best. Reeds hide pikelets but snag long casts.'],
    ['The Deep Drop holds the heavy, valuable, violent fish.'],
    [`Beat ${DAY.target} coins by 21:00 for the ${DAY.bonus}-coin harbour bonus.`],
  ];
  rows.forEach((r, i) => {
    if (r.length === 2 && r[0]) {
      text(ctx, r[0], 350, 262 + i * 38, 19, '#ffe9a8', 'left', 750);
      text(ctx, r[1], 700, 262 + i * 38, 19, '#e9e2cf', 'left', 550);
    } else if (r[0]) {
      text(ctx, r[0], W / 2, 262 + i * 38, 19, '#bcd6e4', 'center', 600);
    }
  });
  button(W / 2 - 110, 680, 220, 46, 'Close (H)', () => { G.panel = null; }, { fill: '#c95f3a', size: 18 });
}

function drawDayEnd() {
  ctx.fillStyle = 'rgba(6,12,24,0.5)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 320, 170, 640, 520, 'rgba(13,28,44,0.95)');
  text(ctx, 'LANTERN TIME', W / 2, 232, 46, '#ffd98a', 'center', 900);
  text(ctx, `Day ${G.day} is done. The harbour counts your catch:`, W / 2, 282, 20, '#bcd6e4', 'center', 600);
  const best = G.catches.reduce((a, c) => (!a || c.value > a.value ? c : a), null);
  const rows = [
    ['Fish caught', `${G.catches.length}`],
    ["Today's worth", `${G.totalValue} coins`],
    ['Target', `${DAY.target} coins ${G.totalValue >= DAY.target ? '— beaten! +' + DAY.bonus + ' bonus' : '— missed'}`],
    ['Best fish', best ? `${best.sp.name}, ${best.kg.toFixed(2)} kg (${best.value} coins)` : 'the one that got away'],
    ['Species known', `${Object.keys(G.collection).length} of ${SPECIES.length}`],
    ['Coins in pocket', `${G.coins}`],
  ];
  rows.forEach((r, i) => {
    text(ctx, r[0], 420, 340 + i * 42, 21, '#bcd6e4', 'left', 650);
    text(ctx, r[1], 880, 340 + i * 42, 21, '#f4efe2', 'right', 800);
  });
  button(W / 2 - 170, 606, 340, 56, `Fish day ${G.day + 1}`, () => nextDay(), { fill: '#c95f3a', size: 23 });
}

function draw() {
  const scaleX = canvas.width / W;
  ctx.setTransform(scaleX, 0, 0, scaleX, 0, 0);
  G.buttons = [];
  drawScene();
  if (G.mode === 'title') {
    drawTitle();
  } else {
    drawHud();
    drawPowerMeter();
    drawTension();
    drawCaught();
    if (G.mode === 'dayend') drawDayEnd();
  }
  if (G.panel === 'shop') drawShop();
  if (G.panel === 'log') drawLog();
  if (G.panel === 'help') drawHelp();
  if (G.paused) {
    ctx.fillStyle = 'rgba(6,14,24,0.6)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 440, 340, 400, 210, 'rgba(13,28,44,0.96)');
    text(ctx, 'PAUSED', W / 2, 410, 44, '#ffd98a', 'center', 900);
    text(ctx, 'The fish wait. Press P to resume.', W / 2, 462, 19, '#bcd6e4', 'center', 600);
    button(W / 2 - 110, 492, 220, 44, 'Resume', () => { G.paused = false; }, { fill: '#c95f3a', size: 19 });
  }
}

// ---- screenshot staging: ?shot=fight|shop|log|title&seed=1 ----
// Real game states, arranged deterministically so the maker can photograph
// the cover, the shop and the log without playing a whole day first.
function stageShot(kind) {
  const seedCatches = [
    { sp: SPECIES[1], kg: 0.84, value: 24, hour: 7.2 },
    { sp: SPECIES[6], kg: 1.62, value: 118, hour: 8.1 },
    { sp: SPECIES[7], kg: 2.1, value: 204, hour: 11.4 },
    { sp: SPECIES[4], kg: 1.9, value: 88, hour: 15.7 },
    { sp: SPECIES[2], kg: 0.52, value: 12, hour: 16.9 },
  ];
  G.catches = seedCatches;
  G.totalValue = seedCatches.reduce((s, c) => s + c.value, 0);
  G.coins = 486;
  for (const c of seedCatches) {
    G.collection[c.sp.id] = { count: 2, bestKg: c.kg };
  }
  G.collection[SPECIES[0].id] = { count: 5, bestKg: 0.27 };
  G.collection[SPECIES[3].id] = { count: 3, bestKg: 1.8 };
  G.ownedBait = [true, true, true, false];
  G.bait = 2;
  G.ownedRod = [true, true, false];
  G.rod = 1;
  G.ownedLine = [true, true, false];
  G.line = 1;
  if (kind === 'title') {
    G.mode = 'title';
    G.hour = 6.6;
    G.catches = [];
    G.totalValue = 0;
  } else if (kind === 'fight') {
    G.mode = 'fight';
    G.hour = 18.6;
    G.spot = 2;
    G.fish = {
      sp: SPECIES[11], kg: 5.4, value: 612, trophy: false,
      dist: 430, startDist: 640, tension: 0.82, surge: 0, surgeWarn: 0,
      restT: 9, stamina: 0.7, leap: 0.62, y: WATER_Y + 130, wiggle: 2.4, fightT: 12,
    };
    G.holding = true;
    splash(fishX(), WATER_Y + 2, 26, 1.15);
    say('Hooked! Something strong is on — hold to reel, release when it runs!');
    G.messageT = 99;
  } else if (kind === 'shop') {
    G.mode = 'ready';
    G.hour = 17.4;
    G.panel = 'shop';
  } else if (kind === 'log') {
    G.mode = 'ready';
    G.hour = 12.3;
    G.panel = 'log';
  } else if (kind === 'caught') {
    G.mode = 'caught';
    G.hour = 19.1;
    G.lastCatch = { sp: SPECIES[10], kg: 2.86, value: 604, hour: 19.1, isNew: true, trophy: false };
    G.catches = [...seedCatches, G.lastCatch];
    G.totalValue += 604;
    G.collection[SPECIES[10].id] = { count: 1, bestKg: 2.86 };
  }
  G.time = 4.2;
}
const shot = params.get('shot');
if (shot) stageShot(shot);

// Exposed for local play-testing only; harmless in the shipped game.
window.__lanternTide = { G, pressAction, releaseAction, strike, buyOrSelect };

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  else { G.time += dt * 0.25; } // staged shots breathe slowly, state stays put
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
