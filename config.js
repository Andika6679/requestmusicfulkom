// Isi bagian firebase dengan konfigurasi proyek Firebase kamu (langkah 5 di README.md).
window.APP_CONFIG = {
  firebase: {
    apiKey: '499606238385',
    authDomain: 'ISI_DI_SINI.firebaseapp.com',
    databaseURL: 'https://coled-6ae80-default-rtdb.firebaseio.com/',
    projectId: 'coled-6ae80',
    appId: 'ISI_DI_SINI',
  },

  // Opsional. Kosongkan jika tidak ingin kotak pencarian (tamu tetap bisa tempel link).
  // Batasi kunci ini ke domain situs kamu, lihat README.
  youtubeApiKey: '',

  maxPerPerson: 3, // lagu aktif per orang
  maxQueue: 50,    // panjang antrian maksimal
};
