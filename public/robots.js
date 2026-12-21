'use strict';
// ============================================================================
//  ROBOTS — behaviour, workers, speech, chatter, commands
// ============================================================================
const ACTIVITY_LABEL = {
  arcade: 'Playing arcade games', tv: 'Gaming on the big TV', pingpong: 'Playing ping pong', foosball: 'Playing foosball', pool: 'Shooting pool',
  stretch: 'Stretching after the work', darts: 'Throwing darts', drink: 'Sipping oil at the bar', coffee: 'Brewing coffee', fridge: 'Raiding the fridge', eat: 'Having a snack',
  read: 'Reading a book', browse: 'Browsing the library', nap: 'Napping (sleep mode)', charge: 'Recharging batteries', tinker: 'Tinkering at the workbench',
  whiteboard: 'Doodling on the whiteboard', talk: 'Chatting in the meeting room', chill: 'Chilling on a beanbag', water: 'Gossiping at the water cooler',
  window: 'Gazing out the window', print: 'Collecting printouts', fish: 'Watching the fish', dance: 'Dancing to the jukebox', inspect: 'Checking the servers',
  vending: 'Buying a snack', wash: 'Washing up', microwave: 'Heating up lunch', lounge: 'Lounging on the couch', oil: 'Topping up oil', wander: 'Strolling around',
  standby: 'Standing by where you sent it', report: 'Reporting back', visit: 'Visiting a friend',
};
const QUICK = new Set(['print', 'vending', 'wash', 'microwave', 'fridge', 'coffee', 'oil']);
const CARRY = { coffee: 'mug', fridge: 'mug', vending: 'snack', oil: 'oilcan' };
const FIXED_FACING = new Set(['arcade', 'pingpong', 'foosball', 'pool', 'darts', 'tinker', 'whiteboard', 'charge', 'browse', 'fish', 'inspect', 'print', 'coffee', 'wash', 'microwave', 'fridge', 'vending', 'oil', 'window']);
const QUIRKS = {
  hum: { glyph: ['♪', '♫'], pause: 0 }, ponder: { glyph: ['hmm…', '?'], pause: 1.6 }, stretch: { glyph: ['stretch!'], pause: 1 }, look: { glyph: ['👀'], pause: 1.2, look: true },
  yawn: { glyph: ['*yawn*'], pause: 0.8 }, polish: { glyph: ['✨'], pause: 1 }, snack: { glyph: ['nom'], pause: 0, carry: 'snack' }, airguitar: { glyph: ['🎸'], pause: 1.2 },
  meditate: { glyph: ['☯'], pause: 2.2 }, check: { glyph: ['✓ ✓'], pause: 0.6 }, chalk: { glyph: ['*chalk*'], pause: 0.8 }, read: { glyph: ['📖'], pause: 0 },
  dance: { glyph: ['♪', '💃'], pause: 0, spin: true }, joke: { say: true, pause: 0 },
};

function hslHex(h, s, l) {
  s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
const now = () => performance.now() / 1000;

// ---------- pathfinding (BFS on the tile grid) ----------
function findPath(sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const W = MW, prev = new Int32Array(MW * MH).fill(-1), start = sy * W + sx, goal = ty * W + tx;
  const q = [start]; prev[start] = start;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi]; if (c === goal) break;
    const cx = c % W, cy = (c / W) | 0;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = dirs[(d + (qi & 3)) & 3]; const nx = cx + dx, ny = cy + dy; const n = ny * W + nx;
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || prev[n] !== -1) continue;
      if (!walkable(nx, ny) && n !== goal) continue;
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] === -1) return null;
  const path = []; for (let c = goal; c !== start; c = prev[c]) path.push([c % W, (c / W) | 0]);
  return path.reverse();
}

// ---------- particles ----------
const particles = [];
function emit(p) { particles.push(Object.assign({ vx: 0, vy: 0, life: 1, age: 0, kind: 'px', color: '#fff', size: 1 }, p)); }
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.grav) p.vy += p.grav * dt; if (p.age >= p.life) particles.splice(i, 1); }
}

// ---------- scheduling + chat log ----------
const scheduled = [];
function later(delay, fn) { scheduled.push({ at: now() + delay, fn }); }
function runScheduled(t) { for (let i = scheduled.length - 1; i >= 0; i--) if (scheduled[i].at <= t) { const f = scheduled[i].fn; scheduled.splice(i, 1); try { f(t); } catch (e) { console.error(e); } } }
const chatLog = []; // newest last
function logChat(from, to, text, kind) {
  chatLog.push({ ts: Date.now(), from: from.name, fromHue: from.hue, worker: from.isWorker, to: to ? (to === 'user' ? 'you' : to.name) : null, text, kind });
  if (chatLog.length > 80) chatLog.shift();
}

