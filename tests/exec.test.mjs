// Jalankan: node --test tests/*.test.mjs
// Memastikan data murid tidak keluar dari proksi tanpa log masuk. Semua data di bawah rekaan.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const hariIni = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const PENUH = {
  status: 'Success',
  muridList: [
    { id: 'T001', nama: 'NAMA RAHSIA SATU', kelas: 'KELAS RAHSIA', urlGambar: 'https://gambar.test/1', kiraan: 2 },
    { id: 'T002', nama: 'NAMA RAHSIA DUA', kelas: 'KELAS RAHSIA', urlGambar: '', kiraan: 0 },
    { id: 'T003', nama: 'NAMA RAHSIA TIGA', kelas: 'KELAS RAHSIA', urlGambar: '', kiraan: 0 },
  ],
  rekodList: [
    { id: 'T001', nama: 'NAMA RAHSIA SATU', status: 'LEWAT', punca: 'Bangun Lewat', tarikhMasa: '2026-01-05 07:40:00' },
    { id: 'T001', nama: 'NAMA RAHSIA SATU', status: 'LEWAT', punca: 'Bangun Lewat', tarikhMasa: `${hariIni} 07:40:00` },
    { id: 'T002', nama: 'NAMA RAHSIA DUA', status: 'HADIR', punca: 'Tepat Masa', tarikhMasa: `${hariIni} 07:01:00` },
  ],
};
const env = { GAS_API_URL: 'https://hulu.test/exec', QTIBA_API_KEY: 'kunci-ujian' };
let onRequest, hulu, jawapan;

beforeEach(async () => {
  ({ onRequest } = await import(`../functions/api/exec.js?${Math.random()}`)); // cache ringkasan kosong setiap ujian
  hulu = []; jawapan = null;
  globalThis.fetch = async (u) => {
    const url = new URL(u); hulu.push(url);
    if (jawapan) return jawapan(url);
    const a = url.searchParams.get('action');
    const isi = a === 'verifyAdmin' ? { authorized: url.searchParams.get('pin') === '482913' } : a ? { status: 'Success', a } : PENUH;
    return new Response(JSON.stringify(isi), { headers: { 'content-type': 'application/json' } });
  };
});
const minta = (q = '', o = {}) => onRequest({ env, request: new Request(`https://q.test/api/exec${q}`, o) });
const masuk = async () => (await minta('?action=login', { method: 'POST', body: JSON.stringify({ email: 'a@b.c', pin: '482913' }) })).headers.get('set-cookie').split(';')[0];

test('tanpa sesi: data murid ditolak dan hulu tidak dihubungi', async () => {
  for (const q of ['', '?action=', '?action=%20', '?action=intervensi', '?action=sejarahIntervensi&id=T001', '?apiKey=x', '?action=lain']) {
    const r = await minta(q);
    assert.ok([401, 403].includes(r.status), `${q} -> ${r.status}`);
    assert.ok(!(await r.text()).includes('RAHSIA'));
  }
  assert.equal((await minta('', { method: 'HEAD' })).status, 401);
  assert.equal((await minta('', { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await minta('', { headers: { Cookie: 'qtiba_session=palsu.palsu' } })).status, 401);
  assert.equal(hulu.length, 0);
});

test('action berulang tidak boleh menyeludup tindakan lain ke hulu', async () => {
  for (const x of ['intervensi', 'sejarahIntervensi&id=T001', '', 'verifyAdmin']) {
    await minta(`?action=settings&action=${x}`);
    assert.deepEqual(hulu.at(-1).searchParams.getAll('action'), ['settings']);
  }
  await minta('?action=ringkasan&action=intervensi');
  assert.equal(hulu.at(-1).searchParams.get('action'), null);
});

test('ringkasan awam: jumlah betul, nombor sahaja', async () => {
  const r = await minta('?action=ringkasan');
  assert.deepEqual(await r.json(), { status: 'Success', totalSasaran: 3, lewatHariIni: 1, takHadirHariIni: 1, jumlahKes: 2, bebasLewat: 2 });
  await minta('?action=ringkasan');
  assert.equal(hulu.length, 1, 'permintaan kedua guna cache');
});

test('ralat hulu tidak membocorkan kunci atau disimpan', async () => {
  jawapan = (url) => { throw new Error(`gagal ${url}`); };
  const r = await minta('?action=settings');
  assert.equal(r.status, 502);
  assert.ok(!(await r.text()).includes('kunci-ujian'));
  jawapan = () => new Response('{"status":"Error","message":"x"}', { headers: { 'content-type': 'application/json' } });
  assert.equal((await minta('?action=ringkasan')).status, 502);
  jawapan = null;
  assert.equal((await minta('?action=ringkasan')).status, 200);
});

test('staf yang log masuk masih menerima data penuh', async () => {
  const Cookie = await masuk();
  assert.equal((await (await minta('', { headers: { Cookie } })).json()).muridList.length, 3);
  assert.equal((await (await minta('?action=intervensi', { headers: { Cookie } })).json()).a, 'intervensi');
  assert.equal((await minta('', { method: 'POST', headers: { Cookie }, body: '{"id":"T001"}' })).status, 200);
});
