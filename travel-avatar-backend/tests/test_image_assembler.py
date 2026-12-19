import base64

import pytest

from src.pipeline.image_assembler import ImageAssembler

PAYLOAD = b"\xff\xd8\xff" + b"x" * 300  # faux JPEG
B64 = base64.b64encode(PAYLOAD).decode()


def split(text, n):
    size = -(-len(text) // n)
    return [text[i : i + size] for i in range(0, len(text), size)]


def test_reassembles_in_order_and_out_of_order():
    asm = ImageAssembler()
    parts = split(B64, 3)
    assert asm.add_chunk("s1", "img", 2, 3, parts[2]) is None
    assert asm.add_chunk("s1", "img", 0, 3, parts[0]) is None
    assert asm.add_chunk("s1", "img", 1, 3, parts[1]) == PAYLOAD
    assert asm.pending_count() == 0


def test_two_sessions_with_same_total_do_not_mix():
    asm = ImageAssembler()
    other = base64.b64encode(b"\x89PNG" + b"y" * 300).decode()
    a, b = split(B64, 2), split(other, 2)
    assert asm.add_chunk("A", "i", 0, 2, a[0]) is None
    assert asm.add_chunk("B", "i", 0, 2, b[0]) is None
    assert asm.add_chunk("A", "i", 1, 2, a[1]) == PAYLOAD
    assert asm.add_chunk("B", "i", 1, 2, b[1]) == b"\x89PNG" + b"y" * 300


def test_data_uri_prefix_is_accepted():
    asm = ImageAssembler()
    assert asm.add_chunk("s", "i", 0, 1, "data:image/jpeg;base64," + B64) == PAYLOAD


def test_rejects_bad_index_and_oversize():
    asm = ImageAssembler(max_chars=10)
    with pytest.raises(ValueError):
        asm.add_chunk("s", "i", 5, 2, "abc")
    with pytest.raises(ValueError):
        asm.add_chunk("s", "i2", 0, 1, "x" * 11)


def test_expired_chunks_are_purged():
    now = [0.0]
    asm = ImageAssembler(ttl_seconds=10, clock=lambda: now[0])
    asm.add_chunk("s", "i", 0, 2, "abc")
    assert asm.pending_count() == 1
    now[0] = 11
    asm.add_chunk("s", "other", 0, 2, "abc")
    assert asm.pending_count() == 1  # l'ancienne image a expire


def test_drop_session():
    asm = ImageAssembler()
    asm.add_chunk("s", "i", 0, 2, "abc")
    asm.drop_session("s")
    assert asm.pending_count() == 0
