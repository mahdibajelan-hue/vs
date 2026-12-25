import { create } from 'zustand'
import { openOnClick } from '../../../lib/openOnClick'
import { supabase } from '../../../lib/supabaseClient'
import { friendlyErrorMessage } from '../../../lib/friendlyError'
import { useAuthStore } from '../../../store/useAuthStore'
import { useSystemStore } from '../../../store/useSystemStore'
import { toCcRows, GENERAL, NO_PROJECT, toLayout, toLook } from '../lib/model'
import type { Due } from '../lib/accord'
import type { Term } from '../lib/proof'
import type { CorEvent, CorLetter, CorPerson, CorReferral, CorSettings, CorTemplate, Layout, LetterDraft, LetterText, Receipt, RefPurpose, Slogan, WorkItem } from '../types'

const MSG: Record<string, string> = {
  outside_name: 'نام شخص یا سازمان گیرنده را بنویسید.', outside_email: 'نشانی ایمیل درست نیست.', outside_phone: 'شمارهٔ همراه باید ۱۱ رقم باشد و با ۰۹ آغاز شود.', outside_way: 'راه رسیدن کد به گیرنده کامل نیست.', outside_limit: 'مهلت لینک باید میان ۱ تا ۱۸۰ روز باشد و برای هر نامه حداکثر ۶۰ گیرنده می‌توان داشت.',
  step_up_required: 'برای اعلام وصول، رمز یک‌بارمصرف لازم است؛ دوباره بزنید و رمز را وارد کنید.', proof_incomplete: 'روش، تحویل‌گیرنده و تاریخ تحویل را کامل کنید؛ تاریخ نمی‌تواند در آینده باشد.',
  slogan_invalid: 'متن شعار (۲ تا ۱۲۰ نویسه) و تاریخ آغاز و پایان را کامل کنید؛ پایان نباید پیش از آغاز باشد.',
  term_invalid: 'واژه باید بین ۲ تا ۱۲۰ نویسه باشد و حداکثر ۱۲ شکل نادرست داشته باشد.', term_taken: 'این واژه یا یکی از شکل‌های آن قبلاً در واژه‌نامه ثبت شده است.',
  not_allowed: 'برای این کار در مکاتبات این پروژه مجوز ندارید.', signer_only: 'فقط امضاکنندهٔ مجاز همین نامه می‌تواند آن را امضا و صادر کند. امضاکنندگان در «مکاتبات ← تنظیمات» تعیین می‌شوند.', signer_not_allowed: 'این شخص برای این پروژه امضاکنندهٔ مجاز نیست.',
  letter_incomplete: 'نامه کامل نیست.', letter_locked: 'این نامه در وضعیت فعلی قابل تغییر نیست.', reason_required: 'نوشتن علت یا نتیجه لازم است.', already_registered: 'نامه‌ای با همین شماره از این فرستنده قبلاً ثبت شده است.',
  person_not_in_project: 'این شخص عضو این پروژه نیست. او را در «داده‌های پایه» به تیم پروژه اضافه کنید یا از فهرست بردارید.', admin_only: 'تعیین امضاکننده، مدیر مکاتبات، دسترسی محرمانه و «همهٔ پروژه‌ها» فقط با مدیر سامانه است.', pattern_invalid: 'الگوی شماره باید {year} و {dir} و {seq} داشته باشد و نشان صادره و وارده یکی نباشد.',
  file_invalid: 'فایل پیوست معتبر نیست؛ آن را دوباره بارگذاری کنید.',
  letter_unknown: 'نامهٔ صادرشده‌ای با این شماره در مکاتبات این پروژه پیدا نشد.', thread_invalid: 'نامهٔ مرتبط باید از همین پروژه و صادر یا ثبت‌شده باشد.', number_first: 'شمارهٔ نامه از مکاتبات گرفته نشد؛ صفحه را تازه کنید و دوباره صادر کنید.', letter_issued: 'این نامه قبلاً صادر شده است.', not_found: 'نامه پیدا نشد یا به آن دسترسی ندارید.',
}
export const isCorError = (m: string): boolean => /\b(signer_only|letter_unknown|number_first|letter_issued|letter_locked|file_invalid)\b/.test(m)
export const explainCor = (m: string): string => { const k = Object.keys(MSG).find((x) => new RegExp(`\\b${x}\\b`).test(m)); return k ? MSG[k] : friendlyErrorMessage({ message: m } as never) }
const fail = (what: string, e: { message: string; details?: string | null } | null): boolean => { if (!e) return false; useSystemStore.getState().setStorageError(`${what}: ${/person_not_in_project/.test(e.message) && e.details ? `«${e.details}» عضو این پروژه نیست. از «گیرنده در سامانه» بردارید یا در «داده‌های پایه» به تیم پروژه اضافه کنید.` : explainCor(e.message)}`); return true }

