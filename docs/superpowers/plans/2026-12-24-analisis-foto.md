# Analisis Foto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menganalisis posisi catur dari foto, dengan bar evaluasi vertikal bergaya chess.com di semua halaman papan.

**Architecture:** Browser mengecilkan gambar lalu mengirimnya ke server lokal; server meminta Claude Code CLI membaca 64 petak dan memeriksa jawabannya. Aturan posisi (validasi, giliran, rokade, FEN) ada di satu modul murni yang dipakai server dan browser. Analisis memakai kumpulan Stockfish yang sudah ada.

**Tech Stack:** Node 20+ (http, node:test), chess.js, chessground, Stockfish, Claude Code CLI.

**Spec:** docs/superpowers/specs/2026-12-24-analisis-foto-design.md

## Global Constraints
- Tanpa dependensi npm baru; teks antarmuka bahasa Indonesia.
- Claude dipanggil tanpa tool (`--safe-mode --tools ""`).
- Folder ini bukan repo git dan user melarang commit tanpa izin: tidak ada langkah commit.

## Review Focus
- Foto dengan Hitam di bawah: posisi harus diputar ke sudut pandang Putih (Task 1).
- Foto yang hanya memuat sebagian papan atau bukan papan: pesan jelas, bukan posisi karangan (Task 2).
- Hasil baca tanpa raja atau dengan skak mustahil: tidak boleh sampai ke Stockfish, yang bisa mati (Task 1, 3).
- Posisi yang sudah skakmat atau pat: analisis tampil tanpa langkah, tidak macet (Task 3).
- Foto lebih besar dari batas body JSON 100 KB yang sekarang (Task 3).

---

### Task 1: Aturan posisi
**Files:** Create `public/js/position.js`; Test `test/position.test.js`

**Produces** (placement = bagian pertama FEN; `Chess` diberikan pemanggil seperti di `san.js`):
- `toPlacement(rows: string[8], bottom: 'w'|'b'): string` — melempar Error bila bentuknya salah
- `rotate(placement): string`, `pieceAt(placement, sq): string|null`
- `castles(placement): string` — bagian dari `KQkq` yang mungkin
- `cleanLast(placement, last): [from,to]|null`
- `guessTurn(Chess, placement, last, hint): 'w'|'b'`
- `issues(Chess, placement, turn): string[]`
- `buildFen({ placement, turn, castling, last }): string` — termasuk petak en passant
- `verdict(eval, turn): string`

- [x] Tulis tes: ketiga foto contoh, papan terbalik, `last` tertukar, giliran, rokade, en passant, tiap jenis posisi mustahil
- [x] `node --test test/position.test.js` gagal, implementasi, lalu lulus

### Task 2: Pembaca foto
**Files:** Create `server/claude.js` (pindahan `CoachError`, `slot`, `askClaude` dari `coach.js`), `server/photo.js`; Modify `server/coach.js`; Test `test/photo.test.js`

**Produces:**
- `askClaude(system, prompt, { model, effort, image?: {type, data}, timeout }): Promise<string>`
- `parsePhoto(text): { placement, bottom, last, turn }` — melempar `CoachError('noboard' | 'partial' | 'bad')`
- `readPhoto({ type, data }, { ask }): Promise<...>` — mengulang sekali bila `bad`

- [x] Tulis tes `parsePhoto` dan pengulangan dengan `ask` palsu; gagal, implementasi, lulus
- [x] Tes lama tetap lulus setelah `askClaude` dipindah

### Task 3: API
**Files:** Modify `server/index.js`; Test `test/api.test.js` (server sungguhan, `DATA_DIR` sementara, `CLAUDE_BIN` palsu)

**Produces:**
- `POST /api/photo {type, data}` → hasil `readPhoto`; 415 untuk tipe lain, batas 12 MB
- `POST /api/position {fen, move?}` → `{ fen, over, depth, win, eval, lines: [{uci, pv, san, win, eval}], move?: {san, from, to, captured, label, loss} }`
- `POST /api/eval {fen}` → `{ win, eval }`

- [x] Tes: posisi foto 3 menguntungkan Hitam, skakmat tanpa `lines`, posisi mustahil 400, langkah ilegal 400, body foto 300 KB diterima; gagal, implementasi, lulus

### Task 4: Bar dan pemutar varian
**Files:** Create `public/js/line.js`; Modify `public/js/util.js`, `public/js/board.js`, `public/js/review.js`; Test `test/util.test.js`

**Produces:**
- `barText(text): string` — membuang tanda `+`/`−`; dipakai di `board.evalBar`
- `runLine(board, { fen, pv, last, running: () => boolean }): Promise<boolean>` — memutar varian dan menggerakkan bar lewat `/api/eval`

- [x] Tes `barText`; ganti `playLine` di review dengan `runLine`

### Task 5: Halaman Foto
**Files:** Create `public/js/photo.js`, `public/js/editor.js`; Modify `public/js/app.js`, `public/js/icons.js`, `public/style.css`, `README.md`

**Produces:** rute `#/foto` dan `#/foto/<FEN ter-encode>`; `makeEditor(host, { placement, side, last, onChange })`

- [x] Uji di browser: ketiga foto lewat tempel dan pilih file, gambar 4 (papan terpotong), Hitam di bawah, coba langkah, putar varian, lebar 390 dan 1440
