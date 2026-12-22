'use strict';
// ============================================================================
//  MAIN — data feed, game loop, camera, overlay text and HUD
// ============================================================================
const view = document.getElementById('view');
const ctx = view.getContext('2d');
const [world, wg] = makeCanvas(WPX * RES, HPX * RES);
const robots = new Map();
const DEMO = new URLSearchParams(location.search).has('demo');
// ?lvtest: adds ten labelled TEST robots (levels 1–10) to this tab only, to preview the level looks. Not real work.
const LVTEST = new URLSearchParams(location.search).has('lvtest');
const lvTestSessions = LVTEST ? Array.from({ length: 10 }, (_, i) => ({
  id: 'lvtest-' + (i + 1), project: 'TEST · level preview', projectKey: '~lvtest', cwd: '(test robots, not real sessions)', branch: null,
  title: `TEST robot · level ${i + 1}`, name: `TEST · Lv ${i + 1}`, status: 'idle', tool: null, detail: null, subagents: 0, workers: [], events: [],
  turns: 0, toolCount: 0, live: false, lastActivity: Date.now(), xpTest: i + 1 >= 10 ? 1000 : Levels.LEVEL_XP[i], isTest: true,
})) : [];
const lvTestList = () => lvTestSessions.map((s) => ({ ...s, level: Levels.levelOf(s.xpTest), lastActivity: Date.now() }));
// in test mode: press L to level up the selected TEST robot (or the lowest one) and see the show
if (LVTEST) window.addEventListener('keydown', (e) => {
  if (e.key !== 'l' && e.key !== 'L') return; if (/^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName || '')) return;
  const sel = lvTestSessions.find((x) => x.id === selectedId) || lvTestSessions.slice().sort((a, b) => a.xpTest - b.xpTest)[0];
  const L = Levels.levelOf(sel.xpTest).level; if (L >= Levels.MAX_LEVEL) return;
  sel.xpTest = Levels.LEVEL_XP[L]; applySessions(lastData.filter((x) => !x.isTest));
});
let selectedId = null, hoverId = null, connected = false, lastData = null;

// ---------------- camera ----------------
let camVW = VW; // visible office width the camera frames; eases out when the annex opens
const cam = { zoom: 1, px: 0, py: 0, tz: 1, tpx: 0, tpy: 0, s: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
// "Fit" fills the view edge to edge (cover); if the screen's shape is very different, crop at most 20%
const fitScale = () => { const contain = Math.min(cam.w / camVW, cam.h / HPX), cover = Math.max(cam.w / camVW, cam.h / HPX); return Math.min(cover, contain * 1.25); };
// keep the office covering the view: you can pan to see the edges, never into the void
function clampPan(s, px, py) { const ex = Math.max(0, (camVW * s - cam.w) / 2), ey = Math.max(0, (HPX * s - cam.h) / 2); return [Math.max(-ex, Math.min(ex, px)), Math.max(-ey, Math.min(ey, py))]; }
// camera targets: input sets targets, the frame loop eases toward them (smooth zoom / pan / focus)
function camTarget(z, wx, wy, sx, sy) { const st = fitScale() * z; cam.tz = z; [cam.tpx, cam.tpy] = clampPan(st, sx - wx * st - (cam.w - camVW * st) / 2, sy - wy * st - (cam.h - HPX * st) / 2); }
function camReset() { cam.tz = 1; cam.tpx = 0; cam.tpy = 0; }
function easeCam(dt) { const k = 1 - Math.exp(-dt * 10); cam.zoom += (cam.tz - cam.zoom) * k; cam.px += (cam.tpx - cam.px) * k; cam.py += (cam.tpy - cam.py) * k; if (Math.abs(cam.tz - cam.zoom) < 1e-4) cam.zoom = cam.tz; }
function resize() {
  const r = view.getBoundingClientRect(); cam.dpr = window.devicePixelRatio || 1; cam.w = r.width; cam.h = r.height;
  view.width = Math.round(r.width * cam.dpr); view.height = Math.round(r.height * cam.dpr);
}
function updateCam() {
  cam.s = fitScale() * cam.zoom;
  [cam.px, cam.py] = clampPan(cam.s, cam.px, cam.py); [cam.tpx, cam.tpy] = clampPan(fitScale() * cam.tz, cam.tpx, cam.tpy);
  cam.ox = (cam.w - camVW * cam.s) / 2 + cam.px; cam.oy = (cam.h - HPX * cam.s) / 2 + cam.py;
}
const toScreen = (x, y) => [cam.ox + x * cam.s, cam.oy + y * cam.s];
const clampBox = (x, size, max, pad = 4) => Math.max(pad, Math.min(max - size - pad, x));
const toWorld = (x, y) => [(x - cam.ox) / cam.s, (y - cam.oy) / cam.s];
window.addEventListener('resize', resize); resize();

let drag = null, mouseWorld = null, followId = null;
const markers = []; // click feedback: {x, y, ok, until}
view.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, px: cam.px, py: cam.py, moved: false }; });
window.addEventListener('mouseup', (e) => {
  if (drag && !drag.moved && e.target === view) handleClick(e);
  drag = null;
});
function handleClick(e) {
  const rc0 = view.getBoundingClientRect(); const edge = edgeAt(e.clientX - rc0.left, e.clientY - rc0.top);
  if (edge) { openRobot(edge); return; }
  const r = robotAt(e);
  if (r) { selectedId = r.id === selectedId ? null : r.id; renderPanel(true); return; }
  const sel = robots.get(selectedId);
  const rect = view.getBoundingClientRect(); const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
  const tx = Math.floor(wx / TS), ty = Math.floor(wy / TS);
  if (!sel || wx < 0 || wy < 0 || wx >= VW || wy >= HPX) { selectedId = null; renderPanel(true); return; }
  const t = performance.now() / 1000;
  const res = sel.command(tx, ty, t);
  markers.push({ x: tx * TS + 8, y: ty * TS + 8, ok: res === 'ok' || res === 'spot', until: t + (res === 'busy' || res === 'blocked' ? 0.9 : 1.6), born: t });
  renderPanel(true);
}
view.addEventListener('mousemove', (e) => {
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; if (drag.moved) { followId = null; cam.px = cam.tpx = drag.px + dx; cam.py = cam.tpy = drag.py + dy; cam.zoom = cam.tz; } }
  const rect = view.getBoundingClientRect(); mouseWorld = toWorld(e.clientX - rect.left, e.clientY - rect.top);
  const r = robotAt(e); hoverId = r ? r.id : null;
  const sel = robots.get(selectedId);
  view.style.cursor = drag?.moved ? 'grabbing' : r || edgeAt(e.clientX - rect.left, e.clientY - rect.top) ? 'pointer' : sel ? (sel.busy ? 'not-allowed' : 'crosshair') : 'grab';
});
view.addEventListener('mouseleave', () => { mouseWorld = null; hoverId = null; });
view.addEventListener('wheel', (e) => {
  e.preventDefault(); const rect = view.getBoundingClientRect(); const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  // anchor on the point under the cursor, measured against where the camera is heading
  const st = fitScale() * cam.tz, ox = (cam.w - camVW * st) / 2 + cam.tpx, oy = (cam.h - HPX * st) / 2 + cam.tpy;
  const wx = (mx - ox) / st, wy = (my - oy) / st; const nz = Math.max(0.6, Math.min(5, cam.tz * Math.exp(-e.deltaY * 0.0018)));
  camTarget(nz, wx, wy, mx, my);
}, { passive: false });
view.addEventListener('dblclick', (e) => { const r = robotAt(e); if (r) { followId = r.id; focusRobot(r.id); return; } if (!selectedId) camReset(); });
function robotAt(e) {
  const rect = view.getBoundingClientRect(); const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
  let best = null, bd = 1e9;
  for (const r of robots.values()) { if (r.alpha < 0.5) continue; if (wx > r.x - 9 && wx < r.x + 9 && wy > r.y - 36 && wy < r.y + 2) { const d = Math.abs(wy - r.y); if (d < bd) { bd = d; best = r; } } }
  return best;
}
function focusRobot(id) {
  const r = robots.get(id); if (!r) return; selectedId = id;
  camTarget(Math.max(cam.tz, 2), r.x, r.y - 16, cam.w / 2, cam.h / 2);
  renderPanel(true);
}

