const KATEGORI = {
  pemasukan: ['Gaji','Usaha','Bonus','Lainnya'],
  pengeluaran: ['Makan','Transport','Belanja','Tagihan','Hiburan','Kesehatan','Lainnya']
};
const $ = s => document.querySelector(s);
const rupiah = n => (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');
const bulanIni = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const hariIni = () => bulanIni() + '-' + pad(new Date().getDate());

const baca = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let data = baca('ck_data', []);
let antrean = baca('ck_antrean', []);
let pemilik = baca('ck_pemilik', null);
let editId = null, sesi = null, sibuk = false, bar, donat;

function simpanLokal() {
  try {
    localStorage.setItem('ck_data', JSON.stringify(data));
    localStorage.setItem('ck_antrean', JSON.stringify(antrean));
    localStorage.setItem('ck_pemilik', JSON.stringify(pemilik));
  } catch { alert('Penyimpanan browser penuh atau diblokir. Data belum tersimpan.'); }
}

/* ---------- Supabase ---------- */
const db = window.supabase && SUPABASE_URL && SUPABASE_ANON_KEY
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const status = t => $('#status').textContent = t;

function antre(op) {
  if (pemilik) antrean.push(op);
  simpanLokal(); render(); sinkron();
}

async function sinkron() {
  if (!db || !sesi || sibuk) return;
  sibuk = true;
  try {
    status('Menyinkronkan…');
    let semua;
    do {
      while (antrean.length) {
        const op = antrean[0];
        const { error } = op.hapus
          ? await db.from('transaksi').delete().eq('id', op.hapus)
          : await db.from('transaksi').upsert({ ...op.row, user_id: pemilik });
        if (error) throw error;
        antrean.shift(); simpanLokal();
      }
      semua = [];
      for (let i = 0; ; i += 1000) {
        const { data: rows, error } = await db.from('transaksi')
          .select('id,tanggal,jenis,kategori,nominal,keterangan,created_at')
          .order('id').range(i, i + 999);
        if (error) throw error;
        semua.push(...rows);
        if (rows.length < 1000) break;
      }
    } while (antrean.length);
    data = semua; simpanLokal(); render();
    status('Tersinkron dengan Supabase');
  } catch (e) {
    status('Belum tersinkron: ' + e.message);
  } finally { sibuk = false; }
}

function pasangSesi(s) {
  sesi = s;
  $('#btnAkun').textContent = s ? 'Keluar' : 'Masuk';
  if (!s) return status('Tersimpan di perangkat ini');
  if (pemilik !== s.user.id) {
    // data tamu diunggah; data milik akun lain dibuang
    if (pemilik) { data = []; antrean = []; }
    else antrean = data.map(row => ({ row }));
    pemilik = s.user.id; simpanLokal(); render();
  }
  sinkron();
}

/* ---------- Tampilan ---------- */
const total = (list, jenis) => list.reduce((a, t) => a + (t.jenis === jenis ? Number(t.nominal) : 0), 0);
const terfilter = () => data.filter(t =>
  (!$('#fBulan').value || t.tanggal.startsWith($('#fBulan').value)) &&
  (!$('#fJenis').value || t.jenis === $('#fJenis').value) &&
  (!$('#fKategori').value || t.kategori === $('#fKategori').value) &&
  t.keterangan.toLowerCase().includes($('#fCari').value.trim().toLowerCase())
).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || Date.parse(b.created_at) - Date.parse(a.created_at));

function render() {
  const periode = $('#periode').value || bulanIni();
  const bulan = data.filter(t => t.tanggal.startsWith(periode));
  $('#saldo').textContent = rupiah(total(data, 'pemasukan') - total(data, 'pengeluaran'));
  $('#masuk').textContent = rupiah(total(bulan, 'pemasukan'));
  $('#keluar').textContent = rupiah(total(bulan, 'pengeluaran'));
  const nama = new Date(periode + '-01T00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  document.querySelectorAll('.lbl').forEach(e => e.textContent = nama);

  const per = KATEGORI.pengeluaran
    .map(k => [k, total(bulan.filter(t => t.kategori === k), 'pengeluaran')])
    .filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  const jml = total(bulan, 'pengeluaran');
  $('#kategori').innerHTML = per.slice(0, 5).map(([k, n]) =>
    `<article class="kartu">${k}<b>${rupiah(n)}</b><progress max="${jml}" value="${n}" aria-label="Porsi ${k}"></progress></article>`).join('');

  const list = terfilter();
  $('#daftar').innerHTML = list.map(t => {
    const masuk = t.jenis === 'pemasukan';
    return `<li><div><b>${esc(t.keterangan || t.kategori)}</b><br><small>${new Date(t.tanggal + 'T00:00').toLocaleDateString('id-ID', { dateStyle: 'medium' })}, ${esc(t.kategori)}</small></div>
    <strong class="${masuk ? 'plus' : 'minus'}">${masuk ? '+' : '-'}${rupiah(Number(t.nominal))}</strong>
    <span><button data-edit="${esc(t.id)}">Edit</button> <button data-hapus="${esc(t.id)}">Hapus</button></span></li>`;
  }).join('') || `<li class="kosong">${data.length ? 'Tidak ada transaksi yang cocok. Ubah filternya.' : 'Belum ada transaksi. Klik "Tambah transaksi" untuk mulai.'}</li>`;

  grafik(periode, per);
}

function grafik(periode, per) {
  $('#kosongDonat').hidden = per.length > 0;
  if (!window.Chart) return;
  const [y, m] = periode.split('-').map(Number);
  const enam = [5,4,3,2,1,0].map(i => new Date(y, m - 1 - i, 1));
  const nilai = jenis => enam.map(d => {
    const k = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    return total(data.filter(t => t.tanggal.startsWith(k)), jenis);
  });
  Chart.defaults.color = '#a5bfcb';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
  const tip = { callbacks: { label: c => `${c.dataset.label || c.label}: ${rupiah(c.raw)}` } };
  const opsi = { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: tip } };
  bar?.destroy(); donat?.destroy();
  bar = new Chart($('#cBar'), { type: 'bar', data: {
    labels: enam.map(d => d.toLocaleDateString('id-ID', { month: 'short' })),
    datasets: [
      { label: 'Pemasukan', data: nilai('pemasukan'), backgroundColor: '#2ee6a8', borderRadius: 8 },
      { label: 'Pengeluaran', data: nilai('pengeluaran'), backgroundColor: '#ff6b7d', borderRadius: 8 }
    ] }, options: { ...opsi, scales: { y: { beginAtZero: true, ticks: { callback: v => new Intl.NumberFormat('id-ID', { notation: 'compact' }).format(v) } } } } });
  donat = new Chart($('#cDonat'), { type: 'doughnut', data: {
    labels: per.map(x => x[0]),
    datasets: [{ data: per.map(x => x[1]), backgroundColor: ['#ff6b7d','#ffa45c','#ffd15c','#b58cff','#5cb8ff','#ff82c3','#9fb3bd'], borderWidth: 0 }]
  }, options: { ...opsi, cutout: '68%' } });
}

