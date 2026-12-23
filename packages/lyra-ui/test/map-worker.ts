import { setWorkerUrl } from '@aceshooting/lyra-map';

/** Point the modular map engine at the runner's worker route; for suites whose package has no lyra-map dependency. */
export function serveMapWorker(): void {
  setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href);
}
