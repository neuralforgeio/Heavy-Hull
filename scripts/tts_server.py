#!/usr/bin/env python3
"""Server lokal opsional TTS Bahasa Indonesia (Microsoft Edge Neural TTS `edge-tts`).
Menghasilkan suara Bahasa Indonesia yang natural dan tidak kaku untuk percakapan Radio HT:
- player: `id-ID-ArdiNeural` (intonasi tegas & natural)
- ai:     `id-ID-ArdiNeural` (sedikit lebih rendah & tenang) atau `id-ID-GadisNeural`

Cara jalankan di laptop/PC (opsional):
  pip install edge-tts aiohttp
  python scripts/tts_server.py
"""
import io
from aiohttp import web
import edge_tts

VOICE_PLAYER = "id-ID-ArdiNeural"
VOICE_AI = "id-ID-ArdiNeural"


async def handle_tts(request: web.Request) -> web.Response:
    if request.method == "OPTIONS":
        return web.Response(status=204)
    data = await request.json()
    text = str(data.get("text", "")).strip()[:650]
    role = str(data.get("role", "ai"))
    if not text:
        return web.json_response({"error": "empty text"}, status=400)

    if role == "player":
        voice = VOICE_PLAYER
        pitch = "+0Hz"
        rate = "-2%"
    else:
        voice = VOICE_AI
        pitch = "-4Hz"
        rate = "-5%"

    communicate = edge_tts.Communicate(text=text, voice=voice, pitch=pitch, rate=rate)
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
    print("Heavy Hull HT TTS Server aktif di http://localhost:5055/tts (id-ID-ArdiNeural)")
    web.run_app(app, host="127.0.0.1", port=5055)


if __name__ == "__main__":
    main()
