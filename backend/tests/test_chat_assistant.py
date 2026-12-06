"""The chat AI assistant (brief §16.2): rule gate, LLM path, dedup, accept / dismiss, live events, privacy."""

import json
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest

from app import chat_assistant, llm
from app.models import Message


def _send(client, trip, headers, text):
    response = client.post(f"/trips/{trip['id']}/messages", json={"text": text}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def _messages(client, trip, headers):
    return client.get(f"/trips/{trip['id']}/messages", headers=headers).json()


def _cards(client, trip, headers):
    return [m for m in _messages(client, trip, headers) if m["kind"] == "assistant"]


@pytest.mark.parametrize(
    ("text", "question"),
    [
        ("do u wanna go to the Albertina museum?", "Going to the Albertina museum?"),
        ("let's go ice skating tonight", "Going ice skating tonight?"),
        ("should we book Cafe Sacher?", "Booking Cafe Sacher?"),
        ("how about visiting Schonbrunn", "Visiting Schonbrunn?"),
        ("anyone up for trying the Christmas market punch?", "Trying the Christmas market punch?"),
    ],
)
def test_rules_build_the_question(text, question):
    assert chat_assistant.rule_question(text) == question


@pytest.mark.parametrize(
    "text",
    ["I'm going to sleep", "the museum was closed", "ok", "https://vm.tiktok.com/ZMabc123/", "where are you?",
     "let's go home", "do you want to go?", "let's go https://vm.tiktok.com/ZMabc123/"],
)
def test_rules_ignore_other_messages(text):
    assert chat_assistant.rule_question(text) is None


def test_a_proposal_gets_an_assistant_card(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={ana['Authorization'].removeprefix('Bearer ')}") as live:
        sent = _send(client, trip, ana, "do u wanna go to the Albertina museum?")
        assert live.receive_json()["message"]["id"] == sent["id"]
        event = live.receive_json()
    assert event["type"] == "message_created"
    card = event["message"]
    assert card["kind"] == "assistant" and card["user"] is None
    assert card["text"] == 'Sounds like something to vote on. Start a poll: "Going to the Albertina museum?"'
    assert card["payload"] == {
        "action": "poll", "question": "Going to the Albertina museum?", "options": ["Yes", "No"],
        "status": "open", "poll_id": None,
    }
    assert _cards(client, trip, bogdan) == [card]
    assert [m["id"] for m in _messages(client, trip, bogdan)] == [sent["id"], card["id"]]


def test_other_messages_get_no_card_and_the_assistant_does_not_answer_itself(client, make_group):
    trip, (ana,) = make_group("Ana")
    for text in ("ok", "I'm going to sleep", "https://vm.tiktok.com/ZMabc123/"):
        _send(client, trip, ana, text)
    assert _cards(client, trip, ana) == []
    _send(client, trip, ana, "let's go ice skating tonight")
    assert len(_cards(client, trip, ana)) == 1  # the card's own text ("Start a poll...") triggers nothing


def test_no_second_proposal_for_an_open_proposal_or_poll(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    _send(client, trip, ana, "let's go ice skating tonight")
    _send(client, trip, bogdan, "LET'S GO ICE SKATING TONIGHT")
    assert len(_cards(client, trip, ana)) == 1

    card = _cards(client, trip, ana)[0]
    assert client.post(f"/trips/{trip['id']}/messages/{card['id']}/accept", headers=ana).status_code == 200
    _send(client, trip, bogdan, "let's go ice skating tonight")
    assert len(_cards(client, trip, ana)) == 1  # the poll is open

    _send(client, trip, ana, "should we book Cafe Sacher?")
    sacher = _cards(client, trip, ana)[1]
    client.post(f"/trips/{trip['id']}/messages/{sacher['id']}/dismiss", headers=ana)
    _send(client, trip, ana, "should we book Cafe Sacher?")
    assert len(_cards(client, trip, ana)) == 3  # dismissed proposals no longer block


def test_accept_creates_one_poll_and_is_idempotent(client, make_group):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    _send(client, trip, ana, "should we book Cafe Sacher?")
    card = _cards(client, trip, ana)[0]
    url = f"/trips/{trip['id']}/messages/{card['id']}/accept"
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={ana['Authorization'].removeprefix('Bearer ')}") as live:
        first = client.post(url, headers=bogdan)
        events = [live.receive_json(), live.receive_json()]
    assert first.status_code == 200, first.text
    poll = first.json()
    assert poll["question"] == "Booking Cafe Sacher?"
    assert [o["label"] for o in poll["options"]] == ["Yes", "No"]
    assert (poll["kind"], poll["is_anonymous"], poll["status"]) == ("activity", True, "open")
    delta = datetime.fromisoformat(poll["deadline"]) - datetime.fromisoformat(poll["created_at"])
    assert timedelta(hours=23, minutes=59) < delta < timedelta(hours=24, minutes=1)
    assert [e["type"] for e in events] == ["poll_created", "message_updated"]
    assert events[1]["message"]["payload"]["status"] == "accepted"
    assert events[1]["message"]["payload"]["poll_id"] == poll["id"]

    again = client.post(url, headers=cristi)
    assert again.status_code == 200 and again.json()["id"] == poll["id"]
    assert len(client.get(f"/trips/{trip['id']}/polls", headers=ana).json()) == 1
    assert _cards(client, trip, ana)[0]["payload"]["status"] == "accepted"
    # Dismissing an accepted proposal changes nothing.
    assert client.post(f"/trips/{trip['id']}/messages/{card['id']}/dismiss", headers=ana).json()["payload"]["status"] == "accepted"


def test_two_member_trip_poll_is_not_anonymous(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    _send(client, trip, ana, "should we book Cafe Sacher?")
    card = _cards(client, trip, ana)[0]
    poll = client.post(f"/trips/{trip['id']}/messages/{card['id']}/accept", headers=ana).json()
    assert poll["is_anonymous"] is False


def test_dismiss_is_idempotent_and_blocks_accept(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    _send(client, trip, ana, "should we book Cafe Sacher?")
    card = _cards(client, trip, ana)[0]
    url = f"/trips/{trip['id']}/messages/{card['id']}"
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={ana['Authorization'].removeprefix('Bearer ')}") as live:
        first = client.post(f"{url}/dismiss", headers=bogdan)
        event = live.receive_json()
    assert first.status_code == 200 and first.json()["payload"]["status"] == "dismissed"
    assert event["type"] == "message_updated" and event["message"] == first.json()
    assert client.post(f"{url}/dismiss", headers=ana).json()["payload"]["status"] == "dismissed"
    assert client.post(f"{url}/accept", headers=ana).status_code == 409
    assert client.get(f"/trips/{trip['id']}/polls", headers=ana).json() == []


def test_only_members_and_only_proposals(client, make_group, make_guest):
    trip, (ana,) = make_group("Ana")
    plain = _send(client, trip, ana, "hello")
    _send(client, trip, ana, "should we book Cafe Sacher?")
    card = _cards(client, trip, ana)[0]
    dan = make_guest("Dan")
    for action in ("accept", "dismiss"):
        assert client.post(f"/trips/{trip['id']}/messages/{card['id']}/{action}", headers=dan).status_code == 404
        assert client.post(f"/trips/{trip['id']}/messages/{plain['id']}/{action}", headers=ana).status_code == 404
        assert client.post(f"/trips/{trip['id']}/messages/999999/{action}", headers=ana).status_code == 404
    assert client.post(f"/trips/{trip['id']}/messages/{card['id']}/accept").status_code == 401
    assert _cards(client, trip, ana)[0]["payload"]["status"] == "open"


def _use_llm(client, monkeypatch, answer):
    client.app.state.settings = client.app.state.settings.model_copy(
        update={"network_enabled": True, "gemini_api_key": "key", "gemini_model": "model"}
    )
    calls = []

    async def fake(_settings, prompt, config):
        calls.append((prompt, config))
        return SimpleNamespace(parsed=None, text=answer(prompt))

    monkeypatch.setattr(llm, "_generate", fake)
    return calls


def test_llm_question_is_used_and_sees_only_text_and_destination(client, make_group, monkeypatch):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    client.put(f"/trips/{trip['id']}/budget", json={"max_amount": 4321}, headers=bogdan)
    calls = _use_llm(client, monkeypatch, lambda _: json.dumps({
        "is_proposal": True, "poll_question": "Visit the Albertina museum", "place_name": "Albertina",
        "options": ["Yes", "No", "Maybe"], "confidence": 0.9}))
    _send(client, trip, ana, "do u wanna go to the Albertina museum?")
    card = _cards(client, trip, ana)[0]
    assert card["payload"]["question"] == "Visit the Albertina museum?"
    assert card["payload"]["options"] == ["Yes", "No", "Maybe"]
    prompt, config = calls[0]
    assert "Albertina museum" in prompt and trip["destination"] in prompt
    assert "4321" not in prompt and "Bogdan" not in prompt and "Ana" not in prompt
    assert config["http_options"]["timeout"] == chat_assistant.LLM_TIMEOUT_MS


@pytest.mark.parametrize(
    "answer",
    [{"is_proposal": False, "confidence": 0.99}, {"is_proposal": True, "poll_question": "Going?", "confidence": 0.59}],
)
def test_llm_can_veto_a_proposal(client, make_group, monkeypatch, answer):
    trip, (ana,) = make_group("Ana")
    _use_llm(client, monkeypatch, lambda _: json.dumps(answer))
    _send(client, trip, ana, "should we book Cafe Sacher?")
    assert _cards(client, trip, ana) == []


def test_llm_failure_falls_back_to_the_rules(client, make_group, monkeypatch):
    trip, (ana,) = make_group("Ana")
    _use_llm(client, monkeypatch, lambda _: "not json")
    _send(client, trip, ana, "should we book Cafe Sacher?")
    assert _cards(client, trip, ana)[0]["payload"]["question"] == "Booking Cafe Sacher?"


def test_llm_is_not_asked_about_non_candidates(client, make_group, monkeypatch):
    trip, (ana,) = make_group("Ana")
    calls = _use_llm(client, monkeypatch, lambda _: "{}")
    _send(client, trip, ana, "the museum was closed")
    assert calls == []


@pytest.mark.parametrize(
    ("text", "question"),
    [
        ("vreti la disneyland?", "Going to Disneyland?"),
        ("i saw a nice activity to do which is ice skating inside the palace, what do you guys think?",
         "Ice skating at the palace?"),
    ],
)
def test_llm_judges_proposals_the_rules_miss(client, make_group, monkeypatch, text, question):
    trip, (ana,) = make_group("Ana")
    calls = _use_llm(client, monkeypatch, lambda _: json.dumps({
        "is_proposal": True, "poll_question": question, "options": ["Yes", "No"], "confidence": 0.9}))
    _send(client, trip, ana, text)
    assert len(calls) == 1
    assert _cards(client, trip, ana)[0]["payload"]["question"] == question


def test_a_choice_question_becomes_a_poll_with_those_options(client, make_group, monkeypatch):
    trip, (ana,) = make_group("Ana")
    _use_llm(client, monkeypatch, lambda _: json.dumps({
        "is_proposal": True, "poll_question": "Which hotel?", "options": ["100 lei", "200 lei", "300 lei"],
        "confidence": 0.9}))
    _send(client, trip, ana, "do you want the hotel for 100 lei or 200 lei or 300 lei?")
    card = _cards(client, trip, ana)[0]
    assert card["payload"]["options"] == ["100 lei", "200 lei", "300 lei"]
    assert card["text"].endswith('"Which hotel?" (100 lei / 200 lei / 300 lei)')


def test_the_chat_hears_when_the_ai_is_thinking(client, make_group, monkeypatch):
    trip, (ana,) = make_group("Ana")
    _use_llm(client, monkeypatch, lambda _: json.dumps({
        "is_proposal": True, "poll_question": "Going to Disneyland?", "options": ["Yes", "No"], "confidence": 0.9}))
    token = ana["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={token}") as live:
        sent = _send(client, trip, ana, "vreti la disneyland?")
        events = [live.receive_json() for _ in range(4)]
    types = [(e["type"], e.get("thinking")) for e in events]
    assert types == [("message_created", None), ("assistant_thinking", True), ("assistant_thinking", False),
                     ("message_created", None)]
    assert events[1]["message_id"] == sent["id"] and events[1]["trip_id"] == trip["id"]


def test_without_the_llm_only_the_rules_propose(client, make_group, monkeypatch):
    trip, (ana,) = make_group("Ana")
    _use_llm(client, monkeypatch, lambda _: "not json")
    _send(client, trip, ana, "vreti la disneyland?")
    assert _cards(client, trip, ana) == []


@pytest.mark.parametrize(
    ("text", "llm_on", "expected"),
    [
        ("vreti la disneyland?", True, True),
        ("vreti la disneyland?", False, False),
        ("ice skating at the palace, I think it is a great idea", True, True),
        ("do u wanna go to the Albertina museum?", False, True),
        ("ok", True, False),
        ("https://www.tiktok.com/@x/video/1", True, False),
        ("the museum was closed", True, False),
    ],
)
def test_gate(text, llm_on, expected):
    assert chat_assistant.is_candidate(text, llm_on=llm_on) is expected


def test_digest_ignores_assistant_messages(client, make_group, run_db):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    _send(client, trip, ana, "should we book Cafe Sacher?")
    assert len(_cards(client, trip, bogdan)) == 1
    response = client.get(f"/trips/{trip['id']}/digest", headers=bogdan)
    assert response.status_code == 200, response.text
