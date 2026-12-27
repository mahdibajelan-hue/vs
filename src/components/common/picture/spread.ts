/** Labels that want to stand under their own points, pushed apart just enough: given from right to left, each at least `sep` from the next. */
export function spread(xs: number[], sep: number, lo: number, hi: number): number[] {
  const out = [...xs]
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i], i ? out[i - 1] - sep : hi)
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.max(out[i], i === out.length - 1 ? lo : out[i + 1] + sep)
  return out
}
