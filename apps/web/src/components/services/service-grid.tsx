'use client';
import Link from 'next/link';
import { Check, ChevronDown, Clock3, SlidersHorizontal } from 'lucide-react';
import { useRef, useState, useEffect } from 'react';
import type { Service } from '@/data/services';
import { resolveServiceIcon } from '@/lib/service-icons';
import { formatRupiah } from '@/lib/format';

function Choice({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: string[];
  value: string;
  onChange: (val: string) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (el && e.target instanceof Node && !el.contains(e.target)) el.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
    };
  }, []);
  function dismiss() {
    const el = ref.current;
    if (el) {
      el.open = false;
      el.querySelector('summary')?.focus();
    }
  }
  return (
    <details
      className="catalog-choice"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') dismiss();
      }}
    >
      <summary aria-label={label + ', ' + (value || 'Semua layanan')}>
        <span>{value || 'Semua layanan'}</span>
        <ChevronDown size={16} />
      </summary>
      <div role="group" aria-label={label}>
        {choices.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => {
              onChange(option);
              dismiss();
            }}
          >
            {option || 'Semua layanan'}
            {option === value && <Check size={16} />}
          </button>
        ))}
      </div>
    </details>
  );
}
const sorts = ['Urutan awal', 'Harga terendah', 'Harga tertinggi', 'Durasi tersingkat'];
export function ServiceGrid({
  services,
  categories: groups,
}: {
  services: Service[];
  categories: string[];
}) {
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('Urutan awal');
  const visible = services.filter((s) => !category || s.category === category);
  if (sort === sorts[1]) visible.sort((a, b) => a.price - b.price);
  if (sort === sorts[2]) visible.sort((a, b) => b.price - a.price);
  if (sort === sorts[3]) visible.sort((a, b) => a.durationMinutes - b.durationMinutes);
  return (
    <div className="site-container">
      <div className="catalog-tools">
        {groups.length <= 4 && (
          <div className="catalog-tabs">
            {['', ...groups].map((g) => (
              <button
                type="button"
                key={g}
                aria-pressed={g === category}
                onClick={() => setCategory(g)}
              >
                {g || 'Semua layanan'}
              </button>
            ))}
          </div>
        )}
        <Choice
          label="Kategori"
          value={category}
          choices={['', ...groups]}
          onChange={setCategory}
        />
        <div className="catalog-sort">
          <SlidersHorizontal size={17} />
          <Choice label="Urutkan" choices={sorts} value={sort} onChange={setSort} />
        </div>
      </div>
      <p className="sr-only" role="status">
        {visible.length} layanan
      </p>
      <ul>
        {visible.map((s) => (
          <li key={s.id}>
            <div className="catalog-image">
              <img src={resolveServiceIcon(s.image)} width={44} height={44} alt="" />
            </div>
            <div className="catalog-title">
              <h2>
                <Link href={'/services/' + s.slug}>{s.name}</Link>
              </h2>
              <p>{s.description || s.shortDescription}</p>
            </div>
            <span className="catalog-time">
              <Clock3 size={17} />
              {s.durationMinutes} menit
            </span>
            <strong>{formatRupiah(s.price)}</strong>
            <div className="catalog-actions">
              <Link href={'/services/' + s.slug}>Detail</Link>
              <Link href={'/reservation?service=' + encodeURIComponent(s.slug)}>Reservasi</Link>
            </div>
          </li>
        ))}
      </ul>
      {!visible.length && <p className="catalog-empty">Belum ada layanan di kategori ini.</p>}
    </div>
  );
}
