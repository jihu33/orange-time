import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:9003',
      '/ws': {
        target: 'ws://localhost:9003',
        ws: true,
      },
    },
  },
  build: {
    outDir: '../cmd/orange-time-server/webdist',
    emptyOutDir: true,
  },
})