// ---------- desks / pods ----------
function laptopFree(d) { return !d.occupant && !d.spot.occupant; }
function nearestLaptop(anchor) {
  let best = null, bd = Infinity;
  for (const d of laptops) {
    if (!laptopFree(d)) continue;
    const dist = Math.hypot(d.ax - anchor.ax, d.ay - anchor.ay) + (d.room === anchor.room ? 0 : 25);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}
const teamOf = (r) => (r.isWorker ? r.parentId : r.id);
// a free desk in a pod for this robot's team (claims an empty pod if needed), or null
function podDeskFor(robot, parent) {
  const key = teamOf(robot);
  let desk = null;
  // 1. workers try to sit next to their manager first
  if (parent && parent.desk && parent.desk.pod) desk = parent.desk.pod.desks.find((d) => !d.occupant) || null;
  // 2. the session's own pod
  if (!desk) for (const pod of pods) if (pod.project === key) { desk = pod.desks.find((d) => !d.occupant); if (desk) break; }
  // 3. claim an empty pod (TEST preview robots never do)
  if (!desk && !robot.sess.isTest) { const pod = pods.find((p) => !p.desks.some((d) => d.occupant)); if (pod) { pod.project = key; pod.label = robot.sess.project; pod.hue = robot.hue; desk = pod.desks[0]; } }
  return desk;
}
function assignDesk(robot) {
  const key = teamOf(robot); // one pod per Claude session: the session's robot + its workers
  const all = typeof robots !== 'undefined' ? [...robots.values()] : [];
  const parent = robot.parentId ? all.find((r) => r.id === robot.parentId) : null;
  if (robot.desk && robot.desk.occupant === robot) {
    if (!robot.desk.laptop) return robot.desk;
    // on a laptop: trade up to a real desk as soon as a pod has room (e.g. the annex just opened)
    const better = podDeskFor(robot, parent);
    if (!better) return robot.desk;
    releaseDesk(robot); better.occupant = robot; robot.desk = better; return better;
  }
  let desk = podDeskFor(robot, parent);
  // 4. no pod free: grab a portable laptop, near the team if they're already somewhere
  if (!desk) {
    const mate = (parent && parent.desk) || all.find((r) => r !== robot && teamOf(r) === key && r.desk)?.desk;
    if (mate) desk = nearestLaptop(mate);
    else { const free = laptops.filter(laptopFree); desk = free.length ? pick(free) : null; }
  }
  if (!desk) desk = desks.find((d) => !d.occupant) || null; // last resort
  if (desk) { desk.occupant = robot; if (desk.spot) desk.spot.occupant = robot; }
  robot.desk = desk; return desk;
}
// new desks appeared: robots working from laptops pack up and move to a proper desk
function relocateFromLaptops(t) {
  for (const r of robots.values()) {
    if (!r.desk || !r.desk.laptop || r.desk.occupant !== r || !r.wantDesk || r.leaveNow) continue;
    if (r.mode !== 'desk' || !(r.state === 'walk' || r.state === 'work')) continue; // mid-slide or spawning: picks it up next time
    const seated = r.state === 'work', old = r.desk;
    if (!assignDesk(r) || r.desk.laptop) continue; // nothing better after all
    if (Math.random() < 0.7) r.say(pick(['Ooh, a real desk!', 'Moving to the annex!', 'New desk, who dis?', 'Finally, a proper chair.']), t, { kind: 'self' });
    const d = r.desk, go = () => r.walkTo(d.ax, d.ay, () => r.slideTo(d.seatX, d.seatY, () => r.sitAtDesk(now())), true);
    if (seated) { r.sitting = false; r.activity = null; r.slideTo(old.ax * TS + 8, old.ay * TS + 12, go); } else go();
  }
}
function releaseDesk(robot) {
  const d = robot.desk; if (!d) return;
  if (d.occupant === robot) d.occupant = null;
  if (d.spot && d.spot.occupant === robot) d.spot.occupant = null;
  d.screen = 'off'; robot.desk = null;
  if (!d.laptop && robot.sess) d.lastUser = { name: robot.name, hue: robot.hue, worker: robot.isWorker, task: robot.isWorker ? (robot.sess.title || robot.sess.detail || '') : (robot.sess.name || robot.sess.title || robot.sess.project || ''), at: Date.now() }; // hover the empty desk: who was here
  if (d.pod && !d.pod.desks.some((x) => x.occupant)) { d.pod.project = null; d.pod.label = null; }
}

function toolScreen(tool, status) {
  if (status === 'waiting') return 'wait';
  if (!tool) return 'think';
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'code';
  if (/^(Bash|BashOutput|KillShell|Monitor)$/.test(tool)) return 'term';
  if (/^(Read|Grep|Glob|LS|NotebookRead)$/.test(tool)) return 'read';
  if (/^(WebFetch|WebSearch)$/.test(tool) || /^mcp__/.test(tool)) return 'web';
  if (/^(Task|Agent|SendMessage)$/.test(tool)) return 'agent';
  if (tool === 'TodoWrite') return 'todo';
  if (tool === '_writing') return 'chat';
  if (tool === '_thinking') return 'think';
  return 'code';
}
const TOOL_ICON = { code: '✎', term: '>_', read: '👁', web: '🌐', agent: '🤖', todo: '☑', think: '💭', chat: '💬', wait: '?' };

// ============================================================================
let lastSpawnAt = 0; // when the last robot stepped out of the lift (s, performance clock), to queue simultaneous arrivals
function isLunch() { const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return m >= 720 && m < 810; } // 12:00–13:30 local
class Robot {
  constructor(sess, t) {
    this.id = sess.id; this.sess = sess; this.isWorker = !!sess.isWorker; this.parentId = sess.parentId || null;
    const h = hash(sess.id);
    this.char = makeCharacter(sess.id); this.name = this.char.name;
    this.hue = hash(sess.projectKey || sess.project) % 360;
    this.variant = { eyes: ['dual', 'dual', 'visor', 'mono'][(h >>> 6) % 4], antenna: ['single', 'dual', 'dish'][(h >>> 9) % 3], loco: ['legs', 'legs', 'hover', 'ball'][(h >>> 12) % 4], head: ['round', 'round', 'box', 'dome'][(h >>> 20) % 4] };
    // each robot gets its own paint job: its own hue, one of 8 finishes, and an accent that matches or contrasts
    // (the project colour stays on pod signs and the panel)
    const ph = (h >>> 3) % 360, ah = (ph + [0, 35, 150, 180, 210, 300][(h >>> 24) % 6]) % 360;
    const finish = ['white', 'pastel', 'pastel', 'graphite', 'bold', 'metal', 'cream', 'twotone'][(h >>> 14) % 8];
    const dark = finish === 'graphite';
    const shell = {
      white: hslHex(ph, 16, 93), pastel: hslHex(ph, 58, 80), graphite: hslHex(ph, 14, 28), bold: hslHex(ph, 64, 60),
      metal: hslHex(ph, 9, 74), cream: hslHex(35 + (ph % 25), 50, 87), twotone: hslHex(ph, 46, 68),
    }[finish];
    this.pal = {
      shell, accent: hslHex(ah, 84, dark ? 62 : finish === 'bold' ? 42 : 54),
      eye: ['#7ff0ff', '#9dffcb', '#ffe27a', '#ff9ad5', '#b9c8ff', '#ffb36b', '#c3ff6b', '#ffffff'][(h >>> 18) % 8],
      visor: dark ? '#05070c' : '#0d111c',
    };
    this.pal.shellHi = dark ? shade(shell, 0.35) : finish === 'white' || finish === 'cream' ? '#ffffff' : shade(shell, 0.42);
    this.pal.shellLo = shade(shell, dark ? -0.3 : -0.18);
    this.pal.joint = dark ? '#15181f' : finish === 'bold' ? shade(shell, -0.55) : '#3a4152';
    this.pal.accentHi = shade(this.pal.accent, 0.45);
    this.pal.body = shell;
    this.hatColor = ['#ffc93c', '#ff8f3c', '#3cc8ff', '#8cff6b', '#ff6bd5'][hash(sess.agentType || sess.id) % 5];
    // spawn at the elevator
    this.x = elevator.x + 24; this.y = 3 * TS + 8; this.alpha = 0; this.face = 'down';
    // several robots arriving at once (a lead handing out sub-agents) step out of the lift one at a time, ~0.7 s apart
    const nowS = performance.now() / 1000; lastSpawnAt = Math.min(Math.max(lastSpawnAt + 0.7, nowS), nowS + 6); this.spawnWait = lastSpawnAt - nowS; // at most 6 s in the queue
    this.state = 'spawn'; this.timer = 1.0; elevator.openUntil = performance.now() + 1800 + this.spawnWait * 1000;
    this.path = []; this.spot = null; this.desk = null; this.activity = null; this.item = null; this.sitting = false;
    this.moving = false; this.walkT = 0; this.bubble = null; this.doneUntil = 0; this.carry = null; this.carryUntil = 0;
    this.drones = []; this.speedMul = this.char.speed; this.lastKind = null; this.gone = false; this.dead = false; this.leaving = false;
    this.speech = null; this.conv = null; this.chatCooldown = t + rnd(6, 14); this.nextMono = t + rnd(20, 50); this.nextQuirk = t + rnd(5, 14);
    this.pauseUntil = 0; this.shakeUntil = 0; this.cmdTarget = null; this.reportText = null; this.reporting = false; this.greeted = new Map();
    assignDesk(this);
  }

  get status() { return this.gone ? 'gone' : this.sess.status; }
  get leaveNow() { return this.gone || this.leaving; }
  get wantDesk() { if (this.leaveNow) return false; const s = this.status; return this.isWorker ? s !== 'done' : (s === 'working' || s === 'waiting'); }
  get busy() { return this.isWorker || this.wantDesk || this.state === 'work' || this.leaveNow; }
  tile() { return [Math.floor(this.x / TS), Math.floor(this.y / TS)]; }
  dist(o) { return Math.hypot(this.x - o.x, this.y - o.y); }

  say(text, t, opts = {}) {
    if (!text) return;
    this.speech = { text, start: t, until: t + Math.min(9, 2.6 + text.length * 0.055), to: opts.to || null, kind: opts.kind || 'chat' };
    const to = opts.to === 'user' ? 'user' : (opts.to ? robots.get(opts.to) : null);
    logChat(this, to, text, opts.kind || 'chat');
  }
  faceToward(o) { const dx = o.x - this.x, dy = o.y - this.y; this.face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); }

  setSession(sess, t) {
    const prev = this.sess.status, wasDozy = this.longIdle; this.sess = sess; // wasDozy: idle for over an hour before this update
    if (prev !== sess.status && sess.status === 'waiting' && this.alpha >= 1) glanceAt(this, t); // a real question/permission for you: robots on break nearby look over
    if (prev !== sess.status && !this.isWorker) {
      if ((prev === 'working' || prev === 'waiting') && sess.status === 'idle') {
        const tough = (sess.mood && sess.mood.turnFails) >= 3; // this turn fought back before it finished
        this.bubble = { text: tough ? '✓ done (phew)' : '✓ done', color: '#7dff9a', until: t + 4 }; this.doneUntil = t + 3;
        emit({ kind: 'glyph', ch: '✓', x: this.x, y: this.y - 42, vy: -10, life: 1.5, color: '#7dff9a' });
        feel(this, tough ? 'phew' : 'cheer', t);
        this.afterTurn = Math.random() < 0.6 ? (tough ? 'tough' : 'done') : null; // stretch and grab a drink when it gets up
        if (tough) later(0.6, (tt) => this.say(pick(['Phew… that was a tough one.', 'Done. Finally. I need oil.', 'That bug put up a fight. Fixed!', 'Whew — got there in the end.']), tt, { kind: 'self' }));
        else if (Math.random() < 0.6) later(0.6, (tt) => this.say(lineFor(this, 'done', { other: randomOtherName(this) }), tt, { kind: 'self' }));
      } else if (prev === 'idle' && sess.status === 'working') {
        emit({ kind: 'glyph', ch: '!', x: this.x, y: this.y - 42, vy: -14, life: 1.2, color: '#ffd84a', size: 1.4 });
        if (wasDozy) { // a real turn after a long quiet stretch: wake up, stretch, head in
          this.stretchUntil = t + 1.4; this.shakeUntil = t + 0.3;
          const am = new Date().getHours() < 11;
          later(0.4, (tt) => this.say(pick(['*yawn* …oh! We’re on!', 'Huh? Oh — back to work!', 'Five more minutes… okay, I’m up!', am ? 'Good morning, office! ☕' : 'Rebooting… ready!']), tt, { kind: 'self' }));
        }
      }
    }
  }

  // ---- high level decisions ----
  decide(t) {
    this.activity = null; this.item = null; this.sitting = false; this.cmdTarget = null;
    if (this.leaveNow && this.gone && !this.isWorker && !this.saidBye) this.sayBye(t);
    if (this.leaveNow) { this.mode = 'leave'; this.walkTo(elevator.tx, 3, () => { this.state = 'despawn'; this.timer = 0.8; elevator.openUntil = performance.now() + 1500; this.face = 'up'; }); return; }
    if (this.wantDesk) {
      const d = assignDesk(this);
      if (d) { this.mode = 'desk'; this.walkTo(d.ax, d.ay, () => this.slideTo(d.seatX, d.seatY, () => this.sitAtDesk(t)), true); return; }
    }
    this.mode = 'leisure';
    // a turn just finished: stretch, then go for a drink (oil after a tough one)
    if (this.afterTurn && !this.isWorker) {
      const kind = this.afterTurn; this.afterTurn = null;
      this.state = 'act'; this.activity = 'stretch'; this.timer = 1.3; this.actT = 0; this.nextFx = 99; this.face = 'down'; this.stretchUntil = t + 1.3;
      this.breakDrink = kind; return;
    }
    // chatty robots sometimes go and visit a friend instead
    if (!this.breakDrink && !this.isWorker && Math.random() < this.char.chat * 0.35) {
      const friends = [...robots.values()].filter((r) => r !== this && !r.isWorker && r.mode === 'leisure' && r.state === 'act' && !r.conv && r.alpha >= 1 && r.activity !== 'nap' && r.activity !== 'report');
      if (friends.length) { this.visit(pick(friends)); return; }
    }
    let s = this.breakDrink ? this.drinkSpot(this.breakDrink) : null;
    if (s && Math.random() < 0.5) this.say(pick(s.kind === 'oil' ? ['I need oil after that one.', 'Oil. Now.'] : ['☕ Coffee time.', 'Break time!', 'Earned a drink, I think.']), t, { kind: 'self' });
    this.breakDrink = null;
    if (!s) s = this.chooseSpot();
    if (s && s.kind === 'pingpong' && !ppPartnerFor(this, s, now())) s = null; // table tennis needs two: nobody free to play
    if (!s) { this.wander(); return; }
    s.occupant = this; this.spot = s;
    this.walkTo(s.ax, s.ay, () => this.slideTo(s.px, s.py, () => this.startActivity(s, now())));
  }

  drinkSpot(kind) {
    const pref = kind === 'tough' ? ['oil', 'drink', 'coffee'] : ['coffee', 'water', 'vending', 'drink'];
    for (const k of pref) { const free = spots.filter((p) => p.kind === k && !p.occupant); if (free.length) return pick(free); }
    return null;
  }

  // session idle for over an hour (no real turn since): the robot winds down instead of roaming like it's mid-day
  get longIdle() { if (this.isWorker || this.status !== 'idle') return false; const end = Math.max(this.doneAt || 0, (this.sess.recap || {}).turnEndedTs || 0); return end > 0 && Date.now() - end > 3600e3; }
  chooseSpot() {
    const sleepy = this.longIdle;
    if (!sleepy && Math.random() < 0.08) return null;
    const likes = this.char.likes;
    const free = spots.filter((s) => !s.occupant && s.kind !== this.lastKind);
    if (!free.length) return null;
    const lowBattery = Math.random() < 0.12;
    // social robots like being near friends
    const others = [...robots.values()].filter((r) => r !== this && r.mode === 'leisure');
    const night = skyColors().night; // late at night (your clock) breaks get quieter: recharge, nap, read
    const lunch = isLunch(); // 12:00–13:30 your clock: breaks drift to the pantry
    let total = 0; const w = free.map((s) => {
      let v = s.weight; if (likes.includes(s.kind)) v *= 4; if (lowBattery && s.kind === 'charge') v *= 6; if (QUICK.has(s.kind)) v *= 0.6;
      if (sleepy) { if (s.kind === 'charge' || s.kind === 'nap') v *= 12; else if (s.kind === 'lounge') v *= 3; else v *= 0.1; }
      if (night) { if (s.kind === 'charge' || s.kind === 'nap') v *= 4; else if (s.kind === 'lounge' || s.kind === 'read') v *= 1.6; else if (/^(dance|arcade|pingpong|foosball|darts)$/.test(s.kind)) v *= 0.4; }
      if (lunch) { if (s.kind === 'eat') v *= 5; else if (s.kind === 'microwave') v *= 3; else if (s.kind === 'fridge' || s.kind === 'vending') v *= 2; else if (/^(arcade|pingpong|foosball|darts|pool)$/.test(s.kind)) v *= 0.6; }
      if (this.char.chat > 0.6 && others.some((o) => o.spot && Math.hypot(o.spot.px - s.px, o.spot.py - s.py) < 50)) v *= 2.5;
      total += v; return v;
    });
    let r = Math.random() * total; for (let i = 0; i < free.length; i++) { r -= w[i]; if (r <= 0) return free[i]; }
    return free[free.length - 1];
  }

  wander() {
    for (let i = 0; i < 30; i++) {
      const x = 1 + ((Math.random() * (MW - 2)) | 0), y = 3 + ((Math.random() * (MH - 4)) | 0);
      const t = at(x, y); if (!t || t.solid || t.door) continue;
      if (spots.some((s) => s.ax === x && s.ay === y)) continue;
      this.activity = 'wander';
      this.walkTo(x, y, () => { this.state = 'act'; this.activity = 'wander'; this.timer = rnd(2, 5); this.actT = 0; this.nextFx = 99; this.face = pick(['down', 'left', 'right']); });
      return;
    }
    this.state = 'act'; this.timer = 2; this.activity = 'wander'; this.actT = 0; this.nextFx = 99;
  }

  walkTo(tx, ty, onArrive, hurry = false) {
    const [cx, cy] = this.tile();
    let sx = cx, sy = cy;
    if (!walkable(sx, sy)) {
      const n = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1]].map(([a, b]) => [cx + a, cy + b]).find(([a, b]) => walkable(a, b)); if (n) [sx, sy] = n;
    }
    const p = findPath(sx, sy, tx, ty);
    this.path = p ? [[sx, sy], ...p] : [[tx, ty]];
    this.onArrive = onArrive; this.hurry = hurry; this.state = 'walk';
  }
  slideTo(px, py, done) { this.slide = { x: px, y: py, done }; this.state = 'slide'; }

  startActivity(s, t) {
    this.state = 'act'; this.activity = s.kind; this.item = s.item; this.sitting = s.sit; this.face = s.face; this.lastKind = s.kind;
    if (s.kind === 'eat' && isLunch() && Math.random() < 0.3) later(1.5, (tt) => { if (this.activity === 'eat' && !(this.speech && this.speech.until > tt)) this.say(pick(['Lunch break! 🥪', 'Mmm, leftovers.', 'Anyone tried the new soup?', 'Refuelling…']), tt, { kind: 'self' }); });
    if (s.kind === 'tv' && upgrades.cinema && Math.random() < 0.3) later(2, (tt) => { if (this.activity === 'tv' && !(this.speech && this.speech.until > tt)) this.say(pick(['Surround sound! 🔊', 'This screen is amazing.', 'Movie night, every night.', 'Turn it up!']), tt, { kind: 'self' }); });
    if (s.kind === 'coffee' && upgrades.espresso && Math.random() < 0.35) later(1.2, (tt) => { if (this.activity === 'coffee' && !(this.speech && this.speech.until > tt)) this.say(pick(['Ooh, real espresso ☕', 'Best upgrade ever.', 'Double shot, please!', 'Smells like productivity.']), tt, { kind: 'self' }); });
    let d = rnd(12, 26);
    if (QUICK.has(s.kind)) d = rnd(5, 9);
    if (s.kind === 'charge') d = rnd(20, 40); if (s.kind === 'nap') d = rnd(20, 45); if (s.kind === 'tv' || s.kind === 'pool') d = rnd(18, 35);
    if (this.char.likes.includes(s.kind)) d *= 1.4;
    const sleepy = this.longIdle; if (sleepy && (s.kind === 'charge' || s.kind === 'nap' || s.kind === 'lounge')) d *= 3; // dozes for minutes, not seconds
    this.timer = d; this.actT = 0; this.nextFx = 0.5;
    if (s.kind === 'lounge') this.loungeMode = sleepy ? 'nap' : pick(['talk', 'nap', 'look']);
    if (s.kind === 'pingpong') {
      const o = ppOther(s).occupant;
      if (o && o.state === 'act' && o.activity === 'pingpong') { const g = rnd(18, 32); this.timer = o.timer = g; emit({ kind: 'glyph', ch: '🏓', x: (ppL.px + ppR.px) / 2, y: ppL.py - 30, vy: -8, life: 1.4, color: '#ffffff' }); } // both here: game on, same length
      else if (!o && !ppPartnerFor(this, s, t)) { this.say(pick(['Nobody to play with…', 'Ping pong for one? Nah.']), t, { kind: 'self' }); this.timer = 2.5; }
      else this.timer = 40; // wait for the partner to walk over
      this.ppAlone = 0;
    }
  }

  // already in the office when the page opened: start where it really is (at its desk if working) instead of walking in
  placeNow(t) {
    if (this.isWorker && this.status === 'done') return; // it'll walk in to report
    this.alpha = 1; this.spawnWait = 0; // already in the office when the page opens: no lift queue
    if (this.wantDesk && this.desk) { this.mode = 'desk'; this.x = this.desk.seatX; this.y = this.desk.seatY; this.sitAtDesk(t); return; }
    this.mode = 'leisure';
    let sp = this.chooseSpot(); if (sp && sp.kind === 'pingpong') sp = null; // ping pong needs a partner walking over
    if (sp) { sp.occupant = this; this.spot = sp; this.x = sp.px; this.y = sp.py; this.startActivity(sp, t); this.timer *= rnd(0.3, 1); return; }
    const [x, y] = [elevator.tx + 2 + ((hash(this.id) % 5)), 5]; this.x = x * TS + 8; this.y = y * TS + 12; this.state = 'idle';
  }

  sitAtDesk(t) { this.state = 'work'; this.sitting = true; this.face = this.desk?.face || 'up'; this.activity = 'work'; }

  leaveSpot(then) {
    const s = this.spot; this.spot = null;
    if (s) {
      if (s.occupant === this) s.occupant = null;
      if (CARRY[s.kind]) { this.carry = CARRY[s.kind]; this.carryUntil = now() + 30; }
      this.sitting = false; this.activity = null; this.item = null;
      this.slideTo(s.ax * TS + 8, s.ay * TS + 12, then);
    } else then();
  }
  standFromDesk(then) {
    this.sitting = false; this.activity = null; if (this.desk) this.desk.screen = 'idle';
    const d = this.desk; if (d) this.slideTo(d.ax * TS + 8, d.ay * TS + 12, then); else then();
  }

  // walkable tiles at these offsets around robot o that nobody else stands on or is walking to (o included), so robots never pile onto one spot
  tilesBeside(o, offs) {
    const [px, py] = o.tile(), taken = new Set();
    for (const r of robots.values()) if (r !== this && !r.gone) { taken.add(r.tile().join()); const end = r.state === 'walk' && r.path && r.path[r.path.length - 1]; if (end) taken.add(end.join()); }
    return offs.map(([a, b]) => [px + a, py + b]).filter(([a, b]) => walkable(a, b) && !taken.has(a + ',' + b));
  }
  visit(friend) {
    const cands = this.tilesBeside(friend, [[0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1], [0, -1], [0, 2], [2, 0], [-2, 0]]).filter(([a, b]) => !spots.some((s) => s.ax === a && s.ay === b && s.occupant));
    if (!cands.length) { this.wander(); return; }
    const [tx, ty] = cands[0]; this.visiting = friend;
    this.walkTo(tx, ty, () => {
      const t = now(); this.state = 'act'; this.activity = 'visit'; this.timer = rnd(6, 10); this.actT = 0; this.nextFx = 99; this.faceToward(friend); this.visiting = null;
      if (!friend.dead && friend.mode === 'leisure' && friend.state === 'act' && !friend.conv && !friend.busy && !this.conv) startConversation(this, friend, t);
      else this.say(lineFor(this, 'idle', { other: friend.name, a: this.name }), t, { kind: 'self' });
    });
  }

  // ---- the session ended: say goodbye on the way out; a colleague nearby waves back ----
  sayBye(t) {
    this.saidBye = true;
    this.say(pick(['That’s a wrap — bye! 👋', 'Clocking out. See you!', 'Session’s done, heading home.', 'Logging off. Bye all! 👋', 'Shutting down for today. Later!']), t, { kind: 'self' });
    emit({ kind: 'glyph', ch: '👋', x: this.x + 8, y: this.y - 44, vy: -10, life: 1.6, color: '#ffffff' });
    const mate = [...robots.values()].filter((r) => r !== this && !r.dead && !r.gone && r.alpha >= 1 && !r.busy && !r.conv && Math.hypot(r.x - this.x, r.y - this.y) < 140)
      .sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y))[0];
    if (mate) later(1.6, (tt) => { if (mate.dead || mate.busy) return; if (!mate.sitting) mate.faceToward(this); mate.say(pick(['Bye {a}! 👋', 'See ya, {a}!', 'Night, {a}!', 'Good work today, {a}.']).replace('{a}', this.name), tt, { to: this.id, kind: 'chat' }); });
  }

  // ---- worker: walk to the manager and report back, then leave ----
  goReport(t) {
    this.mode = 'report';
    const p = robots.get(this.parentId);
    if (!p || p.dead || p.alpha < 1) { this.leaving = true; this.decide(t); return; }
    const [px, py] = p.tile(), offs = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [0, 2], [2, 0], [-2, 0], [1, 2], [-1, 2], [2, 1], [-2, 1]];
    const [tx, ty] = this.tilesBeside(p, offs)[0] || offs.map(([a, b]) => [px + a, py + b]).find(([a, b]) => walkable(a, b)) || [px, py];
    this.walkTo(tx, ty, () => {
      const tt = now(); this.state = 'act'; this.activity = 'report'; this.timer = 6.5; this.actT = 0; this.nextFx = 99; this.faceToward(p);
      if (!p.sitting && !p.busy) p.faceToward(this);
      this.say(this.reportText ? `Done: ${this.reportText}` : lineFor(this, 'done', { other: p.name }), tt, { to: p.id, kind: 'report' });
      this.reportSaid = true;
      later(2.4, (t2) => { if (!p.dead) p.say(pick(['Thanks, {b}!', 'Great work, {b}! 🙌', 'Perfect — thank you {b}.', 'Nice one, {b}!']).replace('{b}', this.name), t2, { to: this.id, kind: 'report' }); });
    }, true);
  }

  // ---- user command: walk here ----
  command(tx, ty, t) {
    if (this.busy) {
      this.shakeUntil = t + 0.5;
      this.say(this.isWorker ? 'I’m on an assignment!' : lineFor(this, 'busy'), t, { kind: 'busy' });
      return 'busy';
    }
    const tile = at(tx, ty);
    let spot = spots.find((s) => (!s.occupant || s.occupant === this) && ((s.ax === tx && s.ay === ty) || (Math.floor(s.px / TS) === tx && Math.floor((s.py - 2) / TS) === ty)));
    if (!spot && (!tile || tile.solid)) {
      let bd = 1e9;
      for (const s of spots) if (!s.occupant || s.occupant === this) { const d = Math.hypot(s.px / TS - (tx + 0.5), (s.py - 6) / TS - (ty + 0.5)); if (d < 1.9 && d < bd) { bd = d; spot = s; } }
      if (!spot) return 'blocked';
    }
    const go = () => {
      this.mode = 'leisure'; this.conv = null;
      if (spot) {
        spot.occupant = this; this.spot = spot; this.cmdTarget = { x: spot.px, y: spot.py };
        this.walkTo(spot.ax, spot.ay, () => this.slideTo(spot.px, spot.py, () => { this.startActivity(spot, now()); this.timer = rnd(35, 60); this.cmdTarget = null; }));
      } else {
        this.cmdTarget = { x: tx * TS + 8, y: ty * TS + 12 };
        this.walkTo(tx, ty, () => { this.state = 'act'; this.activity = 'standby'; this.timer = rnd(30, 45); this.actT = 0; this.nextFx = 99; this.face = 'down'; this.cmdTarget = null; });
      }
    };
    if (this.spot && (this.state === 'act' || this.state === 'slide')) this.leaveSpot(go);
    else { if (this.spot && this.spot.occupant === this) this.spot.occupant = null; this.spot = null; if (this.state === 'act' || this.state === 'idle' || this.state === 'walk' || this.state === 'spawn') go(); else this.leaveSpot(go); }
    this.say(lineFor(this, 'move'), t, { kind: 'move' });
    return spot ? 'spot' : 'ok';
  }

  // ---- per-frame update ----
  update(dt, t) {
    const S = this.state;
    this.moving = false;
    if (this.bubble && t > this.bubble.until) this.bubble = null;
    if (this.speech && t > this.speech.until) this.speech = null;
    if (this.carry && t > this.carryUntil) this.carry = null;
    if (this.conv && t > this.conv.until) this.conv = null;
    if (this.state === 'spawn' && this.spawnWait > 0) { this.spawnWait -= dt; return; } // still in the lift, queued behind the others
    this.alpha = Math.min(1, this.alpha + dt * 2);

    // worker finished → report to manager
    if (this.isWorker && this.status === 'done' && !this.reporting && !this.leaveNow) {
      this.reporting = true;
      if (this.state === 'work' || (this.state === 'slide' && this.mode === 'desk')) this.standFromDesk(() => this.goReport(now()));
      else this.goReport(t);
      return;
    }
    // interruptions: leisure → desk (new prompt) or leaving the office
    const leisure = this.mode === 'leisure' && (S === 'walk' || S === 'act' || (S === 'slide' && this.spot));
    if ((this.wantDesk || this.leaveNow) && leisure) {
      this.conv = null; this.cmdTarget = null;
      if (S === 'walk') { if (this.spot && this.spot.occupant === this) this.spot.occupant = null; this.spot = null; this.decide(t); }
      else if (this.spot) this.leaveSpot(() => this.decide(t));
      else this.decide(t);
      if (this.wantDesk) this.bubble = { text: '! on it', color: '#ffd84a', until: t + 2 };
      return;
    }
    if (this.mode === 'desk' && S === 'walk' && !this.wantDesk && t > this.doneUntil && !this.isWorker) { this.decide(t); return; }
    if (this.gone && this.mode === 'report' && S !== 'despawn') { this.leaving = true; }

    switch (S) {
      case 'spawn': this.timer -= dt; if (this.timer <= 0) this.walkTo(30, 5, () => this.decide(t)); break;
      case 'despawn': this.alpha = Math.max(0, this.alpha - dt * 3); this.timer -= dt; this.y -= dt * 6; if (this.timer <= 0) this.dead = true; break;
      case 'walk': this.stepWalk(dt, t); break;
      case 'slide': {
        const s = this.slide; const dx = s.x - this.x, dy = s.y - this.y, d = Math.hypot(dx, dy); const sp = 45 * dt;
        if (d <= sp) { this.x = s.x; this.y = s.y; this.state = 'idle'; s.done(); }
        else { this.x += dx / d * sp; this.y += dy / d * sp; this.moving = true; this.walkT += dt; if (Math.abs(dx) > Math.abs(dy)) this.face = dx > 0 ? 'right' : 'left'; else this.face = dy > 0 ? 'down' : 'up'; }
        break;
      }
      case 'act': this.updateActivity(dt, t); break;
      case 'work': this.updateWork(dt, t); break;
      case 'idle': this.decide(t); break;
    }
    // personality quirks while strolling
    if (t > this.nextQuirk && this.mode === 'leisure' && this.state === 'walk' && !this.hurry) {
      this.nextQuirk = t + rnd(10, 25);
      const q = QUIRKS[this.char.arch.quirk];
      if (q) {
        if (q.say && Math.random() < this.char.chat) this.say(lineFor(this, 'idle', { other: randomOtherName(this) }), t, { kind: 'self' });
        if (q.glyph) emit({ kind: 'glyph', ch: pick(q.glyph), x: this.x + 6, y: this.y - 40, vy: -10, life: 1.6, color: '#ffffff' });
        if (q.pause) this.pauseUntil = t + q.pause;
        if (q.carry) { this.carry = q.carry; this.carryUntil = t + 12; }
        this.quirkSpin = q.spin ? t + 0.8 : 0; this.quirkLook = q.look ? t + q.pause : 0;
      }
    }
  }

  stepWalk(dt, t) {
    if (t < this.pauseUntil) {
      if (this.quirkLook && t < this.quirkLook) this.face = Math.floor(t * 2.5) % 2 ? 'left' : 'right';
      return;
    }
    if (this.quirkSpin && t < this.quirkSpin) { this.face = ['down', 'right', 'up', 'left'][Math.floor(t * 10) % 4]; }
    if (!this.path.length) { const cb = this.onArrive; this.onArrive = null; this.state = 'idle'; if (cb) cb(); return; }
    const [tx, ty] = this.path[0]; const gx = tx * TS + 8, gy = ty * TS + 12;
    const dx = gx - this.x, dy = gy - this.y, d = Math.hypot(dx, dy);
    const sp = (this.hurry ? 95 : 58) * this.speedMul * dt;
    this.moving = true; this.walkT += dt * (this.hurry ? 1.6 : 1) * (this.char.arch.walk === 'shuffle' ? 0.7 : 1);
    if ((this.dustT = (this.dustT || 0) - dt) <= 0) { this.dustT = this.hurry ? 0.16 : 0.32; const lc = evoOf(this).loco; if (lc === 'float') emit({ kind: 'px', x: this.x + rnd(-3, 3), y: this.y - 8, vx: -dx / Math.max(d, 1) * 8, vy: -4, life: 0.6, color: pick([this.pal.accent, '#ffffff', '#8ff6ff']) }); else if (lc === 'hover') emit({ kind: 'px', x: this.x + rnd(-2, 2), y: this.y - 2, vx: -dx / Math.max(d, 1) * 10, vy: 2, life: 0.35, color: pick([this.pal.accent, '#ffffff']) }); else emit({ kind: 'dust', x: this.x + rnd(-3, 3), y: this.y - 1, vx: -dx / Math.max(d, 1) * 6, vy: -3, life: 0.5 }); }
    if (d <= sp) { this.x = gx; this.y = gy; this.path.shift(); }
    else { this.x += dx / d * sp; this.y += dy / d * sp; }
    if (d > 0.5 && !(this.quirkSpin && t < this.quirkSpin)) { if (Math.abs(dx) > Math.abs(dy)) this.face = dx > 0 ? 'right' : 'left'; else this.face = dy > 0 ? 'down' : 'up'; }
  }

  updateWork(dt, t) {
    const d = this.desk; const st = this.status;
    if (this.wantDesk) {
      if (d) d.screen = toolScreen(this.sess.tool, st);
      this.face = st === 'waiting' ? (Math.floor(t * 1.5) % 2 ? 'left' : 'right') : (d?.face || 'up');
      return;
    }
    if (d) d.screen = t < this.doneUntil ? 'done' : 'idle';
    this.face = d?.face || 'up';
    // laptops are hot seats: give it back when wandering off
    if (t > this.doneUntil && !this.isWorker) { this.mode = 'leisure'; this.standFromDesk(() => { if (this.desk && this.desk.laptop) releaseDesk(this); this.decide(t); }); }
  }

  updateActivity(dt, t) {
    this.timer -= dt; this.actT += dt; this.nextFx -= dt;
    const k = this.activity;
    if (k === 'pingpong' && this.spot) { // the game ends when the other player walks off (or never turns up)
      const o = ppOther(this.spot).occupant, playing = o && o.state === 'act' && o.activity === 'pingpong';
      this.ppAlone = o ? 0 : (this.ppAlone || 0) + dt;
      if ((this.ppAlone > 1.5 || (!playing && this.actT > 25)) && this.timer > 1) { this.timer = 1; if (this.actT > 4) this.say(pick(['Good game!', 'GG!', 'Rematch later?']), t, { kind: 'self' }); }
    }
    if (this.conv && this.conv.partner && !this.sitting && !FIXED_FACING.has(k)) this.faceToward(this.conv.partner);
    if (this.nextFx <= 0) {
      this.nextFx = 1;
      const hx = this.x, hy = this.y - (this.sitting ? 33 : 38);
      switch (k) {
        case 'nap': emit({ kind: 'glyph', ch: 'z', x: hx + 4, y: hy, vx: 6, vy: -10, life: 2, color: '#c9d6ff' }); this.nextFx = 1.3; break;
        case 'lounge': if (this.loungeMode === 'nap') emit({ kind: 'glyph', ch: 'z', x: hx + 4, y: hy, vx: 6, vy: -10, life: 2, color: '#c9d6ff' }); this.nextFx = 1.6; break;
        case 'dance': case 'tv': case 'arcade': if (Math.random() < 0.6) emit({ kind: 'glyph', ch: k === 'dance' ? pick(['♪', '♫']) : pick(['!', '★', 'GG']), x: hx + rnd(-6, 6), y: hy, vy: -12, life: 1.4, color: k === 'dance' ? `hsl(${(t * 90) % 360},90%,70%)` : '#ffd84a' }); this.nextFx = 1.2; break;
        case 'charge': for (let i = 0; i < 3; i++) emit({ x: hx + rnd(-6, 6), y: this.y - rnd(4, 30), vy: -rnd(8, 20), life: 0.6, color: '#ffd84a' }); this.nextFx = 0.3; break;
        case 'tinker': for (let i = 0; i < 6; i++) emit({ x: this.x + rnd(-3, 3), y: this.y - 26, vx: rnd(-30, 30), vy: rnd(-40, -5), grav: 120, life: 0.5, color: pick(['#ffd84a', '#fff2b0', '#ff9f43']) }); this.nextFx = rnd(0.3, 1.2); break;
        case 'darts': {
          if (dartboard.darts.length > 7) dartboard.darts.length = 0;
          const a = Math.random() * 6.28, r = Math.random() * 8; dartboard.darts.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)]); this.throwT = t; this.nextFx = 2.2;
          if (r < 2) { emit({ kind: 'glyph', ch: 'BULLSEYE!', x: dartboard.cx, y: dartboard.cy - 22, vy: -8, life: 1.5, color: '#ff5ea8' }); }
          break;
        }
        case 'whiteboard': {
          const bx = (this.spot ? this.spot.ax - whiteboard.tx : 2) * TS; const cols = ['#2a5bd7', '#c0392b', '#1e8449', '#2b303f'];
          for (let i = 0; i < 4; i++) whiteboard.strokes.push([Math.max(1, Math.min(whiteboard.w - 4, bx + rnd(-6, 26))), rnd(3, 22), rnd(1, 6), 1, cols[(hash(this.id) + i) % 4]]);
          if (whiteboard.strokes.length > 160) whiteboard.strokes.splice(0, 40); this.nextFx = 0.5; break;
        }
        case 'read': case 'browse': if (Math.random() < 0.25) emit({ kind: 'glyph', ch: pick(['hmm', '!', '?']), x: hx, y: hy, vy: -6, life: 1.4, color: '#fff' }); this.nextFx = 3; break;
        default: this.nextFx = 99; break;
      }
    }
    if (this.timer <= 0) {
      if (this.conv && this.conv.until > t) { this.timer = 1; return; } // don’t walk off mid-conversation
      if (k === 'report') { this.leaving = true; this.decide(t); return; }
      if (k === 'wander' || k === 'standby' || k === 'visit') { this.state = 'idle'; return; }
      this.leaveSpot(() => this.decide(t));
    }
  }

  canChat(t) {
    return !this.isWorker && !this.wantDesk && !this.leaveNow && this.alpha >= 1 && !this.conv && t > this.chatCooldown &&
      !(this.speech && this.speech.until > t) && (this.state === 'act' || this.state === 'walk') && this.mode === 'leisure' &&
      this.activity !== 'nap' && !(this.activity === 'lounge' && this.loungeMode === 'nap');
  }
}

