'use client';

import { useState, useRef, useEffect, useMemo, useId, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { formatDeterministicDate } from '@/lib/dates';

export interface CustomDatePickerProps {
  id?: string;
  name?: string;
  value?: string; // YYYY-MM-DD
  defaultValue?: string; // YYYY-MM-DD
  onChange?: (value: string) => void;
  min?: string; // YYYY-MM-DD
  max?: string; // YYYY-MM-DD
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  direction?: 'down' | 'up' | 'auto';
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const SHORT_MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const WEEKDAYS = [
  { short: 'Su', full: 'Sunday' },
  { short: 'Mo', full: 'Monday' },
  { short: 'Tu', full: 'Tuesday' },
  { short: 'We', full: 'Wednesday' },
  { short: 'Th', full: 'Thursday' },
  { short: 'Fr', full: 'Friday' },
  { short: 'Sa', full: 'Saturday' },
];

export function CustomDatePicker({
  id: externalId,
  name,
  value: controlledValue,
  defaultValue,
  onChange,
  min,
  max,
  placeholder = 'Select date…',
  disabled = false,
  required = false,
  className = '',
  size = 'md',
  align = 'left',
  direction = 'auto',
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedby,
  'aria-invalid': ariaInvalid,
}: CustomDatePickerProps) {
  const autoId = useId();
  const triggerId = externalId || `datepicker-trigger-${autoId}`;
  const dialogId = `datepicker-dialog-${autoId}`;
  const headingId = `datepicker-heading-${autoId}`;

  const [internalValue, setInternalValue] = useState<string>(
    controlledValue !== undefined ? controlledValue : (defaultValue ?? '')
  );
  const [isOpen, setIsOpen] = useState(false);
  const [opensUpward, setOpensUpward] = useState(direction === 'up');
  const [autoAlignRight, setAutoAlignRight] = useState(false);
  const [viewMode, setViewMode] = useState<'days' | 'months' | 'years'>('days');

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const hasMountedRef = useRef(false);

  // Sync controlled value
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

  // Selected date components or today fallback for viewing month
  const activeDate = useMemo(() => {
    if (internalValue && /^\d{4}-\d{2}-\d{2}$/.test(internalValue)) {
      const [y, m, d] = internalValue.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [internalValue]);

  const [viewYear, setViewYear] = useState<number>(activeDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(activeDate.getMonth());
  const [yearPageStart, setYearPageStart] = useState<number>(Math.floor(activeDate.getFullYear() / 12) * 12);
  const [focusedDateStr, setFocusedDateStr] = useState<string>(
    internalValue ||
      `${activeDate.getFullYear()}-${String(activeDate.getMonth() + 1).padStart(2, '0')}-${String(activeDate.getDate()).padStart(2, '0')}`
  );

  // Update view month when opened or value changed
  useEffect(() => {
    if (isOpen) {
      setViewYear(activeDate.getFullYear());
      setViewMonth(activeDate.getMonth());
      setYearPageStart(Math.floor(activeDate.getFullYear() / 12) * 12);
      setViewMode('days');
      const curStr =
        internalValue ||
        `${activeDate.getFullYear()}-${String(activeDate.getMonth() + 1).padStart(2, '0')}-${String(activeDate.getDate()).padStart(2, '0')}`;
      setFocusedDateStr(curStr);
    }
  }, [isOpen, activeDate, internalValue]);

  // Determine direction & horizontal alignment when opened
  useEffect(() => {
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      if (direction === 'up') {
        setOpensUpward(true);
      } else if (direction === 'down') {
        setOpensUpward(false);
      } else {
        const spaceBelow = window.innerHeight - rect.bottom;
        setOpensUpward(spaceBelow < 330 && rect.top > 330);
      }

      if (align === 'left') {
        const popoverWidth = Math.min(290, window.innerWidth - 32);
        setAutoAlignRight(rect.left + popoverWidth > window.innerWidth - 16 && rect.right >= popoverWidth);
      } else {
        setAutoAlignRight(false);
      }
    }
  }, [isOpen, direction, align]);

  // Click outside to close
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

  // Focus day button when focusedDateStr changes and modal is open in days view
  useEffect(() => {
    if (isOpen && viewMode === 'days' && gridRef.current) {
      const btn = gridRef.current.querySelector<HTMLButtonElement>(`button[data-datestr="${focusedDateStr}"]`);
      btn?.focus();
    }
  }, [isOpen, viewMode, focusedDateStr, viewMonth, viewYear]);

  function handleSelectDate(year: number, month: number, day: number) {
    const formatted = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (controlledValue === undefined) {
      setInternalValue(formatted);
    }
    onChange?.(formatted);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleClear() {
    if (controlledValue === undefined) {
      setInternalValue('');
    }
    onChange?.('');
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  const todayStr = useMemo(() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }, []);

  const isTodayDisabled = (!!min && todayStr < min) || (!!max && todayStr > max);

  function handleToday() {
    if (isTodayDisabled) return;
    const today = new Date();
    handleSelectDate(today.getFullYear(), today.getMonth(), today.getDate());
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handlePrevHeader() {
    if (viewMode === 'days') {
      prevMonth();
    } else if (viewMode === 'months') {
      setViewYear((y) => y - 1);
    } else {
      setYearPageStart((y) => y - 12);
    }
  }

  function handleNextHeader() {
    if (viewMode === 'days') {
      nextMonth();
    } else if (viewMode === 'months') {
      setViewYear((y) => y + 1);
    } else {
      setYearPageStart((y) => y + 12);
    }
  }

  // Days matrix for current view month
  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay(); // 0 is Sunday
    const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const days: Array<{
      day: number;
      month: number;
      year: number;
      isCurrentMonth: boolean;
      dateStr: string;
      disabled: boolean;
      weekdayName: string;
    }> = [];

    // Prev month padding
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayOfWeek = new Date(y, m, d).getDay();
      days.push({
        day: d,
        month: m,
        year: y,
        isCurrentMonth: false,
        dateStr,
        disabled: (!!min && dateStr < min) || (!!max && dateStr > max),
        weekdayName: WEEKDAYS[dayOfWeek]?.full || '',
      });
    }

    // Current month days
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayOfWeek = new Date(viewYear, viewMonth, d).getDay();
      days.push({
        day: d,
        month: viewMonth,
        year: viewYear,
        isCurrentMonth: true,
        dateStr,
        disabled: (!!min && dateStr < min) || (!!max && dateStr > max),
        weekdayName: WEEKDAYS[dayOfWeek]?.full || '',
      });
    }

    // Next month padding to fill complete grid of 35 or 42 cells
    const remaining = (7 - (days.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const m = viewMonth === 11 ? 0 : viewMonth + 1;
      const y = viewMonth === 11 ? viewYear + 1 : viewYear;
      const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayOfWeek = new Date(y, m, d).getDay();
      days.push({
        day: d,
        month: m,
        year: y,
        isCurrentMonth: false,
        dateStr,
        disabled: (!!min && dateStr < min) || (!!max && dateStr > max),
        weekdayName: WEEKDAYS[dayOfWeek]?.full || '',
      });
    }

    return days;
  }, [viewYear, viewMonth, min, max]);

  // Formatted display text (e.g. "07 Nov 2026")
  const displayText = useMemo(() => {
    if (!internalValue) return '';
    return formatDeterministicDate(internalValue) || internalValue;
  }, [internalValue]);

  const minYear = min ? Number(min.slice(0, 4)) : null;
  const maxYear = max ? Number(max.slice(0, 4)) : null;
  const minMonthKey = min ? min.slice(0, 7) : null;
  const maxMonthKey = max ? max.slice(0, 7) : null;

  // WAI-ARIA APG Calendar Grid Keyboard Navigation
  function handleGridKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (!focusedDateStr) return;
    const [y, m, d] = focusedDateStr.split('-').map(Number);
    const currentDate = new Date(y, m - 1, d);

    let nextDate: Date | null = null;

    switch (e.key) {
      case 'ArrowLeft': {
        e.preventDefault();
        nextDate = new Date(y, m - 1, d - 1);
        break;
      }
      case 'ArrowRight': {
        e.preventDefault();
        nextDate = new Date(y, m - 1, d + 1);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        nextDate = new Date(y, m - 1, d - 7);
        break;
      }
      case 'ArrowDown': {
        e.preventDefault();
        nextDate = new Date(y, m - 1, d + 7);
        break;
      }
      case 'PageUp': {
        e.preventDefault();
        if (e.shiftKey) {
          nextDate = new Date(y - 1, m - 1, d);
        } else {
          nextDate = new Date(y, m - 2, d);
        }
        break;
      }
      case 'PageDown': {
        e.preventDefault();
        if (e.shiftKey) {
          nextDate = new Date(y + 1, m - 1, d);
        } else {
          nextDate = new Date(y, m, d);
        }
        break;
      }
      case 'Home': {
        e.preventDefault();
        const dayOfWeek = currentDate.getDay();
        nextDate = new Date(y, m - 1, d - dayOfWeek);
        break;
      }
      case 'End': {
        e.preventDefault();
        const dayOfWeek = currentDate.getDay();
        nextDate = new Date(y, m - 1, d + (6 - dayOfWeek));
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        const cell = calendarDays.find((c) => c.dateStr === focusedDateStr);
        if (cell && !cell.disabled) {
          handleSelectDate(cell.year, cell.month, cell.day);
        }
        return;
      }
      case 'Escape': {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }
      default:
        return;
    }

    if (nextDate) {
      const nextStr = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
      if (nextDate.getMonth() !== viewMonth || nextDate.getFullYear() !== viewYear) {
        setViewYear(nextDate.getFullYear());
        setViewMonth(nextDate.getMonth());
      }
      setFocusedDateStr(nextStr);
    }
  }

  const isSmall = size === 'sm';

  return (
    <div
      ref={containerRef}
      data-pms-field-wrapper="true"
      className={`relative inline-block w-full min-w-0 ${className}`}
    >
      {/* Hidden input ensuring native HTML form actions & Next.js Server Actions receive the exact YYYY-MM-DD */}
      {name && (
        <input
          ref={hiddenInputRef}
          data-pms-picker-input="true"
          data-min-date={min || undefined}
          data-max-date={max || undefined}
          type="hidden"
          name={name}
          value={internalValue}
          required={required}
          aria-label={ariaLabel || placeholder}
        />
      )}

      {/* Styled Trigger Button */}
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
          (displayText ? `${placeholder ? placeholder + ': ' : ''}${displayText}` : placeholder)
        }
        aria-describedby={ariaDescribedby}
        aria-invalid={ariaInvalid}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            if (!isOpen && !disabled) {
              e.preventDefault();
              setIsOpen(true);
            }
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
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </span>
          <span
            className={`truncate font-semibold ${
              internalValue ? 'text-slate-900 dark:text-white' : 'text-slate-400 font-normal'
            }`}
          >
            {displayText || placeholder}
          </span>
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

      {/* Luxury Themed Date Picker Floating Popover */}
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
          } z-[110] w-[290px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-[#141417]/95 p-3.5 shadow-2xl shadow-slate-950/15 backdrop-blur-md animate-in fade-in-50 zoom-in-95 duration-150`}
        >
          {/* Month & Year Navigation Header */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-white/10">
            <button
              type="button"
              onClick={handlePrevHeader}
              aria-label={
                viewMode === 'days'
                  ? 'Previous month'
                  : viewMode === 'months'
                  ? 'Previous year'
                  : 'Previous 12 years'
              }
              className="grid h-8 w-8 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:text-slate-400 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>

            <div id={headingId} aria-live="polite" className="flex items-center gap-1 select-none">
              {viewMode === 'days' && (
                <>
                  <button
                    type="button"
                    onClick={() => setViewMode('months')}
                    className="rounded-lg px-2 py-1 font-display text-xs font-bold text-slate-900 hover:bg-slate-100 dark:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                    title="Choose month"
                  >
                    {MONTH_NAMES[viewMonth]}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setYearPageStart(Math.floor(viewYear / 12) * 12);
                      setViewMode('years');
                    }}
                    className="rounded-lg px-2 py-1 font-display text-xs font-bold text-slate-900 hover:bg-slate-100 dark:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                    title="Choose year"
                  >
                    {viewYear}
                  </button>
                </>
              )}
              {viewMode === 'months' && (
                <button
                  type="button"
                  onClick={() => {
                    setYearPageStart(Math.floor(viewYear / 12) * 12);
                    setViewMode('years');
                  }}
                  className="rounded-lg px-2.5 py-1 font-display text-xs font-bold text-slate-900 hover:bg-slate-100 dark:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                  title="Choose year"
                >
                  {viewYear}
                </button>
              )}
              {viewMode === 'years' && (
                <button
                  type="button"
                  onClick={() => setViewMode('days')}
                  className="rounded-lg px-2.5 py-1 font-display text-xs font-bold text-slate-900 hover:bg-slate-100 dark:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                  title="Back to calendar"
                >
                  {yearPageStart} – {yearPageStart + 11}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNextHeader}
              aria-label={
                viewMode === 'days'
                  ? 'Next month'
                  : viewMode === 'months'
                  ? 'Next year'
                  : 'Next 12 years'
              }
              className="grid h-8 w-8 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:text-slate-400 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>

          {viewMode === 'years' && (
            <div
              role="grid"
              aria-label="Years"
              onKeyDown={(e) => {
                const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
                const curIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
                if (curIdx < 0) return;
                const moveMap: Record<string, number> = {
                  ArrowRight: curIdx + 1,
                  ArrowLeft: curIdx - 1,
                  ArrowDown: curIdx + 3,
                  ArrowUp: curIdx - 3,
                  Home: 0,
                  End: buttons.length - 1,
                };
                if (e.key in moveMap) {
                  e.preventDefault();
                  const targetIdx = Math.max(0, Math.min(buttons.length - 1, moveMap[e.key]));
                  buttons[targetIdx]?.focus();
                }
              }}
              className="grid grid-cols-3 gap-1.5 py-1"
            >
              {Array.from({ length: 12 }, (_, idx) => {
                const yr = yearPageStart + idx;
                const disabledYr = (minYear !== null && yr < minYear) || (maxYear !== null && yr > maxYear);
                const isSelectedYr = yr === viewYear;
                return (
                  <button
                    key={yr}
                    type="button"
                    disabled={disabledYr}
                    onClick={() => {
                      setViewYear(yr);
                      setViewMode('months');
                    }}
                    className={`rounded-xl py-2 text-xs font-semibold transition-all cursor-pointer ${
                      disabledYr
                        ? 'cursor-not-allowed opacity-25 text-slate-400'
                        : isSelectedYr
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === 'months' && (
            <div
              role="grid"
              aria-label="Months"
              onKeyDown={(e) => {
                const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
                const curIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
                if (curIdx < 0) return;
                const moveMap: Record<string, number> = {
                  ArrowRight: curIdx + 1,
                  ArrowLeft: curIdx - 1,
                  ArrowDown: curIdx + 3,
                  ArrowUp: curIdx - 3,
                  Home: 0,
                  End: buttons.length - 1,
                };
                if (e.key in moveMap) {
                  e.preventDefault();
                  const targetIdx = Math.max(0, Math.min(buttons.length - 1, moveMap[e.key]));
                  buttons[targetIdx]?.focus();
                }
              }}
              className="grid grid-cols-3 gap-1.5 py-1"
            >
              {SHORT_MONTH_NAMES.map((label, mIdx) => {
                const monthKey = `${viewYear}-${String(mIdx + 1).padStart(2, '0')}`;
                const disabledMo =
                  (minMonthKey !== null && monthKey < minMonthKey) ||
                  (maxMonthKey !== null && monthKey > maxMonthKey);
                const isSelectedMo = mIdx === viewMonth;
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={disabledMo}
                    onClick={() => {
                      setViewMonth(mIdx);
                      setViewMode('days');
                    }}
                    className={`rounded-xl py-2 text-xs font-semibold transition-all cursor-pointer ${
                      disabledMo
                        ? 'cursor-not-allowed opacity-25 text-slate-400'
                        : isSelectedMo
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Calendar Grid */}
          {viewMode === 'days' && (
          <div
            ref={gridRef}
            role="grid"
            aria-labelledby={headingId}
            onKeyDown={handleGridKeyDown}
            className="focus:outline-none"
          >
            {/* Weekday Row */}
            <div role="row" className="grid grid-cols-7 gap-1 text-center mb-1">
              {WEEKDAYS.map((w) => (
                <span
                  key={w.short}
                  role="columnheader"
                  aria-label={w.full}
                  className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 py-0.5 select-none"
                >
                  {w.short}
                </span>
              ))}
            </div>

            {/* Day Cells Grid */}
            <div className="grid grid-cols-7 gap-1" role="rowgroup">
              {calendarDays.map((cell, idx) => {
                const isSelected = cell.dateStr === internalValue;
                const isToday = cell.dateStr === todayStr;
                const isFocused = cell.dateStr === focusedDateStr;

                const fullDateLabel = `${cell.weekdayName}, ${cell.day} ${MONTH_NAMES[cell.month]} ${cell.year}${
                  isToday ? ', today' : ''
                }${isSelected ? ', selected' : ''}${cell.disabled ? ', disabled' : ''}`;

                return (
                  <div key={`${cell.dateStr}-${idx}`} role="gridcell" className="grid place-items-center">
                    <button
                      type="button"
                      data-datestr={cell.dateStr}
                      disabled={cell.disabled}
                      tabIndex={isFocused ? 0 : -1}
                      aria-label={fullDateLabel}
                      aria-selected={isSelected}
                      aria-current={isToday ? 'date' : undefined}
                      aria-disabled={cell.disabled}
                      onClick={() => handleSelectDate(cell.year, cell.month, cell.day)}
                      onFocus={() => setFocusedDateStr(cell.dateStr)}
                      className={`grid h-8 w-8 place-items-center rounded-xl text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-1 dark:focus-visible:ring-white ${
                        cell.disabled
                          ? 'cursor-not-allowed opacity-20 text-slate-400'
                          : isSelected
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs'
                          : isToday
                          ? 'bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-300 font-bold border border-amber-300 dark:border-amber-700'
                          : cell.isCurrentMonth
                          ? 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-950'
                          : 'text-slate-400 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      {cell.day}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Quick Actions Footer (Clear & Today) */}
          <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs font-bold">
            <button
              type="button"
              onClick={handleClear}
              className="text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 px-2 py-1 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={isTodayDisabled}
              onClick={handleToday}
              className="text-slate-900 hover:text-slate-700 dark:text-white dark:hover:text-slate-200 px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/10 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
