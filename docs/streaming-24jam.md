# Menyiarkan IntelliStar 24 jam

Panduan praktis untuk menjalankan tayangan terus-menerus (24/7) dari OBS ke
platform gratis, lengkap dengan angka yang dipakai. Batas platform diperiksa
Desember 2026; kalau platformnya mengubah aturan, dashboard mereka yang berlaku.

---

## 1. Ringkasan

Tiga hal yang menentukan tayangan 24 jam bertahan:

1. **Sumber gambar** — IntelliStar berjalan di browser, dimasukkan ke OBS sebagai
   Browser Source. Tidak perlu jendela yang terlihat.
2. **Pengirim** — OBS dengan setelan bitrat yang pas dan *reconnect* menyala.
3. **Penerima** — platform gratis dengan batas siaran yang cocok untuk durasi
   panjang.

Kalau salah satu putus, tayangan berhenti. Karena itu urutannya: OBS stabil
dulu, baru pilih platform.

---

## 2. Pilihan platform gratis

| Platform | Biaya | Batas satu siaran | Catatan untuk 24/7 |
| --- | --- | --- | --- |
| YouTube Live | Gratis | Tidak dibatasi | Paling aman untuk tanpa pengawasan. Siaran > 12 jam tidak diarsipkan. Kanal harus terverifikasi; maksimum 10 siaran aktif per kanal, 3 per stream key. |
| Twitch | Gratis | 48 jam | Batas keras per siaran. Reconnect OBS memulai sesi baru, jadi 24/7 tetap jalan tetapi sesi baru muncul di daftar. 1080p60 @ 6 Mbps. Butuh 2FA. |
| Kick | Gratis | Tidak ada angka resmi | Bisa langsung tayang tanpa masa tunggu. Sampai 1080p60 @ 8 Mbps, H.264 CBR, keyframe 2 detik. Replay 7 hari (30 hari bila terverifikasi). |
| Rumble | Gratis | Tidak dibatasi | Perlu 5 pengikut (atau paket berbayar) sebelum bisa tayang. |
| TikTok Live | Gratis | Bervariasi | Umumnya perlu ~1.000 pengikut dan akses *stream key* sebelum bisa memakai OBS. |
| Facebook / Instagram / LinkedIn | Gratis | 4–8 jam | Harus dimulai ulang manual setiap blok — tidak cocok untuk siaran menerus. |
| Owncast (hosting sendiri) | Perangkat lunak gratis | Tidak dibatasi | Halaman dan chat milik sendiri, tanpa iklan. Biaya hosting tetap ada (~$5–15/bulan di Railway + kuota keluar). |

Rekomendasi: **YouTube Live** sebagai tujuan utama (tanpa batas, tanpa restart)
dan **Kick atau Twitch** sebagai tujuan kedua bila ingin penonton lain. Untuk
dua tujuan sekaligus, OBS 30 punya *Multiple Outputs*, atau pakai layanan
multistream gratis (biasanya 720p + tanda air).

