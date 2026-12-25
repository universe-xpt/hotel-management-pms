'use client';

import { useState, useRef, useEffect, useId, useCallback, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  searchCountries,
  parsePhoneNumber,
  type CountryInfo,
} from '@/lib/countries';
import { FieldError } from './ui';
import { validatePhone } from '@/lib/validation';

export interface PhoneCountryInputProps {
  id?: string;
  name?: string;
  defaultValue?: string;
  value?: string;
  country?: CountryInfo;
  onCountryChange?: (country: CountryInfo) => void;
  onChange?: (fullNumber: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function PhoneCountryInput({
  id: externalId,
  name = 'phone',
  defaultValue = '',
  country: controlledCountry,
  onCountryChange,
  onChange,
  required = true,
  disabled = false,
  placeholder = 'Phone number',
  className = '',
}: PhoneCountryInputProps) {
  const autoId = useId();
  const inputId = externalId || `phone-input-${autoId}`;
  const listboxId = `phone-country-listbox-${autoId}`;

  // Parse initial state from defaultValue
  const initialParsed = parsePhoneNumber(defaultValue);
  const [selectedCountry, setSelectedCountry] = useState<CountryInfo>(
    controlledCountry || initialParsed.country || DEFAULT_COUNTRY,
  );
  const [localNumber, setLocalNumber] = useState(initialParsed.localNumber || '');
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCountryIdx, setActiveCountryIdx] = useState<number>(-1);
  const [touched, setTouched] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const countryListRef = useRef<HTMLUListElement>(null);
  const numberInputRef = useRef<HTMLInputElement>(null);

  const runValidation = useCallback(
    (rawLocal: string, countryCode: string, forceShow: boolean): string | null => {
      const trimmed = rawLocal.trim();
      if (!trimmed && !forceShow) {
        return null;
      }
      return validatePhone(trimmed, required, countryCode);
    },
    [required],
  );

  // Sync with controlled country if passed from outside (e.g. Nationality selection)
  useEffect(() => {
    if (controlledCountry && controlledCountry.code !== selectedCountry.code) {
      setSelectedCountry(controlledCountry);
      if (touched || localNumber.trim() !== '') {
        setPhoneError(runValidation(localNumber, controlledCountry.code, touched));
      }
    }
  }, [controlledCountry, selectedCountry.code, touched, localNumber, runValidation]);

  // Respond to GlobalFormValidator submit check synchronously
  useEffect(() => {
    const el = numberInputRef.current;
    if (!el) return;
    const onForceValidate = (e: Event) => {
      setTouched(true);
      const err = validatePhone(localNumber.trim(), required, selectedCountry.code);
      setPhoneError(err);
      if (err && e instanceof CustomEvent && e.detail) {
        e.detail.invalid = true;
      }
    };
    el.addEventListener('pms:force-validate', onForceValidate);
    return () => el.removeEventListener('pms:force-validate', onForceValidate);
  }, [localNumber, required, selectedCountry.code]);

  // Handle outside click to close popover
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      // Focus search input on open
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const filteredCountries = searchCountries(searchQuery);

  useEffect(() => {
    if (!isOpen) {
      setActiveCountryIdx(-1);
      return;
    }
    const selIdx = filteredCountries.findIndex((c) => c.code === selectedCountry.code);
    setActiveCountryIdx(selIdx >= 0 ? selIdx : filteredCountries.length > 0 ? 0 : -1);
  }, [isOpen, searchQuery, filteredCountries.length, selectedCountry.code]);

  useEffect(() => {
    if (isOpen && activeCountryIdx >= 0 && countryListRef.current) {
      const el = countryListRef.current.children[activeCountryIdx] as HTMLElement | undefined;
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeCountryIdx]);

  const handleCountrySearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const count = filteredCountries.length;
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        if (count > 0) setActiveCountryIdx((prev) => (prev + 1) % count);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        if (count > 0) setActiveCountryIdx((prev) => (prev - 1 + count) % count);
        break;
      }
      case 'PageDown': {
        if (count > 0) {
          e.preventDefault();
          setActiveCountryIdx((prev) => Math.min(count - 1, Math.max(0, prev) + 10));
        }
        break;
      }
      case 'PageUp': {
        if (count > 0) {
          e.preventDefault();
          setActiveCountryIdx((prev) => Math.max(0, (prev < 0 ? 0 : prev) - 10));
        }
        break;
      }
      case 'Home': {
        if (count > 0 && e.altKey) {
          e.preventDefault();
          setActiveCountryIdx(0);
        }
        break;
      }
      case 'End': {
        if (count > 0 && e.altKey) {
          e.preventDefault();
          setActiveCountryIdx(count - 1);
        }
        break;
      }
      case 'Enter': {
        e.preventDefault();
        const picked =
          (activeCountryIdx >= 0 ? filteredCountries[activeCountryIdx] : undefined) ||
          (filteredCountries.length === 1 ? filteredCountries[0] : undefined);
        if (picked) {
          handleSelectCountry(picked);
        }
        break;
      }
      case 'Escape': {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
        break;
      }
      case 'Tab': {
        setIsOpen(false);
        break;
      }
    }
  };

  const handleSelectCountry = (country: CountryInfo) => {
    setSelectedCountry(country);
    onCountryChange?.(country);
    setIsOpen(false);
    setSearchQuery('');
    const full = localNumber ? `${country.dialCode} ${localNumber.trim()}` : '';
    onChange?.(full);
    if (touched || localNumber.trim() !== '') {
      setPhoneError(runValidation(localNumber, country.code, touched));
    }
    numberInputRef.current?.focus();
  };

  const handleNumberChange = (val: string) => {
    // Only allow numbers, spaces, and hyphens in local part
    const cleaned = val.replace(/[^0-9 -]/g, '');
    setLocalNumber(cleaned);
    setPhoneError(runValidation(cleaned, selectedCountry.code, touched));
    const full = cleaned.trim() ? `${selectedCountry.dialCode} ${cleaned.trim()}` : '';
    onChange?.(full);
  };

  // Full merged value submitted in form
  const fullPhoneNumber = localNumber.trim()
    ? `${selectedCountry.dialCode} ${localNumber.trim()}`
    : '';

  return (
    <div className={`relative min-w-0 ${className}`} ref={dropdownRef}>
      {/* Hidden input to submit full formatted international phone number to Server Action */}
      <input type="hidden" name={name} value={fullPhoneNumber} />

      <div
        data-pms-input-group="true"
        data-invalid={phoneError ? 'true' : undefined}
        className="flex min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141417] shadow-2xs transition duration-150 focus-within:border-slate-900 dark:focus-within:border-white focus-within:ring-2 focus-within:ring-slate-950 dark:focus-within:ring-white focus-within:ring-offset-1"
      >
        {/* Country Flag & Dial Code Trigger Button */}
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!disabled) {
              setIsOpen((prev) => !prev);
              setSearchQuery('');
            }
          }}
          onKeyDown={(e) => {
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !disabled) {
              e.preventDefault();
              setIsOpen(true);
              setSearchQuery('');
            } else if (e.key === 'Escape' && isOpen) {
              e.preventDefault();
              setIsOpen(false);
            }
          }}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-label={`Phone country code: ${selectedCountry.name} (${selectedCountry.dialCode}). Press Down Arrow to change.`}
          title={`${selectedCountry.name} (${selectedCountry.dialCode}) - Click or press Down Arrow to change country code`}
          className="flex items-center gap-1.5 px-3 py-2 border-r border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 transition rounded-l-xl cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="text-base leading-none" aria-hidden="true">
            {selectedCountry.flag}
          </span>
          <span className="font-mono text-slate-600 dark:text-slate-300">
            {selectedCountry.dialCode}
          </span>
          <span className="text-[10px] text-slate-400" aria-hidden="true">
            ▼
          </span>
        </button>

        {/* Local Phone Digits Input */}
        <input
          ref={numberInputRef}
          id={inputId}
          type="tel"
          autoComplete="tel-national"
          data-error-managed="true"
          data-label="Phone number"
          aria-invalid={Boolean(phoneError)}
          required={required}
          disabled={disabled}
          value={localNumber}
          onChange={(e) => handleNumberChange(e.target.value)}
          onInput={(e) => {
            const val = e.currentTarget.value;
            if (val !== localNumber) {
              handleNumberChange(val);
            }
          }}
          onBlur={(e) => {
            const domVal = e.currentTarget.value;
            if (domVal !== localNumber) {
              handleNumberChange(domVal);
            }
            setTouched(true);
            setPhoneError(validatePhone(domVal.trim(), required, selectedCountry.code));
          }}
          placeholder={selectedCountry.phoneExample || placeholder}
          maxLength={18}
          className="w-full min-w-0 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      <FieldError message={phoneError} />

      {/* Searchable Country Picker Popover */}
      {isOpen && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141417] shadow-xl animate-in fade-in-50 zoom-in-95 duration-150 overflow-hidden">
          {/* Quick Search Field in Country Dropdown */}
          <div className="p-2 border-b border-slate-100 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]">
            <input
              ref={searchInputRef}
              type="search"
              name={`__pms_country_search_${autoId}`}
              autoComplete="one-time-code"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              data-form-type="other"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={
                activeCountryIdx >= 0 && filteredCountries[activeCountryIdx]
                  ? `${listboxId}-opt-${filteredCountries[activeCountryIdx].code}`
                  : undefined
              }
              aria-label="Search country or dial code"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleCountrySearchKeyDown}
              placeholder="Search country or code (+91, US, India)..."
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-white [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
            />
          </div>

          {/* Scrollable Country List */}
          <ul
            ref={countryListRef}
            id={listboxId}
            role="listbox"
            aria-label="Phone country codes"
            className="max-h-60 overflow-y-auto p-1 text-xs divide-y divide-slate-100/50 dark:divide-white/[0.03]"
          >
            {filteredCountries.length === 0 ? (
              <li role="presentation" className="px-3 py-4 text-center text-xs text-slate-400">
                No country found matching &quot;{searchQuery}&quot;
              </li>
            ) : (
              filteredCountries.map((c, idx) => {
                const isSelected = c.code === selectedCountry.code;
                const isHighlighted = idx === activeCountryIdx;
                return (
                  <li key={c.code} role="presentation">
                    <button
                      type="button"
                      id={`${listboxId}-opt-${c.code}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveCountryIdx(idx)}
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
                          ({c.code})
                        </span>
                      </div>
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-200 shrink-0">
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
