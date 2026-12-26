# 🚢 Heavy Hull — Container Voyage (`v0.3.0`)

![Version](https://img.shields.io/badge/version-0.3.0-0284c7?style=flat-square)
![Three.js](https://img.shields.io/badge/Three.js-0.169-0f172a?style=flat-square&logo=three.js)
![React](https://img.shields.io/badge/React-18.3-0284c7?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-2563eb?style=flat-square&logo=typescript)
![License](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)
![Tests](https://img.shields.io/badge/unit%20tests-20%20passed-16a34a?style=flat-square)

**Heavy Hull (Container Voyage)** adalah game simulasi kapal kontainer 3D realistis berbasis web dengan **React Three Fiber**, **Three.js**, **TypeScript**, **Vite**, dan **Zustand**. Game ini mensimulasikan fisika maritim berat (arus laut, angin samping, efek perairan dangkal, kemudi SOLAS, dan *Bow/Stern Thruster* Hukum III Newton) yang berlaku **identik bagi kapal pemain maupun kapal AI**.

> **Live Preview:** https://heavy-hull-5hov54jq1-dearly-febriano-irwansyahs-projects.vercel.app

---

## ✨ Fitur Utama (`v0.3.0`)

### 1. ⚓ Mesin Fisika Maritim Terpadu (Player & AI)
- **Satu sumber hukum fisika (`src/game/shipPhysicsCore.ts`)**: kapal pemain (**65.000 ton**) dan kapal induk AI **AI-USS** (**90.000 ton**) sama-sama tunduk pada:
  - Inersia massa, hambatan air (*water drag*), dan efek perairan dangkal (*squat*).
  - Arus laut (*set & drift*) dan dorongan angin samping (*wind leeway*).
  - Kemudi lambat standar **SOLAS** (torsi kemudi = 0 saat kapal berhenti dan mesin mati).
  - **Bow & Stern Thruster** (Hukum III Newton): dorong menyamping & putar di tempat pada kecepatan 0 knot.
- **Autopilot AI dengan Thruster (`src/game/aiHelmController.ts`)**: saat diminta membantu atau mengawal (*Kawal Kiri/Kanan/Depan* atau *Kebocoran Lambung*), `AI-USS` mengaktifkan *bow* dan *stern thruster* lengkap dengan semprotan buih visual di air untuk merapat dengan presisi — **tanpa membunyikan klakson (horn)**!

### 2. ⚠️ Deteksi Tabrakan COLREGs (Minta Maaf vs Marah)
- Modul **`src/game/collisionWarning.ts`** menghitung **CPA** (*Closest Point of Approach*), **TCPA**, dan pihak penyebab potensi tabrakan:
  - **AI bersalah (`ai_at_fault`)**: `AI-USS` menghubungi Radio HT dengan **permohonan maaf** dan langsung menghindar memakai kemudi + thruster.
  - **Pemain bersalah (`player_at_fault`)**: `AI-USS` menghubungi Radio HT dengan **nada marah/peringatan keras** agar pemain segera mengubah haluan atau mengurangi kecepatan.
  - Bebas alarm palsu ketika `AI-USS` mendekat pelan dalam mode bantuan (*assist*).

### 3. 📻 Radio HT VHF Bahasa Indonesia Natural & Sinkron
- **Nomor HT & Kanal Unik per Kapal (`src/utils/radioDirectory.ts`)**:

  | Kapal / Stasiun | Nomor HT | Call Sign | Kanal Kerja | Frekuensi |
  | --- | :---: | :---: | :---: | :---: |
  | **Container Voyage** *(Anda)* | `#0101` | `YB-101` | `CH 16` | `156.800 MHz` |
  | **AI-USS** *(Kapal Induk 3D)* | `#2406` | `CVN-65` | `CH 06` | `156.300 MHz` |
  | **MV Nusantara** *(Niaga)* | `#3108` | `YDA-204` | `CH 08` | `156.400 MHz` |
  | **KM Baruna** *(Tunda & SAR)* | `#4212` | `PKX-881` | `CH 12` | `156.600 MHz` |
  | **VTS Pelabuhan** *(Kontrol)* | `#9014` | `VTS-01` | `CH 14` | `156.700 MHz` |

- **Suara Bahasa Indonesia Natural (Tidak Kaku)**:
  - Mesin pemilih suara (`src/utils/radioSync.ts`) kini memprioritaskan suara **Bahasa Indonesia asli** (`Microsoft Ardi/Gadis Neural` → `Google Bahasa Indonesia` → `Apple Damayanti` → `id-ID` lainnya → `ms-MY`) tanpa memblokir `Google Bahasa Indonesia` sehingga pelafalan tidak lagi beraksen Inggris.
  - Dilengkapi pemilih suara (`ID`) langsung di header Radio HT serta dukungan opsional server Neural TTS lokal (`scripts/tts_server.py`).
- **Sinkronisasi Teks ↔ Suara & Turn-Taking Ketat**:
  - Teks terbuka **kata demi kata** mengikuti event `onboundary` (Web Speech API) atau posisi putar `<audio>` (server TTS) dengan fallback tempo baca alami Bahasa Indonesia.
  - **Tidak pernah saling memotong**: pembicara berikutnya baru menjawab setelah audio lawan bicara benar-benar selesai (+ jeda alami *roger beep* 550 ms).
- **Riwayat Saluran Persisten**: panel HT dapat **ditutup (`×`)**, berpindah ke **daftar saluran lain (`← Saluran`)**, dicari dengan **nomor HT** (`2406`, `3108`, `4212`, `9014`), atau dibuka kembali tanpa kehilangan riwayat obrolan (tersedia juga tombol **Tutup `#XXXX`** untuk membersihkan saluran).

### 4. 📯 Klakson Kapal (Horn) Instan & Fade-Out Halus
- Menggunakan Web Audio **`AudioBuffer`** dengan pemangkasan otomatis jeda hening di awal file `horn-ship.mp3` (**0..~0.64 detik dipangkas** sehingga suara langsung keluar seketika saat tombol/`H` ditekan!).
- Dipicu secara **sinkron** lewat `useGameStore.subscribe` (tanpa delay polling 80 ms).
- Saat dilepas, klakson **menghilang perlahan** (*smooth exponential fade-out* ~1,0 detik) tanpa terpotong kasar; jika ditekan ulang di tengah *fade-out*, suara langsung naik mulus tanpa klik.

### 5. 📡 Navigation Radar Kompak & Fleksibel
- Tombol kontrol cepat langsung di header **NAV RADAR**:
  - **`−` / `+`**: ubah skala radar langsung dari **35% hingga 125%** (sebelumnya minimal 55% dan harus lewat mode Edit HUD).
  - **`▁` / `⤢` (Mini Mode)**: lipat radar menjadi badge mini 1-baris di pojok kanan atas yang tetap menampilkan jarak & baringan target.
- Indikator warna status AI: kuning (**patroli**), biru (**`ASSIST` / merapat membantu**), merah (**`AVOIDING` / `SINKING`**).

---

## 🎮 Kontrol Permainan

| Tombol / Aksi | Fungsi |
| --- | --- |
| **`W` / `↑`** | Tambah throttle maju (`0` → `100%` MCR) |
| **`S` / `↓`** | Kurangi throttle / mundur (`0` → `-100%`) |
| **`X` / `Space`** | *All Stop* (mesin mati, kapal meluncur oleh hambatan air) |
| **`A` / `←` & `D` / `→`** | Putar roda kemudi kiri / kanan (standar SOLAS) |
| **`Q` / `E`** | Bow Thruster kiri / kanan |
| **`F` / `G`** | Stern Thruster kiri / kanan |
| **`H`** *(tahan)* / Tombol Horn | Bunyikan klakson kapal (instan, lepas = *fade-out* halus) |
| **Mouse Drag / Sentuh** | Putar kamera mengelilingi kapal |
| **`Calc`** | Inspektur rumus & nilai gaya air/angin secara real-time |
| **`HT`** | Buka Radio HT VHF (daftar saluran & nomor HT unik) |

---

## 🛠️ Struktur Modul Utama

```text
src/
├── components/
│   ├── HudOverlay.tsx          # Bar atas, badge HT urgensi, tombol klakson & konsol bawah
│   ├── NavigationRadar.tsx     # Radar North-Up + tombol perkecil (−/+) sampai 35% & mode Mini
│   ├── RadioHtModal.tsx        # Radio HT multi-saluran, nomor unik, sinkronisasi suara-teks
│   └── ...                     # CalcInspector, SteeringWheel, ThrottleControl, ThrusterPanel
├── game/
│   ├── shipPhysicsCore.ts      # Mesin fisika maritim terpadu (dipakai Player & AI)
│   ├── aiHelmController.ts     # Autopilot kemudi + thruster AI (suppress horn saat bantu)
│   ├── collisionWarning.ts     # Detektor tabrakan CPA/TCPA (minta maaf vs marah)
│   ├── ContainerShip.tsx       # Kapal pemain + rigging baling-baling/kemudi + kolisi
│   ├── AiCarrierShip.tsx       # AI-USS CVN-65 + semprotan buih thruster visual
│   └── shipPhysicsBridge.ts    # Jembatan state real-time zero-rerender
├── hooks/
│   └── useShipAudio.ts         # AudioBuffer horn instan + fade-out eksponensial halus
└── utils/
    ├── hornEnvelope.ts         # Silence trim & kurva fade-out klakson
    ├── radioDirectory.ts       # Direktori nomor HT, Call Sign, & kanal VHF tiap kapal
    ├── radioSync.ts            # Skor suara Bahasa Indonesia, sinkronisasi kata & turn-taking
    └── radioVoice.ts           # Playback Web Speech API / Edge TTS lokal + efek klik VHF
```

---

## 🚀 Menjalankan di Localhost & Pengujian

```bash
npm install
npm run dev
```

### Menjalankan Unit Tests (Algoritma Inti)
```bash
npx --yes tsx --test \
  src/game/shipPhysicsCore.test.ts \
  src/game/aiHelmController.test.ts \
  src/game/collisionWarning.test.ts \
  src/utils/hornEnvelope.test.ts \
  src/utils/radioSync.test.ts
```

### Typecheck & Build Produksi
```bash
npm run typecheck
npm run build
```

### Server Suara Neural TTS Bahasa Indonesia (Opsional untuk PC/Laptop)
```bash
pip install edge-tts aiohttp
python scripts/tts_server.py
```
Saat berjalan di `http://localhost:5055/tts`, Radio HT otomatis menggunakan **`id-ID-ArdiNeural`**. Jika tidak dijalankan (misalnya saat diakses di Vercel), game otomatis memakai suara **Bahasa Indonesia** terbaik yang tersedia di browser.

---

## 📝 Riwayat Perubahan

Lihat [CHANGELOG.md](./CHANGELOG.md) untuk catatan lengkap setiap pembaruan dan perbaikan bug.

## 🙏 Kredit Model 3D
- **Container Ship** oleh [RM02](https://sketchfab.com/RM02) (CC-BY-4.0).
- **USS Enterprise (CVN-65)** oleh [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) (CC-BY-4.0).

## 📄 Lisensi
Proyek ini dilisensikan di bawah [MIT License](./LICENSE).
