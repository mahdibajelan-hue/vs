/** Persian digits for the whole app — one definition instead of one per file. */

/** `n` with Persian digits and at most `d` decimals (default: whole numbers) */
export const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })

const WORDS = ['صفر', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده']
/** a count inside a sentence: in words up to ten, then in digits */
export const faCount = (n: number) => WORDS[n] ?? fa(n)

/** `n` with Persian digits and the locale's default decimals (up to three) */
export const faRaw = (n: number) => n.toLocaleString('fa-IR')
