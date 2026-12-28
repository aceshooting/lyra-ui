export declare const DEFAULT_PMTILES_PROTOCOL = 'pmtiles';
export declare const DEFAULT_MAX_TILE_BYTES: number;
export declare const DEFAULT_MAX_TILEJSON_BYTES: number;
export declare const DEFAULT_MAX_URL_LENGTH: number;
export declare const MAX_PMTILES_ZOOM: number;

export type PmtilesProtocolErrorCode =
  | 'invalid-options'
  | 'invalid-url'
  | 'disallowed-origin'
  | 'invalid-tile'
  | 'invalid-archive'
  | 'byte-limit'
  | 'invalid-response';

export declare class PmtilesProtocolError extends Error {
  readonly code: PmtilesProtocolErrorCode;
  constructor(code: PmtilesProtocolErrorCode, message: string);
}

export interface PmtilesUrlOptions {
  /** Custom protocol name without `://`. Defaults to `'pmtiles'`. */
  readonly protocol?: string | undefined;
  /** Owner document or page base URL used for relative paths and default same-origin checks. */
  readonly baseUrl?: string | null | undefined;
  /** Explicit allowlist of bare `http:` / `https:` archive origins. */
  readonly allowedOrigins?: readonly string[] | undefined;
  /** Set `true` to permit any valid `http:` / `https:` archive origin when `allowedOrigins` is omitted. */
  readonly allowCrossOrigin?: boolean | undefined;
  /** Maximum accepted PMTiles URL length in UTF-16 code units. */
  readonly maxUrlLength?: number | undefined;
  /** Maximum accepted tile zoom level (`0..30`); TileJSON responses offer no higher one. */
  readonly maxZoom?: number | undefined;
}

export interface ParsedPmtilesTile {
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly extension?: string;
}

export type ParsedPmtilesUrl =
  | {
      readonly kind: 'tilejson';
      readonly protocol: string;
      readonly archiveUrl: string;
      readonly origin: string;
    }
  | {
      readonly kind: 'tile';
      readonly protocol: string;
      readonly archiveUrl: string;
      readonly origin: string;
      readonly tile: ParsedPmtilesTile;
    };

export interface PmtilesHeader {
  readonly minZoom?: number | undefined;
  readonly maxZoom?: number | undefined;
  readonly minLon?: number | undefined;
  readonly minLat?: number | undefined;
  readonly maxLon?: number | undefined;
  readonly maxLat?: number | undefined;
  readonly centerLon?: number | undefined;
  readonly centerLat?: number | undefined;
  readonly centerZoom?: number | undefined;
}

export interface PmtilesTileResult {
  readonly data?: ArrayBuffer | ArrayBufferView | null | undefined;
  readonly cacheControl?: string | null | undefined;
  readonly expires?: string | null | undefined;
  readonly etag?: string | null | undefined;
}

export interface PmtilesArchive {
  getZxy(z: number, x: number, y: number, signal?: AbortSignal): Promise<PmtilesTileResult | null | undefined>;
  getTileJson?(baseUrl: string, signal?: AbortSignal): Promise<Record<string, unknown>>;
  getHeader?(signal?: AbortSignal): Promise<PmtilesHeader>;
  getMetadata?(signal?: AbortSignal): Promise<unknown>;
}

export interface PmtilesProtocolOptions extends PmtilesUrlOptions {
  /** Resolves the PMTiles archive handle for a validated `archiveUrl`. */
  readonly getArchive: (
    archiveUrl: string,
    context: { readonly signal: AbortSignal }
  ) => PmtilesArchive | Promise<PmtilesArchive>;
  /** Maximum tile byte length accepted from `getZxy`. Defaults to 16 MiB. */
  readonly maxTileBytes?: number | undefined;
  /** Maximum serialized UTF-8 byte length accepted for TileJSON responses. Defaults to 1 MiB. */
  readonly maxTileJsonBytes?: number | undefined;
  /** Optional lifetime abort signal that cancels in-flight requests and unregisters the protocol. */
  readonly signal?: AbortSignal | undefined;
}

export interface PmtilesProtocolRequest {
  readonly url: string;
  readonly type?: string | undefined;
}

export interface PmtilesProtocolResponse {
  readonly data: ArrayBuffer | Record<string, unknown>;
  readonly cacheControl?: string;
  readonly expires?: string;
  readonly etag?: string;
}

export type PmtilesProtocolHandler = (
  params: PmtilesProtocolRequest,
  abortController?: AbortController
) => Promise<PmtilesProtocolResponse>;

export interface PmtilesProtocolRegistry {
  addProtocol(customProtocol: string, loadFn: PmtilesProtocolHandler): void;
  removeProtocol(customProtocol: string): void;
}

export interface PmtilesProtocolRegistration {
  readonly protocol: string;
  readonly handler: PmtilesProtocolHandler;
  dispose(): void;
}

/** Parses and validates a `pmtiles://` archive or tile URL under the configured origin and coordinate policy. */
export declare function parsePmtilesUrl(url: string, options?: PmtilesUrlOptions): ParsedPmtilesUrl;

/** Creates a MapLibre-compatible `addProtocol` handler backed by a user-supplied PMTiles archive loader. */
export declare function createPmtilesProtocolHandler(options: PmtilesProtocolOptions): PmtilesProtocolHandler;

/** Registers a safe opt-in PMTiles protocol adapter and returns an idempotent disposal handle. */
export declare function registerPmtilesProtocol(
  target: PmtilesProtocolRegistry,
  options: PmtilesProtocolOptions
): PmtilesProtocolRegistration;
