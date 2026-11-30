# WA Assistant Bot (starter)

Bot WhatsApp berbasis Node.js + Baileys community fork. Fitur awal:
- `.menu`, `.ping`
- `.sticker` dari gambar yang dikirim dengan caption
- `.toimg` untuk mengubah stiker yang dibalas menjadi PNG
- `.resize 512 512` untuk resize gambar yang dibalas
- `.mp3` untuk ekstrak audio dari video/audio yang dibalas
- `.mp4` untuk kompres video yang dibalas
- `.download URL` untuk mencoba unduh media melalui yt-dlp

## Peringatan penting
1. Baileys adalah library komunitas yang mengakses WhatsApp Web, bukan WhatsApp Business Platform resmi. Penggunaan otomatisasi tidak resmi memiliki risiko akun dibatasi/logout. Gunakan nomor sekunder, patuhi ketentuan WhatsApp, dan jangan spam.
2. Hosting gratis tidak menjamin bot hidup 24/7. Render Free dapat restart, spin down, dan tidak menyediakan persistent disk. Folder `auth/` pada filesystem hosting gratis dapat hilang saat redeploy/restart. Jangan anggap sesi login akan awet.
3. Paket ini adalah starter yang perlu diuji dan disesuaikan dengan penyedia hosting. Kode pairing/QR belum menyediakan dashboard pairing web. Jangan pernah membagikan folder `auth/`, QR, pairing code, atau file `.env`.
4. Fitur `.download` bergantung pada dukungan yt-dlp dan kebijakan situs. Tidak semua platform akan berhasil; unduh hanya konten yang boleh kamu simpan.
5. AI generatif, hapus background berbasis AI, dan pemrosesan video berat tidak disertakan sebagai layanan gratis tanpa batas. Fitur tersebut memerlukan model/API atau resource tambahan.

## Menjalankan
Memerlukan Node.js 20+ dan FFmpeg binary (paket `ffmpeg-static` disediakan).

```bash
cp .env.example .env
npm install
npm start
```

Pada koneksi pertama, isi `WA_PHONE_NUMBER` dengan nomor WhatsApp yang akan ditautkan (kode negara, tanpa tanda +). Buka WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon, lalu masukkan pairing code yang muncul di log hosting. Jangan bagikan pairing code kepada siapa pun.

## Deploy gratis (eksperimental)
Kamu dapat menghubungkan repository GitHub ke layanan Node.js gratis seperti Render Web Service. Atur:
- Build command: `npm install`
- Start command: `npm start`
- Environment: `WA_PHONE_NUMBER=628xxxxxxxxxx  # nomor akun yang akan ditautkan, tanpa +
BOT_PREFIX=.`, `MAX_FILE_MB=45`

Namun Render Free dapat spin down/restart dan tidak menyediakan persistent disk. Artinya ini **bukan** pilihan yang dapat dijamin untuk bot WhatsApp selalu aktif atau menyimpan sesi. Untuk bot yang stabil, diperlukan penyimpanan sesi persisten dan host yang tetap hidup; keduanya mungkin membutuhkan biaya.

## Catatan pengembangan
Jangan commit `.env` atau folder `auth/` ke GitHub. Tambahkan penyimpanan sesi terenkripsi (misalnya database eksternal) dan endpoint pairing yang dilindungi autentikasi sebelum deploy publik.
