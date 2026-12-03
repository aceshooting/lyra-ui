import { loadBulkFlagUrl, setFlagUrlResolver, type LyraFlagUrlResolver } from '../../lr-flag.js';

const peerResolver = loadBulkFlagUrl(() => import('@aceshooting/lyra-flags/compact/bulk'));
setFlagUrlResolver(peerResolver);

/** Register the shared compact flag table for a page displaying many country flags. */
export async function registerLyraFlagCompactBulkPeer(): Promise<LyraFlagUrlResolver | null> {
  return peerResolver;
}
