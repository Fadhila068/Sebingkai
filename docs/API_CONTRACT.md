# API Contract — photo/booth (v1)

> Status: **v1, 30 Nov 2026.** Keputusan utama sudah disepakati dengan rekan backend (lihat "Keputusan"). Fase 3–7 frontend (2–12 Des 2026) memakai bagian 1–7 lewat mock; ada 28 pertanyaan terbuka (Q1–Q28) di bagian akhir yang perlu dijawab rekan backend.
> Backend bebas memilih stack. Yang mengikat hanya bentuk HTTP di bawah ini.
> Frontend memakai mock dengan bentuk yang sama (`lib/api/mock`) sampai endpoint asli siap.
> Sumber kebutuhan: `docs/PRD.md`.

## Konvensi

- **Satu repo** (keputusan 30 Nov 2026): backend dibuat sebagai Next.js Route Handlers di repo yang sama.
  - Base URL: `/api` (origin yang sama, tanpa CORS).
  - Pembagian folder: rekan backend memegang `app/api/**` dan `lib/server/**` (database, Midtrans, email, storage). Frontend memegang sisanya. Kode di `lib/server/**` tidak boleh di-import oleh komponen client.
  - Frontend memilih mock/live lewat `NEXT_PUBLIC_API_MODE=mock|live`.
- Format: JSON, `camelCase`, waktu dalam ISO 8601 UTC, uang dalam **rupiah (integer)**.
- ID publik berupa string acak (bukan auto-increment).
- Error: status HTTP yang sesuai + body
  ```json
  { "error": { "code": "QRIS_EXPIRED", "message": "Teks yang bisa ditampilkan" } }
  ```
- Sesi pengguna (tanpa akun): saat sesi dibuat, backend mengembalikan `sessionToken`. Frontend mengirimnya sebagai `Authorization: Bearer <sessionToken>` di request yang menyangkut sesi itu.
- Admin: login → **cookie httpOnly** (lihat bagian 7).

## Tipe bersama

```ts
type Booth = "free" | "premium" | "frame" | "filter" | "together";
type Tier = "free" | "premium";
type Mode = "single" | "together";
type FilterId = "original" | "warm" | "bw" | "film" | "sepia" | "soft-glow" | "faded-90s" | "cool-blue";
type FrameColor = "curtain-red" | "ink" | "cream" | "sage" | "mustard" | "mauve";
type Layout = "1x4" | "2x2" | "1x3" | string; // Premium: dari frame

interface Frame {
  id: string; name: string;
  category: "classic" | "seasonal" | "celebration";
  tag?: "best-seller" | "new";
  tier: Tier; layout: string;
  slots: { x: number; y: number; w: number; h: number }[]; // kanvas 600×1800
  caption: { font: string; color: string; y: number } | null;
  thumbnailUrl: string;      // resolusi rendah, publik
  description?: string;      // untuk Frame Detail
}

interface Session {
  id: string; tier: Tier; mode: Mode; booth: Booth;
  status: "draft" | "awaiting_payment" | "active" | "completed" | "expired";
  settings: {
    frameId?: string; frameColor?: FrameColor; filter: FilterId; filterIntensity: number; // 0–100
    layout: Layout; caption?: string; countdown: 3 | 5 | 10; shutterSound: boolean;
  };
  email?: string;
  createdAt: string;
}
```

## 1. Frame

| Method | Path | Fungsi |
|---|---|---|
| GET | `/frames?tier=&category=` | Daftar frame yang dipublikasikan (Frame Library, Customize Premium) |
| GET | `/frames/{id}` | Detail satu frame (Frame Detail) |
| GET | `/sessions/{id}/frames/{frameId}/overlay` | **Hanya untuk sesi Premium yang sudah paid.** Mengembalikan `{ overlayUrl, expiresAt }` (signed URL resolusi penuh) |

## 2. Sesi

