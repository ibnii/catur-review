# Analisis dari foto dan bar evaluasi

Disetujui di chat, 24 Desember 2026.

## Tujuan
Posisi yang terlihat di video, stream, atau situs lain bisa langsung dianalisis, bukan hanya game chess.com milik sendiri. Selama menganalisis, bar vertikal seperti di chess.com menunjukkan siapa yang unggul.

## Yang dibuat
1. **Menu "Foto".** Seret gambar, tempel dengan Cmd+V, atau pilih file.
2. **Layar cek.** Foto tampil di samping papan hasil bacaan. Buah, giliran jalan, dan hak rokade bisa dibetulkan. Posisi mustahil ditolak dengan alasan yang jelas.
3. **Analisis.** Papan, bar vertikal, 3 langkah terbaik Stockfish, dan panah. Buah bisa digeser untuk mencoba langkah; bar ikut bergerak.
4. **Bar di semua halaman.** Angka tanpa tanda minus, di sisi yang unggul. Bar ikut bergerak saat varian diputar di halaman review.

## Bukan bagian ini
- Riwayat analisis foto.
- Penjelasan Claude untuk posisi foto.
- Janji akurasi untuk foto papan kayu dari samping (belum diuji).

## Batasan
- Tanpa dependensi npm baru. Teks antarmuka bahasa Indonesia.
- Foto hanya dikirim ke Claude lewat Claude Code CLI milik user, tanpa tool. Stockfish tetap lokal.
- Mode "coba lagi" dan Latihan tetap menampilkan "?" di bar supaya jawabannya tidak bocor.

## Pendekatan
- **Claude membaca foto (dipilih).** 12 dari 12 pembacaan tepat pada tiga foto contoh dengan tiga bentuk buah berbeda, sekitar 4 detik. Butuh internet dan memakai kuota akun.
- **Pengenal gambar lokal.** Offline, tetapi harus dilatih atau diberi contoh untuk tiap bentuk buah; ketiga foto contoh sudah berbeda semua.

## Keputusan pembuat
- Giliran dihitung program dari petak langkah terakhir yang disorot, bukan dari tebakan Claude. Kalau tidak ada sorotan: petunjuk Claude, lalu raja yang diskak, lalu Putih.
- Rokade dianggap masih boleh kalau raja dan benteng masih di petak awal; bisa dimatikan di layar cek.
- Gambar diperkecil dan ditulis ulang di browser sebelum dikirim, jadi metadata seperti lokasi ikut hilang.
- Posisi tersimpan di alamat halaman, jadi memuat ulang halaman tidak menghilangkannya.
