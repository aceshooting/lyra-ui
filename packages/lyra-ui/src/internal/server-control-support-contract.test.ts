import { expect } from '@open-wc/testing';
import { LYRA_SSR_CLIENT_RENDER_REASONS } from '../ssr.js';

interface ServerControlComponentSpec {
  readonly tag: string;
  readonly modules: readonly string[];
}

const RENDER_AND_HYDRATE_NATIVE_CONTROL_COMPONENTS: readonly ServerControlComponentSpec[] = [
  { tag: 'lr-date-picker', modules: ['../components/forms/date-picker/date-picker.class.ts'] },
  { tag: 'lr-command-palette', modules: ['../components/layout/command-palette/command-palette.class.ts'] },
  { tag: 'lr-sequence-playback', modules: ['../components/media/sequence-playback/sequence-playback.class.ts'] },
  { tag: 'lr-image-viewer', modules: ['../components/lr-image-viewer.ts', '../components/media/image-viewer/image-viewer.class.ts'] },
  { tag: 'lr-pivot-table', modules: ['../components/data/pivot-table/pivot-table.class.ts'] },
  { tag: 'lr-message-feedback', modules: ['../components/conversation/message-feedback/message-feedback.class.ts'] },
  { tag: 'lr-tool-select-dialog', modules: ['../components/agent-tools/tool-select-dialog/tool-select-dialog.class.ts'] },
  { tag: 'lr-tool-approval-dialog', modules: ['../components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.ts'] },
  { tag: 'lr-audio-player', modules: ['../components/media/audio-player/audio-player.class.ts'] },
  { tag: 'lr-av-player', modules: ['../components/media/av-player/av-player.class.ts'] },
  { tag: 'lr-image-editor', modules: ['../components/media/image-editor/image-editor.class.ts'] },
];

async function moduleInvokesServerControlSupport(relativePath: string): Promise<boolean> {
  const url = new URL(relativePath, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) return false;
  const source = await response.text();
  return /\binstallServerControlSupport\s*\(\s*\)/.test(source);
}

describe('render-and-hydrate native control server-edit support contract', () => {
  for (const spec of RENDER_AND_HYDRATE_NATIVE_CONTROL_COMPONENTS) {
    it(`${spec.tag} is render-and-hydrate and invokes installServerControlSupport()`, async () => {
      expect(Object.hasOwn(LYRA_SSR_CLIENT_RENDER_REASONS, spec.tag)).to.equal(false);
      const checks = await Promise.all(spec.modules.map((modulePath) => moduleInvokesServerControlSupport(modulePath)));
      expect(checks.some(Boolean), `${spec.tag} must call installServerControlSupport()`).to.equal(true);
    });
  }
});
