# Tema papan dan background

Disetujui di chat, 25 Desember 2026.

## Tujuan
Tampilan bisa disesuaikan dengan selera, seperti di chess.com.

## Yang dibuat
1. **Tombol "Tampilan"** di menu, di sebelah tombol suara. Panelnya berisi contoh kecil tiap pilihan, dan pilihan langsung berlaku di semua halaman.
2. **8 tema papan:** Bawaan, Hijau, Kayu, Biru, Ungu, Merah muda, Pasir, Abu-abu.
3. **6 background:** Bidak catur (bawaan), Polos gelap, Hijau, Biru malam, Kayu gelap, Senja.
4. **Foto sendiri** sebagai background: dikecilkan otomatis, digelapkan supaya teks terbaca, dan hanya disimpan di browser. Fotonya bisa diganti atau dihapus.
5. **Tombol "Kembali ke bawaan".** Pilihan tetap tersimpan setelah halaman ditutup.

## Batasan
- Semua background bernuansa gelap, karena teks aplikasi terang.
- Bentuk buah tidak berubah. Tidak menyalin gambar chess.com.
- Pilihan berlaku per browser. Tanpa dependensi npm baru, tanpa perubahan server.

## Pendekatan
- **Digambar dengan CSS, disimpan di browser (dipilih).** Ringan, dan tema baru cukup satu baris.
- **Satu berkas gambar per tema.** Teksturnya bisa lebih kaya, tetapi lebih berat dan repot ditambah.
- **Disimpan di server.** Sama di semua perangkat, tetapi terlalu rumit untuk kebutuhan ini.

## Keputusan pembuat
- Panel tidak menutupi seluruh halaman, supaya papan terlihat saat memilih. Tertutup lewat tombol tutup, Escape, atau klik di luar.
- Kadar gelap foto mengikuti bagian foto yang paling terang, jadi foto yang sudah gelap tidak ikut jadi hitam.
- Pilihan "Kembali ke bawaan" tidak menghapus foto; menghapus foto punya tombol sendiri.
