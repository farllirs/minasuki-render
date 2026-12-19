import type {
  FontSpec,
  FramesResult,
  RenderInput,
  RenderDetailedResult,
  RenderAnimationOptions,
  RenderOptions,
  Renderer,
  SearchOptions,
  SearchResponse,
  ServeOptions,
  ServerHandle,
  RenderPoolOptions,
  RenderPool,
  RawImage,
  RawAnimationFrame,
  RawAnimationSequence,
} from './index.js';

declare const api: {
  render(input: string | RenderInput, opts?: RenderOptions): Promise<Buffer | string | RawImage>;
  renderFrames(input: string | RenderInput, opts?: RenderOptions): Promise<FramesResult>;
  renderDetailed(input: string | RenderInput, opts?: RenderOptions): Promise<RenderDetailedResult>;
  renderAnimation(input: string | RenderInput | RawAnimationFrame[] | RawAnimationSequence, opts?: RenderAnimationOptions): Promise<Buffer | string>;
  createRenderer(defaults?: RenderOptions): Renderer;
  registerFont(spec: FontSpec): FontSpec;
  serve(opts?: ServeOptions): Promise<ServerHandle>;
  search(query: string, opts?: SearchOptions): Promise<SearchResponse>;
  renderDocument(input: string | RenderInput, opts?: RenderOptions, hooks?: object): Promise<unknown>;
  createRenderPool(size?: number, opts?: RenderPoolOptions): Promise<RenderPool>;
  defaultPoolSize(): number;
  default: typeof api;
};

export = api;
