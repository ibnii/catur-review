# Catur Review

Review game chess.com `ibniandarta` di localhost, dengan Stockfish lokal dan penjelasan bahasa Indonesia.

```bash
npm install   # sekali saja
npm start     # buka http://localhost:4321
```

Butuh Node 20+, Stockfish (`brew install stockfish`), dan Claude Code CLI yang sudah login (opsional, untuk penjelasan Claude).

**Tanpa terminal (macOS):** jalankan `npm run autostart:on` sekali. Server menyala sendiri setiap login, jadi cukup buka http://localhost:4321. Jalankan lagi setelah mengubah kode server atau setelan (misalnya `COACH=off npm run autostart:on`; setelan yang tidak ditulis kembali ke default). Untuk mencabut: `npm run autostart:off`. Log ada di `~/Library/Logs/catur-review.log`.

**Game baru:** tekan Refresh di halaman Game untuk mengambil game dan rating terbaru dari chess.com. Data publik chess.com bisa telat beberapa menit; kalau game yang baru selesai belum muncul, coba lagi sebentar lagi.

**Game orang lain:** tempel link game (live atau daily), link profil, atau username chess.com di kotak *Buka game atau pemain lain* di halaman Game. Link game langsung membuka review; username membuka daftar game pemain itu. Penjelasannya netral dan memakai nama kedua pemain, dan gamenya tidak dihitung di Pola dan Latihan. Kalau kamu salah satu pemainnya, game itu diperlakukan seperti game biasa. Varian seperti Chess960 dan game yang belum selesai tidak bisa dibuka. Link dikenali lewat alamat situs chess.com yang tidak resmi; kalau suatu saat berhenti bekerja, cari gamenya lewat username pemainnya.

**Pola:** satu kesalahan yang paling perlu diperbaiki lengkap dengan contoh di papan, kesalahan lain, dan kapan kamu paling sering salah (bagian game, lama berpikir, sisa waktu). Tombol "Latih kesalahan ini" membuka Latihan yang isinya hanya soal dari pola itu. Kesimpulan baru ditulis kalau datanya cukup dan bedanya jelas.

**Lawan Stockfish:** buka menu Main, geser slider Elo (1320–3190, batas dari Stockfish sendiri), pilih warna, lalu main. Game tersimpan di `data/vs/`, bisa dilanjutkan kapan saja, dan bisa direview setelah selesai. Kesalahannya masuk Latihan setelah direview, tetapi tidak dihitung di Pola. Skala Elo Stockfish tidak sama persis dengan rating chess.com.

**Latihan:** pilih materi dulu. *Berdasarkan game saya* memakai kesalahan dari game yang sudah dianalisis. *Opening*, *Mid game*, dan *Endgame* mengambil partai blitz dan rapid acak pemain papan peringkat Chess.com, lalu Stockfish mencari langkah yang mereka lewatkan. Nama tiap pemain ada di sisi papannya sendiri. Soalnya disimpan di `data/top.json` dan progresnya di `data/progress-top.json`.

Yang muncul selalu soal baru. Kalau persediaannya menipis, soal berikutnya dicari sendiri: dari partai pemain top lain, atau dengan menganalisis game Chess.com-mu yang belum pernah diperiksa, mulai dari yang terbaru (tanpa kuota Claude; game itu ikut dihitung di Pola). Soal yang meleset, dilewati, atau sudah waktunya diulang ada di *Ulangi soal lama* di bawah pilihan materi.

Langkah yang salah tetap di papan bersama balasan lawan. Mainkan lanjutannya untuk melihat akibatnya, lalu tekan Coba lagi. Setelah soal terjawab, papan juga tetap terbuka untuk kedua warna. Percobaan dinilai tetapi tidak dihitung.

**Analisis dari foto:** buka menu Foto, lalu seret, tempel (Cmd+V), atau pilih tangkapan layar papan catur. Claude membaca posisinya, kamu mencocokkannya, lalu Stockfish menghitung tiga langkah terbaik. Foto diperkecil di browser dan dikirim ke Claude lewat akunmu; hasilnya tidak disimpan ke riwayat.