| Method | Path | Body / respons |
|---|---|---|
| POST | `/sessions` | Body: `{ booth, tier, mode, settings, email, privacyConsent: true }` → `201 { session, sessionToken }` |
| GET | `/sessions/{id}` | `{ session }`. Dipakai untuk melanjutkan sesi setelah refresh |
| PATCH | `/sessions/{id}` | Ubah `settings`/`email` selama status `draft` |

Validasi: email wajib dan valid; `privacyConsent` harus `true`; caption ≤ 30 karakter.

## 3. Pembayaran (Premium, QRIS Midtrans)

| Method | Path | Body / respons |
|---|---|---|
| POST | `/sessions/{id}/orders` | Membuat pesanan + QRIS dinamis → `201 { order }` |
| GET | `/orders/{orderId}` | `{ order }`. Dipolling frontend setiap 3 detik dan dipanggil saat tombol "I'VE PAID" ditekan |
| POST | `/webhooks/midtrans` | Hanya untuk Midtrans (tidak dipanggil frontend) |

```ts
interface Order {
  orderId: string; sessionId: string; amount: 15000;
  status: "pending" | "paid" | "expired" | "failed";
  qrisString: string;         // string QRIS mentah dari Midtrans; frontend merender QR-nya sendiri (juga untuk "Save QR")
  merchantName: string; nmid: string;
  itemLabel: string;          // "Premium session · Retro Film"
  expiresAt: string;          // pop-up menampilkan hitung mundur
}
```

Aturan:
- Status `paid` **hanya** berasal dari webhook yang tervalidasi (signature, nominal, order ID).
- Webhook idempoten.
- QR kedaluwarsa → frontend memanggil `POST /sessions/{id}/orders` lagi (order baru); pengaturan sesi tetap.
- Setelah `paid`, sesi berubah `active`.

## 4. Hasil foto & email

| Method | Path | Body / respons |
|---|---|---|
| POST | `/sessions/{id}/photos/upload-url` | Body: `{ kind: "strip_png" \| "gif" \| "pdf", contentType, size }` → `{ uploadUrl, photoId }` (signed upload ke storage) |
| POST | `/sessions/{id}/photos/{photoId}/complete` | Menandai upload selesai |
| POST | `/sessions/{id}/email` | Kirim (atau kirim ulang) strip ke email sesi → `202 { status: "queued" }` |
| GET | `/sessions/{id}/email` | `{ status: "queued" \| "sent" \| "failed", sentAt? }` untuk state di halaman Keep |

Strip digabung di browser; backend hanya menyimpan. Foto dihapus otomatis setelah 30 hari.

## 5. Share & Memory Wall

| Method | Path | Body / respons |
|---|---|---|
| POST | `/sessions/{id}/share` | → `ShareState` (link `/s/{slug}`). Idempoten: satu link per sesi (Q12) |
| GET | `/sessions/{id}/share` | → `ShareState`. **Usulan Q13**, untuk status wall di Keep |
| GET | `/shares/{slug}` | → `{ share: SharedStrip }` (publik, tanpa auth). Bentuk diusulkan di Q14 |
| PATCH | `/sessions/{id}/share` | Body: `{ onWall: boolean, displayName?: string }` (nama ≤ 20 karakter, **usulan Q12**) → `ShareState`. Opt-in/opt-out Memory Wall. Untuk Together, host dan tamu masing-masing mengirim persetujuannya |
| GET | `/wall?limit=12` | → `{ items: WallItem[] }`. Strip yang **sudah disetujui admin** (dan, untuk Together, disetujui kedua orang), terbaru dulu |

```ts
type WallStatus = "off" | "pending" | "approved" | "rejected";
interface ShareState { slug: string; url: string; onWall: boolean; wallStatus: WallStatus; displayName?: string; }
interface SharedStrip { slug: string; imageUrl: string; caption?: string; createdAt: string; expiresAt: string; }
// imageUrl = strip utuh (bukan potongan satu foto), keputusan pemilik 10 Des 2026.
// handle = displayName yang diisi pemilik strip di Keep (opsional).
interface WallItem { id: string; imageUrl: string; caption: string; handle?: string; approvedAt: string; }
```

