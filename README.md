# Catur Review

Review game chess.com di komputer sendiri, dengan Stockfish lokal dan penjelasan berbahasa Indonesia.

Tiap langkah diberi label seperti di chess.com (Brilliant, Best, Mistake, Blunder, dan seterusnya), lengkap dengan sebab, akibat, dan langkah yang lebih baik. Kesalahanmu lalu dikumpulkan menjadi pola dan soal latihan.

![Halaman review: korban menteri Paul Morphy diberi label Brilliant, lengkap dengan penjelasannya](docs/screenshots/review.webp)

*Partai Opera (Paul Morphy, 1858), dibuka lewat Import PGN.*

**Isi:** [Fitur](#fitur) · [Menjalankan](#menjalankan) · [Cara pakai](#cara-pakai) · [Setelan](#setelan) · [Data dan privasi](#data-dan-privasi) · [Cara penjelasan dibuat](#cara-penjelasan-dibuat) · [Test](#test) · [Kredit](#kredit) · [Lisensi](#lisensi)

## Fitur

- **Review game** milikmu dari chess.com, langkah demi langkah, dengan papan yang bisa dicoba-coba.
- **Game orang lain** lewat link game, link profil, atau username.
- **Import PGN** dari Lichess, turnamen, atau aplikasi lain.
- **Pola:** kesalahan yang paling sering berulang dan kapan biasanya terjadi.
- **Latihan** dari kesalahanmu sendiri atau dari partai pemain papan atas.
- **Lawan Stockfish** dengan Elo yang bisa diatur, lalu review hasilnya.
- **Analisis dari foto** papan catur.
- **Tema papan dan background**, termasuk memakai foto sendiri.

## Menjalankan

Yang dibutuhkan:

- Node.js 20 atau lebih baru
- Stockfish (`brew install stockfish`)
- Claude Code CLI yang sudah login. Opsional: dipakai untuk penjelasan yang lebih luwes dan untuk membaca foto.

```bash
git clone https://github.com/ibnii/catur-review.git
cd catur-review
npm install
CHESS_USER=username_kamu npm start
```

Lalu buka http://localhost:4321. Tanpa `CHESS_USER`, yang dipakai adalah akun `ibniandarta`.

### Menyala sendiri di macOS

```bash
CHESS_USER=username_kamu npm run autostart:on
```

Cukup sekali. Server menyala setiap login, jadi tinggal buka http://localhost:4321. Jalankan lagi setelah mengubah kode server atau setelan; setelan yang tidak ditulis kembali ke default. Untuk mencabut: `npm run autostart:off`. Log ada di `~/Library/Logs/catur-review.log`.

## Cara pakai

### Game

Tekan Refresh untuk mengambil game dan rating terbaru. Data publik chess.com bisa telat beberapa menit; kalau game yang baru selesai belum muncul, coba lagi sebentar lagi.

| Tombol | Guna |
|---|---|
| Panah kiri / kanan | Langkah sebelumnya / berikutnya |
| Spasi | Putar otomatis |
| N | Momen penting berikutnya |
| F | Balik papan |
| M | Suara |

Langkah yang kamu coba di luar game tampil sebagai variasi bercabang di bawah langkah aslinya. Mundur berjalan satu langkah di dalam variasi, dan variasi hilang saat halaman ditutup atau dimuat ulang.

### Game orang lain

Tempel link game (live atau daily), link profil, atau username chess.com di kotak *Buka game atau pemain lain* di halaman Game. Link game langsung membuka review; username membuka daftar game pemain itu.

- Penjelasannya netral dan memakai nama kedua pemain.
- Gamenya tidak dihitung di Pola dan Latihan. Kalau kamu salah satu pemainnya, game itu diperlakukan seperti game biasa.
- Varian seperti Chess960 dan game yang belum selesai tidak bisa dibuka.
- Link dikenali lewat alamat situs chess.com yang tidak resmi. Kalau suatu saat berhenti bekerja, cari gamenya lewat username pemainnya.

### Import PGN

Buka *Import PGN* di halaman Game, tempel teksnya atau pilih file `.pgn`, lalu pilih kamu main sebagai siapa. Kalau filenya berisi banyak game, pilih satu dari daftarnya.

- Game yang kamu mainkan ikut dihitung di Pola dan Latihan. *Bukan saya* membuat penjelasannya netral dan tidak dihitung.
- Salah pilih sisi? Import lagi PGN yang sama dengan sisi yang benar; gamenya dipindahkan, tidak digandakan.
- PGN chess.com dari game-mu sendiri membuka game aslinya.
- Varian seperti Chess960 dan game dari posisi awal khusus tidak bisa dibuka.

### Pola

![Halaman Pola: kesalahan yang perlu diperbaiki dulu, dengan contoh di papan](docs/screenshots/pola.webp)

Menampilkan satu kesalahan yang paling perlu diperbaiki lengkap dengan contoh di papan, kesalahan lain, dan kapan kamu paling sering salah (bagian game, lama berpikir, sisa waktu). Tombol *Latih kesalahan ini* membuka Latihan yang isinya hanya soal dari pola itu. Kesimpulan baru ditulis kalau datanya cukup dan bedanya jelas.

### Latihan

*Berdasarkan game saya* memakai kesalahan dari game yang sudah dianalisis. *Opening*, *Mid game*, dan *Endgame* mengambil partai blitz dan rapid acak pemain papan peringkat chess.com, lalu Stockfish mencari langkah yang mereka lewatkan. Nama tiap pemain ada di sisi papannya sendiri.

Yang muncul selalu soal baru. Kalau persediaannya menipis, soal berikutnya dicari sendiri: dari partai pemain top lain, atau dengan menganalisis game chess.com-mu yang belum pernah diperiksa, mulai dari yang terbaru (tanpa kuota Claude; game itu ikut dihitung di Pola). Soal yang meleset, dilewati, atau sudah waktunya diulang ada di *Ulangi soal lama*.

Langkah yang salah tetap di papan bersama balasan lawan. Mainkan lanjutannya untuk melihat akibatnya, lalu tekan *Coba lagi*. Setelah soal terjawab, papan tetap terbuka untuk kedua warna. Percobaan dinilai tetapi tidak dihitung.

### Lawan Stockfish

![Halaman Main: slider Elo, pilihan warna, dan game sebelumnya](docs/screenshots/lawan-stockfish.webp)

Buka menu Main, geser slider Elo (1320–3190, batas dari Stockfish sendiri), pilih warna, lalu main. Game bisa dilanjutkan kapan saja dan bisa direview setelah selesai. Kesalahannya masuk Latihan setelah direview, tetapi tidak dihitung di Pola. Skala Elo Stockfish tidak sama persis dengan rating chess.com.

### Analisis dari foto

Buka menu Foto, lalu seret, tempel (Cmd+V), atau pilih tangkapan layar papan catur. Claude membaca posisinya, kamu mencocokkannya, lalu Stockfish menghitung tiga langkah terbaik. Foto diperkecil di browser dan dikirim ke Claude lewat akunmu; hasilnya tidak disimpan ke riwayat.

### Tampilan

![Pilihan tema papan dan background](docs/screenshots/tema.webp)

Tombol palet di menu membuka pilihan tema papan dan background. Pilihan langsung berlaku di semua halaman dan disimpan di browser itu saja. *Pakai foto sendiri* menjadikan fotomu background: fotonya dikecilkan, digelapkan supaya teks tetap terbaca, dan tidak dikirim ke mana pun. *Kembali ke bawaan* mengembalikan tampilan awal.

Menambah tema cukup satu baris di `BOARDS` atau `BACKDROPS` dalam `public/js/theme.js`.

### Kuota Claude

Tombol bintang di menu menentukan apakah Claude menjelaskan tiap game yang dibuka. Kalau dimatikan, Claude hanya bekerja saat kamu menekan *Minta Claude menjelaskan game ini* atau *Tanya Claude*. `COACH=off` mematikan penjelasan Claude sepenuhnya, dan tombolnya hilang.

## Setelan

Ditulis sebelum perintahnya, misalnya `COACH=off npm start`.

| Variabel | Default | Guna |
|---|---|---|
| `CHESS_USER` | `ibniandarta` | Akun chess.com |
| `PORT` | `4321` | Port server |
| `NODES` | `350000` | Kedalaman analisis per posisi (lebih besar = lebih teliti, lebih lama). Momen penting otomatis dihitung ulang 4 kali lebih dalam |
| `COACH` | nyala | `off` = penjelasan hanya dari data engine, tanpa memakai kuota Claude |
| `COACH_EFFORT` | `medium` | Kedalaman berpikir Claude |
| `COACH_MODEL` | `opus` | Model Claude untuk penjelasan |
| `PHOTO_MODEL` | `opus` | Model Claude untuk membaca foto |

## Data dan privasi

Tidak perlu API key atau password chess.com. Server hanya bisa dibuka dari komputermu sendiri (`127.0.0.1`). Aplikasi mengambil data publik dari chess.com; isi game yang dibuka dan foto papan dikirim ke Claude lewat akunmu. Penjelasan otomatisnya menyala secara bawaan; lihat [Kuota Claude](#kuota-claude) untuk mematikannya.

Hasil analisis, penjelasan, dan progres latihan ada di `data/`, dan tidak ikut masuk git.

- Progres dan setelan punya cadangan satu versi (`.bak`). Kalau berkasnya rusak, cadangan itu yang dipakai dan isi yang rusak disisihkan sebagai `.rusak-…`.
- `data/ringkas/` berisi ringkasan per game supaya halaman cepat terbuka. Aman dihapus: dihitung ulang sendiri, juga setiap kali analisis atau aturan penilaiannya berubah.
- `data/top.json` dan `data/progress-top.json` berisi soal dari pemain top dan progresnya; `data/vs/` berisi game lawan Stockfish, dan `data/pgn/` berisi game import.

## Cara penjelasan dibuat

1. `server/ground.js` menghitung fakta dari papan dan varian Stockfish: siapa menyerang dan menjaga apa, pin, tangkapan legal, material.
2. Claude menulis penjelasan hanya dari fakta itu (`server/coach.js`).
3. Program memeriksa tiap klaim, lalu Claude kedua memeriksa ulang. Yang tetap salah tidak ditampilkan; diganti teks dari data engine (`server/explain.js`).
4. Ringkasan game ditulis dari penjelasan yang lolos. Langkah yang disebutnya harus ada di game itu.

Teks dari data engine disusun tanpa AI: pola taktik, ancaman yang dibiarkan, skak berulang, serta penjaga, penyerang, dan jalan buah yang berubah. Untuk tiap kesalahan, Stockfish juga ditanya apa yang diancam langkah terbaik dan apa yang diancam balasan lawan (`server/deepen.js`). Kalau sebabnya tidak bisa dibuktikan, teksnya berkata begitu.

Kalau Claude gagal di tengah jalan, yang sudah jadi tetap disimpan di `data/coach/`, dan sisanya dilanjutkan saat gamenya dibuka lagi, paling banyak 3 kali. Sesudah itu pakai tombol *Tanya Claude* di langkahnya. Klaim yang diperbaiki pemeriksa dicatat di `salah`, alasan penolakan di `rejected`; keduanya tidak tampil di halaman.

Label mengikuti ambang expected points yang dipublikasikan chess.com, jadi mirip tetapi tidak selalu identik.

## Test

```bash
npm test
```

Butuh Stockfish dan Node 22.22+ (untuk jsdom), tetapi tidak memakai internet atau kuota Claude. Test tampilan membuka halaman sungguhan di jsdom lewat `scripts/dom.mjs`.

## Kredit

- Papan interaktif: [chessground](https://github.com/lichess-org/chessground) (GPL-3.0)
- Aturan catur: [chess.js](https://github.com/jhlywa/chess.js)
- Gambar buah dan kotak papan dibuat oleh `scripts/pieces.mjs`. Latar bawaan `public/bg.webp` dirender dengan Blender oleh `scripts/backdrop.py`.

## Lisensi

[GPL-3.0](LICENSE) atau versi yang lebih baru. Kamu boleh memakai, mengubah, dan menyebarkannya, asalkan versi yang kamu sebarkan tetap berlisensi sama dan kode sumbernya tersedia.
