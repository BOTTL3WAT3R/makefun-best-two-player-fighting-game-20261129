// Emberpit Duel — an original two-player fighting game.
// Two duelists fight on a stone bridge over a pit of embers. First to win
// two rounds takes the match. Pure canvas, no assets, no network.
'use strict';

const W = 960, H = 540;
const FLOOR = 452;                 // y of the bridge deck
const GRAV = 0.85;
const ROUND_TIME = 60;             // seconds on the round clock
const WINS_NEEDED = 2;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---------------------------------------------------------------- audio
let audio = null;
function beep(freq, dur, type, vol, slide) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur);
  } catch (e) { /* sound is decoration; never break the game */ }
}
const sfx = {
  swing: () => beep(300, 0.06, 'sawtooth', 0.02, -160),
  hit:   () => beep(140, 0.10, 'square', 0.07, -70),
  block: () => beep(520, 0.05, 'triangle', 0.05, -120),
  jump:  () => beep(240, 0.09, 'sine', 0.03, 180),
  ko:    () => { beep(392, 0.16, 'square', 0.07); setTimeout(() => beep(311, 0.16, 'square', 0.07), 130); setTimeout(() => beep(233, 0.34, 'square', 0.08), 260); },
  bell:  () => beep(880, 0.22, 'sine', 0.05, -40),
};