## 6. Together

| Method | Path | Body / respons |
|---|---|---|
| POST | `/sessions/{id}/room` | Host membuat room → `{ code, joinUrl, expiresAt }` (maks. 30 menit) |
| GET | `/rooms/{code}` | Info untuk layar Join: nama host, booth, pengaturan, kursi tersisa, status |
| POST | `/rooms/{code}/join` | Body: `{ guestName }` (≤ 20 karakter) → `{ guestToken }` |
| GET | `/rooms/{code}/turn` | Kredensial TURN sementara (berlaku ± 1 jam) → `{ iceServers: RTCIceServer[] }`. Dibuat backend dengan API Cloudflare TURN; API key tidak pernah dikirim ke browser |

### Kanal realtime (disetujui rekan backend, 30 Nov 2026)
- **Video:** WebRTC peer-to-peer langsung antar browser (dikerjakan frontend).
- **Signaling + lobby:** **Supabase Realtime**, channel `room:{code}`:
  - *Presence* untuk siapa yang ada di lobby (host/tamu, nama, siap atau belum).
  - *Broadcast* untuk event berikut.
- Backend menyiapkan project Supabase dan memastikan hanya pemegang `sessionToken` host atau `guestToken` tamu yang bisa masuk channel room itu.

| Event (broadcast) | Pengirim | Isi |
|---|---|---|
| `signal` | keduanya | `{ to, description? , candidate? }` (offer/answer/ICE) |
| `ready` | keduanya | `{ role, checks: { camera, light, face } }` |
| `countdown:start` | host | `{ pose, startAt }` (waktu server, supaya hitungan sama di kedua layar) |
| `retake` | host | `{ pose }` |
| `shot` | tamu | `{ pose }` (foto tamu dikirim lewat WebRTC data channel, bukan lewat Supabase) |
| `done` | host | `{ sessionId }` |
| `leave` | keduanya | `{ role }` |

## 7. Admin (UI dibuat frontend, keputusan P6 11 Des 2026)

| Method | Path | Fungsi |
|---|---|---|
| POST | `/admin/login`, `/admin/logout` | Login admin. Body login: `{ email, password }` → `204` + `Set-Cookie` (httpOnly). Logout menghapus cookie |
| GET | `/admin/me` | `{ email }` jika cookie valid, `401` jika tidak. Dipakai UI admin untuk cek status login |
| GET/POST/PATCH/DELETE | `/admin/frames[/{id}]` | Kelola frame (slot, kategori, tag, publish). GET → `{ frames: AdminFrame[] }` (termasuk yang belum dipublikasikan); POST/PATCH body `AdminFrameBody` → `{ frame: AdminFrame }`; DELETE → `204` |
| PUT | `/admin/frames/{id}/overlay` | **Usulan Q17.** Body = file PNG mentah (`Content-Type: image/png`, 600×1800 atau 1200×3600) → `{ frame: AdminFrame }` dengan `thumbnailUrl` baru |
| GET | `/admin/wall?status=pending\|approved\|rejected` | Antrean moderasi → `{ items: AdminWallItem[] }` |
| PATCH | `/admin/wall/{id}` | Body: `{ status: "approved" \| "rejected" }` → `{ item: AdminWallItem }`. "Take down" = `rejected` |
| GET | `/admin/transactions?from=&to=` | Daftar transaksi → `{ transactions: Transaction[] }` (Q18) |
| GET | `/admin/transactions/export?format=csv\|xlsx&from=&to=` | Unduh rekap (file) |

