import { useState } from 'react'
import { Loader2, RotateCcw, Square, Volume2 } from 'lucide-react'
import { chooseEngine, type Engine } from '../missions/lib/voiceEngine'
import { bothEngines, engineNow } from './useAskVoice'
import { NORMAL, RANGE, useSound, WHO_FA, type Speech, type VoiceSet, type Who } from './useSpeech'

const ROWS: { k: keyof typeof RANGE; label: string; low: string; high: string; only?: boolean }[] = [
  { k: 'speed', label: 'سرعت', low: 'آهسته', high: 'تند' }, { k: 'pitch', label: 'گام صدا', low: 'بم', high: 'زیر' },
  { k: 'tone', label: 'تنوع لحن', low: 'یکنواخت', high: 'پرتنوع', only: true }, { k: 'rhythm', label: 'تنوع کشش کلمه‌ها', low: 'منظم', high: 'آزاد', only: true },
  { k: 'pause', label: 'مکث میان جمله‌ها', low: 'بی‌مکث', high: 'بلند', only: true }, { k: 'volume', label: 'بلندی', low: 'آرام', high: 'بلند' },
]
const NAME: Record<string, string> = { gyro: 'صدای ۱ (gyro)', mana: 'صدای ۲ (mana)', amir: 'صدای ۳ (amir)' }
const SAMPLE = 'پیشرفت کل پروژه ۶۰٫۴٪ و ۹ درصد عقب‌تر از برنامه است. مهم‌ترین علت، تأخیر تحویل فلنج و نتیجه هیدروتست خط ۴۸ اینچ است. ادامه بدهم؟'
const shown = (k: keyof typeof RANGE, v: number) => (k === 'pause' ? `${v.toLocaleString('fa-IR', { maximumFractionDigits: 2 })} ثانیه` : `${Math.round(v * 100).toLocaleString('fa-IR')}٪`)

export function SoundSettings({ out, first = 'avid' }: { out: Speech; /** whose voice is shown first */ first?: Who }) {
  const [who, setWho] = useState<Who>(first), { sets, change: put } = useSound(), set = sets[who], change = (v: Partial<VoiceSet>) => put(who, v), same = (Object.keys(set) as (keyof VoiceSet)[]).every((k) => NORMAL[who][k] === set[k]), on = out.on === 'sample', [ear, setEar] = useState<Engine>(engineNow)
  return (
    <div className="fa-sound">
      <h2>صدای دستیار</h2>
      <p className="fa-notes">{out.farin ? 'صدا روی سرور خود فرین ساخته می‌شود و متن آن به جایی فرستاده یا نگه‌داری نمی‌شود. این تنظیم‌ها برای همین دستگاه است.' : out.can ? 'صدای فرین هنوز روی سرور نصب نشده است؛ فعلاً صدای فارسی همین دستگاه خوانده می‌شود.' : 'صدای فرین هنوز روی سرور نصب نشده است و این دستگاه هم صدای فارسی ندارد.'}</p>
      <div className="fa-modes" role="group" aria-label="صدای کدام دستیار">{(Object.keys(WHO_FA) as Who[]).map((w) => <button key={w} type="button" aria-pressed={who === w} onClick={() => { out.stop(); setWho(w) }}>{WHO_FA[w]}</button>)}</div>
      {out.voices.length > 1 && <fieldset><legend>صدا</legend><div className="fa-chips">{out.voices.map((v) => <button key={v} type="button" aria-pressed={set.voice === v} onClick={() => change({ voice: v })}>{NAME[v] ?? v}</button>)}</div></fieldset>}
      {ROWS.filter((r) => out.farin || !r.only).map((r) => { const [min, max, step] = RANGE[r.k]; return (
        <label key={r.k} className="fa-range"><span>{r.label}<b>{shown(r.k, set[r.k])}</b></span>
          <input type="range" dir="rtl" min={min} max={max} step={step} value={set[r.k]} aria-valuetext={shown(r.k, set[r.k])} onChange={(e) => change({ [r.k]: Number(e.target.value) })} />
          <small><i>{r.low}</i><i>{r.high}</i></small></label>) })}
      <div className="fa-chips">
        <button type="button" disabled={!out.can} onClick={() => { out.ready(); if (on) out.stop(); else void out.say('sample', SAMPLE, who) }}>{on && out.busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : on ? <Square size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />}{on ? 'قطع نمونه' : 'شنیدن نمونه'}</button>
        <button type="button" disabled={same} onClick={() => change(NORMAL[who])}><RotateCcw size={14} aria-hidden />بازگشت به حالت اولیه</button>
      </div>
      {bothEngines() && <fieldset><legend>نوشتن گفتار شما</legend>
        <div className="fa-chips">{([['browser', 'مرورگر (دقیق‌تر)'], ['server', 'سرور فرین']] as [Engine, string][]).map(([k, w]) => <button key={k} type="button" aria-pressed={ear === k} onClick={() => { chooseEngine(k); setEar(k) }}>{w}</button>)}</div>
        <p className="fa-notes">{ear === 'browser' ? 'صدای پرسش شما برای نوشته‌شدن به سازندهٔ مرورگر (گوگل یا مایکروسافت) می‌رود. برای پرسش محرمانه، سرور فرین را انتخاب کنید یا سؤال را بنویسید.' : 'صدای پرسش فقط به سرور فرین می‌رود و نگه داشته نمی‌شود؛ غلط نوشتاری آن بیشتر از مرورگر است.'}</p></fieldset>}
      {out.failed && <p className="fa-err" role="alert">صدا پخش نشد؛ کمی بعد دوباره بزنید.</p>}
    </div>
  )
}
