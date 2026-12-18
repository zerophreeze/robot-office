#!/usr/bin/env node
// Robot Office — watches Claude Code CLI transcripts and streams worker state to the browser.
// Zero dependencies. Run: node server.js  →  open http://localhost:4747
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { execFile } = require('child_process');

const PORT = Number(process.env.PORT || 4747);
const HOST = process.env.HOST || '127.0.0.1';
const CLAUDE_DIR = process.env.CLAUDE_PROJECTS_DIR || path.join(os.homedir(), '.claude', 'projects');
const ACTIVE_WINDOW_MS = Number(process.env.ACTIVE_MINUTES || 30) * 60 * 1000; // show sessions touched recently
const STALE_WORK_MS = 5 * 60 * 1000;     // "working" with no writes for this long → treat as idle
const WAIT_MS = 8 * 1000;                // pending tool with no writes for this long → probably waiting on you
const TAIL_BYTES = 16 * 1024 * 1024;          // how much history to read when first seeing a file
const PUBLIC = path.join(__dirname, 'public');
const WANTED = new Set(['user', 'assistant', 'system', 'ai-title', 'summary']);

/** sessionId → session state */
const sessions = new Map();
/** set of encoded project dir names that have a live `claude` process */
let liveDirs = new Map(); // encodedDir → count of processes

const encodeDir = (cwd) => cwd.replace(/[^a-zA-Z0-9]/g, '-');

function newSession(file, dirName) {
  return {
    id: path.basename(file, '.jsonl'),
    file,
    dirName,
    offset: 0,
    partial: '',
    cwd: null,
    rootCwd: null,
    branch: null,
    title: null,
    turnActive: false,
    pending: new Map(), // tool_use id → {name, detail, ts}
    lastTool: null,
    lastToolDetail: null,
    lastKind: null, // 'thinking' | 'text' | 'tool'
    lastEventTs: 0,
    lastWriteTs: 0,
    turnEndedTs: 0,
    turns: 0,
    toolCount: 0,
    mtime: 0,
    workers: new Map(),  // key (tool_use id) → worker
    events: [],          // recent conversation events
    lastSayTs: 0,
    owner: null,         // for sub-agent transcripts: { session, worker }
  };
}

