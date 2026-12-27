'use client';

import { useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { ROOM_STATUSES, type RoomStatus } from '@erp/shared';
import { btnGhostCls, CustomDropdown, EmptyState, inputCls, selectCls, STATUS_META, StatusBadge } from '@/components/ui';
import { getRoomTypeTheme } from '@/lib/room-types';
import { BulkImporterModal } from '@/components/bulk-importer-modal';
import { setRoomStatus, updateRoom } from './actions';

export interface RoomRecord {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  roomTypeId: string;
  roomType: string;
  baseRate: number;
  baseRateOverride?: number | null;
  hourlyRate?: number | null;
  hourlyRateOverride?: number | null;
}

export interface RoomTypeRecord {
  id: string;
  name: string;
  baseRate: number;
  hourlyRate?: number | null;
  capacity: number;
  description?: string | null;
}

export function RoomInventory({
  rooms,
  types,
  currency,
  role,
  readOnly,
}: {
  rooms: RoomRecord[];
  types: RoomTypeRecord[];
  currency: string;
  role: string;
  readOnly: boolean;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isImportOpen, setIsImportOpen] = useState(false);
  const canManage = role === 'owner' || role === 'manager';
  const canMaintain = canManage || role === 'maintenance';
  const statuses = [...new Set(rooms.map((room) => room.status))];
  const visibleRooms = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return rooms.filter((room) => (statusFilter === 'all' || room.status === statusFilter) &&
      (!search || `${room.number} ${room.roomType} ${room.floor}`.toLocaleLowerCase().includes(search)))
      .sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number, undefined, { numeric: true }));
  }, [rooms, query, statusFilter]);

  return (
    <section aria-labelledby="inventory-title" className="mt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h2 id="inventory-title" className="font-display text-lg font-bold text-ink">Room inventory</h2>
            {canManage && !readOnly && (
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-2xs hover:bg-emerald-100 transition active:scale-95 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <span>📁</span>
                <span>Bulk CSV Onboard</span>
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">{visibleRooms.length} of {rooms.length} rooms · configuration and operational status</p>
        </div>
        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(210px,1fr)_180px]">
          <label className="sr-only" htmlFor="room-search">Search rooms</label>
          <input id="room-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search room, type or floor" className={inputCls} />
          <label className="sr-only" htmlFor="room-status-filter">Filter by room status</label>
          <CustomDropdown
            id="room-status-filter"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={[
              { value: 'all', label: 'All room statuses' },
              ...statuses.map((status) => ({
                value: status,
                label: STATUS_META[status].label,
              })),
            ]}
            aria-label="Filter by room status"
          />
        </div>
      </div>

      {!visibleRooms.length ? (
        <EmptyState title={rooms.length ? 'No rooms match these filters' : 'No rooms configured yet'} description={rooms.length ? 'Try another search or room status.' : 'Add room types first, then create rooms for this property.'} />
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3 2xl:grid-cols-4">
          {visibleRooms.map((room) => {
            const allowedStatuses = ROOM_STATUSES.filter((status) => status !== 'occupied' &&
              (canMaintain || status !== 'maintenance') &&
              (role !== 'housekeeping' || ['available', 'cleaning'].includes(status)));
            const statusLocked = room.status === 'maintenance' && !canMaintain;
            const roomTheme = getRoomTypeTheme(room.roomType);
            return (
              <article key={room.id} className={`min-w-0 relative rounded-2xl border border-slate-200/80 dark:border-white/10 ${roomTheme.lightBg} shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-slate-300 transition-all`}>
                <div className="flex flex-wrap items-start justify-between gap-2 p-3 sm:p-5">
                  <div className="min-w-0">
                    {/* Bundled Notes Signature Accent Dash */}
                    <span className={`h-1 sm:h-1.5 w-5 sm:w-6 rounded-full ${roomTheme.dash} block mb-1.5 sm:mb-2 shadow-2xs`} />
                    <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Floor {room.floor}</p>
                    <h3
                      className="mt-0.5 sm:mt-1 font-display text-lg sm:text-2xl font-black font-mono leading-tight text-slate-950 dark:text-white select-all truncate"
                      title={`Room ${room.number}`}
                    >
                      Room {room.number}
                    </h3>
                    <div className="mt-1 sm:mt-1.5">
                      <span className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 sm:px-2.5 py-0.5 text-[10px] sm:text-xs font-bold border ${roomTheme.badge}`}>
                        <span>{roomTheme.icon}</span>
                        <span className="truncate">{room.roomType}</span>
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={room.status} />
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:gap-2 border-y border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 sm:px-5 py-2 sm:py-3 text-[11px] sm:text-[13px]">
                  <div><p className="font-medium text-slate-500 dark:text-slate-400">Nightly Rate</p><p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{money(room.baseRate, currency)}</p></div>
                  <div><p className="font-medium text-slate-500 dark:text-slate-400">Hourly Rate</p><p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{room.hourlyRate == null ? 'Default ÷ 24' : money(room.hourlyRate, currency)}</p></div>
                </div>
                <div className="space-y-3 p-4">
                  {canManage && !readOnly && (
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-primary hover:text-lagoon-dark">
                        <span>Room configuration</span><span className="text-muted transition-transform group-open:rotate-180" aria-hidden>⌄</span>
                      </summary>
                      <form action={updateRoom} className="mt-3 grid gap-2 border-t border-line pt-3">
                        <input type="hidden" name="id" value={room.id} />
                        <div>
                          <label className="block text-[11px] font-medium text-muted mb-1">Room type</label>
                          <CustomDropdown
                            name="roomTypeId"
                            defaultValue={room.roomTypeId}
                            size="sm"
                            options={types.map((type) => ({
                              value: type.id,
                              label: type.name,
                            }))}
                            aria-label="Room type"
                          />
                        </div>
                        <div className="grid grid-cols-[1fr_100px] gap-2">
                          <label className="text-[11px] font-medium text-muted">Room number<input name="number" required defaultValue={room.number} className={`${inputCls} mt-1 min-h-9 py-1.5 text-xs`} /></label>
                          <label className="text-[11px] font-medium text-muted">Floor<input name="floor" type="number" min="-5" max="200" defaultValue={room.floor} className={`${inputCls} mt-1 min-h-9 py-1.5 text-xs`} /></label>
                        </div>
                        <label className="text-[11px] font-medium text-muted">Nightly rate override<input name="baseRate" type="number" min="0" step="0.01" defaultValue={room.baseRateOverride ?? ''} placeholder="Use room-type default" className={`${inputCls} mt-1 min-h-9 py-1.5 text-xs`} /></label>
                        <label className="text-[11px] font-medium text-muted">Hourly rate override<input name="hourlyRate" type="number" min="0" step="0.01" defaultValue={room.hourlyRateOverride ?? ''} placeholder="Use room-type default" className={`${inputCls} mt-1 min-h-9 py-1.5 text-xs`} /></label>
                        <RoomSubmit label="Save configuration" />
                      </form>
                    </details>
                  )}
                  {!readOnly && (statusLocked
                    ? <p className="rounded-lg bg-ground px-3 py-2 text-xs text-muted">Only an owner or manager can change maintenance status.</p>
                    : <form action={setRoomStatus} className="flex items-end gap-2 border-t border-line pt-3">
                      <input type="hidden" name="id" value={room.id} />
                      <input type="hidden" name="back" value="/rooms" />
                      <div className="min-w-0 flex-1">
                        <label className="block text-[11px] font-medium text-muted mb-1">Operational status</label>
                        <CustomDropdown
                          name="status"
                          defaultValue={room.status}
                          size="sm"
                          direction="up"
                          options={allowedStatuses.map((status) => ({
                            value: status,
                            label: STATUS_META[status].label,
                            badge: status === 'available' ? 'Ready' : status === 'cleaning' ? 'Cleaning' : 'Maint',
                            badgeColor:
                              status === 'available'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : status === 'cleaning'
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-rose-100 text-rose-800 border-rose-200',
                          }))}
                          aria-label="Operational status"
                        />
                      </div>
                      <RoomSubmit label="Save" compact />
                    </form>)}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <BulkImporterModal
        type="rooms"
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={() => window.location.reload()}
      />
    </section>
  );
}

function RoomSubmit({ label, compact = false }: { label: string; compact?: boolean }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className={`${btnGhostCls} ${compact ? 'min-h-9 px-3 text-xs' : 'w-full text-xs'}`}>{pending ? 'Saving…' : label}</button>;
}

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}
