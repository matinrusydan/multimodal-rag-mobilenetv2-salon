'use client';

import * as Popover from '@radix-ui/react-popover';
import { format } from 'date-fns';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { id } from 'react-day-picker/locale';

import { formatCalendarDay } from '@/lib/format';

type DatePickerProps = {
  label: string;
  /** Dates are YYYY-MM-DD strings. */
  value: string;
  min: string;
  /** Shows the chosen date on the button instead of the label. */
  selected: boolean;
  onChange: (value: string) => void;
};

const toDate = (value: string) => new Date(`${value}T00:00:00`);

export function DatePicker({ label, value, min, selected, onChange }: DatePickerProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="date-picker__trigger" data-selected={selected || undefined}>
        <CalendarDays size={18} aria-hidden="true" />
        {selected
          ? formatCalendarDay(value, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="date-picker"
          align="start"
          sideOffset={8}
          collisionPadding={{ top: 84, right: 12, bottom: 12, left: 12 }}
          aria-label={label}
        >
          <DayPicker
            mode="single"
            required
            autoFocus
            locale={id}
            selected={value ? toDate(value) : undefined}
            defaultMonth={toDate(value || min)}
            startMonth={toDate(min)}
            disabled={{ before: toDate(min) }}
            onSelect={(date) => {
              onChange(format(date, 'yyyy-MM-dd'));
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
