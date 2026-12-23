/** The signature turns of a basic design statement (supabase/execution/080). */
export interface SignStep { seq: number; title: string; position_key: string | null; named: string | null; user_id: string | null; name: string; people: number; level: number | null; authority: boolean }
export interface SignFlow { own: boolean; admin: boolean; steps: SignStep[] }
export interface SignerRow { seq: number; title: string; user_id: string; name: string; state: 'pending' | 'signed' | 'rejected' | 'skipped'; at: string | null; auth: string | null; seal: string | null; note: string | null; image?: string | null }
export interface BdSigns { statementId: string; code: string; status: string; sha256: string; versionId: string | null; version: number; check: string; myTurn: boolean; /** the turn is another person's; the viewer may sign in his place */ proxy: boolean; signers: SignerRow[] }

/** what keeps the person of a turn from signing */
export function flowProblems(x: SignStep): string[] {
  if (!x.user_id) return [x.people > 1 ? 'چند نفر این سمت را در پروژه دارند؛ یکی را تعیین کنید' : 'کسی در این پروژه این سمت را ندارد؛ شخص را تعیین کنید']
  return [...((x.level ?? 0) < 3 ? ['احراز هویت سطح ۳ کامل نیست'] : []), ...(x.authority ? [] : ['اختیار امضای مالی این پروژه را ندارد'])]
}
/** may the statement be printed as a signed paper? only when every turn is signed and the version is closed */
export const fullySigned = (g?: BdSigns | null) => !!g && g.status === 'signed' && g.signers.length > 0 && g.signers.every((x) => x.state === 'signed')
