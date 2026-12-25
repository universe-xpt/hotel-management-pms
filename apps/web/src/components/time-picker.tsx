'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';

export interface CustomTimePickerProps {
  id?: string;
  name?: string;
  value?: string; // HH:MM (24h)
  defaultValue?: string; // HH:MM (24h)
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  direction?: 'down' | 'up' | 'auto';
  minuteStep?: number;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const QUICK_MINUTES = ['00', '15', '30', '45'];

function parseTime(val: string): { hour: string; minute: string } | null {
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(val)) return null;
  const [hour, minute] = val.split(':');
  return { hour, minute };
}

function format12HourHint(val: string): string {
  const parsed = parseTime(val);
  if (!parsed) return '';
  const h = Number(parsed.hour);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${parsed.minute} ${suffix}`;
}

export function CustomTimePicker({
  id: externalId,
  name,
  value: controlledValue,
  defaultValue,
  onChange,
  placeholder = 'Select time…',
  disabled = false,
  required = false,
  className = '',
  size = 'md',
  align = 'left',
  direction = 'auto',
  minuteStep = 1,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedby,
  'aria-invalid': ariaInvalid,
}: CustomTimePickerProps) {
  const autoId = useId();
  const triggerId = externalId || `timepicker-trigger-${autoId}`;
  const dialogId = `timepicker-dialog-${autoId}`;
  const headingId = `timepicker-heading-${autoId}`;

  const [internalValue, setInternalValue] = useState<string>(
    controlledValue !== undefined ? controlledValue : (defaultValue ?? '')
  );
  const [isOpen, setIsOpen] = useState(false);
  const [opensUpward, setOpensUpward] = useState(direction === 'up');
  const [autoAlignRight, setAutoAlignRight] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (controlledValue !== undefined) {
      setInternalValue(controlledValue);
    }
  }, [controlledValue]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (hiddenInputRef.current) {
      hiddenInputRef.current.dispatchEvent(
        new CustomEvent('pms:field-change', {
          bubbles: true,
          detail: { target: hiddenInputRef.current },
        }),
      );
    }
  }, [internalValue]);

  const parsed = useMemo(() => parseTime(internalValue), [internalValue]);
  const selectedHour = parsed?.hour ?? '12';
  const selectedMinute = parsed?.minute ?? '00';

  const minutes = useMemo(() => {
    const step = Math.max(1, Math.min(30, Math.floor(minuteStep)));
    const list: string[] = [];
    for (let m = 0; m < 60; m += step) {
      list.push(String(m).padStart(2, '0'));
    }
    return list;
  }, [minuteStep]);

  // Determine vertical direction and horizontal alignment when opened
  useEffect(() => {
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      if (direction === 'up') {
        setOpensUpward(true);
      } else if (direction === 'down') {
        setOpensUpward(false);
      } else {
        const spaceBelow = window.innerHeight - rect.bottom;
        setOpensUpward(spaceBelow < 320 && rect.top > 320);
      }

      if (align === 'left') {
        const popoverWidth = Math.min(264, window.innerWidth - 32);
        setAutoAlignRight(rect.left + popoverWidth > window.innerWidth - 16 && rect.right >= popoverWidth);
      } else {
        setAutoAlignRight(false);
      }
    }
  }, [isOpen, direction, align]);

  // Scroll selected hour and minute into center and focus active Hour when opened
  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      const activeHourEl =
        hourListRef.current?.querySelector<HTMLButtonElement>('[data-active="true"]') ??
        hourListRef.current?.querySelector<HTMLButtonElement>('button');
      const activeMinEl =
        minuteListRef.current?.querySelector<HTMLButtonElement>('[data-active="true"]');
      activeHourEl?.scrollIntoView({ block: 'center' });
      activeMinEl?.scrollIntoView({ block: 'center' });
      activeHourEl?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  function commitTime(hour: string, minute: string, closeAfter = false) {
    const formatted = `${hour}:${minute}`;
    if (controlledValue === undefined) {
      setInternalValue(formatted);
    }
    onChange?.(formatted);
    if (closeAfter) {
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }

  function handleNow() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const rawMin = now.getMinutes();
    const step = Math.max(1, Math.min(30, Math.floor(minuteStep)));
    const snapped = Math.round(rawMin / step) * step;
    const clampedMin = snapped >= 60 ? 60 - step : snapped;
    const m = String(clampedMin).padStart(2, '0');
    commitTime(h, m, true);
  }

  function handleClear() {
    if (controlledValue === undefined) {
      setInternalValue('');
    }
    onChange?.('');
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function focusColumnOption(listEl: HTMLDivElement | null, targetVal?: string) {
    const btn =
      (targetVal
        ? listEl?.querySelector<HTMLButtonElement>(`button[data-val="${targetVal}"]`)
        : null) ??
      listEl?.querySelector<HTMLButtonElement>('[data-active="true"]') ??
      listEl?.querySelector<HTMLButtonElement>('button');
    if (btn) {
      btn.scrollIntoView({ block: 'nearest' });
      btn.focus({ preventScroll: true });
    }
  }

  function handleColumnKeyDown(
    e: ReactKeyboardEvent<HTMLButtonElement>,
    items: string[],
    currentVal: string,
    listEl: HTMLDivElement | null,
    onStep: (nextVal: string) => void,
    cross?: { onLeft?: () => void; onRight?: () => void },
  ) {
    const idx = Math.max(0, items.indexOf(currentVal));
    let nextIdx = -1;
    switch (e.key) {
      case 'ArrowDown':
        nextIdx = (idx + 1) % items.length;
        break;
      case 'ArrowUp':
        nextIdx = (idx - 1 + items.length) % items.length;
        break;
      case 'ArrowRight':
        if (cross?.onRight) {
          e.preventDefault();
          cross.onRight();
        }
        return;
      case 'ArrowLeft':
        if (cross?.onLeft) {
          e.preventDefault();
          cross.onLeft();
        }
        return;
      case 'PageDown':
        nextIdx = Math.min(items.length - 1, idx + 4);
        break;
      case 'PageUp':
        nextIdx = Math.max(0, idx - 4);
        break;
      case 'Home':
        nextIdx = 0;
        break;
      case 'End':
        nextIdx = items.length - 1;
        break;
      case 'Enter':
      case ' ': {
        e.preventDefault();
        commitTime(selectedHour, selectedMinute, true);
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    const nextVal = items[nextIdx];
    if (!nextVal) return;
    onStep(nextVal);
    requestAnimationFrame(() => {
      const btn = listEl?.querySelector<HTMLButtonElement>(`button[data-val="${nextVal}"]`);
      btn?.focus();
    });
  }

  const isSmall = size === 'sm';
  const twelveHourHint = internalValue ? format12HourHint(internalValue) : '';

  return (
    <div
      ref={containerRef}
      data-pms-field-wrapper="true"
      className={`relative inline-block w-full min-w-0 ${className}`}
    >
      {name && (
        <input
          ref={hiddenInputRef}
          data-pms-picker-input="true"
          type="hidden"
          name={name}
          value={internalValue}
          required={required}
          aria-label={ariaLabel || placeholder}
        />
      )}

      <button
        ref={triggerRef}
        id={triggerId}
        data-pms-picker-trigger="true"
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? dialogId : undefined}
        aria-label={
          ariaLabel ||
          (internalValue ? `${placeholder ? placeholder + ': ' : ''}${internalValue}` : placeholder)
        }
        aria-describedby={ariaDescribedby}
        aria-invalid={ariaInvalid}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && !isOpen && !disabled) {
            e.preventDefault();
            setIsOpen(true);
          }
        }}
        className={`group relative flex w-full items-center justify-between rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#141417] shadow-2xs transition-all duration-150 hover:border-slate-300 dark:hover:border-white/20 focus-visible:border-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 dark:focus-visible:ring-white dark:focus-visible:ring-offset-[#080d1a] disabled:cursor-not-allowed disabled:bg-slate-50 dark:disabled:bg-white/5 disabled:text-slate-400 dark:disabled:text-slate-500 ${
          isSmall ? 'min-h-[36px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-3.5 py-2 text-sm'
        } ${isOpen ? 'border-slate-900 ring-2 ring-slate-900/10 dark:border-white/40' : ''}`}
      >
        <div className="flex min-w-0 items-center gap-2 truncate">
          <span
            aria-hidden="true"
            className="shrink-0 text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300 transition-colors"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </span>
          <span
            className={`truncate font-semibold tabular-nums ${
              internalValue ? 'text-slate-900 dark:text-white' : 'text-slate-400 font-normal'
            }`}
          >
            {internalValue || placeholder}
          </span>
          {twelveHourHint && (
            <span className="hidden sm:inline-block shrink-0 rounded-md bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              {twelveHourHint}
            </span>
          )}
        </div>

        <span
          aria-hidden="true"
          className="shrink-0 text-muted-foreground group-hover:text-foreground transition-colors ml-2"
        >
          <svg className="h-3.5 w-3.5 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
          </svg>
        </span>
      </button>

      {isOpen && (
        <div
          id={dialogId}
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setIsOpen(false);
              triggerRef.current?.focus();
            }
          }}
          className={`absolute ${
            align === 'right' || autoAlignRight ? 'right-0' : 'left-0'
          } ${
            opensUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } z-[110] w-[264px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-[#141417]/95 p-3 shadow-2xl shadow-slate-950/15 backdrop-blur-md animate-in fade-in-50 zoom-in-95 duration-150`}
        >
          {/* Header with selected 24h & 12h preview */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-white/10">
            <h2
              id={headingId}
              className="font-display text-xs font-bold text-slate-900 dark:text-white tabular-nums"
            >
              {parsed ? `${selectedHour}:${selectedMinute}` : 'Choose time'}
            </h2>
            <span className="rounded-md bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              {parsed ? format12HourHint(`${selectedHour}:${selectedMinute}`) : '24h Clock'}
            </span>
          </div>

          {/* Quick Minute Pills */}
          <div className="grid grid-cols-4 gap-1 mb-2.5">
            {QUICK_MINUTES.map((qm, qIdx) => {
              const isActiveQuick = parsed?.minute === qm;
              return (
                <button
                  key={qm}
                  type="button"
                  onClick={() => commitTime(selectedHour, qm, false)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      focusColumnOption(hourListRef.current, selectedHour);
                    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      const pills = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button');
                      if (!pills || pills.length === 0) return;
                      const delta = e.key === 'ArrowRight' ? 1 : -1;
                      const next = pills[(qIdx + delta + pills.length) % pills.length];
                      next?.focus();
                    }
                  }}
                  className={`rounded-lg py-1 text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                    isActiveQuick
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15'
                  }`}
                >
                  :{qm}
                </button>
              );
            })}
          </div>

          {/* Column Labels */}
          <div className="grid grid-cols-2 gap-2 px-1 pb-1 text-center">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Hour
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Minute
            </span>
          </div>

          {/* Dual Scrollable Columns */}
          <div className="grid grid-cols-2 gap-2">
            <div
              ref={hourListRef}
              role="listbox"
              aria-label="Hours"
              className="max-h-48 overflow-y-auto rounded-xl border border-slate-100 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-1 space-y-0.5"
            >
              {HOURS.map((hr) => {
                const isSelected = parsed ? parsed.hour === hr : hr === selectedHour;
                return (
                  <button
                    key={hr}
                    type="button"
                    role="option"
                    data-val={hr}
                    tabIndex={isSelected ? 0 : -1}
                    aria-selected={parsed?.hour === hr}
                    data-active={isSelected ? 'true' : undefined}
                    onClick={() => commitTime(hr, selectedMinute, false)}
                    onKeyDown={(e) =>
                      handleColumnKeyDown(
                        e,
                        HOURS,
                        hr,
                        hourListRef.current,
                        (nextHr) => commitTime(nextHr, selectedMinute, false),
                        { onRight: () => focusColumnOption(minuteListRef.current, selectedMinute) },
                      )
                    }
                    className={`w-full rounded-lg py-1.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      parsed?.hour === hr
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {hr}
                  </button>
                );
              })}
            </div>

            <div
              ref={minuteListRef}
              role="listbox"
              aria-label="Minutes"
              className="max-h-48 overflow-y-auto rounded-xl border border-slate-100 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-1 space-y-0.5"
            >
              {minutes.map((min) => {
                const isSelected = parsed ? parsed.minute === min : min === selectedMinute;
                return (
                  <button
                    key={min}
                    type="button"
                    role="option"
                    data-val={min}
                    tabIndex={isSelected ? 0 : -1}
                    aria-selected={parsed?.minute === min}
                    data-active={isSelected ? 'true' : undefined}
                    onClick={() => commitTime(selectedHour, min, false)}
                    onKeyDown={(e) =>
                      handleColumnKeyDown(
                        e,
                        minutes,
                        min,
                        minuteListRef.current,
                        (nextMin) => commitTime(selectedHour, nextMin, false),
                        { onLeft: () => focusColumnOption(hourListRef.current, selectedHour) },
                      )
                    }
                    className={`w-full rounded-lg py-1.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      parsed?.minute === min
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {min}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Actions Footer */}
          <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs font-bold">
            <button
              type="button"
              onClick={handleClear}
              className="text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 px-2 py-1 rounded-lg transition-colors cursor-pointer"
            >
              Clear
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleNow}
                className="text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 transition-colors cursor-pointer"
              >
                Now
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  triggerRef.current?.focus();
                }}
                className="rounded-lg bg-primary text-primary-foreground px-3 py-1 transition-opacity hover:opacity-90 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
