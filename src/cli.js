#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import { render, renderDetailed, serve } from './index.js';

const HELP = `minasuki-render — HTML/CSS a imagen sin Chromium

Uso:
  minasuki-render in.html -o out.png [opciones]
  minasuki-render -o out.png < in.html
  minasuki-render serve [--port 3000] [--token X] [--allow-network]
                        [--gateway-url URL] [--gateway-token TOKEN]

Opciones:
  -o, --out <archivo>     Archivo de salida (si se omite, escribe a stdout)
  -w, --width <px>        Viewport (default 800)
  -h, --height <px|auto>  Alto (default auto)
      --scale <n>         Pixel ratio (default 1)
      --dpr <n>           Alias de --scale
      --output-width <px> Resolución final horizontal
      --output-height <px> Resolución final vertical
      --preset <name>     social-card|presentation|avatar|banner|document
  -f, --format <fmt>      png|jpeg|webp|svg|gif|apng|raw (default según -o)
  -q, --quality <n|profile> Calidad JPEG/WebP o draft|standard|high|print
      --background <css>  Fondo
      --vars k=v,...
      --base-dir <dir>
      --allow-network
      --gateway-url <url>  Pasarela propia (gateway/) para red y búsqueda
      --gateway-token <t>  Token de la pasarela (opcional)
      --no-js
      --inspect            Informa dimensiones, formato, bytes, fuentes y warnings
      --fps <n>           FPS de animación (default 10)
      --duration <s>      Duración de animación (default 2)
      --time <s>          Frame estático en el tiempo t
      --port <n>          Puerto para serve
      --token <token>     Bearer token para serve
      --help              Esta ayuda
      --version           Versión
`;

function parseArgs(argv) {
  const out = { _: [], vars: {} };
  const takes = new Set(['-o', '--out', '-w', '--width', '-h', '--height', '--scale', '-f', '--format', '-q', '--quality', '--background', '--vars', '--base-dir', '--fps', '--duration', '--time', '--port', '--token', '--gateway-url', '--gateway-token', '--loop', '--dpr', '--output-width', '--output-height', '--preset']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || (a === '-h' && (argv[i + 1] === undefined || argv[i + 1].startsWith('-')))) out.help = true;
    else if (a === '--version') out.version = true;
    else if (a === '--allow-network') out.allowNetwork = true;
    else if (a === '--no-js') out.js = false;
    else if (a === '--json') out.json = true;
    else if (a === '--inspect') out.inspect = true;
    else if (takes.has(a)) {
      const raw = a.replace(/^-+/, '');
      const key = ({ o: 'out', w: 'width', h: 'height', f: 'format', q: 'quality', dpr: 'devicePixelRatio' })[raw] || raw;
      const val = argv[++i];
      if (val === undefined) throw new Error(`Falta valor para ${a}`);
      if (key === 'vars') {
        for (const pair of val.split(',')) {
          const idx = pair.indexOf('=');
          if (idx > 0) out.vars[pair.slice(0, idx)] = pair.slice(idx + 1);
        }
      } else out[key] = val;
    } else if (a.startsWith('-') && a !== '-') {
      throw new Error(`Opción desconocida: ${a}`);
    } else out._.push(a);
  }
  return out;
}

async function readInput(file) {
  if (!file || file === '-') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  }
  return readFile(file, 'utf8');
}

function inferFormat(outPath, explicit) {
  if (explicit) return explicit.toLowerCase();
  if (!outPath) return 'png';
  const ext = extname(outPath).slice(1).toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'apng', 'raw'].includes(ext)) return ext === 'jpg' ? 'jpeg' : ext;
  return 'png';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { process.stdout.write(HELP); return; }
  if (args.version) {
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    process.stdout.write(pkg.version + '\n');
    return;
  }
  const gateway = args['gateway-url']
    ? { url: args['gateway-url'], token: args['gateway-token'] }
    : undefined;
  if (args._[0] === 'serve') {
    const opts = {
      port: args.port ? Number(args.port) : 3000,
      token: args.token,
      allowNetwork: !!args.allowNetwork,
      baseDir: args['base-dir'] ? resolve(args['base-dir']) : undefined,
      gateway,
    };
    const srv = await serve(opts);
    process.stdout.write(`minasuki-render escuchando en ${srv.url}\n`);
    const stop = async () => { await srv.close(); process.exit(0); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return;
  }

  const input = args._[0];
  const html = await readInput(input);
  const format = inferFormat(args.out, args.format);
  const opts = {
    width: args.width ? Number(args.width) : undefined,
    format,
    allowNetwork: !!args.allowNetwork,
    gateway,
    js: args.js === false ? false : true,
    vars: Object.keys(args.vars).length ? args.vars : undefined,
    baseDir: args['base-dir'] ? resolve(args['base-dir']) : (input && input !== '-' ? resolve(input, '..') : process.cwd()),
    warnings: w => process.stderr.write(`aviso [${w.code}] ${w.message}\n`),
  };
  if (args.height !== undefined) opts.height = args.height === 'auto' ? 'auto' : Number(args.height);
  if (args.scale) opts.scale = Number(args.scale);
  if (args['devicePixelRatio']) opts.devicePixelRatio = Number(args.devicePixelRatio);
  if (args['output-width']) opts.outputWidth = Number(args['output-width']);
  if (args['output-height']) opts.outputHeight = Number(args['output-height']);
  if (args.preset) opts.preset = args.preset;
  if (args.quality) opts.quality = /^\d+(?:\.\d+)?$/.test(args.quality) ? Number(args.quality) : args.quality;
  if (args.background) opts.background = args.background;
  if (format === 'gif' || format === 'apng' || args.fps || args.duration || args.time !== undefined) {
    opts.animate = { fps: args.fps ? Number(args.fps) : 10, duration: args.duration ? Number(args.duration) : 2 };
    if (args.time !== undefined) opts.animate.time = Number(args.time);
    if (format === 'svg') opts.svg = { animated: true };
  }

  const detailed = args.inspect ? await renderDetailed(html, opts) : null;
  const output = detailed ? detailed.data : await render(html, opts);
  if (detailed) {
    const bytes = Buffer.isBuffer(output) ? output.length
      : typeof output === 'string' ? Buffer.byteLength(output)
        : output?.data ? output.data.byteLength : 0;
    const { data: _data, ...report } = detailed;
    report.bytes = bytes;
    if (args.out) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    else process.stderr.write(`inspect ${JSON.stringify(report)}\n`);
  }
  if (format === 'svg') {
    if (args.out) await writeFile(args.out, output);
    else process.stdout.write(output);
    return;
  }
  if (format === 'raw') {
    if (args.out) await writeFile(args.out, Buffer.from(output.data));
    else process.stdout.write(Buffer.from(output.data));
    return;
  }
  const buf = Buffer.isBuffer(output) ? output : Buffer.from(output);
  if (args.out) await writeFile(args.out, buf);
  else process.stdout.write(buf);
}

main().catch(err => {
  process.stderr.write(`error: ${err.message}\n`);
  process.exit(1);
});
