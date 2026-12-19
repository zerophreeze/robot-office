// Session levels: only real work earns XP; idle time earns nothing; long transcripts count in full.
const test = require('node:test');
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const L = require('../public/levels.js');

const T0 = Date.parse('2026-12-01T10:00:00Z');
const at = (sec) => new Date(T0 + sec * 1000).toISOString();
const prompt = (sec, text = 'do it') => ({ type: 'user', timestamp: at(sec), message: { role: 'user', content: text } });
const tool = (sec, name, input = {}) => ({ type: 'assistant', timestamp: at(sec), message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x' + sec, name, input }] } });
const result = (sec) => ({ type: 'user', timestamp: at(sec), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } });
const say = (sec) => ({ type: 'assistant', timestamp: at(sec), message: { role: 'assistant', content: [{ type: 'text', text: 'done' }] } });

test('idle time between turns earns nothing; long waits are capped', () => {
  const x = L.newXp();
  L.addRecord(x, prompt(0), true);
  L.addRecord(x, tool(30, 'Edit', { file_path: '/a.js' }), false); // +30 s
  L.addRecord(x, result(600), false);                               // permission left open ~10 min: +60 s cap
  L.addRecord(x, say(620), false);                                  // +20 s
  L.addRecord(x, prompt(4 * 3600), true);                           // 4 h idle: +0
  L.addRecord(x, say(4 * 3600 + 40), false);                        // +40 s
  assert.strictEqual(x.activeMs, (30 + 60 + 20 + 40) * 1000);
  assert.strictEqual(x.tools, 1);
  assert.strictEqual(x.files.size, 1);
  // 2.5 min * 2 + 1 step * 0.5 + 1 file * 2 = 7.5
  assert.strictEqual(L.xpOf(x), 7);
});

test('a long but idle session stays level 1', () => {
  const x = L.newXp();
  for (let h = 0; h < 48; h++) { L.addRecord(x, prompt(h * 3600, 'hi'), true); L.addRecord(x, say(h * 3600 + 5), false); }
  assert.strictEqual(L.levelOf(L.xpOf(x)).level, 1);
});

test('levels run 1 to 10 and stop at 10', () => {
  assert.strictEqual(L.levelOf(0).level, 1);
  assert.strictEqual(L.levelOf(19).level, 1);
  assert.strictEqual(L.levelOf(20).level, 2);
  assert.deepStrictEqual(L.levelOf(999), { level: 9, xp: 999, cur: 720, next: 1000 });
  assert.deepStrictEqual(L.levelOf(1e6), { level: 10, xp: 1e6, cur: 1000, next: null });
});

test('server reports the level and counts the start of a long (tail-read) transcript', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-lvl-'));
  const projects = path.join(root, 'projects'), proj = path.join(projects, '-tmp-lvl'), sess = path.join(root, 'sessions');
  fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(sess);
  const line = (o) => JSON.stringify({ sessionId: 'llll', ...o }) + '\n';
  let body = line(prompt(0));
  for (let i = 0; i < 40; i++) body += line(tool(i + 1, 'Write', { file_path: `/f${i}.js` })); // early work: 40 files
  const filler = line({ type: 'file-history-snapshot', snapshot: 'x'.repeat(200000) });
  for (let i = 0; i < 90; i++) body += filler;                                                // ~18 MB > the 16 MB tail
  body += line(prompt(9000)) + line(tool(9010, 'Edit', { file_path: '/late.js' }));
  fs.writeFileSync(path.join(proj, 'llll.jsonl'), body);
  const PORT = 48000 + Math.floor(Math.random() * 1000);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT, CLAUDE_PROJECTS_DIR: projects, CLAUDE_SESSIONS_DIR: sess, ROBOT_OFFICE_CONTROL: '0', ACTIVE_MINUTES: '1000000' }, stdio: 'ignore',
  });
  try {
    let lv = null;
    for (let i = 0; i < 20 && !(lv && lv.level); i++) {
      await new Promise((r) => setTimeout(r, 500));
      try { const j = await (await fetch(`http://127.0.0.1:${PORT}/api/state`)).json(); lv = j.sessions[0] && j.sessions[0].level; } catch {}
    }
    // 41 steps * 0.5 + 41 files * 2 + active 40 s + 10 s = 20.5 + 82 + 1.67 = 104 → level 4
    assert.ok(lv, 'level reported');
    assert.strictEqual(lv.xp, 104);
    assert.strictEqual(lv.level, 4);
  } finally { server.kill(); fs.rmSync(root, { recursive: true, force: true }); }
});
