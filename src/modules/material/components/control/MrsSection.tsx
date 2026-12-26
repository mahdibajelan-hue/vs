import { usePaperParties } from '../../../../lib/paperParties'
import { useCallback, useEffect, useState } from 'react'
import { ClipboardSignature, Printer } from 'lucide-react'
import { supabase } from '../../../../lib/supabaseClient'
import { useAuthStore } from '../../../../store/useAuthStore'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { LightCorner, lightHtml } from '../../../../components/common/DocMark'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { Chip, DataTable, Section, fmtD } from '../../../finance/components/fn'
import { mrsHtml, printPaper } from '../../lib/control/storePapers'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { MRS_ROLES, MRS_ROLE_LABEL_FA, MRS_STATE_LABEL_FA, mrsState, mrsTurn, soundLine, type MrsRole, type MrsSignature, type MrsSigner, type MrsState } from '../../lib/control/mrs'
import { INSPECTION_STATUS_LABEL_FA, type Material, type WarehouseLine, type WarehouseReceipt } from '../../types'
import { fa } from './common'

const TONE: Record<MrsState, 'good' | 'warn' | 'bad' | 'neutral'> = { inspecting: 'neutral', nothing: 'bad', ready: 'warn', signing: 'warn', signed: 'good' }
const COND_FA = { ok: 'سالم', damaged: 'آسیب‌دیده', shortage: 'کسری هنگام رسید' } as const

