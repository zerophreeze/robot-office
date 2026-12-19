// Terminal bridge: find the terminal tab a Claude Code process lives in, bring it to the front,
// read what's on screen and type into it. Supports Terminal.app and iTerm2 (macOS, via AppleScript)
// and tmux (any OS). Other terminal apps can only be brought to the front.
'use strict';

const { execFile } = require('child_process');

const run = (cmd, args, timeout = 4000) => new Promise((resolve) => {
  execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, out, errOut) => resolve({ ok: !err, out: String(out || ''), err: err ? String(errOut || err.message) : '' }));
});
// AppleScript gets its inputs through argv, never by splicing text into the script.
const osa = (script, args = [], timeout) => run('osascript', ['-e', script, ...args.map(String)], timeout);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- where does a process live? ----------
const hostCache = new Map(); // pid → { at, host }
async function processTable() {
  const r = await run('ps', ['-axo', 'pid=,ppid=,tty=,comm=']);
  const t = new Map();
  for (const line of r.out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (m) t.set(Number(m[1]), { ppid: Number(m[2]), tty: m[3], comm: m[4] });
  }
  return t;
}
function appOf(table, pid) {
  let tmux = false, app = null, appPath = null;
  for (let p = pid, i = 0; p > 1 && i < 40; i++) {
    const e = table.get(p); if (!e) break;
    if (/(^|\/)tmux/.test(e.comm)) tmux = true;
    const m = /^(.*?\/([^/]+)\.app)\/Contents\/MacOS\//.exec(e.comm);
    if (m && !/Helper/.test(m[2])) { appPath = m[1]; app = m[2]; }
    else if (m && !app) { appPath = m[1]; app = m[2]; } // e.g. "Code Helper" → keep looking for the outer app
    p = e.ppid;
  }
  // a helper inside a bigger app bundle (VS Code, Cursor…): use the outermost .app
  if (appPath) { const outer = /^(.*?\.app)\//.exec(appPath + '/'); if (outer) { appPath = outer[1]; app = appPath.split('/').pop().replace(/\.app$/, ''); } }
  return { tmux, app, appPath };
}

async function hostOf(pid) {
  const c = hostCache.get(pid);
  if (c && Date.now() - c.at < 15000) return c.host;
  const table = await processTable();
  const me = table.get(pid);
  let host = null;
  if (me) {
    const tty = me.tty && me.tty !== '??' ? '/dev/' + me.tty.replace(/^\/dev\//, '') : null;
    const a = appOf(table, pid);
    host = { pid, tty, app: a.app, appPath: a.appPath, tmux: null };
    if (a.tmux && tty) {
      // inside tmux: find our pane, and the client (and its terminal app) currently showing that session
      const panes = await run('tmux', ['list-panes', '-a', '-F', '#{pane_tty}\t#{pane_id}\t#{session_name}']);
      const pane = panes.out.split('\n').map((l) => l.split('\t')).find((x) => x[0] === tty);
      if (pane) {
        host.tmux = { pane: pane[1], session: pane[2] };
        const cl = await run('tmux', ['list-clients', '-F', '#{client_pid}\t#{client_tty}\t#{client_session}']);
        const client = cl.out.split('\n').map((l) => l.split('\t')).find((x) => x[2] === pane[2]) || cl.out.split('\n').map((l) => l.split('\t')).find((x) => x[0]);
        if (client && client[0]) {
          const ca = appOf(table, Number(client[0]));
          host.tmux.clientTty = client[1]; host.app = ca.app; host.appPath = ca.appPath;
        }
      }
    }
  }
  hostCache.set(pid, { at: Date.now(), host });
  return host;
}

const KIND = (h) => !h ? null : h.tmux ? 'tmux' : process.platform !== 'darwin' ? null : h.app === 'Terminal' ? 'terminal' : /^iTerm/.test(h.app || '') ? 'iterm' : null;
function capabilities(h) {
  const k = KIND(h);
  return { focus: !!(h && (k || (process.platform === 'darwin' && h.appPath))), answer: !!k, app: h ? (h.tmux ? `tmux · ${h.app || 'terminal'}` : h.app) : null };
}

// ---------- AppleScript snippets ----------
// One script per app: argv = {tty, action, text}. The work happens inside the loop on real tab
// references (AppleScript's "contents of" would otherwise just dereference a variable).
const AS_TERMINAL = `
on run argv
  set t to item 1 of argv
  set act to item 2 of argv
  tell application "Terminal"
    repeat with w in windows
      set wid to id of w
      set n to count of tabs of w
      repeat with i from 1 to n
        set tb to tab i of window id wid
        if tty of tb is t then
          if act is "read" then return "@@RO@@" & (contents of tab i of window id wid)
          if act is "type" then
            do script (item 3 of argv) in tb
            return "ok"
          end if
          set selected of tb to true
          set index of w to 1
          activate
          return "ok"
        end if
      end repeat
    end repeat
  end tell
  return "@@RO_NOTFOUND@@"
end run`;
const AS_ITERM = `
on run argv
  set t to item 1 of argv
  set act to item 2 of argv
  tell application "iTerm2"
    repeat with w in windows
      repeat with tb in tabs of w
        repeat with s in sessions of tb
          if tty of s is t then
            if act is "read" then return "@@RO@@" & (get text of s)
            if act is "type" then
              tell s to write text (item 3 of argv)
              return "ok"
            end if
            select w
            tell tb to select
            tell s to select
            activate
            return "ok"
          end if
        end repeat
      end repeat
    end repeat
  end tell
  return "@@RO_NOTFOUND@@"
end run`;
const appScript = (h, action, text = '') => osa(KIND(h) === 'terminal' ? AS_TERMINAL : AS_ITERM, [h.tty, action, text]);

// ---------- actions ----------
async function focus(h) {
  if (!h) return { ok: false, error: 'Session is not running in a terminal I can find.' };
  if (h.tmux) {
    await run('tmux', ['select-window', '-t', h.tmux.pane]);
    await run('tmux', ['select-pane', '-t', h.tmux.pane]);
    if (h.tmux.clientTty) await run('tmux', ['switch-client', '-c', h.tmux.clientTty, '-t', h.tmux.pane]);
    const outer = { ...h, tmux: null, tty: h.tmux.clientTty };
    if (process.platform === 'darwin' && (outer.app || outer.appPath)) return focus(outer);
    return { ok: true };
  }
  const k = KIND(h);
  if (k === 'terminal' || k === 'iterm') {
    const r = await appScript(h, 'focus');
    if (r.ok && r.out.trim() === 'ok') return { ok: true };
    if (!r.ok) return { ok: false, error: permissionHint(r.err, h.app) };
  }
  if (process.platform === 'darwin' && h.appPath) { const r = await run('open', ['-a', h.appPath]); return r.ok ? { ok: true, partial: true } : { ok: false, error: r.err }; }
  return { ok: false, error: 'Can’t bring this terminal to the front.' };
}

async function readScreen(h) {
  const k = KIND(h);
  if (k === 'tmux') { const r = await run('tmux', ['capture-pane', '-p', '-t', h.tmux.pane]); return r.ok ? { ok: true, text: r.out } : { ok: false, error: r.err }; }
  if (k === 'terminal' || k === 'iterm') {
    const r = await appScript(h, 'read');
    if (!r.ok) return { ok: false, error: permissionHint(r.err, h.app) };
    if (!r.out.startsWith('@@RO@@')) return { ok: false, error: 'Terminal tab not found.' };
    return { ok: true, text: r.out.slice(6) };
  }
  return { ok: false, error: 'Reading this terminal isn’t supported.' };
}

const KEY = { down: '\x1b[B', up: '\x1b[A' };
// Type keys into the terminal, then press Return (Terminal.app always adds the Return).
async function typeAndEnter(h, keys) {
  const k = KIND(h);
  if (k === 'tmux') {
    const parts = keys.split(/(\x1b\[[AB])/).filter(Boolean);
    for (const p of parts) {
      if (p === KEY.down) await run('tmux', ['send-keys', '-t', h.tmux.pane, 'Down']);
      else if (p === KEY.up) await run('tmux', ['send-keys', '-t', h.tmux.pane, 'Up']);
      else await run('tmux', ['send-keys', '-t', h.tmux.pane, '-l', '--', p]);
    }
    const r = await run('tmux', ['send-keys', '-t', h.tmux.pane, 'Enter']);
    return r.ok ? { ok: true } : { ok: false, error: r.err };
  }
  if (k === 'terminal' || k === 'iterm') {
    // Text goes in as a bracketed paste: Claude Code treats "text + Return" in one write as a paste
    // (the Return just adds a line); after an explicit paste-end the Return is a real Enter.
    const m = /^((?:\x1b\[[AB])*)([\s\S]*)$/.exec(keys);
    const payload = m[2] ? m[1] + '\x1b[200~' + m[2] + '\x1b[201~' : m[1];
    const r = await appScript(h, 'type', payload);
    if (r.ok && r.out.trim() === 'ok') return { ok: true };
    return { ok: false, error: r.ok ? 'Terminal tab not found.' : permissionHint(r.err, h.app) };
  }
  return { ok: false, error: 'Typing into this terminal isn’t supported — use “Focus terminal”.' };
}

function permissionHint(err, app) {
  if (/-1743|not authori[sz]ed|Not authorised/i.test(err)) return `macOS blocked controlling ${app || 'the terminal'}. Allow it in System Settings → Privacy & Security → Automation.`;
  if (/-1712|timed out/i.test(err)) return `${app || 'The terminal'} didn’t answer in time (is a macOS dialog waiting for you?).`;
  return err.trim().split('\n').pop() || 'Something went wrong.';
}

// ---------- understand Claude Code's on-screen dialogs ----------
// Finds the choice list closest to the bottom of the screen (permission prompts, questions,
// trust dialogs). Returns { prompt, options:[{label, desc}], selected } or null.
const FOOTER = /(enter to (confirm|select|submit)|esc to (cancel|interrupt|go back)|↑\/↓|to navigate|tab to amend)/i;
function parseDialog(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const tail = lines.slice(-45);
  let fi = -1;
  for (let i = tail.length - 1; i >= Math.max(0, tail.length - 6); i--) if (FOOTER.test(tail[i]) && !/esc to interrupt/i.test(tail[i])) { fi = i; break; }
  if (fi < 0) return null;
  // walk up from the footer, collecting the option block
  const NUM = /^\s*(❯|›|>)?\s*\d+\.\s/, RULE = /^[─━═╌\-]{6,}/;
  const block = [];
  let i = fi - 1, top = fi;
  while (i >= 0 && !tail[i].trim()) i--;
  for (; i >= 0; i--) {
    const l = tail[i];
    if (!l.trim() || RULE.test(l.trim())) {
      // numbered lists can have a gap or rule inside (e.g. before "Chat about this")
      const above = tail[i - 1] || '';
      if (block.some((b) => NUM.test(b)) && (NUM.test(above) || /^\s{5,}\S/.test(above))) continue;
      if (block.length) break;
      continue;
    }
    if (block.length && block.some((b) => NUM.test(b)) && !NUM.test(l) && !/^\s{5,}\S/.test(l)) break; // reached the prompt
    block.unshift(l); top = i;
  }
  const numbered = block.some((b) => NUM.test(b));
  const options = []; let selected = 0;
  for (const l of block) {
    const m = /^(\s*)(❯|›|>)?\s*(?:(\d+)\.\s+)?(.*)$/.exec(l);
    if (numbered ? m[3] : true) { if (m[2]) selected = options.length; options.push({ label: m[4].trim(), desc: '' }); }
    else if (options.length) { const o = options[options.length - 1]; o.desc = (o.desc ? o.desc + ' ' : '') + l.trim(); }
  }
  if (!options.length) return null;
  // the prompt: the paragraph just above the options (up to 3 lines)
  const promptLines = [];
  for (let j = top - 1; j >= 0 && promptLines.length < 3; j--) {
    const l = tail[j].trim();
    if (!l) { if (promptLines.length) break; continue; }
    if (RULE.test(l)) break;
    promptLines.unshift(l);
  }
  return { prompt: promptLines.join(' ').replace(/\s+/g, ' ').trim(), options: options.map((o) => ({ label: o.label.replace(/\s+/g, ' '), desc: o.desc.replace(/\s+/g, ' ') })), selected, footer: tail[fi].trim() };
}

// pick option #index (0-based) of the dialog on screen
async function choose(h, index) {
  const scr = await readScreen(h); if (!scr.ok) return scr;
  const d = parseDialog(scr.text);
  if (!d) return { ok: false, error: 'No choice is showing in the terminal right now.' };
  if (index < 0 || index >= d.options.length) return { ok: false, error: 'That option is no longer on screen.' };
  const delta = index - d.selected;
  return typeAndEnter(h, (delta > 0 ? KEY.down : KEY.up).repeat(Math.abs(delta)));
}

// send a typed reply. If a dialog with a free-text option is showing, pick it first.
async function reply(h, text) {
  text = String(text || '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 2000);
  if (!text) return { ok: false, error: 'Nothing to send.' };
  const scr = await readScreen(h);
  const d = scr.ok ? parseDialog(scr.text) : null;
  if (d) {
    let free = d.options.findIndex((o) => /^(type something|other|no,? and tell claude)/i.test(o.label));
    if (free < 0) free = d.options.findIndex((o) => /^no\b/i.test(o.label)); // permission prompt: say No, then the text
    if (free < 0) return { ok: false, error: 'This prompt only takes one of the choices shown.' };
    const delta = free - d.selected;
    const nav = (delta > 0 ? KEY.down : KEY.up).repeat(Math.abs(delta));
    if (/^no\b/i.test(d.options[free].label)) { // reject first, then the text goes in as your next message
      const r = await typeAndEnter(h, nav); if (!r.ok) return r;
      for (let i = 0; i < 12; i++) { // wait for Claude to stop and show its input box again
        await sleep(400);
        const again = await readScreen(h);
        if (again.ok && !parseDialog(again.text)) break;
      }
      return typeAndEnter(h, text);
    }
    return typeAndEnter(h, nav + text);
  }
  return typeAndEnter(h, text);
}

module.exports = { hostOf, capabilities, focus, readScreen, parseDialog, choose, reply };