Diperiksa dari: [batas siaran per platform](https://upstream.so/live-streaming-limits/),
[batas durasi 2026](https://help.upstream.so/en/article/how-long-can-you-live-stream-on-youtube-twitch-tiktok-2026-platform-limits-13lhana/),
[Kick vs Twitch](https://livepush.io/blog/kick-vs-twitch/),
[Owncast di Railway](https://railway.com/deploy/owncast-server).

---

## 3. Setelan OBS yang dipakai

Buka **Settings → Output** (mode *Advanced*) dan **Settings → Video**.

| Setelan | Nilai | Alasan |
| --- | --- | --- |
| Base (Canvas) Resolution | 1920×1080 | Kanvas IntelliStar memang 1920×1080. |
| Output (Scaled) Resolution | 1920×1080 | Jangan diskalakan; teks tipis jadi kabur. |
| FPS | 30 | tayangan ini bukan olahraga; 30 hemat bitrat. |
| Encoder | NVENC bila ada GPU, selain itu x264 | NVENC melepas beban CPU. |
| Rate Control | CBR | Wajib untuk Twitch/Kick; paling stabil juga di YouTube. |
| Bitrate | 4.500–6.000 kbps | Cukup untuk 1080p30 konten statis. |
| Keyframe Interval | 2 detik | Syarat Twitch/Kick, aman untuk YouTube. |
| Preset (x264) | veryfast | Kualitas layak, CPU jauh lebih ringan dari medium. |
| Profile | high | Standar semua platform. |
| Audio | 48 kHz, stereo, 160 kbps | Suara narasi TTS jernih. |

Bila uplink kurang dari 8 Mbps, turunkan ke **720p30 @ 2.500–3.500 kbps**; lebih
baik tajam daripada putus-putus.

---

## 4. Sumber gambar: Browser Source

Tambahkan **Browser Source** (bukan Window Capture) agar tidak perlu jendela
browser terlihat dan tidak terpengaruh animasi desktop.

**Tayangan penuh** (menggantikan seluruh layar):

```text
http://localhost:8000/?start=1
```

**Mode overlay** (grafis di atas kamera/sumber lain di OBS):

```text
http://localhost:8000/?overlay=1&duration=45
```

Properti Browser Source:

- Width **1920**, Height **1080**.
- **Shutdown source when not visible** → matikan. Kalau menyala, tayangan
  mengulang dari awal setiap kali scene dipanggil.
- **Refresh browser when scene becomes active** → matikan, alasan sama.
- **Control audio via OBS** → nyalakan, lalu atur level suara narasi di mixer.
  Tanpa ini, narasi TTS hanya terdengar di perangkat, tidak ikut tersiar.

Parameter URL yang berguna untuk siaran otomatis:

| Parameter | Arti |
| --- | --- |
| `start=1` | Mulai sendiri tanpa klik. |
| `overlay=1` | Latar transparan + kontrol disembunyikan. |
| `duration=45` | Lama tiap halaman (detik); halaman alert tetap mengikuti panjang TTS. |
| `tts=<id suara>` | Suara narasi; `off` untuk siaran tanpa suara. |
| `demo=1` | Pakai cuaca contoh, berguna saat internet mati. |
| `music=1` | Musik generatif bawaan (bebas hak cipta). |

---

## 5. Menjaga 24 jam tetap hidup

- **Settings → Advanced → Automatically Reconnect**: nyalakan, jeda **10 detik**,
  percobaan **20**. Inilah yang menyambung kembali setelah putus.
- Matikan *sleep*/hibernate di sistem operasi, dan jangan biarkan layar mati
  mematikan sesi (di Linux: `systemd-inhibit`; di Windows: Power & sleep → Never).
- Jalankan server IntelliStar sebagai layanan (`systemd`, `nssm`, atau Task
  Scheduler) supaya hidup lagi setelah reboot:
  `python3 server.py --port 8000 --host 0.0.0.0`.
- Kunci lokasi di URL (`lat`, `lon`, `name`) agar tidak bergantung pada setelan
  yang tersimpan di satu browser.
- Pantau dari jauh: `curl "http://localhost:8000/api/now.json?lat=-2.9909&lon=104.7566"`
  harus menjawab JSON; kalau gagal, server lokalnya yang bermasalah, bukan OBS.
- Di perangkat lemah, biarkan **mode ringan** aktif (otomatis di ≤ 4 core) agar
  browser source tidak memakan seluruh CPU.

---

## 6. Dua hal yang sering bikin tayangan mati

1. **Hak cipta musik.** Jangan memutar musik berlisensi; pakai `music=1` (musik
   generatif bawaan) atau `tts` saja tanpa musik. Klaim hak cipta di YouTube bisa
   mematikan suara siaran, bukan hanya VOD.
2. **Arsip yang hilang.** Di YouTube, siaran lebih panjang dari 12 jam tidak
   diarsipkan. Kalau butuh rekaman, mulai siaran baru sebelum 12 jam, atau rekam
   di sisi OBS (**Settings → Output → Recording**, format `mkv`, lalu remux).

---

## 7. Checklist sebelum tayang

- [ ] `python3 server.py --port 8000 --host 0.0.0.0` hidup dan `?start=1` jalan.
- [ ] Browser Source 1920×1080, *shutdown when not visible* mati.
- [ ] `Control audio via OBS` menyala, meter suara bergerak saat narasi berbunyi.
- [ ] Bitrat 4.500–6.000 kbps, keyframe 2 detik, CBR.
- [ ] Uji 10 menit: cek dashboard platform **tidak** ada peringatan *dropped
  frames*; kalau ada, turunkan bitrat.
- [ ] Reconnect menyala; cabut kabel jaringan sebentar untuk membuktikannya.
- [ ] Sleep sistem mati; server dijalankan sebagai layanan.
- [ ] Suara narasi jelas di perangkat penonton (buka tayangan di ponsel).
- [ ] Lokasi, bahasa, dan suara terkunci di URL, bukan di setelan lokal semata.