function randomOtherName(r) { const o = [...robots.values()].filter((x) => x !== r); return o.length ? pick(o).name : 'the intern'; }

// ---------- robot-to-robot chatter ----------
let nextChatter = 0;
function startConversation(a, b, t) {
  // placeholders: {a}=speaker {b}=listener {pa}=speaker's project {pb}=listener's project {other}=someone else
  const other = [...robots.values()].filter((x) => x !== a && x !== b); const otherName = other.length ? pick(other).name : 'the intern';
  const ctx = (sp, ls) => ({ a: sp.name, b: ls.name, pa: sp.sess.project, pb: ls.sess.project, other: otherName });
  let script;
  if (Math.random() < 0.55) {
    const lines = pick(CONVERSATIONS);
    script = lines.map((txt, i) => { const sp = i % 2 ? b : a, ls = i % 2 ? a : b; return { sp, ls, text: fill(txt, ctx(sp, ls)) }; });
  } else {
    script = [
      { sp: a, ls: b, text: Math.random() < 0.5 ? lineFor(a, 'greet', ctx(a, b)) : lineFor(a, 'idle', ctx(a, b)) },
      { sp: b, ls: a, text: lineFor(b, 'reply', ctx(b, a)) },
    ];
    if (Math.random() < 0.6) script.push({ sp: a, ls: b, text: lineFor(a, 'reply', ctx(a, b)) });
  }
  const gap = 2.7, dur = script.length * gap + 1.2;
  a.conv = { partner: b, until: t + dur }; b.conv = { partner: a, until: t + dur };
  for (const r of [a, b]) { r.chatCooldown = t + dur + rnd(15, 35); if (r.state === 'act') r.timer = Math.max(r.timer, dur + 1); if (r.state === 'walk') r.pauseUntil = t + dur; }
  script.forEach((ln, i) => later(i * gap, (tt) => { if (ln.sp.busy || ln.sp.dead || ln.ls.dead) return; ln.sp.say(ln.text, tt, { to: ln.ls.id, kind: 'chat' }); }));
}
function updateChatter(list, t) {
  if (t < nextChatter) return; nextChatter = t + 1.2;
  const free = list.filter((r) => r.canChat(t));
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
    const a = free[i], b = free[j]; if (a.conv || b.conv) continue;
    const d = a.dist(b);
    if (a.state === 'walk' && b.state === 'walk' && d < 30) { // passing in the hallway → quick hello
      if (t - (a.greeted.get(b.id) || -1e9) < 120) continue;
      a.greeted.set(b.id, t); b.greeted.set(a.id, t);
      a.say(lineFor(a, 'greet', { b: b.name, a: a.name }), t, { to: b.id, kind: 'chat' });
      later(1.4, (tt) => { if (!b.busy) b.say(pick(['Hey!', 'Hi ' + a.name + '!', '👋', 'Yo!', lineFor(b, 'reply')]), tt, { to: a.id, kind: 'chat' }); });
      a.chatCooldown = b.chatCooldown = t + 20; continue;
    }
    const sameRoom = at(...a.tile())?.room && at(...a.tile())?.room === at(...b.tile())?.room;
    if ((d < 64 || (sameRoom && d < 120)) && a.state === 'act' && b.state === 'act' && Math.random() < ((a.char.chat + b.char.chat) / 2) * 0.4) startConversation(a, b, t);
  }
  for (const r of free) if (!r.conv && t > r.nextMono && r.state === 'act') {
    r.nextMono = t + rnd(30, 70);
    if (Math.random() < r.char.chat * 0.5) r.say(lineFor(r, 'idle', { other: randomOtherName(r), a: r.name }), t, { kind: 'self' });
  }
}

