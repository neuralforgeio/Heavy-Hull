#!/usr/bin/env python3
"""
Server lokal opsional TTS Bahasa Indonesia (NON-Google) menggunakan Microsoft Edge Neural TTS (`edge-tts`).
Menghasilkan suara laki-laki untuk pemain & suara laki-laki berbeda (pitch/rate) untuk AI-USS.

Cara jalankan di laptop/PC (opsional):
  pip install edge-tts aiohttp
  python scripts/tts_server.py

Setelah berjalan di http://localhost:5055/tts, Radio HT di Container Voyage otomatis memakainya!
"""
import asyncio
import io
from aiohttp import web
import edge_tts

VOICE_ID = "id-ID-ArdiNeural"  # Suara neural laki-laki Bahasa Indonesia (non-Google)


async def handle_tts(request: web.Request) -> web.Response:
    if request.method == "OPTIONS":
        return web.Response(status=204)

    data = await request.json()
    text = str(data.get("text", "")).strip()[:600]
    role = str(data.get("role", "ai"))

    if not text:
        return web.json_response({"error": "empty text"}, status=400)

    # Dua karakter suara laki-laki berbeda untuk player vs AI-USS
    if role == "player":
        pitch = "-2Hz"
        rate = "+4%"
    else:
        pitch = "-10Hz"
        rate = "-2%"

    communicate = edge_tts.Communicate(text=text, voice=VOICE_ID, pitch=pitch, rate=rate)
    buf = io.BytesIO()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            buf.write(chunk["data"])

    return web.Response(body=buf.getvalue(), content_type="audio/mpeg")


@web.middleware
async def cors_middleware(request: web.Request, handler):
    resp = await handler(request)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return resp


def main():
    app = web.Application(middlewares=[cors_middleware])
    app.router.add_route("POST", "/tts", handle_tts)
    app.router.add_route("OPTIONS", "/tts", handle_tts)
    print("Container Voyage HT TTS Server aktif di http://localhost:5055/tts (id-ID-ArdiNeural, non-Google)")
    web.run_app(app, host="127.0.0.1", port=5055)


if __name__ == "__main__":
    main()
