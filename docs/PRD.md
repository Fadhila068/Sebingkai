# PRD — Photobooth LDR (v2)

> Versi 2, 30 Nov 2026. Menggantikan `PRD/PRD – Photobooth LDR.pdf` (v1, 26 Nov 2026).
> Disusun ulang mengikuti desain Figma (acuan utama) dan keputusan pemilik proyek yang tercatat di `IMPLEMENTATION_PLAN.md` bagian 4.
> Ringkasan perubahan dari v1 ada di bagian 11.

## 1. Ringkasan produk

Photobooth LDR adalah photobooth di browser, tanpa instal aplikasi dan tanpa akun. Pengguna memilih booth, mengatur strip, berfoto dengan countdown, lalu menerima strip lewat unduhan dan email. Mode **Together** memungkinkan dua orang di dua perangkat (misalnya dua kota) berfoto dalam satu strip.

- **Masalah:** pasangan, keluarga, dan teman yang berjauhan tidak bisa membuat foto bersama ala photobooth. Photobooth fisik hanya bisa dipakai di lokasinya.
- **Solusi:** sesi photobooth di browser. Pilih booth, atur frame/filter, ambil foto, simpan strip.
- **Model bisnis:** Free (Rp0) dan Premium (Rp15.000 per sesi, QRIS lewat Midtrans). Premium membuka frame eksklusif dan resolusi HD.

## 2. Tujuan & metrik

| Tujuan | Metrik | Target awal |
|---|---|---|
| Alur lancar dari awal sampai akhir | % sesi yang berakhir dengan strip tersimpan (unduh atau email terkirim) | 90% |
| Pembayaran mudah | % QRIS yang dibuat dan berhasil dibayar | 70% |
| Hasil cepat sampai | Waktu dari foto terakhir sampai email masuk | < 1 menit |
| Premium menarik | % sesi yang memilih Premium | 25% |
| Mode LDR dipakai | % sesi yang memakai Together | dipantau |

## 3. Target pengguna

| Persona | Kebutuhan | Booth |
|---|---|---|
| Pasangan LDR | Foto bersama meski beda kota | Together |
| Teman/keluarga yang berjauhan | Kenangan bersama | Together |
| Teman yang sedang bersama | Foto bareng saat ulang tahun, Lebaran, wisuda | Free / Premium |
| Pengguna coba-coba | Strip estetik tanpa photobooth fisik | Free, Frame, Filter |

## 4. Booth dan paket

Step 01 menampilkan **5 booth**:

| Booth | Tag | Isi |
|---|---|---|
| Free | FREE | Strip klasik: 6 warna frame, layout 1×4 / 2×2 / Wide 1×3, 8 filter, caption |
| Premium | PRO | Galeri frame eksklusif (dikelola admin); frame menentukan layout, jumlah pose, dan caption; resolusi HD |
| Frame | FREE | **Hanya untuk melihat**: Frame Library → Frame Detail (zoom) → kembali |
| Together | NEW | Dua perangkat, satu strip. Host memilih Free atau Premium |
| Filter | FREE | Filter Lab: coba 8 filter di kamera live; pilihan dibawa ke booth |

| Fitur | Free | Premium |
|---|---|---|
| Harga per sesi | Rp0 | Rp15.000 (QRIS) |
| Frame | 6 warna polos (Curtain Red, Ink, Cream, Sage, Mustard, Mauve) | Frame tematik dari admin (awal: 6) |
| Layout | Pilih: 1×4, 2×2, Wide 1×3 | Ditentukan frame |
| Jumlah pose | 4 (Wide 1×3 = 3) | = jumlah slot frame (mis. 4 atau 6) |
| Resolusi | 600×1800 px (2×6 in @ 300 dpi) | 1200×3600 px |
| Watermark | Tidak ada | Tidak ada |
| Filter | 8 filter + intensitas | 8 filter + intensitas |
| Retake | Maks. 3 kali per pose | Maks. 3 kali per pose |
| Together | Ya | Ya (host membayar, tamu gratis) |
| Email hasil | Ya | Ya |

