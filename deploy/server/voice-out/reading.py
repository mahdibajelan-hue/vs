"""How a written sentence is read: cleaned, its numbers, units and abbreviations put into words, the sounds of each word found, in this order:
  the server's own word list, Farin's word list (words.tsv), the small model for Persian (g2p.py), and at last the voice engine's own rules.
The text itself is never changed anywhere: this lives for one request only. To see how a text is read:
  docker exec farin-tts python /app/reading.py "پیشرفت کل پروژه ۲۹٪ است"
"""
import datetime, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
LISTS = [os.path.join(HERE, "words.tsv"), os.path.join(os.environ.get("WORDS", "/words"), "my-words.tsv")]
Z = "\u200c"  # the half space
KASRA, SUKUN = "\u0650", "\u0652"  # کتابِ: joined to the next word; کتابْ: never joined

# ---------- numbers ----------
ONES = "sefr yek do se CahAr panj SeS haft haSt noh dah yAzdah davAzdah sizdah CahArdah pAnzdah SAnzdah hefdah hejdah nuzdah".split()
TENS = "- - bist si Cehel panjAh Sast haftAd haStAd navad".split()
HUNDREDS = "- sad devist sisad CahArsad pAnsad SeSsad haftsad haStsad nohsad".split()
FA = dict(zip("sefr yek do se CahAr panj SeS haft haSt noh dah yAzdah davAzdah sizdah CahArdah pAnzdah SAnzdah hefdah hejdah nuzdah bist si Cehel panjAh Sast haftAd haStAd navad sad devist sisad CahArsad pAnsad SeSsad haftsad haStsad nohsad hezAr milyon milyArd nim".split(),
              "صفر یک دو سه چهار پنج شش هفت هشت نُه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده بیست سی چهل پنجاه شصت هفتاد هشتاد نود صد دویست سیصد چهارصد پانصد ششصد هفتصد هشتصد نهصد هزار میلیون میلیارد نیم".split()))
SAID = {**{re.sub("[\u064b-\u0652]", "", v): k for k, v in FA.items()}, "دهم": "dahom", "صدم": "sadom", "چند": None}
MONTHS = [("فروردین", "farvardin"), ("اردیبهشت", "?ordibeheSt"), ("خرداد", "xordAd"), ("تیر", "tir"), ("مرداد", "mordAd"), ("شهریور", "Sahrivar"), ("مهر", "mehr"), ("آبان", "?AbAn"), ("آذر", "?Azar"), ("دی", "dey"), ("بهمن", "bahman"), ("اسفند", "?esfand")]


