def test_greeting_not_empty():
    from app.greeting import greeting

    assert greeting("Student")


def test_greeting_contains_name():
    from app.greeting import greeting

    assert "Student" in greeting("Student")
