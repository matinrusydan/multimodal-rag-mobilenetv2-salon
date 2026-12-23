'use client';

import { SERVICE_FIELD_LIMITS } from '@rag-salon/shared-types';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { InputNumber } from '@/components/ui/input-number';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Modal } from '@/components/ui/modal';
import { ServiceIconPicker } from '@/components/ui/service-icon-picker';
import { Switch } from '@/components/ui/switch';
import { Tag } from '@/components/ui/tag';
import { type ServiceItem, adminApi } from '@/lib/admin-api';
import { formatRupiah } from '@/lib/format';
import { DEFAULT_SERVICE_ICON_PATH, resolveServiceIcon } from '@/lib/service-icons';

interface FormState {
  name: string;
  slug: string;
  category: string;
  price: number;
  durationMin: number;
  description: string;
  image: string;
  /** One benefit per line. */
  benefits: string;
  isFeatured: boolean;
  isActive: boolean;
}

const EMPTY: FormState = {
  name: '',
  slug: '',
  category: '',
  price: 0,
  durationMin: 60,
  description: '',
  image: DEFAULT_SERVICE_ICON_PATH,
  benefits: '',
  isFeatured: false,
  isActive: true,
};

export function parseBenefits(text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim());
  return [...new Set(lines.filter(Boolean))];
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as {
    detail?: string;
    title?: string;
  } | null;
  return body?.detail ?? body?.title ?? fallback;
}

