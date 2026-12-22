import { Briefcase, Hand } from 'lucide-react'

/**
 * Module roles have two sources since usermgmt 006–009:
 *   team    — follows the person's position in the project team (changes with it; cannot be deleted on a module page)
 *   manual  — given by hand on a module page or in the person file (kept as an exception)
 * Every module roles page shows the same marks and the same note, so the one rule reads the same everywhere.
 */
export type RoleSourceKind = 'team' | 'manual' | null | undefined

export function RoleSourceMark({ source }: { source: RoleSourceKind }) {
  const team = source === 'team'
  return (
    <span
      title={team ? 'از سمت فرد در تیم پروژه؛ با تغییر سمت عوض می‌شود' : 'دستی؛ استثنا بر سمت فرد'}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 999, fontSize: 10.5, fontWeight: 700, lineHeight: 1.8, whiteSpace: 'nowrap',
        color: team ? '#0f766e' : '#7c3aed',
        background: team ? 'color-mix(in srgb, #14b8a6 14%, transparent)' : 'color-mix(in srgb, #8b5cf6 14%, transparent)',
        border: `1px solid ${team ? 'color-mix(in srgb, #14b8a6 35%, transparent)' : 'color-mix(in srgb, #8b5cf6 35%, transparent)'}`,
      }}
    >
      {team ? <Briefcase size={10} aria-hidden /> : <Hand size={10} aria-hidden />}
      {team ? 'از سمت' : 'دستی'}
    </span>
  )
}

/** the note above every module roles list */
export function PositionRolesNote() {
  return (
    <p style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.9, border: '1px solid color-mix(in srgb, #14b8a6 30%, transparent)', background: 'color-mix(in srgb, #14b8a6 8%, transparent)' }}>
      نقش افراد در این ماژول خودکار از <b>سمت آن‌ها در تیم پروژه</b> می‌آید (برچسب «از سمت»). برای تغییر یا برداشتن این نقش‌ها، سمت فرد را در
      «مدیریت کاربران ← افراد ← پروندهٔ فرد ← سمت‌ها در پروژه‌ها» عوض کنید. نقشی که اینجا بدهید یا تغییر دهید «دستی» است و در پروندهٔ فرد به‌عنوان استثنا دیده می‌شود.
    </p>
  )
}

/** a readable message for the database refusals of a module roles page */
export function roleWriteError(message: string | undefined | null, fallback: string): string {
  if (message?.includes('team_role_from_position')) return 'این نقش از سمت فرد می‌آید و اینجا حذف نمی‌شود؛ سمت را در پروندهٔ فرد تغییر دهید.'
  return fallback
}
