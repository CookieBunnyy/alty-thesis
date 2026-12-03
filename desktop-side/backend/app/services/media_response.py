from fastapi.responses import Response


def media_response(content: bytes, mime_type: str, range_header: str | None) -> Response:
    headers = {"X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes"}
    if not range_header:
        return Response(content=content, media_type=mime_type, headers=headers)
    if not range_header.startswith("bytes=") or "," in range_header:
        return Response(status_code=416, headers={**headers, "Content-Range": f"bytes */{len(content)}"})
    value = range_header[6:]
    start_text, separator, end_text = value.partition("-")
    if not separator:
        return Response(status_code=416, headers={**headers, "Content-Range": f"bytes */{len(content)}"})
    try:
        if not start_text:
            suffix_length = int(end_text)
            if suffix_length <= 0:
                raise ValueError
            start = max(0, len(content) - suffix_length)
            end = len(content) - 1
        else:
            start = int(start_text)
            end = min(int(end_text), len(content) - 1) if end_text else len(content) - 1
    except ValueError:
        return Response(status_code=416, headers={**headers, "Content-Range": f"bytes */{len(content)}"})
    if start < 0 or start >= len(content) or end < start:
        return Response(status_code=416, headers={**headers, "Content-Range": f"bytes */{len(content)}"})
    headers.update({"Content-Range": f"bytes {start}-{end}/{len(content)}", "Content-Length": str(end - start + 1)})
    return Response(content=content[start:end + 1], status_code=206, media_type=mime_type, headers=headers)
