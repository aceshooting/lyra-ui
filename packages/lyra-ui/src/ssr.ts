import {
  ROOT_BARREL_OPTIONAL_PEER_TAGS,
  ROOT_BARREL_TAGS,
} from './internal/root-registration-allowlist.js';
import { ownRegistry } from './internal/definition-registry.js';
import { safeNodeType } from './internal/safe-dom-read.js';
import { isHtmlNamespace } from './internal/rendered-tree-traversal.js';
import { escapeHtml } from './internal/escape-html.js';
import { tag } from './internal/prefix.js';
import { SERVER_TEXTAREA_TEXT, withServerTextareaText } from './internal/server-textarea.js';

/** How a Lyra component participates in the initial server response. */
export type LyraSsrMode = 'render-and-hydrate' | 'client-render';

/** Why a component defers its initial shadow render to the browser. */
export type LyraSsrClientRenderReasonCode =
  | 'browser-constructor'
  | 'browser-global'
  | 'computed-style'
  | 'document-focus'
  | 'layout-measurement'
  | 'mutation-observer'
  | 'shadow-dom-query';

export interface LyraSsrClientRenderReason {
  code: LyraSsrClientRenderReasonCode;
  detail: string;
}

/** Runtime readiness reported by {@link diagnoseLyraHydration}. */
export type LyraHydrationStatus =
  | 'ready'
  | 'unregistered'
  | 'missing-shadow-root'
  | 'update-failed';

export interface LyraHydrationDiagnostic {
  element: Element;
  tag: string;
  mode: LyraSsrMode;
  /** Runtime readiness only; the diagnostic does not infer whether server markup was hydrated. */
  status: LyraHydrationStatus;
  error?: unknown;
}

/** A browser capability whose use makes a `render-and-hydrate` tag's initial output incomplete
 *  or stale until hydration JavaScript actually runs. */
export type LyraSsrCapabilityName =
  | 'canvas'
  | 'layoutMeasurement'
  | 'mediaPlayback'
  | 'observers'
  | 'remoteContent';

/** `'after-hydration'` self-corrects once hydration runs; `'client-only'` has no server-renderable
 *  content at all until then. Both make a tag `'hydration-required'`. */
export type LyraSsrCapabilityLevel = 'after-hydration' | 'client-only';

/** Per-tag capability usage feeding {@link deriveLyraSsrStaticSafety}. A tag absent here, or
 *  present with an empty record, is not thereby `'static-safe'` -- see
 *  {@link LYRA_SSR_AUDITED_STATIC_SAFE_TAGS}, which records that the absence was itself reviewed. */
export type LyraSsrTagCapabilities = Readonly<Partial<Record<LyraSsrCapabilityName, LyraSsrCapabilityLevel>>>;

/** Whether a `render-and-hydrate` tag's declarative-shadow-DOM output is guaranteed to remain
 *  visually and functionally complete indefinitely when hydration JavaScript never runs at all
 *  (`'static-safe'`), or is only ever promised once hydration executes (`'hydration-required'`). */
export type LyraSsrStaticSafety = 'static-safe' | 'hydration-required';

const reason = (
  code: LyraSsrClientRenderReasonCode,
  detail: string,
): Readonly<LyraSsrClientRenderReason> => Object.freeze({ code, detail });

/**
 * Evidence-backed exceptions to declarative-shadow-DOM rendering. Every entry names the browser
 * capability its first render currently requires; `pnpm test:ssr` rejects unknown, duplicate, or
 * unclassified inventory tags. Remove an entry as soon as the component no longer needs it.
 */
export const LYRA_SSR_CLIENT_RENDER_REASONS = Object.freeze({
  [tag('dock-panel')]: reason('layout-measurement', 'measures dock bounds with getClientRects during its first update'),
  [tag('tree')]: reason('browser-global', 'creates tree items through ownerDocument during its initial render'),
} satisfies Record<string, Readonly<LyraSsrClientRenderReason>>);

const allTags = [...ROOT_BARREL_TAGS, ...ROOT_BARREL_OPTIONAL_PEER_TAGS];
const allTagSet = new Set<string>(allTags);
const clientRenderTagSet = new Set<string>(Object.keys(LYRA_SSR_CLIENT_RENDER_REASONS));

/** Tags whose shadow DOM is rendered on the server and hydrated in place in the browser. */
export const LYRA_SSR_RENDER_AND_HYDRATE_TAGS = Object.freeze(
  allTags.filter((tagName) => !clientRenderTagSet.has(tagName)),
);

/** Tags emitted as stable light-DOM hosts and rendered when their definitions upgrade client-side. */
export const LYRA_SSR_CLIENT_RENDER_TAGS = Object.freeze(
  allTags.filter((tagName) => clientRenderTagSet.has(tagName)),
);

/**
 * Evidence-backed per-tag capability usage for every `render-and-hydrate` tag whose initial
 * declarative-shadow-DOM output is NOT guaranteed to stay correct if hydration JavaScript never
 * runs. `pnpm test:ssr` rejects an inventory tag classified in neither this record nor
 * {@link LYRA_SSR_AUDITED_STATIC_SAFE_TAGS}. Remove an entry once the component no longer
 * depends on the capability.
 */
