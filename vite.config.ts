import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import * as cesiumPluginModule from 'vite-plugin-cesium'
import { execFileSync, execSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

// Short commit id shown in the Missions header so it is obvious which deployed build a browser is running.
const buildId = (process.env.GITHUB_SHA ?? (() => { try { return execSync('git rev-parse HEAD').toString() } catch { return 'dev' } })()).slice(0, 7)

// vite-plugin-cesium's CJS/ESM interop confuses TS's nodenext module resolution (it resolves the
// default export as the whole namespace object) — the plugin itself works fine at runtime, so this
// just recovers the callable default without fighting the package's dual-module type declarations.
const cesium = (cesiumPluginModule as unknown as { default: (options?: Record<string, unknown>) => Plugin }).default

// pdf.js reads its image decoders, base fonts and character maps by address while a PDF is open (scanned drawings, PDFs
// with fonts left out): they are served from pdfjs/ next to the app, in development and in the build alike.
const PDFJS_DIRS = ['wasm', 'standard_fonts', 'cmaps', 'iccs']
const pdfjsAssets = (): Plugin => {
  const root = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url))
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /\/pdfjs\/(\w+)\/([\w.-]+)(?:\?|$)/.exec(req.url ?? '')
        if (!m || !PDFJS_DIRS.includes(m[1])) return next()
        try { const b = readFileSync(`${root}${m[1]}/${m[2]}`); res.setHeader('Content-Type', m[2].endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'); res.end(b) } catch { next() }
      })
    },
    generateBundle() { for (const d of PDFJS_DIRS) for (const f of readdirSync(root + d)) this.emitFile({ type: 'asset', fileName: `pdfjs/${d}/${f}`, source: readFileSync(`${root}${d}/${f}`) }) },
  }
}

// The public site (website/): its own static pages beside the app, in the same folder. It is written by its own script, so
// it can also be built and hosted alone (npm run site).
const publicSite = (): Plugin => {
  let out = 'dist'
  return { name: 'public-site', apply: 'build', configResolved(c) { out = c.build.outDir }, closeBundle() { execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'website/build.mjs', out], { stdio: 'inherit' }) } }
}

// https://vite.dev/config/
export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  // GitHub Pages serves this repo under /vs/ (a project site, not a username.github.io root site).
  // HOST_BUILD (npm run package:host): relative URLs, so the same files work at a domain root or in any sub-folder of
  // an ordinary web host. The app has no path routing (state lives in query strings), so nothing else depends on the base.
  base: process.env.GH_PAGES ? '/vs/' : process.env.HOST_BUILD ? './' : '/',
  // vite-plugin-cesium copies Cesium's static Assets/Widgets/Workers into the build and points
  // CESIUM_BASE_URL at them — needed once, used only by the Pipeline Digital Twin module. Default
  // mode marks 'cesium' as external and injects a global <script> tag straight into index.html,
  // which would load Cesium's several-MB bundle for every visitor on every page load regardless of
  // whether they ever open that module. rebuildCesium:true instead lets Rollup bundle 'cesium'
  // like any normal import, so it lands inside the module's own React.lazy() chunk and only loads
  // when that module is actually opened.
  // The plugin also puts Cesium's widgets.css into index.html for every page; the viewer imports it itself
  // (PipelineViewer.tsx), so the global link is dropped and the file loads only with that module.
  plugins: [react(), tailwindcss(), cesium({ rebuildCesium: true }), pdfjsAssets(), publicSite(), {
    name: 'drop-global-cesium-css',
    enforce: 'post',
    transformIndexHtml: (html: string) => html.replace(/\s*<link rel="stylesheet" href="[^"]*cesium\/Widgets\/widgets\.css">/, ''),
  }],
  // shadcn-style `@/` alias (components/ui, lib/utils) — mirrored in tsconfig.app.json's paths.
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
