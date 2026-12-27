import { useCallback, useMemo, type ReactNode } from 'react'
import { Droplets } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Todo, type Tone } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import { coveredKm, HT_STAGE_FA, overlapKm, type HtStage } from '../lib/htCore'
import type { HtSection, TargetKind } from '../repo'
import { useTestingStore } from '../store/useTestingStore'

export type TestingTab = 'dash' | 'line' | 'stations' | 'settings'
const RUN: Record<HtStage, Tone> = { planned: 'still', cleaning: 'run', filling: 'run', strength: 'wait', stabilization: 'run', leak: 'wait', dewatering: 'run', accepted: 'ok' }
const NEXT: Partial<Record<HtStage, string>> = { cleaning: 'پس از گیجینگ، آبگیری شروع می‌شود', filling: 'پس از آبگیری، آزمون مقاومت', strength: 'قرائت‌های مقاومت تا پایان مدت ثبت شود', stabilization: 'پس از ثابت شدن دما، آزمون نشتی', leak: 'قرائت‌های نشتی تا پایان مدت ثبت شود', dewatering: 'تخلیه، خشک‌کردن و صورتجلسهٔ پایانی' }
type Info = { marks: { code: string; at: Point }[] }

/** The hydrotest on a computer (THE PRESSURE): the ground cut open along the line at its real heights, every section of the pipe in the colour of its test. */
export function TestingDesk({ tab, record, go, open, wait, message, warnings, project, actions, charts, children }: {
  tab: TestingTab; /** a section or a pack is open */ record: boolean; go: (t: TestingTab) => void; open: (k: TargetKind, id: string) => void
  wait: boolean; message: ReactNode; warnings: number; project: string; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  const st = useTestingStore(), { sections, profile, packs } = st
  const data = useMemo(() => {
    if (profile.length < 2) return null
    const step = Math.max(1, Math.ceil(profile.length / 260)), P = profile.filter((_, i) => i % step === 0 || i === profile.length - 1)
    return { profile: P.map((p) => [Math.round(p.km * 1000) / 1000, Math.round(p.elev * 10) / 10]), sections: sections.map((s) => ({ code: s.code, from: s.kmFrom, to: s.kmTo, stage: s.stage, failed: s.failed, head: s.headKm ?? s.kmFrom })) }
  }, [profile, sections])
  const real = useMemo(() => packs.filter((p) => p.category !== 'pretest'), [packs])
  const done = sections.filter((s) => s.stage === 'accepted' && !s.failed), failed = sections.filter((s) => s.failed), running = sections.filter((s) => !s.failed && s.stage !== 'planned' && s.stage !== 'accepted'), planned = sections.filter((s) => !s.failed && s.stage === 'planned')
  const km = (l: HtSection[]) => l.reduce((n, s) => n + s.kmTo - s.kmFrom, 0), total = km(sections), bare = (s: HtSection) => Math.max(0, s.kmTo - s.kmFrom - overlapKm(s.kmFrom, s.kmTo, st.backfilled))

  const marks = useCallback((info: Info): Mark[] => {
    const at = new Map(info.marks.map((m) => [m.code, m.at])), out: Mark[] = [], one = (s: HtSection, value: string, tone: Tone) => { const p = at.get(s.code); if (p) out.push({ key: s.id, name: s.code, value, tone, x: p[0], y: p[1] + .015, go: () => open('section', s.id) }) }
    const group = (l: HtSection[], key: string, value: string, tone: Tone) => { const s = [...l].sort((a, b) => a.kmFrom - b.kmFrom)[Math.floor(l.length / 2)], p = s && at.get(s.code); if (p) out.push({ key, name: `${fa(l.length)} قطعه`, value, tone, x: p[0], y: p[1] + .015, go: () => go('line') }) }
    failed.slice(0, 2).forEach((s) => one(s, 'مردود', 'bad')); if (done.length === 1) one(done[0], 'پذیرفته', 'ok'); [...running].sort((a, b) => b.kmFrom - a.kmFrom).slice(0, 3).forEach((s) => one(s, HT_STAGE_FA[s.stage], RUN[s.stage]))
    if (done.length > 1) group(done, 'done', 'پذیرفته', 'ok')
    if (planned.length) group(planned, 'plan', 'در نوبت آزمون', 'still')
    // the first tests stand close together at one end: three labels there are enough, the rest are in the list
    return out.filter((m, i) => out.slice(0, i).filter((o) => Math.abs(o.x - m.x) < .12).length < 3)
  }, [sections]) // eslint-disable-line react-hooks/exhaustive-deps

  const badPacks = real.filter((p) => p.failed), openPacks = real.filter((p) => !p.failed && p.stage !== 'accepted')
  const said = profile.length < 2 ? { first: 'پروفیل ارتفاعی خط هنوز نیامده است', strong: 'قطعه‌بندی از همان شروع می‌شود', note: 'مسیر خط را در تحصیل اراضی یا دوقلوی دیجیتال وارد کنید، یا پروفیل نقشه‌برداری را از «تنظیمات» بیاورید.' }
    : !sections.length ? { first: 'مسیر خط آماده است', strong: 'قطعه‌بندی آزمون هنوز ذخیره نشده', note: 'از «هیدروتست خط» قطعه‌ها را روی ارتفاع‌های همین زمین بسازید.' }
    : { first: `از ${fa(sections.length)} قطعهٔ خط، ${done.length ? `${faCount(done.length)} قطعه قبول شده` : 'هیچ‌کدام هنوز قبول نشده'}`, strong: failed.length ? `${faCount(failed.length)} قطعه در آزمون مردود شد` : running.length ? `${faCount(running.length)} قطعه زیر آزمون است` : planned.length ? `${fa(planned.length)} قطعه در نوبت آزمون` : 'هیدروتست خط تمام است', note: 'زمین در راستای خط بریده شده و ارتفاع‌ها واقعی است. رنگ هر قطعه مرحلهٔ آزمون آن است؛ قطعه‌های شیشه‌ای هنوز آزمون نشده‌اند.' }
  const stuck: Row[] = [...failed.map((s): Row => ({ key: s.id, name: s.code, value: 100, text: 'مردود', tone: 'bad', go: () => open('section', s.id) })), ...running.filter((s) => bare(s) > .01).sort((a, b) => bare(b) - bare(a)).map((s): Row => ({ key: s.id, name: s.code, value: (bare(s) / (s.kmTo - s.kmFrom)) * 100, text: `${fa(bare(s), 1)} کیلومتر بی‌خاک`, tone: 'wait', go: () => open('section', s.id) }))].slice(0, 5)
  const todo: Todo[] = [
    ...failed.map((s) => ({ key: s.id, title: `${s.code}: رفع عیب و آزمون دوباره`, note: s.failedNote || 'علت مردودی ثبت نشده است', door: 'باز کردن آزمون', go: () => open('section', s.id) })),
    ...badPacks.map((p) => ({ key: p.id, title: `${p.station}: بستهٔ ${p.code} مردود است`, note: p.failedNote || 'علت مردودی ثبت نشده است', door: 'باز کردن بسته', go: () => open('pack', p.id) })),
    ...running.sort((a, b) => b.stage.localeCompare(a.stage)).map((s) => ({ key: s.id, title: `${s.code}: ${HT_STAGE_FA[s.stage]}`, note: NEXT[s.stage] ?? '', door: 'ادامهٔ آزمون', go: () => open('section', s.id) })),
    ...openPacks.map((p) => ({ key: p.id, title: `${p.station}: بستهٔ ${p.code}`, note: p.stage === 'planned' ? 'هنوز شروع نشده؛ مانع PSSR همان ایستگاه است' : HT_STAGE_FA[p.stage], door: 'باز کردن بسته', go: () => open('pack', p.id) })),
    ...(!sections.length ? [{ key: 'cut', title: 'قطعه‌بندی هیدروتست', note: 'طول هر قطعه از فشار و اختلاف ارتفاع حساب می‌شود', door: 'هیدروتست خط', go: () => go(profile.length < 2 ? 'settings' : 'line') }] : []),
  ]
  // one failure, one running test and one pack say more than three of a kind
  const first = [...failed, ...running].slice(0, 2).map((s) => s.id), list = [...todo.filter((t) => first.includes(t.key)), ...todo.filter((t) => !first.includes(t.key) && real.some((p) => p.id === t.key)), ...todo.filter((t) => !first.includes(t.key) && !real.some((p) => p.id === t.key))]
  const holiday = coveredKm(st.records.filter((r) => r.kind === 'holiday' && r.result === 'pass').map((r) => [r.kmFrom, r.kmTo])), coated = coveredKm(st.coated), share = (l: HtSection[]) => (total ? (km(l) / total) * 100 : 0)
  return (
    <WorksFrame<Info, TestingTab> kind="pressure" data={data} marks={marks} word="THE PRESSURE" wide={460} label="The Pressure، هیدروتست" icon={Droplets} title="آزمایش‌ها" project={project} tab={tab} home={tab === 'dash' && !record} onTab={go} onHome={() => go('dash')} back="کل خط"
      sections={[
        { id: 'line', label: 'هیدروتست خط', note: sections.length ? `${fa(running.length + failed.length)} آزمون باز از ${fa(sections.length)} قطعه` : 'قطعه‌بندی نشده', tone: failed.length ? 'bad' : undefined },
        { id: 'stations', label: 'هیدروتست ایستگاه‌ها', note: real.length ? `${fa(real.filter((p) => p.stage === 'accepted').length)} از ${fa(real.length)} بسته پذیرفته` : 'بسته‌ای نیست', tone: badPacks.length ? 'bad' : undefined },
        { id: 'settings', label: 'تنظیمات', note: 'پروفیل و مبنای محاسبه', cut: true },
      ]}
      said={said} live={!wait && !message} wait={wait} message={message} actions={actions} charts={charts}
      low={<Low columns={[
        ['کدام آزمون گیر کرده است؟', stuck.length ? 'آزمونِ شروع‌شده روی خطی که هنوز خاک‌ریزی نشده' : '', stuck.length ? <Bars rows={stuck} /> : <p>{running.length ? 'همهٔ آزمون‌های در جریان روی خط خاک‌ریزی‌شده است.' : 'آزمونی در جریان نیست.'}</p>],
        ['امروز سراغ کدام قطعه برویم؟', '', <Todos list={list} none="کار بازی در هیدروتست نیست." />],
        ['تا گازدار شدن چقدر مانده؟', 'طول آزمون‌شده از کل خط', <Bars rows={[{ key: 'ok', name: 'پذیرفته', value: share(done), text: `${fa(km(done), 1)} کیلومتر`, tone: 'ok' }, { key: 'run', name: 'در آزمون', value: share([...running, ...failed]), text: `${fa(km([...running, ...failed]), 1)} کیلومتر`, tone: 'run' }, { key: 'left', name: 'مانده', value: share(planned), text: `${fa(km(planned), 1)} کیلومتر` }]} />],
      ]} facts={[['قطعه‌های پذیرفته', `${fa(done.length)} از ${fa(sections.length)}`, () => go('line')], ['بستهٔ ایستگاهی پذیرفته', `${fa(real.filter((p) => p.stage === 'accepted').length)} از ${fa(real.length)}`, () => go('stations')], ['قرائت ثبت‌شده', fa(st.readings.length)], ['صورتجلسه', fa(st.forms.length)], ['عیب باز پوشش', fa(st.defects.filter((d) => d.status === 'open').length)], ['پوشش آزمون‌شده', `${fa(holiday, 1)} از ${fa(coated, 1)} کیلومتر`], ['هشدار', fa(warnings)]]} />}>
      {children}
    </WorksFrame>
  )
}
