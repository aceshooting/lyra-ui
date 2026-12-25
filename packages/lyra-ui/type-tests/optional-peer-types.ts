import type {
  ChartConfiguration,
  Plugin } from 'chart.js';
import type { Map as MapLibreMap,
  StyleSpecification } from 'maplibre-gl';
import type {
  LyraChart,
  LyraChartConfiguration,
  LyraChartPlugin,
  } from '../src/components/charts/chart/chart.class.js';
import type {
  LyraMarkdown,
  LyraMarkedParser,
  MarkedExtension,
  MarkedParserContext,
  MarkedRenderer,
} from '../src/components/conversation/markdown/markdown.class.js';
import type {
  LyraMarkedParser as CoreMarkedParser,
  MarkedExtension as CoreMarkedExtension,
  MarkedParserContext as CoreMarkedParserContext,
  MarkedRenderer as CoreMarkedRenderer,
} from '../src/components/conversation/markdown/markdown-core.class.js';
import { preloadMarkdown, type MarkdownDeps, type MarkedModule } from '../src/components/lr-markdown.js';
import type {
  MarkdownDeps as CoreMarkdownDeps,
  MarkedModule as CoreMarkedModule,
} from '../src/components/lr-markdown-core.js';
import { loadBoxPlotAndRegister, type ChartJsModule } from '../src/components/charts/chart/box-plot.class.js';
import type { LyraMap } from '../src/components/media/map/map.class.js';
import type { LyraMapInstance,
  LyraMapStyleSpecification,
  ChartJsModule as RootChartJsModule,
  MarkdownDeps as RootMarkdownDeps,
  MarkedModule as RootMarkedModule,
} from '../src/lyra.js';
import { DocumentAnchorTarget } from '../src/internal/anchor-target.js';
import { TextViewerTarget } from '../src/internal/text-viewer-target.js';

type IsAny<Value> = 0 extends (1 & Value) ? true : false;
type AssertFalse<Value extends false> = Value;
type AssertTrue<Value extends true> = Value;

type _ChartConfigIsNotAny = AssertFalse<IsAny<NonNullable<LyraChart['config']>>>;
type _ChartPluginIsNotAny = AssertFalse<IsAny<LyraChart['plugins'][number]>>;
type _MarkdownParserIsNotAny = AssertFalse<IsAny<NonNullable<LyraMarkdown['marked']>>>;
type _MarkdownConstructorArgumentIsNotAny = AssertFalse<
  IsAny<ConstructorParameters<typeof LyraMarkdown>[number]>
>;
type _MapStyleIsNotAny = AssertFalse<IsAny<LyraMapStyleSpecification>>;
type _MapInstanceIsNotAny = AssertFalse<IsAny<LyraMapInstance>>;
type _MapGetterIsNotAny = AssertFalse<IsAny<NonNullable<LyraMap['map']>>>;
type _AnchorTargetConstructorArgumentIsNotAny = AssertFalse<
  IsAny<ConstructorParameters<ReturnType<typeof DocumentAnchorTarget>>[number]>
>;
type _TextViewerTargetConstructorArgumentIsNotAny = AssertFalse<
  IsAny<ConstructorParameters<ReturnType<typeof TextViewerTarget>>[number]>
>;
declare const markedParser: LyraMarkedParser;
declare const markedExtension: MarkedExtension;
markedParser.use(markedExtension, markedExtension);

// Every type a public property or function names has a public route; the peer loaders do not.
type Same<Left, Right> = [Left, Right] extends [Right, Left] ? true : false;
type _MarkedPropertyIsNameable = AssertTrue<Same<NonNullable<LyraMarkdown['marked']>, LyraMarkedParser>>;
type _CoreMarkdownTypesMatch = AssertTrue<Same<
  [LyraMarkedParser, MarkedExtension, MarkedParserContext, MarkedRenderer],
  [CoreMarkedParser, CoreMarkedExtension, CoreMarkedParserContext, CoreMarkedRenderer]
>>;
type _PreloadMarkdownResultIsNameable = AssertTrue<Same<Awaited<ReturnType<typeof preloadMarkdown>>, MarkdownDeps>>;
type _MarkdownDepsMatch = AssertTrue<Same<
  [MarkdownDeps, MarkedModule, MarkdownDeps, MarkedModule],
  [CoreMarkdownDeps, CoreMarkedModule, RootMarkdownDeps, RootMarkedModule]
>>;
type _ChartJsModuleMatches = AssertTrue<Same<ChartJsModule, RootChartJsModule>>;
const chartImporter: NonNullable<Parameters<typeof loadBoxPlotAndRegister>[0]> =
  async (): Promise<ChartJsModule | null> => null;
void chartImporter;
type _ChartJsConfigFitsPeerNeutralSurface = AssertTrue<
  ChartConfiguration extends LyraChartConfiguration ? true : false
>;
type _ChartJsPluginFitsPeerNeutralSurface = AssertTrue<
  Plugin extends LyraChartPlugin ? true : false
>;
type _MapLibreStyleFitsPeerNeutralSurface = AssertTrue<
  StyleSpecification extends LyraMapStyleSpecification ? true : false
>;
type _MapLibreMapFitsPeerNeutralSurface = AssertTrue<
  MapLibreMap extends LyraMapInstance ? true : false
>;
type _MapGetterUsesPeerNeutralSurface = AssertTrue<
  NonNullable<LyraMap['map']> extends LyraMapInstance ? true : false
>;

export type OptionalPeerPublicTypeAssertions =
  | _MarkedPropertyIsNameable
  | _CoreMarkdownTypesMatch
  | _PreloadMarkdownResultIsNameable
  | _MarkdownDepsMatch
  | _ChartJsModuleMatches
  | _ChartConfigIsNotAny
  | _ChartPluginIsNotAny
  | _MarkdownParserIsNotAny
  | _MarkdownConstructorArgumentIsNotAny
  | _MapStyleIsNotAny
  | _MapInstanceIsNotAny
  | _MapGetterIsNotAny
  | _AnchorTargetConstructorArgumentIsNotAny
  | _TextViewerTargetConstructorArgumentIsNotAny
  | _ChartJsConfigFitsPeerNeutralSurface
  | _ChartJsPluginFitsPeerNeutralSurface
  | _MapLibreStyleFitsPeerNeutralSurface
  | _MapLibreMapFitsPeerNeutralSurface
  | _MapGetterUsesPeerNeutralSurface;
