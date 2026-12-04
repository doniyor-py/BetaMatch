def test_root_serves_the_frontend(client):
    response = client.get("/")

    assert response.status_code == 200
    assert "BetaMatch test page" in response.text


def test_invite_links_load_the_frontend(client):
    assert "BetaMatch test page" in client.get("/?room=ABC234").text


def test_api_routes_are_matched_before_the_frontend(client):
    assert client.get("/health").json() == {"status": "ok"}
    # A JSON 404 from the API, not the frontend's page.
    assert client.get("/rooms/ZZZZZZ").json() == {"detail": "Room not found"}
