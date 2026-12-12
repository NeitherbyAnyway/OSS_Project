def test_greeting_not_empty():
    from app.greeting import greeting

    assert greeting("Student")
