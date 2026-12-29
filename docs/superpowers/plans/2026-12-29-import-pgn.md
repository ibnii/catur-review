# Import PGN Implementation Plan

**Goal:** Game dari PGN bisa direview, dan masuk Pola serta Latihan kalau dimainkan user.

**Architecture:** `public/js/pgn.js` memecah teks menjadi game dan dipakai halaman serta server. `server/pgn.js` memeriksa satu game dan menyimpannya dalam bentuk yang sama dengan game chess.com, jadi alur analisis tidak berubah.

**Spec:** `docs/superpowers/specs/2026-12-29-import-pgn-design.md`

## Global Constraints
- Tanpa dependensi npm baru, tanpa commit tanpa izin user. Antarmuka berbahasa Indonesia.

## Review Focus
- PGN tanpa nama, tanggal, atau hasil tetap bisa direview (Task 1, 2).
- Salah pilih sisi lalu mengimpor ulang: tidak terhitung dua kali (Task 2).
- PGN chess.com milik sendiri: tidak terhitung dua kali (Task 2).
- Hasil salinan dengan BOM, spasi khusus, atau tanda kutip di nama (Task 1).
- File lama yang tidak memakai UTF-8 (Task 3).

### Task 1: Membaca PGN
**Files:** Create `public/js/pgn.js`, `server/pgn.js`, `test/pgn.test.js`
- `splitGames(text) -> [{ pgn, headers }]`, `sideOf(headers, user) -> 'w'|'b'|'lain'`
- `readPgn(text, side, user) -> game`, melempar galat `status: 400|422`; `Imports(dir)`: `find(id)`, `save(game)`, `list()`
- [x] Tes gagal dulu, lalu implementasi.

### Task 2: Server
**Files:** Modify `server/index.js`, `server/digest.js`, `server/explain.js`, `server/versus.js`; Create `test/import.test.js`
- `POST /api/pgn { text, side } -> { id }`; `GET /api/pgn -> game[]`
- [x] Tes gagal dulu, lalu implementasi: review, Pola, Latihan, ganti sisi, server dinyalakan ulang, hasil kosong.

### Task 3: Halaman
**Files:** Create `public/js/import.js`, `test/import-page.test.js`; Modify `public/js/home.js`, `public/js/review.js`, `public/js/insights.js`, `public/style.css`, `README.md`
- [x] Tes jsdom, lalu dicoba di browser pada layar lebar dan sempit.