// keep shared props (TV on, pool active, fridge open…) in sync with who is doing what
// ---------- table tennis: always two players ----------
const ppOther = (s) => (s === ppL ? ppR : ppL);
// make sure someone will play on the other side; if the side is free, invite an idle robot over
function ppPartnerFor(asker, s, t) {
  const side = ppOther(s);
  if (side.occupant && side.occupant !== asker) return true;
  const free = [...robots.values()].filter((r) => r !== asker && !r.busy && !r.dead && r.alpha >= 1 && r.mode === 'leisure' && !r.conv && !r.visiting &&
    (r.state === 'act' || r.state === 'walk' || r.state === 'idle') && !/^(pingpong|nap|report|charge)$/.test(r.activity || ''));
  if (!free.length) return false;
  free.sort((a, b) => (b.char.likes.includes('pingpong') - a.char.likes.includes('pingpong')) || (Math.hypot(a.x - asker.x, a.y - asker.y) - Math.hypot(b.x - asker.x, b.y - asker.y)));
  const mate = free[0];
  side.occupant = mate; // hold the other side for them
  asker.say(`@${mate.name} ping pong? 🏓`, t, { to: mate.id, kind: 'chat' });
  later(1.4, (tt) => {
    if (mate.dead || mate.busy || side.occupant !== mate) { if (side.occupant === mate) side.occupant = null; return; }
    mate.say(pick(['You’re on!', 'Ooh, rematch!', 'Prepare to lose!', 'Loser buys the oil!', lineFor(mate, 'ack')]), tt, { to: asker.id, kind: 'chat' });
    const go = () => { mate.mode = 'leisure'; mate.conv = null; mate.cmdTarget = null; mate.spot = side; side.occupant = mate;
      mate.walkTo(side.ax, side.ay, () => mate.slideTo(side.px, side.py, () => mate.startActivity(side, now()))); };
    if (mate.spot && mate.spot !== side && (mate.state === 'act' || mate.state === 'slide')) mate.leaveSpot(go);
    else { if (mate.spot && mate.spot !== side && mate.spot.occupant === mate) mate.spot.occupant = null; mate.spot = null; go(); }
  });
  return true;
}

