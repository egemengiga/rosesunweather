'use strict';
const { execFileSync } = require('node:child_process');
// Only accepts a ChildProcess object returned by this harness, never a browser name.
function stopOwnBrowser(child, platform = process.platform, run = execFileSync) {
  if (!child || !Number.isInteger(child.pid) || child.pid <= 0 || child.exitCode !== null || child.signalCode !== null) return;
  if (platform === 'win32') {
    try { run('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {}
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
  }
  try { child.kill('SIGKILL'); } catch {}
}
function readDebugPort(file, read = require('node:fs').readFileSync) {
  let line;
  try { line = read(file, 'utf8').split(/\r?\n/, 1)[0]; }
  catch (error) {
    if (['EBUSY', 'EPERM', 'ENOENT'].includes(error.code)) return null;
    throw error;
  }
  return /^\d+$/.test(line) ? Number(line) : null;
}
module.exports = { stopOwnBrowser, readDebugPort };
