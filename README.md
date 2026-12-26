# Heavy Hull — Container Voyage (`v0.6.0`)

Simulator pelayaran kapal kontainer 3D realistis berbasis web dengan **Three.js / React Three Fiber**, fisika hidrodinamika terpadu untuk pemain maupun AI, **suara manusia neural Bahasa Indonesia (`msedge-tts`)**, **5 daratan & pelabuhan Indonesia**, **Radar Navigasi SOLAS interaktif**, serta **sistem tabrakan N×N & panggilan darurat MAYDAY**.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-heavy--hull.vercel.app-0ea5e9?style=for-the-badge)](https://heavy-hull.vercel.app)
[![Version](https://img.shields.io/badge/Release-v0.6.0-10b981?style=for-the-badge)](./CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge)](./LICENSE)

---

## Fitur Utama `v0.6.0`

- **Kamera Terkunci Tengah Kapal** — Memperbaiki bug offset kamera setelah keluar dari menu utama sehingga orbit kamera selalu berada tepat di pusat lambung pemain.
- **Laut Ultra Tanpa Kotak-Kotak (`C∞` Analytical Waves + 2D Simplex Noise)** — Menghilangkan garis kisi bilinear (`vnoise`) pada pantulan matahari menggunakan turunan gelombang kapiler analitik & Simplex Noise (`snoise`), lengkap dengan perubahan **keadaan laut acak (Datar / Sedang / Tinggi, paling sering Sedang → Tinggi)** yang memengaruhi laju kapal dan hanyutan saat diam.
- **Suara Manusia Neural Bahasa Indonesia (`/api/tts`)** — Menggunakan **`msedge-tts`** (`id-ID-ArdiNeural` & `id-ID-GadisNeural`) via Vercel Serverless Function dengan filter VHF maritim dan sirene DSC Mayday — tanpa suara kaku Google TTS bawaan browser.
- **Armada Indonesia 3D Beragam Model Asli (CC0 & CC-BY)** — Ferry Nusantara, Tanker Minyak, Tanker LNG, Tugboat Penyelamat, 2 Kapal Kontainer, dan Kapal Induk Patroli `AI-USS` yang **tidak pernah bersandar di dermaga** (selalu patroli bebas / menolong Mayday).
- **Nomor IMO 7-Digit Unik & Komunikasi Antar Kapal + Dermaga** — Seluruh kapal dan pelabuhan memiliki identitas unik, dapat dihubungi lewat Radio HT, serta menghasilkan **lalu lintas komunikasi langsung antar kapal AI dan pelabuhan di CH 16**.
- **5 Daratan & Pelabuhan Indonesia (Jarak ±5 Menit Antar Port)** — Pelabuhan lengkap dengan pulau, dermaga beton, tumpukan kontainer, crane STS, gudang, menara kontrol, dan **mercusuar 3D CC0**.
  - `Port #01 → #02`: ±5 menit
  - `Port #02 → #03`: ±5 menit (`#01 → #03`: ±10 menit)
  - `Port #03 → #04`: ±5 menit (`#01 → #04`: ±15 menit)
  - `Port #04 → #05`: ±5 menit (`#01 → #05`: ±20 menit)
- **Radar Navigasi SOLAS Interaktif & Auto-Belok Kanan (Pass Astern)** — Klik langsung ikon pelabuhan (`#01`–`#05`) di radar (zoom hingga `100 km`) untuk menarik **garis rute putus-putus**. Saat garis mendeteksi kapal AI memotong/melintas di depan, algoritma **COLREGs Rule 15/16 (`solasRouting.ts`)** menghitung defleksi **sedikit ke kanan (starboard)** agar kapal pemain melintas aman di **belakang buritan kapal AI**.
- **Tabrakan N×N Nyata & Panggilan Darurat `MAYDAY`** — Seluruh kapal dan 5 daratan/dermaga memiliki kolisi solid bermassa (impuls, torsi yaw, kemiringan roll, goresan lambung). Saat kapal mana pun tenggelam (`kerusakan ≥ 75%`), sistem otomatis menyiarkan **`MAYDAY MAYDAY MAYDAY`** berisi Nama Kapal, IMO, koordinat **LS/BT derajat-menit**, dan jarak ke pelabuhan terdekat — lalu kapal AI di sekitar (termasuk `AI-USS` & `KM Baruna`) meluncur menolong!
- **Peta Luas `500 km × 500 km`** — Batas wilayah pelayaran `±250 km` (`±62.500` unit dunia).

---

## Daftar Stasiun Radio HT & Nomor IMO (13 Stasiun Aktif)

| Stasiun | Tipe / Model 3D | Nomor IMO / Kode | HT | Kanal VHF | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Container Voyage** *(Pemain)* | Kapal Kontainer | `9401013` | `#0101` | `CH 16` | Kapal utama |
| **AI-USS** | Kapal Induk `uss_enterprise.glb` | `9652404` | `#2406` | `CH 06` | Angkatan · Pengawal & Mayday |
| **KRI Golok (688)** | Trimaran Stealth TNI AL (3D) | `9688007` | `#0688` | `CH 07` | Angkatan · Pengawal & Mayday |
| **MV Nusantara** | Kontainer `container_ship.glb` | `9310800` | `#3108` | `CH 08` | Lalu lintas laut |
| **KMP Kelud** | Ferry `indonesian_ferry.glb` | `9320908` | `#3209` | `CH 09` | Suara neural wanita/Indonesia |
| **MT Garuda Energy** | Tanker Minyak `oil_tanker.glb` | `9331000` | `#3310` | `CH 10` | Tanker berat 82.000t |
| **MT Tangguh Jaya** | Tanker LNG `lng_tanker.glb` | `9341108` | `#3411` | `CH 11` | Kargo gas alam cair |
| **KM Baruna** | Tugboat `harbor_tugboat.glb` | `9421207` | `#4212` | `CH 12` | Kapal tunda & penyelamat |
| **MV Sriwijaya** | Kontainer `container_ship.glb` | `9351309` | `#3513` | `CH 13` | Lalu lintas laut |
| **Pelabuhan Tanjung Priok** | Dermaga `#01` · Jakarta | `ID-JKT01` | `#9001` | `CH 14` | 3 Crane STS · Mercusuar |
| **Pelabuhan Tanjung Perak** | Dermaga `#02` · Surabaya | `ID-SUB02` | `#9002` | `CH 15` | 2 Crane STS · Energy Hub |
| **Pelabuhan Belawan** | Dermaga `#03` · Medan | `ID-MES03` | `#9003` | `CH 17` | 2 Crane STS · Kargo |
| **Pelabuhan Makassar** | Dermaga `#04` · Sulsel | `ID-UPG04` | `#9004` | `CH 18` | 2 Crane STS · Penumpang |
| **Pelabuhan Bitung** | Dermaga `#05` · Sulut | `ID-BIT05` | `#9005` | `CH 19` | 2 Crane STS · Hub Timur |

---

## Fitur Baru `v0.6.0`

- **UI Radio HT Baru & Scrollable + 30 Saran Bernomor (`01`–`30`)** — Desain ringkas, elegan, bisa di-scroll mulus di HP & laptop.
- **Perbaikan Suara Neural Android Chrome** — Pemutaran audio `/api/tts` beralih ke `AudioContext.decodeAudioData` + `AudioBufferSourceNode` (bebas bug senyap `createMediaElementSource` di mobile) + fallback `HTMLAudioElement` polos.
- **Rute Manual & Peta Laut Layar Lebar (~66% Layar)** — Kemudi selalu manual saat rute dipilih (opsional `Auto Bantu`), lengkap dengan peta interaktif zoom/pan dan **jam tiba asli perangkat pemain**.
- **KRI Golok (688) TNI AL & Pilih Kapal Gratis di Menu** — Bebas pilih 1 dari 6 kapal (Container Voyage, KRI Golok 688, KMP Kelud, MT Garuda Energy, MT Tangguh Jaya, KM Baruna). Seluruh kapal militer (`AI-USS` & `KRI Golok`) siap mengawal dan menolong!
- **Kamera Anjungan (First-Person, tombol `V`)** — Mengunci pandangan tepat di anjungan menghadap haluan & ombak.
- **Fisika Belok Realistis AI & Ombak Lebih Tinggi** — Seluruh kapal AI mengikuti batas laju kemudi inersia berat (tidak bisa banting tajam instan), dengan gelombang lebih sering sedang hingga tinggi.
- **Versi Semantik Halus** — Ditampilkan kecil di pojok kiri bawah (`opacity: 0.5`).

## Kontrol

| Input | Fungsi |
| :--- | :--- |
| `W / S` atau Tuas Gas | Maju / berhenti / mundur |
| `A / D` atau Kemudi | Belok kiri / kanan |
| `Q / E` · `F / G` | Bow Thruster & Stern Thruster |
| Klik `#01`–`#05` di Radar | Tarik rute putus-putus & aktifkan penghindaran kanan SOLAS |
| Tombol `HT` | Radio HT VHF Maritim, izin sandar, dan monitoring `CH 16` |
| Tombol Klakson | Tahan untuk bunyikan klakson kapal (fade-out halus saat dilepas) |

---

## Pengujian & Build

```bash
npm install
npx tsx --test src/**/*.test.ts src/**/**/*.test.ts   # 40 unit tests
npm run typecheck
npm run build
```

---

## Kredit Model 3D

- `container_ship.glb` & `uss_enterprise.glb` — **Sketchfab** (CC-BY).
- `harbor_tugboat.glb`, `indonesian_ferry.glb`, `oil_tanker.glb`, `lng_tanker.glb`, `lighthouse.glb` — **Mint.gg Free 3D Models** (CC0 Public Domain).
- Suara Neural Bahasa Indonesia — **`msedge-tts`** (`id-ID-ArdiNeural` & `id-ID-GadisNeural`).

---

## Lisensi

Dirilis di bawah **MIT License**. Lihat berkas [LICENSE](./LICENSE).
