# Game Orang Lain Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review game chess.com siapa pun lewat link atau username, dengan penjelasan netral dan nama pemain di sisi papannya.

**Architecture:** `server/links.js` mengenali isian kotak. `ChessCom` mengambil data pemain mana pun dan mencari game dari nomornya. Penjelasan game orang lain disusun dengan sebutan "Putih" dan "Hitam" (`mine`/`student` = null), lalu `named()` menggantinya dengan nama pemain tepat sebelum dikirim ke halaman, jadi pemeriksa klaim dan prompt Claude tidak pernah memuat username.

**Tech Stack:** Node 22+, chess.js, Stockfish, node:test, jsdom.

**Spec:** `docs/superpowers/specs/2026-12-25-game-orang-lain-design.md`

## Global Constraints
- Tanpa dependensi npm baru. Teks antarmuka bahasa Indonesia.
- Teks dan prompt untuk game sendiri tidak berubah satu huruf pun.
- Game orang lain (`src: 'lain'`, `color: 'w'`, `me` = Putih, `foe` = Hitam) tidak masuk Pola dan Latihan.
- Test tidak memakai internet: alamat situs = `CHESS_SITE`, lalu `CHESS_API`, lalu `https://www.chess.com`.
- Tidak ada commit tanpa izin user di chat; langkah commit dari skill dilewati.

## Review Focus
- Nomor live dan daily yang sama menunjuk dua game berbeda: jenis di link yang menentukan (Task 1).
- Link ke game user sendiri: tetap "kamu", dan masuk Pola (Task 1).
- Game yang baru selesai dan belum ada di arsip: pesan "coba lagi beberapa menit lagi", bukan "tidak ditemukan" (Task 1).
- Username berisi notasi (`Nf3master`) tidak membuat penjelasan benar ditolak pemeriksa (Task 3).
- Pemain tanpa game atau yang tidak ada: pesan jelas, bukan halaman macet (Task 4).

### Task 1: Server membuka link dan daftar pemain
**Files:** Create `server/links.js`, `test/links.test.js`, `test/others.test.js`; Modify `server/chesscom.js`, `server/index.js`, `server/digest.js`

**Interfaces (Produces):**
- `readTarget(text) -> { kind: 'game', type: 'live'|'daily'|null, id } | { kind: 'player', user }`, melempar galat `status: 400`
- `ChessCom.profile(user = USER)`, `.month(m, user = USER)`, `.lookup(id, type = null) -> record`, `record(g)`
- `POST /api/open {text} -> { kind: 'game', id } | { kind: 'player', user, own }`; `GET /api/player/<nama>`; `GET /api/games?month=&user=`
- Ringkasan digest punya `sides: { w: {accuracy, counts}, b: {...} }`

- [ ] Test `readTarget`: semua bentuk link live/daily/analysis, teks "bagikan" yang memuat link, `/member/`, username, `@username`; ditolak: kosong, situs lain, link chess.com lain.
- [ ] Test server dengan chess.com palsu: link game orang lain → review `src: 'lain'`; nomor sama live/daily; game sendiri; belum selesai (409); Chess960 (422); belum di arsip; tidak ada (404); daftar pemain; tidak masuk `insights` dan `puzzles`; id yang belum dianalisis tetap terbuka sesudah server dinyalakan ulang.
- [ ] Jalankan, pastikan gagal; implementasi; jalankan lagi sampai lolos.

### Task 2: Teks data engine yang netral
**Files:** Create `server/voice.js`; Modify `server/explain.js`, `server/index.js`; Test `test/neutral.test.js`

**Interfaces (Produces):** `SIDE = { w: 'Putih', b: 'Hitam' }`, `studentOf(game) -> 'w'|'b'|null`, `named(text, game) -> string|null`; `fallback(row, mine)` dengan `mine = null` berarti netral; `recap(review, game)` netral kalau `game.src === 'lain'`.

- [ ] Test: tidak ada "kamu"/"lawanmu" di `text` netral untuk semua label, sebutan sisi benar, pelajaran sama untuk kedua warna, lolos `audit`; `recap` menyebut pemenang dan kesalahan kedua sisi; `named` memakai nama asli.
- [ ] Gagal, implementasi, lolos.

### Task 3: Teks Claude yang netral
**Files:** Modify `server/ground.js`, `server/coach.js`, `server/deepen.js`, `server/index.js`; Test `test/neutral.test.js`

**Interfaces (Produces):** `ground(row, null)` berisi label `Putih`/`Hitam`, bukan `murid`/`lawan`; `keyPlies(rows, null)` memilih momen kedua sisi; `explainMoves(review, null, ...)`.

- [ ] Test: DATA dan prompt netral tidak memuat "murid"/"lawan" sebagai label pemain; `keyPlies` netral memuat kesalahan kedua sisi; draf yang menulis "kamu" ditolak; prompt game sendiri sama persis dengan sebelumnya.
- [ ] Gagal, implementasi, lolos.

### Task 4: Halaman
**Files:** Modify `public/js/home.js`, `app.js`, `review.js`, `waiting.js`, `practice.js`, `style.css`, `README.md`; Test `test/pages.test.js`

- [ ] Test jsdom: isian link membuka review dengan kedua nama di sisi yang benar dan tanpa "Kamu"; isian salah menampilkan pesan di bawah kotak; halaman `#/pemain/<nama>` berisi daftar game pemain itu; Latihan menaruh nama Hitam di sisi Hitam dan tanda giliran di baris yang jalan.
- [ ] Gagal, implementasi, lolos; seluruh `npm test` lolos; coba di aplikasi dengan game asli.
