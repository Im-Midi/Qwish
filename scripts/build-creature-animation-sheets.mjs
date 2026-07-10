import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_GIF_DIR = path.join(ROOT, 'public/assets/creatures/anim');
const SHEET_DIR = path.join(ROOT, 'public/assets/creatures/sheets');
const MANIFEST_PATH = path.join(ROOT, 'public/data/creature-animations.json');

const DEFAULT_COLS = 6;
const DEFAULT_QUALITY = 86;
const DEFAULT_PADDING = 2;

function parseArgs(argv) {
  const out = {
    ids: null,
    limit: 0,
    quality: DEFAULT_QUALITY,
    cols: DEFAULT_COLS,
    padding: DEFAULT_PADDING,
    force: false,
    inputDir: DEFAULT_GIF_DIR,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--all') {
      out.ids = null;
    } else if (arg === '--force') {
      out.force = true;
    } else if (arg === '--ids') {
      out.ids = String(argv[++i] || '')
        .split(',')
        .map(x => Number(x.trim()))
        .filter(Number.isInteger);
    } else if (arg === '--input') {
      const input = String(argv[++i] || '').trim();
      if (input) out.inputDir = path.isAbsolute(input) ? input : path.resolve(ROOT, input);
    } else if (arg === '--limit') {
      out.limit = Math.max(0, Number(argv[++i]) || 0);
    } else if (arg === '--quality') {
      out.quality = Math.max(0, Math.min(100, Number(argv[++i]) || DEFAULT_QUALITY));
    } else if (arg === '--cols') {
      out.cols = Math.max(1, Math.min(12, Number(argv[++i]) || DEFAULT_COLS));
    } else if (arg === '--padding') {
      out.padding = Math.max(0, Math.min(16, Number(argv[++i]) || 0));
    } else if (arg === '--help') {
      out.help = true;
    }
  }
  return out;
}

function usage() {
  console.log(`Usage:
  node scripts/build-creature-animation-sheets.mjs --all
  node scripts/build-creature-animation-sheets.mjs --ids 1,2,228

Options:
  --input DIR     Source GIF directory, default public/assets/creatures/anim
  --limit N       Convert only first N selected GIFs
  --quality N     WebP quality, default ${DEFAULT_QUALITY}
  --cols N        Sheet columns, default ${DEFAULT_COLS}
  --padding N     Transparent pixels between frames, default ${DEFAULT_PADDING}
  --force         Rebuild existing sheets
`);
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(Object.assign(new Error(`${command} exited ${code}`), { stdout, stderr, code }));
    });
  });
}

function parseGifInfo(text) {
  const durationMatch = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const streamMatch = text.match(/Video:\s*gif,\s*[^,]+,\s*(\d+)x(\d+),.*?(\d+(?:\.\d+)?)\s*fps/s);
  const frameMatches = [...text.matchAll(/frame=\s*(\d+)/g)];
  const lastFrame = frameMatches.length ? Number(frameMatches.at(-1)[1]) : 0;
  if (!durationMatch || !streamMatch || !lastFrame) {
    throw new Error(`Unable to parse GIF metadata:\n${text.slice(0, 1000)}`);
  }
  const duration = Number(durationMatch[1]) * 3600
    + Number(durationMatch[2]) * 60
    + Number(durationMatch[3]);
  return {
    duration,
    width: Number(streamMatch[1]),
    height: Number(streamMatch[2]),
    fps: Number(streamMatch[3]),
    frames: lastFrame,
  };
}

async function gifInfo(gifPath) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-i', gifPath, '-f', 'null', '-']);
  return parseGifInfo(stderr);
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function existingAnimationsForMerge(args) {
  const isPartialBuild = (args.ids && args.ids.length) || args.limit > 0;
  if (!isPartialBuild || !(await exists(MANIFEST_PATH))) return {};
  try {
    const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    return (manifest && manifest.animations && typeof manifest.animations === 'object') ? manifest.animations : {};
  } catch {
    return {};
  }
}

async function selectedIds(args) {
  const files = (await readdir(args.inputDir))
    .filter(file => /^\d+\.gif$/i.test(file))
    .map(file => Number(path.basename(file, '.gif')))
    .sort((a, b) => a - b);
  const ids = args.ids?.length ? files.filter(id => args.ids.includes(id)) : files;
  return args.limit > 0 ? ids.slice(0, args.limit) : ids;
}

async function convertOne(id, args) {
  const gifPath = path.join(args.inputDir, `${id}.gif`);
  const sheetPath = path.join(SHEET_DIR, `${id}.webp`);
  if (!args.force && await exists(sheetPath)) {
    const info = await gifInfo(gifPath);
    const rows = Math.ceil(info.frames / args.cols);
    const sheetWidth = info.width * args.cols + args.padding * Math.max(0, args.cols - 1);
    const sheetHeight = info.height * rows + args.padding * Math.max(0, rows - 1);
    return {
      id,
      src: `/assets/creatures/sheets/${id}.webp`,
      fallback: `/assets/creatures/${id}.png`,
      frameWidth: info.width,
      frameHeight: info.height,
      frames: info.frames,
      fps: info.fps,
      durationMs: Math.round(info.duration * 1000),
      columns: args.cols,
      rows,
      padding: args.padding,
      sheetWidth,
      sheetHeight,
      skipped: true,
    };
  }
  const info = await gifInfo(gifPath);
  const rows = Math.ceil(info.frames / args.cols);
  const sheetWidth = info.width * args.cols + args.padding * Math.max(0, args.cols - 1);
  const sheetHeight = info.height * rows + args.padding * Math.max(0, rows - 1);
  const filter = `fps=${info.fps},format=rgba,tile=${args.cols}x${rows}:padding=${args.padding}:color=black@0`;
  await run('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-i', gifPath,
    '-vf', filter,
    '-frames:v', '1',
    '-c:v', 'libwebp',
    '-q:v', String(args.quality),
    '-compression_level', '6',
    '-preset', 'picture',
    sheetPath,
  ]);
  return {
    id,
    src: `/assets/creatures/sheets/${id}.webp`,
    fallback: `/assets/creatures/${id}.png`,
    frameWidth: info.width,
    frameHeight: info.height,
    frames: info.frames,
    fps: info.fps,
    durationMs: Math.round(info.duration * 1000),
    columns: args.cols,
    rows,
    padding: args.padding,
    sheetWidth,
    sheetHeight,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  await mkdir(SHEET_DIR, { recursive: true });
  const ids = await selectedIds(args);
  if (!ids.length) throw new Error('No GIF files selected');

  const animations = await existingAnimationsForMerge(args);
  let converted = 0;
  let skipped = 0;
  for (const id of ids) {
    const item = await convertOne(id, args);
    animations[id] = item;
    if (item.skipped) skipped += 1;
    else converted += 1;
    console.log(`${item.skipped ? 'skip' : 'sheet'} #${id}: ${item.frames} frames, ${item.columns}x${item.rows}, ${item.frameWidth}x${item.frameHeight}`);
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    format: 'webp-sheet',
    description: 'Qwish creature animation manifest. Runtime uses WebP sprite sheets + CSS/JS steps; GIFs are source-only and should not ship in app bundles.',
    animations,
  };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({ ok: true, selected: ids.length, converted, skipped, input: path.relative(ROOT, args.inputDir) || args.inputDir, manifest: path.relative(ROOT, MANIFEST_PATH), sheets: path.relative(ROOT, SHEET_DIR) }, null, 2));
}

main().catch(err => {
  console.error(err.message);
  if (err.stderr) console.error(err.stderr);
  process.exitCode = 1;
});
