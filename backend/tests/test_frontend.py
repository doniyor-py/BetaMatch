import pytest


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


@pytest.mark.parametrize(
    ("path", "rule"),
    [
        ("/assets/index-a1b2c3.js", "public, max-age=31536000, immutable"),
        ("/faces/ann.jpg", "public, max-age=604800"),
        # A cached page would ask for the script files of an old version.
        ("/", "no-cache"),
        ("/?room=ABC234", "no-cache"),
        ("/health", "no-cache"),
    ],
)
def test_browsers_are_told_how_long_to_keep_files(client, path, rule):
    response = client.get(path)

    assert response.status_code == 200
    assert response.headers["cache-control"] == rule


def test_other_websites_cannot_show_the_game_inside_their_page(client):
    for path in ("/", "/people", "/faces/nobody.jpg"):
        headers = client.get(path).headers
        assert "frame-ancestors 'none'" in headers["content-security-policy"]
        assert headers["x-content-type-options"] == "nosniff"

    # The API docs need scripts from elsewhere.
    assert "content-security-policy" not in client.get("/docs").headers


def test_a_missing_photo_is_not_remembered(client):
    response = client.get("/faces/nobody.jpg")

    assert response.status_code == 404
    assert "cache-control" not in response.headers
