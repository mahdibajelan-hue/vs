/** What the model that writes down speech is told beforehand, so names and technical terms are spelled rightly: the trip, the question, the words before. */
export function voiceHint(o: { project?: string; places?: (string | undefined)[]; people?: (string | undefined)[]; about?: string; terms?: string[]; before?: string }): string {
  const list = (x: (string | undefined)[] = []) => [...new Set(x.map((v) => v?.trim()).filter((v): v is string => !!v))].slice(0, 25).join('، ')
  const row = (label: string, v?: string) => (v && /\p{L}/u.test(v) ? `${label}: ${v.trim()}` : '')
  return [row('پروژه', o.project), row('جاها', list(o.places)), row('نام‌ها', list(o.people)), row('موضوع', o.about?.slice(0, 200)), row('واژه‌ها', list(o.terms)), row('پیش از این', o.before?.trim().slice(-250))].filter(Boolean).join('\n').slice(0, 1400)
}