```ts
interface AdminFrame extends Frame { published: boolean; createdAt: string; updatedAt: string; }
type AdminFrameBody = Omit<Frame, "thumbnailUrl"> & { published: boolean };   // validasi = frame.json (lib/frames/schema.ts)
interface AdminWallItem { id: string; slug: string; imageUrl: string; caption: string; displayName?: string;
  status: "pending" | "approved" | "rejected"; requestedAt: string; decidedAt?: string; }
interface Transaction { orderId: string; sessionId: string; amount: number;
  status: "pending" | "paid" | "expired" | "failed" | "flagged"; itemLabel: string; email: string; createdAt: string; paidAt?: string; }
```

## Keputusan
- Satu repo (Next.js Route Handlers di `app/api/**`).
- QRIS dikirim sebagai string mentah (`qrisString`).
- Realtime Together: Supabase Realtime + Cloudflare TURN (disetujui).
- Login admin: cookie `HttpOnly`, `Secure`, `SameSite=Lax`, ± 8 jam; request yang mengubah data dicek header `Origin`. Token tidak disimpan di `localStorage`.

## Pertanyaan untuk rekan backend

Diajukan frontend di fase 3 (2 Des 2026). Sampai dijawab, mock (`lib/api/mock`) memakai **asumsi** di kolom kanan. Kalau jawabannya berbeda, cukup mock dan satu-dua baris di `lib/booth` yang disesuaikan.

| # | Pertanyaan | Asumsi frontend sementara |
|---|---|---|
| Q1 | Apa status awal sesi Free, dan kapan berubah? | Dibuat `draft`. Menjadi `completed` setelah upload `strip_png` di-`complete`. `PATCH` hanya bisa selama `draft`; setelah itu `409 SESSION_NOT_DRAFT` |
| Q2 | Kalau pengguna me-retake satu pose di halaman Keep setelah email terkirim, strip baru di-upload lagi (`upload-url` → PUT → `complete`, sesi sudah `completed`). Apakah itu diizinkan, dan apakah `POST /email` berikutnya mengirim **strip terbaru**? | Ya, keduanya. Frontend tidak mengirim ulang otomatis; pengguna menekan "Send the new strip" |
| Q3 | Kode error untuk rate limit Free per IP? | `429` dengan `code: "RATE_LIMITED"` |
| Q4 | Upload ke `uploadUrl`: method dan header apa? | `PUT`, header `Content-Type` sama dengan `contentType` yang diminta, body = file mentah |
| Q5 | Kode error saat sesi tidak ada / token salah / kedaluwarsa? | `404 SESSION_NOT_FOUND`, `401 UNAUTHORIZED`, `410 SESSION_EXPIRED`. Frontend memperlakukan ketiganya sebagai "mulai sesi baru" |
| Q6 | Respons `GET /sessions/{id}/email` sebelum pernah ada `POST /email`? | `404` (`EMAIL_NOT_FOUND`) |

Diajukan frontend di fase 4 (3 Des 2026), untuk Premium & QRIS:

| # | Pertanyaan | Asumsi frontend sementara |
|---|---|---|
| Q7 | Bentuk respons `GET /frames?tier=premium`? | `{ frames: Frame[] }`, hanya yang `published`. `thumbnailUrl` boleh kosong sampai ada overlay art; frontend menggambar 6 frame awal sendiri berdasarkan `id` |
| Q8 | `GET /orders/{orderId}` memakai auth apa? | `Authorization: Bearer <sessionToken>` sesi pemilik order |
| Q9 | Sesi Premium dibuat dengan status apa, dan bolehkah `PATCH` (ganti frame/filter/caption) setelah bayar tapi sebelum strip jadi? | Dibuat `awaiting_payment`. `PATCH` boleh saat `awaiting_payment` dan `active`; harga sama untuk semua frame. Upload sebelum bayar → `402 PAYMENT_REQUIRED` |
| Q10 | Kalau frame diganti setelah QR dibuat, apakah `itemLabel` order lama ikut berubah? | Tidak. Frontend membuat order baru (`POST /orders`) bila frame berbeda dari `itemLabel` |
| Q11 | Kapan `GET /sessions/{id}/frames/{frameId}/overlay` siap dipakai? | Belum dipanggil di fase 4 karena belum ada overlay art; strip HD 1200×3600 digambar di browser. Dipakai di fase 8 begitu overlay asli ada |