type Row = Record<string, unknown>
const s = (v: unknown) => (typeof v === 'string' ? v : ''), n = (v: unknown) => (typeof v === 'string' && v ? v : null)
const LIGHT = 'id,project_id,dir,status,no,letter_date,to_honor,to_name,to_title,to_org,from_name,from_title,from_org,subject,signer_id,secret,urgent,reply_by,reply_to,follows,their_no,their_date,cover_no,cover_date,file_bucket,file_path,source_module,source_id,about,return_note,void_reason,created_by,created_at,issued_at'
const letterOf = (r: Row): CorLetter => ({
  id: s(r.id), projectId: s(r.project_id) || GENERAL, dir: r.dir as CorLetter['dir'], status: r.status as CorLetter['status'], no: s(r.no), letterDate: n(r.letter_date), toHonor: s(r.to_honor), toName: s(r.to_name), toTitle: s(r.to_title), toOrg: s(r.to_org),
  fromName: s(r.from_name), fromTitle: s(r.from_title), fromOrg: s(r.from_org), subject: s(r.subject), signerId: n(r.signer_id), secret: r.secret === true, urgent: r.urgent === true, replyBy: n(r.reply_by), replyTo: n(r.reply_to), follows: n(r.follows),
  theirNo: s(r.their_no), theirDate: n(r.their_date), coverNo: s(r.cover_no), coverDate: n(r.cover_date), fileBucket: s(r.file_bucket) || 'cor-docs', filePath: n(r.file_path), sourceModule: n(r.source_module), sourceId: n(r.source_id), about: n(r.about), returnNote: s(r.return_note), voidReason: s(r.void_reason), createdBy: n(r.created_by), createdAt: s(r.created_at), issuedAt: n(r.issued_at),
})
export interface Opened { text: LetterText; referrals: CorReferral[]; events: CorEvent[]; /** null on a server that does not keep them */ receipts: Receipt[] | null }
export interface Numbered { no: string; letterDate: string; code: string; check: string; fromName: string; fromTitle: string }
const numbered = (r: Row): Numbered => ({ no: s(r.no), letterDate: s(r.letter_date), code: s(r.code), check: s(r.check), fromName: s(r.from_name), fromTitle: s(r.from_title) })

