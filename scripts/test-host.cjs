'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const { join, resolve } = require('node:path');

// Use the installed desktop editor, with no third-party extensions or personal
// settings in the test window. Override the executable path for Insiders builds.
function executable() {
  if (process.env.VSCODE_EXECUTABLE) return process.env.VSCODE_EXECUTABLE;
  if (process.platform !== 'win32') return 'code';
  const result = execFileSync('where.exe', ['code.cmd'], { encoding: 'utf8' });
  return resolve(result.split(/\r?\n/)[0], '..', '..', 'Code.exe');
}

const root = resolve(__dirname, '..');
const data = join(root, '.vscode-test');
const run = spawnSync(executable(), [
  '--user-data-dir=' + join(data, 'profile'),
  '--extensions-dir=' + join(data, 'extensions'),
  '--disable-extensions', '--skip-welcome', '--skip-release-notes',
  '--disable-telemetry', '--disable-updates', '--new-window',
  '--extensionDevelopmentPath=' + root,
  '--extensionTestsPath=' + join(root, 'tests', 'host', 'index.js')
], {
  stdio: 'inherit', windowsHide: true, timeout: 120000,
  env: { ...process.env, SQUINT_PASTE_TEST: process.argv.includes('--paste') ? '1' : '0' }
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
