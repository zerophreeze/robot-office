// A slash command that Claude answers (/loop, a skill) starts a new turn; a local one (/model) does not.
// Runs a throwaway server on a spare port against temporary folders.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-cmd-'));
const projects = path.join(root, 'projects'), sessDir = path.join(root, 'sessions'), proj = path.join(projects, '-tmp-ro-cmd-proj');
fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(sessDir);
const now = Date.now(), at = (minAgo) => new Date(now - minAgo * 60000).toISOString();
const rec = (o) => JSON.stringify({ sessionId: 'bbbb', ...o }) + '\n';
const user = (min, content, extra = {}) => rec({ type: 'user', timestamp: at(min), message: { role: 'user', content }, ...extra });
const said = (min, text) => rec({ type: 'assistant', timestamp: at(min), message: { role: 'assistant', content: [{ type: 'text', text }] } });
const PORT = 49000 + Math.floor(Math.random() * 1000);

fs.writeFileSync(path.join(proj, 'bbbb.jsonl'),
  user(30, 'hello') + said(30, 'hi') +
  user(10, '<command-message>loop</command-message>\n<command-name>/loop</command-name>\n<command-args>tidy up</command-args>') +
  user(10, 'skill body…', { isMeta: true }) + said(10, 'On it.') +
  user(5, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args></command-args>') +
  user(5, '<local-command-stdout>Set model to opus</local-command-stdout>'));

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT, CLAUDE_PROJECTS_DIR: projects, CLAUDE_SESSIONS_DIR: sessDir, ROBOT_OFFICE_CONTROL: '0' }, stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  try {
    await sleep(2500);
    const s = (await (await fetch(`http://127.0.0.1:${PORT}/api/state`)).json()).sessions.find((x) => x.id === 'bbbb');
    assert.ok(s, 'session listed');
    const start = s.recap && s.recap.turnStartTs;
    assert.strictEqual(new Date(start).toISOString(), at(10), 'the answered /loop started the latest turn; /model did not');
    assert.strictEqual(s.recap.lastPrompt, '/loop tidy up', 'the recap shows the command with its arguments: ' + JSON.stringify(s.recap.lastPrompt));
    console.log('ok command-turn');
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
  finally { server.kill(); fs.rmSync(root, { recursive: true, force: true }); }
})();
