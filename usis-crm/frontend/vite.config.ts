import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@mui\/material$/,
        replacement: path.resolve(__dirname, 'src/shims/mui-material.tsx'),
      },
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      }
    }
  },
  preview: {
    port: 3000
  },
  optimizeDeps: {
    include: ['fabric'],
  },
  esbuild: {
    // Disable TypeScript type checking during development
    logOverride: { 'this-is-undefined-in-esm': 'silent' }
  }
})
