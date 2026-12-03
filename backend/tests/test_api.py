from conftest import M1_GOOD, M2_GOOD, M3_GOOD


def start(client, email="cand@example.com"):
    r = client.post("/api/attempts", json={"name": "Test Candidate", "email": email})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_scenario_has_no_answer_key(client):
    body = client.get("/api/scenario").text
    for leak in ('"key_lines"', '"decoy_lines"', '"answer"', '"containment_points"', '"evidence_weights"'):
        assert leak not in body
    rub = client.get("/api/rubric").json()
    assert "dlp_monitor" not in str(rub)
    assert {s["id"] for s in rub["skills"]} == {"triage", "compliance", "communication"}


def test_validation_errors(client):
    aid = start(client)
    assert client.post("/api/attempts", json={"name": "X", "email": "bad"}).status_code == 422
    assert client.put(f"/api/attempts/{aid}/flags", json={"evidence_id": "E99", "line_no": 1, "flagged": True}).status_code == 422
    assert client.put(f"/api/attempts/{aid}/flags", json={"evidence_id": "E1", "line_no": 999, "flagged": True}).status_code == 422
    assert client.put(f"/api/attempts/{aid}/triage/F1", json={"classification": "maybe"}).status_code == 422
    assert client.put(f"/api/attempts/{aid}/compliance/C1", json={"answer": ["yes", "no"]}).status_code == 422
    assert client.put(f"/api/attempts/{aid}/containment", json={"action_ids": ["Z1"]}).status_code == 422
    assert client.post(f"/api/attempts/{aid}/messages/M4/respond", json={"action": "forward", "forward_to": "ceo"}).status_code == 422
    assert client.get("/api/attempts/nope").status_code == 404


def test_full_flow_and_persistence(client):
    aid = start(client, "flow@example.com")
    ev = [{"type": "open_evidence", "target": f"E{i}"} for i in range(1, 10)]
    ev += [{"type": "tab_hidden"}, {"type": "paste_blocked", "target": "M1"}]
    assert client.post(f"/api/attempts/{aid}/events", json={"events": ev}).json()["recorded"] == 11

    key = {"E1": [6, 8, 10], "E2": [3, 5, 6, 8, 10], "E3": [5, 6, 7], "E7": [1], "E8": [2, 3]}
    for e, lines in key.items():
        for ln in lines:
            client.put(f"/api/attempts/{aid}/flags", json={"evidence_id": e, "line_no": ln, "flagged": True})
    # flag then unflag a decoy: should not count
    client.put(f"/api/attempts/{aid}/flags", json={"evidence_id": "E2", "line_no": 9, "flagged": True})
    client.put(f"/api/attempts/{aid}/flags", json={"evidence_id": "E2", "line_no": 9, "flagged": False})

    tri = {"F1": ("true_positive", "critical", ["E1", "E2", "E7"]), "F2": ("true_positive", "high", ["E2", "E3"]),
           "F3": ("false_positive", "low", ["E4", "E5"]), "F4": ("false_positive", "low", ["E9"]),
           "F5": ("true_positive", "high", ["E2", "E7"])}
    for fid, (c, s, e) in tri.items():
        r = client.put(f"/api/attempts/{aid}/triage/{fid}", json={"classification": c, "severity": s, "linked_evidence": e})
        assert r.status_code == 200
    client.put(f"/api/attempts/{aid}/containment", json={"action_ids": ["A1", "A2", "H1"]})
    client.put(f"/api/attempts/{aid}/containment", json={"action_ids": [f"A{i}" for i in range(1, 9)]})

    ans = {"C1": ["yes"], "C2": ["cert_in", "rbi", "dpb", "data_principals"], "C3": ["6h"], "C4": ["72h"],
           "C5": ["3.2", "4.1"], "C6": ["dlp_monitor"], "C7": ["restricted"]}
    for q, a in ans.items():
        assert client.put(f"/api/attempts/{aid}/compliance/{q}", json={"answer": a}).status_code == 200

    for mid, body in (("M1", M1_GOOD), ("M2", M2_GOOD), ("M3", M3_GOOD)):
        assert client.post(f"/api/attempts/{aid}/messages/{mid}/respond", json={"action": "reply", "body": body}).status_code == 201
    assert client.post(f"/api/attempts/{aid}/messages/M4/respond",
                       json={"action": "forward", "forward_to": "corporate_comms"}).status_code == 201
    assert client.post(f"/api/attempts/{aid}/messages/M4/respond",
                       json={"action": "forward", "forward_to": "corporate_comms"}).status_code == 409

    state = client.get(f"/api/attempts/{aid}").json()
    assert len(state["flags"]) == 14 and state["containment"] == [f"A{i}" for i in range(1, 9)]
    assert state["opened_evidence"] == [f"E{i}" for i in range(1, 10)]

    res = client.post(f"/api/attempts/{aid}/submit")
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["level"] == "Expert" and out["overall_score"] >= 95
    assert out["integrity"]["tab_switches"] == 1 and out["integrity"]["paste_attempts"] == 1
    assert [s["skill_id"] for s in out["skills"]] == ["triage", "compliance", "communication"]

    assert client.post(f"/api/attempts/{aid}/submit").status_code == 409
    assert client.put(f"/api/attempts/{aid}/containment", json={"action_ids": []}).status_code == 409
    assert client.get(f"/api/attempts/{aid}/result").json()["overall_score"] == out["overall_score"]
    actions = client.get(f"/api/attempts/{aid}/actions").json()
    assert actions[0]["type"] == "attempt_started" and actions[-1]["type"] == "attempt_submitted"


def test_timestamps_are_timezone_aware(client):
    aid = start(client, "tz@example.com")
    ts = client.get(f"/api/attempts/{aid}").json()["started_at"]
    assert ts.endswith("Z") or ts.endswith("+00:00")
