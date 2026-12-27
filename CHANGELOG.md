## [0.6.1] - 2026-12-27
### Diperbaiki
- **Radio HT (`pointer-events: auto` + Minimize + Ganti Saluran + Non-Blocking Dial)**: Menambahkan `pointer-events: auto` pada `.ht-panel` sehingga seluruh tombol (Hubungi, Tutup, Daftar, Saran 30, Suara) dan scroll chat maupun daftar stasiun kembali berfungsi normal di HP & laptop. Menambahkan tombol **Minimize (`_`)** ke pil mengambang, dropdown **Ganti Saluran** langsung di toolbar chat, koneksi kanal instan tanpa menunggu TTS, serta `try/finally` agar giliran bicara tidak pernah macet.
- **Audio Neural Indonesia HT**: Memperkuat pembukaan kunci `AudioContext` (silent buffer 1-sample sinkron pada sentuhan pertama), cache MP3 sementara, timeout cold-start `11s`, dan notifikasi status suara di header bila jaringan sibuk atau autoplay tertahan.
- **Peta Laut Lebar (`SeaChartModal`)**: Menambahkan `pointer-events: auto`, tombol **Perbesar / Normal** (~68% ↔ ~94% viewport), dan zoom roda mouse.
- **Kamera Anjungan (`first_person`)**: Memperbaiki `pointer-events: auto` pada tombol `Anjungan`, memindahkan posisi mata anjungan **KRI Golok (688)** dan 5 kapal GLB ke depan kaca/dek bebas halangan, menyetel `fov: 62` saat mode anjungan, serta mereset `camera.up`.
- **Gelombang Laut Mulus Bebas Cekungan**: Menghapus `sinkZone` negatif dan `ringWave` tajam pada `InfiniteOcean.tsx`, menyamakan grid laut dengan step vertex (`cell`-snap), dan menurunkan frekuensi vertex di bawah batas Nyquist sehingga ombak sedang–tinggi bergulung mulus tanpa cekungan tajam.
- **Fisika Kapal Halus**: Mengganti lerp linier dengan smoothing eksponensial independen frame-rate, 2 sub-step daya apung semi-implicit Euler teredam kritis, serta kamera orbit mengikuti kapal lebih mulus.

# Changelog

## [0.6.0] - 2026-12-26

### Ditambahkan
- **UI Radio HT Baru & Scrollable** + **30 saran pesan bernomor (`01`–`30`)** untuk militer, pelabuhan, dan kapal niaga.
- **KRI Golok (688) TNI AL** (model 3D trimaran stealth prosedural dengan meriam haluan, rudal, radar berputar, dan bendera Merah-Putih) — bisa dikawal & dimintai tolong seperti `AI-USS`.
- **Pilih Kapal Gratis di Menu Utama**: Container Voyage, KRI Golok (688), KMP Kelud, MT Garuda Energy, MT Tangguh Jaya, dan KM Baruna.
- **Peta Laut Interaktif Layar Lebar (~66% layar)** lengkap dengan zoom/pan, rute putus-putus, panduan SOLAS pass-astern, dan **estimasi jam tiba asli dari jam perangkat pemain**.
- **Kamera Anjungan (First-Person)** dengan tombol `Anjungan` / `3D` atau hotkey `V`.
- **Versi Semantik Minimalis** dipindahkan ke pojok kiri bawah (`opacity: 0.5`, teks abu-abu kecil).

### Diperbaiki
- **Suara HT Senyap di Android Chrome**: Beralih dari `createMediaElementSource` ke `AudioContext.decodeAudioData` → `AudioBufferSourceNode` dengan fallback `HTMLAudioElement` polos dan watchdog timeout agar giliran bicara tidak pernah macet.
- **Kendali Rute Manual**: Default `routeAutopilot = false` agar kemudi tetap manual mengikuti alur garis rute & saran belok kanan SOLAS.
- **Fisika Belok Kapal AI**: Seluruh kapal AI kini memiliki batas laju kemudi realistis (tidak bisa berbelok tajam instan).
- **Ombak Lebih Dominan Sedang–Tinggi**: `sampleSeaState()` disesuaikan agar gelombang sedang hingga tinggi jauh lebih sering dibanding laut datar.
- **40/40 Unit Test Lulus** termasuk bias gelombang laut dan 13 stasiun unik.

## [0.5.0] - 2026-12-26

### Ditambahkan
- **Suara Manusia Neural Bahasa Indonesia (`/api/tts`)**: Vercel Serverless Function & Vite middleware berbasis `msedge-tts` (`id-ID-ArdiNeural` & `id-ID-GadisNeural`) menggantikan Google browser TTS.
- **5 Daratan & Pelabuhan Indonesia** dengan mercusuar CC0, crane STS, gudang, kontainer, dan beacon dermaga aktif — jarak tempuh tepat ±5 menit antar port berurutan (`#01 → #03 ≈ 10 menit`), berada di peta `500 km × 500 km`.
- **Radar Navigasi SOLAS Interaktif**: Zoom `1.5–100 km`, klik pelabuhan langsung untuk menarik garis rute putus-putus, prediksi alur seluruh kapal, serta **auto-belok kanan matematis (`solasRouting.ts` / COLREGs Rule 15–16)** agar lewat aman di belakang buritan kapal AI yang memotong.
- **Model Kapal Indonesia CC0 Asli**: Ferry (`indonesian_ferry.glb`), Tanker Minyak (`oil_tanker.glb`), Tanker LNG (`lng_tanker.glb`), Tugboat Penyelamat (`harbor_tugboat.glb`), dan Mercusuar (`lighthouse.glb`).
- **Nomor IMO 7-Digit Unik** untuk setiap kapal + live **lalu lintas komunikasi antar kapal & pelabuhan (`CH 16`)**.
- **Kolisi N×N Seluruh Kapal & Dermaga (`collisionSolver.ts`)** + siaran darurat **`MAYDAY`** otomatis lengkap dengan koordinat **LS/BT** dan jarak ke pelabuhan terdekat (seluruh kapal AI & `AI-USS` wajib datang menolong; `AI-USS` tidak pernah bersandar).
- **Unit Test Baru**: 39/39 pengujian lulus (`collisionSolver.test.ts`, `solasRouting.test.ts`, `geoCoords.test.ts`).

### Diperbaiki
- **Kamera Off-Center**: Mengembalikan target orbit kamera tepat ke pusat kapal saat berpindah dari menu ke permainan.
- **Laut Kotak-Kotak**: Menghapus `vnoise()` bilinear pada shader air dan menggantinya dengan turunan gelombang kapiler analitik `C∞` + 2D Simplex Noise (`snoise`).
- **Tampilan Keadaan Laut Acak**: Ombak bervariasi (Datar / Sedang / Tinggi, paling sering Sedang → Tinggi) yang memengaruhi kecepatan dan gerak hanyut kapal.
- **Instrumen ROT**: Membatasi tampilan belok agar tidak bertumpuk dengan kemiringan kapal (`MarineInstrument.tsx`).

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
