import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

/**
 * The server's copy of the reporting and health engines: the very code the pages run, packed as one file for the edge function «farin-night»
 * (supabase/functions/farin-night). Built beside the app (.github/workflows/server-build.yml), so the server always counts as the pages do.
 */
export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  publicDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022', outDir: process.env.NIGHT_OUT || 'dist-night', emptyOutDir: false, cssCodeSplit: false,
    lib: { entry: fileURLToPath(new URL('./src/server/night/engine.ts', import.meta.url)), formats: ['es'], fileName: () => 'engine.js' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
