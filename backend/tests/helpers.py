"""Made-up people, so most tests don't depend on who is in people.json."""

from app.people import Person


def person(name, card_name=None, **facts):
    details = {
        "category": "arts",
        "country": "Ghana",
        "continent": "Africa",
        "about": "Ghanaian painter",
        "gender": "woman",
        "born": 1950,
        "died": None,
        "fame": 10,
    }
    person_id = name.lower().replace(" ", "-")
    return Person(
        id=person_id,
        name=name,
        card_name=card_name or name,
        image=f"/faces/{person_id}.jpg",
        **details | facts,
    )
