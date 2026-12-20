# Request lagu (GitHub Pages + Firebase)

Web antrian request lagu yang berjalan **tanpa server sendiri**. Situsnya statis dan gratis di GitHub Pages, antrian bersama disimpan di Firebase (gratis). Tamu request dari HP masing-masing, pemutar di perangkat speaker memutar lagu YouTube/Spotify satu per satu secara otomatis.

- `index.html`: halaman tamu (cari atau tempel link, lihat antrian)
- `player.html`: halaman pemutar, **buka di satu perangkat saja** (laptop/HP yang tersambung ke speaker)

Pengaturan sekali jalan, sekitar 10 menit. Urutannya Firebase dulu, lalu GitHub.

## A. Siapkan Firebase

1. Buka [console.firebase.google.com](https://console.firebase.google.com), klik **Create a project**, beri nama bebas (Google Analytics boleh dimatikan).
2. **Authentication**: menu Build > Authentication > Get started > tab Sign-in method > **Anonymous** > aktifkan > Save.
3. **Realtime Database**: menu Build > Realtime Database > Create database. Pilih lokasi **Singapore**, mode **locked**. Buka tab **Rules**, hapus isinya, tempel seluruh isi file `database.rules.json`, klik **Publish**.
4. **PIN admin**: buka tab **Data**. Arahkan kursor ke baris paling atas (alamat database), klik **+**, isi Name `adminPin` dan Value PIN pilihanmu, lalu **Add**.
   - PIN **harus mengandung huruf**, misalnya `pesta-dewi-2026`. PIN angka saja disimpan Firebase sebagai angka dan tidak akan cocok.
   - Pakai PIN yang panjang. Firebase tidak membatasi percobaan tebakan.
5. **Konfigurasi web**: klik ikon roda di kiri atas > Project settings > bagian **Your apps** > ikon web `</>` > beri nama > Register app. Salin isi `firebaseConfig`, lalu tempel nilainya ke bagian `firebase` di file `config.js`. Pastikan `databaseURL` ikut terisi. Jika tidak tampil, buka tab Data dan salin alamat di bagian atas.

## B. Pasang di GitHub Pages

1. Di github.com buat repository baru (publik), misalnya `request-lagu`.
2. Klik **uploading an existing file** dan seret semua file proyek ini (yang sudah diedit `config.js`-nya, jangan file ZIP-nya) lalu **Commit changes**.
3. Buka Settings > **Pages** > Source: **Deploy from a branch** > Branch `main`, folder `/ (root)` > Save.
4. Tunggu 1 sampai 2 menit. Alamat situs muncul di halaman Pages, bentuknya `https://USERNAME.github.io/request-lagu/`.

## C. Dipakai

1. Di perangkat speaker buka `https://USERNAME.github.io/request-lagu/player.html`, masukkan PIN admin, lalu tekan **Mulai putar** (browser mewajibkan satu klik sebelum boleh memutar suara). Peramban mengingat PIN, jadi lain kali tidak perlu mengetik lagi.
2. Bagikan `https://USERNAME.github.io/request-lagu/` ke tamu (bisa dibuat QR code).
3. Tamu menempel link lagu (atau mencari, jika pencarian diaktifkan), lagu masuk antrian dan berputar bergantian.

## Pencarian YouTube (opsional)

Tanpa ini tamu tetap bisa request dengan menempel link. Untuk mengaktifkan kotak pencarian:

1. Di [Google Cloud Console](https://console.cloud.google.com), pilih proyek yang sama dengan Firebase, aktifkan **YouTube Data API v3**, lalu buat **API key** di menu Credentials.
2. Di pengaturan key, batasi **Application restrictions** ke *Websites* dengan `https://USERNAME.github.io/*`, dan **API restrictions** ke YouTube Data API v3. Ini penting karena kunci terlihat di kode halaman.
3. Tempel key ke `youtubeApiKey` di `config.js`.

Kuota gratis sekitar 100 pencarian per hari. Pencarian Spotify tidak tersedia di versi ini karena butuh rahasia server, jadi lagu Spotify lewat tempel link (di Spotify: Bagikan > Salin link lagu).

## Catatan

- **Spotify**: agar lagu diputar penuh, browser di perangkat pemutar harus sudah masuk ke akun Spotify. Tanpa login, hanya cuplikan 30 detik.
- **YouTube**: video yang melarang embed akan dilewati otomatis.
- Pemutar harus tetap terbuka. Tanpa pemutar yang aktif, request menunggu di antrian.
- Batas Firebase gratis: 100 perangkat tersambung bersamaan dan 10 GB data per bulan, cukup untuk acara kecil sampai menengah.
- Batas 3 lagu per orang dan antrian maksimal 50 berlaku di sisi halaman (ubah di `config.js`). Orang yang mengakali kode bisa melewatinya, tetapi aturan Firebase tetap menjaga bentuk datanya, dan hanya admin yang bisa melewati, menghapus, atau mengatur "sedang diputar".

## Jika ada masalah

| Gejala | Penyebab dan solusi |
| --- | --- |
| "Situs belum diatur" | `config.js` belum diisi. Ulangi langkah A5. |
| "Login Anonymous belum diaktifkan" | Ulangi langkah A2. |
| "Tidak bisa membaca data" / permission denied | Rules belum dipublish. Ulangi langkah A3. |
| PIN selalu salah | Node `adminPin` belum dibuat, ejaan berbeda, atau isinya angka saja. Ubah jadi PIN yang mengandung huruf. |
| Judul lagu jadi "Video YouTube xxxx" | Layanan judul tidak bisa dijangkau dari browser. Isi `youtubeApiKey` agar judul diambil lewat API resmi. |
| Lagu tidak berganti otomatis | Pastikan tab pemutar terbuka dan sudah menekan Mulai putar. Di HP, matikan penghemat baterai untuk tab itu. |
