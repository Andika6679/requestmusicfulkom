// Isi bagian firebase dengan konfigurasi proyek Firebase kamu (langkah 5 di README.md).
window.APP_CONFIG = {
  firebase: {
    apiKey: 'ISI_DI_SINI',
    authDomain: 'ISI_DI_SINI.firebaseapp.com',
    databaseURL: 'https://ISI_DI_SINI-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'ISI_DI_SINI',
    appId: 'ISI_DI_SINI',
  },

  // Opsional. Kosongkan jika tidak ingin kotak pencarian (tamu tetap bisa tempel link).
  // Batasi kunci ini ke domain situs kamu, lihat README.
  youtubeApiKey: '',

  maxPerPerson: 3, // lagu aktif per orang
  maxQueue: 50,    // panjang antrian maksimal
};
