# Order, Pembayaran QRIS Midtrans & Keamanan Overlay Premium

Dokumen ini menjelaskan alur pembayaran Premium (`Rp15.000`) dan konfigurasi yang dibutuhkan untuk pengujian live di Midtrans Sandbox.

## 1. Endpoint

Sesuai [`docs/API_CONTRACT.md`](./API_CONTRACT.md):

- `POST /api/sessions/[id]/orders` — Membuat transaksi QRIS Midtrans (`amount` selalu `15000` ditentukan backend). Wajib `Authorization: Bearer <sessionToken>`.
- `GET /api/orders/[orderId]` — Mengecek status order dari database (untuk polling 3 detik / tombol "I'VE PAID"). Wajib `Authorization: Bearer <sessionToken>` milik sesi terkait.
- `POST /api/webhooks/midtrans` — Webhook server-to-server dari Midtrans. Memvalidasi `signature_key` (SHA-512), `order_id`, nominal `15000`, dan bersifat idempoten.
- `GET /api/sessions/[id]/frames/[frameId]/overlay` — Mengembalikan signed URL Supabase Storage untuk overlay resolusi penuh **hanya** jika sesi `premium` berstatus `active`/`completed` dan memiliki transaksi `paid` di database.

## 2. Konfigurasi Pengujian Live (Midtrans Sandbox)

Tambahkan variabel berikut di `.env.local`:

```env
MIDTRANS_SERVER_KEY=SB-Mid-server-...
MIDTRANS_CLIENT_KEY=SB-Mid-client-...
MIDTRANS_IS_PRODUCTION=false
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
SUPABASE_STORAGE_BUCKET_FRAMES=photobooth-frames
```

Di Midtrans Sandbox Dashboard (**Settings → Configuration → Payment Notification URL**):

1. Set **Payment Notification URL** ke `https://<domain-atau-tunnel>/api/webhooks/midtrans`.
2. Pastikan metode pembayaran **QRIS / GoPay** aktif pada akun Midtrans Sandbox.
3. Gunakan Midtrans Simulator (Sandbox QRIS) untuk mensimulasikan pembayaran dan memicu webhook `settlement` / `expire` / `cancel`.
