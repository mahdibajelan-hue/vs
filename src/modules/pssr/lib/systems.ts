import { DEFAULT_SIGN_CHAIN } from '../types'
import { systemStatus, type SignerRow } from './pssrCore'
import type { PssrSummary } from './pssrSummary'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
/** the state of each system from the rows of the tables, by the module's own rules */
export function systemsOf(r: { sys: Row[]; ch: Row[]; me: Row[]; pu: Row[]; sg: Row[]; so: Row[]; pm: Row[]; hydro: Map<string, string[]> }): PssrSummary['systems'] {
  const signers: SignerRow[] = r.sg.length ? r.sg.map((r) => ({ seq: Number(r.seq), roleLabel: r.role_label, personLabel: r.person_label ?? '', signerEmail: r.signer_email ?? '', rule: r.step_rule === 'all' ? 'all' : 'any', manual: !!r.is_manual })) : DEFAULT_SIGN_CHAIN
  return r.sys.map((s) => ({
    id: s.id, code: s.code, name: s.name, kind: s.kind, kmFrom: s.km_from == null ? null : Number(s.km_from), kmTo: s.km_to == null ? null : Number(s.km_to),
    status: systemStatus({
      checks: r.ch.filter((c) => c.system_id === s.id).map((c) => ({ id: c.id, systemId: s.id, category: '', seq: 0, title: c.title, mandatory: !!c.mandatory, status: c.status, evidence: '', fileUrl: null, checkedBy: null, checkedAt: null, area: '', priority: c.priority ?? '', refNo: null, templateItemId: null })),
      meetings: r.me.filter((m) => m.system_id === s.id).map((m) => ({ id: m.id, systemId: s.id, heldOn: '', attendees: '', notes: '', createdBy: null })),
      punches: r.pu.filter((p) => p.system_id === s.id).map((p) => ({ id: p.id, systemId: s.id, meetingId: null, checkId: null, category: p.category, title: p.title, discipline: '', owner: '', dueDate: p.due_date, status: p.status, raisedBy: null, raisedAt: '', closeNote: '', closedBy: null, closedAt: null, verifiedBy: null, verifiedAt: null })),
      signers, summary: s.summary ?? {}, hydro: r.hydro.get(s.id),
      signoffs: r.so.filter((x) => x.system_id === s.id).map((x) => ({ id: '', systemId: s.id, seq: Number(x.seq), roleLabel: '', personLabel: x.person_label ?? '', decision: x.decision, comment: x.comment ?? '', signedBy: x.signed_by, signedAt: x.signed_at, manualSigner: '', manualSignedOn: null, fileUrl: null })),
      permit: (() => { const p = r.pm.find((x) => x.system_id === s.id); return p ? { id: '', systemId: s.id, ptwNo: '', plannedAt: null, checks: p.checks ?? {}, status: p.status, approvedBy: null, approvedAt: null, startedAt: null, completedAt: null, finalPressure: null, notes: '' } : null })(),
    }),
  }))
}