// ---------- conversation events ----------
let EVENT_SEQ = 0;
const EVENT_FRESH_MS = 20 * 1000;
function firstSentence(t, n = 110) {
  t = String(t || '').replace(/<[^>]+>/g, ' ').replace(/[`*#>_]+/g, '').replace(/\s+/g, ' ').trim();
  const m = /^(.{12,}?[.!?])(\s|$)/.exec(t);
  return short(m ? m[1] : t, n);
}
function pushEvent(s, ev, ts) {
  if (!ts || Date.now() - ts > EVENT_FRESH_MS) return; // never replay history
  const target = s.owner ? s.owner.session : s;
  const e = { seq: ++EVENT_SEQ, ts, ...ev };
  if (s.owner) { e.fromWorker = s.owner.worker.key; delete e.from; }
  else if (!e.fromWorker) e.from = s.id;
  target.events.push(e);
  if (target.events.length > 40) target.events.splice(0, target.events.length - 40);
}
function newWorker(key, ts) {
  return { key, agentId: null, type: 'general-purpose', description: '', startedTs: ts || Date.now(), done: false, doneTs: 0, async: false, sub: null, reported: false };
}

function short(s, n = 48) {
  if (!s) return '';
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function toolDetail(name, input = {}) {
  try {
    switch (name) {
      case 'Read': case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit':
        return path.basename(input.file_path || input.notebook_path || '');
      case 'Bash': return short(input.description || input.command, 44);
      case 'Grep': return short(input.pattern, 32);
      case 'Glob': return short(input.pattern, 32);
      case 'WebFetch': return short((input.url || '').replace(/^https?:\/\//, ''), 36);
      case 'WebSearch': return short(input.query, 36);
      case 'Task': case 'Agent': return short(input.description || input.subagent_type, 36);
      case 'TodoWrite': return 'updating todos';
      default: return short(input.description || input.query || input.path || '', 36);
    }
  } catch { return ''; }
}

function isRealPrompt(content) {
  if (typeof content === 'string') {
    const t = content.trimStart();
    if (t.startsWith('<local-command') || t.startsWith('<command-') || t.startsWith('<system-reminder')) return false;
    return t.length > 0;
  }
  if (Array.isArray(content)) {
    if (content.some((c) => c && c.type === 'tool_result')) return false;
    return content.some((c) => c && (c.type === 'text' || c.type === 'image') &&
      !(c.text || '').trimStart().startsWith('<local-command') && !(c.text || '').trimStart().startsWith('<system-reminder'));
  }
  return false;
}

function applyRecord(s, r) {
  const ts = r.timestamp ? Date.parse(r.timestamp) : 0;
  if (r.cwd) { s.cwd = r.cwd; if (!s.rootCwd && encodeDir(r.cwd) === s.dirName) s.rootCwd = r.cwd; }
  if (r.gitBranch) s.branch = r.gitBranch;
  if (r.type === 'ai-title' && r.aiTitle) { s.title = r.aiTitle; return; }
  if (r.type === 'summary' && r.summary && !s.title) { s.title = r.summary; return; }
  if (r.isSidechain && !s.owner) { if (ts) s.lastEventTs = Math.max(s.lastEventTs, ts); return; }

  if (r.type === 'user' && r.message) {
    const c = r.message.content;
    if (Array.isArray(c)) {
      for (const item of c) {
        if (item && item.type === 'tool_result') {
          s.pending.delete(item.tool_use_id);
          const w = s.workers.get(item.tool_use_id);
          if (w) {
            const tur = r.toolUseResult || {};
            if (tur.isAsync || tur.status === 'async_launched') { w.async = true; if (tur.agentId) w.agentId = tur.agentId; }
            else if (!w.done) {
              w.done = true; w.doneTs = ts || Date.now();
              const txt = Array.isArray(item.content) ? (item.content.find((x) => x && x.type === 'text') || {}).text : item.content;
              pushEvent(s, { kind: 'report', fromWorker: w.key, to: s.id, text: firstSentence(txt) || 'All done!' }, ts);
            }
          }
        }
        if (item && item.type === 'text' && /\[Request interrupted by user/.test(item.text || '')) {
          s.turnActive = false; s.pending.clear(); s.turnEndedTs = ts || Date.now();
        }
      }
    }
    if (!r.isMeta && isRealPrompt(c)) {
      s.turnActive = true; s.pending.clear(); s.turns++;
      s.lastKind = 'thinking'; s.lastTool = null; s.lastToolDetail = null;
    }
    if (ts) s.lastEventTs = Math.max(s.lastEventTs, ts);
    return;
  }

  if (r.type === 'assistant' && r.message) {
    const c = r.message.content;
    if (Array.isArray(c)) {
      for (const item of c) {
        if (!item) continue;
        if (item.type === 'tool_use') {
          const detail = toolDetail(item.name, item.input);
          s.pending.set(item.id, { name: item.name, detail, ts: ts || Date.now() });
          s.lastTool = item.name; s.lastToolDetail = detail; s.lastKind = 'tool'; s.toolCount++;
          const inp = item.input || {};
          if ((item.name === 'Agent' || item.name === 'Task') && !s.owner) {
            const w = s.workers.get(item.id) || newWorker(item.id, ts);
            w.type = inp.subagent_type || w.type; w.description = inp.description || short(inp.prompt, 60) || w.description; w.async = !!inp.run_in_background || w.async;
            s.workers.set(item.id, w);
            pushEvent(s, { kind: 'delegate', toWorker: item.id, text: w.description || 'Can you take this one?' }, ts);
          } else if (item.name === 'SendMessage') {
            pushEvent(s, { kind: 'message', toAgent: inp.to || null, text: short(inp.summary || inp.message, 110) }, ts);
          } else if (s.owner && /handback|^(Report|Return)/i.test(item.name) && (inp.message || inp.report || inp.result)) {
            s.lastText = String(inp.message || inp.report || inp.result); // sub-agent's final report
          } else if (item.name === 'AskUserQuestion') {
            const q = (inp.questions && inp.questions[0] && inp.questions[0].question) || inp.question || 'Quick question for you…';
            pushEvent(s, { kind: 'ask', to: 'user', text: short(q, 110) }, ts);
          }
        } else if (item.type === 'thinking' || item.type === 'redacted_thinking') {
          s.lastKind = 'thinking';
        } else if (item.type === 'text') {
          s.lastKind = 'text';
          const txt = firstSentence(item.text);
          if (txt.length > 8 && ts - s.lastSayTs > 6000) { s.lastSayTs = ts; pushEvent(s, { kind: 'say', text: txt }, ts); }
          if (s.owner) s.lastText = item.text;
        }
      }
    }
    // assistant activity implies a turn is running (covers transcripts we started reading mid-turn)
    if (ts && ts > s.turnEndedTs) s.turnActive = true;
    if (ts) s.lastEventTs = Math.max(s.lastEventTs, ts);
    return;
  }

  if (r.type === 'system' && (r.subtype === 'turn_duration' || r.subtype === 'stop_hook_summary')) {
    s.turnActive = false; s.pending.clear(); s.turnEndedTs = ts || Date.now();
    if (ts) s.lastEventTs = Math.max(s.lastEventTs, ts);
  }
}

function readNew(s, size) {
  if (size < s.offset) { s.offset = 0; s.partial = ''; } // truncated / rewritten
  if (size === s.offset) return false;
  let start = s.offset;
  let skipFirst = false;
  if (start === 0 && size > TAIL_BYTES) { start = size - TAIL_BYTES; skipFirst = true; }
  const len = size - start;
  const buf = Buffer.alloc(len);
  let fd;
  try {
    fd = fs.openSync(s.file, 'r');
    fs.readSync(fd, buf, 0, len, start);
  } catch { return false; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
  s.offset = size;
  let text = s.partial + buf.toString('utf8');
  const lines = text.split('\n');
  s.partial = lines.pop() || '';
  if (skipFirst) lines.shift();
  for (const line of lines) {
    if (!line || line.length > 4_000_000) continue;
    const lead = /^\{"type":"([^"]+)"/.exec(line); // cheap skip for bookkeeping records
    if (lead && !WANTED.has(lead[1])) continue;
    try { applyRecord(s, JSON.parse(line)); } catch { /* ignore malformed */ }
  }
  return true;
}

function scan() {
  const now = Date.now();
  let dirs = [];
  try { dirs = fs.readdirSync(CLAUDE_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return; }
  const seen = new Set();
  for (const d of dirs) {
    const dir = path.join(CLAUDE_DIR, d.name);
    let files;
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
    let newestForDir = null;
    for (const f of files) {
      const file = path.join(dir, f);
      let st; try { st = fs.statSync(file); } catch { continue; }
      const id = f.slice(0, -6);
      const mtime = st.mtimeMs;
      if (!newestForDir || mtime > newestForDir.mtime) newestForDir = { id, file, mtime, size: st.size };
      const recent = now - mtime < ACTIVE_WINDOW_MS;
      if (!recent && !sessions.has(id)) continue;
      track(id, file, d.name, st, now);
      seen.add(id);
    }
    // a live claude process in this dir keeps its newest session in the office even if quiet
    if (newestForDir && liveDirs.has(d.name) && !seen.has(newestForDir.id)) {
      track(newestForDir.id, newestForDir.file, d.name, { size: newestForDir.size, mtimeMs: newestForDir.mtime }, now);
      seen.add(newestForDir.id);
    }
  }
  for (const [id, s] of sessions) {
    const live = liveDirs.has(s.dirName) && isNewestInDir(s);
    if (!seen.has(id) || (now - s.mtime > ACTIVE_WINDOW_MS && !live)) sessions.delete(id);
  }
}

function isNewestInDir(s) {
  for (const o of sessions.values()) if (o !== s && o.dirName === s.dirName && o.mtime > s.mtime) return false;
  return true;
}

function track(id, file, dirName, st, now) {
  let s = sessions.get(id);
  if (!s) { s = newSession(file, dirName); sessions.set(id, s); }
  if (st.mtimeMs !== s.mtime || st.size !== s.offset) {
    if (readNew(s, st.size)) s.lastWriteTs = now;
    s.mtime = st.mtimeMs;
  }
  scanWorkers(s, now);
}

// sub-agents live in <project>/<sessionId>/subagents/agent-<id>.jsonl (+ .meta.json)
const SUB_STALE_MS = 10 * 60 * 1000;
function scanWorkers(s, now) {
  const dir = path.join(path.dirname(s.file), s.id, 'subagents');
  let files; try { files = fs.readdirSync(dir); } catch { files = []; }
  for (const f of files) {
    if (!f.endsWith('.meta.json')) continue;
    const agentId = f.slice(6, -10); // agent-<id>.meta.json
    const jf = path.join(dir, `agent-${agentId}.jsonl`);
    let st; try { st = fs.statSync(jf); } catch { continue; }
    let w = [...s.workers.values()].find((x) => x.agentId === agentId);
    let meta = null;
    if (!w || !w.metaRead || st.mtimeMs !== (w.sub && w.sub.mtime)) { try { meta = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { meta = null; } }
    if (!w && meta && meta.toolUseId) w = s.workers.get(meta.toolUseId);
    if (!w) {
      if (now - st.mtimeMs > SUB_STALE_MS || (meta && meta.finished)) continue; // old news
      w = newWorker((meta && meta.toolUseId) || agentId, st.birthtimeMs || st.mtimeMs); w.async = true; s.workers.set(w.key, w);
    }
    w.agentId = agentId; w.metaRead = true;
    if (meta) { w.type = meta.agentType || w.type; w.description = w.description || meta.description || ''; }
    if (w.done && now - w.doneTs > 60000) continue;
    if (!w.sub) { w.sub = newSession(jf, s.dirName); w.sub.id = agentId; w.sub.owner = { session: s, worker: w }; }
    if (st.mtimeMs !== w.sub.mtime || st.size !== w.sub.offset) { if (readNew(w.sub, st.size)) w.sub.lastWriteTs = now; w.sub.mtime = st.mtimeMs; }
    const finished = (meta && meta.finished) || (now - st.mtimeMs > SUB_STALE_MS);
    if (finished && !w.done) {
      w.done = true; w.doneTs = Math.min(now, st.mtimeMs + 1500);
      pushEvent(s, { kind: 'report', fromWorker: w.key, to: s.id, text: firstSentence(w.sub.lastText) || 'Finished my task!' }, w.doneTs);
    }
  }
  // forget workers long finished
  for (const [k, w] of s.workers) if (w.done && now - w.doneTs > 120000) s.workers.delete(k);
}

function statusOf(s, now) {
  const quiet = now - Math.max(s.lastWriteTs || 0, s.lastEventTs || 0, s.mtime || 0);
  if (!s.turnActive) return 'idle';
  if (quiet > STALE_WORK_MS) return 'idle';
  if (s.pending.size) {
    let oldest = null;
    for (const p of s.pending.values()) if (!oldest || p.ts < oldest.ts) oldest = p;
    const longRunner = /^(Task|Agent|Bash|BashOutput|Monitor|WebFetch|WebSearch)$/.test(oldest.name);
    if (!longRunner && quiet > WAIT_MS) return 'waiting';
    if (oldest.name === 'Bash' && quiet > 45 * 1000) return 'waiting';
  }
  return 'working';
}

function projectName(s) {
  const c = s.rootCwd || s.cwd;
  if (c === os.homedir()) return '~ (home)';
  if (c) return path.basename(c) || c;
  const parts = s.dirName.split('-').filter(Boolean);
  return parts[parts.length - 1] || s.dirName;
}

const WORKER_GRACE_MS = 30 * 1000; // finished workers linger so they can report back
function workersOf(s, now) {
  const out = [];
  for (const w of s.workers.values()) {
    if (w.done && now - w.doneTs > WORKER_GRACE_MS) continue;
    if (!w.done && now - w.startedTs > ACTIVE_WINDOW_MS && !(w.sub && now - w.sub.mtime < SUB_STALE_MS)) continue;
    let status = 'working', tool = '_thinking', detail = null;
    if (w.done) { status = 'done'; tool = null; }
    else if (w.sub) {
      const st = statusOf(w.sub, now); status = st === 'idle' ? 'working' : st;
      for (const p of w.sub.pending.values()) { tool = p.name; detail = p.detail; }
      if (!w.sub.pending.size) { tool = w.sub.lastKind === 'tool' ? w.sub.lastTool : w.sub.lastKind === 'text' ? '_writing' : '_thinking'; detail = w.sub.lastKind === 'tool' ? w.sub.lastToolDetail : null; }
    }
    out.push({ key: w.key, agentId: w.agentId, type: w.type, description: w.description, status, tool, detail, async: w.async, toolCount: w.sub ? w.sub.toolCount : 0, startedTs: w.startedTs });
  }
  return out;
}

function snapshot() {
  const now = Date.now();
  const list = [];
  for (const s of sessions.values()) {
    const status = statusOf(s, now);
    let tool = null, detail = null, subagents = 0;
    for (const p of s.pending.values()) {
      if (p.name === 'Task' || p.name === 'Agent') subagents++;
      tool = p.name; detail = p.detail;
    }
    if (status === 'idle' && [...s.workers.values()].some((w) => !w.done)) { /* manager waits for its crew */ }
    if (!tool && status === 'working') {
      if (s.lastKind === 'tool') { tool = s.lastTool; detail = s.lastToolDetail; }
      else tool = s.lastKind === 'text' ? '_writing' : '_thinking';
    }
    list.push({
      id: s.id,
      project: projectName(s),
      projectKey: s.dirName,
      cwd: s.rootCwd || s.cwd,
      branch: s.branch,
      title: s.title,
      status,
      tool,
      detail,
      subagents,
      workers: workersOf(s, now),
      events: s.events.filter((e) => now - e.ts < 30000),
      turns: s.turns,
      toolCount: s.toolCount,
      live: liveDirs.has(s.dirName),
      lastActivity: Math.max(s.lastEventTs || 0, s.mtime || 0),
    });
  }
  list.sort((a, b) => a.projectKey.localeCompare(b.projectKey) || a.id.localeCompare(b.id));
  return { now, sessions: list };
}

// ---- live process detection (macOS / Linux): which dirs have a running `claude` CLI ----
function detectLive() {
  execFile('pgrep', ['-x', 'claude'], (err, out) => {
    const pids = String(out || '').trim().split(/\s+/).filter(Boolean);
    if (!pids.length) { liveDirs = new Map(); return; }
    execFile('lsof', ['-a', '-d', 'cwd', '-p', pids.join(','), '-Fn'], (err2, out2) => {
      const m = new Map();
      for (const line of String(out2 || '').split('\n')) {
        if (line.startsWith('n/')) { const k = encodeDir(line.slice(1)); m.set(k, (m.get(k) || 0) + 1); }
      }
      liveDirs = m;
    });
  });
}

// ---- HTTP + SSE ----
const clients = new Set();
let lastPayload = '';
function broadcast(force) {
  const payload = JSON.stringify(snapshot());
  const body = payload.replace(/"now":\d+,/, '');
  if (!force && body === lastPayload) return;
  lastPayload = body;
  for (const res of clients) res.write(`data: ${payload}\n\n`);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`retry: 2000\ndata: ${JSON.stringify(snapshot())}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/api/state') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(snapshot()));
    return;
  }
  let p = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

detectLive();
scan();
setInterval(() => { scan(); broadcast(false); }, 1000);
setInterval(() => broadcast(true), 10000); // keepalive + refresh relative timers
setInterval(detectLive, 10000);

server.listen(PORT, HOST, () => {
  console.log(`\n  🤖  Robot Office is open at  http://localhost:${PORT}\n`);
  console.log(`  watching ${CLAUDE_DIR}`);
  console.log(`  (sessions active in the last ${ACTIVE_WINDOW_MS / 60000} min, plus any with a running claude process)\n`);
});
