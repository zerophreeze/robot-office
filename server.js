#!/usr/bin/env node
// Robot Office — watches Claude Code CLI transcripts and streams worker state to the browser.
// Zero dependencies. Run: node server.js  →  open http://localhost:4747
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { execFile } = require('child_process');
const crypto = require('crypto');
const term = require('./terminal');
const Levels = require('./public/levels.js');

const PORT = Number(process.env.PORT || 4747);
const HOST = process.env.HOST || '127.0.0.1';
const CLAUDE_DIR = process.env.CLAUDE_PROJECTS_DIR || path.join(os.homedir(), '.claude', 'projects');
const ACTIVE_WINDOW_MS = Number(process.env.ACTIVE_MINUTES || 30) * 60 * 1000; // show sessions touched recently
const STALE_WORK_MS = 5 * 60 * 1000;     // "working" with no writes for this long → treat as idle
const WAIT_MS = 8 * 1000;                // pending tool with no writes for this long → probably waiting on you
const TAIL_BYTES = 16 * 1024 * 1024;          // how much history to read when first seeing a file
const PUBLIC = path.join(__dirname, 'public');
const WANTED = new Set(['user', 'assistant', 'system', 'ai-title', 'custom-title', 'summary']);
const SESS_DIR = process.env.CLAUDE_SESSIONS_DIR || path.join(os.homedir(), '.claude', 'sessions');
// Terminal control (focus / answer) is only offered to a browser on this machine.
const LOOPBACK = /^(127\.|::1$|localhost$)/.test(HOST);
const CONTROL = process.env.ROBOT_OFFICE_CONTROL === '0' ? false : LOOPBACK || process.env.ROBOT_OFFICE_CONTROL === '1';
const TOKEN = crypto.randomBytes(18).toString('hex');

