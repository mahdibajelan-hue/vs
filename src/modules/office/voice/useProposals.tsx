import { useMemo, useState } from 'react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { appendText } from '../minutes/Dictation'
import { newId, useMinutesStore, type Draft, type MPerson, type MRes } from '../minutes/useMinutesStore'
import { byName, plain } from '../../../../supabase/functions/office-voice/mind'
import { useVoice, type VItem } from './useVoice'
import { GROUPS, KIND, noteOnly, personOf } from './words'

export interface ProposalForm { id: string; title: string; body: string; topic: string; owner: string; approver: string; begin: string; due: string }
export interface ProposalsIn { people: MPerson[]; topics: { id: string; title: string }[]; change?: (fn: (x: Draft) => Draft) => void; blankRes?: (minutesId: string, p: Partial<MRes>) => MRes; minutesId: string }
/** what an acceptance or a rejection did, so that it can be taken back at once */
export interface Judged { title: string; accepted: boolean; back: () => Promise<void> }

/** The proposals of an analysis and what a person does with them: one logic for the phone's list and the computer's review desk. */
export function useProposals({ people, topics, change, blankRes, minutesId }: ProposalsIn) {
  const judge = useVoice((s) => s.judge), dir = useMinutesStore((s) => s.directory), [form, setForm] = useState<ProposalForm | null>(null)
  // somebody who was named but did not attend is looked up among the users of the system, here on the page: that list is not sent to the engine
  const users = useMemo(() => dir.filter((d) => d.user_id), [dir]), found = (id: string | null, person: string | null, name: string) => { if (id) return id; const k = byName(people.find((x) => x.id === person)?.name || name, users); return k >= 0 ? users[k].user_id! : '' }
  const who = (id: string, person: string | null, name: string) => people.find((x) => x.id === person)?.name || (id ? personOf(dir, id) : name)
  const pick = (label: string, none: string, value: string, set: (v: string) => void, not = '') => { const here = people.filter((x) => x.user_id && x.user_id !== not), rest = users.filter((x) => x.user_id !== not && !here.some((h) => h.user_id === x.user_id)); return <label className="vc-f"><span>{label}</span><select className="ofc-input" value={value} onChange={(e) => set(e.target.value)}><option value="">{none}</option><optgroup label="حاضران و مدعوان">{here.map((x) => <option key={x.id} value={x.user_id!}>{x.name}</option>)}</optgroup><optgroup label="سایر کاربران سامانه">{rest.map((x) => <option key={x.user_id} value={x.user_id!}>{x.name}</option>)}</optgroup></select></label> }
  const start = (i: VItem): ProposalForm => ({ id: i.id, title: i.final_title ?? i.title, body: i.final_body ?? i.body, topic: i.topic_id && topics.some((t) => t.id === i.topic_id) ? i.topic_id : i.topic_title ? 'new' : topics.length === 1 ? topics[0].id : '', owner: found(i.owner_id, i.person_id, i.owner_name), approver: found(i.approver_id, i.approver_person, i.approver_name), begin: i.start_date ?? '', due: i.due_date ?? '' })
  const was = (i: VItem) => ({ state: 'new' as const, final_title: i.final_title, final_body: i.final_body, resolution_id: null, topic_id: i.topic_id })
  const take = async (i: VItem, f: ProposalForm): Promise<Judged | null> => {
    if (!change || !blankRes) return null
    // several proposals may belong to one new matter: the first one accepted makes its topic, the others go to it
    let topic: string | null = f.topic === 'new' ? topics.find((t) => plain(t.title) === plain(i.topic_title))?.id ?? 'new' : f.topic || null; const made = topic === 'new' ? newId() : null; if (made) topic = made
    const asNote = noteOnly(i.kind), res = asNote ? null : newId(), line = `${KIND[i.kind]}: ${f.title}${f.body ? ` — ${f.body}` : ''}`
    if (asNote && !topic) { useVoice.setState({ error: 'برای این مورد، موضوع مرتبط را انتخاب کنید تا در توضیحات همان موضوع ثبت شود.' }); setForm(f); return null }
    try { await judge(i.id, { state: 'accepted', final_title: f.title.trim(), final_body: f.body.trim(), resolution_id: res, ...(made ? {} : { topic_id: topic }) }) } catch { return null }
    change((x) => {
      const ts = made ? [...x.topics, { id: made, minutes_id: minutesId, sort: x.topics.length + 1, title: i.topic_title, discussion: '', notes: '', project_id: null, attachments: [] }] : x.topics
      if (asNote) return { ...x, topics: ts.map((t) => (t.id === topic ? { ...t, notes: appendText(t.notes, line) } : t)) }
      const task = i.kind !== 'decision'
      return { ...x, topics: ts, res: [...x.res, blankRes(minutesId, { id: res!, title: f.title.trim(), body: f.body.trim() || null, topic_id: topic, rtype: GROUPS.find((g) => g.k === i.kind)?.rtype ?? 'executive_action', needs_followup: task, owner_id: f.owner || null, owner_name: f.owner ? null : i.owner_name || null, approver_id: f.approver && f.approver !== f.owner ? f.approver : null, start_date: f.begin || null, due_date: f.due || null,
        // the form has no place for an approver from outside the system: the name is kept in the remarks
        notes: !f.approver && i.approver_name ? `تأییدکنندهٔ انجام: ${i.approver_name}` : null, project_id: x.projects.length === 1 ? x.projects[0] : null })] }
    })
    setForm(null)
    return { title: f.title.trim(), accepted: true, back: async () => {
      await judge(i.id, was(i))
      change((x) => {
        const rs = x.res.filter((r) => r.id !== res), cut = (n: string | null) => { const s = n ?? '', at = s.lastIndexOf(line); return at < 0 ? s : (s.slice(0, at) + s.slice(at + line.length)).trim() }
        const ts = asNote ? x.topics.map((t) => (t.id === topic ? { ...t, notes: cut(t.notes) } : t)) : x.topics
        // the topic it made goes too, unless something else has been put in it meanwhile
        return { ...x, res: rs, topics: ts.filter((t) => t.id !== made || !!t.discussion?.trim() || !!t.notes?.trim() || t.attachments.length > 0 || rs.some((r) => r.topic_id === t.id)) }
      })
    } }
  }
  const reject = async (i: VItem): Promise<Judged | null> => { try { await judge(i.id, { state: 'rejected' }) } catch { return null } return { title: i.final_title ?? i.title, accepted: false, back: () => judge(i.id, { state: 'new' }) } }
  const restore = (i: VItem) => void judge(i.id, { state: 'new', resolution_id: null }).catch(() => undefined)
  /** the fields of a proposal, the same on every device */
  const fields = (i: VItem, f: ProposalForm) => <div className="vc-form">
    <input className="ofc-input" value={f.title} aria-label="عنوان" onChange={(e) => setForm({ ...f, title: e.target.value })} /><textarea className="ofc-input" rows={3} value={f.body} aria-label="شرح" onChange={(e) => setForm({ ...f, body: e.target.value })} />
    <select className="ofc-input" aria-label="موضوع مرتبط" value={f.topic} onChange={(e) => setForm({ ...f, topic: e.target.value })}><option value="">بدون موضوع</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}{i.topic_title && <option value="new">موضوع تازه: {i.topic_title}</option>}</select>
    {!noteOnly(i.kind) && i.kind !== 'decision' && <div className="vc-fs">{pick('مسئول اقدام', 'تعیین نشده', f.owner, (owner) => setForm({ ...f, owner, approver: f.approver === owner ? '' : f.approver }))}{pick('تأییدکنندهٔ انجام', 'تعیین نشده', f.approver, (approver) => setForm({ ...f, approver }), f.owner)}
      <label className="vc-f"><span>شروع</span><JalaliDateInput value={f.begin} onChange={(d) => setForm({ ...f, begin: d || '' })} /></label><label className="vc-f"><span>مهلت</span><JalaliDateInput value={f.due} onChange={(d) => setForm({ ...f, due: d || '' })} /></label></div>}
  </div>
  return { dir, form, setForm, who, start, take, reject, restore, fields }
}
