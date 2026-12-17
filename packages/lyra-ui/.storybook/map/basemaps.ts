import type { LyraMapLegendEntry } from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';

export const legend = (): LyraMapLegendEntry[] => [
  { color: storyColor('brand'), label: 'Low' },
  { color: storyColor('danger'), label: 'High', pattern: 'diagonal' },
];

// Keep the default raster deterministic offline. Only the live examples fetch remote tiles.
export const offlineTile =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAA/0lEQVR4AeXBsY1YMQxEwXeL3wJBqP+aHDm5jCBYhK0aqHBnfv78/f2HsY/rZLBVPZwMtqqHk8FW9XAy2BLmhDlhTpgT5oQ5YU6YE+aEOWFOmBPmhLmPq3p4UT28qB5eVA9bH9fJYKt6OBlsVQ8ng63q4WSwJcwJc8KcMCfMCXPCnDAnzAlzwpwwJ8wJcx9X9fCienhRPbyoHrY+rpPBVvVwMtiqHk4GW9XDyWBLmBPmhDlhTpgT5oQ5YU6YE+aEOWFOmBPmPq7q4UX18KJ6eFE9bH1cJ4Ot6uFksFU9nAy2qoeTwZYwJ8wJc8KcMCfMCXPCnDAnzAlzwpwwJ8z9B2UdSfWg4cuTAAAAAElFTkSuQmCC';

const rasterStyle = (tile: string) => ({
  version: 8 as const,
  sources: {
    demo: {
      type: 'raster',
      tiles: [tile],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'demo', type: 'raster', source: 'demo' }],
});

export const osmStyle = rasterStyle('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
export const offlineStyle = rasterStyle(offlineTile);
