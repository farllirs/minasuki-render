export type Format = 'png' | 'jpeg' | 'webp' | 'svg' | 'gif' | 'apng' | 'raw';

export interface GatewayOptions {
  url: string;
  token?: string;
  timeoutMs?: number;
}

export interface Warning {
  code: string;
  message: string;
  [key: string]: unknown;
}

export interface FontSpec {
  name: string;
  data?: Uint8Array | ArrayBuffer | Buffer;
  path?: string;
  url?: string;
  weight?: number | string;
  style?: 'normal' | 'italic' | 'oblique';
  required?: boolean;
}

export interface RenderOptions {
  width?: number;
  height?: number | 'auto';
  outputWidth?: number;
  outputHeight?: number;
  preset?: 'social-card' | 'presentation' | 'avatar' | 'banner' | 'document';
  scale?: number;
  devicePixelRatio?: number;
  format?: Format;
  quality?: number | 'draft' | 'standard' | 'high' | 'print';
  background?: string;
  fonts?: FontSpec[];
  vars?: Record<string, string | number>;
  baseDir?: string;
  allowNetwork?: boolean;
  allowInternal?: boolean;
  gateway?: string | GatewayOptions | false;
  networkTimeoutMs?: number;
  js?: boolean | { timeoutMs?: number; memoryMb?: number };
  animate?: boolean | { fps?: number; duration?: number; loop?: number; time?: number };
  gif?: { colors?: number; transparent?: boolean; loop?: number };
  png?: { compressionLevel?: number };
  webp?: { lossless?: boolean; method?: number; nearLossless?: number; exact?: boolean };
  apng?: { colors?: number };
  svg?: { animated?: boolean };
  media?: { colorScheme?: 'light' | 'dark' };
  profile?: boolean;
  strict?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxPixels?: number;
  maxFrames?: number;
  warnings?: (warning: Warning) => void;
}

export interface RenderInput {
  html: string;
}

export interface RawAnimationFrame {
  data: Uint8Array | Uint8ClampedArray | ArrayBuffer;
  width?: number;
  height?: number;
  timeMs?: number;
  delayMs?: number;
}

export interface RawFrame extends RawAnimationFrame {
  data: Uint8Array;
  width: number;
  height: number;
  timeMs: number;
}

export interface RawAnimationSequence {
  frames: RawAnimationFrame[];
  width?: number;
  height?: number;
  fps?: number;
  delays?: number[];
}

export interface RenderDetailedResult {
  data: Buffer | string | RawImage;
  width: number;
  height: number;
  format: Format;
  warnings: Warning[];
  errors: unknown[];
  fonts: Array<{ family: string; weight: number; style: string; source?: string }>;
  frames: number | null;
  timings: Record<string, number> | null;
  resources: Array<{ url: string; type: 'image'; width: number; height: number }>;
}

export interface RenderAnimationOptions extends Omit<RenderOptions, 'format' | 'animate'> {
  format?: 'gif' | 'apng' | 'svg';
  fps?: number;
  duration?: number;
  loop?: number;
  timeSource?: 'css-and-svg';
  delays?: number[];
}

export interface FramesResult extends RawAnimationSequence {
  frames: RawFrame[];
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  delays: number[];
}

export interface RawImage {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface Renderer {
  render(input: string | RenderInput, opts?: RenderOptions): Promise<Buffer | string | RawImage>;
  renderFrames(input: string | RenderInput, opts?: RenderOptions): Promise<FramesResult>;
  renderDetailed(input: string | RenderInput, opts?: RenderOptions): Promise<RenderDetailedResult>;
  renderAnimation(input: string | RenderInput | RawAnimationFrame[] | RawAnimationSequence, opts?: RenderAnimationOptions): Promise<Buffer | string>;
  registerFont(spec: FontSpec): FontSpec | Promise<FontSpec>;
  close(): Promise<void>;
}

export interface ServeOptions {
  port?: number;
  host?: string;
  token?: string;
  allowNetwork?: boolean;
  allowInternal?: boolean;
  gateway?: string | GatewayOptions | false;
  baseDir?: string;
  cors?: string | boolean;
  maxBodyBytes?: number;
  maxPixels?: number;
  maxFrames?: number;
  timeoutMs?: number;
  maxConcurrent?: number;
  maxQueue?: number;
  workers?: number | boolean;
  cache?: boolean | number | { ttlMs?: number; maxEntries?: number };
  keepAliveTimeoutMs?: number;
  headersTimeoutMs?: number;
}

export interface ServerHandle {
  port: number;
  url: string;
  close(): Promise<void>;
}

export interface SearchOptions {
  gateway?: string | GatewayOptions | false;
  type?: 'web' | 'images';
  num?: number;
  source?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  imageUrl?: string;
  thumbnail?: string;
  landing?: string;
  width?: number;
  height?: number;
}

export interface SearchProviderStatus {
  id: string;
  ok: boolean;
  count: number;
  ms: number;
  error?: string;
}

export interface SearchResponse {
  query: string;
  type: 'web' | 'images';
  results: SearchResult[];
  providers: SearchProviderStatus[];
  ms: number;
  cached?: boolean;
}

export interface RenderPoolOptions {
  maxQueue?: number;
}

export interface RenderPool {
  size: number;
  render(html: string, opts?: RenderOptions, meta?: { timeoutMs?: number }): Promise<Buffer | string | RawImage>;
  close(): Promise<void>;
}

export function render(input: string | RenderInput, opts?: RenderOptions): Promise<Buffer | string | RawImage>;
export function renderFrames(input: string | RenderInput, opts?: RenderOptions): Promise<FramesResult>;
export function renderDetailed(input: string | RenderInput, opts?: RenderOptions): Promise<RenderDetailedResult>;
export function renderAnimation(input: string | RenderInput | RawAnimationFrame[] | RawAnimationSequence, opts?: RenderAnimationOptions): Promise<Buffer | string>;
export function createRenderer(defaults?: RenderOptions): Renderer;
export function registerFont(spec: FontSpec): FontSpec;
export function serve(opts?: ServeOptions): Promise<ServerHandle>;
export function search(query: string, opts?: SearchOptions): Promise<SearchResponse>;
export function createRenderPool(size?: number, opts?: RenderPoolOptions): RenderPool;
export function defaultPoolSize(): number;

declare const api: {
  render: typeof render;
  renderFrames: typeof renderFrames;
  renderDetailed: typeof renderDetailed;
  renderAnimation: typeof renderAnimation;
  createRenderer: typeof createRenderer;
  registerFont: typeof registerFont;
  serve: typeof serve;
  search: typeof search;
};
export default api;
