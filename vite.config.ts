import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron/simple'

const configDir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  server: {
    watch: {
      ignored: ['**/.filecanvas-data/**'],
    },
  },
  plugins: [
    react(),
    electron({
      main: {
        entry: 'electron/main.ts',
      },
      preload: {
        input: path.join(configDir, 'electron/preload.ts'),
      },
      renderer: {},
    }),
  ],
})