def parts(n):
    """the words of a whole number, to be joined with «و»: 1405 -> [hezAr, CahArsad, panj]"""
    out = []
    for size, name in ((10 ** 9, "milyArd"), (10 ** 6, "milyon"), (1000, "hezAr")):
        k, n = divmod(n, size)
        if k:
            out.append([name] if k == 1 and name == "hezAr" else [*joined(parts(k)), name])
    h, r = divmod(n, 100)
    if h:
        out.append([HUNDREDS[h]])
    if r >= 20:
        out.append([TENS[r // 10]]); r %= 10
    if r:
        out.append([ONES[r]])
    return out


def joined(groups):
    flat = []
    for i, g in enumerate(groups):
        flat += (["&"] if i else []) + list(g)
    return flat


class W:
    """one word: what is written (for the model), its sounds when they are known, whether it is joined to the next one, and the mark after it"""
    __slots__ = ("fa", "sound", "ez", "num", "after", "from_")

    def __init__(self, fa, sound=None, ez=None, num=False, after="", from_=""):
        self.fa, self.sound, self.ez, self.num, self.after, self.from_ = fa, sound, ez, num, after, from_


def number(t):
    """«48.5» -> چهل و هشت و نیم; a number of zeros and digits that is a code is read figure by figure"""
    whole, _, f = t.partition("."); f = f.rstrip("0")[:3]; out = []
    if (len(whole) > 1 and whole[0] == "0") or len(whole) > 12:
        zeros = len(whole) - len(whole.lstrip("0")); rest = whole[zeros:]
        names = ["sefr"] * zeros + (joined(parts(int(rest))) if rest and len(rest) < 7 else [ONES[int(c)] for c in rest])
    else:
        names = joined(parts(int(whole)))
        if f:
            tail = ["nim"] if f == "5" else joined(parts(int(f))) + [["", "dahom", "sadom", "hezArom"][len(f)]]
            names = (names + ["&"] if names else []) + tail
        names = names or ["sefr"]
    for s in names:
        if s == "&":
            if out:
                out[-1].sound += "+o"; out[-1].fa += " و"
            continue
        out.append(W(FA.get(s) or {"dahom": "دهم", "sadom": "صدم", "hezArom": "هزارم"}[s], s, False, True, "", "number"))
    return out


# ---------- cleaning ----------
SWAP = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", "ۀ": "هٔ", "ة": "ه", "ـ": None, "\u200f": None, "\u200e": None, "\u00ad": None, "\ufeff": None, "\u200d": None, "\u00a0": " ", "\u202f": " ", "\u2009": " ",
                       "“": '"', "”": '"', "″": '"', "’": "'", "′": "'", "−": "-", "‑": "-", "–": "–", "٪": "%", "×": "×", "٫": ".", "!": "!", "?": "؟", ";": "؛", "²": "2", "³": "3", "º": "°",
                       **{c: str(i) for i, c in enumerate("۰۱۲۳۴۵۶۷۸۹")}, **{c: str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")}})
LETTER = "\u0621-\u063a\u0641-\u064a\u0670-\u06d3\u064b-\u0652\u0654"  # Persian letters and the small marks on them


def clean(t):
    t = re.sub(r"[\ufb50-\ufdff\ufe70-\ufefc]", lambda m: unicodedata.normalize("NFKC", m[0]), t).translate(SWAP)
    t = re.sub(r"(?<=\d)[٬,](?=\d{3}(?!\d))", "", t)
    t = re.sub(r"https?://\S+|www\.\S+", " نشانی اینترنتی ", t)
    t = re.sub(r"[*_`#|~•●▪◦]+", " ", t)
    t = re.sub(rf"\s*{Z}+\s*(?![{LETTER}])|(?<![{LETTER}]){Z}+", " ", t); t = re.sub(f"{Z}+", Z, t)
    # the half space that was written as a whole one, or not at all
    t = re.sub(rf"(?<![{LETTER}{Z}])(ن?می) (?=[{LETTER}]{{2,}})", rf"\1{Z}", t)
    t = re.sub(rf"(?<=[{LETTER}]) (ها|های|هایی|هایم|هایت|هایش|هایمان|هایشان|تر|ترین|ام|اند|ایم|اید)(?![{LETTER}{Z}])", rf"{Z}\1", t)
    t = re.sub(rf"ه{Z}ی(?![{LETTER}{Z}])", "هٔ", t)
    # no word is this long; read in one go it would need more memory than the container has
    return re.sub(r"[^\s\d]{40}(?=[^\s\d])", r"\g<0> ", t)


# ---------- the word lists ----------
SUFFIX = [("هایی", "hAyi", None), ("های", "hA", True), ("ها", "hA", None), ("ی", "i", None)]


class Words:
    """words.tsv: written <tab> read <tab> when <tab> note. Read: Persian with the small marks, or exact sounds between slashes."""

    def __init__(self, paths=None):
        self.paths, self.stamp, self.rows, self.bad = paths or LISTS, None, {}, []
        self.fresh()

    def fresh(self):
        stamp = [os.path.getmtime(p) if os.path.exists(p) else 0 for p in self.paths]
        if stamp == self.stamp:
            return
        rows, bad = {}, []
        for level, p in enumerate(self.paths):
            if not os.path.exists(p):
                continue
            with open(p, encoding="utf-8-sig", errors="replace") as f:
                for n, line in enumerate(f, 1):
                    line = line.rstrip("\r\n")
                    if not line.strip() or line.startswith("#"):
                        continue
                    c = [x.strip() for x in line.split("\t")] + ["", ""]
                    try:
                        when = self.when(c[2])
                        if not c[0] or not c[1] or (c[1][0] == "/" and not re.fullmatch(r"/[aAeoiubptdkgq?fvszSZxhCjmnlry\-+ ]+/", c[1])):
                            raise ValueError
                    except ValueError:
                        bad.append(f"{os.path.basename(p)}:{n}"); continue
                    key = tuple(split(clean(c[0])))
                    if key:
                        rows.setdefault(key[0].lower(), []).append((len(key), level, bool(when), key, c[1], when))
        for v in rows.values():
            v.sort(key=lambda r: r[:3], reverse=True)
        self.rows, self.bad, self.stamp = rows, bad, stamp
        if bad:
            print("words that could not be read:", ", ".join(bad[:20]), flush=True)

    @staticmethod
    def when(t):
        out = []
        for x in filter(None, (y.strip() for y in t.split("؛"))):
            if x in ("عدد", "پس از عدد"):
                out.append(("num", ()))
            else:
                kind, _, rest = x.partition(":"); kind = {"قبل": "before", "بعد": "after", "جمله": "near", "نه‌بعد": "notafter"}.get(kind.strip())
                if not kind or not rest:
                    raise ValueError
                out.append((kind, tuple(w.strip() for w in rest.split("|"))))
        return out

    def find(self, toks, i):
        """(how many tokens, how it is read, the ending) of the best row that begins here"""
        low = toks[i].lower()
        for base, tail in [(low, None)] + [(low[: -len(s)].rstrip(Z), (s, *r)) for s, *r in SUFFIX if low.endswith(s) and len(low) > len(s) + 2]:
            for n, _, _, key, read, when in self.rows.get(base, ()):
                if tail and (n > 1 or read[0] != "/" or re.search("[A-Za-z]", key[0])):
                    continue
                # capitals matter for what is written with capitals only: OR is not or
                if n > 1 and [x.lower() for x in toks[i + 1:i + n]] != [x.lower() for x in key[1:]]:
                    continue
                if len(key[0]) < 4 and key[0].isascii() and key[0].isalpha() and not tail and toks[i] != key[0] and not any(k == "num" for k, _ in when):
                    continue
                if self.fits(when, toks, i, n):
                    return n, read, tail
        return None

    @staticmethod
    def fits(when, toks, i, n):
        plain = lambda w: re.sub("[\u064b-\u0652]", "", w)
        for kind, names in when:
            prev = next((t for t in reversed(toks[:i]) if t != "-"), ""); nxt = toks[i + n] if i + n < len(toks) else ""
            if kind == "num" and not (re.fullmatch(r"[\d.]+", prev) or plain(prev) in COUNTS):
                return False
            if kind == "before" and plain(prev) not in names:
                return False
            if kind == "after" and "لاتین" in names and nxt.isascii() and nxt.isalpha():
                continue
            if kind == "after" and "رقم" in names and nxt and (nxt[0].isdigit() or nxt[0] == "⟦"):
                continue
            if kind == "after" and plain(nxt) not in names:
                return False
            if kind == "notafter" and plain(nxt) in names:
                return False
            if kind == "near" and not any(plain(t).startswith(x) for t in toks for x in names):
                return False
        return True


COUNTS = {"یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه", "ده", "بیست", "سی", "چهل", "پنجاه", "شصت", "هفتاد", "هشتاد", "نود", "صد", "دویست", "سیصد", "هزار", "میلیون", "میلیارد", "نیم", "چند", "دهم", "صدم"} | {re.sub("[\u064b-\u0652]", "", v) for v in FA.values()}


def split(t):
    return re.findall(rf"\d+(?:\.\d+)?|[A-Za-z]+(?:'[a-z]+)?|[{LETTER}]+(?:{Z}[{LETTER}]+)*|[^\s\w{Z}]", t)


# ---------- Latin writing ----------
NAMES = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "?ey bi si di ?i ?ef ji ?eC ?Ay jey key ?el ?em ?en ?o pi kiyu ?Ar ?es ti yu vi dabelyu ?iks vAy zed".split()))
FROM_LATIN = [("tion", "Sen"), ("sch", "S"), ("sh", "S"), ("ch", "C"), ("ph", "f"), ("th", "t"), ("ck", "k"), ("oo", "u"), ("ee", "i"), ("ea", "i"), ("ou", "A"), ("ow", "A"), ("qu", "ku"), ("kh", "x"), ("zh", "Z"), ("gh", "q"), ("ai", "ey"), ("ay", "ey"), ("x", "ks"), ("c", "k"), ("w", "v"), ("q", "k"), ("y", "i")]
TO_FA = {"b": "ب", "p": "پ", "t": "ت", "d": "د", "k": "ک", "g": "گ", "q": "ق", "?": "ع", "f": "ف", "v": "و", "s": "س", "z": "ز", "S": "ش", "Z": "ژ", "x": "خ", "h": "ه", "C": "چ", "j": "ج", "m": "م", "n": "ن", "l": "ل", "r": "ر", "y": "ی", "a": "\u064e", "e": "\u0650", "o": "\u064f", "A": "ا", "i": "ی", "u": "و"}


def persian(sound):
    """a Persian writing of sounds, so that the model sees a word it can place in the sentence"""
    out = []
    for w in sound.replace("+", "").replace("-", "").split():
        w = w.lstrip("?").replace("??", "?"); t = "".join(TO_FA.get(c, "") for c in w)
        t = {"A": "آ", "a": "اَ", "e": "اِ", "o": "اُ", "i": "ای", "u": "او"}.get(w[:1], t[:1]) + t[1:]
        out.append(t[:-1] + "ه" if t.endswith("\u0650") else t)
    return " ".join(out)


def latin(w):
    """a Latin word that is in no list: capitals by their names, other words as they are written"""
    if w.isupper() and (len(w) <= 5 or not re.search("[AEIOU]", w)):
        return " ".join(NAMES[c] for c in w)
    t = re.sub(r"(.)\1", r"\1", w.lower().split("'")[0]); t = re.sub(r"(?<=[^aeiou])e$", "", t) if len(t) > 3 else t
    for a, b in FROM_LATIN:
        t = re.sub(a + "(?![A-Z])", b, t)
    t = re.sub(r"[^a-zA-Z]", "", t).replace("a", "a")
    return ("?" if t[:1] in "aeiouA" else "") + t or "?"


# ---------- a sentence in words ----------
SIGNS = {"%": ("درصد", "darsad"), "±": ("مثبت منفی", "mosbat manfi"), "≥": ("بزرگ‌تر یا مساوی", "bozorgtar yA mosAvi"), "≤": ("کوچک‌تر یا مساوی", "kuCektar yA mosAvi"), ">": ("بیشتر از", "biStar ?az"), "<": ("کمتر از", "kamtar ?az"),
         "=": ("برابر", "barAbar-e"), "×": ("در", "dar"), "&": ("و", "va"), "+": ("به‌علاوهٔ", "be?alAve-ye"), "°": ("درجه", "daraje"), "$": ("دلار", "dolAr"), "€": ("یورو", "yuro"), "@": ("اَت", "?at"), "Ø": ("قطر", "qotr-e")}
MARK = {"،": ",", ",": ",", "؛": ";", ":": ":", ".": ".", "؟": "?", "!": "!", "…": ".", "–": ",", "—": ",", "(": ",", ")": ",", "[": ",", "]": ",", "/": "", "\\": ""}
LAW = re.compile(r"(1[34]\d\d)/(\d{1,2})/(\d{1,2})(?![\d/])")


def jalali_year():
    d = datetime.date.today(); return d.year - (621 if (d.month, d.day) >= (3, 21) else 622)


def words_of(text, book):
    """[W] of one sentence"""
    out = []
    t = text
    # what has a shape of its own is put into plain pieces first; ⟦…⟧ holds sounds that are already known
    hold = []
    def keep(ws):
        hold.append(ws); return f" ⟦{len(hold) - 1}⟧ "
    def date(m):
        y, mo, d = map(int, m.groups())
        if not (1 <= mo <= 12 and 1 <= d <= 31):
            return m[0]
        ws = number(str(d)); ws[-1].ez = True; fa, s = MONTHS[mo - 1]; ws.append(W(fa, s, y != jalali_year(), False, "", "date"))
        return keep(ws + (number(str(y)) if y != jalali_year() else []))
    def clock(m):
        h, mi = int(m[1]), int(m[2])
        if h > 24 or mi > 59:
            return m[0]
        ws = number(str(h))
        if mi:
            ws[-1].sound += "+o"; ws[-1].fa += " و"; ws += number(str(mi)) + [W("دقیقه", "daqiqe", None, False, "", "time")]
        return keep(ws)
    t = LAW.sub(date, t)
    t = re.sub(r"(?<![\d:.])(\d{1,2}):(\d{2})(?![\d:])", clock, t)
    t = re.sub(r'(?<=\d)\s?"', " اینچ ", t)
    t = re.sub(r"(?<![\d/.])(\d+)[- ]1/2(?![\d/])", lambda m: keep((lambda a: (setattr(a[-1], "sound", a[-1].sound + "+o"), setattr(a[-1], "fa", a[-1].fa + " و"), a)[2])(number(m[1])) + number("0.5")), t)
    HALF = {(1, 2): ("یک‌دوم", "yek dovom"), (1, 4): ("یک‌چهارم", "yek CahArom"), (3, 4): ("سه‌چهارم", "se CahArom"), (1, 3): ("یک‌سوم", "yek sevom"), (2, 3): ("دوسوم", "do sevom"), (1, 8): ("یک‌هشتم", "yek haStom"), (3, 8): ("سه‌هشتم", "se haStom")}
    t = re.sub(r"(?<![\d/.])([123])/([2348])(?![\d/.])", lambda m: keep([W(*HALF[(int(m[1]), int(m[2]))], False, True, "", "number")]) if (int(m[1]), int(m[2])) in HALF else m[0], t)
    t = re.sub(r"(?<![\d+])(\d{1,4})\+(\d{3})(?!\d)", lambda m: keep([*number(m[1]), W("به‌علاوهٔ", "be?alAve-ye", False, False, "", "sign"), *number(str(int(m[2])))]), t)
    t = re.sub(r"(?<=\d)\s?[-–]\s?(?=\d{1,3}(?:\.\d+)?\s*(?:%|درصد|[a-zA-Z]{1,4}\b|متر|کیلومتر|روز|ماه|سال|نفر|اینچ|بار|تن|هفته|ساعت|دقیقه))", " تا ", t)
    t = re.sub(r"(?<![\w\d)])-\s?(?=\d)", " منفی ", t)
    t = re.sub(r"(?<=[A-Za-z0-9])-(?=[A-Za-z0-9])", " ", t)
    t = re.sub(r"(?<=[A-Za-z0-9])/(?=[A-Za-z])|(?<=[A-Za-z])/(?=[A-Za-z0-9])", " / ", t)
    t = re.sub(r"(?<=\d)/(?=\d)", " ممیز ", t) if re.search(r"\d/\d", t) else t
    t = re.sub(r"\s-+\s", " – ", t)
    toks = [x for x in re.findall(rf"⟦\d+⟧|" + r"\d+(?:\.\d+)?|[A-Za-z]+(?:'[a-z]+)?" + rf"|[{LETTER}]+(?:{Z}[{LETTER}]+)*|[^\s\w{Z}]", t)]
    i = 0
    while i < len(toks):
        k = toks[i]
        if k[0] == "⟦":
            out += hold[int(k[1:-1])]; i += 1; continue
        hit = book.find(toks, i)
        if hit:
            n, read, tail = hit; old = " ".join(toks[i:i + n])
            if read[0] == "/":
                s = read[1:-1]; ez = None
                if s.endswith("-e") or s.endswith("-ye"):
                    s = s[: s.rindex("-")]; ez = True
                if tail and tail[0] == "ی" and s[-1] in "Au":
                    ez = True  # روستایِ …
                elif tail:
                    s += ("y" if tail[0] == "ی" and s[-1] in "Ao" else "") + tail[1]; ez = tail[2]
                w = W(old if not re.search("[A-Za-z%&+°\"/]", old) else persian(s), s, ez, False, "", "list")
                if KASRA == toks[i + n - 1][-1] or toks[i + n - 1].endswith("هٔ"):
                    w.ez = True
                out.append(w)
            else:
                for x in split(read):
                    out.append(W(x, from_="list") if x not in MARK else W("", "", after=MARK[x]))
            i += n; continue
        if re.fullmatch(r"\d+(?:\.\d+)?", k):
            out += number(k)
        elif re.match("[A-Za-z]", k):
            s = latin(k); out.append(W(persian(s), s, None, False, "", "latin"))
        elif k in MARK:
            if out and MARK[k] and (not out[-1].after or out[-1].after in ",:;"):
                out[-1].after = MARK[k]
        elif k in SIGNS:
            fa, s = SIGNS[k]; ez = None
            if s.endswith("-e") or s.endswith("-ye"):
                s = s[: s.rindex("-")]; ez = True
            out.append(W(fa, s, ez, False, "", "sign"))
        elif re.match(f"[{LETTER}]", k):
            w = W(k) if k != "و" else W(k, "va", False, False, "", "list")
            if k[-1] == KASRA or k.endswith("هٔ"):
                w.ez = True
            elif k[-1] == SUKUN:
                w.ez = False; w.fa = k[:-1]
            out.append(w)
        i += 1
    return tens([w for w in out if w.fa])


def tens(ws):
    """a number written in words: «چهل و هشت» is said as one, and «نه» in it is nine"""
    plain = lambda w: re.sub("[\u064b-\u0652]", "", w.fa); out = []
    for i, w in enumerate(ws):
        last, nxt = out[-1] if out else None, ws[i + 1] if i + 1 < len(ws) else None
        if w.fa == "و" and last and nxt and not last.after and plain(last) in COUNTS and (plain(nxt) in COUNTS):
            last.sound = (last.sound or SAID.get(plain(last)) or "") + "+o"; last.fa += " و"; continue
        if w.sound is None and plain(w) in COUNTS and plain(w) not in ("نه", "ده", "سی", "صد", "چند", "یک") or plain(w) in ("نه", "ده", "سی", "صد", "یک") and w.from_ != "number" and (last and last.num and last.fa.endswith(" و") or nxt and nxt.fa == "و" and i + 2 < len(ws) and plain(ws[i + 2]) in COUNTS and plain(w) != "نه"):
            w.sound, w.ez, w.num = SAID.get(plain(w), w.sound), False, True
            if plain(w) == "نه":
                w.fa = "نُه"
        out.append(w)
    return out


# ---------- the model's words laid beside ours ----------
SKEL = {**dict.fromkeys("بپ", ""), "ب": "b", "پ": "p", "ت": "t", "ط": "t", "ث": "s", "س": "s", "ص": "s", "ج": "j", "چ": "C", "ح": "h", "ه": "h", "خ": "x", "د": "d", "ذ": "z", "ز": "z", "ض": "z", "ظ": "z", "ر": "r", "ژ": "Z", "ش": "S", "ع": "?", "ء": "?", "ئ": "?", "أ": "?", "ؤ": "?", "غ": "q", "ق": "q",
        "ف": "f", "ک": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "و": "v", "ی": "y", "ا": "A", "آ": "A"}
WEAK = set("?vyhA")


def far(a, b):
    """how different two words are, by their consonants"""
    row = [0.0]
    for c in b:
        row.append(row[-1] + (0.3 if c in WEAK else 1))
    for x in a:
        new = [row[0] + (0.3 if x in WEAK else 1)]
        for j, y in enumerate(b):
            new.append(min(row[j] + (0 if x == y else 1.4), row[j + 1] + (0.3 if x in WEAK else 1), new[j] + (0.3 if y in WEAK else 1)))
        row = new
    return row[-1]


def bones(w):
    if w.sound:
        return bones_of(w.sound) + ("" if "+o" not in w.sound else "")
    return "".join(SKEL.get(c, "") for c in w.fa)


def bones_of(s):
    return re.sub("[aeo+ \\-]", "", s).replace("u", "v").replace("i", "y")


def lay(ws, out):
    """for each of our words, the model's word or words; '' when it left one out"""
    n, m = len(ws), len(out); INF = 1e9; best = [[INF] * (m + 1) for _ in range(n + 1)]; back = {}
    best[0][0] = 0; B = [bones(w) for w in ws]; O = [bones_of(o) for o in out]
    for i in range(n + 1):
        for j in range(m + 1):
            if best[i][j] >= INF:
                continue
            steps = []
            if i < n:
                steps.append((i + 1, j, 0.6 + len(B[i])))
                for k in range(1, min(m - j, ws[i].fa.count(" ") + ws[i].fa.count(Z) + 3) + 1):
                    steps.append((i + 1, j + k, far(B[i], "".join(O[j:j + k])) + 0.05 * (k - 1)))
            if j < m:
                steps.append((i, j + 1, 0.6 + len(O[j])))
            for a, b, c in steps:
                if best[i][j] + c < best[a][b]:
                    best[a][b] = best[i][j] + c; back[(a, b)] = (i, j)
    got, at = [""] * n, (n, m)
    while at != (0, 0):
        i, j = back[at]
        if at[0] > i:
            got[i] = " ".join(out[j:at[1]])
        at = (i, j)
    return got, B


BEFORE_NUMBER = {"شماره", "ساعت", "سال", "ماه", "لوله", "خط", "بند", "ماده", "سایز", "قطر", "رده", "کلاس", "فاز", "مرحله", "طبقه", "صفحه", "بلوک", "واحد", "قطعه", "نسخه", "ویرایش", "ردیف", "جلسه", "ایستگاه", "حدود", "تبصره", "فصل", "گرید", "هفته", "کیلومتر", "ساعات", "بیش", "منهای", "بالای", "زیر", "روی", "تا"}
APART = {"عقب", "جلو", "زودتر", "دیرتر", "بعد", "قبل", "پیش", "مانده", "باقی", "عقب‌تر", "جلوتر", "بیشتر", "کمتر"}
STATES = set("انجام مردود تأیید تایید رد ثبت ارسال تکمیل کامل آماده بسته باز لغو متوقف تعطیل ابلاغ امضا اعلام برگزار صادر نصب حل تمام شروع آغاز متوقف بررسی اصلاح تحویل پرداخت خریداری منتقل معرفی فعال خراب شلوغ ناقص موجود تصویب قطع وصل اجرا رها ترمیم".split())
TURNS = {"شد", "شده", "نشد", "نشده", "شود", "نشود", "می‌شود", "نمی‌شود", "می‌شوند", "شدند", "است", "نیست", "بود", "نبود", "کرد", "کنید", "می‌کند", "بوده", "هستند", "خواهد"}
MEASURES = {"کیلومتر", "متر", "درصد", "روز", "ماه", "نفر", "تن", "بار", "میلیمِتر", "milimetr", "kilometr", "metr", "bAr"}


# words that begin a new thought, and verbs after which «و» does
TURNING = {"که", "تا", "ولی", "اما", "زیرا", "چون", "اگر", "بنابراین", "البته", "همچنین", "هرچند"}
# words that belong to what follows them
LEADING = {"از", "به", "در", "با", "و", "بر", "برای", "تا", "یا", "که", "این", "آن", "هر", "هیچ", "چند", "اگر", "بی", "بدون", "هم", "نه", "یک", "خیلی", "بسیار", "حدود", "تقریباً"}
VERBS = {"است", "نیست", "شد", "شده", "نشد", "نشده", "بود", "نبود", "دارد", "ندارد", "کرد", "نکرد", "داد", "می‌شود", "نمی‌شود", "می‌کند", "می‌دهد", "رسید", "رسیده", "هستند", "شدند", "دارند", "کردند"}
DAYS_OF = {m for m, _ in MONTHS}


def measured(ws, i):
    """«طول خط ۱۲۵ کیلومتر»: the number is an amount, not the name of the line"""
    while i < len(ws) and ws[i].num:
        i += 1
    return i < len(ws) and (ws[i].fa in MEASURES or ws[i].sound in MEASURES)


def amount(ws, i):
    """«قطر لوله ۳۶ اینچ»: the number belongs to the diameter, not to the pipe; «فشار خط ۴۸ اینچ»: it is the name of the line"""
    j = i + 1
    while j < len(ws) and ws[j].num:
        j += 1
    inch = j < len(ws) and "inC" in (ws[j].sound or "")
    for w in reversed(ws[max(0, i - 3):i]):
        if w.after or w.num:
            return False
        if w.fa in ("قطر", "ضخامت") or not inch and w.fa in ("طول", "عرض", "عمق", "وزن", "ظرفیت", "فشار", "دما", "دمای", "ارتفاع", "فاصله", "مساحت", "سرعت"):
            return True
    return False


COUNTED = {"عقب‌ماندگی", "عقب‌افتادگی", "تأخیر", "تاخیر", "پیشرفت", "کار", "لوله", "طول", "قطر", "فشار"}
NEVER = {"و", "که", "را", "از", "به", "با", "در", "تا", "اما", "ولی", "اگر", "هم", "نیز", "است", "بود", "شد", "هست", "نیست", "این", "آن", "هر", "هیچ", "چند", "یک", "یا", "چه", "باید", "شاید", "نباید", "شده", "کرد", "دارد", "ندارد", "نشده", "می‌شود", "نمی‌شود", "کنید", "دارند", "هستند", "چرا", "آیا", "پس", "مگر", "وقتی", "بنابراین", "هنوز", "فقط", "امروز‌هم"}


def sounds(ws, model, engine):
    """fills the sounds of every word that has none"""
    for x, y in zip(ws, ws[1:]):
        if x.num and not x.after and y.fa in DAYS_OF:
            x.ez = True  # پانزدهِ مهر
    a = 0
    while a < len(ws):
        # the model reads a sentence; a very long one at a comma
        b, size = a, 0
        while b < len(ws) and size < 330:
            size += len(ws[b].fa) + 1; b += 1
            if size > 170 and ws[b - 1].after:
                break
        some = ws[a:b]; got = [""] * len(some); B = []
        if model and any(w.sound is None or w.ez is None for w in some):
            line = " ".join(w.fa + {",": "،", ";": "؛", "?": "؟", "!": "!", ":": ":", ".": "."}.get(w.after, "") for w in some)
            read = [re.sub(r"[^a-zA-Z?\-]", "", x) for x in re.sub(r"(?<=\w)[?](?=\s|$)", "", model(line)).split()]
            got, B = lay(some, [x for x in read if x and x != "?"])
        for i, w in enumerate(some):
            g = got[i]; m = re.search(r"-(ye|e)$", g); ez = bool(m); s = g[: m.start()] if m else g
            plain = re.sub("[\u064b-\u0652]", "", w.fa)
            s = s.replace("sh", "S").replace("ch", "C").replace("iyy", "iy").replace("ia", "iya")
            if w.sound is not None and g and not ez:
                # the sounds are known, the model only tells whether it is joined
                known, t = w.sound.replace("-", ""), g.replace("-", "")
                ez = t.endswith("eye" if known[-1] == "e" else "e") and len(t) > 2
            elif g and not ez and plain not in NEVER and re.search("(ا|و)ی$", plain) and re.search("[Aou]ye$", s) and len(plain) > 3:
                s, ez = s[:-2], True  # کارهای: the joining vowel is written
            elif g and not ez and plain not in NEVER and plain[-1:] == "ی" and re.search("i(y?e)$", s):
                s, ez = re.sub("y?e$", "", s), True
            elif ez and re.search("(ا|و)ی$", plain) and re.search("[Aou]ye$", s):
                s = s[:-2]
            if g and w.sound is None and w.ez is None and not ez and plain not in NEVER:
                # sometimes the model writes the joining vowel without its dash
                hard = re.search(r"[bcdfghjklmnpqrstvzSZCx]e$", s) and not re.search("[هة]$|ه\u200c", plain) and len(B[i]) > 2
                if hard:
                    s, ez = s[:-1], True
                elif s.endswith("eye") and plain.endswith("ه"):
                    s, ez = s[:-2], True
            if w.sound is None and s and far(B[i], bones_of(s)) <= 0.34 * len(B[i]) + 0.65:
                w.sound = s.replace("-", "") if Z in w.fa or " " not in s else s; w.from_ = w.from_ or "model"
            if s.endswith("eye") and ez and re.search("[هۀ]$", plain):
                s = s[:-2]  # دربارهٔ: one joining vowel is enough
                if w.from_ == "model":
                    w.sound = s
            if w.ez is None:
                nxt = some[i + 1] if i + 1 < len(some) else None
                w.ez = ez and not w.after and nxt is not None and plain not in NEVER and nxt.fa not in NEVER - {"این", "آن", "هر", "چند", "یک"} | APART and not (nxt.num and plain not in BEFORE_NUMBER) \
                    and not (i and some[i - 1].num and nxt.fa in COUNTED) and not (nxt.fa in STATES and i + 2 < len(some) and some[i + 2].fa in TURNS) and not (nxt.num and plain in ("لوله", "خط", "واحد", "قطعه", "ایستگاه") and measured(some, i + 1)) and not (nxt.num and amount(some, i))
            if w.sound is None:
                w.sound = engine(w.fa); w.from_ = "engine"
        a = b
    return ws


# ---------- sounds to the letters the voices were taught with ----------
IPA = {"a": "a", "A": "ɑ", "e": "e", "o": "o", "i": "i", "u": "uː", "S": "ʃ", "Z": "ʒ", "C": "tʃ", "j": "dʒ", "g": "ɡ", "q": "q1", "?": "ʔ", "y": "j"}
BACK = [("q1", "q"), ("ʃ", "S"), ("ʒ", "Z"), ("ɡ", "g"), ("ʔ", "?"), ("ɑ", "A"), ("æ", "a")]


def plain_sounds(ipa):
    """the engine's letters back to ours"""
    t = re.sub("[ˈˌː]", "", ipa).replace("tʃ", "C").replace("dʒ", "\1").replace("j", "y").replace("\1", "j")
    for a, b in BACK:
        t = t.replace(a, b)
    return re.sub(r"[^aAeoiubptdkgq?fvszSZxhCjmnlry ]", "", t)


def full(w):
    """the sounds of a word with its joining vowel"""
    s = w.sound.replace("-", "")
    if w.ez:
        last = s.replace("+o", "")[-1:]
        s = s + ("ye" if last in "aAeiou" else "e")
    if "+o" in s:
        s = s.replace("+o", "vo" if s.split("+o")[0][-1:] in "ou" else "yo" if s.split("+o")[0][-1:] in "aAei" else "o")
    return s


def letters(s, final_e=True, joined=False):
    """one word of sounds in the voice's letters, with the stress where the engine puts it: on the last syllable but one; a stem with an ending (مهم‌ترین) is stressed twice"""
    s = re.sub("^[?](?=[aAeoiu])", "", s); v = [i for i, c in enumerate(s) if c in "aAeoiu"]
    main = v[-2] if len(v) > 1 else (v[0] if v else -1); second = v[-4] if len(v) > 3 else -1; out = []
    for i, c in enumerate(s):
        if i == main:
            out.append("ˈ")
        elif i == second:
            out.append("ˈ" if joined else "ˌ")
        out.append(IPA.get(c, c))
        if c == "e" and final_e and i == len(s) - 1 or c == "e" and s[i + 1:] == "ye" or c == "i" and (i == 0 or s[i + 1:i + 2] == "y"):
            out.append("ː")
    return "".join(out)


class Reader:
    def __init__(self, model=None, espeak=None, book=None):
        self.model, self.espeak, self.book = model, espeak, book or Words(); self.known = {}

    def engine(self, fa):
        """how the voice engine itself reads one word"""
        return plain_sounds(self.own(fa)) or "?"

    def own(self, fa):
        if fa not in self.known:
            if len(self.known) > 5000:
                self.known.clear()
            say = lambda t: "".join("".join(x) for x in self.espeak("fa", t)).strip(" .,!?:;") if self.espeak else ""
            # little words (به، را، از، این) carry no stress inside a sentence, only when said alone
            inside = say(f"کار {fa} کار").split() if len(fa) < 5 and " " not in fa else []
            self.known[fa] = inside[1] if len(inside) == 3 else say(fa)
        return self.known[fa]

    def voice_letters(self, w):
        out = []
        whole, raw, fa = full(w).split(), w.sound.split(), w.fa.split()
        for i, s in enumerate(whole):
            silent = not w.ez if i == len(whole) - 1 else not re.search("-y?e$", raw[i])  # خطِ لوله: the joining vowel inside a phrase is short
            if len(whole) == 1 and w.from_ in ("model", "engine", "list") and re.match(f"[{LETTER}]", w.fa):
                # the very letters of the engine when it says the same: the voice knows them best
                own = self.own(w.fa + (KASRA if w.ez and w.fa[-1] not in "هٔ" + KASRA else "ٔ" if w.ez and w.fa[-1] == "ه" else ""))
                if plain_sounds(own).replace("?", "") == s.replace("?", "") and " " not in own:
                    out.append(own); continue
            out.append(letters(s, silent, "\u200c" in (fa[i] if len(fa) == len(whole) else "")))
        return " ".join(out)

    def sentences(self, text):
        """[[W]], one list for each sentence"""
        self.book.fresh(); out = []
        for sent in re.split(r"(?<=[؟!…])\s*|(?<=[^\d\s])\.(?=\s|$)|(?<=\d)\.(?=\s|$)|\n+", clean(text)):
            # the question mark and the like stay with their sentence
            if re.search(r"\w", sent or ""):
                ws = words_of(sent.strip(), self.book)
                if ws:
                    ws[-1].after = ws[-1].after if ws[-1].after in "?!" and ws[-1].after else "."
                    out.append(sounds(ws, self.model, self.engine))
        return out

    def chunks(self, text, size):
        """[(letters for the voice, how long to be silent after it)]: 1 after a sentence, 0.6 at a comma, 0.35 where a speaker takes breath, 0.2 where a sentence is parted
        because it is long. Parted where nothing is joined, so each part gets its own fall of the voice."""
        out = []
        for ws in self.sentences(text):
            part = []; length = 0; done = []
            for i, w in enumerate(ws):
                part.append(w); length += len(w.sound) + 1
                nxt = ws[i + 1] if i + 1 < len(ws) else None
                left = sum(len(x.sound) + 1 for x in ws[i + 1:])
                if not nxt:
                    break
                free = not w.ez and not w.num and w.from_ != "sign"
                if w.after and length >= 8 and left >= 6:
                    rest = 0.6
                elif free and length >= 22 and left >= 14 and (nxt.fa in TURNING or nxt.fa == "و" and w.fa in VERBS):
                    rest = 0.35
                elif length >= size * 1.4 or left >= 24 and length >= size * 0.7 and free and w.fa not in LEADING and nxt.fa not in VERBS and nxt.fa != "را":
                    rest = 0.2
                else:
                    continue
                done.append((part, rest)); part, length = [], 0
            if part:
                done.append((part, 1.0))
            out += [(" ".join(self.voice_letters(w) + w.after for w in p), rest) for p, rest in done]
        return out

    def told(self, text):
        """for people: the words as read, and the sounds"""
        rows = self.sentences(text)
        words = " ".join(re.sub("ه$", "هٔ", w.fa) + ("" if w.fa[-1] in "ه" + KASRA + "ٔ" else KASRA) + {",": "،", "?": "؟"}.get(w.after, w.after) if w.ez else w.fa + {",": "،", "?": "؟", ";": "؛"}.get(w.after, w.after) for ws in rows for w in ws)
        return words, " ".join(full(w) + w.after for ws in rows for w in ws)


def open_reader():
    from piper_tts.phonemize_espeak import EspeakPhonemizer
    path = os.path.join(HERE, "persian-g2p-tiny.safetensors"); model = None
    if os.path.exists(path):
        from g2p import G2P
        model = G2P(path)
    return Reader(model, EspeakPhonemizer().phonemize)


if __name__ == "__main__":
    r = open_reader()
    for line in ([" ".join(sys.argv[1:])] if len(sys.argv) > 1 else sys.stdin):
        if line.strip():
            fa, s = r.told(line); print("نوشته: ", line.strip()); print("خوانده:", fa); print("آوا:   ", s); print()
