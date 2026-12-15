// `npm start`: starts every GFS service and the API gateway, each in its own Node process (ADR-0008).
// Works the same in Windows PowerShell, macOS and Linux. Press Ctrl+C once to stop them all.
//
// Output from each process is prefixed with its name, for example:  [incidents] listening on ...
const path = require('path');
const { fork } = require('child_process');
const { SERVICE_NAMES } = require('./config');

const NODE_FLAGS = ['--experimental-sqlite', '--disable-warning=ExperimentalWarning'];
const ORDER = [...SERVICE_NAMES, 'gateway'];
const width = Math.max(...ORDER.map((n) => n.length));
const children = new Map();
let stopping = false;

function prefix(name, stream, out) {
  let buffered = '';
  stream.on('data', (chunk) => {
    buffered += chunk;
    const lines = buffered.split(/\r?\n/);
    buffered = lines.pop();
    for (const line of lines) out.write(`[${name.padEnd(width)}] ${line}\n`);
  });
}

function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children.values()) child.kill();
  setTimeout(() => process.exit(code), 500).unref();
}

for (const name of ORDER) {
  const child = fork(path.join(__dirname, 'run-service.js'), [name], { execArgv: NODE_FLAGS, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  prefix(name, child.stdout, process.stdout);
  prefix(name, child.stderr, process.stderr);
  child.on('exit', (code) => {
    children.delete(name);
    // Ctrl+C reaches the services and this launcher at almost the same moment. Wait a little, so a
    // normal Ctrl+C is not reported as a crash.
    setTimeout(() => {
      if (stopping) return;
      console.error(`[${name.padEnd(width)}] stopped (exit code ${code}). Stopping the other services.`);
      stopAll(code || 1);
    }, 300);
  });
  children.set(name, child);
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
