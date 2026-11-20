import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],

  // Sub-path the site is served from. '/' for Render/Docker and local dev;
  // the GitHub Pages workflow sets VITE_BASE=/<repo-name>/.
  base: process.env.VITE_BASE || '/',

  // In dev, proxy /api/* to the local FastAPI backend so VITE_API_URL is not needed
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true
      }
    }
  },

  preview: {
    host: '0.0.0.0',
    port: Number(process.env.PORT) || 4173,
    allowedHosts: true
  }
})