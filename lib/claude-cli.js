// Runs the locally installed Claude Code CLI (`claude -p`) as an alternative to the API, so a
// briefing can be written with whatever the CLI is signed in with (e.g. a Pro/Max subscription).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { DATA_DIR } = require('./util');

const isWin = process.platform === 'win32';
const WORK_DIR = path.join(DATA_DIR, 'cli'); // empty working folder: nothing for the CLI to pick up

// Apps started from the Start menu or Dock don't always get the shell's PATH, so also check
// the places the installers put `claude`.
function find() {
  const names = isWin ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const home = os.homedir();
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(home, '.local', 'bin'),
    path.join(home, '.claude', 'local'),
    ...(isWin ? [path.join(process.env.APPDATA || '', 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin']),
  ].filter(Boolean);
  if (process.env.CLAUDE_CLI && fs.existsSync(process.env.CLAUDE_CLI)) return process.env.CLAUDE_CLI;
  for (const dir of dirs) for (const name of names) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const cliPath = find; // a few file checks, so it's cheap to re-run and picks up a new install

// One non-interactive turn: no tools, no hooks/MCP/CLAUDE.md (--safe-mode keeps sign-in working),
// nothing saved to the user's session history. Resolves with { text, model, usage, stopReason }.
function run({ system, prompt, model, timeoutMs = 10 * 60e3 }) {
  const bin = cliPath();
  if (!bin) return Promise.reject(new Error('Claude CLI not found. Install Claude Code, or add an API key instead.'));
  fs.mkdirSync(WORK_DIR, { recursive: true });
  const systemFile = path.join(WORK_DIR, 'system-prompt.md');
  fs.writeFileSync(systemFile, system);

  // npm installs a .cmd shim on Windows, which Node can only start through the shell.
  const shell = isWin && bin.endsWith('.cmd');
  const q = s => (shell ? `"${s}"` : s);
  const args = ['-p', '--output-format', 'json', '--model', model, '--effort', 'high', '--safe-mode',
    '--tools', q(''), '--no-session-persistence', '--system-prompt-file', q(systemFile)];

  return new Promise((resolve, reject) => {
    const child = spawn(shell ? q(bin) : bin, args, { cwd: WORK_DIR, shell, windowsHide: true });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('The Claude CLI took too long and was stopped.')); }, timeoutMs);
    child.stdout.on('data', d => (out += d));
    child.stderr.on('data', d => (err += d));
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      let j;
      try { j = JSON.parse(out); } catch {
        return reject(new Error(`Claude CLI failed (exit ${code}): ${(err || out).trim().slice(0, 300) || 'no output'}`));
      }
      if (j.is_error) {
        const msg = String(j.result || j.error || 'unknown error').trim();
        const said = ` (Claude CLI said: ${msg.slice(0, 200)})`; // the CLI's own words, so the real cause is visible
        if (!/log ?in|auth|oauth|credential|api key/i.test(msg)) return reject(new Error(`Claude CLI error: ${msg.slice(0, 300)}`));
        if (process.env.UWU_SERVER !== '1') return reject(new Error('The Claude CLI is not signed in. Run `claude` in a terminal and sign in, then regenerate.' + said));
        return reject(new Error((process.env.CLAUDE_CODE_OAUTH_TOKEN
          ? 'The Claude CLI on the server rejected CLAUDE_CODE_OAUTH_TOKEN: check it was pasted whole, on one line, or make a new one with `claude setup-token`.'
          : 'CLAUDE_CODE_OAUTH_TOKEN isn\'t set in the app container: put the token from `claude setup-token` in the server\'s .env file, then run `docker compose up -d --force-recreate`.') + said));
      }
      const u = j.usage || {};
      // modelUsage can also list small helper calls the CLI makes; the writer is the one with the most output
      const writer = Object.entries(j.modelUsage || {}).sort((a, b) => (b[1].outputTokens || 0) - (a[1].outputTokens || 0))[0];
      resolve({
        text: String(j.result || ''),
        model: writer?.[0] || model,
        usage: { input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), output: u.output_tokens || 0 },
        stopReason: j.stop_reason,
      });
    });
    child.stdin.end(prompt);
  });
}

module.exports = { cliPath, run };
