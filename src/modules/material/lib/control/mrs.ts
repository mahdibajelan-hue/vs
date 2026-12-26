import type { WarehouseLine } from '../../types'

/** The four signatures of an MRS; who may give each is answered by mtl_mrs_signers in the database (team position, or the storekeeper role). */
export type MrsRole = 'site_head' | 'supervisor' | 'supervision_head' | 'storekeeper'
/** in the order they sign (mtl_mrs_sign checks the same): who keeps the goods, the contractor, then the supervision */
export const MRS_ROLES: MrsRole[] = ['storekeeper', 'site_head', 'supervisor', 'supervision_head']
export const MRS_ROLE_LABEL_FA: Record<MrsRole, string> = { site_head: 'سرپرست کارگاه', supervisor: 'ناظر تخصصی', supervision_head: 'سرپرست نظارت', storekeeper: 'انباردار' }
export interface MrsSigner { role: MrsRole; userId: string; name: string }
export interface MrsSignature { receiptId: string; role: MrsRole; userId: string; userName: string; signedAt: string; image: string | null }

export type MrsState = 'inspecting' | 'nothing' | 'ready' | 'signing' | 'signed'
export const MRS_STATE_LABEL_FA: Record<MrsState, string> = { inspecting: 'منتظر پایان بازرسی', nothing: 'بدون کالای سالم', ready: 'آمادهٔ امضا', signing: 'در حال امضا', signed: 'امضاشده؛ قابل پرداخت' }
export const soundLine = (l: Pick<WarehouseLine, 'condition' | 'inspectionStatus'>) => l.condition === 'ok' && l.inspectionStatus === 'accepted'
export function mrsState(lines: Pick<WarehouseLine, 'condition' | 'inspectionStatus'>[], mrsDate: string | null, signatures: number): MrsState {
  if (mrsDate) return 'signed'
  if (lines.some((l) => l.condition === 'ok' && (l.inspectionStatus === 'pending' || l.inspectionStatus === 'quarantine'))) return 'inspecting'
  if (!lines.some(soundLine)) return 'nothing'
  return signatures > 0 ? 'signing' : 'ready'
}
/** the signature this person can give now: the next one in the order, when it is theirs ; one person signs a receipt once, whatever positions they hold */
export function mrsTurn(signatures: Pick<MrsSignature, 'role' | 'userId'>[], uid: string | null, signers: Pick<MrsSigner, 'role' | 'userId'>[]): MrsRole | null {
  if (!uid || signatures.some((s) => s.userId === uid)) return null
  const next = MRS_ROLES.find((r) => !signatures.some((s) => s.role === r))
  return next && signers.some((p) => p.role === next && p.userId === uid) ? next : null
}
