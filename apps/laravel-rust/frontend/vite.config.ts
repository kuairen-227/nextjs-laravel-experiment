import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The Rust server (axum-inertia `vite::Production`) reads the manifest and
// serves `dist/assets/*` under `/assets/*`.
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    manifest: true,
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: { input: 'src/main.tsx' },
  },
})
