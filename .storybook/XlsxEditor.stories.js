import { storyMeta, stories } from '../packages/lyra-docs/test/xlsx-editor.stories.js';

// The indexer reads only literal tags, not those of the spread meta. The examples load their file in
// play(), which a docs page does not run.
export default { ...storyMeta, title: 'Companions/XLSX editor', tags: ['!autodocs'] };
export const EditCells = { ...stories.EditCells };
export const LargeSheet = { ...stories.LargeSheet };
export const ReadOnly = { ...stories.ReadOnly };
export const Narrow = { ...stories.Narrow };
export const Empty = { ...stories.Empty };
