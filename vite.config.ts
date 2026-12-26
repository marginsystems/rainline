import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { bridgeConfigText, PLAYGAMA_BRIDGE, PORTAL_BUILDS, portalBuildOf, withFirstScript } from './src/portal/builds.ts';
import { SMALL } from './src/render/small-pictures.ts';
import { packShipped } from './tools/parcels.ts';
import { cacheStart } from './tools/start-cache.ts';
import { shrinkShipped } from './tools/small-pictures.ts';

const PORTAL = {
  privateFolder: 'local',
  siteOnly: ['og.jpg'],
  siteOnlyTags: /\s*<meta (property="og:|name="twitter:)[^>]*>/g,
} as const;

function shipped(portal: boolean, source: string): boolean {
  const parts = source.replace(/\\/g, '/').split('/');
  const name = parts[parts.length - 1] ?? '';
  if (parts.some((part) => part.startsWith('.'))) return false;
  if (parts.includes(PORTAL.privateFolder)) return !portal && !name.endsWith('.md');
  return !portal || !PORTAL.siteOnly.some((file) => file === name);
}

const megabytes = (bytes: number): string => `${(bytes / 1048576).toFixed(1)} MB`;

function fullSizeWhileDeveloping(): Plugin {
  return {
    name: 'full-size-while-developing',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        request.url = request.url?.replace(`/${SMALL.folder}`, '/');
        next();
      });
    },
  };
}

function copyPublic(portal: boolean, playgama: boolean, outDir: string): Plugin {
  return {
    name: 'copy-public',
    apply: 'build',
    async writeBundle() {
      cpSync('public', outDir, { recursive: true, filter: (source) => shipped(portal, source) });
      if (playgama) writeFileSync(join(outDir, PLAYGAMA_BRIDGE.config), bridgeConfigText());
      const small = await shrinkShipped(outDir), packed = await packShipped(outDir);
      if (!portal) cacheStart(outDir);
      console.log(`made ${small.files} smaller copies for phones: ${megabytes(small.before)} to ${megabytes(small.after)}`);
      console.log(`packed ${packed.files} model and data files: ${megabytes(packed.before)} to ${megabytes(packed.after)}`);
    },
    transformIndexHtml(html) {
      const page = portal ? html.replace(PORTAL.siteOnlyTags, '') : html;
      return playgama ? withFirstScript(page, PLAYGAMA_BRIDGE.script) : page;
    },
  };
}

export default defineConfig(({ mode }) => {
  const build = portalBuildOf(mode);
  const outDir = build ? build.outDir : 'dist';
  return {
    base: './',
    server: { port: 5183, open: false },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1500,
      outDir,
      copyPublicDir: false,
    },
    plugins: [fullSizeWhileDeveloping(), copyPublic(build !== null, build?.mode === PORTAL_BUILDS.playgama.mode, outDir)],
  };
});
