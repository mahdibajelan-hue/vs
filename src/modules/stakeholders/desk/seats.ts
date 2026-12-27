/** The seats round the project, first in the list = first in need: the second half of the circle is the front of the picture, so the
 * list is laid there from its two sides inward, and the rest goes behind. */
export function seats<T>(list: T[]): T[] {
  const n = list.length, front = Math.ceil(n / 2), out = new Array<T>(n), F = list.slice(0, front), B = list.slice(front), at = n - front
  // every second one from the left, the others from the right: two neighbours in need do not stand side by side
  F.forEach((x, i) => { out[at + (i % 2 ? front - 1 - (i - 1) / 2 : i / 2)] = x }); B.forEach((x, i) => { out[i] = x })
  return out
}