## 5. Alur pengguna (5 lane di Figma)

Langkah utama: **01 Choose → 02 Customize → 03 Enter → 04 Capture → 05 Keep.**

- **Lane A · Free:** Pick Free → Customize (+ email) → Enter Booth → Capture → Keep.
- **Lane B · Premium:** Pick Premium → Customize Premium (+ email) → klik "NEXT: ENTER BOOTH" → **pop-up QRIS** → setelah pembayaran tervalidasi lanjut ke Enter → Capture → Keep.
- **Lane C · Frame:** Pick Frame → Frame Library → tap frame → Frame Detail (zoom) → kembali ke Library. Tidak masuk ke Customize.
- **Lane D · Together:**
  - Persiapan: Pick Together → pilih Free/Premium → Customize host (+ email host) → QRIS (Premium) → Invite (link, QR, kode) → tamu membuka link/QR atau mengetik kode di `/join`, mengisi nama, lalu bergabung.
  - Sesi: menunggu tamu → keduanya siap → Capture bersama (countdown sinkron) → Keep host (dikirim ke email) dan Keep tamu (unduh/share, tanpa email).
- **Lane E · Filter:** Pick Filter → Filter Lab (kamera live, 8 filter, intensitas, hold-to-compare) → "Use … in my booth" kembali ke Step 01 dengan filter sudah terpilih.

## 6. Kebutuhan fungsional

Prioritas MoSCoW: **Must** wajib di versi pertama, **Should** penting tetapi bisa menyusul, **Could** untuk nanti.

| ID | Fitur | Prioritas | Kriteria penerimaan |
|---|---|---|---|
| F1 | Homepage, How it works, menu (Home, How it works, Frames, Community) | Must | Tombol START membuka Step 01 |
| F2 | Step 01: pilih 5 booth | Must | Panel "YOU PICKED" berubah sesuai pilihan; NEXT membuka alur booth tersebut |
| F3 | Customize Free | Must | Warna, layout, caption ≤ 30 karakter, tanggal; live preview langsung berubah. Filter (8) + intensitas + Glow dipilih di Enter, di samping kamera live (keputusan 12 Des 2026) |
| F4 | Field email + persetujuan privasi | Must | Format email divalidasi; ada baris tautan Kebijakan Privasi di bawah field |
| F5 | Customize Premium | Must | Galeri frame per kategori; frame menentukan layout, pose, caption; pratinjau sebelum bayar memakai thumbnail resolusi rendah |
| F6 | Pesanan + ID transaksi unik | Must | Dicatat saat pesanan dibuat, termasuk transaksi yang gagal |
| F7 | Pop-up QRIS dinamis | Must | QR berisi nominal yang benar, timer kedaluwarsa, Save QR, status menunggu; pengaturan tetap tersimpan jika pop-up ditutup |
| F8 | Validasi webhook pembayaran | Must | Sesi Premium hanya terbuka jika status paid, nominal cocok, ID cocok, signature valid. "I'VE PAID" hanya memeriksa status |
| F9 | QR gagal/kedaluwarsa → QR baru | Must | Tanpa mengulang Customize |
| F10 | Enter Booth | Must | Izin kamera, cek cahaya, posisi wajah (MediaPipe di perangkat; saran saja, tidak mengunci), countdown 3/5/10 detik, toggle suara shutter |
| F11 | Capture | Must | Prompt pose, strip terisi bertahap, retake maks. 3 kali per pose |
| F12 | Proses strip | Must | Satu file sesuai layout dan resolusi paket; GIF semua pose; PDF 300 dpi |
| F13 | Keep: unduh PNG/GIF/PDF | Must | Bisa diunduh walau email belum sampai |
| F14 | Simpan ke storage + kirim email | Must | Email berisi strip atau link unduh, masuk < 1 menit, retry otomatis, tombol kirim ulang |
| F15 | Simpan data transaksi & sesi | Must | Tercatat: ID, booth, paket, nominal, status, email, waktu, link foto |
| F16 | Frame Library + Frame Detail | Must | Katalog Premium + Free, filter kategori, Detail dengan zoom; hanya untuk melihat |
| F17 | Filter Lab | Must | Kamera live tanpa merekam, 8 filter, intensitas, hold-to-compare, pilihan dibawa ke booth |
| F18 | Together: room, invite, join | Must | Maks. 2 orang; link, QR, kode `/join`; host mengisi namanya (+ nama tamu dan catatan opsional) di Customize; tamu mengisi nama ≤ 20 karakter; room maks. 30 menit |
| F19 | Together: sesi | Must | Dua kamera, kota & jam lokal dari zona waktu browser, latensi, checklist kedua orang, countdown sinkron (dipilih host), retake hanya oleh host |
| F20 | Together: hasil | Must | Satu strip berisi kedua orang + nama (tiap slot dibagi dua: host kiri, tamu kanan); host via email, tamu unduh (tanpa link share, keputusan 12 Des 2026) |
| F21 | Admin panel: frame | Must | Admin login, upload frame (overlay, slot, kategori, tier, publish); frame baru muncul tanpa deploy. Slot terdeteksi otomatis dari area transparan art; frame Premium dan Free (Free tampil di Customize Free, keputusan 12 Des 2026) |
| F22 | Share link `/s/[slug]` | Should | Link publik ke strip, bisa disalin |
| F23 | Memory Wall | Should | Opt-in di Keep (default mati) → moderasi admin → tampil. Awalnya contoh statis, digantikan strip asli satu per satu. Strip Together butuh persetujuan host dan tamu. Strip tampil utuh; nama opsional (maks. 20 karakter) diisi di Keep; tap = tampilan besar; halaman penuh di `/community` |
| F24 | Rekap transaksi | Should | Admin bisa export CSV/XLSX per periode |
| F25 | Stiker/teks yang bisa digeser | Could | Belum ada di desain |

