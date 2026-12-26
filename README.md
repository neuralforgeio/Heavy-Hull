# Heavy Hull — Container Voyage

[![Version](https://img.shields.io/badge/versi-v0.4.0-0ea5e9.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/Lisensi-MIT-22c55e.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/uji%20unit-30%20lulus-10b981.svg)](#pengujian-otomatis)
[![Live Demo](https://img.shields.io/badge/demo-heavy--hull.vercel.app-000000.svg?logo=vercel)](https://heavy-hull.vercel.app)

Simulator kapal kontainer 3D berbasis web (**React 18 + Three.js + React Three Fiber + TypeScript + Zustand**) dengan **100% antarmuka Bahasa Indonesia**, **lautan Ultra Gerstner 8-gelombang**, mesin fisika maritim terpadu untuk pemain maupun **6 kapal AI**, audio mesin/ombak/klakson real-time, serta komunikasi **Radio HT VHF** bersuara laki-laki Bahasa Indonesia alami.

> Demo langsung: **https://heavy-hull.vercel.app**

---

## Fitur Utama

### 1. Lautan Ultra Gerstner & Fisika Kompleks
- **Spektrum Ombak 8-Komponen Gerstner/Trochoidal** (`src/config/oceanConfig.ts`): tersinkronisasi 100% antara vertex/fragment shader GPU dan daya apung kapal CPU (normal analitis, perpindahan horizontal puncak tajam, Jacobian whitecap, dan kecepatan orbital air).
- **Grafik Air Ultra Realistis** (`src/game/InfiniteOcean.tsx`):
  - Detail riak mikro animasi multi-lapis yang diredam otomatis pada jarak jauh (*anti-aliasing*).
  - Penyerapan cahaya **Beer-Lambert** berbasis kedalaman laut nyata (`18 m` toska dangkal → `92 m` biru samudera pekat).
  - **Subsurface Scattering (SSS)** turquoise-zamrud pada puncak ombak tipis.
  - Pantulan langit, awan tipis, dan halo matahari fisik **Schlick Fresnel**.
  - Kilau matahari **dual-lobe** dan buih renda prosedural (**FBM**) pada puncak ombak curam.
  - **Kelvin V-wake** dan **bow wave** dinamis di sekeliling lambung pemain, `AI-USS`, dan seluruh 5 kapal kontainer AI.
- **Pilihan Kualitas Laut** langsung di **Pengaturan → Grafis Laut** (*Ultra* vs *Standar*).

### 2. Armada Ramai: 1 Kapal Induk + 5 Kapal Kontainer AI
- Semua kapal mematuhi hukum fisika yang sama (`src/game/shipPhysicsCore.ts`): inersia massa, hambatan kuadratik air & angin, daun kemudi SOLAS, perairan dangkal, dan **Bow / Stern Thruster**.
- **5 kapal kontainer AI tambahan** (`src/game/trafficFleet.ts`, `src/game/AiTrafficFleet.tsx`) datang dari berbagai arah mata angin dengan berbagi model `container_ship.glb` (tanpa unduhan ulang), jejak buih buritan, penghindaran tabrakan otomatis, blip di radar, serta saluran Radio HT sendiri.
- **AI-USS** menggunakan autopilot thruster (`src/game/aiHelmController.ts`) untuk merapat tenang tanpa klakson saat diminta membantu, **tidak pernah meminta maaf hampir menabrak** saat sedang membantu (`src/game/collisionWarning.ts`), dan **mempertahankan sisi kawal aktif** (mis. *Kawal Kanan* + *Kebocoran Lambung* tetap berhenti di sisi **kanan**).

### 3. Radio HT VHF (Suara Laki-Laki Natural & Dropdown Kanan)
- **8 stasiun unik** dengan nomor HT & kanal VHF tersendiri (`src/utils/radioDirectory.ts`), dapat ditutup, diganti, dicari nomornya, dan dilanjutkan kembali tanpa menghapus riwayat.
- **Suara laki-laki Bahasa Indonesia** (`src/utils/radioSync.ts`, `src/utils/radioVoice.ts`): memprioritaskan suara laki-laki Indonesia asli (`Microsoft Ardi` / `Andika`) dan otomatis menyesuaikan nada laki-laki halus pada perangkat Android Chrome yang hanya memiliki suara `Google Bahasa Indonesia`.
- **Sinkronisasi teks & turn-taking ketat**: teks terbuka pelan kata-demi-kata mengikuti suara tanpa memotong pembicaraan lawan bicara.
- **Dropdown `Saran ▾` di sisi kanan HT**: menggantikan deretan tombol besar yang sebelumnya menutupi chat di ponsel maupun laptop.

### 4. Audio Mesin, Ombak & Klakson Instan
- `engine-loop.mp3` dan `ocean-loop.mp3` dimuat secara independen dengan pemulihan otomatis saat interaksi pengguna (*pointerdown/touchstart/keydown/click*) serta fallback sintetis Web Audio bila berkas gagal dimuat.
- `horn-ship.mp3` didekode ke Web Audio `AudioBuffer`, dipangkas jeda diam awalnya untuk respons instan, dan meluruh halus (*exponential fade-out*) saat tombol/tombol `H` dilepas.

### 5. 100% Bahasa Indonesia & Radar Armada Ringkas
- Seluruh antarmuka (`Mulai Main`, `Pengaturan`, `Panduan`, `Fisika`, `KEMUDI`, `HALUAN`, `BURITAN`, `KUNCI SINKRON`, `GAS MESIN`, `PENUH/STOP/MND`, `KEDALAMAN`, `PUTARAN`, `BELOK`, `MIRING`) sepenuhnya berbahasa Indonesia.
- Header radar 1 baris rapi **`RADAR`** dengan mata angin `U/T/S/B`, menampilkan `AI-USS` dan seluruh **5 kapal kontainer AI**, lengkap dengan ukuran minimum **35%** dan mode **Mini**.

---

## Daftar Nomor HT & Kanal VHF

| Kapal / Stasiun | Nomor HT | Call Sign | Kanal Kerja | Frekuensi | Jenis |
| --- | --- | --- | --- | --- | --- |
| **Container Voyage** *(Pemain)* | `#0101` | `YB-101` | `CH 16` | `156.800 MHz` | Kapal Kontainer |
| **AI-USS** | `#2406` | `CVN-65` | `CH 06` | `156.300 MHz` | Kapal Induk Pengawal (3D) |
| **MV Nusantara** | `#3108` | `YDA-204` | `CH 08` | `156.400 MHz` | Kapal Kontainer (3D) |
| **MV Samudera** | `#3209` | `YDB-309` | `CH 09` | `156.450 MHz` | Kapal Kontainer (3D) |
| **MV Garuda** | `#3310` | `YDC-410` | `CH 10` | `156.500 MHz` | Kapal Kontainer (3D) |
| **MV Sriwijaya** | `#3411` | `YDD-511` | `CH 11` | `156.550 MHz` | Kapal Kontainer (3D) |
| **MV Kartika** | `#3513` | `YDE-613` | `CH 13` | `156.650 MHz` | Kapal Kontainer (3D) |
| **KM Baruna** | `#4212` | `PKX-881` | `CH 12` | `156.600 MHz` | Kapal Tunda & Penyelamat |
| **VTS Pelabuhan** | `#9014` | `VTS-01` | `CH 14` | `156.700 MHz` | Menara Lalu Lintas Laut |

---

## Kontrol

- **PC / Laptop**: `W`/`S` atau `↑`/`↓` Gas Mesin · `A`/`D` atau `←`/`→` Kemudi · `Q`/`E` Pendorong Haluan · `F`/`G` Pendorong Buritan · `X` / `Spasi` Stop · tahan `H` Klakson Kapal.
- **Ponsel / Tablet (Lanskap)**: sentuh dan seret roda kemudi, tuas gas, slider pendorong haluan/buritan, tombol klakson tahan, dan menu dropdown `Saran ▾` di kanan panel HT.

---

## Menjalankan & Menguji Secara Lokal

```bash
npm install
npm run dev
```

Pengujian algoritma otomatis (**30 unit tests**):

```bash
npx tsx --test \
  src/config/oceanConfig.test.ts \
  src/game/shipPhysicsCore.test.ts \
  src/game/aiHelmController.test.ts \
  src/game/collisionWarning.test.ts \
  src/utils/hornEnvelope.test.ts \
  src/utils/radioAssist.test.ts \
  src/utils/radioSync.test.ts
```

Pemeriksaan tipe dan build produksi:

```bash
npm run typecheck && npm run build
```

*(Opsional TTS lokal)*: Jalankan `python scripts/tts_server.py`, lalu buka aplikasi dengan `?localtts=1` untuk mengaktifkan suara neural Microsoft Edge `id-ID-ArdiNeural`.

---

## Kredit Model 3D

- **Container Ship** oleh [RM02](https://sketchfab.com/RM02) — CC-BY-4.0
- **USS Enterprise (CVN-65)** oleh [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) — CC-BY-4.0

## Lisensi

Dirilis di bawah **MIT License** — lihat berkas [LICENSE](LICENSE).
