# Game orang lain lewat link atau username

Disetujui di chat, 25 Desember 2026.

## Tujuan
Belajar dari game yang bukan milik sendiri, dengan review yang sama seperti game sendiri.

## Yang dibuat
1. **Satu kotak di halaman Game** untuk link game, link profil, atau username chess.com.
2. **Link game** langsung membuka review, dengan Putih di bawah. Kalau user salah satu pemainnya, game itu diperlakukan seperti game biasa.
3. **Username atau link profil** membuka daftar game pemain itu, dengan filter bulan, jenis, dan hasil.
4. **Penjelasan netral:** menyebut nama kedua pemain, dan kesalahan keduanya dibahas setara. Berlaku untuk teks dari data engine dan dari Claude.
5. **Pesan yang jelas** untuk link yang salah, game yang belum selesai, dan varian seperti Chess960.
6. **Nama di sisi papannya sendiri**, di review maupun Latihan: pemain yang memegang Hitam ditulis di sisi Hitam, seperti di chess.com, dan ikut berpindah saat papan dibalik. Di Latihan, tanda giliran ada di baris pemain yang jalan.

## Batasan
- Game orang lain tidak masuk Pola dan Latihan.
- Claude mengikuti tombol bintang, sama seperti game sendiri.
- Tidak ada daftar riwayat; link yang sama membuka hasil yang tersimpan.
- Teks untuk game sendiri tidak berubah. Tanpa dependensi npm baru.

## Pendekatan mengambil game
- **Alamat internal situs chess.com untuk mengenali link, lalu arsip publik untuk isinya (dipilih).** Isi dan jamnya sama dengan game sendiri. Alamat itu tidak resmi, jadi bisa berubah; pencarian lewat username tidak bergantung padanya.
- **Hanya username.** Sepenuhnya resmi, tetapi link game tidak bisa dipakai.
- **Tempel PGN.** Tidak bergantung pada chess.com, tetapi bukan yang diminta.

## Pendekatan penjelasan
- **Nama pemain (dipilih).** Cocok untuk game yang tidak dimainkan user.
- **Pilih satu sisi sebagai "kamu".** Perubahan lebih kecil, tetapi muncul kalimat seperti "Kamu menang".

## Keputusan pembuat
- Nomor game live dan daily bisa sama untuk dua game berbeda, jadi jenisnya dibaca dari link.
- Game orang lain ditandai `src: 'lain'`, dengan `color: 'w'` hanya untuk arah papan.
