import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Writes sw.js with the list of built files so the app shell opens offline.
const serviceWorker = (): Plugin => ({
  name: 'sw',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = ['/index.html', '/manifest.webmanifest', '/icon-192.png', ...Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => '/' + f)]
    const src = readFileSync('src/sw.js', 'utf8')
    const version = createHash('sha1').update(files.join() + src).digest('hex').slice(0, 8)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION='${version}';const FILES=${JSON.stringify(files)};\n${src}` })
  },
})

export default defineConfig({ plugins: [react(), serviceWorker()] })
