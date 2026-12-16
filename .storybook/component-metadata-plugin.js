import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { buildComponentMetadataIndex, componentMetadataPresentation } from './component-metadata.js';

/** Import specifier the preview bundle uses -- see `.storybook/docs-page.js`. */
const COMPONENT_METADATA_MODULE_ID = 'virtual:lyra-component-metadata';
const RESOLVED_MODULE_ID = `\0${COMPONENT_METADATA_MODULE_ID}`;
const MANIFEST_PATH = fileURLToPath(new URL('../packages/lyra-ui/custom-elements.json', import.meta.url));

/**
 * Serves the maturity block of every component Docs page, keyed by tag. The manifest itself is
 * several megabytes and the preview shows only these few fields, so the projection happens here.
 */
export function componentMetadataPlugin({ manifestPath = MANIFEST_PATH } = {}) {
  return {
    name: 'lyra-component-metadata',
    resolveId(id) {
      return id === COMPONENT_METADATA_MODULE_ID ? RESOLVED_MODULE_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_MODULE_ID) return undefined;
      this.addWatchFile(manifestPath);
      const metadata = {};
      for (const [tag, declaration] of buildComponentMetadataIndex(JSON.parse(readFileSync(manifestPath, 'utf8')))) {
        const presentation = componentMetadataPresentation(declaration);
        if (presentation) metadata[tag] = presentation;
      }
      if (Object.keys(metadata).length === 0) {
        this.error(`No component metadata found in ${manifestPath}; run \`pnpm --filter @aceshooting/lyra-ui run manifest\`.`);
      }
      return `export default ${JSON.stringify(metadata)};\n`;
    },
  };
}