function syncProps(robots) {
  const acting = (kind) => robots.filter((r) => r.state === 'act' && r.activity === kind);
  tv.on = acting('tv').length > 0;
  pool.active = acting('pool').length > 0;
  jukebox.on = acting('dance').length > 0;
  pantry.fridgeOpen = acting('fridge').length > 0;
  pantry.coffee = acting('coffee').length; pantry.microwave = acting('microwave').length;
  printer.busy = acting('print').length;
  for (const a of arcades) a.busy = robots.some((r) => r.state === 'act' && r.spot && r.spot.obj === a);
  pingpong.players = [ppL.occupant && ppL.occupant.state === 'act' ? ppL.occupant : null, ppR.occupant && ppR.occupant.state === 'act' ? ppR.occupant : null];
}

// ============================================================================
//  ROBOT SPRITE — chibi 16-bit RPG style, ~36 units tall, smooth sub-pixel motion
// ============================================================================
// ---------- emotions: reactions to real results from the session (see moodOnResult in server.js) ----------
const MOOD = {
  oops:     { secs: 2.6, face: 'frown',   glyph: '?!', color: '#ffb347', shake: 0.5, chance: 0.55, lines: ['Huh. That failed.', 'Oops.', 'That’s… not right.', 'Error? Rude.', 'Hmm, red text.'] },
  stuck:    { secs: 7,   face: 'worried', glyph: '💧', color: '#7ec8ff', chance: 0.9, lines: ['Ugh, still failing…', 'Why won’t this work?!', 'Okay… think. Think.', 'This bug is fighting back.', 'Third time’s the charm?'] },
  eureka:   { secs: 3.2, face: 'happy',   glyph: '💡', color: '#ffd84a', hop: 7, chance: 1, lines: ['Got it!!', 'YES! Fixed it!', 'Finally! There it is.', 'Aha! That was it.', 'Cracked it! 🎉'] },
  relief:   { secs: 1.6, face: 'happy',   chance: 0.3, lines: ['Phew.', 'There we go.', 'Better.'] },
  sad:      { secs: 4.5, face: 'sad',     glyph: '…', color: '#9fb4ff', chance: 0.85, lines: ['Okay, no problem.', 'Fair enough…', 'Back to the drawing board.', 'Noted. Trying another way.'] },
  startled: { secs: 1.8, face: 'alert',   glyph: '!?', color: '#ff7a59', shake: 0.4, chance: 0.7, lines: ['Whoa — stopping!', 'Oh! Okay, halting.', 'Hands off the keyboard!'] },
  cheer:    { secs: 2,   face: 'happy',   hop: 4 },
  phew:     { secs: 3.5, face: 'happy' },
};
function feel(r, mood, t) {
  const m = MOOD[mood]; if (!m) return;
  r.emote = { kind: mood, t0: t, until: t + m.secs };
  if (m.shake) r.shakeUntil = t + m.shake;
  if (m.glyph) emit({ kind: 'glyph', ch: m.glyph, x: r.x + 7, y: r.y - 46, vy: -9, life: 1.6, color: m.color, size: 1.25 });
  if (mood === 'eureka') for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2; emit({ kind: 'px', x: r.x, y: r.y - 34, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 20, grav: 60, life: 0.8, color: pick(['#ffd84a', '#fff3b0', '#ffffff']) }); }
  if (m.lines && Math.random() < m.chance && !(r.speech && r.speech.until > t && r.speech.kind !== 'self')) later(0.35, (tt) => r.say(pick(m.lines), tt, { kind: 'self' }));
  if (mood === 'eureka') cheerOn(r, t);
}
// a real fix after a failing streak: teammates and robots sitting nearby glance over and cheer (up to 3)
function cheerOn(r, t) {
  const team = teamOf(r), near = [];
  for (const o of robots.values()) {
    if (o === r || o.gone || o.alpha < 1 || o.conv || robotExpression(o, t) === 'sleep' || emoteOf(o, t)) continue;
    const d = Math.hypot(o.x - r.x, o.y - r.y), mate = teamOf(o) === team;
    if (mate || d < 100) near.push({ o, k: (mate ? 0 : 1000) + d });
  }
  near.sort((a, b) => a.k - b.k).slice(0, 3).forEach(({ o }, i) => later(0.9 + i * 0.45 + Math.random() * 0.3, (tt) => {
    if (o.gone || o.conv) return;
    if (!o.sitting && o.state !== 'walk') o.face = Math.abs(r.x - o.x) > Math.abs(r.y - o.y) ? (r.x < o.x ? 'left' : 'right') : (r.y < o.y ? 'up' : 'down');
    feel(o, 'cheer', tt); emit({ kind: 'glyph', ch: pick(['👏', '🎉', '🙌']), x: o.x + 7, y: o.y - 44, vy: -9, life: 1.4, color: '#ffd84a', size: 1.1 });
    if (i === 0 && !(o.speech && o.speech.until > tt)) o.say(pick([`Nice one, ${r.name}!`, 'Woo! 🎉', 'Told you you’d get it!', 'Way to go!', 'Ha, finally!']), tt, { to: r.id, kind: 'self' });
  }));
}
// someone just got stuck waiting on the user: up to 3 robots on break within ~7 tiles turn to look for a couple of seconds, then go back to what they were doing
function glanceAt(r, t) {
  const near = [];
  for (const o of robots.values()) {
    if (o === r || o.gone || o.alpha < 1 || o.conv || o.busy || o.state !== 'act' || robotExpression(o, t) === 'sleep') continue;
    const d = Math.hypot(o.x - r.x, o.y - r.y); if (d < 110) near.push({ o, d });
  }
  near.sort((a, b) => a.d - b.d).slice(0, 3).forEach(({ o }, i) => later(0.5 + i * 0.35 + Math.random() * 0.3, (tt) => {
    if (o.gone || o.conv || o.state !== 'act') return;
    const was = o.face, act = o.activity; o.faceToward(r);
    emit({ kind: 'glyph', ch: '👀', x: o.x + 7, y: o.y - 44, vy: -6, life: 1.3, color: '#ffffff', size: 1 });
    if (i === 0 && Math.random() < 0.5 && !(o.speech && o.speech.until > tt)) o.say(pick([`${r.name} needs the boss.`, 'Uh-oh, a question.', 'Someone ping the human!', `Hang in there, ${r.name}.`]), tt, { kind: 'self' });
    later(2.2, () => { if (o.state === 'act' && o.activity === act && !o.conv) o.face = was; });
  }));
}
const emoteOf = (r, t) => (r.emote && t < r.emote.until ? r.emote.kind : null);
const isStuck = (r) => !!(r.sess && r.sess.mood && r.sess.mood.stuck && r.status === 'working');

function robotExpression(r, t) {
  const act = r.state === 'act' ? r.activity : null;
  if (act === 'nap' || (act === 'lounge' && r.loungeMode === 'nap')) return 'sleep';
  const em = emoteOf(r, t); if (em) return MOOD[em].face;
  if (r.state === 'work' && isStuck(r)) return (t + (hash(r.id) % 50) / 10) % 5 < 0.12 ? 'blink' : 'worried';
  if (r.state === 'work' && r.status === 'waiting') return 'alert';
  if (r.state === 'work' && r.status === 'working') return (t + (hash(r.id) % 50) / 10) % 5 < 0.12 ? 'blink' : 'focus';
  if (t < (r.shakeUntil || 0)) return 'alert';
  if (r.speech && r.speech.until > t && r.speech.kind !== 'busy') return Math.floor(t * 6) % 2 ? 'talk' : 'normal';
  if (r.bubble && r.bubble.text.startsWith('✓')) return 'happy';
  if (/^(dance|arcade|tv|pingpong|foosball|pool|darts|chill|talk|water|eat|visit)$/.test(act || '') && Math.floor(t / 3 + hash(r.id)) % 2) return 'happy';
  if ((t + (hash(r.id) % 100) / 25) % 4 < 0.13) return 'blink';
  return 'normal';
}

// walk cycle: returns {bob, legL, legR, arm, sway} — continuous values, so motion is smooth
function gait(r, t) {
  if (!r.moving) return { bob: 0, legL: 0, legR: 0, arm: 0, sway: 0 };
  // wheels and hover/float don't take steps: no bounce, no arm swing, a slight lean into the move
  const loco = evoOf(r).loco;
  if (loco === 'hover' || loco === 'float') return { bob: 0, legL: 0, legR: 0, arm: 0, sway: 0, lean: 1, glide: true };
  if (loco === 'ball') return { bob: Math.abs(Math.sin(r.walkT * Math.PI * 8)) * 0.25, legL: 0, legR: 0, arm: 0, sway: 0, lean: 1, glide: true }; // tiny rumble from rolling
  const w = r.char ? r.char.arch.walk : 'normal';
  const ph = r.walkT * Math.PI * 4, s = Math.sin(ph), a = Math.abs(s);
  const amp = { bouncy: 2.4, strut: 1.4, groove: 1.3, dash: 1, shuffle: 0.4, slow: 0.7, precise: 0.8, glide: 0 }[w] ?? 1;
  const leg = w === 'shuffle' ? 0.7 : 1.6;
  return { bob: a * amp, legL: Math.max(0, s) * leg, legR: Math.max(0, -s) * leg, arm: s * (w === 'strut' ? 2.2 : 1.5), sway: w === 'groove' ? Math.sin(ph / 2) * 0.8 : 0, lean: w === 'dash' ? 1 : 0 };
}

