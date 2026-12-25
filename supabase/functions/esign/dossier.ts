// «پروندهٔ اختلاف»: everything an outside expert needs to judge a document without Farin — the sealed papers, the record of
// every signature with its own seal, the keys and certificate to check them with, and a guide with ready commands.
const b64 = (s: string) => s.replace(/\s/g, '').match(/.{1,64}/g)?.join('\n') ?? ''
export const pem = (label: string, der: string) => `-----BEGIN ${label}-----\n${b64(der)}\n-----END ${label}-----\n`
/** the raw Ed25519 public key as a PEM file OpenSSL reads */
export const ed25519Pem = (raw: string) => { const head = [0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00], k = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)); return pem('PUBLIC KEY', btoa(String.fromCharCode(...head, ...k))) }

export const CHECK_PY = `#!/usr/bin/env python3
"""Checks this dossier without Farin. Needs Python 3 and: pip install cryptography
   python3 check.py [KEY]        (run it in the folder where the dossier was opened)
   KEY is the public key shown on Farin's own verification page. Without it the dossier is only compared with itself:
   someone who rewrote the whole dossier could have put in a key of their own."""
import base64, hashlib, json, pathlib, sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
here = pathlib.Path(__file__).parent
pack = json.loads((here / 'evidence.json').read_text(encoding='utf-8'))
m, seal = pack['manifest'], pack.get('seal')
bad = 0
def say(ok, what):
    global bad
    bad += not ok
    print(('OK   ' if ok else 'BAD  ') + what)
def canonical(v):
    return json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
key = Ed25519PublicKey.from_public_bytes(base64.b64decode(m['seal_public_key'])) if m.get('seal_public_key') else None
def signed(sig, data):
    try:
        key.verify(base64.b64decode(sig), data); return True
    except Exception:
        return False
own = m.get('seal_public_key') or ''
trusted = sys.argv[1].strip() if len(sys.argv) > 1 else ''
say(bool(seal and key), 'the dossier carries a seal and a key')
if trusted:
    say(own == trusted, 'the key of the dossier is the key you gave')
if seal and key:
    say(seal['public_key'] == m['seal_public_key'], 'the seal of evidence.json belongs to the key of the dossier')
    say(signed(seal['signature'], canonical(m).encode('utf-8')), 'evidence.json has not changed since it was issued')
for f in m['files']:
    p = here / f['name']
    say(p.exists() and hashlib.sha256(p.read_bytes()).hexdigest() == f['sha256'], f"{f['name']} is the registered file")
for g in m['document']['signatures']:
    if g.get('ed25519') and key:
        say(signed(g['ed25519'], g['sealed_text'].encode('utf-8')), f"signature of {g['signer_name']} ({g['signed_at']})")
    else:
        print('--   signature without a seal of its own:', g['signer_name'])
prev = {}
for e in m['document']['events']:
    if e['id'] - 1 in prev:
        say(e['prev_hash'] == prev[e['id'] - 1], f"event {e['id']} follows event {e['id'] - 1}")
    prev[e['id']] = e['hash']
print('\\nKEY of this dossier: ' + (own or 'none'))
if not trusted:
    print('!!   The key was not checked. Compare the KEY above with the one on the verification page of Farin (or run: python3 check.py KEY).')
print('RESULT:', f'{bad} item(s) do not agree' if bad else 'everything agrees' if trusted else 'the dossier agrees with itself; its key is still to be compared')
`
export function guide(x: { code: string; title: string; type: string; at: string; files: { name: string; sha256: string; what: string }[]; anchors: { at: string; last_event_id: number; head_hash: string }[]; tsa: boolean; signatures: { signer_name: string; signer_role: string; signed: string; auth: string; keyed: boolean }[]; chainOk: boolean }): string {
  const e = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>راهنمای بررسی پروندهٔ ${e(x.code)}</title>
<style>body{font:15px/2 Vazirmatn,Tahoma,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#16182a}h1{font-size:22px;line-height:1.6;margin:0}h2{font-size:17px;margin:28px 0 6px;color:#262a60}table{width:100%;border-collapse:collapse;font-size:13.5px}td,th{border-bottom:1px solid #d3d7e6;padding:6px;text-align:right;vertical-align:top}code,pre{direction:ltr;unicode-bidi:isolate;font:12.5px/1.8 ui-monospace,monospace;overflow-wrap:anywhere}pre{text-align:left;background:#f4f5fb;padding:10px 12px;white-space:pre-wrap}</style></head><body>
<h1>راهنمای بررسی مستقل پروندهٔ ${e(x.code)}</h1><p>${e(x.type)} — ${e(x.title)}<br>صدور پرونده: ${e(x.at)}</p>
<p>این پرونده برای کارشناسی است که به سامانهٔ فرین دسترسی ندارد. همهٔ بررسی‌های زیر بدون فرین و با ابزارهای عمومی انجام می‌شود.</p>
<h2>۱. فایل‌ها</h2><table><tr><th>فایل</th><th>چیست</th><th>SHA-256 ثبت‌شده</th></tr>${x.files.map((f) => `<tr><td><code>${e(f.name)}</code></td><td>${e(f.what)}</td><td><code>${e(f.sha256)}</code></td></tr>`).join('')}
<tr><td><code>evidence.json</code></td><td>سند، نسخه‌ها، امضاها و سوابق، با مهر سامانه</td><td>—</td></tr><tr><td><code>seal-public-key.pem</code></td><td>کلید عمومی مهر سامانه (Ed25519)</td><td>—</td></tr><tr><td><code>pdf-certificate.pem</code></td><td>گواهی مهر دیجیتال PDFها</td><td>—</td></tr></table>
<h2>۲. امضاکنندگان</h2><table><tr><th>نام</th><th>نقش</th><th>زمان</th><th>روش تأیید</th><th>مهر جداگانه</th></tr>${x.signatures.map((s) => `<tr><td>${e(s.signer_name)}</td><td>${e(s.signer_role)}</td><td>${e(s.signed)}</td><td>${e(s.auth)}</td><td>${s.keyed ? 'دارد' : 'ندارد'}</td></tr>`).join('')}</table>
<h2>۳. بررسی خودکار</h2><p>با Python 3، هش فایل‌ها، مهر پرونده، مهر تک‌تک امضاها و پیوستگی سوابق بررسی می‌شود:</p><pre>pip install cryptography
python3 check.py KEY</pre><p>به‌جای <code>KEY</code> «کلید عمومی مهر» را از صفحهٔ راستی‌آزمایی خود فرین (نه از این پرونده) بردارید. بدون آن، برنامه فقط سازگاری پرونده با خودش را نشان می‌دهد؛ کسی که همهٔ پرونده را از نو ساخته باشد می‌تواند کلید خودش را در آن گذاشته باشد.</p>
<h2>۴. بررسی مهر PDF</h2><p>PDF را در Adobe Acrobat باز کنید؛ پنل امضاها باید بگوید سند پس از مهر تغییر نکرده است. اگر صادرکننده «ناشناس» است، اثر انگشت گواهی آن را با <code>pdf-certificate.pem</code> مقایسه کنید. در لینوکس:</p><pre>pdfsig ${e(x.files.find((f) => f.name.endsWith('.pdf'))?.name ?? 'document.pdf')}
openssl x509 -in pdf-certificate.pem -noout -fingerprint -sha256</pre>${x.tsa ? '<p>این PDF مهر زمانی یک مرجع مستقل (RFC 3161) هم دارد و Adobe زمان آن را نشان می‌دهد.</p>' : ''}
<h2>۵. سوابق و هش روزانه</h2><p>هر رویداد، هش رویداد پیش از خود را دارد. وضعیت کل زنجیره در زمان صدور پرونده: <b>${x.chainOk ? 'سالم' : 'ناسالم'}</b>. هش‌های زیر در همان روزها برای افراد مستقل فرستاده شده‌اند؛ از آنان بخواهید پیام خود را نشان دهند و مقایسه کنید.</p>
${x.anchors.length ? `<table><tr><th>زمان</th><th>تا رویداد</th><th>هش</th></tr>${x.anchors.map((a) => `<tr><td>${e(a.at)}</td><td>${e(a.last_event_id)}</td><td><code>${e(a.head_hash)}</code></td></tr>`).join('')}</table>` : '<p>پس از امضای این سند هنوز هش روزانه‌ای ثبت نشده است.</p>'}
<h2>۶. حدود این پرونده</h2><p>این پرونده نشان می‌دهد سامانه چه چیزی، در چه زمانی و با کدام روش احراز هویت ثبت کرده و پس از آن چیزی تغییر نکرده است. مهر سامانه، گواهی «امضای الکترونیکی مطمئن» شخص امضاکننده به معنای قانون تجارت الکترونیکی نیست.</p></body></html>`
}
