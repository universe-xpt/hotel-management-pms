'use client';

import { useState, useRef, useEffect, useId, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  COUNTRIES,
  searchCountries,
  findCountry,
  type CountryInfo,
} from '@/lib/countries';
import { FieldError } from './ui';
import { validateNationality } from '@/lib/validation';

export interface NationalityComboboxProps {
  id?: string;
  name?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (nationalityName: string) => void;
  onCountrySelect?: (country: CountryInfo) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
}

export function NationalityCombobox({
  id: externalId,
  name = 'nationality',
  defaultValue = '',
  value: controlledValue,
  onChange,
  onCountrySelect,
  disabled = false,
  required = false,
  placeholder = 'Search country, code, or dial code (e.g. India, US, +91)...',
  className = '',
}: NationalityComboboxProps) {
  const autoId = useId();
  const inputId = externalId || `nationality-${autoId}`;
  const listboxId = `${inputId}-listbox`;

  const [selectedNationality, setSelectedNationality] = useState<string>(
    controlledValue !== undefined ? controlledValue : defaultValue || '',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isFiltering, setIsFiltering] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [touched, setTouched] = useState(false);
  const [natError, setNatError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);
  const latestValRef = useRef<string>(selectedNationality);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestValRef.current = selectedNationality;
  }, [selectedNationality]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  // Sync controlled value if changed
  useEffect(() => {
    if (controlledValue !== undefined && controlledValue !== selectedNationality) {
      setSelectedNationality(controlledValue);
      if (touched || controlledValue.trim() !== '') {
        setNatError(validateNationality(controlledValue, required, touched));
      } else {
        setNatError(null);
      }
    }
  }, [controlledValue, required, touched, selectedNationality]);

  // Handle force-validate from GlobalFormValidator on form submit
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onForceValidate = (e: Event) => {
      setTouched(true);
      const err = validateNationality(selectedNationality, required);
      setNatError(err);
      if (err && e instanceof CustomEvent && e.detail) {
        e.detail.invalid = true;
      }
    };
    el.addEventListener('pms:force-validate', onForceValidate);
    return () => el.removeEventListener('pms:force-validate', onForceValidate);
  }, [selectedNationality, required]);

  // Handle outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsFiltering(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const activeCountry = findCountry(selectedNationality);
  const filteredCountries = searchCountries(isFiltering ? searchQuery : '');

  // Keep activeIndex valid & scrolled into view when list changes
  useEffect(() => {
    if (!isOpen) {
      setActiveIndex(-1);
      return;
    }
    const matchedIdx = filteredCountries.findIndex(
      (c) =>
        c.name.toLowerCase() === selectedNationality.toLowerCase() ||
        c.demonym.toLowerCase() === selectedNationality.toLowerCase(),
    );
    setActiveIndex(matchedIdx >= 0 ? matchedIdx : filteredCountries.length > 0 ? 0 : -1);
  }, [isOpen, isFiltering, searchQuery, filteredCountries.length, selectedNationality]);

  useEffect(() => {
    if (isOpen && activeIndex >= 0 && listboxRef.current) {
      const item = listboxRef.current.children[activeIndex] as HTMLElement | undefined;
      item?.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex]);

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const count = filteredCountries.length;
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
          setIsFiltering(false);
          setSearchQuery('');
        } else if (count > 0) {
          setActiveIndex((prev) => (prev + 1) % count);
        }
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
          setIsFiltering(false);
          setSearchQuery('');
        } else if (count > 0) {
          setActiveIndex((prev) => (prev - 1 + count) % count);
        }
        break;
      }
      case 'PageDown': {
        if (isOpen && count > 0) {
          e.preventDefault();
          setActiveIndex((prev) => Math.min(count - 1, Math.max(0, prev) + 10));
        }
        break;
      }
      case 'PageUp': {
        if (isOpen && count > 0) {
          e.preventDefault();
          setActiveIndex((prev) => Math.max(0, (prev < 0 ? 0 : prev) - 10));
        }
        break;
      }
      case 'Home': {
        if (isOpen && count > 0 && e.altKey) {
          e.preventDefault();
          setActiveIndex(0);
        }
        break;
      }
      case 'End': {
        if (isOpen && count > 0 && e.altKey) {
          e.preventDefault();
          setActiveIndex(count - 1);
        }
        break;
      }
      case 'Enter': {
        if (isOpen) {
          const picked =
            (activeIndex >= 0 ? filteredCountries[activeIndex] : undefined) ||
            (filteredCountries.length === 1 ? filteredCountries[0] : undefined);
          if (picked) {
            e.preventDefault();
            handleSelectCountry(picked);
          }
        }
        break;
      }
      case 'Escape': {
        if (isOpen) {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen(false);
        }
        break;
      }
      case 'Tab': {
        if (isOpen) {
          setIsOpen(false);
        }
        break;
      }
    }
  };

  const handleSelectCountry = (country: CountryInfo) => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    latestValRef.current = country.name;
    setSelectedNationality(country.name);
    setSearchQuery('');
    setIsFiltering(false);
    setIsOpen(false);
    setTouched(true);
    setNatError(null);
    onChange?.(country.name);
    onCountrySelect?.(country);
  };

  const handleCustomInputChange = (text: string) => {
    latestValRef.current = text;
    setIsFiltering(true);
    setSearchQuery(text);
    setSelectedNationality(text);
    onChange?.(text);
    // Validate characters live while allowing incremental typing before exact country match on blur/submit
    if (touched || (text.trim() !== '' && !text.trim().startsWith('+'))) {
      setNatError(
        text.trim().startsWith('+') ? null : validateNationality(text, required, false),
      );
    }
    if (!isOpen) setIsOpen(true);
  };

  return (
    <div className={`relative min-w-0 ${className}`} ref={containerRef}>
      {/* Hidden input submitted with standard form data */}
      <input type="hidden" name={name} value={selectedNationality} />

      <div className="relative flex items-center">
        {/* Left flag badge if matched */}
        {activeCountry && !isOpen && (
          <span
            className="absolute left-3.5 text-base leading-none pointer-events-none select-none z-10"
            aria-hidden="true"
          >
            {activeCountry.flag}
          </span>
        )}

        <input
          id={inputId}
          ref={inputRef}
          type="search"
          name={`__pms_nat_search_${autoId}`}
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-activedescendant={
            isOpen && activeIndex >= 0 && filteredCountries[activeIndex]
              ? `${listboxId}-opt-${filteredCountries[activeIndex].code}`
              : undefined
          }
          data-error-managed="true"
          data-lpignore="true"
          data-1p-ignore="true"
          data-form-type="other"
          aria-invalid={Boolean(natError)}
          disabled={disabled}
          required={required}
          value={isOpen && isFiltering ? searchQuery : selectedNationality}
          onFocus={() => {
            setIsOpen(true);
            setIsFiltering(false);
            setSearchQuery('');
          }}
          onBlur={() => {
            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
            blurTimerRef.current = setTimeout(() => {
              blurTimerRef.current = null;
              setTouched(true);
              setNatError(validateNationality(latestValRef.current, required, true));
            }, 120);
          }}
          onKeyDown={handleInputKeyDown}
          onChange={(e) => handleCustomInputChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="one-time-code"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141417] py-2.5 text-sm font-medium text-slate-900 dark:text-white shadow-2xs placeholder:text-slate-400 transition duration-150 focus-visible:border-slate-900 dark:focus-visible:border-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 dark:focus-visible:ring-white focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-50 dark:disabled:bg-white/5 disabled:text-slate-400 dark:disabled:text-slate-500 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none ${
            activeCountry && !isOpen ? 'pl-9 pr-9' : 'px-4 pr-9'
          }`}
        />

        {/* Dropdown toggle arrow button */}
        <button
          type="button"
          disabled={disabled}
          aria-label="Toggle nationality country list"
          aria-expanded={isOpen}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setIsFiltering(false);
            } else {
              setIsOpen(true);
              setIsFiltering(false);
              setSearchQuery('');
              inputRef.current?.focus();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsOpen(true);
              setIsFiltering(false);
              setSearchQuery('');
              inputRef.current?.focus();
            } else if (e.key === 'Escape' && isOpen) {
              e.preventDefault();
              setIsOpen(false);
              setIsFiltering(false);
              inputRef.current?.focus();
            }
          }}
          className="absolute right-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs cursor-pointer p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title="Toggle country search"
        >
          {isOpen ? '▲' : '▼'}
        </button>
      </div>
      <FieldError message={natError} />

      {/* Searchable Options Popover */}
      {isOpen && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-full min-w-[260px] max-w-[min(100vw-32px,420px)] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141417] shadow-xl animate-in fade-in-50 zoom-in-95 duration-150 overflow-hidden">
          <div className="px-3 py-1.5 bg-slate-50/70 dark:bg-white/[0.03] border-b border-slate-100 dark:border-white/10 text-[10px] font-semibold text-slate-500 uppercase tracking-wider flex items-center justify-between">
            <span>Search Country, Code, or Dial Code</span>
            <span>{filteredCountries.length} matches</span>
          </div>

          <ul
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label="Nationalities and countries"
            className="max-h-64 overflow-y-auto p-1 text-xs divide-y divide-slate-100/50 dark:divide-white/[0.03]"
          >
            {filteredCountries.length === 0 ? (
              <li role="presentation" className="px-3 py-3 text-center text-xs text-slate-400">
                No matching country found for &quot;{searchQuery}&quot;.
              </li>
            ) : (
              filteredCountries.map((c, idx) => {
                const isSelected =
                  c.name.toLowerCase() === selectedNationality.toLowerCase() ||
                  c.demonym.toLowerCase() === selectedNationality.toLowerCase();
                const isHighlighted = idx === activeIndex;

                return (
                  <li key={c.code} role="presentation">
                    <button
                      type="button"
                      id={`${listboxId}-opt-${c.code}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectCountry(c)}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left rounded-lg transition cursor-pointer ${
                        isSelected
                          ? 'bg-slate-100 dark:bg-white/10 font-bold text-slate-900 dark:text-white'
                          : isHighlighted
                          ? 'bg-slate-100/80 dark:bg-white/10 text-slate-900 dark:text-white ring-1 ring-inset ring-primary/40'
                          : 'hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate pr-2">
                        <span className="text-base shrink-0">{c.flag}</span>
                        <span className="truncate">{c.name}</span>
                        <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                          ({c.code}) · {c.demonym}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-semibold text-slate-500 shrink-0">
                        {c.dialCode}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
