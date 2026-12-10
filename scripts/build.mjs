import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const version = pkg.version;
const watch = process.argv.includes('--watch');
// React Bits requires its copyright and permission notice in every copy, so the
// whole licence goes into the banner of each built file.
const reactBitsLicence = readFileSync(new URL('../LICENSE-react-bits.md', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => ` * ${line}`.trimEnd())
  .join('\n');

const banner = `/*! faulty-terminal v${version} | (c) madewithpixels
 * Derived from React Bits by David Haz (MIT + Commons Clause) — see NOTICE.md
 * Bundles ogl v${pkg.dependencies.ogl} (Unlicense, https://github.com/oframe/ogl)
 *
 * React Bits licence, which covers the parts derived from it:
 *
${reactBitsLicence}
 */`;

const shared = {
  bundle: true,
  minify: true,
  target: ['es2019'],
  loader: { '.css': 'text' },
  define: { __FT_VERSION__: JSON.stringify(version) },
  banner: { js: banner },
  legalComments: 'none',
  logLevel: 'info',
};

// The game is its own file, fetched on demand. It is built first so that its
// hash can be baked into the main script, which then refuses a changed copy.
const game = {
  ...shared,
  entryPoints: ['src/game/index.js'],
  outfile: 'dist/faulty-terminal.game.min.js',
  format: 'iife',
  banner: { js: `/*! faulty-terminal game v${version} | (c) madewithpixels */` },
};
mkdirSync('dist', { recursive: true });
let gameSri = '';
if (!watch) {
  await esbuild.build(game);
  gameSri = 'sha384-' + createHash('sha384').update(readFileSync('dist/faulty-terminal.game.min.js')).digest('base64');
}
shared.define = { ...shared.define, __FT_GAME_SRI__: JSON.stringify(gameSri) };

const builds = [
  // Drop-in for Webflow / plain HTML: <script src="..."></script>
  { ...shared, entryPoints: ['src/embed.js'], outfile: 'dist/faulty-terminal.min.js', format: 'iife' },
  // ESM for bundlers / <script type="module">
  { ...shared, entryPoints: ['src/faulty-terminal.js'], outfile: 'dist/faulty-terminal.esm.js', format: 'esm' },
];

mkdirSync('dist', { recursive: true });
writeFileSync('dist/faulty-terminal.css', readFileSync('src/faulty-terminal.css'));

function writeStandaloneEmbed() {
  // Self-contained fallback for sites that can't or won't hit a CDN.
  // Generated from dist/ — never hand-edit; edit src/ and rebuild.
  const js = readFileSync('dist/faulty-terminal.min.js', 'utf8');
  const cssSrc = readFileSync('src/faulty-terminal.css', 'utf8').trim();
  writeFileSync(
    'faulty-terminal.embed.html',
    `<!-- faulty-terminal v${version} — self-contained embed. GENERATED FILE: edit src/ and run npm run build. -->\n` +
      `<style>\n${cssSrc}\n</style>\n<script>\n${js}\n<\/script>\n`
  );
}

if (watch) {
  for (const cfg of [game, ...builds]) (await esbuild.context(cfg)).watch();
  console.log('watching…');
} else {
  await Promise.all(builds.map((cfg) => esbuild.build(cfg)));
  writeStandaloneEmbed();
  await import('./build-cdn-loader.mjs');
  console.log(`built v${version}`);
}
