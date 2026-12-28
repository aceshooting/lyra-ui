// Where the server listens, from the environment or .env: server.mjs, the Vite proxy (vite.config.js)
// and `npm run check` (check.mjs) all read it here. Nothing else from .env leaves this file.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const file = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
const setting = (name, fallback) => (process.env[name] ?? file[name] ?? '').trim() || fallback;
/** An IPv6 address stands in brackets in a URL. */
export const urlHost = host => (host.includes(':') ? `[${host}]` : host);

export const BASE_PATH = '/api/live';
export const HOST = setting('LYRA_LIVE_HOST', '127.0.0.1');
export const PORT = Number(setting('LYRA_LIVE_PORT', '8787'));
/** The server as this machine reaches it; one that listens on every address answers on loopback too. */
export const LOCAL_ORIGIN = `http://${urlHost({ '0.0.0.0': '127.0.0.1', '::': '::1' }[HOST] ?? HOST)}:${PORT}`;
