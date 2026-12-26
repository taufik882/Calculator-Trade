/** Keterangan satu kolom: arti, satuan, dan contoh. Ditampilkan pada popover ikon informasi. */
export interface FieldHelp {
  meaning: string
  unit?: string
  example?: string
}

/**
 * Seluruh teks keterangan kolom disimpan di berkas ini (PRD bagian 10).
 * Kuncinya dipakai pada prop `fieldKey` komponen NumberField. Entri baru
 * ditambahkan bersama modul yang memakainya.
 */
export const fieldHelp: Record<string, FieldHelp> = {
  entry: {
    meaning: 'Harga yang Anda rencanakan untuk membeli aset.',
    unit: 'Rupiah per lembar (saham) atau harga per koin (crypto).',
    example: '1.480',
  },
  stopLoss: {
    meaning:
      'Harga yang memicu penjualan untuk membatasi kerugian. Nilainya harus lebih rendah dari harga entry.',
    unit: 'Sama dengan harga entry.',
    example: '900',
  },
  feeBuyPct: {
    meaning: 'Fee transaksi saat membeli, dalam persen dari nilai transaksi.',
    unit: 'Persen. 0,15 berarti 0,15%.',
    example: '0,15',
  },
  feeSellPct: {
    meaning:
      'Fee transaksi saat menjual. Satu nilai dipakai untuk TP dan SL. Untuk saham, masukkan total fee jual yang dibebankan broker termasuk pajak penjualan.',
    unit: 'Persen. 0,25 berarti 0,25%.',
    example: '0,25',
  },
  quantityDecimals: {
    meaning: 'Jumlah angka di belakang koma yang diizinkan exchange untuk kuantitas koin.',
    unit: 'Bilangan bulat 0 sampai 18.',
    example: '6',
  },
  minOrderValue: {
    meaning: 'Nilai order minimum yang diterima exchange.',
    unit: 'Mata uang kuotasi: Rupiah untuk spot IDR, USDT untuk spot USDT.',
    example: '10000',
  },
  makerFeePct: {
    meaning: 'Fee futures untuk order maker, yaitu order yang menunggu di order book sebelum tereksekusi.',
    unit: 'Persen. 0,02 berarti 0,02%.',
    example: '0,02',
  },
  takerFeePct: {
    meaning: 'Fee futures untuk order taker, yaitu order yang langsung tereksekusi. SL selalu dihitung sebagai taker.',
    unit: 'Persen. 0,05 berarti 0,05%.',
    example: '0,05',
  },
  mmrPct: {
    meaning:
      'Maintenance Margin Rate: persentase nilai posisi yang harus dipertahankan agar tidak terlikuidasi. Aplikasi memakai satu nilai tunggal, ambil dari tabel tier exchange sesuai ukuran posisi Anda.',
    unit: 'Persen. 0,5 berarti 0,5%.',
    example: '0,5',
  },
  stepSize: {
    meaning: 'Kelipatan terkecil kuantitas kontrak yang boleh dipesan di futures.',
    unit: 'Satuan koin pada kontrak.',
    example: '0,001',
  },
  fundingIntervalHours: {
    meaning: 'Jarak waktu antar pembayaran funding.',
    unit: 'Jam.',
    example: '8',
  },
    capital: {
    meaning: 'Dana yang Anda alokasikan untuk seluruh level entry pada rencana ini.',
    unit: 'Rupiah, atau USDT bila kuotasi USDT.',
    example: '100000000',
  },
  takeProfit: {
    meaning: 'Harga target jual untuk mengambil profit. Nilainya harus lebih tinggi dari harga entry tertinggi.',
    unit: 'Sama dengan harga entry.',
    example: '1800',
  },
  tpSplit: {
    meaning:
      'Persentase unit yang dijual pada TP ini. Kosongkan semua untuk memakai pembagian bawaan (satu TP 100%, tiga TP 20%, 30%, 50%, selain itu dibagi rata). Bila diisi, total semua TP harus 100%.',
    unit: 'Persen.',
    example: '50',
  },
    minNotional: {
    meaning:
      'Nilai kontrak minimum yang diterima exchange untuk satu order futures. Kosongkan bila tidak ingin diperiksa.',
    unit: 'USDT.',
    example: '5',
  },
  balance: {
    meaning: 'Saldo Tersedia pada dompet Futures Anda. Profil tidak menyimpan saldo, jadi diisi manual.',
    unit: 'USDT.',
    example: '2000',
  },
  leverage: {
    meaning: 'Leverage yang Anda atur di exchange untuk posisi ini. Mempengaruhi margin awal dan harga likuidasi Isolated.',
    unit: 'Kali (x). Minimal 1.',
    example: '10',
  },
  margin: {
    meaning: 'Margin awal yang Anda alokasikan pada mode Manual. Ukuran posisi = margin x leverage dibagi harga entry.',
    unit: 'USDT. Tidak boleh melebihi Saldo Tersedia.',
    example: '500',
  },
  maxLoss: {
    meaning:
      'Batas rugi maksimal bila SL tersentuh (sudah termasuk fee dan funding yang merugikan). Ukuran posisi dihitung agar rugi bersih tidak melebihi batas ini.',
    unit: 'Persen dari saldo, atau USDT.',
    example: '2',
  },
  futuresEntry: {
    meaning: 'Harga yang Anda rencanakan untuk membuka posisi.',
    unit: 'USDT per koin.',
    example: '60000',
  },
  futuresStopLoss: {
    meaning: 'Harga yang memicu penutupan posisi untuk membatasi kerugian. Long: di bawah entry. Short: di atas entry.',
    unit: 'USDT per koin.',
    example: '58800',
  },
  futuresTakeProfit: {
    meaning: 'Harga target untuk menutup posisi dengan profit. Long: di atas entry. Short: di bawah entry.',
    unit: 'USDT per koin.',
    example: '63600',
  },
  fundingRate: {
    meaning:
      'Funding rate per interval. Positif: Long membayar Short. Negatif: Short membayar Long. Kosongkan bila funding tidak ingin dihitung.',
    unit: 'Persen per interval. 0,01 berarti 0,01%.',
    example: '0,01',
  },
  holdHours: {
    meaning:
      'Perkiraan lama posisi ditahan. Jumlah interval funding dihitung sebagai durasi dibagi interval, dibulatkan ke bawah (estimasi, bukan jadwal settlement sebenarnya).',
    unit: 'Jam.',
    example: '24',
  },
  otherMargin: {
    meaning: 'Total margin yang sedang terpakai oleh posisi lain di dompet Futures yang sama.',
    unit: 'USDT.',
    example: '300',
  },
  otherLoss: {
    meaning: 'Perkiraan rugi seluruh posisi lain bila Stop Loss masing-masing tersentuh.',
    unit: 'USDT.',
    example: '50',
  },
  bid: {
    meaning: 'Harga beli tertinggi yang ada di order book, yaitu harga yang Anda terima bila menjual langsung.',
    unit: 'Harga per koin dalam kuotasi terpilih.',
    example: '0,95',
  },
  ask: {
    meaning: 'Harga jual terendah yang ada di order book, yaitu harga yang Anda bayar bila membeli langsung.',
    unit: 'Harga per koin dalam kuotasi terpilih.',
    example: '1',
  },
    avgOldUnits: {
    meaning: 'Jumlah unit yang sudah Anda miliki pada posisi lama: lot untuk saham, koin untuk crypto.',
    unit: 'Lot (saham) atau koin (crypto).',
    example: '50',
  },
  avgOldPrice: {
    meaning: 'Harga rata-rata beli posisi lama sebelum fee, sesuai catatan di aplikasi broker atau exchange.',
    unit: 'Harga per lembar atau per koin.',
    example: '1500',
  },
  avgAddPrice: {
    meaning: 'Harga yang Anda rencanakan untuk entry tambahan.',
    unit: 'Harga per lembar atau per koin.',
    example: '1400',
  },
  avgAddFunds: {
    meaning: 'Dana yang dialokasikan untuk entry tambahan. Unit yang terbeli dibulatkan ke bawah ke kelipatan lot atau presisi koin.',
    unit: 'Rupiah, atau USDT bila kuotasi USDT.',
    example: '20000000',
  },
  avgAddUnits: {
    meaning: 'Jumlah unit yang ingin ditambahkan langsung tanpa menghitung dari dana.',
    unit: 'Lot (saham) atau koin (crypto).',
    example: '100',
  },
    conviction: {
    meaning:
      'Skor keyakinan Anda pada level ini. Level dengan skor lebih tinggi mendapat bobot lebih besar pada Equal Risk PoV 1.',
    unit: 'Bilangan bulat 1 sampai 10.',
    example: '3',
  },
  customWeight: {
    meaning:
      'Persentase modal untuk level ini pada skenario Custom. Total seluruh level harus 100%. Kosongkan semua bila Custom tidak dipakai.',
    unit: 'Persen.',
    example: '25',
  },
  pricePrecision: {
    meaning:
      'Jumlah desimal untuk membulatkan harga grid PoV 2 pada crypto. Kosong berarti otomatis mengikuti desimal terbanyak pada harga entry.',
    unit: 'Jumlah desimal, 0 sampai 18.',
    example: '2',
  },
}