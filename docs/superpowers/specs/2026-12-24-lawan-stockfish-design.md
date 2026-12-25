# Lawan Stockfish

Disetujui di chat, 24 Desember 2026.

## Tujuan
Latihan melawan lawan yang kekuatannya bisa diatur, lalu gamenya direview seperti game chess.com.

## Yang dibuat
1. **Menu "Main".** Slider Elo 1320–3190 (langkah 10, awalnya dekat rating rapid), pilihan warna (Putih, Hitam, Acak), dan daftar game lawan Stockfish. Pilihan terakhir diingat.
2. **Halaman bermain.** Papan, daftar langkah, Urungkan, Menyerah, Balik papan. Tanpa jam, bar evaluasi, dan petunjuk.
3. **Game tersimpan** di `data/vs/`. Yang belum selesai bisa dilanjutkan.
4. **Selesai:** hasil, "Review game ini", "Main lagi". Kesalahan dari game yang sudah direview masuk Latihan, tidak masuk Pola.

## Batasan
- Batas Elo berasal dari `UCI_Elo` Stockfish. Skalanya tidak sama dengan rating chess.com.
- Tanpa dependensi npm baru. Teks antarmuka bahasa Indonesia.

## Pendekatan
- **Stockfish di server lokal, proses tersendiri (dipilih).** Batas Elo tidak melemahkan engine analisis.
- **Stockfish WASM di browser.** Menambah unduhan besar tanpa manfaat di aplikasi lokal.
- **Claude sebagai lawan.** Elo tidak bisa diatur.

## Keputusan pembuat
- Server memegang keadaan game; langkah pemain disimpan sebelum engine membalas, jadi halaman boleh ditutup kapan saja.
- Engine menerima seluruh riwayat langkah, supaya mengenali pengulangan posisi. Waktu pikirnya 0,7 detik.
- Remis otomatis: stalemate, material kurang, pengulangan tiga kali, 50 langkah.
- Menyerah sebelum melangkah menghapus game, karena tidak ada yang bisa direview.
