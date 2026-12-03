def make_room(client):
    """Create a room with Ann (host) and Ben. Returns (code, ann_id, ben_id)."""
    ann = client.post("/rooms", json={"name": "Ann"}).json()
    ben = client.post(f"/rooms/{ann['code']}/join", json={"name": "Ben"}).json()
    return ann["code"], ann["player_id"], ben["player_id"]


def presence(ann_online, ben_online):
    return {
        "type": "presence",
        "players": [
            {"name": "Ann", "online": ann_online},
            {"name": "Ben", "online": ben_online},
        ],
    }


def test_first_player_sees_self_online_and_other_offline(client):
    code, ann_id, _ = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        assert ann.receive_json() == presence(ann_online=True, ben_online=False)


def test_second_player_connecting_shows_both_online(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()  # Ann's own presence update
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            assert ben.receive_json() == presence(ann_online=True, ben_online=True)
            assert ann.receive_json() == presence(ann_online=True, ben_online=True)


def test_player_leaving_shows_them_offline(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ben.receive_json()
            ann.receive_json()
        # Ben's socket closed when the inner "with" block ended.
        assert ann.receive_json() == presence(ann_online=True, ben_online=False)
