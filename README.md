# photo/booth — Photobooth LDR

[![CI](https://github.com/RakaBondanPrasetyo/PhotoBooth_Sebingkai/actions/workflows/ci.yml/badge.svg)](https://github.com/RakaBondanPrasetyo/PhotoBooth_Sebingkai/actions/workflows/ci.yml)

Photobooth yang jalan di browser: pilih booth, atur strip, berfoto, lalu simpan strip-nya. Ada juga mode **Together**: dua orang di dua perangkat berbeda berfoto ke satu strip yang sama.

![Homepage photo/booth](docs/images/home.jpg)

## Status

| Bagian | Status |
|---|---|
| Fondasi (design token, motion, CI) | ✅ |
| Homepage: booth, journey, memory wall | ✅ |
| Frame library | ✅ |
| Booth Free & Premium, pembayaran QRIS (mock) | ✅ |
| Share link, Memory Wall, Community | ✅ |
| Admin panel: frame, moderasi wall, transaksi (mock) | ✅ |
| Together | 🚧 dalam pengerjaan |

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router) + React 19 + TypeScript
- Tailwind CSS 4, dengan warna dan font dari variabel Figma "Brand Colors" (`app/globals.css`, `@theme`)
- GSAP untuk animasi scroll, Motion untuk animasi UI
- Zod untuk validasi data, Vitest + Testing Library untuk test

## Menjalankan di lokal

Butuh Node.js 22 atau lebih baru (lihat `.nvmrc`).

```bash
npm install
npm run dev      # http://localhost:3000
```

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` | Build produksi |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm test` | Unit test (Vitest) |

### API: mock atau backend asli

Frontend memanggil backend hanya lewat `lib/api` (kontrak: [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md)).

| `NEXT_PUBLIC_API_MODE` | Perilaku |
|---|---|
| tidak diisi / `mock` | Mock di browser (data di `localStorage`), tanpa server |
| `live` | Route Handler backend di `/api` |

Contoh di `.env.local`: `NEXT_PUBLIC_API_MODE=live`.

Untuk mencoba state error di mode mock (khusus `npm run dev`), tambahkan `?mock=<skenario>` ke URL mana pun. Skenario tetap aktif di tab itu sampai `?mock=off`:

| Skenario | Yang terjadi |
|---|---|
| `slow` | Setiap panggilan ± 2,5 detik (state loading) |
| `rate-limit` | Membuat sesi gagal (`429 RATE_LIMITED`) |
| `expired` | Sesi tersimpan kedaluwarsa → kembali ke Step 01 |
| `upload-fail` | Upload strip di Keep gagal |
| `email-fail` | Email masuk antrean lalu gagal |
| `offline` | Semua panggilan gagal seperti jaringan putus |
| `unpaid` | Premium: QRIS tidak pernah dibayar |
| `qris-expire` | Premium: QRIS kedaluwarsa setelah ± 20 detik |
| `qris-fail` | Premium: pembayaran gagal setelah ± 6 detik |
| `wall-auto` | Memory Wall: strip yang dikirim ke wall otomatis disetujui ± 10 detik kemudian (tanpa admin) |
| `wall-pending` | Memory Wall: strip menunggu persetujuan admin (sama dengan perilaku bawaan) |
| `wall-reject` | Memory Wall: strip yang dikirim ke wall ditolak setelah ± 6 detik |

Tanpa skenario, QRIS di mode mock otomatis dianggap **dibayar ± 8 detik** setelah pop-up muncul, seolah-olah sudah di-scan. Strip yang dikirim ke Memory Wall **menunggu persetujuan di admin panel** (`/admin/wall`), kecuali dengan `?mock=wall-auto`. Gambar strip dan art frame di mode mock hanya tersimpan di perangkat itu, jadi link `/s/...`, wall, dan frame baru hanya tampil di browser yang sama.

#### Together (mode mock)

Dua orang disimulasikan dengan **dua tab di browser yang sama**: tab 1 sebagai host (Step 01 → Together → Customize → Invite), lalu buka link undangan `/t/KODE` di tab 2 sebagai tamu. Keduanya terhubung lewat `BroadcastChannel`, jadi tidak bisa antar-perangkat sampai backend menyediakan Supabase Realtime (fase 8). Catatan: sebagian browser hanya memberi kamera ke satu tab sekaligus.

#### Admin panel (mode mock)

Buka `/admin`, lalu masuk dengan akun demo yang ada di `lib/api/mock/fixtures/admin-account.json`. Akun ini hanya berlaku di mode mock; di mode live, akun admin dikelola backend (cookie httpOnly). Di mode mock:

- **Frames:** frame yang dibuat atau diubah langsung dipakai booth (Customize Premium, Capture, Keep) dan Frame Library di browser yang sama. Art frame berupa PNG 600×1800 atau 1200×3600 dengan area transparan untuk foto; slot terdeteksi otomatis dari area transparan itu.
- **Wall:** setujui atau tolak strip yang dikirim pengguna dari Keep.
- **Transactions:** order QRIS yang dibuat di browser ini ditambah 36 contoh transaksi. Export CSV berfungsi; XLSX hanya dari backend (mode live).

## Struktur folder

```
app/              halaman (Next.js App Router)
  (site)/         halaman publik: home, frames, how-it-works, booth, community, s/[slug]
  admin/          admin panel: login, frames, wall, transactions
  dev/            halaman uji komponen, khusus development
  api/            route handler backend (milik tim backend, menyusul)
components/
  admin/          layar admin panel
  booth/          layar booth (Step 01–05, Filter Lab)
  motion/         helper animasi (GSAP, Motion, reveal)
  site/           komponen per halaman
  ui/             komponen dasar (Button, Nav, Ticker)
lib/              logika non-UI: api client + mock, booth, compose, frames, wall, admin
  server/         kode khusus server (milik tim backend, menyusul)
public/           aset statis
docs/             PRD, kontrak API, gambar README
```

## Tim dan pembagian kerja

Satu repo dikerjakan dua orang:

- **Frontend**: semua kecuali folder backend. Data diambil lewat `lib/api` (pakai mock sampai endpoint asli siap).
- **Backend**: `app/api/**` dan `lib/server/**`.

Kesepakatan endpoint ada di [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md). Kebutuhan produk lengkap ada di [`docs/PRD.md`](docs/PRD.md).

## Alur kontribusi

1. Buat branch dari `main`, misalnya `feat/sesi-foto` atau `fix/navbar-mobile`.
2. Sebelum push, pastikan `lint`, `typecheck`, `test`, dan `build` lolos.
3. Buka pull request dan isi checklist-nya. CI akan menjalankan pemeriksaan yang sama.
