import { storyMeta, stories } from '../packages/lyra-docs/test/xlsx-editor.stories.js';

export default { ...storyMeta, title: 'Companions/XLSX editor' };
export const EditCells = { ...stories.EditCells };
export const LargeSheet = { ...stories.LargeSheet };
export const ReadOnly = { ...stories.ReadOnly };
export const Narrow = { ...stories.Narrow };
export const Empty = { ...stories.Empty };
