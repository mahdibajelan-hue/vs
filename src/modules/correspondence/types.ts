export type LetterDir = 'out' | 'in'
export type LetterStatus = 'draft' | 'to_sign' | 'issued' | 'registered' | 'void'
export type RefPurpose = 'action' | 'reply' | 'info'
export interface CorFile { path: string; name: string }

export interface CorLetter {
  id: string; projectId: string; dir: LetterDir; status: LetterStatus
  no: string; letterDate: string | null
  toHonor: string; toName: string; toTitle: string; toOrg: string
  fromName: string; fromTitle: string; fromOrg: string
  subject: string; signerId: string | null; secret: boolean; urgent: boolean
  replyBy: string | null; replyTo: string | null; follows: string | null
  theirNo: string; theirDate: string | null; coverNo: string; coverDate: string | null
  fileBucket: string; filePath: string | null; sourceModule: string | null; sourceId: string | null
  /** what a letter written here is about (the invitation of a meeting: «ofc_meeting») */
  about: string | null
  returnNote: string; voidReason: string; createdBy: string | null; createdAt: string; issuedAt: string | null
}
/** what only an opened letter needs */
/** one copy of a letter; `user`: he has an account here and gets it in his inbox, null: only on the paper */
export interface CcRow { user: string | null; honor: string; name: string; title: string; note: string; /** whether his name is printed under the letter; only somebody with an account can be left off it */ shown: boolean }
export interface LetterText { /** the copies as they are printed, a line for each */ cc: string; ccList?: CcRow[]; body: string; attachNote: string; attachments: CorFile[]; templateId: string | null; code: string; checkCode: string; layout: Layout | null; /** the addressees who have an account here */ toUsers?: string[]; look?: Look }
export type LetterDraft = Pick<CorLetter, 'dir' | 'letterDate' | 'toHonor' | 'toName' | 'toTitle' | 'toOrg' | 'fromName' | 'fromTitle' | 'fromOrg' | 'subject' | 'signerId' | 'secret' | 'urgent' | 'replyBy' | 'replyTo' | 'follows' | 'theirNo' | 'theirDate' | 'filePath'> & Pick<LetterText, 'cc' | 'ccList' | 'body' | 'attachNote' | 'attachments' | 'templateId' | 'toUsers' | 'look'>

/** one entry of the record of a letter's delivery: written by the server, never changed */
export interface Receipt { id: number; kind: 'issued' | 'registered' | 'delivered' | 'opened' | 'file' | 'ack' | 'proof' | 'answer' | 'out_sent' | 'out_open' | 'out_ack'; userId: string | null; name: string; title: string; at: string; eventId: number; detail: { formal?: boolean; due?: string; method?: string; note?: string; name?: string; way?: string; to?: string; no?: string; on?: string; file?: string; text?: string; send?: string; at_address?: string; by_name?: string } }
export interface CorReferral { formal?: boolean;  id: string; letterId: string; fromUser: string | null; toUser: string; purpose: RefPurpose; note: string; due: string | null; seenAt: string | null; doneAt: string | null; answer: string; createdAt: string }
export interface CorEvent { id: number; at: string; byUser: string | null; step: string; note: string }
export interface CorPerson { id: string; projectId: string | null; userId: string; canWrite: boolean; canSign: boolean; canManage: boolean; seesSecret: boolean; signTitle: string; /** has to sign the agreement first; null: by his position */ needsAccord: boolean | null }
export interface CorSettings { pattern: string; digits: number; outMark: string; inMark: string }

/** the look of a letter's paper */
export interface Layout {
  /** «iran» and «industrial»: the company's own drawn letterheads over the whole sheet; the name, the logo and the labels are in the picture */
  style: 'modern' | 'classic' | 'iran' | 'industrial'
  /** the letters the company's name is written with on a drawn letterhead */ nameFont: 'titr' | 'sahel' | 'vazir' | 'kufi'
  company: string; unit: string; address: string; logo: string
  accent: string; basmala: string; opening: string; closing: string
  band: boolean; bandText: string; qr: boolean; fontSize: number; /** the sizes of the recipient, the subject and the project's name under it */ toSize: number; subjectSize: number; projectSize: number; /** the height of a line, in sizes of the text */ lead: number
}
/** what the writer of one letter changed in the look of its template */
export interface Look { fontSize?: number; toSize?: number; subjectSize?: number; projectSize?: number; lead?: number; /** the line at the top; empty: none */ top?: string }
/** a line for a week or an occasion */
export interface Slogan { id: string; text: string; from: string; to: string }
export interface CorTemplate { id: string; name: string; isDefault: boolean; layout: Layout; preset: { subject: string; body: string; cc: string } }

export interface WorkItem { kind: 'accord' | 'accord_in' | 'sign' | 'returned' | RefPurpose | 'overdue'; letterId: string; refId: string | null; due: string | null; since: string; note: string; by: string; no: string; subject: string; urgent: boolean; secret: boolean; dir: LetterDir; projectId: string; project: string; party: string }
