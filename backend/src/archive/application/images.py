from base64 import b64decode
from io import BytesIO

from PIL import Image, ImageOps


def normalize_image(encoded):
    try:
        with Image.open(
            BytesIO(b64decode(encoded, validate=True)), formats=["JPEG", "PNG", "WEBP"]
        ) as image:
            if image.width * image.height > 16000000:
                raise ValueError
            image.thumbnail((1600, 1200))
            result = BytesIO()
            normalized = ImageOps.exif_transpose(image).convert("RGB")
            normalized.info.clear()
            normalized.save(result, "JPEG", quality=85)
            return result.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError("이미지 형식이나 크기를 확인하세요.") from exc