// ---------------------------------------------------------------- input
const keys = Object.create(null);
addEventListener('keydown', (e) => {
  if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  pressHandlers(e.code);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointerdown', () => { if (scene === 'title') startMatch(); });

const P1_KEYS = { left: 'KeyA', right: 'KeyD', jump: 'KeyW', block: 'KeyS', punch: 'KeyF', kick: 'KeyG', dash: 'KeyE' };
const P2_KEYS = { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', block: 'ArrowDown', punch: 'KeyK', kick: 'KeyL', dash: 'KeyJ' };

// ---------------------------------------------------------------- fighters
const MOVES = {
  punch: { range: 52, dmg: 6,  windup: 5, active: 4, recover: 9,  push: 3.2, lift: 0 },
  kick:  { range: 70, dmg: 10, windup: 9, active: 5, recover: 15, push: 5.0, lift: 0 },
  dash:  { range: 44, dmg: 8,  windup: 3, active: 6, recover: 13, push: 6.5, lift: 0 },
};

function makeFighter(x, face, palette, name, title) {
  return {
    x, y: FLOOR, vx: 0, vy: 0, face, palette, name, title,
    hp: 100, state: 'idle', stateT: 0, move: null, hasHit: false,
    wins: 0, flash: 0, crouch: false, dashVx: 0,
  };
}
const ember = { body: '#e8641e', trim: '#ffd23e', skin: '#f2c79b', dark: '#7a2d0d' };
const frost = { body: '#2e9fd8', trim: '#e8fbff', skin: '#f6d7b8', dark: '#14506e' };
let p1 = makeFighter(300, 1, ember, 'KAEL', 'the Emberwright');
let p2 = makeFighter(660, -1, frost, 'MIRA', 'the Frost Duelist');

// ---------------------------------------------------------------- match state
let scene = 'title';           // title | intro | fight | roundEnd | matchEnd
let sceneT = 0;
let round = 1;
let clock = ROUND_TIME;
let clockAcc = 0;
let banner = '';
let cpuP2 = false;
let sparks = [];
let shake = 0;
let embers = [];
for (let i = 0; i < 46; i++) embers.push({ x: Math.random() * W, y: 470 + Math.random() * 70, s: Math.random() * 2 + 0.6, v: Math.random() * 0.5 + 0.18, ph: Math.random() * 6.28 });

function resetPositions() {
  for (const [f, x, face] of [[p1, 300, 1], [p2, 660, -1]]) {
    f.x = x; f.y = FLOOR; f.vx = 0; f.vy = 0; f.face = face;
    f.hp = 100; f.state = 'idle'; f.stateT = 0; f.move = null; f.flash = 0;
  }
  sparks = [];
}
function startMatch() {
  p1.wins = 0; p2.wins = 0; round = 1;
  resetPositions();
  scene = 'intro'; sceneT = 0; banner = 'ROUND 1';
  sfx.bell();
}
function startRound() {
  resetPositions();
  clock = ROUND_TIME; clockAcc = 0;
  scene = 'intro'; sceneT = 0; banner = 'ROUND ' + round;
  sfx.bell();
}
function endRound(winner, why) {
  scene = 'roundEnd'; sceneT = 0;
  if (winner) {
    winner.wins++;
    banner = why === 'ko' ? 'K.O.!' : 'TIME!';
  } else banner = 'DRAW';
  if (why === 'ko') sfx.ko();
}
function pressHandlers(code) {
  if (scene === 'title' && (code === 'Enter' || code === 'Space')) startMatch();
  else if (scene === 'matchEnd' && (code === 'Enter' || code === 'KeyR')) { scene = 'title'; }
  else if (code === 'KeyC' && scene !== 'title') { cpuP2 = !cpuP2; }
}

// ---------------------------------------------------------------- combat
function startMove(f, name) {
  f.state = 'attack'; f.stateT = 0; f.move = MOVES[name]; f.moveName = name; f.hasHit = false;
  if (name === 'dash') { f.dashVx = f.face * 7.5; sfx.swing(); }
  else sfx.swing();
}
function attackReach(f) {
  const m = f.move;
  return { x1: f.face > 0 ? f.x + 16 : f.x - 16 - m.range, x2: f.face > 0 ? f.x + 16 + m.range : f.x - 16, top: f.y - 118, bot: f.y - 20 };
}
function bodyBox(f) { return { x1: f.x - 20, x2: f.x + 20, top: f.y - 124, bot: f.y }; }

function tryHit(att, def) {
  const m = att.move;
  const t = att.stateT;
  if (t < m.windup || t >= m.windup + m.active || att.hasHit) return;
  const a = attackReach(att), b = bodyBox(def);
  if (a.x2 < b.x1 || a.x1 > b.x2 || a.bot < b.top || a.top > b.bot) return;
  att.hasHit = true;
  const blocking = def.state === 'block' && def.y >= FLOOR;
  const dmg = blocking ? 1 : m.dmg;
  def.hp = Math.max(0, def.hp - dmg);
  def.flash = 6;
  const hx = att.face > 0 ? b.x1 : b.x2, hy = f_mid(def);
  for (let i = 0; i < (blocking ? 5 : 11); i++)
    sparks.push({ x: hx, y: hy, vx: (Math.random() - 0.5) * 5 + att.face * 2, vy: -Math.random() * 4, life: 16 + Math.random() * 10, col: blocking ? '#bfe9ff' : '#ffd23e' });
  if (blocking) { sfx.block(); def.vx = att.face * m.push * 0.5; }
  else {
    sfx.hit(); shake = Math.min(9, m.dmg * 0.8);
    def.state = 'hit'; def.stateT = 0; def.vx = att.face * m.push; def.vy = m.lift;
    if (def.hp <= 0) { def.state = 'ko'; def.stateT = 0; endRound(att, 'ko'); }
  }
}
function f_mid(f) { return f.y - 74; }

// simple CPU brain for player 2 when toggled on (also drives the title demo)
function cpuControl(f, foe) {
  const out = { left: false, right: false, jump: false, block: false, punch: false, kick: false, dash: false };
  const dist = foe.x - f.x, ad = Math.abs(dist);
  const toward = dist * f.face > 0;
  if (f.state === 'idle' || f.state === 'walk') {
    if (!toward || ad > 74) { out.left = dist < 0; out.right = dist > 0; }
    else if (ad < 60 && Math.random() < 0.10) out.punch = true;
    else if (ad >= 60 && ad < 84 && Math.random() < 0.06) out.kick = true;
    else if (ad > 190 && Math.random() < 0.02) out.dash = true;
    else if (Math.random() < 0.012) out.jump = true;
    if (foe.state === 'attack' && ad < 95 && Math.random() < 0.4) { out.block = true; out.left = out.right = false; }
  }
  return out;
}
function readHuman(map) {
  return {
    left: !!keys[map.left], right: !!keys[map.right], jump: !!keys[map.jump],
    block: !!keys[map.block], punch: !!keys[map.punch], kick: !!keys[map.kick], dash: !!keys[map.dash],
  };
}

function stepFighter(f, foe, ctl) {
  f.stateT++;
  if (f.flash > 0) f.flash--;
  const grounded = f.y >= FLOOR;
  if (f.state === 'ko') { f.vx *= 0.9; }
  else if (f.state === 'hit') {
    if (f.stateT > 13) f.state = 'idle';
  } else if (f.state === 'attack') {
    const m = f.move;
    if (f.moveName === 'dash' && f.stateT >= m.windup && f.stateT < m.windup + m.active) f.x += f.dashVx;
    tryHit(f, foe);
    if (f.stateT >= m.windup + m.active + m.recover) { f.state = 'idle'; f.move = null; }
  } else if (scene === 'fight') {
    // facing: always look at the opponent while grounded
    if (grounded) f.face = foe.x >= f.x ? 1 : -1;
    f.state = ctl.block && grounded ? 'block' : 'idle';
    f.crouch = f.state === 'block';
    let mv = 0;
    if (ctl.left) mv -= 1;
    if (ctl.right) mv += 1;
    if (f.state !== 'block') {
      f.vx = mv * 3.4;
      if (mv !== 0 && grounded) f.state = 'walk';
      if (ctl.jump && grounded) { f.vy = -14.5; sfx.jump(); }
      if (grounded && ctl.punch) startMove(f, 'punch');
      else if (grounded && ctl.kick) startMove(f, 'kick');
      else if (ctl.dash && grounded) startMove(f, 'dash');
    } else f.vx = 0;
  }
  // physics
  f.x += f.vx;
  if (f.state !== 'attack' && f.state !== 'hit') f.vx *= grounded ? 0.6 : 0.92;
  if (!grounded || f.vy < 0) { f.y += f.vy; f.vy += GRAV; }
  if (f.y >= FLOOR) { f.y = FLOOR; f.vy = 0; }
  f.x = Math.max(36, Math.min(W - 36, f.x));
  // push apart so the fighters never overlap
  const foeBox = bodyBox(foe);
  if (f.state !== 'ko' && foe.state !== 'ko' && Math.abs(f.x - foe.x) < 40 && Math.abs(f.y - foe.y) < 90) {
    f.x += (f.x < foe.x ? -1 : 1) * (40 - Math.abs(f.x - foe.x)) / 2;
  }
}

// ---------------------------------------------------------------- update
function update() {
  sceneT++;
  for (const e of embers) { e.y -= e.v; e.x += Math.sin(e.ph + sceneT * 0.02) * 0.3; if (e.y < 452) { e.y = 530 + Math.random() * 12; e.x = Math.random() * W; } }
  for (const s of sparks) { s.x += s.vx; s.y += s.vy; s.vy += 0.25; s.life--; }
  sparks = sparks.filter((s) => s.life > 0);
  if (shake > 0) shake *= 0.86;

  if (scene === 'title') {
    // attract mode: the two duelists spar on their own behind the title
    stepFighter(p1, p2, cpuControl(p1, p2));
    stepFighter(p2, p1, cpuControl(p2, p1));
    if (p1.hp <= 0 || p2.hp <= 0) resetPositions();
    return;
  }
  if (scene === 'intro') {
    if (sceneT === 62) banner = 'FIGHT!';
    if (sceneT > 96) { scene = 'fight'; sceneT = 0; banner = ''; }
    return;
  }
  if (scene === 'roundEnd') {
    stepFighter(p1, p2, {});
    stepFighter(p2, p1, {});
    if (sceneT > 170) {
      if (p1.wins >= WINS_NEEDED || p2.wins >= WINS_NEEDED) { scene = 'matchEnd'; sceneT = 0; }
      else { round++; startRound(); }
    }
    return;
  }
  if (scene !== 'fight') return;
  const c1 = readHuman(P1_KEYS);
  const c2 = cpuP2 ? cpuControl(p2, p1) : readHuman(P2_KEYS);
  stepFighter(p1, p2, c1);
  stepFighter(p2, p1, c2);
  clockAcc += 1 / 60;
  if (clockAcc >= 1) { clockAcc = 0; clock--; if (clock <= 0) { clock = 0; endRound(p1.hp === p2.hp ? null : (p1.hp > p2.hp ? p1 : p2), 'time'); } }
}

// ---------------------------------------------------------------- drawing
function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b0f2b'); g.addColorStop(0.55, '#33204a'); g.addColorStop(1, '#120a1c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // moon and far towers
  ctx.fillStyle = '#f7e8c9'; ctx.beginPath(); ctx.arc(798, 84, 34, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#241636';
  for (const [x, w, h] of [[40, 90, 210], [150, 60, 160], [700, 70, 180], [852, 84, 230]]) ctx.fillRect(x, FLOOR - h, w, h);
  ctx.fillStyle = '#ffd23e';
  for (const [x, y] of [[70, 300], [96, 336], [726, 318], [884, 268], [884, 330], [176, 330]]) ctx.fillRect(x, y, 7, 10);
  // ember pit glow
  const pit = ctx.createLinearGradient(0, FLOOR + 26, 0, H);
  pit.addColorStop(0, '#3a1408'); pit.addColorStop(0.4, '#8a2f08'); pit.addColorStop(1, '#ff7a1a');
  ctx.fillStyle = pit; ctx.fillRect(0, FLOOR + 26, W, H - FLOOR - 26);
  for (const e of embers) { ctx.fillStyle = 'rgba(255,180,60,.85)'; ctx.fillRect(e.x, e.y, e.s, e.s); }
  // the stone bridge both fighters stand on
  ctx.fillStyle = '#4b3a5e'; ctx.fillRect(0, FLOOR, W, 26);
  ctx.fillStyle = '#5d4a75'; ctx.fillRect(0, FLOOR, W, 6);
  ctx.fillStyle = '#33254a';
  for (let x = 26; x < W; x += 64) ctx.fillRect(x, FLOOR + 10, 3, 12);
}

function drawFighter(f) {
  const p = f.palette;
  const down = f.state === 'ko';
  ctx.save();
  ctx.translate(f.x, f.y);
  if (down) { ctx.rotate(f.face * 1.35); ctx.translate(0, -6); }
  const bob = (f.state === 'walk') ? Math.sin(f.stateT * 0.55) * 3 : (f.state === 'idle' ? Math.sin(performance.now() / 300 + f.x) * 1.6 : 0);
  const crouch = f.state === 'block' ? 7 : 0;
  ctx.translate(0, bob + crouch);
  if (f.flash > 0) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(f.flash * 2.4);
  const hipY = -52, shoulderY = -102 + crouch * 0.5, headY = shoulderY - 17;
  // legs
  ctx.strokeStyle = p.dark; ctx.lineWidth = 11; ctx.lineCap = 'round';
  const stride = f.state === 'walk' ? Math.sin(f.stateT * 0.55) * 12 : 8;
  ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(-stride, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(stride + 4, 0); ctx.stroke();
  // torso
  ctx.strokeStyle = p.body; ctx.lineWidth = 19;
  ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(f.face * 3, shoulderY); ctx.stroke();
  // belt / trim
  ctx.fillStyle = p.trim; ctx.fillRect(-10, hipY - 5, 20, 6);
  // head
  ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(f.face * 4, headY, 12, 0, 6.29); ctx.fill();
  ctx.fillStyle = p.body; ctx.beginPath(); ctx.arc(f.face * 4, headY - 4, 12, 3.4, 6.0); ctx.fill(); // headband cap
  ctx.fillStyle = p.trim; ctx.fillRect(f.face * 4 + (f.face > 0 ? 2 : -16), headY - 8, 14, 4);      // headband tail
  // arms
  ctx.strokeStyle = p.skin; ctx.lineWidth = 9;
  const atk = f.state === 'attack';
  const t = f.stateT;
  let fx = f.face * 15, fy = shoulderY + 16;   // front hand
  let bx = -f.face * 13, by = shoulderY + 20;  // back hand
  if (atk && f.moveName === 'punch') {
    const ext = t < f.move.windup ? t / f.move.windup : (t < f.move.windup + f.move.active ? 1 : Math.max(0, 1 - (t - f.move.windup - f.move.active) / f.move.recover));
    fx = f.face * (15 + 34 * ext); fy = shoulderY + 8;
  } else if (atk && f.moveName === 'dash') {
    fx = f.face * 34; fy = shoulderY + 22; bx = f.face * 20; by = shoulderY + 30;
  } else if (f.state === 'block') {
    fx = f.face * 11; fy = shoulderY + 12; bx = f.face * 7; by = shoulderY + 26;
  } else if (f.state === 'hit') {
    fx = -f.face * 16; fy = shoulderY - 2; bx = -f.face * 20; by = shoulderY + 14;
  }
  ctx.beginPath(); ctx.moveTo(f.face * 3, shoulderY + 4); ctx.lineTo(bx, by); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(f.face * 3, shoulderY + 4); ctx.lineTo(fx, fy); ctx.stroke();
  // kick leg
  if (atk && f.moveName === 'kick') {
    const m = f.move, ext = t < m.windup ? (t / m.windup) * 0.4 : (t < m.windup + m.active ? 1 : Math.max(0, 1 - (t - m.windup - m.active) / m.recover));
    ctx.strokeStyle = p.dark;
    ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(f.face * (16 + 46 * ext), hipY - 6 - 10 * ext); ctx.stroke();
  }
  // block shield shimmer
  if (f.state === 'block') {
    ctx.strokeStyle = 'rgba(160,225,255,.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(f.face * 20, -70, 34, -1.1, 1.1); ctx.stroke();
  }
  ctx.restore();
  // hit sparks live in world space
}

function drawSparks() {
  for (const s of sparks) { ctx.fillStyle = s.col; ctx.globalAlpha = Math.min(1, s.life / 12); ctx.fillRect(s.x - 2, s.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
}

function bar(x, y, w, frac, col, flip) {
  ctx.fillStyle = '#0d0812'; ctx.fillRect(x - 2, y - 2, w + 4, 20);
  ctx.fillStyle = '#3a2b4d'; ctx.fillRect(x, y, w, 16);
  const fw = Math.max(0, w * frac);
  ctx.fillStyle = col;
  if (flip) ctx.fillRect(x + (w - fw), y, fw, 16); else ctx.fillRect(x, y, fw, 16);
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  if (flip) ctx.fillRect(x + (w - fw), y, fw, 5); else ctx.fillRect(x, y, fw, 5);
}
function pips(f, x, flip) {
  for (let i = 0; i < WINS_NEEDED; i++) {
    ctx.beginPath();
    ctx.arc(x + (flip ? -i * 22 : i * 22), 66, 7, 0, 6.29);
    ctx.fillStyle = i < f.wins ? '#ffd23e' : '#3a2b4d';
    ctx.fill();
    ctx.strokeStyle = '#0d0812'; ctx.stroke();
  }
}
function drawHUD() {
  bar(28, 22, 392, p1.hp / 100, '#ff8b2a', false);
  bar(540, 22, 392, p2.hp / 100, '#39b6e8', true);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 17px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left'; ctx.fillText(p1.name + ' — ' + p1.title, 28, 60);
  ctx.textAlign = 'right'; ctx.fillText(p2.name + ' — ' + p2.title, 932, 60);
  pips(p1, 36, false); pips(p2, 924, true);
  // round clock
  ctx.fillStyle = '#0d0812'; ctx.fillRect(448, 14, 64, 46);
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2; ctx.strokeRect(448, 14, 64, 46);
  ctx.fillStyle = clock <= 10 && scene === 'fight' ? '#ff5c5c' : '#fff';
  ctx.font = 'bold 30px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(String(Math.max(0, clock)), 480, 49);
  ctx.font = 'bold 13px Trebuchet MS, sans-serif'; ctx.fillStyle = '#cdbfe0';
  ctx.fillText('ROUND ' + round, 480, 76);
  if (cpuP2) { ctx.textAlign = 'right'; ctx.fillStyle = '#8be0a4'; ctx.fillText('CPU', 932, 84); }
}
function centerText(txt, y, font, col) {
  ctx.font = font; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,5,16,.55)';
  const w = ctx.measureText(txt).width;
  ctx.fillRect(480 - w / 2 - 18, y - 34, w + 36, 52);
  ctx.fillStyle = col; ctx.fillText(txt, 480, y);
}

function draw() {
  ctx.save();
  if (shake > 0.4) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawBackground();
  drawFighter(p1);
  drawFighter(p2);
  drawSparks();
  ctx.restore();
  drawHUD();
  if (scene === 'title') {
    ctx.fillStyle = 'rgba(10,5,16,.45)'; ctx.fillRect(0, 120, W, 210);
    centerText('EMBERPIT DUEL', 196, 'bold 64px Trebuchet MS, sans-serif', '#ffb35c');
    centerText('Two duelists. One bridge. No mercy.', 240, '20px Trebuchet MS, sans-serif', '#efe6ff');
    centerText('Press ENTER or click to fight — best of three rounds', 282, 'bold 19px Trebuchet MS, sans-serif', '#ffd23e');
    centerText('P1: A/D move, W jump, S block, F punch, G kick, E dash      P2: arrows, K punch, L kick, J dash', 316, '15px Trebuchet MS, sans-serif', '#cdbfe0');
  } else if (scene === 'intro') {
    centerText(banner, 220, 'bold 58px Trebuchet MS, sans-serif', banner === 'FIGHT!' ? '#8be0a4' : '#fff');
  } else if (scene === 'roundEnd') {
    centerText(banner, 200, 'bold 72px Trebuchet MS, sans-serif', '#ffd23e');
    const w = p1.hp > p2.hp ? p1 : p2;
    centerText(p1.hp === p2.hp ? 'Nobody falls this time' : w.name + ' takes the round', 252, 'bold 24px Trebuchet MS, sans-serif', '#fff');
  } else if (scene === 'matchEnd') {
    ctx.fillStyle = 'rgba(10,5,16,.5)'; ctx.fillRect(0, 130, W, 180);
    const w = p1.wins > p2.wins ? p1 : p2;
    centerText(w.name + ' WINS THE MATCH!', 210, 'bold 46px Trebuchet MS, sans-serif', '#ffd23e');
    centerText(w.title + ' rules the Emberpit tonight', 254, '21px Trebuchet MS, sans-serif', '#efe6ff');
    centerText('Press ENTER or R for a rematch', 292, 'bold 18px Trebuchet MS, sans-serif', '#8be0a4');
  }
}

// ---------------------------------------------------------------- staged scenes for screenshots
// ?shot=start|play|end — deterministic stills of the game's own code, used
// by the maker to take the screenshots in screenshots/.
(function staged() {
  const q = new URLSearchParams(location.search);
  const shot = q.get('shot');
  if (!shot) return;
  if (shot === 'start') { scene = 'title'; return; }
  scene = 'fight'; clock = 43;
  p1.x = 388; p2.x = 486; p1.face = 1; p2.face = -1;
  p1.hp = 76; p2.hp = 58; p1.wins = 1; p2.wins = 0; round = 2;
  if (shot === 'play') {
    startMove(p1, 'punch'); p1.stateT = 6; p1.hasHit = true;
    p2.state = 'hit'; p2.stateT = 2; p2.flash = 5;
    for (let i = 0; i < 10; i++) sparks.push({ x: 462, y: 372, vx: (i - 5) * 0.9, vy: -i * 0.35, life: 20, col: '#ffd23e' });
  } else if (shot === 'end') {
    scene = 'roundEnd'; banner = 'K.O.!';
    p2.hp = 0; p2.state = 'ko'; p2.x = 560;
    p1.hp = 41; p1.x = 356; p1.wins = 2;
  }
})();

// ---------------------------------------------------------------- loop
function frame() {
  update();
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
