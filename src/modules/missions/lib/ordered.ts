/** Several pieces of work at a time, their results handed over in the order they were given: a late piece of a talk never overtakes an earlier one.
 * `work` answers for its own failures; it must not throw. */
export function ordered(max: number) {
  let last: Promise<void> = Promise.resolve(), live = 0
  const waiting: (() => void)[] = []
  const seat = () => new Promise<void>((ok) => { if (live < max) { live++; ok() } else waiting.push(() => { live++; ok() }) })
  return <T>(work: () => Promise<T>, hand: (x: T) => void): Promise<void> => {
    const done = seat().then(work).finally(() => { live--; waiting.shift()?.() }), before = last
    last = before.then(() => done).then(hand)
    return last
  }
}
