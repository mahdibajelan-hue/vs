/** Excel in and out for the material module. The library is loaded only when a file is read or written. */
export async function writeXlsx(rows: Record<string, string | number | null>[], filename: string, sheet = 'گزارش'): Promise<void> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheet.slice(0, 31))
  XLSX.writeFile(wb, filename)
}

export async function readXlsx(file: File): Promise<Record<string, unknown>[]> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false })
  const ws = wb.Sheets[wb.SheetNames[0]]
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
}

/** Every sheet as plain rows, so the person can point at the header row and name the columns. */
export async function readSheets(file: File): Promise<{ name: string; rows: unknown[][] }[]> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false })
  return wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', blankrows: true }) })).filter((s) => s.rows.length > 0)
}

/** An empty MTO sheet with the headers the importer understands. */
export async function writeMtoTemplate(mode: 'contract' | 'detail' | 'employer'): Promise<void> {
  await writeXlsx([{ ...(mode === 'detail' ? {} : { 'شماره ردیف پیمان': '' }), 'کد کالا': '', 'شرح': '', 'گروه کالا': '', 'مشخصات فنی': '', 'سایز': '', 'کلاس فشار': '', 'واحد': '', 'مقدار': '', ...(mode === 'contract' ? { 'قیمت واحد': '', 'ارز': '', 'ضریب تبدیل به ریال': '' } : {}), 'ایستگاه': '', 'بخش اجرایی': '', 'شماره خط': '', 'ایزومتریک': '', 'نقشه': '', 'تگ': '', 'جبهه کاری': '', 'محل مصرف': '', 'تاریخ نیاز': '', ...(mode === 'employer' ? { 'روش تأمین (انبار یا خرید)': '', 'انبار یا محل کالا': '', 'تاریخ تحویل کارفرما': '', 'نیاز به تست یا اورهال': '' } : {}) }], `MTO-${mode}-template.xlsx`, 'MTO')
}
