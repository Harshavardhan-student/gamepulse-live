import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Writes sw.js with the list of files to save for offline use. File names
// change when their content changes, so the list is made at each build.
function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      // Phones only need the Latin letters of our fonts.
      const built = Object.keys(bundle).filter(
        (name) => /\.(js|css)$/.test(name) || /latin-\d+-normal.*\.woff2$/.test(name),
      );
      const files = ['/', ...[...built, ...readdirSync('public')].map((name) => `/${name}`)];
      const source = readFileSync('src/sw.js', 'utf8');
      const version = createHash('sha256').update(source + files).digest('hex').slice(0, 10);

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source
          .replace('__FILES__', JSON.stringify(files))
          .replace('__VERSION__', version),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { port: 5173, strictPort: true }, // the API allows this address
});
