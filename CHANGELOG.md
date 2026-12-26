# Changelog

Proyek ini mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [0.2.1] - 2026-12-26
### Fixed
- **Arah `W/S`, `A/D`, dan jejak air terbalik**: mengubah `headingOffsetRad` ke `Math.PI` di `src/config/shipConfig.ts` agar haluan `tanker_ship.glb` menghadap ke depan (`+Z`). Sekarang `W` maju (`+kn`), `S` mundur (`-kn`), `A` belok kiri, `D` belok kanan, kamera awal tepat di belakang buritan, dan jejak air keluar dari sisi yang benar.
- **Vektor kiri/kanan (*port/starboard*) & urutan Euler**: memperbaiki vektor sumbu samping (`+X = port`) dan menetapkan `ship.rotation.order = 'YXZ'` agar pitch & roll selalu lokal terhadap arah kapal.

### Added
- **Konfigurasi ombak terarah bersama (`src/config/oceanConfig.ts`)**: 4 gelombang terarah (*directional swell*) yang dipakai bersama oleh shader laut (`InfiniteOcean.tsx`) dan fisika kapal (`TankerShip.tsx`) sehingga sinkron 100%.
- **Fisika daya apung 6-titik (spring-damper)**: kapal kini merespons ombak dari depan (*pitch*), belakang (*following sea*), maupun samping (*roll*) secara berat dan alami.

## [0.2.0] - 2026-12-26
### Added
- **Jejak permukaan air realistis (`WakeTrail.tsx`)**: jejak V-wake kiri/kanan (Kelvin wake) yang melebar dan ikut melengkung saat kapal berbelok, buih putaran baling-baling (*propeller wash*) di buritan, serta cipratan halus di haluan yang sinkron dengan tinggi gelombang laut.
- **Sistem throttle maju/mundur (`ThrottleControl.tsx`)**: tuas throttle bergaya *Engine Order Telegraph* (`-100%` Mundur Penuh → `0%` Stop → `+100%` Maju Penuh) dengan slider interaktif, tombol preset cepat (`REV`, `STOP`, `½`, `FULL`), serta dukungan tombol `W`/`S` dan `Space` untuk *All Stop*.
- **Desain web responsif penuh**: tata letak HUD, telemetri, slider throttle, dan tombol kemudi sentuh otomatis menyesuaikan desktop, tablet, HP portrait, dan HP landscape dengan dukungan `safe-area-inset-*`.
- **Status audio independen**: HUD kini menampilkan dengan jelas jika hanya `engine-loop.mp3` yang terpasang (`Mesin: MP3 • Ombak: Synth`).

### Changed
- Mengganti `WakeParticles.tsx` dengan `WakeTrail.tsx` berbasis `InstancedMesh` + custom shader transparan bertekstur lembut.
- Menyederhanakan `MobileControls.tsx` menjadi tombol kemudi kiri/kanan (`◀`/`▶`) karena kontrol throttle di HP ditangani langsung oleh slider `ThrottleControl`.

## [0.1.0] - 2026-12-26
### Added
- Pondasi proyek menggunakan **React Three Fiber + Three.js + TypeScript + Vite + Zustand**.
- Integrasi model 3D `public/models/tanker_ship.glb` (karya **KoreanNavy**, CC-BY-4.0).
- Laut tak terbatas (*infinite ocean*) berbasis GLSL shader.
- Kontrol kapal dasar `W/A/S/D` & panah, kamera follow `OrbitControls`, audio mesin/ombak opsional, dan HUD minimalis.
