"""Securite des uploads : taille, type reel, suppression EXIF et orientation."""

from __future__ import annotations

import io

import pytest
from PIL import Image

from src.security.uploads import UploadError, sanitize_image


def _image_bytes(fmt: str = "JPEG", size: tuple[int, int] = (40, 30)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 120, 40)).save(buf, fmt)
    return buf.getvalue()


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_sanitize_accepts_supported_formats_and_returns_real_format(fmt):
    cleaned, detected = sanitize_image(_image_bytes(fmt))
    assert detected == fmt
    with Image.open(io.BytesIO(cleaned)) as image:
        assert image.format == fmt
        assert image.size == (40, 30)


def test_sanitize_strips_exif_metadata():
    image = Image.new("RGB", (16, 12), (10, 20, 30))
    exif = image.getexif()
    exif[0x010F] = "SecretCameraMaker"
    exif[0x0112] = 1
    source = io.BytesIO()
    image.save(source, format="JPEG", exif=exif.tobytes())

    cleaned, _ = sanitize_image(source.getvalue())
    with Image.open(io.BytesIO(cleaned)) as result:
        assert dict(result.getexif()) == {}
        assert not result.info.get("exif")


def test_sanitize_applies_exif_orientation_before_removing_it():
    image = Image.new("RGB", (20, 10), (0, 0, 255))
    exif = image.getexif()
    exif[0x0112] = 6  # rotation 90 degres
    source = io.BytesIO()
    image.save(source, format="JPEG", exif=exif.tobytes())

    cleaned, _ = sanitize_image(source.getvalue())
    with Image.open(io.BytesIO(cleaned)) as result:
        assert result.size == (10, 20)
        assert dict(result.getexif()) == {}


def test_sanitize_rejects_too_heavy_image():
    with pytest.raises(UploadError) as exc:
        sanitize_image(_image_bytes(), max_bytes=100)
    assert exc.value.status_code == 413


def test_sanitize_rejects_fake_or_corrupt_images():
    with pytest.raises(UploadError) as exc:
        sanitize_image(b"\xff\xd8\xff not really a jpeg")
    assert exc.value.status_code == 400

    with pytest.raises(UploadError) as exc:
        sanitize_image(b"")
    assert exc.value.status_code == 400


def test_sanitize_rejects_gif_even_if_renamed():
    with pytest.raises(UploadError) as exc:
        sanitize_image(_image_bytes("GIF"))
    assert exc.value.status_code == 415
    assert "GIF" in exc.value.detail