function drawEyes(g, P, V, kind, cx, ey, side, dir) {
  const ec = kind === 'sleep' ? '#56628a' : kind === 'alert' ? '#ffb347' : P.eye;
  const eye = (x, i) => {
    const brow = (ys) => { for (let k = 0; k < 4; k++) R(g, x - 1 + k, ys[i ? 3 - k : k], 1, 1, ec); }; // 4-px brow, mirrored for the right eye
    switch (kind) {
      case 'frown': R(g, x, ey + 1, 2, 2, ec); brow([ey - 2, ey - 2, ey - 1, ey - 1]); break;               // brows slant in: annoyed
      case 'worried': R(g, x, ey, 2, 3, ec); R(g, x, ey, 1, 1, '#ffffff'); brow([ey - 1, ey - 1, ey - 2, ey - 3]); break; // brows up in the middle
      case 'sad': R(g, x, ey + 2, 2, 1, ec); R(g, x - 1 + (i ? 3 : 0), ey + 1, 1, 1, ec); brow([ey, ey - 1, ey - 1, ey - 2]); break;
      case 'blink': R(g, x, ey + 2, 2, 1, ec); break;
      case 'sleep': R(g, x, ey + 2, 2, 1, ec); break;
      case 'happy': R(g, x, ey + 1, 2, 1, ec); R(g, x - 1, ey + 2, 1, 1, ec); R(g, x + 2, ey + 2, 1, 1, ec); break;
      case 'focus': R(g, x, ey + 1, 2, 2, ec); break;
      case 'alert': R(g, x - 1, ey, 3, 3, ec); R(g, x - 1, ey, 1, 1, '#fff'); break;
      default: g.globalAlpha *= 0.3; R(g, x - 1, ey - 1, 4, 5, ec); g.globalAlpha /= 0.3; R(g, x, ey, 2, 3, ec); R(g, x, ey, 1, 1, '#ffffff');
    }
  };
  if (side) { eye(dir > 0 ? cx + 1 : cx - 3, dir > 0 ? 1 : 0); return; }
  if (V.eyes === 'visor' && (kind === 'normal' || kind === 'focus' || kind === 'talk')) { g.globalAlpha *= 0.3; R(g, cx - 6, ey - 1, 12, 5, ec); g.globalAlpha /= 0.3; R(g, cx - 5, ey, 10, 3, ec); R(g, cx - 5 + Math.floor((performance.now() / 120) % 9), ey, 1, 3, '#ffffff'); return; }
  if (V.eyes === 'mono' && (kind === 'normal' || kind === 'focus' || kind === 'talk')) { g.globalAlpha *= 0.3; ELL(g, cx, ey + 1.5, 4, 4, ec); g.globalAlpha /= 0.3; ELL(g, cx, ey + 1.5, 3, 3, ec); R(g, cx - 1, ey, 1, 1, '#fff'); R(g, cx, ey + 1, 1, 1, P.visor); return; }
  eye(cx - 5, 0); eye(cx + 3, 1);
}
// sweat drop while stuck, a little rain cloud when it first gets stuck, a tear when told no
function drawEmoteFx(g, r, t, cx, hy, side) {
  const em = emoteOf(r, t), stuck = em === 'stuck' || isStuck(r) || em === 'phew';
  if (stuck) { const k = (t * 1.3 + hash(r.id)) % 1; g.globalAlpha *= 1 - k * 0.6; R(g, cx + 10, hy + 1 + k * 5, 2, 3, '#7ec8ff'); R(g, cx + 10, hy + 1 + k * 5, 1, 1, '#ffffff'); R(g, cx + 10.5, hy + k * 5, 1, 1, '#7ec8ff'); g.globalAlpha /= 1 - k * 0.6; }
  if (em === 'stuck') {
    const y = hy - 13 + Math.sin(t * 2) * 0.6; RR(g, cx - 7, y, 14, 5, 2, '#8a93ad'); RR(g, cx - 4, y - 2, 7, 4, 2, '#a3abc2'); R(g, cx - 5, y + 4, 10, 1, '#6f7891');
    for (let i = 0; i < 3; i++) { const k = (t * 2.2 + i * 0.37) % 1; R(g, cx - 4 + i * 4, y + 6 + k * 6, 1, 2, '#7ec8ff'); }
  }
  if (em === 'sad' && !side) { const k = Math.min(1, (t - r.emote.t0) / 2.5); R(g, cx - 4, hy + 9 + k * 4, 1, 2, '#7ec8ff'); }
}

// ---------- levels (earned by real work, see levels.js): gear + level-up show ----------
const lvOf = (r) => (r.sess && r.sess.level && r.sess.level.level) || 0;
// the body evolves with the level: rookie box-bot → its own model → jet boots → hover → floating at 10
const STAGES = ['', 'Rookie', 'Rookie', 'Standard', 'Standard', 'Pro', 'Pro', 'Elite', 'Elite', 'Hover', 'Ascended'];
function evoOf(r) {
  const V = r.variant, L = lvOf(r);
  if (!L) return V; // level not known yet: the robot's own model
  if (L <= 2) return { ...V, head: 'box', loco: 'legs', antenna: 'single', eyes: 'dual', stage: 1 };
  if (L <= 4) return { ...V, loco: V.loco === 'hover' ? 'legs' : V.loco, stage: 2 };
  if (L <= 6) return { ...V, stage: 3 };
  if (L <= 8) return { ...V, loco: 'jet', stage: 4 };
  if (L === 9) return { ...V, loco: 'hover', stage: 5 };
  return { ...V, loco: 'float', head: 'dome', eyes: 'visor', stage: 6 };
}
const liftOf = (V, r, t) => (V.loco === 'hover' ? 3 + Math.sin(t * 3 + hash(r.id)) : V.loco === 'float' ? 7 + Math.sin(t * 1.6 + hash(r.id)) * 1.5 : 0);
const GOLD = '#ffd84a', GOLD_HI = '#fff3b0', GOLD_LO = '#c9961e';
function levelUp(r, L, t) {
  const grand = L >= Levels.MAX_LEVEL;
  r.lvUpT = t; r.lvUpL = L; r.lvGrand = grand;
  const burst = (n, spd, rainbow) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = spd * (0.5 + Math.random());
      emit({ kind: 'px', x: r.x, y: r.y - 20, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - spd * 0.6, grav: 70, life: 0.8 + Math.random() * (rainbow ? 1.6 : 0.7),
        color: rainbow ? hslHex(Math.random() * 360, 95, 65) : pick([GOLD, GOLD_HI, '#ffb347', '#ffffff']), size: Math.random() < 0.35 ? 2 : 1 });
    }
  };
  burst(grand ? 60 : 24, grand ? 55 : 35, grand);
  emit({ kind: 'glyph', ch: grand ? '★ LEVEL 10 · MAX! ★' : `LEVEL UP!  Lv ${L}`, x: r.x, y: r.y - 52, vy: -7, life: grand ? 4.5 : 2.6, color: grand ? GOLD : '#7dff9a', size: grand ? 1.7 : 1.15 });
  if (grand) for (let k = 1; k <= 4; k++) later(k * 0.55, () => burst(30, 45 + k * 5, true));
  if (!r.isWorker) later(0.9, (tt) => r.say(grand ? 'Level 10! Best. Shift. Ever.' : pick([`Level ${L}! Shiny new upgrade.`, `Lv ${L} — feeling stronger.`, `Level up! (${L})`]), tt, { kind: 'self' }));
}
// soft ground glow for level 9+, and light rays during the level-10 show (drawn behind the robot)
// stage details: rookie bolts, a glowing chest core from Pro, ear fins from Elite, an energy core at Ascended
function drawEvoBody(g, r, t, V, fx, by, hx, hy, front) {
  const st = V.stage || 0; if (!st) return;
  if (st === 1) { for (const [x, y] of [[hx + 2, hy + 2], [hx + 15, hy + 2], [fx - 5, by - 13], [fx + 4, by - 13]]) R(g, x, y, 1, 1, r.pal.joint); }
  if (st >= 3 && front) {
    const c = st >= 6 ? '#8ff6ff' : r.pal.accent, p = 0.35 + 0.25 * Math.sin(t * 4 + hash(r.id));
    g.globalAlpha *= p; RR(g, fx - 3, by - 13, 6, 6, 2, c); g.globalAlpha /= p; R(g, fx - 1, by - 11, 2, 2, c); R(g, fx - 1, by - 11, 1, 1, '#ffffff');
  }
  if (st >= 4) { for (const m of [-1, 1]) { const x = m < 0 ? hx - 3 : hx + 19; R(g, x, hy + 2, 2, 1, r.pal.accent); R(g, x + (m < 0 ? 1 : 0), hy + 1, 1, 1, r.pal.accentHi || r.pal.accent); } }
}
function drawLevelGround(g, r, t) {
  const L = lvOf(r), since = t - (r.lvUpT || -99);
  if (r.lvGrand && since < 4.5) {
    const k = Math.min(1, since / 0.4) * Math.min(1, (4.5 - since) / 1), cx = r.x, cy = r.y - 18;
    g.save(); g.globalAlpha = 0.28 * k * r.alpha; g.fillStyle = GOLD;
    for (let i = 0; i < 10; i++) { const a = t * 0.8 + i * Math.PI / 5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a - 0.09) * 46, cy + Math.sin(a - 0.09) * 46); g.lineTo(cx + Math.cos(a + 0.09) * 46, cy + Math.sin(a + 0.09) * 46); g.closePath(); g.fill(); }
    g.restore();
  }
  if (L === 9) { const p = 0.22 + 0.1 * Math.sin(t * 3 + hash(r.id)); g.globalAlpha = p * r.alpha; ELL(g, r.x, r.y - 0.5, 11, 3.5, '#9fd8ff'); g.globalAlpha = 1; }
  if (L >= 10) { // max level: a bright, slowly colour-cycling pool of light under the robot + a spinning ring
    const p = 0.85 + 0.15 * Math.sin(t * 3 + hash(r.id)), hue = (t * 40 + hash(r.id)) % 360, rad = 28 * p;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = r.alpha;
    // soft column of light from the floor up to the floating robot
    const col = g.createLinearGradient(0, r.y, 0, r.y - 34);
    col.addColorStop(0, `hsla(${hue},100%,70%,0.35)`); col.addColorStop(1, `hsla(${hue},100%,70%,0)`);
    g.fillStyle = col; g.beginPath(); g.moveTo(r.x - 10, r.y); g.lineTo(r.x + 10, r.y); g.lineTo(r.x + 6, r.y - 34); g.lineTo(r.x - 6, r.y - 34); g.closePath(); g.fill();
    // rising sparks
    for (let i = 0; i < 5; i++) { const k = (t * 0.55 + i * 0.2 + (hash(r.id) % 100) / 100) % 1; g.globalAlpha = r.alpha * (1 - k) * 0.9;
      R(g, r.x + Math.sin(i * 2.3 + t * 1.5) * 8, r.y - 2 - k * 30, 1, 1, `hsl(${(hue + i * 50) % 360},100%,80%)`); }
    g.globalAlpha = r.alpha; g.translate(r.x, r.y - 0.5); g.scale(1, 0.4);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, rad);
    grd.addColorStop(0, `hsla(${hue},100%,80%,0.95)`); grd.addColorStop(0.35, `hsla(${hue},100%,65%,0.5)`); grd.addColorStop(1, `hsla(${hue},100%,55%,0)`);
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `hsla(${(hue + 140) % 360},100%,80%,0.9)`; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.lineDashOffset = -t * 14;
    g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = `hsla(${(hue + 60) % 360},100%,85%,0.6)`; g.lineWidth = 1; g.setLineDash([2, 5]); g.lineDashOffset = t * 20;
    g.beginPath(); g.arc(0, 0, 21, 0, Math.PI * 2); g.stroke();
    g.restore();
  }
}
// gear on the robot itself: front/back view. layer: 'back' (behind the body) or 'front'
function drawGearFB(g, r, t, layer, fx, by, hx, hy, front) {
  const L = lvOf(r); if (L < 2) return;
  const wave = Math.sin(t * 5 + hash(r.id)) * (r.moving ? 1.2 : 0.5);
  if (L >= 6 && ((layer === 'back' && front) || (layer === 'front' && !front))) { // cape
    const cy = by - 15, ch = front ? 15 : 13;
    RR(g, fx - 8, cy, 16, ch + wave, 2, '#a82b3a'); R(g, fx - 8, cy, 16, 2, '#d8475a');
    R(g, fx - 8 + (wave > 0 ? 0 : 1), cy + ch - 1 + wave, 3, 1, '#7d1f2b'); R(g, fx + 5, cy + ch - 1 - wave * 0.5, 3, 1, '#7d1f2b');
    if (!front) { R(g, fx - 1, cy + 2, 2, ch - 3, '#7d1f2b'); }
  }
  if (layer !== 'front') return;
  if (front) {
    if (L >= 5) { R(g, fx - 6, by - 7, 12, 1, GOLD); R(g, fx - 1, by - 7, 2, 1, GOLD_HI); } // gold belt
    if (L >= 4) { R(g, fx + 3, by - 12, 3, 1, GOLD); R(g, fx + 4, by - 13, 1, 3, GOLD); R(g, fx + 4, by - 12, 1, 1, '#ffffff'); } // gold star
    else if (L === 3) { R(g, fx + 3, by - 13, 2, 1, '#e6ecf5'); R(g, fx + 3, by - 11, 2, 1, '#e6ecf5'); }            // silver bars
    else { R(g, fx + 3, by - 12, 2, 2, '#cd7f32'); R(g, fx + 3, by - 12, 1, 1, '#f0b27a'); }                            // bronze pip
  }
  if (L >= 7) { for (const sx of [fx - 9, fx + 5]) { RR(g, sx, by - 15, 4, 3, 1, GOLD); R(g, sx + 1, by - 15, 2, 1, GOLD_HI); } } // shoulder pads
  drawGearHead(g, r, t, L, hx + 9, hy);
}
function drawGearHead(g, r, t, L, cx, hy) {
  if (L >= 8) { // twinkles
    for (const [i, ox, oy] of [[0, -13, 2], [1, 12, -3]]) {
      const a = Math.max(0, Math.sin(t * 2.6 + i * 2.1 + hash(r.id)));
      if (a < 0.15) continue; g.globalAlpha *= a; const x = cx + ox, y = hy + oy;
      R(g, x, y - 1, 1, 3, GOLD_HI); R(g, x - 1, y, 3, 1, GOLD_HI); R(g, x, y, 1, 1, '#ffffff'); g.globalAlpha /= a;
    }
  }
  if (L >= 10) { // halo
    const y = hy - 7 + Math.sin(t * 2.2 + hash(r.id)) * 0.8;
    RR(g, cx - 6, y, 12, 3, 1.5, GOLD); g.clearRect(cx - 4, y + 1, 8, 1); R(g, cx - 5, y, 3, 1, GOLD_HI);
  }
}
function drawGearSide(g, r, t, layer, fx, by, hx, hy, dir) {
  const L = lvOf(r); if (L < 2) return;
  const X = (off, w) => (dir === 1 ? fx + off : fx - off - w);
  if (layer === 'back') {
    if (L >= 6) { const wave = Math.sin(t * 5 + hash(r.id)) * (r.moving ? 1.5 : 0.5); RR(g, X(-9, 5), by - 15, 5, 14 + wave, 2, '#a82b3a'); R(g, X(-9, 1), by - 15, 1, 12, '#7d1f2b'); }
    return;
  }
  if (L >= 7) { RR(g, X(-2, 4), by - 15, 4, 3, 1, GOLD); R(g, X(-1, 2), by - 15, 2, 1, GOLD_HI); }
  else if (L >= 4) { R(g, X(1, 2), by - 12, 2, 2, GOLD); }
  if (L >= 5) R(g, fx - 5, by - 7, 10, 1, GOLD);
  drawGearHead(g, r, t, L, hx + 8, hy);
}