Diajukan frontend di fase 5 (10 Des 2026), untuk Share & Memory Wall:

| # | Pertanyaan | Asumsi frontend sementara |
|---|---|---|
| Q12 | Bolehkah `POST /sessions/{id}/share` idempoten dan mengembalikan `ShareState` (bukan hanya `{ slug, url }`)? Bolehkah `PATCH` menerima `displayName` (nama opsional di bawah strip di wall, ≤ 20 karakter, keputusan pemilik)? | Ya, keduanya. Link dibuat otomatis begitu `strip_png` selesai di-upload (`409 NO_STRIP` sebelum itu). `PATCH` dengan nama baru saat sudah `onWall` = ditinjau ulang. Nama > 20 → `400 VALIDATION_ERROR` |
| Q13 | Endpoint untuk membaca status wall sebuah sesi (menunggu / disetujui / ditolak) supaya Keep bisa menampilkannya, juga setelah refresh? | `GET /sessions/{id}/share` → `ShareState`. Keep mem-polling setiap 4 detik selama `pending` |
| Q14 | Bentuk `GET /shares/{slug}` dan kode error-nya? | `{ share: SharedStrip }` dengan `imageUrl` = strip terbaru sesi itu. Slug tidak ada → `404 SHARE_NOT_FOUND`; lewat 30 hari → `410 SHARE_EXPIRED` |
| Q15 | Kalau pemilik me-retake pose setelah strip disetujui, strip baru ikut tampil di wall tanpa ditinjau? | Tidak: upload `strip_png` baru saat `onWall` mengembalikan status ke `pending` sampai admin menyetujui lagi. Link share langsung menampilkan strip terbaru |
| Q16 | `imageUrl` di `WallItem` dan `SharedStrip` memakai host apa (signed URL storage)? | Frontend menampilkannya tanpa image optimizer Next (`unoptimized`), jadi tidak perlu `remotePatterns`. Signed URL sebaiknya berlaku ≥ 1 jam |

Diajukan frontend di fase 6 (11 Des 2026), untuk admin panel:

| # | Pertanyaan | Asumsi frontend sementara |
|---|---|---|
| Q17 | Bagaimana upload art frame? | `PUT /admin/frames/{id}/overlay` dengan body PNG mentah, dipanggil setelah frame dibuat. Backend menyimpan art penuh (privat) dan membuat `thumbnailUrl` publik beresolusi rendah. Art harus PNG 600×1800 atau 1200×3600 (dicek juga di frontend) |
| Q18 | Bentuk `GET /admin/transactions` dan arti `from`/`to`? | `{ transactions: Transaction[] }`, terbaru dulu. `from`/`to` = tanggal `YYYY-MM-DD` inklusif menurut zona waktu admin (WIB). Order yang gagal/kedaluwarsa ikut tercatat (PRD F6); `flagged` = webhook tidak cocok |
| Q19 | Frame art dipakai di canvas browser (strip PNG/GIF/PDF). Apakah URL storage (`thumbnailUrl`, `overlayUrl`) mengirim header CORS? | Ya: `Access-Control-Allow-Origin` untuk origin situs, karena frontend memuat art dengan `crossOrigin="anonymous"`. Tanpa itu canvas "tainted" dan unduhan gagal |
| Q20 | Frame `tier: "free"` dari admin dipakai di mana? | ~~Belum dipakai~~ → diganti Q24 (12 Des 2026): dipakai di Customize Free |
| Q21 | Login admin: kode error kredensial salah dan pembatasan percobaan? | `401 INVALID_LOGIN`; setelah beberapa kali gagal backend boleh mengembalikan `429 RATE_LIMITED` |

