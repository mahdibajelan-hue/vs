import type { ReactNode } from 'react'
import type { RplProfile, RplRoute, RplVersion } from '../store/useRplStore'
import { formatJalali } from '../../../lib/jalali'

export const latestOf = (versions: RplVersion[], routeId: string): RplVersion | null =>
  versions.filter((v) => v.route_id === routeId).sort((a, b) => b.version - a.version)[0] ?? null
export const versionsOf = (versions: RplVersion[], routeId: string) => versions.filter((v) => v.route_id === routeId).sort((a, b) => b.version - a.version)
export const routesOf = (routes: RplRoute[], projectId: string) => routes.filter((r) => r.project_id === projectId)
export const profileOf = (profiles: RplProfile[], versionId: string) => profiles.filter((p) => p.version_id === versionId).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
export const jd = (iso: string | null | undefined) => (iso ? formatJalali(iso.slice(0, 10)).replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)]) : '—')

export function Field({ label, children, hint, wide }: { label: string; children: ReactNode; hint?: string; wide?: boolean }) {
  return (
    <label className={`rpl-field ${wide ? 'is-wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

export function Empty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <div className="rpl-empty"><b>{title}</b>{text && <p>{text}</p>}{children}</div>
}

export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'route'
