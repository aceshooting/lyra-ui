// `npm run check`: checks the running server with `lyra-live check-server`. Arguments after `--` are passed on.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BASE_PATH, LOCAL_ORIGIN } from './address.mjs';

const cli = fileURLToPath(new URL('bin/lyra-live.mjs', import.meta.resolve('@aceshooting/lyra-live/package.json')));
const { status } = spawnSync(process.execPath, [cli, 'check-server', `${LOCAL_ORIGIN}${BASE_PATH}`, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exitCode = status ?? 1;
