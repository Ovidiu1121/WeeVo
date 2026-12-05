"""TikTok links (brief §10): find them in a chat message, read the video id, resolve short links, check with oEmbed.

The parsing is a port of mobile/src/tiktok.ts (same regexes, same test cases in tests/test_tiktok.py).
Only tiktok.com and its subdomains count. We never read TikTok's pages: a short link is resolved from the
`Location` headers of its redirects, and oEmbed is TikTok's official endpoint.
"""

import logging
import re
from dataclasses import dataclass
from urllib.parse import urljoin

import httpx

log = logging.getLogger(__name__)

URL_IN_TEXT = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
TRAILING_PUNCTUATION = re.compile(r"[.,;:!?)\]]+$")
SCHEME_AND_HOST = re.compile(r"^https?://[^/?#]+", re.IGNORECASE)
HOST = re.compile(r"^https?://(?:[^@/?#]*@)?([^:/?#]+)", re.IGNORECASE)
VIDEO_ID_IN_PATH = re.compile(r"/(?:video|v|player/v1|embed/v2|embed)/(\d{8,25})(?:[/?#.]|$)")
# re.ASCII: JavaScript's \w is ASCII-only, and TikTok handles are too.
AUTHOR_IN_URL = re.compile(r"/(@[\w.]+)", re.ASCII)
SHORT_LINK_HOSTS = {"vm.tiktok.com", "vt.tiktok.com"}
SHORT_LINK_PATH = re.compile(r"^/t/[\w-]+/?$", re.ASCII)

OEMBED_URL = "https://www.tiktok.com/oembed"
MAX_REDIRECTS = 5


@dataclass(frozen=True)
class TikTokVideo:
    video_id: str
    author: str | None  # "@handle", when the URL has one


def host_of(url: str) -> str | None:
    match = HOST.match(url)
    return match.group(1).lower() if match else None


def is_tiktok_url(url: str) -> bool:
    host = host_of(url)
    return host is not None and (host == "tiktok.com" or host.endswith(".tiktok.com"))


def find_tiktok_urls(text: str) -> list[str]:
    """Every TikTok link in a message, in order, without duplicates and without trailing punctuation."""
    found: list[str] = []
    for match in URL_IN_TEXT.finditer(text):
        url = TRAILING_PUNCTUATION.sub("", match.group(0))
        if is_tiktok_url(url) and url not in found:
            found.append(url)
    return found


def find_tiktok_url(text: str) -> str | None:
    """The first TikTok link in a text, or None."""
    urls = find_tiktok_urls(text)
    return urls[0] if urls else None


def parse_video_id(url: str) -> str | None:
    """The numeric video id, when the URL contains it. Short links (vm./vt.tiktok.com) return None."""
    if not is_tiktok_url(url):
        return None
    match = VIDEO_ID_IN_PATH.search(SCHEME_AND_HOST.sub("", url))
    return match.group(1) if match else None


def tiktok_author(url: str) -> str | None:
    """"@handle" from a full video URL, or None."""
    if not is_tiktok_url(url):
        return None
    match = AUTHOR_IN_URL.search(url)
    return match.group(1) if match else None


def is_short_link(url: str) -> bool:
    """vm.tiktok.com/…, vt.tiktok.com/… and tiktok.com/t/…: links that only redirect to the video."""
    host = host_of(url)
    if host in SHORT_LINK_HOSTS:
        return True
    path = SCHEME_AND_HOST.sub("", url).split("?")[0].split("#")[0]
    return host in {"tiktok.com", "www.tiktok.com", "m.tiktok.com"} and bool(SHORT_LINK_PATH.match(path))


def video_from_url(url: str) -> TikTokVideo | None:
    video_id = parse_video_id(url)
    return TikTokVideo(video_id, tiktok_author(url)) if video_id else None


def canonical_url(video: TikTokVideo) -> str:
    """A clean link to the video, without tracking parameters."""
    if video.author:
        return f"https://www.tiktok.com/{video.author}/video/{video.video_id}"
    return f"https://m.tiktok.com/v/{video.video_id}.html"


def text_without_links(text: str, links: list[str]) -> str:
    """The message without its TikTok links: what the AI reads (brief §11) and the feed shows as the caption."""
    for link in links:
        text = text.replace(link, " ")
    return " ".join(text.split())


async def resolve_short_link(http: httpx.AsyncClient, url: str) -> TikTokVideo | None:
    """Follows the redirects of a short link, one hop at a time, until a URL with a video id.
    Only short links are requested and only their `Location` headers are read: no TikTok page is fetched.
    A short link that leads anywhere else (the home page, for a link that doesn't exist) gives None."""
    current = url
    for _ in range(MAX_REDIRECTS):
        video = video_from_url(current)
        if video:
            return video
        if not is_short_link(current):
            return None
        try:
            response = await http.get(current, follow_redirects=False)
        except httpx.HTTPError:
            log.info("Could not resolve the TikTok short link %s", url, exc_info=True)
            return None
        location = response.headers.get("location")
        if not response.is_redirect or not location:
            return None
        current = urljoin(current, location)
        if not is_tiktok_url(current):
            return None
    return video_from_url(current)


async def video_exists(http: httpx.AsyncClient, url: str) -> bool:
    """Checks the link with TikTok's oEmbed. A 4xx means TikTok doesn't know it as a video, so we skip it.
    oEmbed doesn't detect deleted videos (it answers 200 for any well-formed id; the player shows the error
    screen then). When TikTok can't be reached we keep the clip rather than lose it."""
    try:
        response = await http.get(OEMBED_URL, params={"url": url})
    except httpx.HTTPError:
        log.info("TikTok oEmbed unreachable for %s; keeping the clip", url, exc_info=True)
        return True
    if 400 <= response.status_code < 500:
        return False
    if response.status_code != 200:
        return True
    try:
        data = response.json()
    except ValueError:
        return True
    return not isinstance(data, dict) or data.get("type", "video") == "video"
