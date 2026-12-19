// `live` in /api/state is per session: a quiet session that shares a folder with a running one is not live.
// Runs a throwaway server on a spare port against temporary folders.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-live-'));
const projects = path.join(root, 'projects'), sessDir = path.join(root, 'sessions'), proj = path.join(projects, '-tmp-ro-live-proj');
fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(sessDir);
const ts = new Date().toISOString();
const user = (sid, text) => JSON.stringify({ type: 'user', sessionId: sid, timestamp: ts, message: { role: 'user', content: text } }) + '\n';
const PORT = 48000 + Math.floor(Math.random() * 1000);

// A: running (has a process) · C: same folder, recently active, no process
fs.writeFileSync(path.join(proj, 'aaaa.jsonl'), user('aaaa', 'hello'));
fs.writeFileSync(path.join(proj, 'cccc.jsonl'), user('cccc', 'hi'));
const fakeClaude = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']);
fs.writeFileSync(path.join(sessDir, fakeClaude.pid + '.json'), JSON.stringify({ pid: fakeClaude.pid, sessionId: 'aaaa', cwd: '/tmp/ro-live-proj', status: 'idle' }));

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT, CLAUDE_PROJECTS_DIR: projects, CLAUDE_SESSIONS_DIR: sessDir, ROBOT_OFFICE_CONTROL: '0' }, stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  try {
    await sleep(2500);
    const list = (await (await fetch(`http://127.0.0.1:${PORT}/api/state`)).json()).sessions;
    const live = Object.fromEntries(list.map((s) => [s.id, s.live]));
    assert.deepStrictEqual(live, { aaaa: true, cccc: false }, 'only the session with a running process is live');
    console.log('ok live-flag');
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
  finally { server.kill(); fakeClaude.kill(); fs.rmSync(root, { recursive: true, force: true }); }
})();
