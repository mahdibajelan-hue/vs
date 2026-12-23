#!/usr/bin/env python3
"""The storage side of offsite-backup.sh: an S3-compatible service (ArvanCloud Object Storage, MinIO, …) with nothing but
Python's own library. Settings come from the environment; secrets never appear in the arguments or in the output.

  put KEY < data        store a stream of any size (parts of 32 MB); prints «bytes hmac»
  get KEY [HMAC]        write an object to the standard output; with HMAC the data is checked first and refused when it differs
  list PREFIX           «bytes key» of every object
  remove PREFIX         delete every object under a prefix
"""
import datetime, hashlib, hmac, http.client, os, sys, tempfile, time, urllib.parse
import xml.etree.ElementTree as ET

E = os.environ
END, BUCKET = urllib.parse.urlsplit(E['OFFSITE_ENDPOINT']), E['OFFSITE_BUCKET']
KEY, SECRET, REGION = E['OFFSITE_KEY'], E['OFFSITE_SECRET'], E.get('OFFSITE_REGION') or 'us-east-1'
PART = 32 * 1024 * 1024


def sign(k, m): return hmac.new(k, m.encode(), hashlib.sha256).digest()


def call(method, key='', query=None, body=b''):
    """one signed request (AWS signature 4, address style «host/bucket/key»), tried again when the network fails"""
    path = '/' + BUCKET + ('/' + urllib.parse.quote(key, safe='/-_.~') if key else '')
    q = '&'.join(f'{urllib.parse.quote(k, safe="-_.~")}={urllib.parse.quote(str(v), safe="-_.~")}' for k, v in sorted((query or {}).items()))
    digest, last = hashlib.sha256(body).hexdigest(), None
    for turn in range(5):
        if turn: time.sleep(3 * 2 ** turn)
        now = datetime.datetime.now(datetime.timezone.utc); stamp, day = now.strftime('%Y%m%dT%H%M%SZ'), now.strftime('%Y%m%d')
        heads = {'host': END.netloc, 'x-amz-content-sha256': digest, 'x-amz-date': stamp}
        names, scope = ';'.join(sorted(heads)), f'{day}/{REGION}/s3/aws4_request'
        canon = '\n'.join([method, path, q, *(f'{k}:{heads[k]}' for k in sorted(heads)), '', names, digest])
        text = '\n'.join(['AWS4-HMAC-SHA256', stamp, scope, hashlib.sha256(canon.encode()).hexdigest()])
        k = sign(sign(sign(sign(('AWS4' + SECRET).encode(), day), REGION), 's3'), 'aws4_request')
        heads['authorization'] = f'AWS4-HMAC-SHA256 Credential={KEY}/{scope}, SignedHeaders={names}, Signature={hmac.new(k, text.encode(), hashlib.sha256).hexdigest()}'
        conn = (http.client.HTTPSConnection if END.scheme == 'https' else http.client.HTTPConnection)(END.netloc, timeout=300)
        try:
            conn.request(method, path + ('?' + q if q else ''), body=body, headers={**heads, 'content-length': str(len(body))})
            r = conn.getresponse()
            if r.status < 300: return r
            last = f'{r.status} {r.read(400).decode("utf-8", "replace")}'
            if r.status < 500 and r.status not in (408, 429): break
        except OSError as e: last = str(e)
    sys.exit(f'storage: {method} {key or BUCKET}: {last}')


def tag(root): return root.tag.split('}')[0] + '}' if '}' in root.tag else ''


def seal():
    """the integrity key: from the passphrase, apart from the one openssl makes for the encryption"""
    return hmac.new(hashlib.pbkdf2_hmac('sha256', E['OFFSITE_PASS'].encode(), b'farin-offsite-integrity', 600000), digestmod=hashlib.sha256)


def read_full(f, n):
    out = bytearray()
    while len(out) < n:
        x = f.read(n - len(out))
        if not x: break
        out += x
    return bytes(out)


def put(key):
    mac, size, data = seal(), 0, read_full(sys.stdin.buffer, PART)
    if len(data) < PART:
        mac.update(data); call('PUT', key, body=data).read(); print(len(data), mac.hexdigest()); return
    root = ET.fromstring(call('POST', key, {'uploads': ''}).read()); up = root.findtext(tag(root) + 'UploadId'); parts = []
    while data:
        mac.update(data); size += len(data)
        r = call('PUT', key, {'partNumber': len(parts) + 1, 'uploadId': up}, data); parts.append(r.getheader('etag')); r.read()
        data = read_full(sys.stdin.buffer, PART)
    done = '<CompleteMultipartUpload>' + ''.join(f'<Part><PartNumber>{i}</PartNumber><ETag>{t}</ETag></Part>' for i, t in enumerate(parts, 1)) + '</CompleteMultipartUpload>'
    answer = call('POST', key, {'uploadId': up}, done.encode()).read()
    if b'<Error>' in answer: sys.exit('storage: the upload was not completed')
    print(size, mac.hexdigest())


def get(key, want=None):
    r, mac = call('GET', key), seal() if want else None
    with tempfile.TemporaryFile(dir=E.get('OFFSITE_TMP') or None) as t:
        while True:
            x = r.read(1 << 20)
            if not x: break
            if mac: mac.update(x)
            t.write(x)
        if mac and not hmac.compare_digest(mac.hexdigest(), want): sys.exit(f'{key}: the data is damaged or was changed')
        t.seek(0)
        while True:
            x = t.read(1 << 20)
            if not x: break
            sys.stdout.buffer.write(x)


def listing(prefix):
    token = None
    while True:
        root = ET.fromstring(call('GET', query={'list-type': 2, 'prefix': prefix, **({'continuation-token': token} if token else {})}).read()); n = tag(root)
        for c in root.iter(n + 'Contents'): yield int(c.findtext(n + 'Size') or 0), c.findtext(n + 'Key')
        token = root.findtext(n + 'NextContinuationToken')
        if not token: return


if __name__ == '__main__':
    what, args = sys.argv[1], sys.argv[2:]
    if what == 'put': put(args[0])
    elif what == 'get': get(*args)
    elif what == 'list':
        for size, key in listing(args[0]): print(size, key)
    elif what == 'remove':
        if len(args[0].strip('/').split('/')) < 2: sys.exit('refused: the prefix is too short')
        for _, key in list(listing(args[0])): call('DELETE', key).read()