// ---------------- data feed ----------------
const seenEvents = new Set();
let firstBatch = true; // robots in the very first update were already in the office when the page opened
function applySessions(list) {
  const placeNow = [];
  if (LVTEST) list = list.filter((x) => !x.isTest).concat(lvTestList());
  lastData = list; const t = performance.now() / 1000; const ids = new Set();
  const upsert = (s) => {
    ids.add(s.id);
    const r = robots.get(s.id);
    if (r) {
      const prev = r.sess.status, pl = lvOf(r), nl = (s.level && s.level.level) || 0;
      if (r.gone && !r.dead) r.gone = false; r.setSession(s, t); if (prev !== s.status) noteTransition(r, prev, s.status);
      if (pl && nl > pl) levelUp(r, nl, t); // only real XP gains, never on first sight
    }
    else { const nr = new Robot(s, t); robots.set(s.id, nr); if (firstBatch) placeNow.push(nr); }
  };
  for (const s of list) {
    upsert(s);
    for (const w of s.workers || []) {
      upsert({ id: `${s.id}:${w.key}`, isWorker: true, parentId: s.id, agentId: w.agentId, agentType: w.type, project: s.project, projectKey: s.projectKey, cwd: s.cwd, branch: s.branch,
        title: w.description, status: w.status, tool: w.tool, detail: w.detail, toolCount: w.toolCount, async: w.async, lastActivity: s.lastActivity, level: s.level, mood: w.mood || null });
    }
  }
  for (const r of placeNow) r.placeNow(t);
  if (placeNow.length) { const nowS = performance.now() / 1000; lastSpawnAt = Math.max(0, ...[...robots.values()].filter((r) => r.state === 'spawn' && r.spawnWait > 0).map((r) => nowS + r.spawnWait)); } // only robots really using the lift hold queue slots
  if (list.length) firstBatch = false;
  for (const r of robots.values()) if (!ids.has(r.id)) r.gone = true;
  for (const s of list) for (const e of s.events || []) { if (seenEvents.has(e.seq)) continue; seenEvents.add(e.seq); handleEvent(s, e, t); }
  renderPanel();
}
// session-driven talk: delegations, reports, agent messages, questions, Claude speaking
function handleEvent(s, e, t) {
  const wid = (k) => `${s.id}:${k}`;
  const speaker = e.fromWorker ? robots.get(wid(e.fromWorker)) : robots.get(e.from || s.id);
  const byAgent = (aid) => [...robots.values()].find((r) => r.isWorker && r.parentId === s.id && r.sess.agentId === aid);
  switch (e.kind) {
    case 'delegate': {
      const w = robots.get(wid(e.toWorker));
      if (!speaker) return;
      speaker.say(`${w ? '@' + w.name + ' ' : ''}${e.text}`, t, { to: w ? w.id : null, kind: 'delegate' });
      if (w) later(1.8, (tt) => w.say(lineFor(w, 'ack'), tt, { to: speaker.id, kind: 'delegate' }));
      break;
    }
    case 'report': {
      const w = speaker;
      if (w && w.isWorker) { w.reportText = e.text; if (w.state === 'act' && w.activity === 'report' && !w.reportSaid) w.say(`Done: ${e.text}`, t, { to: w.parentId, kind: 'report' }); }
      else { const p = robots.get(s.id); if (p) p.say(`📋 ${e.text}`, t, { kind: 'report' }); }
      break;
    }
    case 'message': {
      if (!speaker) return;
      const target = byAgent(e.toAgent) || (speaker.isWorker ? robots.get(s.id) : null);
      speaker.say(`→ ${target ? target.name : (e.toAgent || 'team')}: ${e.text}`, t, { to: target ? target.id : null, kind: 'message' });
      if (target) later(2, (tt) => target.say(pick(['Got it!', 'Roger.', 'On it.', 'Copy that.', lineFor(target, 'ack')]), tt, { to: speaker.id, kind: 'message' }));
      break;
    }
    case 'ask': if (speaker) speaker.say(`❓ ${e.text}`, t, { to: 'user', kind: 'ask' }); break;
    case 'say': if (speaker) speaker.say(e.text, t, { kind: 'say' }); break;
    case 'mood': if (speaker) feel(speaker, e.mood, t); break;
  }
}
function connect() {
  if (DEMO) { connected = true; startDemo(); return; }
  const es = new EventSource('/events');
  es.onopen = () => { connected = true; renderTop(); };
  es.onerror = () => { connected = false; renderTop(); };
  es.onmessage = (e) => { try { const d = JSON.parse(e.data); applySessions(d.sessions); } catch (err) { console.error(err); } };
}