interface State {
  projectId: string | null; loaded: boolean; loading: boolean; error: string | null
  letters: CorLetter[]; people: CorPerson[]; templates: CorTemplate[]; settings: CorSettings
  /** everyone of the system by name: for the signers, the referrals and the history */
  names: Map<string, { name: string; title: string }>
  /** what waits for the signed-in person, whatever project it is in */
  work: WorkItem[]; member: boolean; workAt: number
  /** the letters this person has opened; null when the server does not keep it */
  reads: Set<string> | null
  markRead: (ids: string[], read: boolean) => Promise<void>
  load: (projectId: string) => Promise<void>
  refreshWork: (force?: boolean) => Promise<void>
  open: (id: string) => Promise<Opened | null>
  can: (projectId: string, what: 'view' | 'write' | 'sign' | 'manage' | 'secret') => boolean
  save: (projectId: string, id: string | null, l: LetterDraft) => Promise<string | null>
  step: (id: string, step: 'send' | 'return' | 'register' | 'void' | 'nofollow' | 'delete', note?: string) => Promise<boolean>
  signBegin: (id: string) => Promise<Numbered | null>
  signFinish: (id: string, path: string, sha: string, layout: Layout) => Promise<boolean>
  /** the number of a letter that another module writes and issues */
  sourceNumber: (module: 'mtl_letter' | 'mtl_inquiry' | 'bd_letter' | 'dd_letter', id: string) => Promise<Numbered | null>
  setCover: (id: string, no: string, date: string | null) => Promise<boolean>
  refer: (id: string, users: string[], purpose: RefPurpose, note: string, due: string | null) => Promise<boolean>
  referStep: (refId: string, step: 'seen' | 'done', answer?: string) => Promise<boolean>
  savePerson: (projectId: string | null, userId: string, p: Omit<CorPerson, 'id' | 'projectId' | 'userId'>) => Promise<boolean>
  removePerson: (id: string) => Promise<boolean>
  saveTemplate: (t: Omit<CorTemplate, 'id'> & { id: string | null }) => Promise<string | null>
  removeTemplate: (id: string) => Promise<boolean>
  /** the company's own words; null on a server that does not keep them yet */
  terms: Term[] | null
  saveTerm: (x: Term) => Promise<boolean>
  removeTerm: (id: string) => Promise<boolean>
  /** the projects whose letters stay closed to the signed-in person until he signs the agreement (correspondence/013) */
  due: Due[]
  readDue: (again?: boolean) => Promise<void>
  /** lines for a week or an occasion; null on a server that does not keep them yet */
  slogans: Slogan[] | null
  saveSlogan: (x: Slogan) => Promise<boolean>
  removeSlogan: (id: string) => Promise<boolean>
  saveSettings: (x: CorSettings) => Promise<boolean>
  upload: (projectId: string, file: File) => Promise<string | null>
  deliver: (id: string, users: string[], due: string | null, note: string) => Promise<boolean>
  ack: (id: string, note: string) => Promise<boolean>
  proof: (id: string, p: Record<string, string>) => Promise<boolean>
  openFile: (bucket: string, path: string, letterId?: string) => Promise<void>
}

