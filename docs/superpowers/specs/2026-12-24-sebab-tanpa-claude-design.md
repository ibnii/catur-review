# Sebab yang lebih tepat di penjelasan tanpa Claude

Disetujui di chat ("Paket lengkap"), 24 Desember 2026.

## Tujuan
Teks yang disusun tanpa AI harus menyebut sebab utama sebuah kesalahan, bukan sekadar sesuatu yang benar tentang posisinya. Di 12 game tersimpan (152 kesalahan): 30 teks tidak punya sebab konkret, 19 hanya menyebut langkah terbaik "lebih kuat", 4 menyebut sebab yang salah, dan 2 menutupi taktik balasan lawan.

## Yang dibuat
1. **Pemilihan sebab.** Kalau langkah itu kehilangan material lebih banyak daripada yang dilewatkan, kehilangannya yang disebut. "Melewatkan material" hanya dipakai kalau langkah terbaik memang memenangkan material. Taktik balasan lawan selalu ikut disebut.
2. **Klaim yang dirapikan.** "Dengan aman" hanya kalau buahnya tidak langsung dimakan balik.
3. **Skak berulang.** Remis lewat skak berulang dikenali, baik yang terlewat maupun yang dibiarkan.
4. **Dua pertanyaan baru ke Stockfish** untuk tiap kesalahan: apa yang diancam langkah terbaik, dan apa yang diancam balasan lawan. Caranya sama dengan pencarian ancaman yang sudah ada: giliran dioper, lalu dilihat apa yang dimenangkan.

## Saringan ancaman
Ancaman hanya disebut kalau semuanya terpenuhi:
- memenangkan material atau skakmat dalam 4 langkah, dan mengubah peluang menang sedikitnya 8 poin persen;
- hasilnya sudah terlihat di langkah pertama atau kedua;
- bukan tangkapan yang sudah tersedia sebelum langkah yang membuatnya;
- untuk balasan lawan: balasan itu bukan balasan yang sama terhadap langkah terbaik, karena kalau sama, itu bukan pembedanya.

## Bukan bagian ini
- Prompt, aturan, dan versi penjelasan Claude. Teks Claude yang tersimpan tidak ditulis ulang.
- Model AI lokal.
- Rencana jangka panjang. Kalau sebabnya tidak bisa dibuktikan, teksnya tetap berkata begitu.

## Pendekatan
- **Perbaikan sebab saja.** Tanpa waktu tambahan, tapi sebagian besar teks tanpa sebab tetap kosong.
- **Perbaikan sebab dan dua pertanyaan ke Stockfish (dipilih).** Di 10 game, 36 dari 63 teks yang samar mendapat ancaman konkret, dengan tambahan 3-4 detik per game.
- **Model AI lokal.** Masalahnya di pemilihan sebab, bukan bahasa.

## Hasil di 12 game yang sama
| | Sebelum | Sesudah |
|---|---|---|
| Tanpa sebab konkret | 30 | 16 |
| Sebabnya salah | 4 | 0 |
| Kesalahan murid tanpa pelajaran | 25 | 15 |
| Langkah terbaik hanya "lebih kuat" | 19 | 17 |

Melengkapi 12 game butuh 226 pertanyaan, 23 detik. Semua 625 teks lolos pemeriksa klaim.

## Keputusan pembuat
- Pertanyaan baru dihitung untuk semua kesalahan, bukan hanya momen penting, karena teks tanpa AI tampil di semua langkah.
- Game yang sudah dianalisis dilengkapi saat dibuka: hanya pertanyaan baru yang dihitung, analisis lamanya tidak diulang.