// ---------------- demo mode ----------------
let demoSessions = [];
const DEMO_ASKS = [
  { kind: 'permission', tool: 'Bash', what: 'npm run db:migrate -- --env staging' },
  { kind: 'permission', tool: 'Edit', what: 'src/auth/session.ts' },
  { kind: 'question', questions: [{ question: 'Which approach do you prefer for the cache?', options: [{ label: 'Redis', desc: 'Shared across instances' }, { label: 'In-memory LRU', desc: 'Simplest, per instance' }] }] },
];
const DEMO_PROMPTS = ['Can you fix the redirect loop after login? It bounces between /login and /home.', 'Add cursor pagination to GET /orders, keep the old offset param working.', 'The settings screen is a mess — split it into smaller views.', 'Training is bottlenecked on the data loader, can you speed it up?', 'Clean up the unused VPC resources in staging.', 'Write e2e tests for checkout.', 'Polish dark mode: contrast on cards and the nav bar.', 'CI cache keeps missing, make it faster.', 'Plan the move to Postgres 17.'];
const DEMO_ANSWERS = ['Fixed it. The token refresh raced the redirect, so `/home` saw an expired session and bounced back.\n\n- Moved the refresh before the guard\n- Added a test for the race\n\nAll **42 tests** pass.', 'Pagination is in. `GET /orders?cursor=…` returns `next_cursor`; the old `offset` still works and logs a deprecation warning.', 'Split settings into 4 views (Account, Notifications, Privacy, Appearance). No behaviour changes; snapshots updated.', 'The loader was decoding images on the main process. Moved decoding into 8 workers — **3.1× faster** per epoch.', 'Found 11 unused resources. I removed 9 and left 2 that are still referenced by the legacy NAT gateway — want me to remove those too?'];
const DEMO_FILES = ['App.tsx', 'auth.ts', 'routes.ts', 'session.ts', 'orders.py', 'schema.sql', 'SettingsView.swift', 'loader.py', 'main.tf', 'ci.yml', 'theme.css'];
function demoRecap(s) {
  const steps = s._hist.filter((h) => h.k === 'step' && h.ts >= s._turnStart).slice(-5);
  const files = [...s._files].map(([name, n]) => ({ name, path: '~/code/' + s.project + '/src/' + name, n }));
  const total = 4, done = Math.min(total, Math.floor(steps.length / 2));
  return { goal: s._goal, lastPrompt: s._lastPrompt !== s._goal ? s._lastPrompt : null, lastPromptTs: s._lastPromptTs, lastAnswer: s._lastAnswer, lastAnswerTs: s._lastAnswerTs,
    turnStartTs: s._turnStart, turnEndedTs: s._turnEnd, turnActive: s.status !== 'idle', steps, files, fileCount: files.length,
    todos: s.status === 'idle' ? null : { done, total, items: ['Reproduce the problem', 'Find the cause', 'Make the change', 'Run the tests'].map((text, i) => ({ text, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' })) } };
}
function demoHist(id) { const s = demoSessions.find((x) => x.id === id); return s ? s._hist.slice(-80) : []; }
function demoTerm(action, body) {
  const s = demoSessions.find((x) => x.id === body.id); if (!s) return { ok: false, error: 'Nothing to answer.' };
  if (!s.ask && action === 'reply') { s._hist.push({ k: 'you', text: body.text, ts: Date.now() }); s._lastPrompt = body.text; s._lastPromptTs = Date.now(); if (s.status === 'idle') { s.status = 'working'; s._turnStart = Date.now(); s._next = rnd(15, 25); } return { ok: true }; }
  if (!s.ask) return { ok: false, error: 'Nothing to answer.' };
  if (action === 'screen') return s.ask.kind === 'question'
    ? { ok: true, dialog: { prompt: s.ask.questions[0].question, options: [...s.ask.questions[0].options, { label: 'Type something.', desc: '' }], selected: 0 } }
    : { ok: true, dialog: { prompt: 'Do you want to proceed?', options: [{ label: 'Yes', desc: '' }, { label: `Yes, and don’t ask again for ${s.ask.tool} this session`, desc: '' }, { label: 'No, and tell Claude what to do differently (esc)', desc: '' }], selected: 0 } };
  if (action === 'focus') return { ok: true };
  s._hist.push({ k: 'you', text: action === 'reply' ? body.text : 'Picked option ' + (Number(body.index) + 1), ts: Date.now() });
  s.status = 'working'; s.ask = null; s._next = rnd(10, 20);
  return { ok: true };
}
function startDemo() {
  const projects = [['web-dashboard', 3], ['api-server', 2], ['ios-app', 1], ['ml-pipeline', 2], ['infra', 1]];
  const tools = [['Edit', 'App.tsx'], ['Read', 'routes.ts'], ['Bash', 'npm test'], ['Grep', 'useEffect'], ['Write', 'schema.sql'], ['WebFetch', 'docs.python.org'], ['Agent', 'Explore codebase'], ['_thinking', null], ['_writing', null], ['TodoWrite', 'updating todos'], ['Glob', '**/*.swift']];
  const titles = ['Fix login redirect loop', 'Add pagination to orders API', 'Refactor settings screen', 'Tune training data loader', 'Terraform VPC cleanup', 'Write e2e tests', 'Dark mode polish', 'Speed up CI cache', 'Migrate to Postgres 17'];
  const tasks = [['Explore', 'Map the auth module'], ['general-purpose', 'Write unit tests for the parser'], ['code-reviewer', 'Review the diff for bugs'], ['Explore', 'Find all API call sites'], ['Plan', 'Draft a migration plan'], ['general-purpose', 'Profile the slow endpoint']];
  const says = ['I’ll start by reading the failing test.', 'Found it — the token refresh races the redirect.', 'Running the suite again to confirm.', 'Let me split this into two smaller changes.', 'That should fix the flaky build.'];
  const reports = ['Auth flow mapped, 3 entry points.', 'Added 14 tests, all green.', 'Found 2 bugs, details in the summary.', 'Found 23 call sites across 9 files.', 'Plan ready: 4 steps, no downtime.', 'Endpoint is N+1 querying users.'];
  const sess = []; let n = 0, seq = 1e6; demoSessions = sess;
  const say = (s, k, text, extra) => { s._hist.push({ k, text, ts: Date.now(), ...extra }); if (k === 'claude') { s._lastAnswer = text; s._lastAnswerTs = Date.now(); } };
  for (const [p, c] of projects) for (let i = 0; i < c; i++) sess.push({ id: 'demo-' + p + '-' + i, project: p, projectKey: '-demo-' + p, cwd: '~/code/' + p, branch: pick(['main', 'feat/' + p.split('-')[0], 'fix/bug-' + (100 + n)]), title: titles[n % titles.length], name: titles[n++ % titles.length], status: Math.random() < 0.5 ? 'working' : 'idle', tool: null, detail: null, subagents: 0, workers: [], events: [], turns: 3 + n, toolCount: 20 + n * 7, live: true, lastActivity: Date.now(), _next: rnd(4, 16), _tnext: 0, _wk: 0 });
  for (const s of sess) {
    const i = sess.indexOf(s); s._goal = DEMO_PROMPTS[i % DEMO_PROMPTS.length]; s._lastPrompt = s._goal; s._lastPromptTs = Date.now() - rnd(5, 40) * 60000;
    s._hist = [{ k: 'you', text: s._goal, ts: s._lastPromptTs }]; s._files = new Map(); s._turnStart = s._lastPromptTs; s._turnEnd = 0;
    for (let j = 0; j < 3; j++) { const f = pick(DEMO_FILES); s._files.set(f, (s._files.get(f) || 0) + 1); s._hist.push({ k: 'step', tool: 'Edit', text: 'Edited ' + f, ts: s._lastPromptTs + j * 20000 }); }
    if (s.status === 'idle') { s._hist.push({ k: 'claude', text: DEMO_ANSWERS[i % DEMO_ANSWERS.length], ts: s._lastPromptTs + 90000 }); s._lastAnswer = DEMO_ANSWERS[i % DEMO_ANSWERS.length]; s._lastAnswerTs = s._lastPromptTs + 90000; s._turnEnd = s._lastAnswerTs; }
  }
  let last = performance.now() / 1000;
  setInterval(() => {
    const now = performance.now() / 1000, dt = now - last; last = now;
    for (const s of sess) {
      s._next -= dt; s._tnext -= dt; s.events = s.events.filter((e) => Date.now() - e.ts < 30000);
      if (s._next <= 0) {
        if (s.status === 'idle') { s.status = 'working'; s.mood = null; s._streak = 0; s._next = rnd(25, 50); s.turns++; s._lastPrompt = pick(['Thanks! Can you also add a test for that?', 'Looks good — now update the docs.', 'Can you double-check the edge cases?', 'Ship it, then clean up the logging.']); s._lastPromptTs = Date.now(); s._turnStart = Date.now(); say(s, 'you', s._lastPrompt); }
        else if (s.status === 'working' && Math.random() < 0.15) { s.status = 'waiting'; s._next = rnd(40, 70); s.ask = pick(DEMO_ASKS); s.control = { focus: true, answer: true, app: 'Terminal' }; s.events.push({ seq: ++seq, ts: Date.now(), kind: 'ask', from: s.id, to: 'user', text: pick(['Should I also update the docs?', 'OK to run the migration on staging?', 'Which approach do you prefer?']) }); }
        else if (s.status === 'waiting') { s.status = 'working'; s.ask = null; s._next = rnd(10, 20); }
        else if (!s.workers.some((w) => w.status !== 'done')) { say(s, 'claude', pick(DEMO_ANSWERS)); s._turnEnd = Date.now(); s.status = 'idle'; s._next = rnd(35, 90); s.tool = null; s.detail = null; }
        else s._next = 5;
      }
      if (s.status === 'working' && s._tnext <= 0) {
        const [tl, d] = pick(tools); s.tool = tl; s.detail = d; s._tnext = rnd(3, 6); s.toolCount++; s.lastActivity = Date.now();
        if (!tl.startsWith('_')) { const label = { Edit: 'Edited', Write: 'Wrote', Read: 'Read', Bash: 'Ran', Grep: 'Searched for', WebFetch: 'Opened', Glob: 'Looked for', TodoWrite: 'Updated the to-do list', Agent: 'Sent a worker:' }[tl] || tl; s._hist.push({ k: 'step', tool: tl, text: tl === 'TodoWrite' ? label : `${label} ${d || ''}`.trim(), ts: Date.now() }); if (/^(Edit|Write)$/.test(tl) && d) s._files.set(d, (s._files.get(d) || 0) + 1); }
        if (tl === 'Agent' && s.workers.filter((w) => w.status !== 'done').length < 3) {
          const k = 'w' + (++s._wk) + '-' + s.id; const [type, desc] = pick(tasks); const ri = (Math.random() * 6) | 0;
          s.workers.push({ key: k, agentId: 'ag' + k, type, description: desc, status: 'working', tool: '_thinking', detail: null, toolCount: 0, _end: now + rnd(25, 50), _report: reports[ri] });
          s.events.push({ seq: ++seq, ts: Date.now(), kind: 'delegate', from: s.id, toWorker: k, text: desc });
        } else if (!tl.startsWith('_') && Math.random() < 0.3) { // demo only: steps sometimes fail, a streak gets stuck, then it cracks it
          s._streak = Math.random() < 0.55 ? (s._streak || 0) + 1 : 0; const n = s._streak;
          const mood = n === 1 ? 'oops' : n === 3 ? 'stuck' : n === 0 && s._prevStreak >= 2 ? 'eureka' : null; s._prevStreak = n;
          s.mood = { stuck: n >= 3, streak: n, turnFails: (s.mood && s.mood.turnFails || 0) + (n ? 1 : 0) };
          if (mood) s.events.push({ seq: ++seq, ts: Date.now(), kind: 'mood', mood, from: s.id });
        } else if (Math.random() < 0.25) { const line = pick(says); s.events.push({ seq: ++seq, ts: Date.now(), kind: 'say', from: s.id, text: line }); say(s, 'claude', line); }
      }
      for (const w of s.workers) {
        if (w.status === 'working' && now > w._end) { w.status = 'done'; w._gone = now + 30; s.events.push({ seq: ++seq, ts: Date.now(), kind: 'report', fromWorker: w.key, to: s.id, text: w._report }); }
        else if (w.status === 'working') { const [tl, d] = pick(tools.filter((x) => x[0] !== 'Agent')); w.tool = tl; w.detail = d; }
      }
      s.workers = s.workers.filter((w) => !(w._gone && now > w._gone));
    }
    for (const s of sess) { if (s._hist.length > 120) s._hist.splice(0, s._hist.length - 120); s.recap = demoRecap(s); s.level = Levels.levelOf(Math.floor(s.toolCount * 4 + (s._xpBonus || 0))); }
    applySessions(sess.map((s) => ({ ...s, workers: s.workers.map((w) => ({ ...w })), events: s.events.slice() })));
  }, 1000);
}

// ---------------- render loop ----------------
// ---------------- the office grows: open the annex when the pods run out ----------------
// pods needed = one per live session, plus one for every 4 more robots on that team (TEST robots don't count)
function podsNeeded() {
  const teams = new Map();
  for (const r of robots.values()) if (!r.sess.isTest && !r.dead && !r.leaveNow) teams.set(teamOf(r), (teams.get(teamOf(r)) || 0) + 1);
  let n = 0; for (const c of teams.values()) n += Math.ceil(c / 4); return n;
}
const ANNEX_FORCE = +(new URLSearchParams(location.search).get('annex') || 0); // ?annex=1|2 previews the annex
let nextGrowCheck = 0;
function growOffice(t) {
  if (t < nextGrowCheck) return; nextGrowCheck = t + 1;
  const want = Math.max(ANNEX_FORCE, podsNeeded() > pods.length ? wingStage + 1 : wingStage);
  if (want <= wingStage || !openWing(wingStage + 1)) return;
  const r = ROOMS.annex; ROOM_LABELS.annex = [(r.x0 + r.x1 + 1) / 2, 24.65];
  relocateFromLaptops(t);
  const cx = ((wingStage === 1 ? r.x0 : WING[2].x0) + r.x1 + 1) / 2 * TS, cy = 13 * TS;
  emit({ kind: 'glyph', ch: wingStage === 1 ? 'THE OFFICE IS GROWING!' : 'ANNEX EXPANDED!', x: cx, y: cy - 20, vy: -6, life: 3.5, color: '#ffd84a' });
  emit({ kind: 'glyph', ch: '+4 pods', x: cx, y: cy, vy: -6, life: 3.5, color: '#ffffff' });
  for (let i = 0; i < 60; i++) emit({ x: cx + rnd(-60, 60), y: cy + rnd(-120, 120), vx: rnd(-20, 20), vy: rnd(-50, -10), grav: 60, life: rnd(1, 2.2), color: pick(['#ffd84a', '#ff6b9d', '#62e6ff', '#7dff9a', '#ffffff']) });
  renderPanel(true);
}

let lastT = performance.now() / 1000;
function frame() {
  window.__frames = (window.__frames || 0) + 1;
  const t = performance.now() / 1000; const dt = Math.min(0.05, t - lastT); lastT = t;
  runScheduled(t);
  for (const r of robots.values()) r.update(dt, t);
  updateChatter([...robots.values()], t);
  for (const [id, r] of robots) if (r.dead) { if (r.spot && r.spot.occupant === r) r.spot.occupant = null; releaseDesk(r); robots.delete(id); renderPanel(true); }
  syncProps([...robots.values()]); updateParticles(dt);
  for (const d of desks.concat(laptops)) if (!d.occupant) d.screen = 'off'; else if (d.occupant.state !== 'work') d.screen = 'idle';

  // --- world ---
  wg.setTransform(RES, 0, 0, RES, 0, 0); wg.imageSmoothingEnabled = false;
  wg.drawImage(bgCanvas, 0, 0, WPX, HPX);
  for (const w of wallDecor) w.draw(wg, t, dt);
  const list = objects.map((o) => o);
  for (const r of robots.values()) {
    list.push({ sortY: r.y, draw: (g) => { if (r.id === selectedId || r.id === hoverId) ring(g, r, t); drawRobotShadow(g, r, t); drawRobotOutlined(g, r, t); } });
  }
  list.sort((a, b) => a.sortY - b.sortY);
  for (const o of list) o.draw(wg, t, dt);
  for (const p of particles) {
    if (p.kind === 'px') { wg.globalAlpha = 1 - p.age / p.life; R(wg, p.x, p.y, p.size, p.size, p.color); }
    else if (p.kind === 'dust') { const k = p.age / p.life; wg.globalAlpha = 0.55 * (1 - k); RR(wg, p.x - 1 - k * 2, p.y - 1 - k * 2, 2 + k * 4, 2 + k * 3, 2, '#e9e2d4'); }
  }
  wg.globalAlpha = 1;
  if (skyColors().night) { wg.fillStyle = 'rgba(18,20,70,0.3)'; wg.fillRect(0, 0, WPX, HPX); }
  drawLights(wg, t);

  // --- screen ---
  growOffice(t); if (camVW !== VW) { camVW += (VW - camVW) * (1 - Math.exp(-dt * 2.5)); if (Math.abs(VW - camVW) < 0.5) camVW = VW; }
  const fr = followId && robots.get(followId); // double-clicked robot: keep it centred as it walks
  if (fr && !fr.gone) camTarget(cam.tz, fr.x, fr.y - 16, cam.w / 2, cam.h / 2); else followId = null;
  easeCam(dt); updateCam();
  ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
  drawGrounds();
  // crisp pixels when magnifying; smooth filtering when the 2x world is shown smaller than 1:1
  // nearest-neighbour when zoomed in (crisp pixels); cheap bilinear for in-between scales; 'high' only for strong downscales (it's ~10x slower)
  const kScale = cam.s * cam.dpr / RES;
  ctx.imageSmoothingEnabled = kScale < 1.6 && Math.abs(kScale - Math.round(kScale)) > 0.04; ctx.imageSmoothingQuality = kScale < 0.6 ? 'high' : 'low';
  ctx.drawImage(world, 0, 0, Math.ceil(camVW * RES), HPX * RES, cam.ox, cam.oy, Math.ceil(camVW * RES) / RES * cam.s, HPX * cam.s);
  drawOverlay(t);
  requestAnimationFrame(frame);
}
// the lot around the building: dim pixel grass that pans/zooms with the office (no flat black bands at Fit), darker at night
const groundPat = {};
function groundTile(night) {
  const g = document.createElement('canvas'); g.width = g.height = 32; const x = g.getContext('2d');
  const [base, a, b] = night ? ['#101820', '#14202a', '#0c131a'] : ['#1f3226', '#25392c', '#1a2b20'];
  x.fillStyle = base; x.fillRect(0, 0, 32, 32);
  for (const [px, py, c] of [[3, 5, a], [4, 4, a], [5, 5, a], [19, 11, a], [20, 10, a], [11, 22, b], [12, 21, b], [27, 26, a], [28, 25, a], [24, 3, b], [7, 15, b]]) { x.fillStyle = c; x.fillRect(px, py, 1, 1); }
  return g;
}
function drawGrounds() {
  const night = skyColors().night, k = night ? 'n' : 'd';
  if (!groundPat[k]) groundPat[k] = ctx.createPattern(groundTile(night), 'repeat');
  const pat = groundPat[k]; pat.setTransform(new DOMMatrix().translateSelf(cam.ox, cam.oy).scaleSelf(cam.s)); // one grass pixel = one art pixel
  ctx.imageSmoothingEnabled = false; ctx.fillStyle = pat; ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(cam.ox + 3 * cam.s, cam.oy + 4 * cam.s, camVW * cam.s, HPX * cam.s); // the building's shadow on the lot
}
function ring(g, r, t) { // chunky selection marker: pulsing pixel ellipse + bouncing arrow
  const sel = r.id === selectedId, c = sel ? '#62e6ff' : '#ffffff', p = Math.sin(t * 5);
  g.globalAlpha = 0.75 + 0.25 * p; const rx = 11 + (sel ? p * 0.6 : 0);
  for (let a = 0; a < 40; a++) { const ang = (a / 40) * Math.PI * 2; R(g, Math.round(r.x + Math.cos(ang) * rx), Math.round(r.y + Math.sin(ang) * 4), 1, 1, c); }
  g.globalAlpha = 1;
}

// ---------------- overlay (crisp text, 90s RPG UI) ----------------
const ROOM_LABELS = { work: [5.5, 13.65], game: [31, 8.65], billiard: [28, 16.65], charge: [27, 24.65], pantry: [3.5, 24.65], lounge: [11, 24.65], meeting: [18, 24.65] };
const PIX = "'Pixelify Sans', ui-monospace, Menlo, monospace", SILK = "'Silkscreen', 'Pixelify Sans', ui-monospace, monospace";
document.fonts && ['400 16px "Pixelify Sans"', '600 16px "Pixelify Sans"', '400 16px "Silkscreen"', '700 16px "Silkscreen"'].forEach((f) => document.fonts.load(f).catch(() => {}));
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function wrapText(c, text, maxW, maxLines) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) { const tryL = cur ? cur + ' ' + w : w; if (c.measureText(tryL).width <= maxW || !cur) cur = tryL; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = fitText(c, lines[maxLines - 1] + '…', maxW); }
  return lines.map((l) => fitText(c, l, maxW));
}
// "busy 3m" / "idle 12m" / "waits 2m" for a pod sign, from real session timestamps
// short durations for signs/badges: <1m · 42m · 1h25m (under 10h) · 14h · 3d
const dur = (ms) => { const m = Math.floor(ms / 60000), h = Math.floor(m / 60); return m < 1 ? '<1m' : m < 60 ? m + 'm' : h < 10 ? h + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') + 'm' : '') : h < 24 ? h + 'h' : Math.floor(h / 24) + 'd'; };
function podSince(r) {
  const rc = r.sess.recap || {}, now = Date.now();
  if (r.status === 'waiting') return { text: r.waitSince ? 'waits ' + dur(now - r.waitSince) : 'waits', color: '#ffb347' };
  if (r.status === 'working') return rc.turnStartTs ? { text: 'busy ' + dur(now - rc.turnStartTs), color: '#7dff9a' } : null;
  const end = Math.max(r.doneAt || 0, rc.turnEndedTs || 0);
  return end ? { text: 'idle ' + dur(now - end), color: '#b9c0d4' } : null;
}
function fitText(c, text, maxW) { if (c.measureText(text).width <= maxW) return text; let s = text; while (s.length > 1 && c.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; }
const PRETTY = { _thinking: 'thinking…', _writing: 'replying…' };
// rectangle with pixel-notched corners
function notch(c, x, y, w, h, n) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  c.beginPath(); c.moveTo(x + n, y); c.lineTo(x + w - n, y); c.lineTo(x + w - n, y + n); c.lineTo(x + w, y + n); c.lineTo(x + w, y + h - n); c.lineTo(x + w - n, y + h - n); c.lineTo(x + w - n, y + h);
  c.lineTo(x + n, y + h); c.lineTo(x + n, y + h - n); c.lineTo(x, y + h - n); c.lineTo(x, y + n); c.lineTo(x + n, y + n); c.closePath();
}
// SNES-style window: dark outer line, light inner bevel, flat or gradient fill
function pixBox(c, x, y, w, h, o = {}) {
  const u = o.u || 2, bg = o.bg || '#1d2554', bd = o.border || '#e8ecff';
  c.fillStyle = 'rgba(10,6,20,0.35)'; notch(c, x - 2 * u + u, y - 2 * u + u * 1.5, w + 4 * u, h + 4 * u, 2 * u); c.fill();
  c.fillStyle = OUT; notch(c, x - 2 * u, y - 2 * u, w + 4 * u, h + 4 * u, 2 * u); c.fill();
  c.fillStyle = bd; notch(c, x - u, y - u, w + 2 * u, h + 2 * u, u); c.fill();
  if (o.grad) { const gr = c.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, o.grad[0]); gr.addColorStop(1, o.grad[1]); c.fillStyle = gr; } else c.fillStyle = bg;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  if (o.shine) { c.fillStyle = o.shine; c.fillRect(Math.round(x), Math.round(y), Math.round(w), u); }
}
// stair-stepped pixel tail pointing down to (tx, ty)
function pixTail(c, tx, ty, u, bg, bd) {
  const steps = [[3, 0], [2, 1], [1, 2]];
  for (const [hw, i] of steps) { c.fillStyle = OUT; c.fillRect(Math.round(tx - (hw + 1) * u), Math.round(ty + i * u - u), (hw * 2 + 2) * u, u * 2); }
  c.fillStyle = OUT; c.fillRect(Math.round(tx - u), Math.round(ty + 2 * u), 2 * u, 2 * u);
  for (const [hw, i] of steps) { c.fillStyle = i === 0 ? bg : bd; c.fillRect(Math.round(tx - hw * u), Math.round(ty + i * u - u), hw * 2 * u, u); }
  c.fillStyle = bg; c.fillRect(Math.round(tx - 2 * u), Math.round(ty - u), 4 * u, u);
}
function outlinedText(c, text, x, y, fill, stroke = OUT, lw = 3) { c.lineJoin = 'round'; c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(text, x, y); c.fillStyle = fill; c.fillText(text, x, y); }

function drawOverlay(t) {
  drawOverlayInner(t);
  const s = cam.s, u = Math.max(1, Math.round(s * 0.75)); drawAttention(ctx, t, s, u);
}
function drawOverlayInner(t) {
  const s = cam.s; const c = ctx; const u = s > 2.4 ? 3 : 2;
  c.textBaseline = 'middle'; c.textAlign = 'center';
  // room titles (outlined pixel text, like map names in an RPG)
  const rf = Math.round(Math.max(12, Math.min(18, 6.5 * s))); // minimums keep text readable when zoomed out (annex open)
  c.font = `700 ${rf}px ${SILK}`;
  for (const [id, [x, y]] of Object.entries(ROOM_LABELS)) {
    const R0 = ROOMS[id], txt = R0.name.toUpperCase(), roomW = (R0.x1 - R0.x0 + 1) * TS * s - 6; // never wider than its room (no run-ins when zoomed out)
    c.font = `700 ${rf}px ${SILK}`; const tw = c.measureText(txt).width; const f = tw > roomW ? Math.max(8, Math.floor(rf * roomW / tw)) : rf;
    if (f !== rf) c.font = `700 ${f}px ${SILK}`;
    const [sx, sy] = toScreen(x * TS, y * TS); c.globalAlpha = 0.85; outlinedText(c, txt, sx, sy, '#fff6e0', OUT, Math.max(3, f / 4)); c.globalAlpha = 1;
  }
  // neon wall labels
  for (const w of wallDecor) if (w.label) {
    const L = w.label; const [sx, sy] = toScreen(L.x, L.y); c.font = `700 ${Math.round(Math.max(7, L.size * s))}px ${SILK}`;
    const flick = L.glow ? 0.85 + 0.15 * Math.sin(t * 9 + Math.sin(t * 23)) : 1;
    c.globalAlpha = flick; c.shadowColor = L.color; c.shadowBlur = L.glow ? 10 : 0; c.fillStyle = L.color; c.fillText(L.text, sx, sy); c.shadowBlur = 0; c.globalAlpha = 1;
  }
  // pod nameplates
  const pf = Math.round(Math.max(12, Math.min(15, 6 * s)));
  c.font = `600 ${pf}px ${PIX}`;
  const podHits = []; // sign boxes this frame, for the hover tooltip
  for (const pod of pods) {
    const [sx, sy] = toScreen(pod.x * TS + 64, (pod.y + 2) * TS + 5);
    if (!pod.project) { c.globalAlpha = 0.35; outlinedText(c, 'open pod', sx, sy, '#e8ecf5', OUT, 3); c.globalAlpha = 1; continue; }
    const lead = robots.get(pod.project), name = (lead && (lead.sess.name || lead.sess.title)) || pod.label;
    const since = lead ? podSince(lead) : null; // how long this session has been busy / idle / waiting
    const sw = since ? c.measureText(since.text).width + pf * 0.6 : 0;
    const label = fitText(c, name, Math.max(96 * s + 20, 9 * TS * s - 14 - pf * 2) - sw); const lw = c.measureText(label).width, w = lw + pf * 2 + sw, h = pf * 1.35; // pods sit 9 tiles apart: names may use that room
    pixBox(c, sx - w / 2, sy - h / 2, w, h, { u, grad: ['#8a5634', '#6b4026'], border: '#d9a46c', shine: 'rgba(255,220,170,0.35)' });
    podHits.push({ x: sx - w / 2, y: sy - h / 2, w, h, pod, lead, name, since });
    c.fillStyle = `hsl(${pod.hue},85%,62%)`; c.fillRect(Math.round(sx - w / 2 + pf * 0.45), Math.round(sy - pf * 0.25), Math.round(pf * 0.5), Math.round(pf * 0.5));
    const lx = sx - w / 2 + pf * 1.3 + lw / 2;
    outlinedText(c, label, lx, sy + 1, '#fff6e0', '#3a2213', 3);
    if (since) outlinedText(c, since.text, lx + lw / 2 + pf * 0.6 + (sw - pf * 0.6) / 2, sy + 1, since.color, '#3a2213', 3);
  }
  // hovered/selected robot's team (lead + its workers): a small diamond in the team colour beside each teammate's head
  const fx = robots.get(hoverId) || robots.get(selectedId), fteam = fx ? teamOf(fx) : null;
  const mates = fteam ? [...robots.values()].filter((r) => !r.gone && r.alpha > 0.5 && teamOf(r) === fteam) : [];
  if (mates.length > 1) for (const r of mates) {
    const [hx, hy] = toScreen(r.x + 8, r.y - (r.sitting ? 30 : 36)); const d = Math.max(4, Math.round(2.4 * s)), bob = Math.round(Math.sin(t * 4 + r.x) * 1.5);
    const dia = (k, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(hx, hy - k + bob); c.lineTo(hx + k, hy + bob); c.lineTo(hx, hy + k + bob); c.lineTo(hx - k, hy + bob); c.closePath(); c.fill(); };
    dia(d + 2, OUT); dia(d, `hsl(${(robots.get(fteam) || r).hue},85%,62%)`); if (r === fx) dia(Math.max(1, d - 3), '#ffffff');
  }
  // status tags over working robots (blue RPG windows)
  const bf = Math.round(Math.max(11, Math.min(14, 5.6 * s)));
  c.font = `600 ${bf}px ${PIX}`;
  const tags = [];
  for (const r of robots.values()) {
    let text = null, color = '#ffffff';
    const waiting = r.status === 'waiting' && r.state === 'work';
    if (r.state === 'work' && (r.status === 'working' || r.status === 'waiting')) {
      if (waiting) continue; // the attention badge says it
      else { const scr = toolScreen(r.sess.tool, r.status); const nm = PRETTY[r.sess.tool] || r.sess.tool || 'working'; text = `${TOOL_ICON[scr] || '•'} ${nm}${r.sess.detail && s > 1.6 ? ' · ' + r.sess.detail : ''}`; }
    } else if (r.bubble) { text = r.bubble.text; color = r.bubble.color; }
    if (!text) continue;
    const stagger = r.desk && r.desk.pod && r.state === 'work' && (r.desk.x - r.desk.pod.x) % 4 === 2 ? 1 : 0;
    const [sx, sy0] = toScreen(r.x, r.y - (r.sitting ? 36 : 42) - stagger * 10); const sy = sy0 - (waiting ? Math.abs(Math.sin(t * 4)) * 4 : 0);
    const maxW = r.state === 'work' ? Math.max(50, 60 * s) : 170;
    const tx = fitText(c, text, maxW); const w = c.measureText(tx).width + bf * 0.9, h = bf * 1.25;
    const bx = clampBox(sx - w / 2, w, cam.w), by = clampBox(sy - h - u * 3, h, cam.h); // keep tags on screen near the edges
    tags.push({ r, tx, w, h, bx, by, waiting, color });
  }
  // neighbours' tags must not overlap: place from the bottom of the screen up (stable order), nudging a tag above any it would cover
  tags.sort((a, b) => b.by - a.by || a.bx - b.bx || (a.r.id < b.r.id ? -1 : 1));
  const placed = [];
  for (const g of tags) {
    for (let k = 0; k < 4; k++) {
      const hit = placed.find((p) => g.bx < p.bx + p.w + 2 && p.bx < g.bx + g.w + 2 && g.by < p.by + p.h + 2 && p.by < g.by + g.h + 2);
      if (!hit) break; g.by = Math.max(0, hit.by - g.h - 3);
    }
    placed.push(g);
    pixBox(c, g.bx, g.by, g.w, g.h, g.waiting ? { u, bg: '#ffb347', border: '#fff1d0' } : { u, grad: ['#33449a', '#18225a'], border: '#dfe6ff' });
    c.fillStyle = g.waiting ? '#3a2200' : g.color; c.fillText(g.tx, g.bx + g.w / 2, g.by + g.h / 2 + 1);
  }
  // ---- following chip (double-click a robot; drag, F or Esc stops) ----
  const fol = followId && robots.get(followId);
  if (fol) {
    c.font = `600 13px ${PIX}`; const tip = `🎥 Following ${fol.name} · Esc to stop`, tw = c.measureText(tip).width + 18;
    pixBox(c, cam.w / 2 - tw / 2, 10, tw, 22, { u: 2, grad: ['#33449a', '#18225a'], border: '#7ff3ff' });
    c.fillStyle = '#fff'; c.fillText(tip, cam.w / 2, 22);
  }
  // ---- click-to-move feedback: hovered target tile + markers + pending destinations ----
  const sel = robots.get(selectedId);
  if (sel && mouseWorld && !hoverId && !(drag && drag.moved)) {
    const [mx, my] = mouseWorld; const tx = Math.floor(mx / TS), ty = Math.floor(my / TS);
    if (mx >= 0 && my >= 0 && mx < VW && my < HPX) {
      const tile = at(tx, ty); const spotHere = spots.find((p) => (!p.occupant || p.occupant === sel) && ((p.ax === tx && p.ay === ty) || Math.hypot(p.px / TS - (tx + 0.5), (p.py - 6) / TS - (ty + 0.5)) < 1.9));
      const ok = !sel.busy && ((tile && !tile.solid) || spotHere);
      const [sx, sy] = toScreen(tx * TS, ty * TS); const ts = TS * s, pulse = 0.7 + 0.3 * Math.sin(t * 6);
      c.globalAlpha = pulse; c.fillStyle = ok ? 'rgba(125,255,154,0.18)' : 'rgba(255,107,107,0.16)'; c.fillRect(sx, sy, ts, ts);
      c.fillStyle = ok ? '#7dff9a' : '#ff6b6b'; const k = Math.max(3, ts * 0.28), lw = Math.max(2, u);
      for (const [cx, cy, dx, dy] of [[sx, sy, 1, 1], [sx + ts, sy, -1, 1], [sx, sy + ts, 1, -1], [sx + ts, sy + ts, -1, -1]]) { c.fillRect(dx > 0 ? cx : cx - k, dy > 0 ? cy : cy - lw, k, lw); c.fillRect(dx > 0 ? cx : cx - lw, dy > 0 ? cy : cy - k, lw, k); }
      c.globalAlpha = 1;
      const tip = sel.busy ? `${sel.name} is busy working` : ok ? (spotHere && spotHere.occupant !== sel ? `Send ${sel.name}: ${ACTIVITY_LABEL[spotHere.kind] || spotHere.kind}` : `Send ${sel.name} here`) : 'Can’t walk there';
      c.font = `600 13px ${PIX}`; const tw = c.measureText(tip).width + 14;
      pixBox(c, sx + ts / 2 - tw / 2, sy - 26, tw, 17, { u: 2, grad: ['#33449a', '#18225a'], border: ok ? '#9dffb4' : '#ff9a9a' });
      c.fillStyle = '#fff'; c.fillText(tip, sx + ts / 2, sy - 17);
    }
  }
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i]; if (t > m.until) { markers.splice(i, 1); continue; }
    const k = (t - m.born) / (m.until - m.born); const [sx, sy] = toScreen(m.x, m.y + 4); const e = 1 - Math.pow(1 - k, 3);
    c.globalAlpha = 1 - k; c.strokeStyle = m.ok ? '#7dff9a' : '#ff6b6b'; c.lineWidth = Math.max(2, u);
    c.beginPath(); c.ellipse(sx, sy, (4 + e * 12) * s, (1.6 + e * 4.5) * s, 0, 0, 7); c.stroke();
    if (!m.ok) { c.beginPath(); c.moveTo(sx - 5, sy - 9); c.lineTo(sx + 5, sy + 1); c.moveTo(sx + 5, sy - 9); c.lineTo(sx - 5, sy + 1); c.stroke(); }
    c.globalAlpha = 1;
  }
  for (const r of robots.values()) if (r.cmdTarget) {
    const [sx, sy] = toScreen(r.cmdTarget.x, r.cmdTarget.y); const b = Math.sin(t * 5) * 3, q = Math.max(2, u);
    c.fillStyle = OUT; c.fillRect(sx - 4 * q, sy - 14 - b - q, 8 * q, q * 5); c.fillStyle = r.pal.accent;
    for (let i = 0; i < 3; i++) c.fillRect(sx - (3 - i) * q, sy - 14 - b + i * q, (3 - i) * 2 * q, q);
    c.globalAlpha = 0.5; c.beginPath(); c.ellipse(sx, sy, 5 * s * 0.6, 2 * s * 0.6, 0, 0, 7); c.fill(); c.globalAlpha = 1;
  }

  // ---- talk lines between speakers ----
  const KIND_COL = { chat: '#c9d2ff', delegate: '#bd93f9', report: '#4cd98a', message: '#62c8ff', ask: '#ffb347', say: '#ffffff', busy: '#ff8a8a', move: '#c9d2ff', self: '#c9d2ff' };
  for (const r of robots.values()) {
    const sp = r.speech; if (!sp || !sp.to || sp.to === 'user') continue; const o = robots.get(sp.to); if (!o || o.alpha < 0.5) continue;
    const [ax, ay] = toScreen(r.x, r.y - (r.sitting ? 22 : 26)), [bx, by] = toScreen(o.x, o.y - (o.sitting ? 22 : 26));
    const mx = (ax + bx) / 2, my = Math.min(ay, by) - Math.max(18, Math.hypot(bx - ax, by - ay) * 0.25);
    const col = KIND_COL[sp.kind] || '#fff'; const fade = Math.min(1, (sp.until - t) / 0.4, (t - sp.start) / 0.2);
    const N = Math.max(8, Math.round(Math.hypot(bx - ax, by - ay) / 9)), q = Math.max(2, u);
    for (let i = 0; i <= N; i++) { // dotted pixel arc with a travelling highlight
      const v = i / N, x = (1 - v) * (1 - v) * ax + 2 * (1 - v) * v * mx + v * v * bx, y = (1 - v) * (1 - v) * ay + 2 * (1 - v) * v * my + v * v * by;
      const hot = Math.abs(((t * 0.8) % 1) - v) < 0.08;
      c.globalAlpha = fade * (hot ? 1 : 0.55); c.fillStyle = OUT; c.fillRect(Math.round(x - q), Math.round(y - q), q * 2 + 2, q * 2 + 2);
      c.fillStyle = hot ? '#ffffff' : col; c.fillRect(Math.round(x - q + 1), Math.round(y - q + 1), q * 2, q * 2);
    }
    c.globalAlpha = 1;
  }

  // ---- speech bubbles: RPG dialogue boxes ----
  const SPEECH_STYLE = { chat: ['#fffdf6', '#2a2030', '#c9c2e8'], self: ['#fffdf6', '#2a2030', '#c9c2e8'], move: ['#fffdf6', '#2a2030', '#c9c2e8'], delegate: ['#f3ebff', '#2a1a4a', '#b993f9'], report: ['#eafff1', '#0f3320', '#5fd98f'], message: ['#e8f7ff', '#0e2a3d', '#6ec8ff'], ask: ['#fff3df', '#3a2200', '#ffb347'], say: ['#ffffff', '#1a1e2e', '#9aa2ff'], busy: ['#ffe8e8', '#4a1010', '#ff8a8a'] };
  const sfz = Math.round(Math.max(12, Math.min(16, 6.4 * s))); c.font = `500 ${sfz}px ${PIX}`;
  // only robots on (or just off) screen: an off-screen speaker's bubble would otherwise be pinned to the screen edge, next to nobody
  const onScreen = (r) => { const [x, y] = toScreen(r.x, r.y); return x > -30 && x < cam.w + 30 && y > -10 && y < cam.h + 80; };
  const speakers = [...robots.values()].filter((r) => r.speech && r.alpha > 0.5 && onScreen(r)).sort((a, b) => a.y - b.y);
  // neighbours talking at once (a lead and its worker sit side by side) must not cover each other: lay out first, bottom-up, nudging a bubble above any it would hit
  const blay = new Map();
  for (const r of speakers) {
    const sp = r.speech, hasStatus = (r.state === 'work' && (r.status === 'working' || r.status === 'waiting')) || r.bubble;
    const [sx, sy0] = toScreen(r.x, r.y - (r.sitting ? 36 : 42)); const sy = sy0 - (hasStatus ? bf * 1.25 + u * 6 : 0) - u * 4;
    const lines = wrapText(c, (sp.kind === 'say' ? '💬 ' : sp.kind === 'delegate' ? '📋 ' : '') + sp.text, 210, 3), lh = Math.round(sfz * 1.2);
    const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 14, h = lines.length * lh + 8;
    blay.set(r, { sx, sy, w, h, bx: Math.max(w / 2 + 10, Math.min(cam.w - w / 2 - 10, sx)), by: Math.max(h + 12, sy) });
  }
  const bdone = [];
  for (const r of [...speakers].sort((a, b) => blay.get(b).by - blay.get(a).by || (a.id < b.id ? -1 : 1))) {
    const g = blay.get(r);
    for (let k = 0; k < 5; k++) {
      const hit = bdone.find((p) => g.bx - g.w / 2 < p.bx + p.w / 2 + 3 && p.bx - p.w / 2 < g.bx + g.w / 2 + 3 && g.by - g.h < p.by + 3 && p.by - p.h < g.by + 3);
      if (!hit) break; g.by = Math.max(g.h + 12, hit.by - hit.h - u * 3 - 4);
    }
    bdone.push(g);
  }
  for (const r of speakers) {
    const sp = r.speech; const [bg, fg, bd] = SPEECH_STYLE[sp.kind] || SPEECH_STYLE.chat;
    const hasStatus = (r.state === 'work' && (r.status === 'working' || r.status === 'waiting')) || r.bubble;
    const lift = hasStatus ? bf * 1.25 + u * 6 : 0;
    const [sx, sy0] = toScreen(r.x, r.y - (r.sitting ? 36 : 42)); const sy = sy0 - lift - u * 4;
    const prefix = sp.kind === 'say' ? '💬 ' : sp.kind === 'delegate' ? '📋 ' : '';
    const full = prefix + sp.text, typed = Math.min(full.length, Math.floor((t - sp.start) * 45) + 1); // typewriter reveal
    const lines = wrapText(c, full, 210, 3); const lh = Math.round(sfz * 1.2);
    let left = typed; const shown = lines.map((l) => { const part = l.slice(0, Math.max(0, left)); left -= l.length + 1; return part; });
    const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 14, h = lines.length * lh + 8;
    const pop = Math.min(1, (t - sp.start) / 0.18), fade = Math.min(1, (sp.until - t) / 0.35); const k = 0.6 + 0.4 * (1 - Math.pow(1 - pop, 3)) + Math.sin(pop * Math.PI) * 0.06;
    const L = blay.get(r), bx = L.bx, by = L.by; const tx = Math.max(-w / 2 + 12, Math.min(w / 2 - 12, sx - bx));
    if (by < sy - 2) { c.globalAlpha = fade * 0.8; c.fillStyle = bd; c.fillRect(Math.round(bx + tx) - 1, by + u * 3, 2, Math.max(0, sy - by - u * 3)); c.globalAlpha = 1; } // nudged up: thin line back to the speaker
    c.save(); c.globalAlpha = fade; c.translate(bx, by); c.scale(k, k);
    pixBox(c, -w / 2, -h, w, h, { u, bg, border: bd });
    pixTail(c, tx, u, u, bg, bd);
    c.textAlign = 'left'; c.fillStyle = fg; shown.forEach((l, i) => c.fillText(l, -w / 2 + 7, -h + 4 + lh * (i + 0.5) + 1));
    if (typed >= full.length && Math.floor(t * 3) % 2 && sp.kind !== 'self') { c.fillStyle = bd; const ax = w / 2 - 6, ay = -5; c.fillRect(ax - 3, ay - 2, 6, 2); c.fillRect(ax - 2, ay, 4, 1); c.fillRect(ax - 1, ay + 1, 2, 1); }
    c.textAlign = 'center'; c.restore();
  }
  // glyph particles
  for (const p of particles) if (p.kind === 'glyph') {
    const [sx, sy] = toScreen(p.x, p.y); const k = p.age / p.life; c.globalAlpha = Math.max(0, 1 - k * k);
    const pop = Math.min(1, p.age / 0.15); c.font = `700 ${Math.round(Math.max(10, 5.5 * s * (p.size || 1)) * (0.6 + 0.4 * pop))}px ${PIX}`; outlinedText(c, p.ch, sx, sy, p.color, OUT, 3);
  }
  c.globalAlpha = 1;
  // name plate on hover / select
  for (const id of new Set([hoverId, selectedId])) {
    const r = robots.get(id); if (!r) continue;
    const [sx, sy] = toScreen(r.x, r.y + 4); const nf = Math.round(Math.max(11, Math.min(15, 5.6 * s))); c.font = `600 ${nf}px ${PIX}`;
    const label = r.isWorker ? `👷 ${r.name} · ${r.sess.agentType || 'worker'}` : `${r.name} · ${r.char.arch.title}`;
    // second line: which session, and what it's doing right now (coloured by status)
    const clip = (txt, n) => (txt.length > n ? txt.slice(0, n - 1) + '…' : txt);
    const sessName = r.isWorker ? (r.sess.title || r.sess.detail || '') : (r.sess.name || r.sess.title || r.sess.project || '');
    const line2 = clip((sessName ? `“${clip(sessName, 28)}” · ` : '') + doingText(r), 60);
    const col2 = r.status === 'waiting' ? '#ffc94a' : r.status === 'working' ? '#7dff9a' : '#c9d1ee';
    const nf2 = Math.round(nf * 0.85); const w1 = c.measureText(label).width; c.font = `500 ${nf2}px ${PIX}`; const w2 = c.measureText(line2).width;
    const w = Math.max(w1, w2) + 14, h = nf * 1.3 + nf2 * 1.25;
    const bx = clampBox(sx - w / 2, w, cam.w);
    pixBox(c, bx, sy + u * 2, w, h, { u, grad: ['#33449a', '#18225a'], border: id === selectedId ? '#7ff0ff' : '#dfe6ff' });
    c.font = `600 ${nf}px ${PIX}`; c.fillStyle = '#fff'; c.fillText(label, bx + w / 2, sy + u * 2 + nf * 0.65 + 1);
    c.font = `500 ${nf2}px ${PIX}`; c.fillStyle = col2; c.fillText(line2, bx + w / 2, sy + u * 2 + nf * 1.3 + nf2 * 0.55);
  }
  // pod sign hover: the full session name (signs are often cut off) + project, time and team size
  if (mouseWorld && !hoverId && !(drag && drag.moved)) {
    const [mx, my] = toScreen(mouseWorld[0], mouseWorld[1]);
    const hit = podHits.find((p) => mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h);
    if (hit) {
      const nf = 14, nf2 = 12; c.font = `600 ${nf}px ${PIX}`;
      const lines = wrapText(c, hit.name || 'Session', 300, 3);
      const team = [...robots.values()].filter((r) => !r.gone && teamOf(r) === hit.pod.project).length;
      const line2 = [hit.lead && hit.lead.sess.project || hit.pod.label, hit.since && hit.since.text, team > 1 ? `${team} robots` : null].filter(Boolean).join(' · ');
      const w1 = Math.max(...lines.map((l) => c.measureText(l).width)); c.font = `500 ${nf2}px ${PIX}`; const w2 = c.measureText(line2).width;
      // waiting on you: the actual question / permission, so you can tell from the sign what it wants
      const ask = hit.lead && hit.lead.status === 'waiting' && hit.lead.sess.ask;
      const askText = ask ? (ask.kind === 'question' ? '❓ ' + (ask.questions?.[0]?.question || 'Has a question') : `❗ ${ask.tool || 'Permission'}: ${ask.what || ''}`) : '';
      const askLines = askText ? wrapText(c, askText, 300, 2) : [], w3 = askLines.length ? Math.max(...askLines.map((l) => c.measureText(l).width)) : 0;
      const w = Math.max(w1, w2, w3) + 18, h = lines.length * nf * 1.25 + nf2 * 1.4 + 8 + askLines.length * nf2 * 1.3 + (askLines.length ? 4 : 0);
      const bx = clampBox(hit.x + hit.w / 2 - w / 2, w, cam.w), by = clampBox(hit.y - h - 6, h, cam.h);
      pixBox(c, bx, by, w, h, { u, grad: ['#33449a', '#18225a'], border: '#d9a46c' });
      c.font = `600 ${nf}px ${PIX}`; c.fillStyle = '#fff6e0'; lines.forEach((l, i) => c.fillText(l, bx + w / 2, by + 5 + nf * 1.25 * (i + 0.5)));
      c.font = `500 ${nf2}px ${PIX}`; c.fillStyle = hit.since ? hit.since.color : '#b9c0d4'; c.fillText(line2, bx + w / 2, by + 5 + lines.length * nf * 1.25 + nf2 * 0.6);
      c.fillStyle = '#ffd08a'; askLines.forEach((l, i) => c.fillText(l, bx + w / 2, by + 9 + lines.length * nf * 1.25 + nf2 * 1.4 + nf2 * 1.3 * (i + 0.5)));
    }
    // empty desk hover: who worked here last and on what (only real departures, kept 30 min)
    const [wx, wy] = mouseWorld;
    const d = !hit && desks.find((k) => !k.occupant && k.lastUser && Date.now() - k.lastUser.at < 30 * 60e3 && wx >= k.x * TS && wx < k.x * TS + 32 && wy >= k.y * TS - 18 && wy < (k.y + 1) * TS + 12);
    if (d) {
      const L = d.lastUser, nf = 13, nf2 = 12; c.font = `600 ${nf}px ${PIX}`;
      const head = `${L.worker ? '↳ ' : ''}${L.name} worked here`, w1 = c.measureText(head).width;
      c.font = `500 ${nf2}px ${PIX}`; const task = L.task ? wrapText(c, '“' + L.task + '”', 280, 2) : [], when = 'left ' + ago(L.at);
      const w = Math.max(w1, c.measureText(when).width, ...task.map((l) => c.measureText(l).width)) + 18, h = nf * 1.4 + (task.length + 1) * nf2 * 1.3 + 8;
      const [sx, sy] = toScreen(d.x * TS + 16, d.y * TS - 18);
      const bx = clampBox(sx - w / 2, w, cam.w), by = clampBox(sy - h - 4, h, cam.h);
      pixBox(c, bx, by, w, h, { u, grad: ['#2a3150', '#161b30'], border: '#8a93b8' });
      c.font = `600 ${nf}px ${PIX}`; c.fillStyle = `hsl(${L.hue},70%,78%)`; c.fillText(head, bx + w / 2, by + 5 + nf * 0.7);
      c.font = `500 ${nf2}px ${PIX}`; c.fillStyle = '#dfe6ff'; task.forEach((l, i) => c.fillText(l, bx + w / 2, by + 5 + nf * 1.4 + nf2 * 1.3 * (i + 0.5)));
      c.fillStyle = '#9aa3c4'; c.fillText(when, bx + w / 2, by + 5 + nf * 1.4 + nf2 * 1.3 * (task.length + 0.5));
    }
  }
}

// ---------------- HUD / side panel ----------------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const ago = (ms) => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };
const portraits = new Map();
const lvChip = (r, worker) => { const v = r.sess.level; return v && !worker ? ` <span class="lv l${v.level}" title="${v.next ? `${v.xp} / ${v.next} XP to level ${v.level + 1} (active work, steps, files, workers)` : `${v.xp} XP · max level`}">Lv ${v.level}</span>` : ''; };
function portrait(r) {
  const pk = r.id + ':' + lvOf(r);
  if (portraits.has(pk)) return portraits.get(pk);
  const [c, g] = makeCanvas(26 * RES, 40 * RES); g.scale(RES, RES);
  drawRobot(g, { ...r, id: r.id, pal: r.pal, variant: r.variant, x: 13, y: 39, face: 'down', sitting: false, state: 'idle', moving: false, alpha: 1, status: 'idle', drones: [], carry: null, item: null, desk: null }, 0.5);
  const url = withOutline(c).toDataURL(); portraits.set(pk, url); return url;
}
// the session's real current step; while the robot is still walking to its seat it gets a 🚶 in front instead of hiding the step behind "Heading to desk…"
const stepText = (r) => (r.sess.tool ? `${PRETTY[r.sess.tool] || r.sess.tool}${r.sess.detail ? ' — ' + r.sess.detail : ''}` : '');
function doingText(r) {
  if (r.gone || (r.leaving && r.mode === 'leave')) return 'Clocking out';
  const lap = r.desk?.laptop && r.state === 'work' ? `💻 ${ROOMS[r.desk.room]?.name} · ` : '';
  if (r.isWorker) {
    if (r.status === 'done') return r.state === 'act' && r.activity === 'report' ? 'Reporting back to ' + (robots.get(r.parentId)?.name || 'manager') : 'Finished — heading to report';
    if (r.state !== 'work') return r.status === 'working' && stepText(r) ? '🚶 ' + stepText(r) : r.desk?.laptop ? `Grabbing a laptop seat · ${ROOMS[r.desk.room]?.name}` : 'Heading to a desk…';
    if (r.status === 'waiting') return 'Waiting for input';
    return lap + `${PRETTY[r.sess.tool] || r.sess.tool || 'Working'}${r.sess.detail ? ' — ' + r.sess.detail : ''}`;
  }
  if (r.status === 'waiting') return 'Waiting for your input';
  if (r.status === 'working') {
    if (r.state !== 'work') return stepText(r) ? '🚶 ' + stepText(r) : r.desk?.laptop ? `Grabbing a laptop seat · ${ROOMS[r.desk.room]?.name}` : 'Heading to desk…';
    const tool = PRETTY[r.sess.tool] || r.sess.tool || 'Working';
    return lap + `${tool}${r.sess.detail ? ' — ' + r.sess.detail : ''}`;
  }
  if (r.state === 'work') return 'Wrapping up';
  if (r.state === 'act' && r.activity) return ACTIVITY_LABEL[r.activity] || r.activity;
  if (r.cmdTarget) return 'Walking where you sent it';
  if (r.conv) return `Chatting with ${r.conv.partner.name}`;
  if (r.state === 'walk' && r.spot) return `Walking → ${ROOMS[r.spot.room]?.name || 'somewhere'}`;
  return 'Taking a break';
}
function renderTop() {
  const all = [...robots.values()].filter((r) => !r.gone);
  const n = (st) => all.filter((r) => r.status === st).length;
  $('stat-working').textContent = n('working'); $('stat-waiting').textContent = n('waiting'); $('stat-idle').textContent = n('idle');
  $('conn').className = 'conn ' + (connected ? 'on' : 'off'); $('conn-label').textContent = DEMO ? 'demo mode' : connected ? 'live' : 'reconnecting…';
  $('empty').hidden = all.length > 0 || !connected;
}
let lastPanel = 0;
function renderPanel(force) {
  const now = performance.now(); if (!force && now - lastPanel < 400) return; lastPanel = now;
  renderTop();
  const groups = new Map();
  for (const r of robots.values()) { const k = r.sess.projectKey; if (!groups.has(k)) groups.set(k, { name: r.sess.project, cwd: r.sess.cwd, hue: r.hue, list: [] }); groups.get(k).list.push(r); }
  let html = '';
  renderCard(force);
  // teams that need you first, then busy ones, then the rest (alphabetical within each); long-quiet teams are dimmed
  const rank = (gr) => (gr.list.some((r) => !r.gone && r.status === 'waiting') ? 0 : gr.list.some((r) => !r.gone && r.status === 'working') ? 1 : 2);
  for (const [k, gr] of [...groups].sort((a, b) => rank(a[1]) - rank(b[1]) || a[1].name.localeCompare(b[1].name))) {
    const working = gr.list.filter((r) => r.status === 'working' || r.status === 'waiting').length;
    const quiet = gr.list.every((r) => r.isWorker || r.gone || r.longIdle);
    html += `<section class="proj win${quiet ? ' quiet' : ''}"${quiet ? ' title="Quiet for over an hour"' : ''} style="--hue:${gr.hue}"><header><span class="dot"></span><span class="pname" title="${esc(gr.cwd)}">${esc(gr.name)}</span><span class="pcount">${working}/${gr.list.length} busy</span></header>`;
    const mains = gr.list.filter((r) => !r.isWorker).sort((a, b) => a.name.localeCompare(b.name));
    const orphans = gr.list.filter((r) => r.isWorker && !robots.has(r.parentId));
    const row = (r, worker) => `<button class="bot ${worker ? 'worker' : ''} ${r.id === selectedId ? 'sel' : ''}" data-id="${esc(r.id)}"><img src="${portrait(r)}" alt=""><span class="bmain"><span class="bname">${worker ? '↳ ' : ''}${esc(r.name)}${lvChip(r, worker)} <span class="btitle">${worker ? esc(r.sess.title || r.sess.agentType || '') : esc(r.char.arch.title)}</span></span>${!worker && (r.sess.name || r.sess.title) ? `<span class="bsess">“${esc(r.sess.name || r.sess.title)}”${typeof earnedBy === 'function' && earnedBy(r.id) ? ` <span class="coinchip" title="Coins this session's finished turns have earned">🪙 ${earnedBy(r.id)}</span>` : ''}</span>` : ''}<span class="bdoing">${esc(doingText(r))}</span></span><span class="chip ${r.gone ? 'idle' : r.status}">${r.gone ? 'bye' : r.status}</span></button>`;
    for (const r of mains) { html += row(r, false); for (const w of gr.list.filter((x) => x.parentId === r.id)) html += row(w, true); }
    for (const w of orphans) html += row(w, true);
    html += `</section>`;
  }
  if (!groups.size) html += `<p class="none">No robots on the floor yet.</p>`;
  if (chatLog.length) {
    html += `<section class="chatlog win"><h4>Office chatter</h4>`;
    for (const m of chatLog.slice(-30).reverse()) {
      const sess = /^(delegate|report|message|ask|say)$/.test(m.kind);
      html += `<div class="msg k-${m.kind}"><span class="who" style="color:hsl(${m.fromHue},80%,70%)">${m.worker ? '👷' : ''}${esc(m.from)}</span>${m.to ? ` <span class="arrow">→</span> <span class="to">${esc(m.to)}</span>` : ''}${sess ? ' <span class="tag">session</span>' : ''}<div class="txt">${esc(m.text)}</div></div>`;
    }
    html += `</section>`;
  }
  $('panel-body').innerHTML = html;
}
// ---------------- "needs you" cards: focus the terminal, or answer from here ----------------
const TOKEN = document.querySelector('meta[name="ro-token"]')?.content || null;
const asks = new Map(); // session id → { dialog, polled, busy, msg, draft, html }
async function termApi(action, body) {
  if (DEMO) return demoTerm(action, body);
  if (!TOKEN) return { ok: false, error: 'Terminal control is off on this server.' };
  try {
    const r = action === 'screen'
      ? await fetch(`/api/term/screen?id=${encodeURIComponent(body.id)}`, { headers: { 'X-RO-Token': TOKEN } })
      : await fetch(`/api/term/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-RO-Token': TOKEN }, body: JSON.stringify(body) });
    return await r.json();
  } catch { return { ok: false, error: 'Can’t reach the Robot Office server.' }; }
}
const needing = () => [...robots.values()].filter((r) => !r.isWorker && !r.gone && r.status === 'waiting');
async function pollAsks() {
  const list = needing();
  for (const id of asks.keys()) if (!list.some((r) => r.id === id)) asks.delete(id);
  await Promise.all(list.map(async (r) => {
    const a = asks.get(r.id) || { dialog: null, polled: false, busy: false, msg: null, draft: '' }; asks.set(r.id, a);
    if (a.busy || !(r.sess.control && r.sess.control.answer)) { a.polled = true; return; }
    const res = await termApi('screen', { id: r.id });
    a.dialog = res.ok ? res.dialog : null; a.polled = true; a.screenError = res.ok ? null : res.error;
  }));
  renderAsks();
}
function askHtml(r, a) {
  const s = r.sess, ask = s.ask, ctl = s.control || {}, d = a.dialog;
  let what = '';
  if (ask && ask.kind === 'question') what = `<div class="ask-q">${esc(ask.questions.map((q) => q.question).join(' · '))}</div>`;
  else if (ask && ask.kind === 'permission') what = `<div class="ask-q">Wants to use <b>${esc(ask.tool)}</b>${ask.what ? `<code class="ask-code">${esc(ask.what)}</code>` : ''}</div>`;
  else what = `<div class="ask-q">${esc(d && d.prompt ? d.prompt : 'Waiting for you in the terminal')}</div>`;
  if (d && d.prompt && ask && !(ask.kind === 'question' && d.prompt.includes(ask.questions[0]?.question || '\u0000'))) what += `<div class="ask-prompt">${esc(d.prompt)}</div>`;
  let opts = '';
  if (d && d.options.length) opts = `<div class="ask-opts">${d.options.map((o, i) => `<button class="opt ${i === d.selected ? 'cur' : ''}" data-choose="${i}" title="${esc(o.desc || o.label)}"${a.busy ? ' disabled' : ''}><span class="n">${i + 1}</span>${esc(o.label)}</button>`).join('')}</div>`;
  else if (ctl.answer && !a.polled) opts = `<div class="ask-note">Reading the terminal…</div>`;
  else if (ctl.answer) opts = `<div class="ask-note">${esc(a.screenError || 'No choices on screen right now.')}</div>`;
  else opts = `<div class="ask-note">${ctl.focus ? `Answer this in ${esc(ctl.app || 'your terminal')}.` : 'Answer this in your terminal.'}</div>`;
  const free = d && d.options.some((o) => /^(type something|other|no,? and tell claude)/i.test(o.label));
  const canType = ctl.answer && (!d || free);
  const ph = !d ? 'Type a reply…' : /tell claude/i.test(d.options.map((o) => o.label).join(' ')) ? 'No — tell Claude what to do instead…' : 'Or type your own answer…';
  return `<div class="ask win" data-sid="${esc(r.id)}" style="--hue:${r.hue}">
    <div class="ask-head"><img src="${portrait(r)}" alt=""><div class="ask-who"><a data-id="${esc(r.id)}">${esc(r.name)}</a><span>${esc(s.name || s.title || s.project)}</span></div>
      ${ctl.focus ? `<button class="tbtn win ask-focus" data-act="focus" title="Bring that terminal tab to the front">⤴ ${esc(ctl.app || 'Terminal')}</button>` : ''}</div>
    ${what}${opts}
    ${canType ? `<form class="ask-reply" data-act="reply"><input name="t" autocomplete="off" maxlength="2000" placeholder="${esc(ph)}" value="${esc(a.draft || '')}"${a.busy ? ' disabled' : ''}><button class="tbtn win"${a.busy ? ' disabled' : ''}>Send</button></form>` : ''}
    ${a.msg ? `<div class="ask-msg ${a.msg.ok ? 'ok' : 'err'}">${esc(a.msg.text)}</div>` : ''}
  </div>`;
}
function renderAsks() {
  const box = $('asks'), list = needing();
  for (const el of [...box.children]) if (!list.some((r) => r.id === el.dataset.sid)) el.remove();
  for (const r of list) {
    const a = asks.get(r.id) || { polled: false, draft: '' }; asks.set(r.id, a);
    const html = askHtml(r, a);
    let el = box.querySelector(`[data-sid="${CSS.escape(r.id)}"]`);
    if (el && (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) continue; // don't disturb typing
    if (el && a.html === html) continue;
    a.html = html;
    const tmp = document.createElement('div'); tmp.innerHTML = html; const fresh = tmp.firstElementChild;
    if (el) el.replaceWith(fresh); else box.appendChild(fresh);
  }
  box.hidden = !list.length;
}
async function askAction(sid, action, body) {
  const a = asks.get(sid); if (!a || a.busy) return;
  a.busy = action !== 'focus'; a.msg = action === 'focus' ? null : { ok: true, text: 'Sending…' }; renderAsks();
  const res = await termApi(action, { id: sid, ...body });
  a.busy = false;
  a.msg = res.ok ? (action === 'focus' ? (res.partial ? { ok: true, text: 'Opened the app — pick the tab yourself.' } : null) : { ok: true, text: 'Sent ✓' }) : { ok: false, text: res.error || 'Didn’t work.' };
  if (res.ok && action === 'reply') a.draft = '';
  renderAsks();
  if (action !== 'focus') setTimeout(pollAsks, 700); // multi-question prompts show the next question
}
$('asks').addEventListener('click', (e) => {
  const card = e.target.closest('.ask'); if (!card) return;
  const who = e.target.closest('[data-id]'); if (who) { focusRobot(who.dataset.id); return; }
  const c = e.target.closest('[data-choose]'); if (c) { askAction(card.dataset.sid, 'choose', { index: Number(c.dataset.choose) }); return; }
  if (e.target.closest('[data-act="focus"]')) askAction(card.dataset.sid, 'focus', {});
});
$('asks').addEventListener('submit', (e) => {
  e.preventDefault(); const card = e.target.closest('.ask'); const inp = e.target.querySelector('input');
  if (inp.value.trim()) { inp.blur(); askAction(card.dataset.sid, 'reply', { text: inp.value }); }
});
$('asks').addEventListener('input', (e) => { const card = e.target.closest('.ask'); const a = card && asks.get(card.dataset.sid); if (a) a.draft = e.target.value; });
setInterval(pollAsks, 1500);

$('panel-body').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { selectedId = null; renderPanel(true); return; }
  const f = e.target.closest('[data-focus]'); if (f) { termApi('focus', { id: f.dataset.focus }); return; }
  const b = e.target.closest('.bot, .rel a'); if (b) openRobot(b.dataset.id);
});
setInterval(() => renderPanel(true), 1000);
$('demo-btn')?.addEventListener('click', () => { location.search = '?demo=1'; });
$('fit-btn').addEventListener('click', camReset);
$('toggle-panel').addEventListener('click', () => { document.body.classList.toggle('panel-hidden'); setTimeout(resize, 0); });
window.addEventListener('keydown', (e) => { if (e.key === 'f') { followId = null; camReset(); } if (e.key === 'Escape') { if (followId) { followId = null; return; } selectedId = null; renderPanel(true); } });

connect();
renderTop();
// start once every script has run (hud.js loads after this file; the bigger world can let a frame sneak in before it)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(frame)); else requestAnimationFrame(frame);
