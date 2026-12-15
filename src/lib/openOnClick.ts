/**
 * Open a link that is only known after a server call (e.g. a Bale «start» link with a fresh one-time code).
 * Browsers block a new tab that is opened after waiting for the server, because it no longer counts as part of the
 * click. So the tab is opened during the click itself, empty, and sent to the link once it is ready.
 *
 * Call it first thing in the click handler, before any await. `go` returns false when the browser blocked the tab
 * anyway (then show the link as a button to tap); `cancel` closes the empty tab when the server call failed.
 */
export function openOnClick(waitingTitle = 'در حال باز کردن…'): { go: (url: string) => boolean; cancel: () => void } {
  let w: Window | null = null
  try { w = window.open('', '_blank') } catch { w = null }
  if (w) {
    try {
      w.opener = null
      w.document.title = waitingTitle
      w.document.body.style.cssText = 'font:16px Vazirmatn,Tahoma,sans-serif;direction:rtl;display:grid;place-items:center;height:100vh;margin:0;color:#475569'
      w.document.body.textContent = waitingTitle
    } catch { /* a browser that does not let us write into it still navigates */ }
  }
  return {
    go: (url) => {
      if (!w || w.closed) return false
      try { w.location.href = url; return true } catch { return false }
    },
    cancel: () => { try { w?.close() } catch { /* already gone */ } },
  }
}
