"""Traceable lyric sources. Import candidates never mutate a project."""
import hashlib
import json
import re
import unicodedata
from urllib.parse import urlencode, urljoin, urlsplit

from .errors import EngineError


PROVIDER_VERSION = "utaten-html-1"
MAX_PAGE_BYTES = 2 * 1024 * 1024


def validate_utaten_url(url):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or parsed.netloc != "utaten.com"
            or parsed.fragment or not (re.fullmatch(r"/lyric/[A-Za-z0-9]+/", parsed.path)
                                      or parsed.path in ("/lyric/search", "/search"))):
        raise EngineError("SOURCE_URL_INVALID", "Expected an HTTPS UtaTen lyric or search URL")
    return url


def search_url(title, artist=None):
    if not title.strip():
        raise EngineError("INPUT_INVALID", "A title is needed for website search; use audio transcription otherwise")
    if artist:
        params = {"title": title.strip(), "artist_name": artist.strip()}
    else:
        params = {"layout_search_text": title.strip(), "layout_search_type": "title"}
    return "https://utaten.com/search?" + urlencode(params)


def fetch_page(url):
    """Bounded public-page request; validate each redirect before following it."""
    import requests
    validate_utaten_url(url)
    current = url
    try:
        for _ in range(4):
            with requests.get(current, timeout=(5, 20), allow_redirects=False, stream=True,
                              headers={"User-Agent": "KanaStudio/0.0.1 (local lyric import)"}) as response:
                if 300 <= response.status_code < 400:
                    target = urljoin(current, response.headers.get("Location", ""))
                    # UtaTen also redirects search to its public /search/=/... URL.
                    parsed = urlsplit(target)
                    if (parsed.scheme == "https" and parsed.netloc == "utaten.com"
                            and parsed.path.startswith("/search/=/") and not parsed.fragment):
                        current = target
                    else:
                        current = validate_utaten_url(target)
                    continue
                response.raise_for_status()
                if "text/html" not in response.headers.get("Content-Type", ""):
                    raise EngineError("SOURCE_LAYOUT_CHANGED", "Source did not return HTML")
                body = bytearray()
                for chunk in response.iter_content(65536):
                    body.extend(chunk)
                    if len(body) > MAX_PAGE_BYTES:
                        raise EngineError("SOURCE_TOO_LARGE", "Lyric source exceeded size limit")
                if not body.strip():
                    raise EngineError("SOURCE_EMPTY_RESPONSE", "Website returned an empty response, not a verified no-match result")
                return bytes(body).decode("utf-8-sig"), current
    except requests.RequestException as exc:
        raise EngineError("SOURCE_NETWORK_FAILED", f"Lyric request failed: {type(exc).__name__}") from exc
    raise EngineError("SOURCE_REDIRECT_LIMIT", "Too many lyric source redirects")


def _soup(html):
    from bs4 import BeautifulSoup
    if not html.strip():
        raise EngineError("SOURCE_EMPTY_RESPONSE", "Empty HTML is not a no-match result")
    return BeautifulSoup(html, "html.parser")


def parse_search(html):
    """Only scoped search rows count, never recommendations elsewhere on page."""
    soup = _soup(html)
    # Verified in the live browser: no-match pages still contain new-song links.
    heading = soup.find(["h2", "h3"], string=lambda s: s and s.strip() == "検索結果")
    if heading:
        following = heading.find_next_sibling()
        if following and "ごめんなさい。歌詞が見つかりませんでした。" in following.get_text():
            return []
    result_root = soup.select_one(".searchResult, .searchResultList")
    if result_root is None:
        raise EngineError("SOURCE_LAYOUT_CHANGED", "Recognized search results container missing")
    found = {}
    for row in result_root.select("tr, li"):
        link = row.select_one('a[href^="/lyric/"]')
        if link is None or not re.fullmatch(r"/lyric/[A-Za-z0-9]+/", link.get("href", "")):
            continue
        url = validate_utaten_url(urljoin("https://utaten.com", link["href"]))
        artist = row.select_one('a[href^="/artist/"]')
        title = link.get_text(" ", strip=True)
        if title:
            found[url] = {"title": title, "artist": artist.get_text(" ", strip=True) if artist else None,
                          "url": url, "confirmed": False}
    if not found and not result_root.select_one(".noResult, .noResults"):
        raise EngineError("SOURCE_LAYOUT_CHANGED", "No recognized rows or explicit no-result marker")
    return list(found.values())


def parse_detail(html, url):
    """Read visible lyric DOM and ruby spans; ignore romanization and JSON-LD lyrics."""
    from bs4 import NavigableString, Comment
    validate_utaten_url(url)
    soup = _soup(html)
    containers = soup.select(".lyricBody .hiragana")
    if len(containers) != 1:
        raise EngineError("SOURCE_LAYOUT_CHANGED", "Expected exactly one hiragana lyric container")
    metadata = None
    for node in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(node.string or node.get_text())
        except (ValueError, TypeError):
            continue
        values = data if isinstance(data, list) else [data]
        metadata = next((v for v in values if isinstance(v, dict) and v.get("@type") == "MusicComposition"), metadata)
    if not metadata or not metadata.get("name"):
        raise EngineError("SOURCE_LAYOUT_CHANGED", "Song metadata missing")
    canonical = soup.select_one('link[rel="canonical"]')
    if canonical and canonical.get("href") != url:
        raise EngineError("SOURCE_MISMATCH", "Canonical song URL differs from requested detail")

    lines, text, readings = [], "", []
    paragraph_break = False

    def flush():
        nonlocal text, readings, paragraph_break
        leading = len(text) - len(text.lstrip())
        surface = text.strip()
        if surface:
            lines.append({"id": f"lyric-{len(lines)}", "surface": surface,
                          "paragraphBreakBefore": paragraph_break,
                          "readings": [{**r, "start": r["start"]-leading, "end": r["end"]-leading} for r in readings]})
            paragraph_break = False
        else:
            paragraph_break = bool(lines)
        text, readings = "", []

    def walk(node):
        nonlocal text
        if isinstance(node, Comment):
            return
        if isinstance(node, NavigableString):
            # HTML source indentation is not a lyric line break; <br> is.
            value = str(node)
            text += unicodedata.normalize("NFC", re.sub(r"[\t\r\n]+", "", value))
            return
        if node.name == "br":
            flush()
        elif node.name in ("script", "style", "rt", "rp") or "rt" in node.get("class", []):
            return
        elif node.name == "ruby" or "ruby" in node.get("class", []):
            rb, rt = node.select_one("rb, .rb"), node.select_one("rt, .rt")
            if rb is None or rt is None:
                raise EngineError("SOURCE_LAYOUT_CHANGED", "Ruby base/reading pair missing")
            base = unicodedata.normalize("NFC", rb.get_text())
            reading = unicodedata.normalize("NFC", rt.get_text().strip())
            if not base or not reading or "\n" in base:
                raise EngineError("SOURCE_LAYOUT_CHANGED", "Invalid ruby text")
            readings.append({"start": len(text), "end": len(text)+len(base), "reading": reading,
                             "confirmed": False, "locked": False})
            text += base
        else:
            for child in node.children:
                walk(child)
    walk(containers[0])
    flush()
    if not lines:
        raise EngineError("SOURCE_LAYOUT_CHANGED", "No lyric lines found")
    return {"source": "utaten", "providerVersion": PROVIDER_VERSION, "url": url,
            "title": metadata["name"],
            "artist": metadata.get("recordedAs", {}).get("byArtist", {}).get("name"),
            "htmlSha256": hashlib.sha256(html.encode()).hexdigest(),
            "confirmed": False, "lines": lines}
