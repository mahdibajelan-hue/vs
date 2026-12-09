// Turns the built app in dist/ into the GitHub Pages site (run by .github/workflows/deploy-pages.yml after the build).
// Everyone who opens the GitHub address is sent on to the Arvan server, keeping the query string and hash. Only a browser
// that once opened the address with ?preview=<code> stays and sees the newest build: the code is kept in that browser
// and checked against PREVIEW_HASH (SHA-256) on every visit, so the code itself is never in this public repository.
// ?preview=off forgets it in that browser. The preview reads and writes the Arvan database (its config.js is loaded).
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'

const ARVAN = 'https://server-0ae6cb7a-30d4-4bdf-8d51-a88737331c80.ir-thr-si1.arvancompute.ir/'
const PREVIEW_HASH = 'd9309cfcd551f41cd1e150428a8c461d9abf9cce43500903ad62bf01f6098ec8'
const dist = process.argv[2] || 'dist'

const gate = `<script>
(function () {
  var K = 'farin.preview', H = '${PREVIEW_HASH}', T = '${ARVAN}';
  var q = new URLSearchParams(location.search), p = q.get('preview');
  q.delete('preview');
  var rest = (q.toString() ? '?' + q.toString() : '') + location.hash;
  function go() { location.replace(T + rest); }
  var saved = null; try { saved = localStorage.getItem(K); } catch (e) {}
  if (p === 'off') { try { localStorage.removeItem(K); } catch (e) {} go(); return; }
  var code = p || saved;
  if (!code || !window.crypto || !crypto.subtle) { go(); return; }
  document.documentElement.style.visibility = 'hidden';
  crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)).then(function (b) {
    var hex = Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    if (hex !== H) { try { localStorage.removeItem(K); } catch (e) {} go(); return; }
    try { localStorage.setItem(K, code); } catch (e) {}
    if (p) history.replaceState(null, '', location.pathname + rest);
    document.documentElement.style.visibility = '';
  }, go);
})();
</script>`

const html = readFileSync(`${dist}/index.html`, 'utf8')
if (!html.includes('<head>')) throw new Error('index.html has no <head>')
writeFileSync(`${dist}/index.html`, html.replace('<head>', `<head>\n${gate}`))
// the preview uses the Arvan server's own database address and public key, read from its config.js at load time
writeFileSync(`${dist}/config.js`, `document.write('<script src="${ARVAN}config.js"><\\/script>');\n`)
copyFileSync(new URL('./404.html', import.meta.url), `${dist}/404.html`)
console.log('GitHub Pages: preview gate added, everyone else goes to', ARVAN)