## 7. Kebutuhan non-fungsional

- **Keamanan pembayaran:** sesi Premium dibuka hanya oleh backend setelah webhook tervalidasi (signature, nominal, ID). Server key hanya di backend. Overlay Premium resolusi penuh hanya lewat signed URL untuk sesi yang sudah paid.
- **Idempotensi:** webhook ganda tidak membuat sesi atau email ganda.
- **Privasi foto:** storage privat + signed URL; foto dihapus otomatis setelah 30 hari; dijelaskan di halaman privasi. Kamera di Filter Lab tidak merekam apa pun.
- **Performa:** halaman dimuat < 3 detik di 4G; latensi video Together < 500 ms.
- **Kompatibilitas:** Chrome, Safari (termasuk iOS), Firefox, Edge versi terbaru, desktop dan HP. Akses kamera wajib lewat HTTPS.
- **Responsif:** semua halaman bisa dipakai di layar 360 px. Layout mobile diturunkan dari desain desktop dan disetujui pemilik proyek per fase.
- **Ketersediaan:** sesi yang sudah dibayar tidak hilang saat halaman di-refresh; sesi dilanjutkan dari ID sesi/transaksi.
- **Penyalahgunaan:** Free tanpa batas pemakaian, tetapi dibatasi rate limit per IP.

## 8. Data minimal

- `transactions`: id, order_id, amount, status (pending/paid/expired/failed/flagged), qris_expired_at, paid_at, raw_webhook, created_at
- `sessions`: id, transaction_id, booth, tier, mode (single/together), frame_id, frame_color, filter, filter_intensity, layout, caption, countdown, retakes (per pose), email, privacy_consent_at, status, created_at
- `rooms`: id, code, host_session_id, guest_name, expires_at, status
- `photos`: id, session_id, kind (strip_png/gif/pdf), storage_path, emailed_at, expires_at
- `shares`: id, slug, photo_id, on_wall, wall_status (pending/approved/rejected), host_consent, guest_consent, created_at
- `frames`: id, slug, name, category, tag, tier, layout, slots, caption_style, overlay_path, thumbnail_path, published, created_at (format slot mengikuti `frame.json` di dev note Figma)
- `admins`: id, email, password_hash

