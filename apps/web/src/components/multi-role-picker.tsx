'use client';

import { useState } from 'react';
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  STAFF_ROLE_PRESETS,
  type Role,
} from '@erp/shared';

interface MultiRolePickerProps {
  allowedRoles: readonly string[];
  value?: string[];
  defaultValue?: string[];
  onChange?: (roles: string[]) => void;
  roleInputName?: string;
  rolesJsonInputName?: string;
  label?: string;
  compact?: boolean;
}

export function MultiRolePicker({
  allowedRoles,
  value,
  defaultValue = ['frontdesk'],
  onChange,
  roleInputName = 'role',
  rolesJsonInputName = 'rolesJson',
  label = 'Assigned Roles & Bundles',
  compact = false,
}: MultiRolePickerProps) {
  const validInitial = (defaultValue || []).filter((r) => allowedRoles.includes(r));
  const [internalRoles, setInternalRoles] = useState<string[]>(
    validInitial.length > 0 ? validInitial : allowedRoles[0] ? [allowedRoles[0]] : ['frontdesk'],
  );

  const selected = value !== undefined ? value : internalRoles;

  const commit = (next: string[]) => {
    const clean = next.filter((r, i, arr) => allowedRoles.includes(r) && arr.indexOf(r) === i);
    if (clean.length === 0) return; // Require at least 1 active role
    if (value === undefined) setInternalRoles(clean);
    onChange?.(clean);
  };

  const toggleRole = (roleKey: string) => {
    if (selected.includes(roleKey)) {
      if (selected.length <= 1) return; // Keep at least 1 role selected
      commit(selected.filter((r) => r !== roleKey));
    } else {
      commit([...selected, roleKey]);
    }
  };

  const availablePresets = STAFF_ROLE_PRESETS.filter((preset) =>
    preset.roles.every((r) => allowedRoles.includes(r)),
  );

  return (
    <div className="space-y-2.5">
      {roleInputName && <input type="hidden" name={roleInputName} value={selected[0] || ''} />}
      {rolesJsonInputName && (
        <input type="hidden" name={rolesJsonInputName} value={JSON.stringify(selected)} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="block font-bold text-foreground text-xs">{label}</span>
        <span className="text-[11px] font-semibold text-muted-foreground">
          {selected.length} selected · Primary:{' '}
          <strong className="text-foreground">{ROLE_LABELS[selected[0] as Role] || selected[0]}</strong>
        </span>
      </div>

      {/* 1-Click Presets for Small & Mid-Size Hotels */}
      {availablePresets.length > 0 && (
        <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-2.5 space-y-1.5">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
            ⚡ Quick Multi-Role Bundles (1-Click Setup)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {availablePresets.map((preset) => {
              const isActivePreset =
                preset.roles.length === selected.length &&
                preset.roles.every((r) => selected.includes(r));
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => commit([...preset.roles])}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    isActivePreset
                      ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                      : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-muted/60'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Individual Department Role Checkboxes */}
      <div
        className={`grid gap-1.5 ${
          compact ? 'grid-cols-1 sm:grid-cols-2 max-h-52' : 'grid-cols-1 sm:grid-cols-2 max-h-60'
        } overflow-y-auto pr-1`}
      >
        {allowedRoles.map((r) => {
          const checked = selected.includes(r);
          const isPrimary = selected[0] === r;
          const desc = ROLE_DESCRIPTIONS[r as Role];
          return (
            <label
              key={r}
              title={desc}
              className={`flex items-start gap-2 rounded-xl border p-2 transition cursor-pointer select-none ${
                checked
                  ? 'border-primary/60 bg-primary/5'
                  : 'border-border bg-card hover:bg-muted/40'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleRole(r)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-primary cursor-pointer"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11.5px] font-bold text-foreground leading-tight">
                    {ROLE_LABELS[r as Role] || r}
                  </span>
                  {isPrimary && (
                    <span className="rounded bg-primary/15 px-1.5 py-0.2 text-[9px] font-black uppercase text-primary">
                      Primary
                    </span>
                  )}
                </div>
                {desc && !compact && (
                  <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground line-clamp-2">
                    {desc}
                  </p>
                )}
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}
