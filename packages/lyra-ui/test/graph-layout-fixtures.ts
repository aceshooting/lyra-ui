import * as graphSupport from './graph-test-support.js';

export const { fixture, expect, html, waitUntil, aTimeout, oneEvent, select, LyraGraphElement, layeredLayout, invalidateLyraTheme, ANNOUNCEMENT_SINK_ATTRIBUTE, resetMouse, sendMouse, asTestGraph, mediaQueryOverride, nodes, links, announcementSink, announcementTexts, stubPointerCapture, stubNoOwnerWindow, NODE_COUNT_TIMEOUT, ALPHA_SETTLE_TIMEOUT, waitForCanvasBackingStore, stubIntersectionObserver } = graphSupport;

export type GraphSimulationNode = graphSupport.GraphSimulationNode;

export type GraphSimulationLink = graphSupport.GraphSimulationLink;

export type LyraGraph = graphSupport.LyraGraph;

export type LyraGraphEdge = graphSupport.LyraGraphEdge;

export type LyraGraphNode = graphSupport.LyraGraphNode;

export type LyraGraphNodeLabelsMode = graphSupport.LyraGraphNodeLabelsMode;

export type D3SimulationLinkDatum<Node extends D3SimulationNodeDatum> =
  graphSupport.D3SimulationLinkDatum<Node>;

export type D3SimulationNodeDatum = graphSupport.D3SimulationNodeDatum;

export const typeWitness: [GraphSimulationNode, GraphSimulationLink, LyraGraph, LyraGraphEdge, LyraGraphNode, LyraGraphNodeLabelsMode, D3SimulationLinkDatum<GraphSimulationNode>, D3SimulationNodeDatum] | null = null;
