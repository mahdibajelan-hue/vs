import type { Priced } from './engine'
import { GROUP_FA } from './engine'
import { GROUP_COLOR, KindIcon, mNum, pct } from './format'

/**
 * The plan as a chain: what comes out of the ground (wells, platforms, flowlines) flows into processing, then into
 * pumping or compression and the pipelines to the end point; the infrastructure around them sits underneath. Each node
 * shows its share of the direct cost. The flow arrows move only while the chain is being built (and never under
 * reduced motion) — the moving dash says «this flows into that», nothing more.
 */
export function ChainSchematic({ items, selected, onSelect, animated = true }: { items: Priced[]; selected?: string | null; onSelect?: (id: string) => void; animated?: boolean }) {
  const total = items.reduce((a, x) => a + x.usd, 0) || 1
  const stages = (['upstream', 'process', 'transport'] as const).map((g) => ({ g, list: items.filter((x) => x.group === g) }))
  const below = items.filter((x) => x.group === 'infra' || x.group === 'other')
  const Node = ({ x }: { x: Priced }) => (
    <button type="button" className={`mg-node${selected === x.id ? ' is-on' : ''}`} style={{ ['--c' as string]: GROUP_COLOR[x.group] }} onClick={() => onSelect?.(x.id)} title={x.method}>
      <span className="mg-node-ico"><KindIcon kind={x.kind} size={15} /></span>
      <span className="min-w-0 flex-1 text-right">
        <b className="block truncate">{x.name}{x.count > 1 ? ` ×${x.count.toLocaleString('fa-IR')}` : ''}</b>
        <small className="est-mono">{mNum(x.usd)} ⁦M$⁩ · {pct(x.usd / total, 0)}</small>
      </span>
    </button>
  )
  return (
    <div className={`mg-chain${animated ? ' is-animated' : ''}`} aria-label="زنجیرهٔ تأسیسات طرح">
      <div className="mg-stages">
        {stages.map((s, i) => (
          <div key={s.g} className="mg-stage-wrap">
            <section className="mg-stage" style={{ ['--c' as string]: GROUP_COLOR[s.g] }}>
              <header><i />{GROUP_FA[s.g]}</header>
              {s.list.length ? s.list.map((x) => <Node key={x.id} x={x} />) : <p className="mg-empty">—</p>}
            </section>
            {i < 2 && (
              <svg className="mg-arrow" viewBox="0 0 40 12" aria-hidden><path className="mg-flow" d="M38 6 H4" /><path d="M8 1 L2 6 L8 11" fill="none" /></svg>
            )}
          </div>
        ))}
      </div>
      {below.length > 0 && (
        <div className="mg-infra">
          <span className="mg-infra-cap">{GROUP_FA.infra}</span>
          {below.map((x) => <Node key={x.id} x={x} />)}
        </div>
      )}
    </div>
  )
}

export const CHAIN_STYLE = `
  .mg-chain { display: flex; flex-direction: column; gap: .75rem; }
  .mg-stages { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; }
  .mg-stage-wrap { display: flex; align-items: stretch; min-width: 0; }
  .mg-stage { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .4rem; padding: .7rem; border-radius: 14px; background: color-mix(in srgb, var(--c) 6%, var(--est-surface)); border: 1px solid color-mix(in srgb, var(--c) 30%, var(--est-border)); }
  .mg-stage header { display: flex; align-items: center; gap: .4rem; font-size: 11.5px; font-weight: 800; color: var(--c); margin-bottom: .15rem; }
  .mg-stage header i { width: 8px; height: 8px; border-radius: 99px; background: var(--c); }
  .mg-empty { font-size: 12px; color: var(--est-muted); text-align: center; padding: .6rem 0; }
  .mg-arrow { width: 34px; flex-shrink: 0; align-self: center; stroke: var(--est-muted); stroke-width: 1.6; }
  .mg-arrow .mg-flow { stroke-dasharray: 4 4; }
  .mg-chain.is-animated .mg-flow { animation: est-flow 1.6s linear infinite; }
  .mg-node { display: flex; align-items: center; gap: .55rem; width: 100%; padding: .45rem .55rem; border-radius: 10px; background: var(--est-bg); border: 1px solid var(--est-border); color: var(--est-ink); font-size: 12px; text-align: right; transition: border-color .15s ease, transform .14s var(--ease); }
  .mg-node small { display: block; font-size: 10.5px; color: var(--est-muted); }
  .mg-node-ico { width: 28px; height: 28px; flex-shrink: 0; display: grid; place-items: center; border-radius: 8px; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); }
  .mg-node.is-on { border-color: var(--c); box-shadow: 0 0 0 1px var(--c) inset; }
  .mg-node:active { transform: scale(.98); }
  @media (hover: hover) and (pointer: fine) { .mg-node:hover { border-color: color-mix(in srgb, var(--c) 60%, var(--est-border)); } }
  .mg-infra { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; padding: .6rem .7rem; border-radius: 14px; border: 1px dashed var(--est-border); }
  .mg-infra .mg-node { width: auto; min-width: 180px; flex: 1 1 200px; }
  .mg-infra-cap { font-size: 11.5px; font-weight: 800; color: var(--est-good-ink); margin-inline-end: .3rem; }
  @media (max-width: 900px) {
    .mg-stages { grid-template-columns: minmax(0, 1fr); gap: .3rem; }
    .mg-stage-wrap { flex-direction: column; }
    .mg-arrow { transform: rotate(-90deg); align-self: center; height: 22px; }
  }
  @media (prefers-reduced-motion: reduce) { .mg-chain.is-animated .mg-flow { animation: none; } .mg-node { transition: none; } }
`