function drawRobotShadow(g, r, t) {
  const sit = r.sitting, V = evoOf(r);
  drawLevelGround(g, r, t);
  if (sit) return;
  const lift = liftOf(V, r, t), gt = gait(r, t);
  const w = 7 - lift * 0.4 - gt.bob * 0.3;
  g.globalAlpha = r.alpha; RR(g, r.x - w, r.y - 1.5, w * 2, 3, 1.5, 'rgba(30,15,45,0.3)'); g.globalAlpha = 1;
}

function drawRobot(g, r, t) {
  const P = r.pal, V = evoOf(r), face = r.face, sit = r.sitting;
  const act = r.state === 'act' ? r.activity : null, working = r.state === 'work';
  const gt = gait(r, t);
  const shake = t < (r.shakeUntil || 0) ? Math.sin(t * 70) * 0.8 : 0;
  // jumps (happy emotes, level-ups) lift the whole robot, feet and wheels included; the shadow stays on the floor
  const em = emoteOf(r, t), emHop = em && MOOD[em].hop ? t - r.emote.t0 : 99, lvHop = t - (r.lvUpT || -99);
  const jump = (emHop < 0.5 ? Math.sin((emHop / 0.5) * Math.PI) * MOOD[em].hop : 0) + (lvHop < 0.7 ? Math.sin((lvHop / 0.7) * Math.PI) * (r.lvGrand ? 9 : 6) : 0);
  const fx = r.x + shake + gt.sway, fy = r.y - jump;
  let bob = gt.bob;
  if (act === 'dance') bob = Math.abs(Math.sin(t * 6)) * 2;
  else if (!r.moving) bob = Math.sin(t * 2.2 + hash(r.id)) * 0.35 + 0.35;      // idle breathing
  if (act === 'charge') bob = Math.sin(t * 3) * 0.5 + 0.5;
  const lift = !sit ? liftOf(V, r, t) : 0;
  const by = fy - bob - lift + (sit ? 5 : 0);           // body anchor (bottom of the torso)
  const exprK = robotExpression(r, t);
  const lo = P.shellLo, hi = P.shellHi, sh = P.shell, jt = P.joint;

  let pose = 'rest';
  if (working) pose = r.status === 'waiting' ? 'wave' : (/^(code|term|chat|todo)$/.test(r.desk?.screen) ? 'type' : 'rest');
  else if (/^(arcade|foosball|tinker|whiteboard|wash|browse)$/.test(act || '')) pose = 'type';
  else if (/^(tv|chill|read)$/.test(act || '')) pose = 'hold';
  else if (act === 'dance') pose = Math.floor(t * 3) % 2 ? 'wave' : 'up';
  else if (act === 'darts' && t - (r.throwT || 0) < 0.35) pose = 'wave';
  else if (act === 'pingpong' || act === 'pool') pose = 'hold';
  else if (r.speech && r.speech.until > t && r.speech.kind !== 'self' && Math.floor(t * 2.5) % 3 === 0) pose = 'gesture';
  if (em === 'stuck' || (working && isStuck(r) && Math.floor(t / 2.5 + hash(r.id)) % 3 === 0)) pose = 'scratch'; // scratching its head
  else if (em === 'eureka' || em === 'cheer' || t < (r.stretchUntil || 0)) pose = 'up';
  else if (em === 'phew' && t - r.emote.t0 < 1.6) pose = 'scratch';               // wipes its brow
  const item = r.state === 'act' ? r.item : (r.carry && !working ? r.carry : null);
  const tipC = working && r.status === 'working' ? (Math.floor(t * 6) % 2 ? '#7dff9a' : P.accentHi) : (r.status === 'waiting' && working ? (Math.floor(t * 4) % 2 ? '#ffb347' : '#ff6b3d') : (lvOf(r) >= 10 ? hslHex((t * 90) % 360, 90, 65) : P.accent));
  const antSway = r.moving ? Math.sin(r.walkT * Math.PI * 4 - 0.8) * 1.2 : Math.sin(t * 1.7 + hash(r.id)) * 0.4;

  // ---------- legs / locomotion ----------
  const legs = (side, dir) => {
    if (sit) { if (V.loco !== 'float' && face === 'down') { R(g, fx - 5, fy - 1, 4, 2, jt); R(g, fx + 1, fy - 1, 4, 2, jt); } return; }
    if (V.loco === 'float') { // no legs: an anti-gravity glow under the body
      const p = 0.55 + 0.25 * Math.sin(t * 5 + hash(r.id));
      g.globalAlpha *= p; ELL(g, fx, by + 1, 5, 2, P.accent); g.globalAlpha /= p; ELL(g, fx, by + 0.5, 3, 1, '#ffffff');
      return;
    }
    if (V.loco === 'jet') { // legs with thruster boots
      const fl = (r.moving ? 2 : 1) + (Math.floor(t * 20) % 2);
      const boot = (x, yo) => { R(g, x, fy + yo, 3, fl, '#ffb347'); R(g, x + 1, fy + yo, 1, Math.max(1, fl - 1), '#fff3b0'); };
      if (side) { const sw = gt.legL - gt.legR; boot(fx - 1 - sw, 0); }
      else { boot(fx - 4, -gt.legL); boot(fx + 2, -gt.legR); }
    }
    if (V.loco === 'hover') {
      RR(g, fx - 4, by - 2, 8, 3, 1, jt); R(g, fx - 3, by - 2, 6, 1, lo);
      const fl = 0.65 + 0.35 * Math.sin(t * 24);
      g.globalAlpha *= fl; RR(g, fx - 3, by + 1, 6, 2 + Math.sin(t * 17), 1, P.accent); R(g, fx - 1, by + 1, 2, 1, '#ffffff'); g.globalAlpha /= fl;
      return;
    }
    if (V.loco === 'ball') {
      ELL(g, fx, fy - 4, 4, 4, jt); ELL(g, fx, fy - 4.5, 3, 3, sh);
      const sp = Math.round(((r.walkT * 14) % 6) - 3); R(g, fx + sp, fy - 7, 1, 6, P.accent); R(g, fx - 2, fy - 7, 1, 1, '#ffffff');
      return;
    }
    if (side) {
      const sw = gt.legL - gt.legR;
      for (const [o, c] of [[-sw, lo], [sw, sh]]) { R(g, fx - 1 + o, by - 4, 2, fy - by + 2, jt); RR(g, fx - 2 + o + (dir > 0 ? 1 : -1), fy - 2, 4, 2, 1, c); }
      return;
    }
    R(g, fx - 4, by - 4, 2, fy - by + 2 - gt.legL, jt); R(g, fx + 2, by - 4, 2, fy - by + 2 - gt.legR, jt);
    RR(g, fx - 5, fy - 2 - gt.legL, 4, 2, 1, sh); RR(g, fx + 1, fy - 2 - gt.legR, 4, 2, 1, sh);
    R(g, fx - 5, fy - 2 - gt.legL, 3, 1, hi); R(g, fx + 1, fy - 2 - gt.legR, 3, 1, hi);
  };

  // ---------- arms (front/back) ----------
  const arm = (left) => {
    const sx = left ? fx - 9 : fx + 6, ay = by - 13, m = left ? -1 : 1;
    if (pose === 'type') { const k = Math.floor(t * 10 + (left ? 0 : 1)) % 2; RR(g, sx, ay, 3, 5, 1, sh); R(g, sx - m * -1, ay + 4 - k, 3, 2, jt); return; }
    if ((pose === 'wave' && !left) || pose === 'up') { const w = Math.round(Math.sin(t * 10)); RR(g, sx + (left ? -1 : 1), ay - 6, 3, 7, 1, sh); R(g, sx + (left ? -1 : 1) + w, ay - 8, 3, 2, jt); return; }
    if (pose === 'gesture' && !left) { RR(g, sx, ay - 2, 3, 5, 1, sh); R(g, sx + 1, ay - 4, 3, 2, jt); return; }
    if (pose === 'scratch' && !left) { RR(g, sx, ay - 7, 3, 7, 1, sh); R(g, sx - 2 + (Math.floor(t * 9) % 2), ay - 10, 3, 2, jt); return; }
    if (pose === 'hold') { RR(g, sx, ay, 3, 5, 1, sh); R(g, sx + (left ? 2 : -2), ay + 4, 3, 2, jt); return; }
    const s = gt.arm * (left ? 1 : -1);
    RR(g, sx, ay + s * 0.4, 3, 6, 1, sh); R(g, sx, ay + 1 + s * 0.4, 1, 4, hi); R(g, sx, ay + 6 + s * 0.5, 3, 2, jt);
  };

  if (face === 'down' || face === 'up') {
    const front = face === 'down';
    const hy0 = by - 30 + (r.moving ? Math.max(0, gt.bob - 0.6) * 0.4 : 0);
    drawGearFB(g, r, t, 'back', fx, by, fx - 9, hy0, front);
    legs(false, 0);
    if (!front) { arm(true); arm(false); }
    // torso
    RR(g, fx - 6, by - 14, 12, 11, 3, sh); R(g, fx - 6, by - 6, 12, 3, lo); R(g, fx - 4, by - 14, 6, 1, hi); R(g, fx - 6, by - 12, 1, 5, hi);
    R(g, fx - 6, by - 7, 12, 1, P.accent);
    if (front) {
      RR(g, fx - 3, by - 12, 6, 4, 1, P.visor);
      const pulse = working && r.status === 'working' ? 0.55 + 0.45 * Math.sin(t * 6) : 0.85;
      g.globalAlpha *= pulse; R(g, fx - 1, by - 11, 2, 2, P.accent); R(g, fx - 1, by - 11, 1, 1, '#ffffff'); g.globalAlpha /= pulse;
    } else {
      RR(g, fx - 4, by - 13, 8, 6, 1, lo); for (let i = 0; i < 2; i++) R(g, fx - 3, by - 12 + i * 2, 6, 1, jt);
      R(g, fx + 2, by - 8, 1, 1, r.status === 'waiting' && working ? '#ffb347' : '#7dff9a');
    }
    if (front) { arm(true); arm(false); }
    R(g, fx - 2, by - 16, 4, 2, jt);
    // head
    const hx = fx - 9, hy = by - 30 + (r.moving ? Math.max(0, gt.bob - 0.6) * 0.4 : 0); // head lags a touch behind the bounce
    const hr = V.head === 'box' ? 2 : V.head === 'dome' ? 8 : 5, dz = V.head === 'dome' ? 2 : 0;
    RR(g, hx, hy - dz, 18, 15 + dz, hr, sh); R(g, hx + 1, hy + 12, 16, 2, lo); R(g, hx + 4, hy + 1 - dz, 9, 1, hi); R(g, hx + 1, hy + 4, 1, 6, hi);
    if (V.head === 'box') { R(g, hx + 2, hy - 1, 3, 1, jt); R(g, hx + 13, hy - 1, 3, 1, jt); }
    R(g, hx - 1, hy + 5, 1, 5, P.accent); R(g, hx + 18, hy + 5, 1, 5, P.accent);
    drawEvoBody(g, r, t, V, fx, by, hx, hy, front);
    if (front) {
      RR(g, hx + 2, hy + 3, 14, 9, 3, P.visor); R(g, hx + 3, hy + 4, 3, 1, 'rgba(255,255,255,0.22)');
      drawEyes(g, P, V, exprK === 'talk' ? 'normal' : exprK, fx, hy + 6, false, 0);
      if (exprK === 'happy' || exprK === 'talk') R(g, fx - 1, hy + 10, 2, exprK === 'talk' && Math.floor(t * 8) % 2 ? 1 : 1, exprK === 'talk' ? P.eye : P.eye);
      if (exprK === 'talk' && Math.floor(t * 8) % 2) R(g, fx - 2, hy + 10, 4, 1, P.eye);
      g.globalAlpha *= 0.55; R(g, hx + 3, hy + 10, 2, 1, '#ff8fb0'); R(g, hx + 13, hy + 10, 2, 1, '#ff8fb0'); g.globalAlpha /= 0.55;
    } else {
      RR(g, hx + 4, hy + 4, 10, 7, 2, lo); for (let i = 0; i < 3; i++) R(g, hx + 5, hy + 5 + i * 2, 8, 1, jt);
    }
    // antenna / ears / hard hat
    if (r.isWorker) drawHat(g, hx, hy, 18, r);
    else if (V.antenna === 'single') { const ax = fx + antSway; R(g, ax, hy - 4, 1, 4, jt); g.globalAlpha *= 0.35; RR(g, ax - 2, hy - 8, 5, 5, 2, tipC); g.globalAlpha /= 0.35; RR(g, ax - 1, hy - 7, 3, 3, 1, tipC); R(g, ax - 1, hy - 7, 1, 1, '#ffffff'); }
    else if (V.antenna === 'dual') { for (const m of [-1, 1]) { const bx = fx + m * 5 + antSway * 0.6; R(g, bx - (m < 0 ? 1 : 0), hy - 3, 1, 3, jt); R(g, bx - 1 + (m < 0 ? -1 : 0), hy - 5, 2, 2, tipC); } }
    else { RR(g, hx - 3, hy + 4, 3, 7, 1, P.accent); RR(g, hx + 18, hy + 4, 3, 7, 1, P.accent); R(g, hx - 2, hy + 6, 1, 2, tipC); R(g, hx + 19, hy + 6, 1, 2, tipC); }
    drawGearFB(g, r, t, 'front', fx, by, hx, hy, front);
    drawEmoteFx(g, r, t, hx + 9, hy, false);
    if (item && front) drawItem(g, item, fx, by, t, r, 1, false);
    if (item === 'cue' && !front) R(g, fx + 8, by - 26, 1, 22, '#d8b47a');
  } else {
    // ---------- side view ----------
    const dir = face === 'right' ? 1 : -1; const X = (off, w) => (dir === 1 ? fx + off : fx - off - w);
    legs(true, dir);
    const lean = (gt.lean || 0) * dir;
    drawGearSide(g, r, t, 'back', fx + lean * 0.5, by, 0, 0, dir);
    RR(g, X(-7, 3), by - 13, 3, 7, 1, jt); // back pack
    RR(g, fx - 5 + lean * 0.5, by - 14, 10, 11, 3, sh); R(g, fx - 5 + lean * 0.5, by - 6, 10, 3, lo); R(g, X(-3, 4), by - 14, 4, 1, hi); R(g, fx - 5 + lean * 0.5, by - 7, 10, 1, P.accent);
    R(g, fx - 2 + lean, by - 16, 4, 2, jt);
    const hy = by - 30 + (r.moving ? Math.max(0, gt.bob - 0.6) * 0.4 : 0), hx = fx - 8 + lean;
    const hr = V.head === 'box' ? 2 : V.head === 'dome' ? 7 : 5, dz = V.head === 'dome' ? 2 : 0;
    RR(g, hx, hy - dz, 16, 15 + dz, hr, sh); R(g, hx + 1, hy + 12, 14, 2, lo); R(g, X(-4, 6) + lean, hy + 1 - dz, 6, 1, hi);
    RR(g, X(-5, 3) + lean, hy + 5, 3, 5, 1, P.accent); R(g, X(-4, 1) + lean, hy + 6, 1, 1, shade(P.accent, 0.4));
    RR(g, X(0, 7) + lean, hy + 3, 7, 9, 3, P.visor); R(g, X(1, 2) + lean, hy + 4, 2, 1, 'rgba(255,255,255,0.22)');
    drawEyes(g, P, V, exprK === 'talk' ? 'normal' : exprK, fx + lean + dir * 2, hy + 6, true, dir);
    if (exprK === 'talk' && Math.floor(t * 8) % 2) R(g, X(5, 2) + lean, hy + 10, 2, 1, P.eye);
    if (r.isWorker) drawHat(g, hx - 1, hy, 18, r);
    else if (V.antenna === 'dish') { RR(g, X(-5, 3) + lean, hy + 4, 3, 7, 1, P.accent); R(g, X(-4, 1) + lean, hy + 6, 1, 2, tipC); }
    else if (V.antenna === 'dual') { const bx = X(-2, 1) + lean + antSway * 0.6; R(g, bx, hy - 3, 1, 3, jt); R(g, bx - 1, hy - 5, 2, 2, tipC); }
    else { const ax = X(-1, 1) + lean + antSway; R(g, ax, hy - 4, 1, 4, jt); RR(g, ax - 1, hy - 7, 3, 3, 1, tipC); R(g, ax - 1, hy - 7, 1, 1, '#ffffff'); }
    drawGearSide(g, r, t, 'front', fx + lean * 0.5, by, hx, hy, dir);
    drawEmoteFx(g, r, t, hx + 8, hy, true);
    // arm
    let ax = r.moving ? gt.arm : 0, ay = 0;
    if (act === 'pingpong') { const sw = Math.sin(t * 7 + (dir > 0 ? 0 : 3)); ax = sw * 2.5; ay = -Math.abs(sw) * 1.5; }
    if (act === 'foosball') ax = Math.floor(t * 8) % 2 ? 1 : 0;
    if (r.status === 'waiting' && working) { RR(g, X(1, 3), by - 22 + Math.round(Math.sin(t * 10)) * 0.5, 3, 8, 1, sh); }
    else {
      if (act === 'pool') { const jab = (t - pool.lastShot) < 0.3 ? 4 : (Math.sin(t * 2) > 0 ? -1 : 0); R(g, X(-8 + jab, 24), by - 8, 24, 1, '#d8b47a'); R(g, X(-8 + jab, 4), by - 8, 4, 1, '#3a2a20'); R(g, X(15 + jab, 1), by - 8, 1, 1, '#e8f4ff'); }
      RR(g, X(-1 + ax * 0.5, 3), by - 13 + ay, 3, 6, 1, sh); R(g, X(-1 + ax, 3), by - 8 + ay, 3, 2, jt);
      if (item === 'paddle') { RR(g, X(2 + ax, 3), by - 10 + ay, 3, 4, 1, '#e74c3c'); R(g, X(1 + ax, 1), by - 7 + ay, 1, 2, '#5a3d29'); }
      else if (item === 'mug' || item === 'oilcan' || item === 'snack') drawItem(g, item, X(ax, 0) + (dir > 0 ? -5 : -9), by, t, r, dir, true);
    }
  }

  // charging battery overlay
  if (act === 'charge') {
    const bx = fx - 6, bY = by - 44; const lv = Math.min(1, (r.actT || 0) / 12);
    R(g, bx - 1, bY - 1, 14, 8, OUT); R(g, bx + 13, bY + 1, 2, 4, OUT); R(g, bx, bY, 12, 6, '#1d2131');
    R(g, bx + 1, bY + 1, Math.max(1, Math.round(10 * lv)), 4, lv < 0.3 ? '#ff6b3d' : lv < 0.7 ? '#ffd84a' : '#7dff9a');
    if (Math.floor(t * 3) % 2) { R(g, bx + 6, bY + 1, 1, 2, '#ffffff'); R(g, bx + 5, bY + 3, 1, 2, '#ffffff'); }
  }
}

