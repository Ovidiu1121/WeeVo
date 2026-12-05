"""TikTok links. The first four tests are mobile/tests/tiktok.test.mjs, ported: both sides must agree."""

import asyncio

import httpx
import pytest

from app.tiktok import (
    TikTokVideo,
    canonical_url,
    find_tiktok_url,
    find_tiktok_urls,
    is_short_link,
    parse_video_id,
    resolve_short_link,
    text_without_links,
    tiktok_author,
    video_exists,
)

VIDEO_ID = "7048247216426945839"


def test_parse_video_id_reads_the_id_from_the_url_shapes_tiktok_uses():
    assert parse_video_id(f"https://www.tiktok.com/@cassandrazc/video/{VIDEO_ID}") == VIDEO_ID
    assert parse_video_id(f"https://www.tiktok.com/@cassandrazc/video/{VIDEO_ID}?lang=en") == VIDEO_ID
    assert parse_video_id(f"https://m.tiktok.com/v/{VIDEO_ID}.html") == VIDEO_ID
    assert parse_video_id(f"https://www.tiktok.com/player/v1/{VIDEO_ID}?autoplay=1") == VIDEO_ID
    assert parse_video_id(f"https://www.tiktok.com/embed/v2/{VIDEO_ID}") == VIDEO_ID


def test_parse_video_id_returns_none_when_the_id_is_not_in_the_url():
    assert parse_video_id("https://vm.tiktok.com/ZMabc123/") is None  # short link: resolved over the network
    assert parse_video_id(f"https://example.com/@x/video/{VIDEO_ID}") is None
    assert parse_video_id(f"https://nottiktok.com/@x/video/{VIDEO_ID}") is None
    assert parse_video_id("not a url") is None


def test_find_tiktok_url_picks_the_first_tiktok_link_out_of_shared_text():
    assert find_tiktok_url("https://vm.tiktok.com/ZMabc123/") == "https://vm.tiktok.com/ZMabc123/"
    assert (
        find_tiktok_url(f"Look what I found https://www.tiktok.com/@a/video/{VIDEO_ID} great")
        == f"https://www.tiktok.com/@a/video/{VIDEO_ID}"
    )
    assert find_tiktok_url("https://example.com/x and https://vt.tiktok.com/ZSabc/?k=1") == "https://vt.tiktok.com/ZSabc/?k=1"
    assert find_tiktok_url("look https://vm.tiktok.com/ZMabc123/.") == "https://vm.tiktok.com/ZMabc123/"
    assert find_tiktok_url("no link here") is None


def test_tiktok_author_reads_the_handle_when_the_url_has_one():
    assert tiktok_author("https://www.tiktok.com/@sabrinaescapes/video/7408647659143073057") == "@sabrinaescapes"
    assert tiktok_author("https://vm.tiktok.com/ZMabc123/") is None


def test_find_tiktok_urls_returns_every_link_once_and_only_tiktok_hosts():
    text = (
        f"A: https://www.tiktok.com/@a/video/{VIDEO_ID}, B: https://vm.tiktok.com/ZMb/ "
        f"and A again https://www.tiktok.com/@a/video/{VIDEO_ID} and https://tiktok.com.evil.example/@a/video/{VIDEO_ID}"
    )
    assert find_tiktok_urls(text) == [f"https://www.tiktok.com/@a/video/{VIDEO_ID}", "https://vm.tiktok.com/ZMb/"]


def test_short_links_are_recognised():
    assert is_short_link("https://vm.tiktok.com/ZMabc123/")
    assert is_short_link("https://vt.tiktok.com/ZSabc/?k=1")
    assert is_short_link("https://www.tiktok.com/t/ZTabc123/")
    assert not is_short_link(f"https://www.tiktok.com/@a/video/{VIDEO_ID}")
    assert not is_short_link("https://www.tiktok.com/?_r=1")
    assert not is_short_link("https://example.com/t/abc/")


def test_text_without_links_keeps_only_what_people_wrote():
    link = "https://vm.tiktok.com/ZMabc123/"
    assert text_without_links(f"Come here! {link}  it is at Spittelberg", [link]) == "Come here! it is at Spittelberg"
    assert text_without_links(link, [link]) == ""


def test_canonical_url_drops_tracking_parameters():
    assert canonical_url(TikTokVideo(VIDEO_ID, "@ana")) == f"https://www.tiktok.com/@ana/video/{VIDEO_ID}"
    assert canonical_url(TikTokVideo(VIDEO_ID, None)) == f"https://m.tiktok.com/v/{VIDEO_ID}.html"


def _run(handler, coroutine_factory):
    async def main():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            return await coroutine_factory(http)

    return asyncio.run(main())


def test_a_short_link_is_resolved_from_the_redirects_without_fetching_the_video_page():
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        if request.url.host == "vm.tiktok.com":
            return httpx.Response(301, headers={"Location": "https://vt.tiktok.com/ZSnext/"})
        if request.url.host == "vt.tiktok.com":
            return httpx.Response(302, headers={"Location": f"https://www.tiktok.com/@ana.m/video/{VIDEO_ID}?_r=1"})
        raise AssertionError(f"Unexpected request to {request.url}")

    video = _run(handler, lambda http: resolve_short_link(http, "https://vm.tiktok.com/ZMabc/"))
    assert video == TikTokVideo(VIDEO_ID, "@ana.m")
    assert requested == ["https://vm.tiktok.com/ZMabc/", "https://vt.tiktok.com/ZSnext/"]


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(302, headers={"Location": "https://www.tiktok.com/?_r=1"}),  # what TikTok does for a bad link
        httpx.Response(302, headers={"Location": "https://example.com/somewhere"}),
        httpx.Response(404),
    ],
)
def test_a_short_link_that_leads_to_no_video_gives_none(response):
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        return response

    assert _run(handler, lambda http: resolve_short_link(http, "https://vm.tiktok.com/ZMabc/")) is None
    assert requested == ["https://vm.tiktok.com/ZMabc/"]  # the home page is never fetched


def test_a_network_error_while_resolving_gives_none():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    assert _run(handler, lambda http: resolve_short_link(http, "https://vm.tiktok.com/ZMabc/")) is None


@pytest.mark.parametrize(
    ("response", "exists"),
    [
        (httpx.Response(200, json={"type": "video", "embed_product_id": VIDEO_ID}), True),
        (httpx.Response(400, json={"message": "Something went wrong", "code": 400}), False),
        (httpx.Response(404), False),
        (httpx.Response(200, json={"type": "rich"}), False),  # a profile, not a video
        (httpx.Response(503), True),  # TikTok down: keep the clip
    ],
)
def test_oembed_check(response, exists):
    seen: list[httpx.URL] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        return response

    url = f"https://www.tiktok.com/@ana/video/{VIDEO_ID}"
    assert _run(handler, lambda http: video_exists(http, url)) is exists
    assert seen[0].host == "www.tiktok.com" and seen[0].path == "/oembed"
    assert seen[0].params["url"] == url


def test_oembed_unreachable_keeps_the_clip():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    assert _run(handler, lambda http: video_exists(http, f"https://www.tiktok.com/@a/video/{VIDEO_ID}")) is True
