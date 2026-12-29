# Import PGN

Disetujui di chat, 29 Desember 2026.

## Tujuan
Mereview game yang tidak ada di chess.com (Lichess, turnamen, partai terkenal) dengan review yang sama seperti game lain.

## Yang dibuat
1. **Panel Import PGN di halaman Game:** tempel teks atau pilih file `.pgn`. File berisi banyak game menampilkan daftar untuk memilih satu.
2. **Pilihan sisi:** Putih, Hitam, atau Bukan saya. Terpilih otomatis kalau nama di PGN sama dengan username.
3. **Game sendiri** memakai "kamu" dan masuk Pola serta Latihan. **Bukan saya** dijelaskan netral dan tidak dihitung.
4. **Daftar Game import** di halaman Game. PGN yang sama membuka review yang sudah ada.
5. **Penolakan yang jelas** untuk PGN kosong, langkah tidak legal, varian, dan posisi awal khusus.

## Batasan
- Rating, tanggal, jam, atau hasil yang kosong tidak dikarang. Komentar dan variasi diabaikan; jam di komentar (`%clk`) dipakai.
- Tanpa dependensi npm baru. Teks penjelasan game lain tidak berubah.

## Pendekatan
- **Dibaca dan disimpan di server (dipilih).** Review bertahan dan bisa masuk Pola serta Latihan.
- **Hanya di browser.** Lebih kecil, tetapi review hilang saat halaman dimuat ulang.
- **Semua dianggap game orang lain.** Paling sederhana, tetapi kesalahan sendiri tidak ikut dilatih.

## Keputusan pembuat
- Game sendiri ditandai `src: 'pgn'`, yang lain `src: 'lain'`. Disimpan di `data/pgn/<id>.json`; id dihitung dari pemain, tanggal, dan langkahnya.
- Mengimpor ulang dengan sisi lain memindahkan game itu ke sisi baru, tidak membuat game kedua. Hitungan Stockfish dipakai lagi.
- PGN chess.com dari game user sendiri membuka game aslinya, supaya tidak terhitung dua kali. Kalau chess.com tidak terjangkau, tetap diimpor.
- Hasil yang tidak tercatat disimpan sebagai `null`, kecuali posisi akhirnya sudah skakmat atau remis.