Diajukan frontend setelah masukan pemilik (12 Des 2026):

| # | Pertanyaan | Asumsi frontend sementara |
|---|---|---|
| Q22 | Bolehkah `Session.settings` menyimpan `glow` (efek pencerah wajah, 0–100)? | Ya, opsional; tidak ada = mati. Efeknya digambar di browser seperti filter, backend cukup menyimpannya |
| Q23 | Bisakah sesi punya nomor urut (`Session.number`, 1, 2, 3, …) untuk nama file? | Ya, dibuat backend saat `POST /sessions`. File unduhan dan **lampiran email** memakai nama `photobooth-0042-strip.png` (nomor 4 digit, lebih panjang bila perlu). Frontend memakai tanggal bila nomor tidak ada |
| Q24 | Frame `tier: "free"` dari admin dipakai di booth Free: sesi Free mengirim `frameId` + `layout` frame itu. Bolehkah, dan bolehkah `GET /sessions/{id}/frames/{frameId}/overlay` untuk frame gratis tanpa pembayaran? | Ya untuk keduanya. Art Premium tetap hanya untuk sesi yang sudah dibayar. Menggantikan asumsi Q20 |

Diajukan frontend di fase 7a (12 Des 2026), untuk Together:

| # | Pertanyaan | Asumsi frontend sementara |
|---|---|---|
| Q25 | Body `POST /sessions/{id}/room`? | `{ hostName (≤ 20, wajib), partnerName? (≤ 20), message? (≤ 80) }` → `{ code, joinUrl, expiresAt }`. Idempoten: room yang masih terbuka untuk sesi itu dikembalikan (nama/pesan diperbarui). Sesi harus `mode: "together"` (`409 NOT_TOGETHER`), Premium harus sudah dibayar (`402`). Kode 4 karakter tanpa huruf mirip (0/O, 1/I/L), tidak peka huruf besar-kecil |
| Q26 | Bentuk `GET /rooms/{code}` dan `POST /rooms/{code}/join`? | `{ room: RoomInfo }` dengan `code, hostName, partnerName?, guestName?, message?, messageAt?, tier, settings, frameName?, status ("open" \| "full" \| "expired"), seatsLeft, expiresAt`. Join body `{ guestName }` → `{ guestToken, room }`; `404 ROOM_NOT_FOUND`, `409 ROOM_FULL`, `410 ROOM_EXPIRED` |
| Q27 | Event realtime tambahan di channel `room:{code}`? | Selain tabel di atas, frontend memakai: `hello` (status diri tiap 2 detik: peran, nama, tahap, cek kamera/cahaya, zona waktu — pengganti Presence bila lebih mudah), `ping`/`pong` (latensi), `settings` dari host berisi `countdown, shutterSound, filter, filterIntensity, glow` (satu look per strip), `go` (host menekan START TOGETHER, berisi `startAt`), `leave`. Tamu yang diam > ± 6 detik dianggap pergi |
| Q28 | Event Together saat foto (fase 7b)? | Di channel `room:{code}`: `countdown` dari host `{ pose, take, at (jam host, ms), seconds }` — kedua sisi menghitung mundur ke `at` (selisih jam diukur lewat `ping`/`pong`); `retake { pose, take }` (hanya host); `done` (host menekan SEE OUR STRIP); `consent { yes }` (persetujuan Memory Wall tiap orang). Foto dan klip **tidak** lewat server: dikirim langsung lewat data channel WebRTC "booth" (JPEG lebar maks. 1024 px, potongan 60 KB). Yang perlu dari backend: sinyal WebRTC (`signal` offer/answer/candidate) di channel yang sama dan `GET /rooms/{code}/turn` → `{ iceServers }` (Cloudflare TURN). Pertanyaan: apakah upload strip tamu perlu disimpan di server, dan apakah wall cukup memakai satu flag `wall` di sesi host yang baru dikirim setelah kedua `consent` = yes? |
