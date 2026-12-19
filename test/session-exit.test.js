// Robots leave the office when their Claude session exits.
// Runs a throwaway server on a spare port against temporary folders.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-test-'));
const projects = path.join(root, 'projects'), sessDir = path.join(root, 'sessions'), proj = path.join(projects, '-tmp-proj');
fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(sessDir);
const ts = new Date().toISOString();
const rec = (o) => JSON.stringify(o) + '\n';
const user = (sid, text) => rec({ type: 'user', sessionId: sid, timestamp: ts, message: { role: 'user', content: text } });
const PORT = 47000 + Math.floor(Math.random() * 1000);

// A: running session (has a live process) · B: exited before we started (ends with cost-state)
fs.writeFileSync(path.join(proj, 'aaaa.jsonl'), user('aaaa', 'hello'));
fs.writeFileSync(path.join(proj, 'bbbb.jsonl'), user('bbbb', 'hi') + rec({ type: 'cost-state', sessionId: 'bbbb' }));
const fakeClaude = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']);
fs.writeFileSync(path.join(sessDir, fakeClaude.pid + '.json'), JSON.stringify({ pid: fakeClaude.pid, sessionId: 'aaaa', cwd: '/tmp/proj', status: 'idle' }));

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT, CLAUDE_PROJECTS_DIR: projects, CLAUDE_SESSIONS_DIR: sessDir, ROBOT_OFFICE_CONTROL: '0' }, stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ids = async () => (await (await fetch(`http://127.0.0.1:${PORT}/api/state`)).json()).sessions.map((s) => s.id).sort();

(async () => {
  try {
    await sleep(2500);
    assert.deepStrictEqual(await ids(), ['aaaa'], 'running session shown, exited one hidden');
    fakeClaude.kill(); fs.rmSync(path.join(sessDir, fakeClaude.pid + '.json'));
    await sleep(8000);
    assert.deepStrictEqual(await ids(), [], 'robot leaves after its process exits');
    fs.appendFileSync(path.join(proj, 'bbbb.jsonl'), user('bbbb', 'resumed'));
    await sleep(2000);
    assert.deepStrictEqual(await ids(), ['bbbb'], 'a resumed session comes back');
    console.log('ok session-exit');
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
  finally { server.kill(); fakeClaude.kill(); fs.rmSync(root, { recursive: true, force: true }); }
})();
