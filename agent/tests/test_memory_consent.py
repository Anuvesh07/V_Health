from memory_consent import classify_consent


def test_rejects_ambiguous_i_will_as_explicit_consent() -> None:
    assert classify_consent("i will") == "unclear"


def test_rejects_ambiguous_i_will_do_it_as_explicit_consent() -> None:
    assert classify_consent("i will do it") == "unclear"
