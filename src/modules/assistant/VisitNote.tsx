import { useState } from 'react'
import { Copy, Loader2, Mic, Square } from 'lucide-react'
import { deepLink } from '../../lib/openRecord'
import { useAskVoice } from './useAskVoice'

/** What the person saw on the site, spoken or typed. Nothing is saved here: it becomes the words of the issues module's own form, which the person completes and registers. */
export function VisitNote({ projectId, voiceOk, onLeave }: { projectId: string | null; voiceOk: boolean; onLeave: () => void }) {
  const [text, setText] = useState(''), [copied, setCopied] = useState(false), v = useAskVoice((t) => setText((x) => (x ? `${x} ${t}` : t)), () => 'یادداشت بازدید کارگاه خط لوله، جوش، پوشش، ایمنی، مانع'), hearing = v.state === 'hearing'
  const issue = () => { const t = text.trim(), first = t.split(/[.؟!\n]/)[0].trim(); onLeave(); deepLink({ module: 'issues', recordId: '', masterProjectId: projectId ?? undefined, draft: { title: first.length > 90 ? `${first.slice(0, 90).replace(/\s\S*$/, '')}…` : first, description: t } }) }
  return (
    <div className="fa-note">
      <label>یادداشت بازدید<textarea rows={3} value={text} maxLength={3000} placeholder="آنچه می‌بینید را بگویید یا بنویسید" onChange={(e) => { setText(e.target.value); setCopied(false) }} /></label>
      {v.error && <p className="fa-err" role="alert">{v.error}</p>}
      <div className="fa-chips">
        {voiceOk && v.can && <button type="button" disabled={v.state === 'writing'} aria-pressed={hearing} onClick={() => (hearing ? v.stop() : void v.start())}>{v.state === 'writing' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : hearing ? <Square size={14} aria-hidden /> : <Mic size={14} aria-hidden />}{hearing ? 'پایان گفتار' : v.state === 'writing' ? 'در حال نوشتن' : 'بگویید'}</button>}
        <button type="button" disabled={text.trim().length < 5} onClick={issue}>پیش‌نویس مسئله</button>
        <button type="button" disabled={!text.trim()} onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}><Copy size={14} aria-hidden />{copied ? 'رونوشت شد' : 'رونوشت'}</button>
      </div>
      <p className="fa-notes">چیزی ثبت نمی‌شود تا خودتان فرم «مسئلهٔ تازه» را کامل و ثبت کنید. برای گزارش مأموریت، رونوشت را در صفحهٔ همان مأموریت بگذارید.</p>
    </div>
  )
}