/** sessionId → session state */
const sessions = new Map();
/** set of encoded project dir names that have a live `claude` process */
let liveDirs = new Map(); // encodedDir → count of processes
/** running Claude Code processes, from ~/.claude/sessions/<pid>.json: sessionId → { pid, name, nameSource, status, cwd } */
let procs = new Map();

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
    customTitle: null,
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
    // "where was I?" recap + readable history
    hist: [],            // [{ k: 'you'|'claude'|'step'|'ask'|'note', text, tool?, ts }]
    goal: null, lastPrompt: null, lastPromptTs: 0, lastAnswer: null, lastAnswerTs: 0,
    files: new Map(),    // path → { n, ts }
    todos: null,         // [{ text, status }]
    turnStartTs: 0,
    xp: Levels.newXp(),  // level XP from the part of the transcript read live
    xpPre: null,         // XP from the skipped start of a long transcript (filled in the background)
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
// real feelings from real results: a step failed, it keeps failing (stuck), it finally works, you said no
function moodOnResult(s, item, rtxt, ts) {
  if (item.is_error && /doesn't want to proceed|rejected|denied/i.test(rtxt)) { s.failStreak = 0; pushEvent(s, { kind: 'mood', mood: 'sad' }, ts); return; }
  if (item.is_error) {
    s.failStreak = (s.failStreak || 0) + 1; s.turnFails = (s.turnFails || 0) + 1;
    if (s.failStreak === 1) pushEvent(s, { kind: 'mood', mood: 'oops' }, ts);
    else if (s.failStreak % 4 === 3) pushEvent(s, { kind: 'mood', mood: 'stuck', n: s.failStreak }, ts); // 3rd, 7th, 11th… failure in a row
    return;
  }
  if (s.failStreak >= 2) pushEvent(s, { kind: 'mood', mood: 'eureka', n: s.failStreak }, ts);
  else if (s.failStreak === 1) pushEvent(s, { kind: 'mood', mood: 'relief' }, ts);
  s.failStreak = 0;
}
const moodOf = (s) => ({ stuck: (s.failStreak || 0) >= 3 && s.turnActive, streak: s.failStreak || 0, turnFails: s.turnFails || 0 });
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

// ---------- readable history ----------
const HIST_MAX = 120;
function addHist(s, e, ts) {
  if (s.owner) return;
  const last = s.hist[s.hist.length - 1];
  if (last && last.k === e.k && last.text === e.text && last.tool === e.tool) return; // re-read duplicates
  s.hist.push({ ...e, ts: ts || 0 });
  if (s.hist.length > HIST_MAX) s.hist.splice(0, s.hist.length - HIST_MAX);
}
function promptText(content) {
  const parts = typeof content === 'string' ? [content] : Array.isArray(content) ? content.filter((c) => c && c.type === 'text').map((c) => c.text || '') : [];
  let t = parts.join('\n');
  if (/^\s*<(task-notification|local-command|command-|bash-|system)/.test(t) || /^\s*\[Request interrupted/.test(t)) return '';
  t = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/<(command|local-command)[^>]*>[\s\S]*?<\/\1[^>]*>/g, '').trim();
  if (Array.isArray(content) && content.some((c) => c && c.type === 'image')) t = (t ? t + ' ' : '') + '🖼️';
  return t.length > 4000 ? t.slice(0, 3999) + '…' : t;
}
const cap = (t, n) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// one plain-language line per tool step
function stepText(name, input = {}) {
  const base = (p) => path.basename(String(p || ''));
  switch (name) {
    case 'Bash': return input.description ? cap(input.description, 90) : 'Ran ' + cap(input.command, 80);
    case 'Edit': case 'MultiEdit': return 'Edited ' + base(input.file_path);
    case 'Write': return 'Wrote ' + base(input.file_path);
    case 'NotebookEdit': return 'Edited ' + base(input.notebook_path);
    case 'Read': return 'Read ' + base(input.file_path);
    case 'Grep': return `Searched for “${cap(input.pattern, 40)}”`;
    case 'Glob': return `Looked for ${cap(input.pattern, 40)}`;
    case 'WebSearch': return `Searched the web: ${cap(input.query, 60)}`;
    case 'WebFetch': return 'Opened ' + cap(String(input.url || '').replace(/^https?:\/\//, ''), 60);
    case 'Agent': case 'Task': return 'Sent a worker: ' + cap(input.description || input.subagent_type, 60);
    case 'TodoWrite': return 'Updated the to-do list';
    case 'AskUserQuestion': return 'Asked you a question';
    case 'SendMessage': return 'Messaged ' + cap(input.to, 30);
    case 'Skill': return 'Used skill ' + cap(input.skill, 40);
    default: { const d = toolDetail(name, input); return (name.startsWith('mcp__') ? name.split('__').slice(1).join(' › ') : name) + (d ? ': ' + d : ''); }
  }
}

// what a pending tool would need from you, for the "needs you" card
function askInfo(name, input) {
  try {
    if (name === 'AskUserQuestion') return { kind: 'question', questions: (input.questions || []).slice(0, 4).map((q) => ({ question: short(q.question, 240), header: short(q.header, 30), multiSelect: !!q.multiSelect, options: (q.options || []).slice(0, 6).map((o) => ({ label: short(o.label, 80), desc: short(o.description, 140) })) })) };
    const what = name === 'Bash' ? input.command : input.file_path || input.notebook_path || input.url || input.query || input.pattern || input.path || input.description || '';
    return { kind: 'permission', tool: name, what: short(what, 300) };
  } catch { return null; }
}

function startTurn(s, txt, ts) {
  if (txt && !s.owner) { if (!s.goal && s.fromStart) s.goal = txt; s.lastPrompt = txt; s.lastPromptTs = ts; addHist(s, { k: 'you', text: txt }, ts); }
  s.cmdTurn = null; s.turnStartTs = ts || Date.now(); s.turnFails = 0; s.failStreak = 0;
  s.turnActive = true; s.pending.clear(); s.turns++;
  s.lastKind = 'thinking'; s.lastTool = null; s.lastToolDetail = null;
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
  if (r.type === 'custom-title' && r.customTitle) { s.customTitle = r.customTitle; return; }
  if (r.type === 'ai-title' && r.aiTitle) { s.title = r.aiTitle; return; }
  if (r.type === 'summary' && r.summary && !s.title) { s.title = r.summary; return; }
  if (r.isSidechain && !s.owner) { if (ts) s.lastEventTs = Math.max(s.lastEventTs, ts); return; }
  if (!s.owner) Levels.addRecord(s.xp, r, r.type === 'user' && !r.isMeta && !!r.message && isRealPrompt(r.message.content));

  if (r.type === 'user' && r.message) {
    const c = r.message.content;
    if (Array.isArray(c)) {
      for (const item of c) {
        if (item && item.type === 'tool_result') {
          const was = s.pending.get(item.tool_use_id);
          const rtxt = Array.isArray(item.content) ? (item.content.find((x) => x && x.type === 'text') || {}).text : item.content;
          if (was && was.name === 'AskUserQuestion' && /answered/i.test(String(rtxt || ''))) {
            const ans = String(rtxt).match(/"[^"]*"="[^"]*"/g);
            addHist(s, { k: 'you', text: ans ? ans.map((a) => a.split('"="')[1].replace(/"$/, '')).join(' · ') : 'Answered' }, ts);
          } else if (item.is_error && /doesn't want to proceed|rejected|denied/i.test(String(rtxt || ''))) addHist(s, { k: 'note', text: 'You said no to: ' + (was ? stepText(was.name, was.input) : 'a step') }, ts);
          moodOnResult(s, item, String(rtxt || ''), ts);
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
          s.failStreak = 0; pushEvent(s, { kind: 'mood', mood: 'startled' }, ts);
        }
      }
    }
    if (!r.isMeta && isRealPrompt(c)) startTurn(s, promptText(c), ts);
    else if (!r.isMeta) { // a slash command (e.g. /loop, a skill) starts a turn only if Claude answers it; local ones (/model, /clear) reply with <local-command-stdout>
      const raw = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x && x.type === 'text' && x.text) || '').join('') : '';
      const t0 = raw.trimStart();
      if (t0.startsWith('<command-')) { // keep the command and the start of its arguments ("/loop tidy up"), so the recap says which one it was
        const name = (t0.match(/<command-name>([^<]*)<\/command-name>/) || [])[1], args = ((t0.match(/<command-args>([\s\S]*?)<\/command-args>/) || [])[1] || '').replace(/\s+/g, ' ').trim();
        s.cmdTurn = { ts: ts || Date.now(), text: name ? name.trim() + (args ? ' ' + (args.length > 200 ? args.slice(0, 199) + '…' : args) : '') : null };
      }
      else if (t0.startsWith('<local-command')) s.cmdTurn = null;
    }
    if (ts) s.lastEventTs = Math.max(s.lastEventTs, ts);
    return;
  }

  if (r.type === 'assistant' && r.message) {
    if (s.cmdTurn) { const k = s.cmdTurn; s.cmdTurn = null; startTurn(s, k.text, k.ts); }
    const c = r.message.content;
    if (Array.isArray(c)) {
      for (const item of c) {
        if (!item) continue;
        if (item.type === 'tool_use') {
          const detail = toolDetail(item.name, item.input);
          s.pending.set(item.id, { name: item.name, detail, ts: ts || Date.now(), ask: askInfo(item.name, item.input || {}), input: item.name === 'AskUserQuestion' ? null : item.input });
          if (!s.owner) {
            const inp0 = item.input || {};
            if (item.name === 'AskUserQuestion') addHist(s, { k: 'ask', text: ((inp0.questions || [])[0] || {}).question || 'Question' }, ts);
            else if (!/^(ToolSearch|TaskStop|TaskOutput|BashOutput|ScheduleWakeup)$/.test(item.name)) addHist(s, { k: 'step', tool: item.name, text: stepText(item.name, inp0) }, ts);
            const fp = /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(item.name) && (inp0.file_path || inp0.notebook_path);
            if (fp) { const f = s.files.get(fp) || { n: 0, ts: 0 }; f.n++; f.ts = ts || Date.now(); s.files.set(fp, f); }
            if (item.name === 'TodoWrite' && Array.isArray(inp0.todos)) s.todos = inp0.todos.slice(0, 20).map((t) => ({ text: cap(t.content || t.activeForm, 120), status: t.status || 'pending' }));
          }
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
          if (!s.owner && item.text && item.text.trim()) { const full = cap(item.text, 6000); s.lastAnswer = full; s.lastAnswerTs = ts; addHist(s, { k: 'claude', text: full }, ts); }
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
  if (s.offset === 0) s.fromStart = !skipFirst;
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
  if (skipFirst) { lines.shift(); xpPrefix(s, start); }
  for (const line of lines) {
    if (!line || line.length > 4_000_000) continue;
    const lead = /^\{"type":"([^"]+)"/.exec(line); // cheap skip for bookkeeping records
    // Claude Code writes a cost-state record when the session exits; a new prompt after it means it was resumed
    if (lead) { if (lead[1] === 'cost-state') s.exited = true; else if (lead[1] === 'user' || lead[1] === 'assistant') s.exited = false; }
    if (lead && !WANTED.has(lead[1])) continue;
    try { applyRecord(s, JSON.parse(line)); } catch { /* ignore malformed */ }
  }
  return true;
}

// a long transcript is only tail-read for the office; count level XP over the skipped start in the background
function xpPrefix(s, end) {
  if (s.owner || s.xpPre) return;
  const acc = Levels.newXp(); s.xpPre = { acc, done: false };
  const rl = require('readline').createInterface({ input: fs.createReadStream(s.file, { start: 0, end: end - 1 }), crlfDelay: Infinity });
  rl.on('line', (line) => {
    const lead = /^\{"type":"([^"]+)"/.exec(line); // bookkeeping records lead with their type; messages don't
    if ((lead && lead[1] !== 'user' && lead[1] !== 'assistant') || line.length > 4_000_000) return;
    if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"')) return;
    try {
      const r = JSON.parse(line); if (r.isSidechain) return;
      Levels.addRecord(acc, r, r.type === 'user' && !r.isMeta && !!r.message && isRealPrompt(r.message.content));
    } catch {}
  });
  rl.on('close', () => { s.xpPre.done = true; });
  rl.on('error', () => { s.xpPre.done = true; });
}
function levelInfo(s) {
  if (s.xpPre && !s.xpPre.done) return null; // not known yet: don't show a low level that then jumps
  return Levels.levelOf(Levels.xpOf(s.xp, s.xpPre && s.xpPre.acc));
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
  // every running claude process keeps its session in the office, however quiet
  for (const [sid, p] of procs) {
    if (seen.has(sid)) continue;
    const file = findTranscript(sid, p.cwd);
    if (!file) continue;
    let st; try { st = fs.statSync(file); } catch { continue; }
    track(sid, file, path.basename(path.dirname(file)), st, now); seen.add(sid);
  }
  for (const [id, s] of sessions) {
    if (procs.has(id)) { s.hadProc = true; s.goneSince = 0; }
    else if (s.hadProc && !s.goneSince) s.goneSince = now;
    const live = isLive(id, s);
    if (!seen.has(id) || (now - s.mtime > ACTIVE_WINDOW_MS && !live)) sessions.delete(id);
  }
}

const transcriptCache = new Map();
function findTranscript(sid, cwd) {
  if (transcriptCache.has(sid)) return transcriptCache.get(sid);
  let file = cwd ? path.join(CLAUDE_DIR, encodeDir(cwd), sid + '.jsonl') : null;
  if (!file || !fs.existsSync(file)) {
    file = null;
    try { for (const d of fs.readdirSync(CLAUDE_DIR)) { const f = path.join(CLAUDE_DIR, d, sid + '.jsonl'); if (fs.existsSync(f)) { file = f; break; } } } catch {}
  }
  if (file) transcriptCache.set(sid, file);
  return file;
}

// a session is live if its own process is running; with older Claude Code (no session files) fall back to
// "a claude is running in this folder" for the folder's newest session only
const isLive = (id, s) => procs.has(id) || (liveDirs.has(s.dirName) && isNewestInDir(s));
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
  const p = !s.owner && procs.get(s.id);
  if (p && p.status === 'waiting') return 'waiting';
  if (p && p.status === 'idle') return 'idle';
  if (p && p.status === 'busy') return 'working';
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

function recapOf(s) {
  const files = [...s.files].sort((a, b) => b[1].ts - a[1].ts);
  const steps = s.hist.filter((h) => h.k === 'step' && h.ts >= (s.turnStartTs || 0)).slice(-5).map((h) => ({ tool: h.tool, text: h.text }));
  const todos = s.todos ? { done: s.todos.filter((t) => t.status === 'completed').length, total: s.todos.length, current: (s.todos.find((t) => t.status === 'in_progress') || {}).text || null, items: s.todos } : null;
  return {
    goal: cap(s.goal, 280), lastPrompt: s.lastPrompt && s.lastPrompt !== s.goal ? cap(s.lastPrompt, 280) : null, lastPromptTs: s.lastPromptTs,
    lastAnswer: cap(s.lastAnswer, 700), lastAnswerTs: s.lastAnswerTs, turnStartTs: s.turnStartTs, turnEndedTs: s.turnEndedTs, turnActive: s.turnActive,
    steps, files: files.slice(0, 8).map(([p, f]) => ({ name: path.basename(p), path: p, n: f.n })), fileCount: files.length, todos,
  };
}

// the name Claude Code shows for the session: /rename > its own name > AI title > summary
function sessionName(s) {
  const p = procs.get(s.id);
  if (s.customTitle) return s.customTitle;
  if (p && p.name && p.nameSource !== 'derived') return p.name;
  return s.title || (p && p.name) || null;
}
function askOf(s) {
  let oldest = null;
  for (const p of s.pending.values()) if (p.ask && (!oldest || p.ts < oldest.ts || p.ask.kind === 'question')) oldest = p;
  return oldest ? oldest.ask : null;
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
    out.push({ key: w.key, agentId: w.agentId, type: w.type, description: w.description, status, tool, detail, async: w.async, toolCount: w.sub ? w.sub.toolCount : 0, startedTs: w.startedTs, mood: w.sub && !w.done ? moodOf(w.sub) : null });
  }
  return out;
}

// a session has ended when its claude process went away (5 s grace for a session file being rewritten)
// or, with no process seen, when the transcript's last word is Claude Code's exit record
function hasEnded(s, now) {
  if (procs.has(s.id)) return false;
  if (s.hadProc) return s.goneSince > 0 && now - s.goneSince > 5000;
  return !!s.exited;
}

function snapshot() {
  const now = Date.now();
  const list = [];
  for (const s of sessions.values()) {
    if (hasEnded(s, now)) continue; // the robot goes home when its session exits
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
      name: sessionName(s),
      status,
      ask: status === 'waiting' ? askOf(s) : null,
      recap: recapOf(s),
      pid: (procs.get(s.id) || {}).pid || null,
      control: CONTROL && procs.has(s.id) ? (controlCache.get(s.id) || null) : null,
      tool,
      detail,
      subagents,
      workers: workersOf(s, now),
      events: s.events.filter((e) => now - e.ts < 30000),
      turns: s.turns,
      toolCount: s.toolCount,
      level: levelInfo(s),
      mood: moodOf(s),
      live: isLive(s.id, s),
      lastActivity: Math.max(s.lastEventTs || 0, s.mtime || 0),
    });
  }
  list.sort((a, b) => a.projectKey.localeCompare(b.projectKey) || a.id.localeCompare(b.id));
  return { now, sessions: list };
}

// ---- live process detection ----
// Claude Code writes ~/.claude/sessions/<pid>.json for every running session (id, name, status).
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function readProcs() {
  let files; try { files = fs.readdirSync(SESS_DIR).filter((f) => /^\d+\.json$/.test(f)); } catch { procs = new Map(); return; }
  const m = new Map();
  for (const f of files) {
    let d; try { d = JSON.parse(fs.readFileSync(path.join(SESS_DIR, f), 'utf8')); } catch { continue; }
    if (!d || !d.sessionId || !d.pid || !alive(d.pid)) continue;
    m.set(d.sessionId, { pid: d.pid, name: d.name || null, nameSource: d.nameSource || null, status: d.status || null, cwd: d.cwd || null });
  }
  procs = m;
}
// what each running session's terminal supports (focus / answer), refreshed in the background
const controlCache = new Map();
async function refreshControl() {
  if (!CONTROL) return;
  for (const [sid, p] of procs) {
    const h = await term.hostOf(p.pid).catch(() => null);
    controlCache.set(sid, term.capabilities(h));
  }
  for (const sid of controlCache.keys()) if (!procs.has(sid)) controlCache.delete(sid);
}
// older Claude Code versions without session files: which folders have a running `claude`
function detectLive() {
  execFile('ps', ['-axo', 'pid=,comm='], (err, out) => {
    const pids = String(out || '').split('\n').map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && path.basename(m[2]) === 'claude').map((m) => m[1]);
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

// ---- terminal control: /api/term/{screen,focus,choose,reply} ----
// Only for a page this server served (secret token), on this machine (Host check stops DNS rebinding,
// Origin check stops other websites), and only for sessions with a running process.
function sendJson(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
const hostOk = (h) => new RegExp(`^(localhost|127\\.0\\.0\\.1|\\[::1\\]):${PORT}$`).test(h || '') || (!LOOPBACK && CONTROL);
function handleControl(req, res, url) {
  if (!CONTROL) return sendJson(res, 403, { ok: false, error: 'Terminal control is off.' });
  if (!hostOk(req.headers.host)) return sendJson(res, 403, { ok: false, error: 'Bad host.' });
  const origin = req.headers.origin; if (origin && origin !== `http://${req.headers.host}`) return sendJson(res, 403, { ok: false, error: 'Bad origin.' });
  const tok = String(req.headers['x-ro-token'] || '');
  if (tok.length !== TOKEN.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(TOKEN))) return sendJson(res, 403, { ok: false, error: 'Reload the page.' });
  const action = url.pathname.slice('/api/term/'.length);
  const go = async (body) => {
    const p = procs.get(String(body.id || ''));
    if (!p) return sendJson(res, 404, { ok: false, error: 'That session isn’t running any more.' });
    const h = await term.hostOf(p.pid);
    let out;
    if (action === 'screen') { const r = await term.readScreen(h); out = r.ok ? { ok: true, dialog: term.parseDialog(r.text) } : r; }
    else if (req.method !== 'POST') return sendJson(res, 405, { ok: false });
    else if (action === 'focus') out = await term.focus(h);
    else if (action === 'choose') out = await term.choose(h, Number(body.index));
    else if (action === 'reply') out = await term.reply(h, body.text);
    else return sendJson(res, 404, { ok: false });
    if (action !== 'screen') console.log(`  ⌨  ${action} → session ${String(body.id).slice(0, 8)} (${out.ok ? 'ok' : out.error})`);
    sendJson(res, out.ok ? 200 : 409, out);
  };
  if (req.method === 'GET') { go(Object.fromEntries(url.searchParams)).catch((e) => sendJson(res, 500, { ok: false, error: e.message })); return; }
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false });
  if (!/^application\/json/.test(req.headers['content-type'] || '')) return sendJson(res, 415, { ok: false });
  let raw = ''; req.on('data', (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
  req.on('end', () => { let b; try { b = JSON.parse(raw); } catch { return sendJson(res, 400, { ok: false }); } go(b).catch((e) => sendJson(res, 500, { ok: false, error: e.message })); });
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
  if (url.pathname.startsWith('/api/term/')) { handleControl(req, res, url); return; }
  if (url.pathname === '/api/session') {
    if (LOOPBACK && !hostOk(req.headers.host)) return sendJson(res, 403, { ok: false, error: 'Bad host.' });
    const s = sessions.get(url.searchParams.get('id') || '');
    if (!s) return sendJson(res, 404, { ok: false, error: 'No such session.' });
    return sendJson(res, 200, { ok: true, hist: s.hist.slice(-80) });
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
    if (p === '/index.html' && CONTROL) data = Buffer.from(String(data).replace('</head>', `<meta name="ro-token" content="${TOKEN}">\n</head>`));
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

readProcs();
detectLive();
scan();
refreshControl();
setInterval(() => { readProcs(); scan(); broadcast(false); }, 1000);
setInterval(refreshControl, 5000);
setInterval(() => broadcast(true), 10000); // keepalive + refresh relative timers
setInterval(detectLive, 10000);

server.listen(PORT, HOST, () => {
  console.log(`\n  🤖  Robot Office is open at  http://localhost:${PORT}\n`);
  console.log(`  watching ${CLAUDE_DIR}`);
  console.log(`  (sessions active in the last ${ACTIVE_WINDOW_MS / 60000} min, plus any with a running claude process)\n`);
});
