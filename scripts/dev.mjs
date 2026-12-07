import { spawn } from 'node:child_process';
import process from 'node:process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const server = spawn('node', ['server/index.js'], { stdio: 'inherit' });
const client = spawn(npmCmd, ['run', 'dev:client'], { stdio: 'inherit', shell: isWin });

function shutdown(code = 0) {
  if (!server.killed) server.kill();
  if (!client.killed) client.kill();
  process.exit(code);
}

server.on('exit', (code) => {
  if (code !== null && code !== 0) shutdown(code);
});

client.on('exit', (code) => {
  if (code !== null && code !== 0) shutdown(code);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