## 9. Edge case & error handling

| Situasi | Perilaku sistem |
|---|---|
| QR kedaluwarsa sebelum dibayar | Status kedaluwarsa + tombol buat QR baru (ID transaksi baru); pengaturan Customize tetap |
| Sudah bayar tetapi webhook terlambat | Pop-up tetap menunggu sambil cek status berkala; "I'VE PAID" memicu cek status |
| Webhook dikirim dua kali | Diabaikan jika transaksi sudah paid |
| Nominal/ID/signature tidak cocok | Sesi tidak dibuka, transaksi ditandai `flagged` untuk dicek admin |
| Izin kamera ditolak / tidak ada kamera | Layar error dengan panduan per browser (upload foto tidak masuk versi pertama) |
| Tamu tidak datang | Room kedaluwarsa setelah maks. 30 menit; host ditawari lanjut sendiri |
| Koneksi partner putus | Sambung ulang otomatis; foto yang sudah diambil tetap tersimpan |
| Room penuh / link kedaluwarsa | Pesan jelas + tawaran membuka booth sendiri |
| Halaman di-refresh | Sesi dilanjutkan dari ID sesi |
| Email gagal terkirim | Retry otomatis + tombol kirim ulang; strip tetap bisa diunduh |

## 10. Arsitektur teknis

Next.js (App Router) + TypeScript + Tailwind CSS; Supabase (Postgres, Storage, Realtime untuk signaling); Midtrans (QRIS, sandbox dulu); WebRTC + TURN; Resend (email); Vercel (hosting + cron). Strip digabung di browser dengan Canvas. Detail ada di `IMPLEMENTATION_PLAN.md` bagian 5–7.

## 11. Perubahan dari PRD v1

| Topik | v1 | v2 | Alasan |
|---|---|---|---|
| Struktur pilihan | Paket × mode | 5 booth (Free, Premium, Frame, Together, Filter) | Desain Figma |
| Frame Free | 15 frame | 6 warna polos | Desain Figma |
| Frame Premium | 25 frame | Dikelola admin, mulai 6 | Desain + keputusan K3 |
| Layout | Strip atau 2×2 | Free: 1×4, 2×2, Wide 1×3; Premium: dari frame | Desain |
| Jumlah pose | 4 | Free 4; Premium = slot frame | Keputusan K11 |
| Retake | Maks. 3 | Maks. 3 **per pose** | Keputusan K9 |
| Watermark | — | Tidak ada | Keputusan K5 |
| Resolusi | 1080 / 2400 px | 600×1800 / 1200×3600 px | Desain + K6 |
| Countdown | 3 detik | 3/5/10 detik + suara shutter | Desain |
| Cek sebelum foto | Izin kamera | + cek cahaya, posisi wajah | Desain |
| Email | Halaman tersendiri | Field di Customize; tamu Together tanpa email | Keputusan K1, K15 |
| Pembayaran | Halaman QRIS sebelum email | Pop-up QRIS di akhir Customize | Keputusan K2 |
| Hasil | Satu file | PNG, GIF, PDF + share link | Desain |
| Komunitas | — | Memory Wall dengan moderasi admin, nama opsional di bawah strip | Desain + K7, K14, keputusan 10 Des 2026 (§4.11) |
| Filter | Semua filter | 8 filter + intensitas + Filter Lab, plus Glow (pencerah wajah); dipilih di Enter, bukan Customize | Desain + N1 + keputusan 12 Des 2026 |
| Together | Tunggu 10 menit | Link/QR/kode, room maks. 30 menit, nama tamu di strip | Desain + N3 |
| Admin | Could | Must (kelola frame) | Keputusan K3 |