export function ServicesManager() {
  const params = useSearchParams();
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);
  const [rows, setRows] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    try {
      const [p, options] = await Promise.all([
        adminApi.listPaged<ServiceItem>('services/admin/all', page, pageSize),
        adminApi.list<{ id: number; name: string }>('services/admin/categories'),
      ]);
      setCategories(options);
      setRows(p.items);
      setTotal(p.total);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setFormError('');
    setForm({
      ...EMPTY,
      category: categories.find((c) => String(c.id) === params.get('category'))?.name ?? '',
    });
    setOpen(true);
  };

  const openEdit = useCallback((s: ServiceItem) => {
    setEditingId(s.id);
    setFormError('');
    setForm({
      name: s.name,
      slug: s.slug,
      category: s.category ?? '',
      price: s.price,
      durationMin: s.durationMin,
      description: s.description ?? '',
      image: resolveServiceIcon(s.image),
      benefits: (s.benefits ?? []).join('\n'),
      isFeatured: s.isFeatured ?? false,
      isActive: s.isActive,
    });
    setOpen(true);
  }, []);
  useEffect(() => {
    if (loading || error) return;
    const edit = params.get('edit');
    const cat = categories.find((c) => String(c.id) === params.get('category'));
    if (!cat && !edit) return;
    window.history.replaceState(null, '', '/admin/services');
    if (cat) {
      setForm({ ...EMPTY, category: cat.name });
      setEditingId(null);
      setOpen(true);
    } else if (edit) {
      void adminApi
        .listAll<ServiceItem>('services/admin/all')
        .then((items) => {
          const selected = items.find((s) => String(s.id) === edit);
          if (selected) openEdit(selected);
        })
        .catch(() => setError('Gagal membuka layanan.'));
    }
  }, [loading, error, params, categories, openEdit]);

  const handleSave = async () => {
    const trimmedName = form.name.trim();
    const trimmedCategory = form.category.trim();
    const trimmedDescription = form.description.trim();
    const benefits = parseBenefits(form.benefits);

    if (trimmedName.length < 3) {
      setFormError('Nama layanan minimal 3 karakter.');
      return;
    }
    if (trimmedName.length > SERVICE_FIELD_LIMITS.nameMax) {
      setFormError(`Nama layanan maksimal ${SERVICE_FIELD_LIMITS.nameMax} karakter.`);
      return;
    }
    if (!categories.some((c) => c.name === trimmedCategory)) {
      setFormError('Pilih kategori layanan dari daftar.');
      return;
    }
    if (trimmedDescription.length > SERVICE_FIELD_LIMITS.descriptionMax) {
      setFormError(`Deskripsi layanan maksimal ${SERVICE_FIELD_LIMITS.descriptionMax} karakter.`);
      return;
    }
    if (benefits.length > SERVICE_FIELD_LIMITS.benefitsMax) {
      setFormError(`Manfaat layanan maksimal ${SERVICE_FIELD_LIMITS.benefitsMax} baris.`);
      return;
    }
    const longBenefit = benefits.find((item) => item.length > SERVICE_FIELD_LIMITS.benefitMax);
    if (longBenefit) {
      setFormError(
        `Tiap manfaat maksimal ${SERVICE_FIELD_LIMITS.benefitMax} karakter. Persingkat: "${longBenefit.slice(0, 40)}..."`,
      );
      return;
    }

    setSaving(true);
    setFormError('');
    setError('');
    try {
      const payload: Record<string, unknown> = {
        name: trimmedName,
        slug: form.slug.trim() || slugify(trimmedName),
        category: trimmedCategory,
        price: form.price,
        durationMin: form.durationMin,
        description: trimmedDescription || null,
        image: resolveServiceIcon(form.image),
        benefits,
        isFeatured: form.isFeatured,
        isActive: form.isActive,
      };
      if (editingId === null) {
        await adminApi.create('services', payload);
      } else {
        const res = await fetch(`/api/admin/services/id/${editingId}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'Gagal memperbarui layanan.'));
        }
      }
      setOpen(false);
      await load();
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: ServiceItem) => {
    if (!window.confirm(`Hapus layanan ${s.name}?`)) return;
    try {
      const res = await fetch(`/api/admin/services/id/${s.id}`, { method: 'DELETE' });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'Gagal menghapus layanan.'));
      }
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (loading) return <LoadingSpinner label="Memuat data..." />;

  return (
    <section className="admin-panel">
      <div className="admin-panel__toolbar">
        <h1>Layanan</h1>
        <div className="admin-panel__toolbar-actions">
          <Link className="salon-link" href="/admin/categories">
            Kelola kategori
          </Link>
          <Link className="salon-link" href="/services">
            Lihat katalog
          </Link>
          <Button size="sm" onClick={openCreate} disabled={!categories.length}>
            <Plus size={16} /> Tambah Layanan
          </Button>
        </div>
      </div>
      {error ? <p className="text-red-500 text-sm font-semibold">{error}</p> : null}
      {!error && !categories.length ? (
        <p>Buat kategori dahulu sebelum menambahkan layanan.</p>
      ) : null}
      <DataTable<ServiceItem>
        rows={rows}
        rowKey={(s) => s.id}
        loading={loading}
        emptyText="Belum ada layanan."
        pagination={{
          page,
          pageSize,
          total,
          onPageChange: setPage,
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setPage(1);
          },
        }}
        columns={[
          {
            key: 'name',
            label: 'Layanan',
            render: (s) => (
              <span className="admin-iconcell">
                <img
                  src={resolveServiceIcon(s.image)}
                  alt={s.name}
                  width={22}
                  height={22}
                  className="object-contain shrink-0"
                />
                <span>{s.name}</span>
              </span>
            ),
          },
          { key: 'slug', label: 'Slug', render: (s) => <code>{s.slug}</code> },
          { key: 'category', label: 'Kategori', render: (s) => s.category ?? '-' },
          { key: 'price', label: 'Harga', render: (s) => formatRupiah(s.price) },
          { key: 'durationMin', label: 'Durasi', render: (s) => `${s.durationMin} mnt` },
          {
            key: 'isActive',
            label: 'Status',
            render: (s) => (
              <Tag tone={s.isActive ? 'green' : 'red'}>{s.isActive ? 'Aktif' : 'Nonaktif'}</Tag>
            ),
          },
        ]}
        renderRowActions={(s) => (
          <div className="admin-table__actions">
            <button
              type="button"
              className="admin-icon-btn"
              onClick={() => openEdit(s)}
              aria-label="Edit"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              className="admin-icon-btn admin-icon-btn--danger"
              onClick={() => void handleDelete(s)}
              aria-label="Hapus"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      />

      <Modal
        open={open}
        onOpenChange={setOpen}
        title={editingId === null ? 'Tambah Layanan' : 'Edit Layanan'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button size="sm" onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </>
        }
      >
        <div className="admin-form">
          {formError ? (
            <p className="admin-form__field admin-form__field--full text-red-500 text-sm font-semibold">
              {formError}
            </p>
          ) : null}
          <label className="admin-form__field">
            <span>
              Nama Layanan ({form.name.length}/{SERVICE_FIELD_LIMITS.nameMax})
            </span>
            <input
              type="text"
              maxLength={SERVICE_FIELD_LIMITS.nameMax}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="mis. Signature Hair Spa"
            />
          </label>
          <label className="admin-form__field">
            <span>Slug (opsional)</span>
            <input
              type="text"
              maxLength={80}
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              placeholder="otomatis dari nama"
            />
          </label>
          <label className="admin-form__field">
            <span>Kategori layanan *</span>
            <select
              required
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="">Pilih kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="admin-form__field">
            <span>Harga (Rp)</span>
            <InputNumber
              value={form.price}
              onChange={(v) => setForm({ ...form, price: v })}
              min={0}
              max={100000000}
            />
          </div>
          <div className="admin-form__field">
            <span>Durasi (menit)</span>
            <InputNumber
              value={form.durationMin}
              onChange={(v) => setForm({ ...form, durationMin: v })}
              min={1}
              max={600}
            />
          </div>
          <div className="admin-form__field">
            <span>Status</span>
            <Switch
              checked={form.isActive}
              onCheckedChange={(c) => setForm({ ...form, isActive: c })}
              onLabel="Aktif"
              offLabel="Nonaktif"
            />
          </div>
          <div className="admin-form__field">
            <span>Unggulan (tampil lebih dulu di beranda)</span>
            <Switch
              checked={form.isFeatured}
              onCheckedChange={(c) => setForm({ ...form, isFeatured: c })}
              onLabel="Ya"
              offLabel="Tidak"
            />
          </div>
          <div className="admin-form__field admin-form__field--full">
            <span>Ikon Layanan</span>
            <ServiceIconPicker
              value={form.image}
              onValueChange={(path) => setForm({ ...form, image: path })}
            />
          </div>
          <label className="admin-form__field admin-form__field--full">
            <span>
              Deskripsi Layanan ({form.description.length}/{SERVICE_FIELD_LIMITS.descriptionMax})
            </span>
            <textarea
              rows={3}
              maxLength={SERVICE_FIELD_LIMITS.descriptionMax}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Deskripsi singkat layanan (maks. 160 karakter)"
            />
          </label>
          <label className="admin-form__field admin-form__field--full">
            <span>
              Manfaat Layanan, satu baris satu poin ({parseBenefits(form.benefits).length}/
              {SERVICE_FIELD_LIMITS.benefitsMax})
            </span>
            <textarea
              rows={5}
              value={form.benefits}
              onChange={(e) => setForm({ ...form, benefits: e.target.value })}
              placeholder={'Konsultasi bentuk potongan\nFinishing styling ringan'}
            />
          </label>
        </div>
      </Modal>
    </section>
  );
}
