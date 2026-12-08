'use client';

import * as Popover from '@radix-ui/react-popover';
import { ChevronDown, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  DEFAULT_SERVICE_ICON_PATH,
  SERVICE_ICONS,
  findServiceIconOption,
  resolveServiceIcon,
} from '@/lib/service-icons';

type ServiceIconPickerProps = {
  value: string;
  onValueChange: (value: string) => void;
};

export function ServiceIconPicker({ value, onValueChange }: ServiceIconPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedPath = resolveServiceIcon(value || DEFAULT_SERVICE_ICON_PATH);
  const selectedOption = findServiceIconOption(selectedPath);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SERVICE_ICONS.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="admin-select__trigger"
        type="button"
        aria-label="Pilih Ikon Layanan"
      >
        <span className="admin-iconpicker__current">
          <img
            src={selectedPath}
            alt={selectedOption?.label ?? 'Ikon layanan'}
            width={22}
            height={22}
            className="object-contain shrink-0"
          />
          <span>{selectedOption?.label ?? selectedPath}</span>
        </span>
        <ChevronDown size={16} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="admin-iconpicker__content" sideOffset={4} align="start">
          <div className="admin-iconpicker__search">
            <Search size={14} />
            <input
              type="text"
              placeholder="Cari ikon layanan..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="admin-iconpicker__grid">
            {filtered.map((item) => {
              const active = item.path === selectedPath;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={
                    active
                      ? 'admin-iconpicker__cell admin-iconpicker__cell--active'
                      : 'admin-iconpicker__cell'
                  }
                  title={`${item.label} (${item.group})`}
                  onClick={() => {
                    onValueChange(item.path);
                    setOpen(false);
                  }}
                >
                  <img
                    src={item.path}
                    alt={item.label}
                    width={28}
                    height={28}
                    className="object-contain shrink-0"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
            {filtered.length === 0 ? (
              <span className="muted-text">Ikon tidak ditemukan.</span>
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
