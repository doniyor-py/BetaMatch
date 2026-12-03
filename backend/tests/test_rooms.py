from app.rooms import CODE_ALPHABET, CODE_LENGTH


def create_room(client, name="Ann"):
    response = client.post("/rooms", json={"name": name})
    assert response.status_code == 201
    return response.json()


def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_create_room(client):
    response = client.post("/rooms", json={"name": "Ann"})

    assert response.status_code == 201
    body = response.json()
    assert len(body["code"]) == CODE_LENGTH
    assert set(body["code"]) <= set(CODE_ALPHABET)
    assert body["player_id"]


def test_get_room(client):
    room = create_room(client, "Ann")

    response = client.get(f"/rooms/{room['code']}")

    assert response.status_code == 200
    assert response.json() == {"code": room["code"], "players": ["Ann"], "is_full": False}
