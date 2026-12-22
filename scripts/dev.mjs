import { spawn, spawnSync } from 'node:child_process';
import process from 'node:process';

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

console.log('[dev] Building @savali/shared...');
const buildResult = spawnSync(npmCmd, ['run', 'build', '--workspace=shared'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (buildResult.error) {
  console.error('[dev] Failed to execute shared build:', buildResult.error);
  process.exit(1);
}

if (buildResult.status !== 0) {
  console.error(`[dev] Shared build failed with exit code ${buildResult.status}`);
  process.exit(buildResult.status ?? 1);
}

console.log('[dev] Starting backend and frontend dev servers...');

const children = [
  spawn(npmCmd, ['run', 'dev', '--workspace=backend'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  }),
  spawn(npmCmd, ['run', 'dev', '--workspace=frontend'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  }),
];

let shuttingDown = false;

function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed && child.exitCode === null) {
      try {
        child.kill(signal);
      } catch {
        // Ignore errors when child already exited
      }
    }
  }

  setTimeout(() => {
    for (const child of children) {
      if (!child.killed && child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }
    }
    process.exit(exitCode);
  }, 1500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

for (const child of children) {
  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      const reason = signal ? `signal ${signal}` : `code ${code ?? 0}`;
      console.error(`[dev] Dev process exited (${reason}); shutting down remaining processes.`);
      shutdown('SIGTERM', code ?? 0);
    }
  });
}
