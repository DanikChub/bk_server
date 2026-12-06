import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const generated = spawnSync(
  process.execPath,
  ['--env-file-if-exists=.env', require.resolve('prisma/build/index.js'), 'generate'],
  { stdio: 'inherit' },
);
if (generated.status !== 0) process.exit(generated.status ?? 1);
const compiler = require.resolve('typescript/bin/tsc');
const built = spawnSync(process.execPath, [compiler, '-p', 'tsconfig.json'], {
  stdio: 'inherit',
});
if (built.status !== 0) process.exit(built.status ?? 1);
const children = [
  spawn(
    process.execPath,
    [compiler, '-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'],
    { stdio: 'inherit' },
  ),
  spawn(process.execPath, ['--watch', '--env-file-if-exists=.env', 'dist/main.js'], {
    stdio: 'inherit',
  }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop());
for (const child of children) child.on('exit', (code) => stop(code ?? 1));