**Riwayat langkah:** langkah yang kamu coba di luar game tampil sebagai variasi bercabang di bawah langkah aslinya. Mundur berjalan satu langkah di dalam variasi, dan variasi hilang saat halaman ditutup atau dimuat ulang.

**Kuota Claude:** tombol bintang di menu menentukan apakah Claude menjelaskan tiap game yang dibuka. Kalau dimatikan, Claude hanya bekerja saat kamu menekan Minta Claude menjelaskan game ini atau Tanya Claude. Setelannya disimpan di `data/settings.json`. `COACH=off` tetap mematikan Claude sepenuhnya, dan tombolnya hilang.

Tombol: panah kiri/kanan = langkah, spasi = putar otomatis, N = momen penting berikutnya, F = balik papan, M = suara.

| Variabel | Default | Guna |
|---|---|---|
| `CHESS_USER` | `ibniandarta` | akun chess.com |
| `PORT` | `4321` | port server |
| `NODES` | `350000` | kedalaman analisis per posisi (lebih besar = lebih teliti, lebih lama). Momen penting otomatis dihitung ulang 4 kali lebih dalam |
| `COACH` | nyala | `off` = penjelasan hanya dari data engine, tanpa memakai kuota Claude |
| `COACH_EFFORT` | `medium` | kedalaman berpikir Claude |
| `COACH_MODEL` | `opus` | model Claude untuk penjelasan |
| `PHOTO_MODEL` | `opus` | model Claude untuk membaca foto |

Hasil analisis, penjelasan, dan progres latihan ada di `data/`, dan tidak ikut masuk git. Progres dan setelan punya cadangan satu versi (`.bak`); kalau berkasnya rusak, cadangan itu yang dipakai dan isi yang rusak disisihkan sebagai `.rusak-…`. `data/ringkas/` berisi ringkasan per game supaya halaman cepat terbuka; aman dihapus karena dihitung ulang sendiri, juga setiap kali analisis atau aturan penilaiannya berubah.
 Label mengikuti ambang expected points yang dipublikasikan chess.com, jadi mirip tapi tidak selalu identik.
Papan interaktif memakai chessground (GPL-3.0). Gambar buah dan kotak papan dibuat oleh `scripts/pieces.mjs`; latar ada di `public/bg.webp` (ganti file itu kalau mau foto lain).

## Cara penjelasan dibuat

1. `server/ground.js` menghitung fakta dari papan dan varian Stockfish: siapa menyerang dan menjaga apa, pin, tangkapan legal, material.
2. Claude menulis penjelasan hanya dari fakta itu (`server/coach.js`).
3. Program memeriksa tiap klaim, lalu Claude kedua memeriksa ulang. Yang tetap salah tidak ditampilkan; diganti teks dari data engine (`server/explain.js`).
4. Ringkasan game ditulis dari penjelasan yang lolos. Langkah yang disebutnya harus ada di game itu.

Teks dari data engine disusun tanpa AI: pola taktik, ancaman yang dibiarkan, skak berulang, serta penjaga, penyerang, dan jalan buah yang berubah. Untuk tiap kesalahan, Stockfish juga ditanya apa yang diancam langkah terbaik dan apa yang diancam balasan lawan (`server/deepen.js`). Kalau sebabnya tidak bisa dibuktikan, teksnya berkata begitu. Ia juga menulis ringkasan game dari pola kesalahan yang berulang. Untuk memakai versi ini saja: `COACH=off npm start`.

Kalau Claude gagal di tengah jalan, yang sudah jadi tetap disimpan di `data/coach/`, dan sisanya dilanjutkan saat gamenya dibuka lagi, paling banyak 3 kali. Sesudah itu pakai tombol Tanya Claude di langkahnya. Klaim yang diperbaiki pemeriksa dicatat di `salah`, alasan penolakan di `rejected`; keduanya tidak tampil di halaman.

## Test

`npm test` membutuhkan Stockfish dan Node 22.22+ (untuk jsdom), tetapi tidak memakai internet atau kuota Claude. Test tampilan (`test/pages.test.js`, `test/board.test.js`) membuka halaman sungguhan di jsdom lewat `scripts/dom.mjs`.
