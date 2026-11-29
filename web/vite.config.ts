import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  // The render service only answers browsers on port 5173 (its CORS list), so
  // a dev server that quietly moved to 5174 breaks every render with a message
  // that blames the network. strictPort makes it stop and say the port is
  // taken instead (docs/flow.md, decision 58).
  server: { port: 5173, strictPort: true },
  // Pre-bundling @ffmpeg/ffmpeg moves it into .vite/deps, and its worker
  // (new URL("./worker.js", import.meta.url)) is then not found in dev.
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
})
