# Database Foundation — Photobooth Sebingkai

Dokumen ini menjelaskan struktur database, cara menjalankan migration dan seed, serta aset frame yang masih dibutuhkan.

## 1. Schema & Relasi

Schema didefinisikan di [`lib/server/db/schema.ts`](../lib/server/db/schema.ts) menggunakan Drizzle ORM untuk PostgreSQL (Supabase):

- **`frames`**: Katalog frame (`id`, `slug` unik, `name`, `category`, `tag`, `tier`, `booth`, `layout`, `slots` JSONB, `caption_style` JSONB, `description`, `overlay_path`, `thumbnail_path`, `published`, `created_at`).
- **`transactions`**: Pembayaran QRIS Midtrans (`id`, `order_id` unik, `session_id` FK -> `sessions.id`, `amount` > 0, `status` `pending|paid|expired|failed|flagged`, `qris_url`, `qris_string`, `qris_expired_at`, `paid_at`, `raw_webhook` JSONB, `created_at`).
- **`sessions`**: Sesi photobooth (`id`, `transaction_id` FK -> `transactions.id`, `tier`, `mode`, `booth`, `frame_id` FK -> `frames.id`, `frame_color`, `filter`, `filter_intensity` 0–100, `layout`, `caption` ≤ 30 char, `countdown` 3|5|10, `shutter_sound`, `retakes` JSONB, `email`, `privacy_consent_at`, `session_token_hash`, `email_status`, `email_sent_at`, `email_attempts`, `status`, `created_at`).
- **`rooms`**: Room mode Together (`id`, `code` unik, `host_session_id` FK -> `sessions.id`, `guest_name` ≤ 20 char, `guest_token_hash`, `host_message`, `expires_at`, `status`, `created_at`).
- **`photos`**: Metadata file hasil di Supabase Storage privat (`id`, `session_id` FK -> `sessions.id`, `kind` `strip_png|gif|pdf`, `storage_path`, `mime_type`, `size_bytes`, `uploaded_at`, `emailed_at`, `expires_at`, `created_at`).
- **`shares`**: Share link `/s/[slug]` dan opt-in Memory Wall (`id`, `slug` unik, `photo_id` FK -> `photos.id`, `on_wall`, `wall_status` `pending|approved|rejected`, `display_name`, `host_consent`, `guest_consent`, `approved_at`, `created_at`).
- **`admins`**: Akun admin panel (`id`, `email` unik, `password_hash`, `created_at`).

### Catatan Penyesuaian dengan `docs/API_CONTRACT.md`

- `sessions.shutter_sound`, `sessions.session_token_hash`, `sessions.email_status`, `sessions.email_sent_at`, dan `sessions.email_attempts` ditambahkan untuk mendukung otorisasi `Bearer <sessionToken>`, pengaturan shutter di UI, serta pelacakan status pengiriman email & retry (`GET /api/sessions/[id]/email`).
- `transactions.session_id` dan `transactions.qris_string` ditambahkan agar satu sesi dapat membuat order baru ketika QRIS kedaluwarsa dan mengembalikan `qrisString` mentah sesuai kontrak API.
- `frames.description`, `photos.mime_type`, `photos.size_bytes`, `photos.uploaded_at`, `rooms.guest_token_hash`, dan `shares.approved_at` ditambahkan sesuai kontrak API.

## 2. Menjalankan Migration & Seed

1. Salin `.env.example` ke `.env.local` dan isi `DATABASE_URL` dari project Supabase Anda:

   ```bash
   cp .env.example .env.local
   ```

2. Jalankan migration Drizzle (aman dijalankan ulang; migration yang sudah tercatat di `__drizzle_migrations` dilewati otomatis):

   ```bash
   npm run db:migrate
   ```

3. Jalankan seed 6 frame awal dari Figma (menggunakan `ON CONFLICT (slug) DO UPDATE`, aman dijalankan ulang):

   ```bash
   npm run db:seed
   ```

   Untuk menghasilkan file migration baru setelah mengubah `schema.ts`:

   ```bash
   npm run db:generate
   ```

## 3. Aset Frame yang Masih Diperlukan

Saat ini repository belum memiliki file PNG overlay resolusi penuh (`600×1800` / `1200×3600` transparan) maupun thumbnail PNG untuk 6 frame Premium awal:

1. `retro-film` — `Retro Film` (`classic`, `best-seller`)
2. `ketupat-lebaran` — `Ketupat Lebaran` (`seasonal`)
3. `prom-night` — `Prom Night` (`celebration`, `new`)
4. `confetti-birthday` — `Confetti Birthday` (`celebration`)
5. `love-letter` — `Love Letter` (`classic`)
6. `polaroid-classic` — `Polaroid Classic` (`classic`)

Secara default, seed menyimpan `overlay_path = NULL`, `thumbnail_path = NULL`, dan `published = false` agar sesi Premium tidak menyajikan URL overlay yang rusak.

Ketika aset PNG sudah diunggah ke Supabase Storage, Anda dapat mengisi path aset lewat salah satu cara berikut lalu menjalankan ulang `npm run db:seed`:

- Environment variable `SEED_FRAME_ASSETS_JSON`:
  ```json
  {
    "retro-film": {
      "overlayPath": "frames/retro-film/overlay.png",
      "thumbnailPath": "frames/retro-film/thumb.png"
    }
  }
  ```
- Atau file lokal `lib/server/db/frame-assets.local.json` (format sama seperti di atas, jangan di-commit jika berisi path environment khusus).
- Jika ingin menguji metadata katalog tanpa file PNG terlebih dahulu, jalankan `SEED_PUBLISH_WITHOUT_ASSETS=true npm run db:seed`.
