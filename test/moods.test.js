// Robots react to real results: a failed step (oops), repeated failures (stuck), success after a struggle (eureka), being told no (sad).
const test = require('node:test');
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

test('mood events follow real tool results', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-mood-'));
  const projects = path.join(root, 'projects'), proj = path.join(projects, '-tmp-mood'), sess = path.join(root, 'sessions');
  fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(sess);
  const file = path.join(proj, 'mmmm.jsonl');
  const now = () => new Date().toISOString();
  const rec = (o) => JSON.stringify({ sessionId: 'mmmm', timestamp: now(), ...o }) + '\n';
  const use = (id) => rec({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm test' } }] } });
  const res = (id, err, text = 'Exit code 1') => rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: err, content: text }] } });
  fs.writeFileSync(file, rec({ type: 'user', message: { role: 'user', content: 'fix the tests' } }));
  const PORT = 49000 + Math.floor(Math.random() * 900);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT, CLAUDE_PROJECTS_DIR: projects, CLAUDE_SESSIONS_DIR: sess, ROBOT_OFFICE_CONTROL: '0' }, stdio: 'ignore',
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = async () => (await (await fetch(`http://127.0.0.1:${PORT}/api/state`)).json()).sessions[0];
  const moods = (s) => s.events.filter((e) => e.kind === 'mood').map((e) => e.mood);
  try {
    await sleep(1500);
    for (let i = 1; i <= 3; i++) fs.appendFileSync(file, use('t' + i) + res('t' + i, true));
    await sleep(1500);
    let s = await state();
    assert.deepStrictEqual(moods(s), ['oops', 'stuck']);
    assert.strictEqual(s.mood.stuck, true);
    fs.appendFileSync(file, use('t4') + res('t4', false, 'all tests pass'));
    await sleep(1500);
    s = await state();
    assert.deepStrictEqual(moods(s), ['oops', 'stuck', 'eureka']);
    assert.strictEqual(s.mood.stuck, false);
    assert.strictEqual(s.mood.turnFails, 3);
    fs.appendFileSync(file, use('t5') + res('t5', true, "The user doesn't want to proceed with this tool use."));
    await sleep(1500);
    s = await state();
    assert.deepStrictEqual(moods(s), ['oops', 'stuck', 'eureka', 'sad']);
  } finally { server.kill(); fs.rmSync(root, { recursive: true, force: true }); }
});
