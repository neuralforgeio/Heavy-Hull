# Changelog

Proyek ini mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [0.3.0] - 2026-12-26

### Fixed
- **Suara Radio HT kaku / beraksen Inggris**: menghapus blokir suara Google pada `radioVoice.ts` dan menggantinya dengan sistem skoring Bahasa Indonesia (`src/utils/radioSync.ts`) yang memprioritaskan `id-ID` Neural/Natural → `Google Bahasa Indonesia` → `Apple Damayanti` → `id-ID` lokal → `ms-MY`, dengan pitch natural & normalisasi teks angka/kanal tanpa tanda hubung kaku.
- **Bug pembicaraan terpotong di tengah**: menghapus `Promise.race` batas waktu 4,8 detik dan typewriter fixed 28 ms. Teks kini terbuka pelan **kata demi kata** sinkron dengan suara (`onboundary` / progres `<audio>` / tempo baca Indonesia) dengan state machine *turn-taking* ketat sehingga lawan bicara baru menjawab setelah pembicaraan sebelumnya tuntas (+ jeda *roger beep* 550 ms).
- **Bug klakson kapal (horn) telat & terputus kasar**: mendekode `horn-ship.mp3` ke Web Audio `AudioBuffer`, memangkas jeda diam awal (`0..~0.64s`) agar bunyi keluar **instan**, memicu secara sinkron via `useGameStore.subscribe`, dan meluruhkan suara secara perlahan (*smooth exponential fade-out*) saat dilepas.
- **Bug AI-USS kesulitan merapat & berbunyi horn saat membantu**: `AI-USS` kini memakai mesin fisika terpadu yang sama dengan pemain lengkap dengan **Bow & Stern Thruster** + semprotan buih visual, sehingga bisa merapat menyamping dengan mulus dan **mematikan horn** saat mendekat untuk membantu.

### Added
- **Mesin fisika terpadu (`src/game/shipPhysicsCore.ts`)**: hukum fisika identik untuk pemain (65.000 t) dan AI (90.000 t).
- **Autopilot thruster AI (`src/game/aiHelmController.ts`)**: kontrol nyata throttle, kemudi, bow thruster, dan stern thruster.
- **Peringatan tabrakan CPA/TCPA (`src/game/collisionWarning.ts`)**: AI meminta maaf jika ia yang berpotensi menabrak, dan marah/memperingatkan tegas jika pemain yang mengarah menabrak AI.
- **Nomor HT unik & multi-saluran persisten (`src/utils/radioDirectory.ts`)**: `#0101` (Container Voyage), `#2406` (AI-USS), `#3108` (MV Nusantara), `#4212` (KM Baruna), `#9014` (VTS Pelabuhan) — dapat ditutup, berpindah saluran, dicari berdasarkan nomor HT, dan dibuka kembali tanpa kehilangan riwayat.
- **Pemilih suara TTS Bahasa Indonesia (`ID`)** di header Radio HT.
- **Radar kanan atas lebih kecil & mode Mini**: tombol `−` / `+` langsung di header radar (skala minimum turun dari 55% ke **35%**) serta tombol lipat **Mini**.
- **20 unit tests** menggunakan `node:test` + `tsx` untuk menguji fisika kapal, thruster autopilot, peringatan tabrakan, silence-trim/fade-out klakson, serta skoring suara & sinkronisasi radio.
- **MIT License** (`LICENSE`), serta dokumentasi lengkap di `README.md`.

## [0.2.1] - 2026-12-26
### Fixed
- **Arah `W/S`, `A/D`, dan jejak air terbalik**: mengubah `headingOffsetRad` ke `Math.PI` di `src/config/shipConfig.ts`.
- **Vektor kiri/kanan (*port/starboard*) & urutan Euler**: menetapkan `ship.rotation.order = 'YXZ'`.
### Added
- Konfigurasi ombak terarah bersama (`src/config/oceanConfig.ts`) dan fisika daya apung 6-titik.

## [0.2.0] - 2026-12-26
### Added
- Jejak permukaan air realistis (`WakeTrail.tsx`), tuas throttle `ThrottleControl.tsx`, dan desain responsif.

## [0.1.0] - 2026-12-26
### Added
- Pondasi awal React Three Fiber, Three.js, TypeScript, Vite, Zustand, laut shader, dan kontrol dasar kapal.
