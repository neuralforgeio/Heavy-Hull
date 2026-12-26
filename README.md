# Container Voyage (`v0.2.1`)

Game simulasi kapal kontainer 3D di laut tak terbatas menggunakan **React Three Fiber (R3F)**, **Three.js**, **TypeScript**, **Vite**, dan **Zustand**.

## Cara Menjalankan di Localhost
```bash
npm install
npm run dev
```
*(Cloudflare Tunnel sudah diizinkan lewat `server.allowedHosts: true` di `vite.config.ts`.)*

## Kontrol
- **`W` / `↑`** : Tambah throttle maju (`0` → `100%` MCR)
- **`S` / `↓`** : Kurangi throttle / mundur (`0` → `-100%`)
- **`X` / `Space`** : STOP mesin (kecepatan turun perlahan oleh hambatan air)
- **`A` / `←` & `D` / `→`** *(atau putar roda kemudi di layar)* : Kemudi kiri / kanan
- **`H`** *(atau tombol `HORN`)* : Bunyikan klakson kapal
- **Mouse drag / geser layar** : Putar kamera mengelilingi kapal

## Audio Kustom (Opsional — Auto Menyala)
Suara otomatis aktif pada interaksi pertama tanpa tombol mute. Taruh file Anda di `public/audio/`:
- `engine-loop.mp3` — suara mesin kapal
- `ocean-loop.mp3` — suara ombak laut
- `horn-ship.mp3` — suara klakson kapal

## Kredit Model 3D
- **Container Ship** oleh [RM02](https://sketchfab.com/RM02) di Sketchfab — Lisensi **CC-BY-4.0** (https://creativecommons.org/licenses/by/4.0/).
# Heavy-Hull
