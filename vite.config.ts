import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

/**
 * Genera dist/sw.js con l'elenco di tutti i file da tenere offline.
 * La versione cambia quando cambia un qualsiasi file: così l'app sa che c'è un aggiornamento.
 * I dati restano in IndexedDB e non vengono toccati dagli aggiornamenti.
 */
function serviceWorker(): Plugin {
  return {
    name: 'conti-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files = new Set<string>(['./']);
      for (const [name, chunk] of Object.entries(bundle)) {
        if (name.endsWith('.map')) continue;
        files.add('./' + name);
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : chunk.source);
      }
      const publicDir = new URL('./public/', import.meta.url).pathname;
      for (const full of listFiles(publicDir)) {
        const name = relative(publicDir, full).split('\\').join('/');
        if (name.startsWith('.')) continue;
        files.add('./' + name);
        hash.update(name);
        hash.update(readFileSync(full));
      }
      const template = readFileSync(new URL('./src/sw-template.js', import.meta.url), 'utf8');
      hash.update(template);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__ASSETS__', JSON.stringify([...files].sort(), null, 2)),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [serviceWorker()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
