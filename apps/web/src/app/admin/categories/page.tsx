'use client';
import { useCallback, useState, useEffect } from 'react';
import Link from 'next/link';
import { Plus, ChevronRight, Trash2 } from 'lucide-react';
import { adminApi, type ServiceItem } from '@/lib/admin-api';
import { formatRupiah } from '@/lib/format';
import { resolveServiceIcon } from '@/lib/service-icons';
import { Button } from '@/components/ui/button';
type Group = { id: number; name: string };
const path = 'services/admin/categories';

export default function CategoriesPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [current, setCurrent] = useState<Group | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const select = useCallback((g: Group | null, show = true) => {
    setCurrent(g);
    setEditing(show);
    setName(g?.name ?? '');
    setError('');
    setNotice('');
  }, []);
  const load = useCallback(
    async (id?: number) => {
      try {
        const [all, items] = await Promise.all([
          adminApi.list<Group>(path),
          adminApi.listAll<ServiceItem>('services/admin/all'),
        ]);
        setGroups(all);
        setServices(items);
        select(all.find((g) => g.id === id) ?? all[0] ?? null, Boolean(id));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [select],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const visible = groups.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase()));
  const linked = services.filter((s) => s.category === current?.name);
  async function save(remove = false) {
    if (busy) return;
    if (remove && current) {
      if (linked.length) {
        setError('Pindahkan layanan ke kategori lain sebelum menghapus kategori ini.');
        return;
      }
      if (!window.confirm('Hapus kategori ' + current.name + '?')) return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      let saved: Group | undefined;
      if (remove && current) await adminApi.remove(path, current.id);
      else
        saved = current
          ? await adminApi.update<Group>(path, current.id, { name })
          : await adminApi.create<Group>(path, { name });
      setQuery('');
      await load(saved?.id);
      setNotice(remove ? 'Kategori dihapus.' : 'Kategori disimpan.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="ops">
      <header className="ops-heading">
        <h1>Kategori layanan</h1>
        <Button size="sm" disabled={busy} onClick={() => select(null)}>
          <Plus size={16} />
          Tambah kategori
        </Button>
      </header>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className={'ops-split ' + (editing ? 'show-detail' : '')}>
        <section className="ops-card">
          <header>
            <h2>Daftar kategori</h2>
            <small>{groups.length} kategori</small>
          </header>
          <input
            type="search"
            className="admin-input"
            aria-label="Cari kategori"
            placeholder="Cari kategori"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {visible.map((g) => (
            <button
              type="button"
              className="ops-row"
              key={g.id}
              aria-pressed={g.id === current?.id}
              disabled={busy}
              onClick={() => select(g)}
            >
              <strong>{g.name}</strong>
              <small>{services.filter((s) => s.category === g.name).length} layanan</small>
              <ChevronRight size={15} />
            </button>
          ))}
          {!visible.length && (
            <p className="ops-empty">
              {busy
                ? 'Memuat kategori…'
                : groups.length
                  ? 'Kategori tidak ditemukan.'
                  : 'Belum ada kategori.'}
            </p>
          )}
        </section>
        <section className="ops-card">
          <button className="ops-back salon-link" type="button" onClick={() => setEditing(false)}>
            Semua kategori
          </button>
          <h2>{current ? 'Detail kategori' : 'Kategori baru'}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label className="admin-form__field">
              Nama kategori
              <input
                value={name}
                required
                maxLength={24}
                placeholder="Nama kategori"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <footer>
              {current ? (
                <button
                  type="button"
                  disabled={busy}
                  className="ops-delete"
                  onClick={() => void save(true)}
                >
                  <Trash2 size={15} /> Hapus
                </button>
              ) : (
                <button type="button" onClick={() => select(groups[0] ?? null, false)}>
                  Batal
                </button>
              )}
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                {current ? 'Simpan perubahan' : 'Simpan kategori'}
              </Button>
            </footer>
          </form>
          {current && (
            <>
              <header>
                <h3>Layanan terkait ({linked.length})</h3>
                <Link className="salon-link" href={'/admin/services?category=' + current.id}>
                  + Layanan
                </Link>
              </header>
              {linked.map((s) => (
                <Link href={'/admin/services?edit=' + s.id} className="ops-row" key={s.id}>
                  <img width={40} height={40} alt="" src={resolveServiceIcon(s.image)} />
                  <strong>
                    {s.name}
                    <small>
                      {formatRupiah(s.price)} · {s.durationMin} menit
                      {s.isActive ? '' : ' · Nonaktif'}
                    </small>
                  </strong>
                  <ChevronRight size={15} />
                </Link>
              ))}
              {!linked.length && <p className="ops-empty">Belum ada layanan di kategori ini.</p>}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