/** the letters of every project the person may read, from the home page */
export const ALL = '*'
const PAGE = 1000
export const useCorStore = create<State>()((set, get) => {
  /** runs a function of the database; true when it went through, with the lists read again */
  const call = async (what: string, fn: string, args: Row): Promise<{ ok: boolean; data: unknown }> => {
    const { data, error } = await supabase.rpc(fn, args)
    if (fail(what, error)) return { ok: false, data: null }
    const pid = get().projectId
    await Promise.all([pid ? get().load(pid) : null, get().refreshWork(true)])
    return { ok: true, data }
  }
  return {
    projectId: null, loaded: false, loading: false, error: null, letters: [], people: [], templates: [], settings: { pattern: '{year}/{dir}/{seq}', digits: 4, outMark: 'خ', inMark: 'و' }, names: new Map(), work: [], member: false, workAt: 0, reads: null, terms: null, slogans: null, due: [],

    load: async (projectId) => {
      const was = get(), other = was.projectId !== projectId
      // from the folders into one of them: its letters are already here, so the page does not go blank while they are read again
      const here = other && was.projectId === ALL && was.loaded ? was.letters.filter((l) => l.projectId === projectId) : null
      set({ projectId, loading: true, error: null, ...(here ? { letters: here } : other ? { letters: [], loaded: false } : {}) })
      const letters = async () => { const out: Row[] = []; for (let i = 0; ; i += PAGE) { const r = await (projectId === GENERAL ? supabase.from('cor_letters').select(LIGHT).is('project_id', null) : supabase.from('cor_letters').select(LIGHT).match(projectId === ALL ? {} : { project_id: projectId })).order('created_at', { ascending: false }).order('id').range(i, i + PAGE - 1); if (r.error) return r; out.push(...((r.data ?? []) as Row[])); if ((r.data ?? []).length < PAGE) return { data: out, error: null } } }
      const reads = async () => { const out = new Set<string>(); for (let i = 0; ; i += PAGE) { const r = await supabase.from('cor_reads').select('letter_id').order('letter_id').range(i, i + PAGE - 1); if (r.error) return null; for (const x of r.data ?? []) out.add(s(x.letter_id)); if ((r.data ?? []).length < PAGE) return out } }
      const [l, p, t, c, u, seen, w, sl] = await Promise.all([letters(), supabase.from('cor_people').select('*'), supabase.from('cor_templates').select('*').order('name'), supabase.from('cor_settings').select('*').maybeSingle(), get().names.size ? null : supabase.from('profiles').select('id,full_name,position_title'), reads(), supabase.from('cor_terms').select('id,term,wrong,en').order('term'), supabase.from('cor_slogans').select('id,text,from_date,to_date').order('from_date', { ascending: false })])
      if (get().projectId !== projectId) return
      const e = l.error ?? p.error ?? t.error ?? c.error
      if (e) { set({ loading: false, loaded: true, error: explainCor(e.message) }); return }
      set({
        loading: false, loaded: true, reads: seen, terms: w.error ? null : (w.data ?? []) as Term[], slogans: sl.error ? null : ((sl.data ?? []) as Row[]).map((r) => ({ id: s(r.id), text: s(r.text), from: s(r.from_date), to: s(r.to_date) })), letters: ((l.data ?? []) as Row[]).map(letterOf),
        people: ((p.data ?? []) as Row[]).map((r) => ({ id: s(r.id), projectId: n(r.project_id), userId: s(r.user_id), canWrite: r.can_write === true, canSign: r.can_sign === true, canManage: r.can_manage === true, seesSecret: r.sees_secret === true, signTitle: s(r.sign_title), needsAccord: typeof r.needs_accord === 'boolean' ? r.needs_accord : null })),
        templates: ((t.data ?? []) as Row[]).map((r) => { const x = (r.preset ?? {}) as Row; return { id: s(r.id), name: s(r.name), isDefault: r.is_default === true, layout: toLayout(r.layout), preset: { subject: s(x.subject), body: s(x.body), cc: s(x.cc) } } }),
        ...(c.data ? { settings: { pattern: s((c.data as Row).pattern), digits: Number((c.data as Row).digits) || 4, outMark: s((c.data as Row).out_mark), inMark: s((c.data as Row).in_mark) } } : {}),
        ...(u?.data ? { names: new Map((u.data as Row[]).map((r) => [s(r.id), { name: s(r.full_name) || 'بدون نام', title: s(r.position_title) }])) } : {}),
      })
    },
    markRead: async (all, read) => {
      const was = get().reads, ids = all.filter((id) => was?.has(id) !== read)
      if (!was || !ids.length) return
      const next = new Set(was); for (const id of ids) if (read) next.add(id); else next.delete(id)
      set({ reads: next })
      const { error } = await supabase.rpc('cor_read_set', { p_ids: ids, p_read: read })
      if (error) set({ reads: was })
    },
    readDue: async (again = false) => { const { data, error } = await supabase.rpc('cor_accord_due', { p_again: again }); if (!error) set({ due: (data ?? []) as Due[] }) },
    refreshWork: async (force) => {
      if (!force && Date.now() - get().workAt < 60_000) return
      set({ workAt: Date.now() })
      const { data, error } = await supabase.rpc('cor_my_work')
      // a server that has no letters yet simply has none waiting
      if (error || !data) return
      const d = data as { member?: boolean; items?: Row[] }
      set({ member: d.member === true, work: (d.items ?? []).map((r) => ({ kind: r.kind as WorkItem['kind'], letterId: s(r.letter_id), refId: n(r.ref_id), due: n(r.due), since: s(r.since), note: s(r.note), by: s(r.by), no: s(r.no), subject: s(r.subject), urgent: r.urgent === true, secret: r.secret === true, dir: r.dir as WorkItem['dir'], projectId: s(r.project_id) || GENERAL, project: s(r.project) || 'دفتر / عمومی', party: s(r.party) })) })
    },
    open: async (id) => {
      // the server hands out the text and writes down who opened it; one that does not keep that yet is read as before
      const got = await supabase.rpc('cor_open', { p_id: id }), old = !!got.error && /PGRST202|cor_open/.test(`${got.error.code} ${got.error.message}`)
      const l = old ? await supabase.from('cor_letters').select('cc,body,attach_note,attachments,template_id,code,check_code,layout').eq('id', id).maybeSingle() : got
      const [k, r, e] = await Promise.all([old ? null : supabase.from('cor_receipts').select('*').eq('letter_id', id).order('id'), supabase.from('cor_referrals').select('*').eq('letter_id', id).order('created_at'), supabase.from('cor_events').select('*').eq('letter_id', id).order('id')])
      if (fail('باز کردن نامه', l.error ?? r.error ?? e.error)) return null
      if (!l.data) { fail('باز کردن نامه', { message: 'not_found' }); return null }
      const x = l.data as Row
      return {
        text: { cc: s(x.cc), ccList: toCcRows(x.cc_list), body: s(x.body), attachNote: s(x.attach_note), attachments: Array.isArray(x.attachments) ? (x.attachments as LetterText['attachments']) : [], templateId: n(x.template_id), code: s(x.code), checkCode: s(x.check_code), layout: x.layout ? toLayout(x.layout) : null, toUsers: Array.isArray(x.to_users) ? (x.to_users as string[]) : [], look: toLook(x.look) },
        receipts: k && !k.error ? ((k.data ?? []) as Row[]).map((q) => ({ id: Number(q.id), kind: q.kind as Receipt['kind'], userId: n(q.user_id), name: s(q.name), title: s(q.title), at: s(q.at), eventId: Number(q.event_id), detail: (q.detail ?? {}) as Receipt['detail'] })) : null,
        referrals: ((r.data ?? []) as Row[]).map((q) => ({ id: s(q.id), letterId: s(q.letter_id), fromUser: n(q.from_user), toUser: s(q.to_user), purpose: q.purpose as RefPurpose, note: s(q.note), due: n(q.due), seenAt: n(q.seen_at), doneAt: n(q.done_at), answer: s(q.answer), formal: q.formal === true, createdAt: s(q.created_at) })),
        events: ((e.data ?? []) as Row[]).map((q) => ({ id: Number(q.id), at: s(q.at), byUser: n(q.by_user), step: s(q.step), note: s(q.note) })),
      }
    },
    can: (projectId, what) => {
      const me = useAuthStore.getState().profile
      if (!me) return false
      if (me.isAdmin && (what === 'view' || what === 'write' || what === 'manage')) return true
      if (get().due.some((d) => d.project_id === projectId)) return false
      return get().people.some((p) => p.userId === me.id && (p.projectId === null || p.projectId === projectId) && (what === 'view' || (what === 'write' ? p.canWrite || p.canSign || p.canManage : what === 'sign' ? p.canSign : what === 'manage' ? p.canManage : p.seesSecret)))
    },
    save: async (projectId, id, l) => {
      const r = await call('ذخیرهٔ نامه', 'cor_save', { p_id: id, p: { project_id: projectId === GENERAL ? null : projectId, dir: l.dir, letter_date: l.letterDate, to_honor: l.toHonor, to_name: l.toName, to_title: l.toTitle, to_org: l.toOrg, from_name: l.fromName, from_title: l.fromTitle, from_org: l.fromOrg, cc: l.cc, cc_list: l.ccList ?? [], subject: l.subject, body: l.body, attach_note: l.attachNote, attachments: l.attachments, template_id: l.templateId, signer_id: l.signerId, secret: l.secret, urgent: l.urgent, reply_by: l.replyBy, reply_to: l.replyTo, follows: l.follows, to_users: l.toUsers ?? [], look: l.look ?? {}, their_no: l.theirNo, their_date: l.theirDate, file_path: l.filePath } })
      return r.ok ? String(r.data) : null
    },
    step: async (id, step, note = '') => (await call('نامه', 'cor_step', { p_id: id, p_step: step, p_note: note })).ok,
    signBegin: async (id) => { const { data, error } = await supabase.rpc('cor_sign_begin', { p_id: id }); return fail('امضای نامه', error) ? null : numbered(data as Row) },
    signFinish: async (id, path, sha, layout) => (await call('صدور نامه', 'cor_sign_finish', { p_id: id, p_file: path, p_sha: sha, p_layout: layout })).ok,
    sourceNumber: async (module, id) => { const { data, error } = await supabase.rpc('cor_source_number', { p_module: module, p_source: id }); return fail('شمارهٔ نامه', error) ? null : numbered(data as Row) },
    setCover: async (id, no, date) => (await call('نامهٔ پوششی', 'cor_cover', { p_id: id, p_no: no, p_date: date })).ok,
    deliver: async (id, users, due, note) => (await call('ابلاغ نامه', 'cor_deliver', { p_id: id, p_users: users, p_due: due, p_note: note })).ok,
    ack: async (id, note) => (await call('اعلام وصول', 'cor_ack', { p_id: id, p_note: note })).ok,
    proof: async (id, p) => (await call('تحویل بیرونی', 'cor_proof', { p_id: id, p })).ok,
    refer: async (id, users, purpose, note, due) => (await call('ارجاع', 'cor_refer', { p_id: id, p_users: users, p_purpose: purpose, p_note: note, p_due: due })).ok,
    referStep: async (refId, step, answer = '') => (await call('ارجاع', 'cor_refer_step', { p_id: refId, p_step: step, p_answer: answer })).ok,
    savePerson: async (projectId, userId, p) => (await call('دسترسی مکاتبات', 'cor_person_save', { p_project: projectId, p_user: userId, p: { can_write: p.canWrite, can_sign: p.canSign, can_manage: p.canManage, sees_secret: p.seesSecret, sign_title: p.signTitle, needs_accord: p.needsAccord } })).ok,
    removePerson: async (id) => (await call('دسترسی مکاتبات', 'cor_person_remove', { p_id: id })).ok,
    saveTemplate: async (t) => { const r = await call('الگوی نامه', 'cor_template_save', { p_id: t.id, p: { name: t.name, is_default: t.isDefault, layout: t.layout, preset: t.preset } }); return r.ok ? String(r.data) : null },
    removeTemplate: async (id) => (await call('الگوی نامه', 'cor_template_remove', { p_id: id })).ok,
    saveTerm: async (x) => (await call('واژه‌نامه', 'cor_term_save', { p_id: x.id || null, p: { term: x.term, wrong: x.wrong, en: x.en } })).ok,
    removeTerm: async (id) => (await call('واژه‌نامه', 'cor_term_remove', { p_id: id })).ok,
    saveSlogan: async (x) => (await call('شعار مناسبت', 'cor_slogan_save', { p_id: x.id || null, p_text: x.text, p_from: x.from, p_to: x.to })).ok,
    removeSlogan: async (id) => (await call('شعار مناسبت', 'cor_slogan_remove', { p_id: id })).ok,
    saveSettings: async (x) => (await call('الگوی شماره', 'cor_settings_save', { p: { pattern: x.pattern, digits: x.digits, out_mark: x.outMark, in_mark: x.inMark } })).ok,
    upload: async (projectId, file) => {
      const me = useAuthStore.getState().profile?.id
      if (file.size > 25 * 1024 * 1024) { fail('بارگذاری فایل', { message: 'حجم فایل بیش از ۲۵ مگابایت است.' }); return null }
      const path = `${projectId === GENERAL ? NO_PROJECT : projectId}/${me}/${crypto.randomUUID()}.${(/\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1] ?? 'bin').toLowerCase()}`
      const { error } = await supabase.storage.from('cor-docs').upload(path, file, { contentType: file.type || 'application/octet-stream' })
      return fail('بارگذاری فایل', error) ? null : path
    },
    openFile: async (bucket, path, letterId) => {
      const tab = openOnClick('در حال باز کردن فایل…')
      if (letterId) await supabase.rpc('cor_file_opened', { p_id: letterId, p_path: path })
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 600)
      if (error || !data) { tab.cancel(); useSystemStore.getState().setStorageError(/not.?found/i.test(error?.message ?? '') ? 'فایل باز نشد؛ فایل پیدا نشد یا به آن دسترسی ندارید.' : `فایل باز نشد: ${error?.message ?? ''}`); return }
      if (!tab.go(data.signedUrl)) useSystemStore.getState().setStorageError('مرورگر پنجرهٔ فایل را بست؛ باز شدن پنجره (Pop-up) را برای این سایت مجاز کنید.')
    },
  }
})
