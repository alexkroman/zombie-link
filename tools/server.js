// Starts the game server as a child process for the browser-driven tools (fuzz, playtest).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src/server/index.js');

export const sleep = ms => new Promise(r => setTimeout(r, ms));

// resolves with { srv, log } once the server says it is running (rejects if it exits first or takes over 60 s)
export function startServer(env) {
  const srv = spawn(process.execPath, [MAIN], { env });
  let log = '', up = false;
  return new Promise((ok, fail) => {
    const t = setTimeout(() => { srv.kill(); fail(new Error('server did not start:\n' + log)); }, 60000);
    const on = d => { log += d; if (!up && /running on/.test(log)) { up = true; clearTimeout(t); ok({ srv, log: () => log }); } };
    srv.stdout.on('data', on); srv.stderr.on('data', on);
    srv.on('exit', c => { if (!up) fail(new Error(`server exited ${c}:\n${log}`)); else if (c) console.log(`server exited ${c}`); });
  });
}
