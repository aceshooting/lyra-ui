import { buildEditPreview, type DocxEditPreviewResult, type PreviewPlanStep } from './edit-preview.js';
import type { DocxEnginePort } from './engine-port.js';
import { disabled, ok, refused } from './session-results.js';
import type { DocxFormatting, DocxParagraphStyles, DocxRevision, DocxSelection, DocxSnapshot } from './types.js';

interface PreviewSession {
  readonly selection: DocxSelection['kind'];
  readonly formatting: Readonly<DocxFormatting>;
  readonly commands: DocxSnapshot['commands'];
}

/** Previews edits for an engine without its own batch preview, from its queries and the session state. */
export function previewThroughEngine(
  engine: DocxEnginePort, revision: DocxRevision, plan: readonly PreviewPlanStep[], session: () => PreviewSession,
): DocxEditPreviewResult {
  let cachedStyles: DocxParagraphStyles | null | undefined;
  const styles = () => {
    if (cachedStyles === undefined) {
      try { cachedStyles = engine.paragraphStyles(); }
      catch { cachedStyles = null; }
    }
    return cachedStyles;
  };
  return buildEditPreview(revision, plan, {
    selectionState: () => {
      const blockResult = session().selection === 'none' ? null : engine.selectionBlock?.() ?? null;
      const blockIndex = blockResult?.ok ? blockResult.value : null;
      const fragment = blockIndex !== null ? engine.fragment?.({ start: blockIndex, maxBlocks: 1, maxText: 256 }) : null;
      const excerpt = fragment?.ok ? fragment.value.blocks[0]?.text ?? '' : '';
      const toggleState = (command: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript') => {
        const availability = session().commands[command];
        return availability.active === undefined ? null : availability.active;
      };
      const { formatting } = session();
      return {
        blockIndex,
        excerpt,
        paragraphStyleId: formatting.paragraphStyleId,
        alignment: formatting.alignment,
        lineSpacing: null,
        fontFamily: formatting.fontFamily,
        fontSizePoints: formatting.fontSizePoints,
        textColor: formatting.color,
        highlight: null,
        toggles: {
          bold: toggleState('bold'),
          italic: toggleState('italic'),
          underline: toggleState('underline'),
          strikethrough: toggleState('strikethrough'),
          superscript: toggleState('superscript'),
          subscript: toggleState('subscript'),
        },
      };
    },
    paragraphState: token => {
      const report = engine.fragment?.({ token, maxBlocks: 1, maxText: 256 });
      if (!report) return ok({ blockIndex: null, excerpt: '', paragraphStyleId: null, alignment: null, lineSpacing: null });
      if (!report.ok) return report;
      const block = report.value.blocks[0];
      if (!block) return refused('stale-selection');
      return ok({
        blockIndex: block.index,
        excerpt: block.text,
        paragraphStyleId: block.styleId,
        alignment: null,
        lineSpacing: null,
      });
    },
    hasParagraphStyle: styleId => {
      const catalog = styles();
      if (!catalog || (!catalog.items.length && !catalog.truncated)) return true;
      return catalog.items.some(item => item.id === styleId);
    },
    canApplySelection: edit => {
      if (session().selection === 'none') return disabled('no-selection');
      return engine.can(edit);
    },
    previewMoveBlocks: () => refused('unsupported'),
  });
}
