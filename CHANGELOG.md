# Changelog

Proyek ini mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [0.4.0] - 2026-12-26

### Added
- **Lautan Ultra Gerstner 8-gelombang (`src/config/oceanConfig.ts`, `src/game/InfiniteOcean.tsx`)**:
  - Spektrum ombak *trochoidal/Gerstner* 8-komponen terkoordinasi penuh antara shader GPU dan fisika daya apung CPU (lengkap dengan normal analitis, perpindahan horizontal, Jacobian whitecap, dan kecepatan orbital air).
  - Shader air ultra realistis: *multi-octave animated micro-ripple normals*, penyerapan cahaya *Beer-Lambert* berbasis kedalaman nyata (18 m–92 m), *turquoise subsurface scattering (SSS)* di puncak ombak, refleksi langit/awan/halo matahari *Schlick Fresnel*, kilau spekular matahari *dual-lobe*, buih renda prosedural (FBM), dan jejak **Kelvin V-wake + bow wave** untuk seluruh 7 kapal aktif.
  - Pilihan **Kualitas Grafis Laut (Ultra / Standar)** langsung di tab **Pengaturan → Grafis Laut**.
- **5 Kapal Kontainer AI Baru (`src/game/trafficFleet.ts`, `src/game/AiTrafficFleet.tsx`)**:
  - `MV Nusantara (#3108)`, `MV Samudera (#3209)`, `MV Garuda (#3310)`, `MV Sriwijaya (#3411)`, dan `MV Kartika (#3513)` muncul dari berbagai arah mata angin dengan berbagi model `container_ship.glb` (tanpa unduhan ulang).
  - Setiap kapal kontainer mematuhi fisika terpadu `stepShipPhysics` lengkap dengan *bow/stern thruster*, penghindaran tabrakan antar kapal, jejak buih buritan, blip hidup di **Radar Navigasi**, dan saluran **Radio HT VHF** yang aktif.
- **30 unit tests** menggunakan `node:test` + `tsx` (menambah uji spektrum Gerstner 8-gelombang, retensi sisi pengawalan `resolveAssistSide`, suara laki-laki `resolveMaleVoicePitch`, penekanan peringatan saat membantu, dan keunikan direktori 8 kapal HT).

### Fixed
- **Suara air (`ocean-loop.mp3`) dan mesin (`engine-loop.mp3`) hilang**: menghapus pemblokiran `Promise.all` dengan `HEAD` / decode klakson di `useShipAudio.ts`, memulai kedua trek audio secara independen dengan *fallback* sintetis otomatis bila gagal, dan memastikan `.play()` dipanggil ulang pada setiap gestur pengguna (`pointerdown`/`touchstart`/`keydown`/`click`).
- **AI-USS meminta maaf hampir menabrak saat membantu**: `evaluateCollisionWarning` kini menekan peringatan secara mutlak ketika `isAssisting` aktif (termasuk saat `escort_port`, `escort_starboard`, `escort_ahead`, atau `aiCloseEscort`) dan langsung membersihkan peringatan masuk saat perintah bantuan diterima.
- **Perintah "Kawal Kanan" + "Kebocoran Lambung" malah pindah ke kiri**: menambah helper murni `src/utils/radioAssist.ts` (`resolveAssistSide`) sehingga laporan kebocoran atau gangguan mesin mempertahankan sisi kawal yang sedang aktif (atau mengikuti kata `"kanan"` / `"kiri"` / `"depan"` dalam pesan).
- **Saran chat HT menutupi obrolan di HP & laptop**: mengganti dinding tombol saran multi-baris dengan toolbar 1 baris ringkas (`← Saluran`, `Tutup #XXXX`, dan dropdown **`Saran ▾`** kecil di sisi **kanan** panel HT).
- **Header `NAV RADAR` terpotong 2 baris**: dipersingkat menjadi 1 baris rapi **`RADAR`** dengan arah mata angin Bahasa Indonesia (`U`, `T`, `S`, `B`).
- **Suara Bahasa Indonesia terdengar seperti wanita / kaku**: memprioritaskan suara laki-laki Indonesia (`Ardi`, `Andika`, dll.) dan menambahkan penyesuaian nada laki-laki halus (`resolveMaleVoicePitch`) untuk perangkat Android Chrome yang hanya memiliki suara `Google Bahasa Indonesia`.
- **100% Bahasa Indonesia pada seluruh UI**: menerjemahkan Menu Utama, Pengaturan, Konsol Anjungan (`KEMUDI`, `HALUAN`, `BURITAN`, `KUNCI SINKRON`, `GAS MESIN`, `PENUH`, `STOP`, `MND`, `KEDALAMAN`, `PUTARAN`, `BELOK`, `MIRING`), Panduan, Inspektor Fisika, dan Radar.
- Menghilangkan *noise* error console `ERR_CONNECTION_REFUSED` localhost TTS (kini opt-in melalui `?localtts=1`).

## [0.3.0] - 2026-12-26

### Fixed
- Perbaikan pelafalan suara Radio HT Bahasa Indonesia, *turn-taking* sinkron kata-demi-kata, klakson instan dengan *exponential fade-out*, serta thruster AI-USS tanpa klakson saat membantu.

### Added
- Mesin fisika terpadu (`shipPhysicsCore.ts`), autopilot thruster AI (`aiHelmController.ts`), peringatan tabrakan CPA/TCPA (`collisionWarning.ts`), nomor HT unik, pemilih suara `ID`, radar mini/35%, 20 unit tests, dan MIT License.

## [0.2.1] - 2026-12-26
- Perbaikan orientasi model, vektor *port/starboard*, dan daya apung 6-titik.

## [0.2.0] - 2026-12-26
- Jejak permukaan air (`WakeTrail.tsx`), tuas gas krom, dan desain responsif.

## [0.1.0] - 2026-12-26
- Pondasi awal React Three Fiber, Three.js, TypeScript, Vite, dan Zustand.
