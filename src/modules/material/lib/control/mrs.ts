import type { WarehouseLine } from '../../types'

/** The three people who sign an MRS, each by their project role (same list as mtl_mrs_sign in the database). */
export type MrsRole = 'storekeeper' | 'inspector' | 'consultant'
export const MRS_ROLES: MrsRole[] = ['storekeeper', 'inspector', 'consultant']
export const MRS_ROLE_LABEL_FA: Record<MrsRole, string> = { storekeeper: 'انباردار', inspector: 'بازرس ورودی', consultant: 'مشاور / نظارت' }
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
/** the signature this person can give now: one of their roles that is still open, and only one per person */
export function mrsTurn(signatures: Pick<MrsSignature, 'role' | 'userId'>[], uid: string | null, roles: string[]): MrsRole | null {
  if (!uid || signatures.some((s) => s.userId === uid)) return null
  return MRS_ROLES.find((r) => roles.includes(r) && !signatures.some((s) => s.role === r)) ?? null
}
