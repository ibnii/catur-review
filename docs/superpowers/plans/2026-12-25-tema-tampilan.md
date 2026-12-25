# Tema Tampilan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** User bisa memilih tema papan, background, dan memakai foto sendiri.

**Architecture:** `theme.js` memegang daftar tema, pilihan tersimpan, dan menulis variabel CSS di `<html>`. `look.js` menggambar panelnya. `style.css` hanya membaca variabel, jadi semua halaman ikut.

**Tech Stack:** JavaScript modul browser, CSS, `node:test` + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-25-tema-tampilan-design.md`

## Global Constraints
- Teks bahasa Indonesia. Tanpa dependensi npm baru, tanpa perubahan server.
- JANGAN commit atau push tanpa izin user.

## Review Focus
- Isi localStorage rusak atau id tidak dikenal: tampilan bawaan.
- Penyimpanan penuh saat mengunggah: pesan jelas, tampilan lama tetap.
- Berkas bukan gambar: pesan jelas, tampilan lama tetap.
- Foto sangat terang: digelapkan cukup supaya teks terbaca.
- Tombol keyboard di panel: tidak ikut menggerakkan game di halaman review.

### Task 1: Data dan penyimpanan tema
**Files:** Create `public/js/theme.js`; Modify `public/style.css`; Test `test/theme.test.js`

**Produces:** `BOARDS`, `BACKDROPS` (`{id,name,art,...}[]`), `look()` → `{board,bg}`, `setLook(patch)`, `applyLook()`, `photo()` → `{url,dim}|null`, `savePhoto({url,dim})`, `dropPhoto()`, `dimFor(brightest)` → 0.35–0.8, `readPhoto(file)` → `Promise<{url,dim}>`.
- [x] Tes: bawaan, tersimpan, data rusak, penyimpanan penuh, `dimFor(255) >= .74`, `dimFor(40) === .35`; lihat gagal
- [x] Buat `theme.js`, sambungkan `--board`, `--light`, `--backdrop` ke CSS; lihat lulus

### Task 2: Panel Tampilan
**Files:** Create `public/js/look.js`; Modify `public/js/app.js`, `public/js/icons.js`, `public/style.css`, `README.md`; Test `test/theme.test.js`

**Produces:** `bindLook(button)`.
- [x] Tes: buka, pilih, reset, Escape menutup dan fokus kembali, keydown tidak bocor, berkas rusak; lihat gagal
- [x] Buat panelnya; lihat lulus
- [x] `npm test`, lalu cek di browser ukuran desktop dan ponsel
