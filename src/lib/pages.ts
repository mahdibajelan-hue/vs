type Answer = { data: unknown; error: unknown }
/** every row of a question, a thousand at a time (the server answers at most a thousand); `q` must order by a unique column last */
export async function allPages<R = Record<string, unknown>>(q: (from: number, to: number) => PromiseLike<Answer>): Promise<R[]> {
  const out: R[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999)
    if (error) throw error
    const rows = (data ?? []) as R[]
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}