/* ---------- Aksi ---------- */
const form = $('#formTrx');
const isiKategori = () => form.kategori.innerHTML = KATEGORI[form.jenis.value].map(k => `<option>${k}</option>`).join('');
function isiFilter() {
  const j = $('#fJenis').value, lama = $('#fKategori').value;
  const list = [...new Set(j ? KATEGORI[j] : Object.values(KATEGORI).flat())];
  $('#fKategori').innerHTML = '<option value="">Semua kategori</option>' + list.map(k => `<option>${k}</option>`).join('');
  $('#fKategori').value = list.includes(lama) ? lama : '';
}

function bukaForm(t) {
  editId = t?.id || null;
  form.reset();
  $('#judulForm').textContent = t ? 'Edit transaksi' : 'Tambah transaksi';
  form.tanggal.value = t?.tanggal || hariIni();
  if (t) form.jenis.value = t.jenis;
  isiKategori();
  if (t) {
    form.kategori.value = t.kategori;
    form.nominal.value = Number(t.nominal).toLocaleString('id-ID');
    form.keterangan.value = t.keterangan;
  }
  $('#dlgTrx').showModal();
}

form.jenis.onchange = isiKategori;
form.nominal.oninput = () => {
  const n = form.nominal.value.replace(/\D/g, '').slice(0, 13);
  form.nominal.value = n ? Number(n).toLocaleString('id-ID') : '';
};
form.onsubmit = e => {
  e.preventDefault();
  const nominal = Number(form.nominal.value.replace(/\D/g, ''));
  if (!nominal) { form.nominal.setCustomValidity('Isi nominal lebih dari 0'); form.reportValidity(); form.nominal.setCustomValidity(''); return; }
  const lama = data.find(t => t.id === editId);
  const row = {
    id: editId || (crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ Math.random() * 16 >> c / 4).toString(16))),
    tanggal: form.tanggal.value, jenis: form.jenis.value, kategori: form.kategori.value,
    nominal, keterangan: form.keterangan.value.trim(),
    created_at: lama?.created_at || new Date().toISOString()
  };
  data = data.filter(t => t.id !== row.id).concat(row);
  $('#dlgTrx').close();
  antre({ row });
};

$('#daftar').onclick = e => {
  const { edit, hapus } = e.target.dataset;
  if (edit) bukaForm(data.find(t => t.id === edit));
  if (hapus && confirm('Hapus transaksi ini? Tindakan ini tidak bisa dibatalkan.')) {
    data = data.filter(t => t.id !== hapus);
    antre({ hapus });
  }
};

$('#btnCsv').onclick = () => {
  // awalan ' mencegah teks dibaca sebagai rumus oleh Excel
  const sel = v => '"' + String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""') + '"';
  const baris = [['Tanggal','Jenis','Kategori','Nominal','Keterangan'],
    ...terfilter().map(t => [t.tanggal, t.jenis, t.kategori, t.nominal, t.keterangan])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + baris.map(r => r.map(sel).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `catatan-keuangan-${hariIni()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

$('#btnTambah').onclick = () => bukaForm();
document.querySelectorAll('[data-tutup]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('#periode').value = bulanIni();
$('#periode').onchange = render;
$('#fJenis').onchange = () => { isiFilter(); render(); };
['#fBulan','#fKategori','#fCari'].forEach(s => $(s).oninput = render);

if (db) {
  $('#btnAkun').hidden = false;
  $('#btnAkun').onclick = async () => {
    if (!sesi) return $('#dlgAkun').showModal();
    await sinkron();
    if (antrean.length || sibuk) return alert('Masih ada data yang belum tersinkron. Coba lagi saat online.');
    const { error } = await db.auth.signOut();
    if (error) return alert(error.message);
    data = []; pemilik = null; simpanLokal(); render();
  };
  $('#formAkun').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, kredensial = { email: f.email.value, password: f.sandi.value };
    const daftar = e.submitter?.value === 'daftar';
    const { data: r, error } = daftar ? await db.auth.signUp(kredensial) : await db.auth.signInWithPassword(kredensial);
    $('#pesanAkun').textContent = error ? error.message : r.session ? '' : 'Cek email untuk konfirmasi, lalu masuk.';
    if (!error && r.session) { f.reset(); $('#dlgAkun').close(); }
  };
  db.auth.onAuthStateChange((_, s) => setTimeout(() => pasangSesi(s)));
  addEventListener('online', sinkron);
}

isiFilter();
render();
