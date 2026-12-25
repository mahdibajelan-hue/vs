/**
 * Opens a printable document in a new window — the one place the app writes a print window.
 * `print: true` waits for the page's fonts and opens the print dialog (the browser's «Save as PDF» makes the PDF);
 * leave it off for a document that prints itself or is only for viewing. Returns false when the browser blocked the window.
 */
export function openPrintDocument(html: string, opts: { print?: boolean; delay?: number; /** HTML that arrives a moment later (a light mark), put before the paper's footer */ mark?: Promise<string> } = {}): boolean {
  const win = window.open('', '_blank')
  if (!win) return false
  win.document.open(); win.document.write(html); win.document.close()
  if (opts.print) {
    const go = () => { try { win.focus(); win.print() } catch { /* the window was closed */ } }
    const mark = opts.mark?.then((h) => { if (h) (win.document.querySelector('footer') ?? win.document.body).insertAdjacentHTML(win.document.querySelector('footer') ? 'beforebegin' : 'beforeend', h) }).catch(() => undefined)
    // a font that never finishes loading must not keep the print dialog away
    const fonts = Promise.race([win.document.fonts?.ready, new Promise((r) => setTimeout(r, 4000))])
    void Promise.all([fonts, mark]).then(() => setTimeout(go, opts.delay ?? 400))
  }
  return true
}