/** The MRS of every receipt: after the entry inspection four signatures are given, and only then its sound goods become payable in the monthly statement. */
export function MrsSection({ projectId, receipts, lines, byId }: { projectId: string; receipts: WarehouseReceipt[]; lines: WarehouseLine[]; byId: Map<string, Material> }) {
  const uid = useAuthStore((s) => s.profile?.id ?? null)
  const [signs, setSigns] = useState<MrsSignature[]>([])
  const [people, setPeople] = useState<MrsSigner[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(async () => {
    const [{ data, error: e0 }, who] = await Promise.all([
      supabase.from('mtl_mrs_signatures').select('receipt_id, role, user_id, user_name, signed_at, signature_image, mtl_warehouse_receipts!inner(master_project_id)').eq('mtl_warehouse_receipts.master_project_id', projectId),
      supabase.rpc('mtl_mrs_signers', { p_project: projectId }),
    ])
    const e = e0 ?? who.error
    setPeople(e ? null : ((who.data ?? []) as { role: MrsRole; user_id: string; user_name: string }[]).map((x) => ({ role: x.role, userId: x.user_id, name: x.user_name || 'کاربر' })))
    setError(e ? 'امضاهای MRS خوانده نشد. اگر این بخش تازه اضافه شده، مهاجرت 014 پایگاه داده باید اجرا شود.' : '')
    setSigns((data ?? []).map((r) => ({ receiptId: r.receipt_id, role: r.role as MrsRole, userId: r.user_id, userName: r.user_name, signedAt: r.signed_at, image: r.signature_image })))
  }, [projectId])
  useEffect(() => { void load() }, [load])
  const empty = people ? MRS_ROLES.filter((r) => !people.some((p) => p.role === r)) : []
  const rows = receipts.map((r) => {
    const mine = lines.filter((l) => l.receiptId === r.id), sg = signs.filter((s) => s.receiptId === r.id), state = mrsState(mine, r.mrsDate, sg.length)
    return { r, lines: mine, signs: sg, state, turn: !error && (state === 'ready' || state === 'signing') ? mrsTurn(sg, uid, people ?? []) : null }
  }).sort((a, b) => Number(!!b.turn) - Number(!!a.turn))
  const cur = rows.find((x) => x.r.id === open)
  return (
    <Section title="MRS — تأیید ورود کالای سالم" hint="پس از پایان بازرسی ورودی، انباردار، سرپرست کارگاه، ناظر تخصصی و سرپرست نظارت به همین ترتیب MRS را امضا می‌کنند. فقط کالای سالم و پذیرفته‌شدهٔ MRS امضاشده در صورت‌وضعیت قابل پرداخت است." flush>
      {error && <p className="im-helper" role="alert" style={{ margin: 10, color: 'var(--im-coral)' }}>{error}</p>}
      {empty.length > 0 && <p className="im-helper" style={{ margin: 10, color: 'var(--im-amber)' }}>برای {empty.map((r) => MRS_ROLE_LABEL_FA[r]).join('، ')} کاربری در این پروژه تعیین نشده است و MRS کامل نمی‌شود. سمت‌ها در «ساختار و تیم» پروژه و نقش انباردار در تنظیمات همین ماژول تعیین می‌شود.</p>}
      <DataTable rows={rows} rowKey={(x) => x.r.id} onRow={(x) => setOpen(x.r.id)} empty="رسیدی ثبت نشده است." cols={[
        { key: 'n', label: 'رسید', render: (x) => <><span className="strong">{x.r.receiptNumber}</span><span className="sub">{fmtD(x.r.receiptDate)}</span></> },
        { key: 'l', label: 'ردیف سالم', render: (x) => `${fa(x.lines.filter(soundLine).length)} از ${fa(x.lines.length)}` },
        { key: 's', label: 'امضاها', render: (x) => `${fa(x.signs.length)} از ${fa(MRS_ROLES.length)}` },
        { key: 't', label: 'وضعیت', render: (x) => <Chip tone={TONE[x.state]}>{x.turn ? 'نوبت امضای شما' : MRS_STATE_LABEL_FA[x.state]}</Chip> },
        { key: 'd', label: 'قابل پرداخت از', render: (x) => fmtD(x.r.mrsDate) },
      ]} />
      {cur && <MrsSheet projectId={projectId} {...cur} people={people ?? []} byId={byId} onChanged={load} onClose={() => setOpen(null)} />}
    </Section>
  )
}

function MrsSheet({ projectId, r, lines, signs, state, turn, people, byId, onChanged, onClose }: { projectId: string; r: WarehouseReceipt; lines: WarehouseLine[]; signs: MrsSignature[]; state: MrsState; turn: MrsRole | null; people: MrsSigner[]; byId: Map<string, Material>; onChanged: () => Promise<void>; onClose: () => void }) {
  const cs = useMaterialControlStore()
  const uid = useAuthStore((s) => s.profile?.id ?? null)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId))
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<boolean>) => { setBusy(true); try { if (await f()) await onChanged() } finally { setBusy(false) } }
  const ms = useMaterialStore()
  const source = [r.poId && ms.purchaseOrders.find((p) => p.id === r.poId)?.poNumber, r.shipmentId && ms.shipments.find((x) => x.id === r.shipmentId)?.shipmentNumber].filter(Boolean).join(' / ')
  const next = MRS_ROLES.find((x) => !signs.some((s) => s.role === x))
  const parties = usePaperParties(r.masterProjectId)
  const print = () => printPaper(mrsHtml({ r, lines, signs, byId, project: project?.officialName ?? '', parties, source }), r.mrsDate ? lightHtml('mtl_warehouse_receipts', r.id) : undefined)
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 940 }} role="dialog" aria-modal="true" aria-label={`MRS ${r.receiptNumber}`}>
          <div className="im-modal-head"><div><div className="im-modal-title">MRS {r.receiptNumber}</div><p className="im-helper" style={{ margin: 0 }}>{MRS_STATE_LABEL_FA[state]}</p></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
          <div className="mt-doc mt-printable">
            <header className="mt-doc-head">
              <div><small>{project?.officialName ?? ''}</small><h2>رسید و تأیید ورود کالا (MRS)</h2></div>
              <dl><div><dt>شمارهٔ رسید</dt><dd className="fn-code">{r.receiptNumber}</dd></div><div><dt>تاریخ ورود</dt><dd>{fmtD(r.receiptDate)}</dd></div><div><dt>تاریخ تکمیل امضا</dt><dd>{fmtD(r.mrsDate)}</dd></div></dl>
              {r.mrsDate && <LightCorner table="mtl_warehouse_receipts" id={r.id} />}
            </header>
            <div className="mt-doc-info">{source && <div><small>سفارش / محموله</small><b>{source}</b></div>}<div><small>انبار / محوطه</small><b>{r.warehouseLocation || '—'}</b></div></div>
            <table className="mt-doc-tbl">
              <thead><tr><th>ردیف</th><th>کد</th><th>شرح کالا</th><th>واحد</th><th>مقدار</th><th>ذوب / گواهی</th><th>وضعیت کالا</th><th>بازرسی ورودی</th><th>قابل پرداخت</th></tr></thead>
              <tbody>{lines.map((l, i) => { const x = byId.get(l.materialId); return (
                <tr key={l.id}><td>{fa(i + 1)}</td><td className="fn-code">{x?.materialCode || x?.itemUid}</td><td><b>{x?.description ?? '—'}</b></td><td>{x?.unit}</td><td>{fa(l.quantityReceived, 2)}</td><td dir="ltr">{[l.heatNo, l.certNo].filter(Boolean).join(' / ') || '—'}</td><td>{COND_FA[l.condition]}</td><td>{l.condition === 'ok' ? INSPECTION_STATUS_LABEL_FA[l.inspectionStatus] : '—'}</td><td><b>{soundLine(l) ? fa(l.quantityReceived, 2) : '—'}</b></td></tr>) })}</tbody>
            </table>
            {r.notes && <p className="mt-doc-note"><b>توضیح:</b> {r.notes}</p>}
            <div className="mt-sign-row">{MRS_ROLES.map((role) => { const s = signs.find((x) => x.role === role); return (
              <div key={role} className={`mt-sig-box ${s ? 'approved' : 'pending'}`}><small>{MRS_ROLE_LABEL_FA[role]}</small>
                <div className="mt-sig-mark">{s ? (s.image ? <img src={s.image} alt={`امضای ${s.userName}`} /> : <span className="mt-sig-e">{s.userName}</span>) : <span className="mt-sig-p">در انتظار امضا</span>}</div>
                <b>{s ? s.userName : people.filter((p) => p.role === role).map((p) => p.name).join(' یا ') || '—'}</b><em>{s ? new Date(s.signedAt).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' }) : '—'}</em></div>) })}</div>
          </div>
          {state === 'inspecting' && <p className="im-helper no-print">تا همهٔ ردیف‌های سالم «پذیرفته» یا «مردود» نشوند، MRS امضا نمی‌شود.</p>}
          {!turn && next && signs.some((s) => s.userId === uid) && people.some((p) => p.role === next && p.userId === uid) && <p className="im-helper no-print">شما این رسید را پیش‌تر امضا کرده‌اید؛ امضای {MRS_ROLE_LABEL_FA[next]} را باید شخص دیگری بدهد.</p>}
          {!turn && next && (state === 'ready' || state === 'signing') && <p className="im-helper no-print">نوبت امضای {MRS_ROLE_LABEL_FA[next]} است.</p>}
          {turn && <p className="im-helper no-print">با امضا، مقدارهای ستون «قابل پرداخت» را تأیید می‌کنید و رسید قفل می‌شود.</p>}
          <div className="fn-form-foot no-print">
            {signs.length > 0 && cs.can(projectId, '*') && <button className="im-btn im-btn-danger" disabled={busy} onClick={() => { const why = window.prompt('علت بازگشایی MRS را بنویسید. همهٔ امضاها برداشته می‌شود و کالا تا امضای دوباره قابل پرداخت نیست.'); if (why?.trim()) void run(() => cs.mrsReopen(r.id, why.trim())) }}>بازگشایی برای اصلاح</button>}
            <button className="im-btn" style={{ marginInlineStart: 'auto' }} onClick={print}><Printer size={14} /> چاپ MRS</button>
            {turn && <button className="im-btn im-btn-primary" disabled={busy} onClick={() => void run(() => cs.mrsSign(r.id, turn))}><ClipboardSignature size={14} /> {busy ? 'در حال ثبت…' : `امضا به‌عنوان ${MRS_ROLE_LABEL_FA[turn]}`}</button>}
            <button className="im-btn im-btn-ghost" onClick={onClose}>بستن</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
