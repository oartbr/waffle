import { build, context } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';

const outdir = 'dist';
const isWatch = process.argv.includes('--watch');

const buildOptions = {
  entryPoints: [
    'src/background.ts',
    'src/content-script.ts',
    'src/sidepanel/index.ts',
  ],
  outdir,
  outbase: 'src',
  bundle: true,
  format: 'esm',
  target: 'es2020',
  platform: 'browser',
  sourcemap: true,
};

async function copyStatic() {
  await mkdir(`${outdir}/sidepanel`, { recursive: true });
  await copyFile('manifest.json', `${outdir}/manifest.json`);
  await copyFile('src/sidepanel/index.html', `${outdir}/sidepanel/index.html`);
  await copyFile('src/sidepanel/style.css', `${outdir}/sidepanel/style.css`);
  await copyFile(
    'src/original.128.png',
    `${outdir}/sidepanel/original.128.png`,
  );
}

async function runBuild() {
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  await copyStatic();
  await build(buildOptions);
}

if (isWatch) {
  const ctx = await context(buildOptions);
  await copyStatic();
  await ctx.watch();
  console.log('Watching for changes...');
} else {
  await runBuild();
}
