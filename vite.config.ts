import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  resolve: { alias: { 'monaco-vim': fileURLToPath(import.meta.resolve('monaco-vim')) } },
  plugins: [react(), tailwind()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:3000' },
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/src/server/samples/**',
        '**/.harness/**',
      ],
    },
  },
})
