import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publicPages } from './scripts/public-pages'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const srcDir = fileURLToPath(new URL('./src', import.meta.url))

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// Release archives have no Git history; the package version still identifies them.
function revision() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: srcDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify([`v${version}`, revision()].filter(Boolean).join(' · ')),
  },
  plugins: [react(), publicPages()],
  resolve: {
    alias: {
      '@': srcDir,
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client', 'qrcode.react'],
  },
})