// draws a robot into an offscreen buffer, then composites it with a 1-unit dark outline
let robotBuf = null, robotG = null, silBuf = null, silG = null;
const RBW = 56, RBH = 72; // buffer size in units (robot origin sits at 28, 60)
function drawRobotOutlined(g, r, t) {
  if (!robotBuf) { [robotBuf, robotG] = makeCanvas(RBW * RES, RBH * RES); [silBuf, silG] = makeCanvas(RBW * RES, RBH * RES); }
  const ox = Math.floor(r.x) - 28, oy = Math.floor(r.y) - 60;
  robotG.setTransform(1, 0, 0, 1, 0, 0); robotG.clearRect(0, 0, robotBuf.width, robotBuf.height);
  robotG.setTransform(RES, 0, 0, RES, -ox * RES, -oy * RES); robotG.globalAlpha = 1; drawRobot(robotG, r, t); robotG.globalAlpha = 1;
  silG.setTransform(1, 0, 0, 1, 0, 0); silG.globalCompositeOperation = 'source-over'; silG.clearRect(0, 0, silBuf.width, silBuf.height);
  silG.drawImage(robotBuf, 0, 0); silG.globalCompositeOperation = 'source-in'; silG.fillStyle = OUT; silG.fillRect(0, 0, silBuf.width, silBuf.height); silG.globalCompositeOperation = 'source-over';
  g.save(); g.globalAlpha = r.alpha;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(silBuf, ox + dx, oy + dy, RBW, RBH);
  g.drawImage(robotBuf, ox, oy, RBW, RBH);
  g.restore();
}

function walkBob(r) { return gait(r, 0).bob; }
function drawHat(g, hx, hy, w, r) { // hard hat for worker robots (sub-agents)
  const c = r.hatColor, d = shade(c, -0.28);
  RR(g, hx + 2, hy - 5, w - 4, 8, 3, c); R(g, hx + 4, hy - 4, 4, 1, shade(c, 0.45)); R(g, hx + w / 2 - 1, hy - 5, 2, 7, shade(c, -0.12));
  R(g, hx - 1, hy + 2, w + 2, 2, d); R(g, hx - 1, hy + 2, w + 2, 1, shade(c, 0.2));
}

function drawItem(g, item, fx, by, t, r, dir, side) {
  const hx = side ? fx + 6 : fx + 7, hy = by - 9;
  switch (item) {
    case 'mug': R(g, hx, hy, 3, 4, '#ffffff'); R(g, hx + 3, hy + 1, 1, 2, '#dfe3ea'); R(g, hx, hy, 3, 1, '#6b3e1f'); if (Math.floor(t * 2) % 2) { R(g, hx + 1, hy - 2, 1, 1, 'rgba(255,255,255,0.7)'); R(g, hx + 2, hy - 3, 1, 1, 'rgba(255,255,255,0.45)'); } break;
    case 'oilcan': R(g, hx, hy - 1, 3, 5, '#e67e22'); R(g, hx + 1, hy - 2, 1, 1, '#2b303f'); R(g, hx, hy, 1, 3, '#ffb36b'); break;
    case 'snack': R(g, hx, hy - 1, 3, 5, '#e74c3c'); R(g, hx, hy + 1, 3, 1, '#f1c40f'); break;
    case 'book': { const c = ['#c0392b', '#2a5bd7', '#16a085', '#8e44ad'][hash(r.id) % 4]; R(g, fx - 4, by - 12, 8, 6, c); R(g, fx, by - 12, 1, 6, '#ecf0f1'); R(g, fx - 3, by - 11, 2, 1, 'rgba(255,255,255,0.45)'); break; }
    case 'controller': RR(g, fx - 4, by - 10, 8, 3, 1, '#2b303f'); R(g, fx - 3, by - 9, 1, 1, '#9aa3b5'); R(g, fx + 2, by - 10, 1, 1, '#e74c3c'); R(g, fx + 1, by - 9, 1, 1, '#3498db'); break;
    case 'handheld': RR(g, fx - 4, by - 11, 8, 5, 1, '#2b303f'); R(g, fx - 2, by - 10, 4, 3, Math.floor(t * 4) % 2 ? '#7dff9a' : '#62e6ff'); break;
    case 'cue': R(g, fx + 8, by - 26, 1, 22, '#d8b47a'); R(g, fx + 8, by - 26, 1, 1, '#e8f4ff'); break;
    default: break;
  }
}