export const LYRA_SSR_TAG_CAPABILITIES = Object.freeze({
  [tag('video')]: {
    mediaPlayback: 'after-hydration', // binds native video playback, fullscreen, picture-in-picture and visibility observers after hydration
  },
  [tag('page-rail')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list and measures thumbnail rail allocation
    observers: 'after-hydration', // tracks resize and viewer target mutations after hydration
  },
  [tag('word-cloud')]: {
    layoutMeasurement: 'after-hydration', // measures text metrics and container allocation before settling final word positions
    observers: 'after-hydration', // ResizeObserver tracks container allocation
  },
  [tag('image-editor')]: {
    canvas: 'after-hydration', // the browser decodes the source before painting the editable preview
  },
  [tag('number-ticker')]: {
    observers: 'after-hydration', // shows the start value until an intersection observer starts the count
  },
  [tag('bar-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('box-plot')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('bubble-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('doughnut-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('histogram')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('data-view')]: {
    // The fitted SVG chart measures its allocation after hydration. The export button uses its own client-render fallback.
    layoutMeasurement: 'after-hydration',
    observers: 'after-hydration',
  },
  [tag('histogram-core')]: {
    // Renders its bars through the nested SVG lite chart, which measures its allocation first.
    layoutMeasurement: 'after-hydration',
    observers: 'after-hydration',
  },
  [tag('line-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('lite-chart')]: {
    // Renders real SVG, not canvas -- unlike every other chart in this family. Its default
    // layout="fit" mode needs the SVG's ResizeObserver-measured allocated size before it can draw
    // coordinate-based geometry; the pre-measurement render is a structurally-identical fallback,
    // not the final content, so it self-corrects only once hydration JavaScript actually runs.
    layoutMeasurement: 'after-hydration',
    observers: 'after-hydration',
  },
  [tag('pie-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('polar-area-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('radar-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('scatter-chart')]: {
    canvas: 'after-hydration', // paints its series onto a 2D canvas surface
  },
  [tag('graph')]: {
    canvas: 'after-hydration', // paints nodes and edges onto a 2D canvas surface
  },
  [tag('knowledge-graph-explorer')]: {
    canvas: 'after-hydration', // composes lr-graph, whose canvas renderer owns the visible node/edge content
  },
  [tag('chart-3d')]: {
    canvas: 'after-hydration', // with engine="webgl" the optional renderer paints a WebGL canvas; the data table needs no script
  },
  [tag('heatmap')]: {
    canvas: 'after-hydration', // paints its matrix cells onto a 2D canvas surface
  },
  [tag('audio-visualizer')]: {
    canvas: 'after-hydration', // paints its waveform onto a 2D canvas surface
  },
  [tag('qr-code')]: {
    canvas: 'after-hydration', // paints its QR modules onto a 2D canvas surface
  },
  [tag('map')]: {
    canvas: 'after-hydration', // paints tiles and overlays onto a 2D canvas surface
  },
  [tag('map-anchor')]: {
    // The owning map must project the coordinate and measure clipping bounds before revealing it.
    layoutMeasurement: 'after-hydration',
  },
  [tag('animated-image')]: {
    canvas: 'after-hydration', // decodes and paints animation frames onto a 2D canvas surface
  },
  [tag('audio-player')]: {
    mediaPlayback: 'after-hydration', // binds native audio playback, seeking, and playlist auto-advance after hydration
  },
  [tag('audio-waveform')]: {
    canvas: 'after-hydration', // paints peaks after measuring the waveform track
    mediaPlayback: 'after-hydration', // native metadata enables the custom seek and trim controls
  },
  [tag('av-player')]: {
    canvas: 'after-hydration', // paints a waveform onto a 2D canvas surface
    mediaPlayback: 'after-hydration', // drives a custom timeline and transport UI from native media element playback events, not the native controls UI
  },
  [tag('video-playlist')]: {
    mediaPlayback: 'after-hydration', // orchestrates playback state and now-playing selection across nested lr-video instances, which are themselves client-render
  },
  [tag('barcode-scanner')]: {
    mediaPlayback: 'after-hydration', // live camera capture activates after hydration while initial DSD renders complete idle controls
  },
  [tag('pdf-viewer')]: {
    canvas: 'after-hydration', // paints decoded page content onto a 2D canvas surface
    remoteContent: 'client-only', // the document bytes are fetched from the src document
  },
  [tag('pptx-viewer')]: {
    remoteContent: 'client-only', // renders slide content fetched and parsed from the src document
  },
  [tag('docx-viewer')]: {
    remoteContent: 'client-only', // renders document content fetched and parsed from the src document
  },
  [tag('email-viewer')]: {
    remoteContent: 'client-only', // renders message content fetched and parsed from the src document
  },
  [tag('spreadsheet-viewer')]: {
    remoteContent: 'client-only', // renders cell content fetched and parsed from the src document
  },
  [tag('xml-viewer')]: {
    remoteContent: 'client-only', // renders document content fetched and parsed from the src document
  },
  [tag('calendar-viewer')]: {
    remoteContent: 'client-only', // renders calendar entries fetched and parsed from the src document
  },
  [tag('ebook-viewer')]: {
    remoteContent: 'client-only', // renders book content fetched and parsed from the src document
  },
  [tag('svg-viewer')]: {
    remoteContent: 'client-only', // renders sanitized markup fetched from the src document
  },
  [tag('csv-viewer')]: {
    remoteContent: 'client-only', // renders table content fetched and parsed from the src document
  },
  [tag('include')]: {
    remoteContent: 'client-only', // renders sanitized markup fetched from the src document
  },
  [tag('contact-viewer')]: {
    remoteContent: 'client-only', // renders contact fields fetched and parsed from the src document
  },
  [tag('archive-viewer')]: {
    remoteContent: 'client-only', // renders an entry listing fetched and parsed from the src document
  },
  [tag('dataset-viewer')]: {
    remoteContent: 'client-only', // renders row content fetched and parsed from the src document
  },
  [tag('document-preview')]: {
    remoteContent: 'client-only', // renders document content fetched and parsed from the src document
  },
  [tag('html-viewer')]: {
    remoteContent: 'client-only', // renders sanitized markup fetched from the src document
  },
  [tag('openapi-viewer')]: {
    remoteContent: 'client-only', // inline specifications render on the server; src loads through the browser's viewer controller
  },
  [tag('description-list')]: {
    observers: 'after-hydration', // assigned rich terms suppress the data fallback only after slot presence is resolved
  },
  [tag('notebook-viewer')]: {
    remoteContent: 'client-only', // renders cell content fetched and parsed from the src document
  },
  [tag('geojson-viewer')]: {
    remoteContent: 'client-only', // renders feature geometry fetched and parsed from the src document
  },
  [tag('model-viewer')]: {
    canvas: 'after-hydration', // paints the parsed model onto a WebGL canvas surface
    remoteContent: 'client-only', // renders geometry fetched from the src document and parsed by the optional engine
  },
  [tag('document-viewer')]: {
    remoteContent: 'client-only', // lazily loads and composes the renderer matching the requested document, so its body has no content until that load resolves
  },
  [tag('document-compare')]: {
    remoteContent: 'client-only', // composes lr-document-preview for each pane, whose own content depends on a fetch
  },
  [tag('icon')]: {
    remoteContent: 'client-only', // an icon referencing a remote sprite source is fetched, sanitized, and inlined by name
  },
  [tag('intersection-observer')]: {
    observers: 'after-hydration', // reports IntersectionObserver entries for its observed targets; there is nothing to report before an observer runs
  },
  [tag('resize-observer')]: {
    observers: 'after-hydration', // reports ResizeObserver entries for its observed targets; there is nothing to report before an observer runs
  },
  [tag('mutation-observer')]: {
    observers: 'after-hydration', // reports MutationObserver records for its observed targets; there is nothing to report before an observer runs
  },
  [tag('bottom-nav')]: {
    layoutMeasurement: 'after-hydration', // publishes the measured height the fixed bar covers
    observers: 'after-hydration', // a ResizeObserver tracks that height; slotted items are stacked on slotchange
  },
  [tag('section-nav')]: {
    layoutMeasurement: 'after-hydration', // current location follows the rendered sections in their scrollport
    observers: 'after-hydration', // the client discovers headings and tracks changes to the content root
  },
  [tag('gantt')]: {
    layoutMeasurement: 'after-hydration', // the row window and rendered time span follow the measured scroll area
    observers: 'after-hydration', // a ResizeObserver tracks the allocation, unit and table widths
  },
  [tag('kanban')]: {
    layoutMeasurement: 'after-hydration', // windowed columns measure their visible card range from the scrolling list
  },
  [tag('rich-text-editor')]: {
    remoteContent: 'client-only', // the editable document exists only once the client-loaded editor engine mounts; the server renders a read-only fallback
  },
  [tag('markdown-editor')]: {
    layoutMeasurement: 'after-hydration', // automatic textarea height follows the measured source content
  },
  [tag('scheduler')]: {
    layoutMeasurement: 'after-hydration', // the initial business-hours scroll depends on the rendered grid height
    observers: 'after-hydration', // allocation determines whether a week collapses into the narrow day view
  },
  [tag('virtual-list')]: {
    layoutMeasurement: 'after-hydration', // renders only the row window a measured container size selects
    observers: 'after-hydration', // a ResizeObserver drives which rows are in that window
  },
  [tag('log-viewer')]: {
    layoutMeasurement: 'after-hydration', // renders only the row window a measured viewport height selects
    observers: 'after-hydration', // a ResizeObserver tracks viewport height for the visible row slice
  },
  [tag('diagram-viewer')]: {
    observers: 'after-hydration', // renders and sanitizes diagram markup client-side and tracks theme mutations
  },
  [tag('flame-graph')]: {
    canvas: 'after-hydration', // paints its frame layout onto a 2D canvas surface sized after hydration
  },
  [tag('transfer-list')]: {
    layoutMeasurement: 'after-hydration', // windowed panes measure their visible item range from the scrolling list
  },
  [tag('masonry')]: {
    layoutMeasurement: 'after-hydration', // positions items from their measured heights and the measured container width
    observers: 'after-hydration', // a ResizeObserver tracks container and item sizes
  },
  [tag('waterfall-chart')]: {
    layoutMeasurement: 'after-hydration', // recomputes SVG bar geometry from its measured container width
    observers: 'after-hydration', // a ResizeObserver tracks container width for fitted SVG geometry
  },
  [tag('flow-canvas')]: {
    layoutMeasurement: 'after-hydration', // recomputes rendered node/edge geometry from measured container size
  },
  [tag('radio-button')]: {
    layoutMeasurement: 'after-hydration', // the owning group joins adjacent buttons from rendered rects
  },
  [tag('toggle-group')]: {
    layoutMeasurement: 'after-hydration', // joined runs are measured from rendered rects
    observers: 'after-hydration', // group size/appearance/tab-stop projection is driven by Mutation/ResizeObservers
  },
  [tag('navigation-menu')]: {
    layoutMeasurement: 'after-hydration', // the collapsed bar/toggle layout is chosen from the measured allocation
    observers: 'after-hydration', // a ResizeObserver drives the collapse decision and panel positioning
  },
  [tag('navigation-menu-item')]: {
    layoutMeasurement: 'after-hydration', // the flyout panel is positioned from measured trigger/menu rects
  },
  [tag('app-rail')]: {
    layoutMeasurement: 'after-hydration', // responsive collapse state follows viewport media queries
    observers: 'after-hydration', // media-query and persisted collapse observers settle after hydration
  },
  [tag('eval-dataset')]: {
    observers: 'after-hydration', // composes client-render lr-export-button for export actions
  },
  [tag('eval-run')]: {
    layoutMeasurement: 'after-hydration', // composes lr-tool-timeline -> lr-json-viewer -> lr-virtual-list
    observers: 'after-hydration', // windowed tool output rows settle after ResizeObserver measurement
  },
  [tag('file-tree')]: {
    observers: 'after-hydration', // composes client-render lr-tree for the interactive tree hierarchy
  },
  [tag('mind-map')]: {
    layoutMeasurement: 'after-hydration', // resolves live computed token units and SVG geometry after hydration
    observers: 'after-hydration', // tracks allocation changes for fitted radial/tree layout
  },
  [tag('org-chart')]: {
    layoutMeasurement: 'after-hydration', // measures viewport bounds to fit and center the chart after hydration
    observers: 'after-hydration', // ResizeObserver tracks viewport allocation for zoom-to-fit and minimap bounds
  },
  [tag('realtime-session')]: {
    canvas: 'after-hydration', // composes lr-audio-visualizer, whose waveform paints onto a 2D canvas
  },
  [tag('breadcrumb')]: {
    observers: 'after-hydration', // marks the first item and projects cloned separators on slotchange
  },
  [tag('flag')]: {
    remoteContent: 'client-only', // loads SVG flag artwork asynchronously from the optional flags peer
  },
  [tag('flow-minimap')]: {
    canvas: 'after-hydration', // paints the minimap preview onto a 2D canvas surface
    layoutMeasurement: 'after-hydration', // scales viewport bounds from the measured canvas allocation
    observers: 'after-hydration', // ResizeObserver tracks minimap bounds
  },
  [tag('transcript-minimap')]: {
    layoutMeasurement: 'after-hydration', // the number of marks follows the measured height, so the server renders none
    observers: 'after-hydration', // ResizeObserver reports the height; the chat viewport reports its visible range
  },
  [tag('mcp-app')]: {
    remoteContent: 'client-only', // awaits client MessageChannel handshake with the embedded sandbox frame
  },
  [tag('responsive-panel')]: {
    layoutMeasurement: 'after-hydration', // auto mode selects inline vs drawer presentation from measured width
    observers: 'after-hydration', // AllocationObserverController tracks container allocation
  },
  [tag('signature-pad')]: {
    canvas: 'after-hydration', // paints ink strokes onto a 2D canvas surface
    observers: 'after-hydration', // ResizeObserver sizes the backing canvas to the allocated box
  },
  [tag('step')]: {
    observers: 'after-hydration', // receives step ordinal, orientation, connector and interactive role from lr-stepper
  },
  [tag('stepper')]: {
    observers: 'after-hydration', // projects ordinals, orientation and active step state onto slotted lr-step children
  },
  [tag('tab-group')]: {
    observers: 'after-hydration', // projects slotted lr-tab headers into role="tablist" and hides inactive panels
  },
  [tag('activity-feed')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for windowed feed items
    observers: 'after-hydration', // lr-virtual-list tracks scroll viewport size via ResizeObserver
  },
  [tag('agent-eval-dashboard')]: {
    layoutMeasurement: 'after-hydration', // composes lr-lite-chart, which measures allocation before drawing SVG
    observers: 'after-hydration', // lr-lite-chart tracks container size via ResizeObserver
  },
  [tag('agent-workspace')]: {
    layoutMeasurement: 'after-hydration', // composes lr-message-parts, lr-retrieval-results and lr-tool-timeline
    observers: 'after-hydration', // composes lr-context-inspector (client-render lr-export-button) and virtualized panels
  },
  [tag('approval-queue')]: {
    layoutMeasurement: 'after-hydration', // composes lr-tool-approval-dialog -> lr-json-viewer -> lr-virtual-list
    observers: 'after-hydration', // nested JSON payload viewer tracks viewport size via ResizeObserver
  },
  [tag('change-review')]: {
    layoutMeasurement: 'after-hydration', // composes lr-diff-view -> lr-virtual-list for large diffs
    observers: 'after-hydration', // nested diff view tracks viewport size via ResizeObserver
  },
  [tag('chunk-inspector')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for windowed chunk lists
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('confirm-bar')]: {
    layoutMeasurement: 'after-hydration', // composes lr-json-viewer -> lr-virtual-list for structured payloads
    observers: 'after-hydration', // nested JSON viewer tracks viewport size via ResizeObserver
  },
  [tag('context-inspector')]: {
    observers: 'after-hydration', // composes client-render lr-export-button for context export
  },
  [tag('diff-view')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for windowed diff hunks
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('drilldown-panel')]: {
    observers: 'after-hydration', // composes lr-breadcrumb and lr-tab-group
    remoteContent: 'client-only', // composes lr-document-preview for fetched document panes
  },
  [tag('entity-dossier')]: {
    layoutMeasurement: 'after-hydration', // composes lr-chunk-inspector -> lr-virtual-list
    observers: 'after-hydration', // composes lr-tab-group and windowed chunk inspector
  },
  [tag('eval-result')]: {
    layoutMeasurement: 'after-hydration', // composes lr-diff-view -> lr-virtual-list
    observers: 'after-hydration', // nested diff view tracks viewport size via ResizeObserver
  },
  [tag('ingestion-queue')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for queued jobs
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('json-viewer')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for large JSON trees
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('knowledge-base-admin')]: {
    layoutMeasurement: 'after-hydration', // composes lr-ingestion-queue -> lr-virtual-list
    observers: 'after-hydration', // nested ingestion queue tracks viewport size via ResizeObserver
  },
  [tag('locale-picker')]: {
    remoteContent: 'client-only', // composes lr-flag, whose artwork loads asynchronously from the optional peer
  },
  [tag('memory-panel')]: {
    layoutMeasurement: 'after-hydration', // composes lr-confirm-bar and lr-provenance-panel
    observers: 'after-hydration', // nested JSON/chunk views track viewport size via ResizeObserver
  },
  [tag('message-parts')]: {
    layoutMeasurement: 'after-hydration', // composes lr-json-viewer -> lr-virtual-list for structured tool/data parts
    observers: 'after-hydration', // nested JSON viewer tracks viewport size via ResizeObserver
  },
  [tag('neighbor-list')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for windowed neighbor rows
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('phone-input')]: {
    remoteContent: 'client-only', // composes lr-flag when flags are enabled, loading artwork from the optional peer
  },
  [tag('prompt-input')]: {
    observers: 'after-hydration', // composes client-render lr-source-picker for source attachment
  },
  [tag('provenance-panel')]: {
    layoutMeasurement: 'after-hydration', // composes lr-chunk-inspector -> lr-virtual-list
    observers: 'after-hydration', // nested chunk inspector tracks viewport size via ResizeObserver
  },
  [tag('rag-eval-dashboard')]: {
    layoutMeasurement: 'after-hydration', // composes lr-lite-chart, which measures allocation before drawing SVG
    observers: 'after-hydration', // lr-lite-chart tracks container size via ResizeObserver
  },
  [tag('retrieval-results')]: {
    layoutMeasurement: 'after-hydration', // composes lr-chunk-inspector and lr-virtual-list
    observers: 'after-hydration', // windowed results track viewport size via ResizeObserver
  },
  [tag('retrieval-trace')]: {
    layoutMeasurement: 'after-hydration', // composes lr-chunk-inspector -> lr-virtual-list
    observers: 'after-hydration', // nested chunk inspector tracks viewport size via ResizeObserver
  },
  [tag('style-panel')]: {
    remoteContent: 'client-only', // composes lr-locale-picker -> lr-flag
  },
  [tag('terminal')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for windowed output lines
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('thread-list')]: {
    layoutMeasurement: 'after-hydration', // composes lr-virtual-list for windowed conversation threads
    observers: 'after-hydration', // lr-virtual-list tracks viewport size via ResizeObserver
  },
  [tag('tool-approval-dialog')]: {
    layoutMeasurement: 'after-hydration', // composes lr-json-viewer -> lr-virtual-list for parameter inspection
    observers: 'after-hydration', // nested JSON viewer tracks viewport size via ResizeObserver
  },
  [tag('tool-call-block')]: {
    layoutMeasurement: 'after-hydration', // composes lr-json-viewer -> lr-virtual-list for argument inspection
    observers: 'after-hydration', // nested JSON viewer tracks viewport size via ResizeObserver
  },
  [tag('tool-result-view')]: {
    layoutMeasurement: 'after-hydration', // composes lr-json-viewer -> lr-virtual-list for structured results
    observers: 'after-hydration', // nested JSON viewer tracks viewport size via ResizeObserver
  },
  [tag('tool-timeline')]: {
    layoutMeasurement: 'after-hydration', // composes lr-tool-result-view and lr-tool-approval-dialog
    observers: 'after-hydration', // nested JSON viewers track viewport size via ResizeObserver
  },
} satisfies Record<string, LyraSsrTagCapabilities>);

/**
 * Every `render-and-hydrate` tag reviewed and confirmed to have NO entry in
 * {@link LYRA_SSR_TAG_CAPABILITIES} -- i.e. its initial declarative-shadow-DOM output is complete
 * and correct on its own, indefinitely, whether or not hydration JavaScript ever runs. A tag
 * belongs in exactly one of this list or `LYRA_SSR_TAG_CAPABILITIES`; membership in neither means
 * the tag was never reviewed, which `pnpm test:ssr` treats as a failure rather than an implicit
 * `'static-safe'` default.
 */
export const LYRA_SSR_AUDITED_STATIC_SAFE_TAGS = Object.freeze([
  'lr-accordion',
  'lr-accordion-item',
  'lr-action-bar',
  'lr-agent-question',
  'lr-agent-run',
  'lr-agent-trace',
  'lr-alert',
  'lr-animation',
  'lr-app-rail-group',
  'lr-app-rail-item',
  'lr-artifact-panel',
  'lr-attachment-chip',
  'lr-attachment-trigger',
  'lr-avatar',
  'lr-avatar-group',
  'lr-background-runs',
  'lr-badge',
  'lr-bar-list',
  'lr-barcode',
  'lr-branch-picker',
  'lr-breadcrumb-item',
  'lr-browser-frame',
  'lr-budget-meter',
  'lr-button',
  'lr-button-group',
  'lr-calendar',
  'lr-callout',
  'lr-card',
  'lr-carousel',
  'lr-carousel-item',
  'lr-category-bar',
  'lr-chat-composer',
  'lr-chat-message',
  'lr-chat-viewport',
  'lr-checkbox',
  'lr-checkbox-group',
  'lr-checkpoint',
  'lr-chip',
  'lr-chip-group',
  'lr-chord',
  'lr-choropleth',
  'lr-citation-badge',
  'lr-claim-evidence',
  'lr-code-block',
  'lr-code-block-core',
  'lr-code-editor',
  'lr-color-picker',
  'lr-combobox',
  'lr-command-palette',
  'lr-comment-thread',
  'lr-commit-card',
  'lr-community-card',
  'lr-compare-panel',
  'lr-condition-builder',
  'lr-connector-manager',
  'lr-context-menu',
  // The initial field retains its committed code; interactive selection requires hydration.
  'lr-currency-picker',
  'lr-context-meter',
  'lr-control-group',
  'lr-conversation-item',
  'lr-copy-button',
  // The server render shows the elapsed or remaining time at render time; ticking only refreshes it.
  'lr-counter',
  // Catalog labels, committed identifiers and decorative flags need no browser capability.
  'lr-country-picker',
  'lr-dashboard-grid',
  'lr-data-grid',
  'lr-date-input',
  'lr-date-picker',
  'lr-date-time-input',
  'lr-details',
  'lr-dialog',
  'lr-divider',
  'lr-document-library',
  'lr-drawer',
  'lr-drop-zone',
  'lr-dropdown',
  'lr-dropdown-item',
  'lr-editable',
  'lr-element-picker',
  'lr-embedding-explorer',
  'lr-emoji-picker',
  'lr-empty',
  'lr-entity-card',
  'lr-entity-chip',
  'lr-env-list',
  'lr-export-button',
  'lr-file-icon',
  'lr-file-input',
  'lr-filter-bar',
  'lr-flow-controls',
  'lr-flow-node',
  'lr-flow-run-status',
  'lr-format-bytes',
  'lr-format-date',
  'lr-format-duration',
  'lr-format-number',
  'lr-funnel',
  'lr-gauge',
  'lr-generation-metrics',
  'lr-graph-legend',
  'lr-graph-query-builder',
  'lr-grounding-summary',
  'lr-handoff-divider',
  'lr-help',
  'lr-highlight-layer',
  'lr-icon-button',
  'lr-image-comparer',
  'lr-image-viewer',
  'lr-input',
  'lr-json-schema-viewer',
  'lr-kbd',
  'lr-key-value-input',
  'lr-knowledge-base',
  'lr-known-date',
  'lr-lightbox',
  // The trigger link and its thumbnail render completely; opening the lightbox needs hydration.
  'lr-lightbox-item',
  'lr-live-region',
  'lr-markdown',
  'lr-markdown-core',
  'lr-media-card',
  'lr-mention-popover',
  'lr-menu',
  'lr-menu-item',
  'lr-menu-label',
  'lr-menubar',
  'lr-menubar-item',
  'lr-message-actions',
  'lr-message-feedback',
  'lr-model-select',
  'lr-model-settings-panel',
  'lr-multi-split',
  'lr-native-time-input',
  'lr-node-palette',
  'lr-notification-list',
  'lr-number-input',
  'lr-option',
  'lr-otp-input',
  'lr-page',
  'lr-pagination',
  'lr-pan-zoom',
  'lr-path-strip',
  'lr-period-picker',
  'lr-permission-grant',
  'lr-permission-rules',
  'lr-pivot-table',
  'lr-policy-summary',
  'lr-poll-status',
  'lr-popover',
  'lr-popup',
  'lr-progress-bar',
  'lr-progress-ring',
  'lr-prompt-queue',
  'lr-prompt-studio',
  'lr-push-to-talk',
  'lr-radial-bar',
  'lr-radio',
  'lr-radio-group',
  'lr-duration-input',
  'lr-recurrence-input',
  'lr-rag-answer',
  'lr-random-content',
  'lr-rating',
  'lr-relative-time',
  'lr-reorder-item',
  'lr-reorder-list',
  'lr-research-progress',
  'lr-result-card',
  'lr-result-field',
  'lr-retrieval-compare',
  'lr-retrieval-search',
  'lr-rubric-form',
  'lr-sankey',
  'lr-scroller',
  'lr-search-query-input',
  'lr-segmented',
  'lr-select',
  'lr-selection-toolbar',
  'lr-sequence-playback',
  'lr-sequence-strip',
  'lr-sheet',
  'lr-skeleton',
  'lr-slider',
  'lr-source-card',
  'lr-source-list',
  'lr-source-picker',
  'lr-span-waterfall',
  'lr-sparkline',
  'lr-spinner',
  'lr-split-panel',
  'lr-stack-trace',
  'lr-stat',
  'lr-stream-status',
  'lr-streaming-text',
  'lr-streaming-text-core',
  'lr-subagent-panel',
  'lr-suggestion-chips',
  'lr-swatch-picker',
  'lr-switch',
  'lr-tab',
  'lr-tab-panel',
  'lr-table',
  'lr-tag',
  'lr-task-list',
  'lr-test-results',
  'lr-textarea',
  'lr-thinking-panel',
  'lr-time-input',
  'lr-time-range',
  'lr-tile-map',
  'lr-time-strip',
  'lr-time-zone-picker',
  'lr-timeline',
  'lr-timeline-item',
  'lr-toast',
  'lr-toast-item',
  'lr-todo-list',
  'lr-toggle',
  'lr-token-input',
  'lr-tool-call-chip',
  'lr-tool-param-form',
  'lr-tool-result-dialog',
  'lr-tool-select-dialog',
  'lr-tooltip',
  'lr-tour',
  'lr-trace-tree',
  'lr-transcript-feed',
  'lr-transfer-manager',
  'lr-tree-item',
  'lr-tree-select',
  'lr-treemap',
  'lr-typing-indicator',
  'lr-unit-picker',
  'lr-usage-badge',
  'lr-visually-hidden',
  'lr-voice-picker',
  'lr-widget',
  'lr-widget-renderer',
  'lr-zoomable-frame',
]);

/**
 * Derives static safety from one tag's capability record: any `'after-hydration'`/`'client-only'`
 * entry makes it `'hydration-required'`; an empty record defaults to `'static-safe'`. The empty-
 * record default is deliberately available to callers that already know the record reflects a
 * completed review (as `LYRA_SSR_TAG_CAPABILITIES` entries do) -- {@link buildLyraSsrStaticSafety}
 * does NOT rely on it for a tag missing from that record entirely, which is a different, unreviewed
 * case handled by requiring {@link LYRA_SSR_AUDITED_STATIC_SAFE_TAGS} membership instead.
 */
export function deriveLyraSsrStaticSafety(capabilities: LyraSsrTagCapabilities): LyraSsrStaticSafety {
  const hasHydrationDependentCapability = (Object.keys(capabilities) as LyraSsrCapabilityName[]).some(
    (capabilityName) => capabilities[capabilityName] !== undefined,
  );
  return hasHydrationDependentCapability ? 'hydration-required' : 'static-safe';
}

export interface LyraSsrStaticSafetyResult {
  /** One entry per classified tag; a tag absent here was neither capability-bearing nor audited. */
  classification: Readonly<Record<string, LyraSsrStaticSafety>>;
  /** Every supplied tag classified in neither source -- non-empty means the check must fail closed. */
  unaudited: readonly string[];
}

function defineClassificationEntry(
  classification: Record<string, LyraSsrStaticSafety>,
  tagName: string,
  safety: LyraSsrStaticSafety,
): void {
  Object.defineProperty(classification, tagName, {
    value: safety,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

/**
 * Classifies every supplied tag as `'static-safe'` or `'hydration-required'`, fail-closed: a tag
 * present in neither `tagCapabilities` (non-empty record) nor `auditedStaticSafeTags` is reported
 * in `unaudited` instead of silently defaulting to `'static-safe'`. Pure and fixture-friendly --
 * `scripts/check-ssr.mjs` calls it with the real inventory; tests call it with small fixture lists.
 */
export function buildLyraSsrStaticSafety(
  tags: readonly string[],
  tagCapabilities: Readonly<Record<string, LyraSsrTagCapabilities>>,
  auditedStaticSafeTags: readonly string[],
): LyraSsrStaticSafetyResult {
  const auditedSet = new Set(auditedStaticSafeTags);
  const classification: Record<string, LyraSsrStaticSafety> = Object.create(null) as Record<
    string,
    LyraSsrStaticSafety
  >;
  const unaudited: string[] = [];
  for (const tagName of tags) {
    const capabilities = Object.hasOwn(tagCapabilities, tagName)
      ? tagCapabilities[tagName]
      : undefined;
    if (capabilities && Object.keys(capabilities).length > 0) {
      defineClassificationEntry(classification, tagName, deriveLyraSsrStaticSafety(capabilities));
    } else if (auditedSet.has(tagName)) {
      defineClassificationEntry(classification, tagName, 'static-safe');
    } else {
      unaudited.push(tagName);
    }
  }
  return { classification: Object.freeze(classification), unaudited: Object.freeze(unaudited) };
}

const lyraSsrStaticSafetyResult = buildLyraSsrStaticSafety(
  LYRA_SSR_RENDER_AND_HYDRATE_TAGS,
  LYRA_SSR_TAG_CAPABILITIES,
  LYRA_SSR_AUDITED_STATIC_SAFE_TAGS,
);

/** Explicit `'static-safe'` / `'hydration-required'` classification for every `render-and-hydrate`
 *  tag; see {@link LyraSsrStaticSafety}. */
export const LYRA_SSR_STATIC_SAFETY: Readonly<Record<string, LyraSsrStaticSafety>> =
  lyraSsrStaticSafetyResult.classification;

/** Returns the static-safety classification for a `render-and-hydrate` Lyra tag, or `undefined`
 *  for a tag outside that tier (including every `client-render` tag, which is hydration-dependent
 *  by construction and carries no separate classification here). */
export function getLyraSsrStaticSafety(tagName: string): LyraSsrStaticSafety | undefined {
  return Object.hasOwn(LYRA_SSR_STATIC_SAFETY, tagName)
    ? LYRA_SSR_STATIC_SAFETY[tagName]
    : undefined;
}

/** Machine-readable support contract for server renderers and integration diagnostics. */
export const LYRA_SSR_SUPPORT_MATRIX = Object.freeze({
  imports: Object.freeze({
    root: 'server-safe' as const,
    granular: 'server-safe' as const,
    all: 'server-safe' as const,
    serverAll: 'server-safe' as const,
  }),
  registrations: Object.freeze({
    root: 'none' as const,
    all: 'complete-inventory' as const,
    serverAll: 'complete-inventory' as const,
  }),
  declarativeShadowDom: Object.freeze({
    mode: 'render-and-hydrate' as const,
    tags: LYRA_SSR_RENDER_AND_HYDRATE_TAGS,
    /** `'static-safe'` / `'hydration-required'` per tag; see {@link LyraSsrStaticSafety}. */
    staticSafety: LYRA_SSR_STATIC_SAFETY,
  }),
  browserFallback: Object.freeze({
    mode: 'client-render' as const,
    tags: LYRA_SSR_CLIENT_RENDER_TAGS,
    reasons: LYRA_SSR_CLIENT_RENDER_REASONS,
  }),
  capabilities: Object.freeze({
    layoutMeasurement: 'after-hydration',
    observers: 'after-hydration',
    canvas: 'after-hydration',
    mediaPlayback: 'after-hydration',
    remoteContent: 'client-only',
  }),
});

/** Returns the declared initial-render mode for a Lyra tag, or `undefined` for another element. */
export function getLyraSsrMode(tagName: string): LyraSsrMode | undefined {
  if (clientRenderTagSet.has(tagName)) return 'client-render';
  return allTagSet.has(tagName) ? 'render-and-hydrate' : undefined;
}

/** The event-path protocol `@lit-labs/ssr-dom-shim`'s `EventTarget` walks while dispatching. */
interface SsrShimEventTarget {
  __eventTargetParent?: unknown;
  __host?: { __shadowRoot?: unknown };
  __resolveFullEventPath(): unknown[];
}

function isSsrShimEventTarget(value: unknown): value is SsrShimEventTarget {
  return value !== null && typeof value === 'object' &&
    typeof (value as Partial<SsrShimEventTarget>).__resolveFullEventPath === 'function';
}

function constructSsrShimElement(ctor: unknown): HTMLElement | undefined {
  if (typeof ctor !== 'function') return undefined;
  try {
    const element: unknown = new (ctor as new () => unknown)();
    return isSsrShimEventTarget(element) ? element as unknown as HTMLElement : undefined;
  } catch {
    // A browser `HTMLElement` is not directly constructible.
    return undefined;
  }
}

/**
 * Creates the placeholder `LyraSsrFallbackRenderer` exposes as its `element`: an instance of the
 * server DOM shim's `HTMLElement` (global, or the class of the shim's `litServerRoot`), so the
 * event path of a nested element runs through it exactly as through any other server element.
 * Without a shim, a minimal object that implements the same event-parent protocol and delegates
 * the rest of the path to its parent.
 */
function createSsrPlaceholderElement(): HTMLElement {
  const globals = globalThis as typeof globalThis & { litServerRoot?: unknown };
  const fromShim = constructSsrShimElement(globals.HTMLElement) ??
    (isSsrShimEventTarget(globals.litServerRoot)
      ? constructSsrShimElement((globals.litServerRoot as { constructor?: unknown }).constructor)
      : undefined);
  if (fromShim) return fromShim;
  const placeholder = {
    __eventListeners: new Map<string, unknown>(),
    __captureEventListeners: new Map<string, unknown>(),
    __eventTargetParent: undefined as unknown,
    __host: undefined as SsrShimEventTarget['__host'],
    addEventListener(): void {},
    removeEventListener(): void {},
    dispatchEvent(): boolean {
      return true;
    },
    getRootNode(): unknown {
      return placeholder.__host?.__shadowRoot;
    },
    __resolveFullEventPath(): unknown[] {
      const parent = placeholder.__eventTargetParent;
      return isSsrShimEventTarget(parent) ? [placeholder, ...parent.__resolveFullEventPath()] : [placeholder];
    },
  };
  return placeholder as unknown as HTMLElement;
}

/**
 * An `@lit-labs/ssr`-compatible renderer for the explicit client-render tier.
 * Put it before Lit's renderer so browser-dependent constructors are not invoked on the server.
 */
export class LyraSsrFallbackRenderer {
  static matchesClass(
    _constructor: CustomElementConstructor,
    tagName: string,
    _attributes: Map<string, string>,
  ): boolean {
    return clientRenderTagSet.has(tagName);
  }

  readonly tagName: string;
  // Inert element placeholder: `@lit-labs/ssr` pushes it on `eventTargetStack`, makes it the event
  // parent of the light-DOM children rendered inside it, and walks it while dispatching their
  // server-side events (a `@lit/context` request, for one). It must therefore be a real server DOM
  // event target, without instantiating the browser-dependent custom element itself.
  readonly element: HTMLElement = createSsrPlaceholderElement();
  private readonly attributes = new Map<string, string>();

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  connectedCallback(): void {}
  attributeChangedCallback(_name: string, _old: string | null, _value: string | null): void {}

  setProperty(_name: string, _value: unknown): void {
    // Property bindings are not serializable. Author initial fallback state as attributes and
    // assign live properties in the application during or after browser upgrade.
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name.toLowerCase(), value);
  }

  get shadowRootOptions(): ShadowRootInit {
    return { mode: 'open' };
  }

  renderShadow(renderInfo: unknown): undefined {
    // `@lit-labs/ssr` pushes the renderer onto `customElementHostStack` before calling
    // `renderShadow` and only pops it when a shadow template is returned. Pop `this` here so
    // following sibling elements do not inherit a leaked host context.
    if (renderInfo !== null && typeof renderInfo === 'object') {
      const stack = (renderInfo as { customElementHostStack?: unknown }).customElementHostStack;
      if (Array.isArray(stack) && stack.at(-1) === this) {
        stack.pop();
      }
    }
    return undefined;
  }

  renderLight(_renderInfo: unknown): undefined {
    return undefined;
  }

  renderAttributes(): string[] {
    return [...this.attributes].map(([name, value]) =>
      value === '' ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`,
    );
  }
}

export interface LyraLitElementRendererConstructor {
  new (tagName: string): object;
  readonly prototype: object;
  matchesClass(
    constructor: CustomElementConstructor,
    tagName: string,
    attributes: Map<string, string>,
  ): boolean;
}

interface SsrRenderableElement {
  children?: unknown;
  childNodes?: unknown;
  querySelector?: unknown;
  querySelectorAll?: unknown;
  closest?: unknown;
  style?: unknown;
}

const emptyElements = Object.freeze([]);

function defineSsrValue(element: object, name: string, value: unknown): void {
  Object.defineProperty(element, name, { configurable: true, value });
}

function prepareLyraElementForSsr(value: unknown): void {
  if (value == null || typeof value !== 'object') return;
  const element = value as SsrRenderableElement;
  if (element.children == null) defineSsrValue(element, 'children', emptyElements);
  if (element.childNodes == null) defineSsrValue(element, 'childNodes', emptyElements);
  if (typeof element.querySelector !== 'function') defineSsrValue(element, 'querySelector', () => null);
  if (typeof element.querySelectorAll !== 'function') defineSsrValue(element, 'querySelectorAll', () => emptyElements);
  if (typeof element.closest !== 'function') defineSsrValue(element, 'closest', () => null);
  if (element.style == null) {
    defineSsrValue(element, 'style', {
      getPropertyValue: () => '',
      removeProperty: () => '',
      setProperty: () => undefined,
    });
  }
}

function collectLyraHosts(root: ParentNode): Element[] {
  const hosts: Element[] = [];
  const seenHosts = new Set<Element>();
  const seenRoots = new Set<ParentNode>();
  const pendingRoots: ParentNode[] = [root];

  for (let rootIndex = 0; rootIndex < pendingRoots.length; rootIndex += 1) {
    const currentRoot = pendingRoots[rootIndex]!;
    if (seenRoots.has(currentRoot)) continue;
    seenRoots.add(currentRoot);

    const rootLocalName = (currentRoot as ParentNode & { localName?: unknown }).localName;
    const elements = [
      ...(typeof rootLocalName === 'string' ? [currentRoot as Element] : []),
      // A form control named `querySelectorAll` replaces the method of its form.
      ...(typeof currentRoot.querySelectorAll === 'function'
        ? currentRoot.querySelectorAll('*')
        : Element.prototype.querySelectorAll.call(currentRoot, '*')),
    ];

    for (const element of elements) {
      if (isHtmlNamespace(element.namespaceURI) && getLyraSsrMode(element.localName) !== undefined && !seenHosts.has(element)) {
        seenHosts.add(element);
        hosts.push(element);
      }
      // A form can return a named control or a list of controls for shadowRoot.
      const shadow = element.shadowRoot;
      if (shadow && safeNodeType(shadow) === 11) pendingRoots.push(shadow);
    }
  }

  return hosts;
}

/**
 * Builds the renderer list expected by `@lit-labs/ssr` without making that server package a
 * browser dependency. Lyra's adapter supplies the inert light-DOM/style methods omitted by Lit's
 * deliberately small server DOM; it does not install `window`, `document`, or other globals.
 */
export function lyraSsrElementRenderers<T extends LyraLitElementRendererConstructor>(
  litElementRenderer: T,
): [typeof LyraSsrFallbackRenderer, T] {
  const parent = litElementRenderer.prototype as {
    connectedCallback?: () => void;
    renderShadow?: (renderInfo: unknown) => unknown;
  };
  // A class expression may only extend a type parameter whose construct signature is a single
  // rest parameter, which `LyraLitElementRendererConstructor`'s `new (tagName: string)` is not.
  // Widening locally keeps the public signature honest (`T` in, `T` out) — same idiom as the
  // `Constructor<T>` aliases the internal mixins use.
  const base = litElementRenderer as unknown as new (...args: any[]) => object;
  class LyraRenderAndHydrateRenderer extends base {
    connectedCallback(): void {
      prepareLyraElementForSsr((this as unknown as { element?: unknown }).element);
      parent.connectedCallback?.call(this);
    }

    renderShadow(renderInfo: unknown): unknown {
      const result = parent.renderShadow?.call(this, renderInfo);
      const { element } = this as unknown as {
        element?: { [SERVER_TEXTAREA_TEXT]?: () => string | readonly string[] };
      };
      const text = element?.[SERVER_TEXTAREA_TEXT]?.();
      if (!text || (Array.isArray(text) && text.length === 0)) return result;
      return withServerTextareaText(result, text);
    }
  }
  return [LyraSsrFallbackRenderer, LyraRenderAndHydrateRenderer as unknown as T];
}

// Lit releases nested elements when their parent hydrates. An undefined shadow host
// cannot start that chain, even though its registered descendants are connected.
function awaitingDefinition(element: Element): boolean {
  while (element.hasAttribute('defer-hydration')) {
    const root = element.getRootNode();
    if (root.nodeType !== 11 || !('host' in root)) break;
    element = (root as ShadowRoot).host;
    if (!element.matches(':defined')) return true;
  }
  return false;
}

/**
 * Awaits registered Lyra hosts' current updates and reports their runtime readiness.
 * A first update blocked by an unregistered shadow host is reported without waiting for registration.
 * The search includes the supplied root and descendants of every reachable open shadow root.
 */
export async function diagnoseLyraHydration(
  root?: ParentNode,
): Promise<readonly LyraHydrationDiagnostic[]> {
  const ambientDocument = typeof document === 'undefined' ? undefined : document;
  const scope = root ?? ambientDocument;
  if (!scope) return [];

  const candidates = collectLyraHosts(scope);

  return Promise.all(
    candidates.map(async (element): Promise<LyraHydrationDiagnostic> => {
      const tagName = element.localName;
      const mode = getLyraSsrMode(tagName) ?? 'client-render';
      const registry =
        ownRegistry(element) ??
        (element.ownerDocument === ambientDocument && typeof customElements !== 'undefined'
          ? customElements
          : undefined);
      const ctor = registry?.get(tagName);
      if (!ctor) {
        return { element, tag: tagName, mode, status: 'unregistered' };
      }

      try {
        const host = element as Element & { hasUpdated?: boolean; renderRoot?: Node; updateComplete?: Promise<unknown> };
        // Lit creates renderRoot and enables updates on first connection. Server markup
        // can already provide a shadow root while that first update is still blocked, including
        // when a detached Declarative Shadow DOM host has not upgraded to its class yet.
        // Decide whether the first update is blocked before reading `updateComplete` so a
        // detached host with a rejecting getter never leaks an unhandled rejection.
        const pending = host.hasUpdated === false && !host.renderRoot;
        const blocked = host.isConnected
          ? pending && awaitingDefinition(element)
          : pending || (typeof ctor === 'function' && !(element instanceof ctor));
        if (blocked) {
          if (!host.shadowRoot) return { element, tag: tagName, mode, status: 'missing-shadow-root' };
          const error = new DOMException(host.isConnected
            ? 'The first update requires the enclosing shadow host to upgrade.'
            : 'The first update requires a connection to the document.', 'InvalidStateError');
          return { element, tag: tagName, mode, status: 'update-failed', error };
        }
        const updateComplete = host.updateComplete;
        if (updateComplete) await updateComplete;
      } catch (error) {
        return { element, tag: tagName, mode, status: 'update-failed', error };
      }

      if (!element.shadowRoot) {
        return { element, tag: tagName, mode, status: 'missing-shadow-root' };
      }
      return {
        element,
        tag: tagName,
        mode,
        status: 'ready',
      };
    }),
  );
}
