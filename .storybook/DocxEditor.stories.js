import { storyMeta, stories } from '../packages/lyra-docs/test/editor.stories.js';

// The indexer reads only literal tags, not those of the spread meta. The examples load their file in
// play(), which a docs page does not run.
export default { ...storyMeta, title: 'Companions/DOCX editor', tags: ['!autodocs'] };
export const CommandsOutlineAndChecks = { ...stories.CommandsOutlineAndChecks };
export const CommentsAndTrackedText = { ...stories.CommentsAndTrackedText };
export const TableFormatting = { ...stories.TableFormatting };
export const ImageReplacement = { ...stories.ImageReplacement };
export const PaintedParagraphs = { ...stories.PaintedParagraphs };
export const NarrowEditor = { ...stories.NarrowEditor };
export const DocumentToolsFirstRow = { ...stories.DocumentToolsFirstRow };
export const PageWideToolbar = { ...stories.PageWideToolbar };

export const CompactToolbar = { ...stories.CompactToolbar };
export const HostManagedNew = { ...stories.HostManagedNew };
export const HostOutlineAndExport = { ...stories.HostOutlineAndExport };
