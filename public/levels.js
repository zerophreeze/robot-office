// Session levels 1–10, earned only by real work read from the Claude transcript.
// Shared by the server (require) and the page (window.Levels), so both agree on the numbers.
(function (root) {
  // total XP needed to reach level 1..10
  const LEVEL_XP = [0, 20, 50, 100, 170, 260, 380, 530, 720, 1000];
  const MAX_LEVEL = LEVEL_XP.length;
  // a gap between two records counts as work for at most this long, so a permission prompt
  // left open for an hour earns no more than a minute; the gap before a new prompt of yours
  // (the session sat idle) earns nothing
  const GAP_CAP_MS = 60 * 1000;
  const FILE_TOOLS = /^(Edit|MultiEdit|Write|NotebookEdit)$/;

  function newXp() { return { activeMs: 0, lastTs: 0, tools: 0, files: new Set(), agents: 0 }; }

  // add one transcript record. realPrompt: this is a prompt you typed (not a tool result)
  function addRecord(x, r, realPrompt) {
    if (!r || (r.type !== 'user' && r.type !== 'assistant')) return;
    const ts = r.timestamp ? Date.parse(r.timestamp) : 0;
    if (ts) {
      if (x.lastTs && !realPrompt && ts > x.lastTs) x.activeMs += Math.min(ts - x.lastTs, GAP_CAP_MS);
      if (ts > x.lastTs) x.lastTs = ts;
    }
    const c = r.type === 'assistant' && r.message && r.message.content;
    if (!Array.isArray(c)) return;
    for (const item of c) {
      if (!item || item.type !== 'tool_use') continue;
      x.tools++;
      const inp = item.input || {};
      const fp = FILE_TOOLS.test(item.name) && (inp.file_path || inp.notebook_path);
      if (fp) x.files.add(fp);
      if (item.name === 'Agent' || item.name === 'Task') x.agents++;
    }
  }

  // XP: 2 per minute of active work, ½ per step, 2 per file changed, 5 per worker started
  function xpOf(...parts) {
    let ms = 0, tools = 0, agents = 0; const files = new Set();
    for (const x of parts) { if (!x) continue; ms += x.activeMs; tools += x.tools; agents += x.agents; for (const f of x.files) files.add(f); }
    return Math.floor((ms / 60000) * 2 + tools * 0.5 + files.size * 2 + agents * 5);
  }

  function levelOf(xp) {
    let level = 1;
    while (level < MAX_LEVEL && xp >= LEVEL_XP[level]) level++;
    return { level, xp, cur: LEVEL_XP[level - 1], next: level < MAX_LEVEL ? LEVEL_XP[level] : null };
  }

  const api = { LEVEL_XP, MAX_LEVEL, GAP_CAP_MS, newXp, addRecord, xpOf, levelOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Levels = api;
})(this);
