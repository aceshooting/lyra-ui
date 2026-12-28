import { FLAG_LOADERS, FLAG_LOADERS_COMPACT, FLAG_LOADERS_DETAILED, flagUrl, flagUrls } from '@aceshooting/lyra-flags';
import { flagUrls as compactUrls } from '@aceshooting/lyra-flags/compact/bulk';
import { flagUrls as standardUrls } from '@aceshooting/lyra-flags/standard';
import { flagUrls as standardBulkUrls } from '@aceshooting/lyra-flags/standard/bulk';

for (const load of [flagUrls, compactUrls, standardUrls, standardBulkUrls]) {
  const urls = await load();
  // @ts-expect-error The table is frozen.
  urls.fr = '/local.svg';
  // @ts-expect-error The code may not be shipped.
  const missing: string = urls['zz'];
  const found: string = urls['fr'] ?? missing;
  const edited: Record<string, string | undefined> = { ...urls, fr: '/local.svg' };
  void [found, edited];
}

for (const loaders of [FLAG_LOADERS, FLAG_LOADERS_COMPACT, FLAG_LOADERS_DETAILED]) {
  // @ts-expect-error The table is frozen.
  loaders.fr = () => Promise.resolve('/local.svg');
  // @ts-expect-error The table may have no loader for the code.
  void loaders['de']();
  const url: string | undefined = await loaders['fr']?.();
  void url;
}

const resolved: string | undefined = await flagUrl('fr', { variant: 'compact' });
void resolved;
