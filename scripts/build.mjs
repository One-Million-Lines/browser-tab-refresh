import { build as viteBuild } from 'vite';
import preact from '@preact/preset-vite';
import * as esbuild from 'esbuild';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SRC = resolve(ROOT, 'src');
const DIST = resolve(ROOT, 'dist');
const ALIAS = { '@': SRC };

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const getArg = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : undefined;
};

/* --------------------------- load TS build config --------------------------- */

async function loadConfig() {
  const res = await esbuild.build({
    entryPoints: [resolve(SRC, 'config/index.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    alias: ALIAS,
    logLevel: 'silent',
  });
  const code = res.outputFiles[0].text;
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  return import(url);
}

/* ------------------------------- build passes ------------------------------- */

async function buildEntry(input, outFileName, watch) {
  await viteBuild({
    root: ROOT,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    resolve: { alias: ALIAS },
    build: {
      outDir: DIST,
      emptyOutDir: false,
      target: 'es2022',
      minify: !watch,
      reportCompressedSize: false,
      watch: watch ? {} : null,
      rollupOptions: {
        input,
        output: {
          format: 'iife',
          entryFileNames: outFileName,
          inlineDynamicImports: true,
        },
      },
    },
  });
}

async function buildPage(name, watch) {
  const pageRoot = resolve(SRC, name);
  await viteBuild({
    root: pageRoot,
    base: './',
    // Runtime assets are copied explicitly below. Do not let Vite copy every
    // file from the repository's public directory into the extension package
    // (including store-listing screenshots).
    publicDir: false,
    configFile: false,
    logLevel: 'warn',
    resolve: { alias: ALIAS },
    plugins: [preact()],
    build: {
      outDir: resolve(DIST, name),
      emptyOutDir: false,
      target: 'es2022',
      minify: !watch,
      modulePreload: false,
      reportCompressedSize: false,
      watch: watch ? {} : null,
      rollupOptions: {
        input: { index: resolve(pageRoot, 'index.html') },
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  });
}

/* --------------------------------- helpers --------------------------------- */

function copyDir(from, to) {
  if (!existsSync(from)) return;
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}

function validateLocaleMessages() {
  const localesDir = resolve(ROOT, 'public/_locales');
  for (const locale of readdirSync(localesDir)) {
    const file = join(localesDir, locale, 'messages.json');
    if (!existsSync(file)) continue;
    const messages = JSON.parse(readFileSync(file, 'utf8'));
    for (const [key, message] of Object.entries(messages)) {
      // Chrome substitutions are written as $1, $2, etc. A closing `$` makes
      // Chrome treat the token as a named variable and reject the extension if
      // it is not declared in `placeholders`.
      if (typeof message?.message === 'string' && /\$\d+\$/.test(message.message)) {
        throw new Error(`Invalid i18n substitution in ${locale}/${key}`);
      }
    }
  }
}

function walk(dir, base = dir, out = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, base, out);
    else out[relative(base, full)] = new Uint8Array(readFileSync(full));
  }
  return out;
}

function zipDir(dir, name) {
  const files = walk(dir);
  const zipped = zipSync(files, { level: 6 });
  const zipRoot = resolve(ROOT, 'dist-zip');
  mkdirSync(zipRoot, { recursive: true });
  const out = resolve(zipRoot, `${name}.zip`);
  writeFileSync(out, zipped);
  console.log(`  ⇢ packaged ${relative(ROOT, out)} (${(zipped.length / 1024).toFixed(0)} KB)`);
}

/* ---------------------------------- main ----------------------------------- */

async function main() {
  validateLocaleMessages();
  const config = await loadConfig();
  const target = getArg('target') ?? 'chrome';
  const watch = has('watch');

  console.log(`\n▶ Building AutoRefreshPage v${config.RELEASE_VERSION} (${target})`);

  if (existsSync(DIST)) rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  // Injected + background bundles (self-contained IIFE, no remote imports).
  await buildEntry(resolve(SRC, 'background/service-worker.ts'), 'service-worker.js', watch);
  await buildEntry(resolve(SRC, 'content/content-entry.ts'), 'content.js', watch);
  await buildEntry(resolve(SRC, 'offscreen/audio.ts'), 'offscreen.js', watch);

  // Preact pages.
  await buildPage('popup', watch);
  await buildPage('dashboard', watch);

  // Static offscreen host page.
  copyDir(resolve(SRC, 'offscreen/static'), DIST);

  // Manifest (generated from typed config, never hand-edited).
  const manifest = config.buildManifest(target);
  writeFileSync(resolve(DIST, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // Assets.
  copyDir(resolve(ROOT, 'public/icons'), resolve(DIST, 'icons'));
  copyDir(resolve(ROOT, 'public/sounds'), resolve(DIST, 'sounds'));
  copyDir(resolve(ROOT, 'public/_locales'), resolve(DIST, '_locales'));

  // Build report.
  const report = config.manifestReport(target);
  writeFileSync(resolve(DIST, 'build-report.json'), JSON.stringify(report, null, 2));

  console.log(`  ✓ ${manifest.name} v${manifest.version}`);
  console.log(`    permissions: ${report.permissions.join(', ')}`);
  console.log(`    optional hosts: ${report.optionalHostPermissions.join(', ')}`);

  if (has('zip')) zipDir(DIST, `autorefreshpage-${target}-${config.RELEASE_VERSION}`);

  if (watch) {
    console.log('\n👀 Watching for changes…');
  } else {
    console.log(`\n✅ Done. Load the unpacked extension from ${relative(ROOT, DIST)}/`);
  }
}

main().catch((e) => {
  console.error('\n❌ Build failed:', e);
  process.exit(1);
});
