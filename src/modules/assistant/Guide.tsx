import { ABILITIES, LIMITS, TIPS } from './lib/guide'

/** what can be asked, in sentences that can be pressed: a whole one is asked at once, one with «…» goes to the box to be completed */
export function Guide({ busy, write, onAsk, onFill }: { busy: boolean; /** the person may type */ write: boolean; onAsk: (q: string) => void; onFill: (q: string) => void }) {
  return (
    <div className="fa-guide">
      <h2>چه کارهایی از دستیار برمی‌آید؟</h2>
      <p className="fa-notes">{write ? 'هر جمله را بزنید تا همان پرسیده شود. جمله‌هایی که «…» دارند در کادر نوشته می‌شوند تا کاملشان کنید.' : 'این جمله‌ها را با صدا بگویید.'}</p>
      {ABILITIES.map((a) => <section key={a.title}><h3>{a.title}</h3><p>{a.text}</p>
        <div className="fa-chips">{a.tries.map((q) => write ? <button key={q} type="button" disabled={busy} onClick={() => (q.includes('…') ? onFill(q) : onAsk(q))}>{q}</button> : <span key={q}>«{q}»</span>)}</div></section>)}
      <section><h3>چطور بهتر جواب می‌گیرید</h3><ul>{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <p className="fa-notes">{LIMITS}</p>
    </div>
  )
}
