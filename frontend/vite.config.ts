import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Em dev, /v1 vai para a API (mesma origem no navegador, sem CORS). Em produção quem faz isso é o nginx.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/v1': process.env.API_URL ?? 'http://localhost:3000' },
  },
})
