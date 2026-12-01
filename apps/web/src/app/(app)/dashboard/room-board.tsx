'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { RoomStatus } from '@erp/shared';
import { btnCls, EmptyState, RoomTile } from '@/components/ui';

export interface RoomBoardItem {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  roomType: string;
}

type StatusFilter = RoomStatus | 'all';

const STATUS_META: Record<
  RoomStatus,
  {
    label: string;
    dot: string;
    bg: string;
    text: string;
    border: string;
    activeRing: string;
  }
> = {
  available: {
    label: 'Ready',
    dot: 'bg-emerald-500',
    bg: 'bg-emerald-50/80 dark:bg-emerald-950/40',
    text: 'text-emerald-900 dark:text-emerald-200',
    border: 'border-emerald-200/80 dark:border-emerald-500/30',
    activeRing: 'ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-slate-950',
  },
  occupied: {
    label: 'Occupied',
    dot: 'bg-blue-500',
    bg: 'bg-blue-50/80 dark:bg-blue-950/40',
    text: 'text-blue-900 dark:text-blue-200',
    border: 'border-blue-200/80 dark:border-blue-500/30',
    activeRing: 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-950',
  },
  cleaning: {
    label: 'Cleaning',
    dot: 'bg-amber-500',
    bg: 'bg-amber-50/80 dark:bg-amber-950/40',
    text: 'text-amber-900 dark:text-amber-200',
    border: 'border-amber-200/80 dark:border-amber-500/30',
    activeRing: 'ring-2 ring-amber-500 ring-offset-1 dark:ring-offset-slate-950',
  },
  maintenance: {
    label: 'Maintenance',
    dot: 'bg-slate-400',
    bg: 'bg-slate-100/80 dark:bg-slate-800',
    text: 'text-slate-800 dark:text-slate-200',
    border: 'border-slate-200/80 dark:border-slate-700',
    activeRing: 'ring-2 ring-slate-500 ring-offset-1 dark:ring-offset-slate-950',
  },
};

export function RoomBoard({
  rooms,
  ready,
  occupied,
  cleaning,
  maintenance,
}: {
  rooms: RoomBoardItem[];
  ready: number;
  occupied: number;
  cleaning: number;
  maintenance: number;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const floors = [...new Set(rooms.map((room) => room.floor))].sort((a, b) => a - b);

  const toggleStatus = (status: RoomStatus) => {
    setStatusFilter((prev) => (prev === status ? 'all' : status));
  };

  const statusCounts: { status: RoomStatus; count: number }[] = [
    { status: 'available', count: ready },
    { status: 'occupied', count: occupied },
    { status: 'cleaning', count: cleaning },
    { status: 'maintenance', count: maintenance },
  ];

  const matchingFloors = floors
    .map((floor) => {
      const floorRooms = rooms.filter((room) => room.floor === floor);
      const visibleRooms =
        statusFilter === 'all'
          ? floorRooms
          : floorRooms.filter((room) => room.status === statusFilter);
      return { floor, floorRooms, visibleRooms };
    })
    .filter((group) => group.visibleRooms.length > 0);

  return (
    <section aria-labelledby="room-board-title" className="space-y-3 sm:space-y-4">
      <div className="flex flex-col gap-2.5 border-b border-line/60 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 id="room-board-title" className="font-display text-base sm:text-lg font-bold tracking-tight text-ink">
            Live Room Board
          </h2>
          <p className="text-[11px] sm:text-xs text-muted">
            Floor-by-floor real-time room availability · Tap a status to filter
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs" role="group" aria-label="Filter rooms by status">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            aria-pressed={statusFilter === 'all'}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] sm:px-3 sm:text-xs font-bold transition-all cursor-pointer ${
              statusFilter === 'all'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950 shadow-2xs'
                : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
            }`}
          >
            <span>All</span>
            <span className="font-mono text-[10px] sm:text-[11px] opacity-80">({rooms.length})</span>
          </button>

          {statusCounts.map(({ status, count }) => (
            <FilterPill
              key={status}
              status={status}
              count={count}
              active={statusFilter === status}
              dimmed={statusFilter !== 'all' && statusFilter !== status}
              onClick={() => toggleStatus(status)}
            />
          ))}
        </div>
      </div>

      {rooms.length === 0 ? (
        <EmptyState
          title="No hotel rooms configured yet"
          description="Create room types and room numbers to start managing live occupancy."
          action={
            <Link href="/rooms" className={`${btnCls} mt-2`}>
              Configure Rooms &amp; Rates
            </Link>
          }
        />
      ) : matchingFloors.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/60 dark:bg-white/[0.02] px-4 py-8 text-center">
          <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
            No rooms currently marked as <span className="font-bold">{STATUS_META[statusFilter as RoomStatus]?.label}</span>.
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className="rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-white/10 px-3.5 py-1.5 text-xs font-bold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-white/15 transition-colors cursor-pointer"
          >
            Show all rooms
          </button>
        </div>
      ) : (
        matchingFloors.map(({ floor, floorRooms, visibleRooms }) => {
          const floorReady = floorRooms.filter((r) => r.status === 'available').length;
          const floorOccupied = floorRooms.filter((r) => r.status === 'occupied').length;
          const floorCleaning = floorRooms.filter((r) => r.status === 'cleaning').length;
          const floorMaintenance = floorRooms.filter((r) => r.status === 'maintenance').length;
          const floorSummaryParts = [
            floorReady > 0 ? `${floorReady} ready` : null,
            floorOccupied > 0 ? `${floorOccupied} occupied` : null,
            floorCleaning > 0 ? `${floorCleaning} cleaning` : null,
            floorMaintenance > 0 ? `${floorMaintenance} maint.` : null,
          ].filter(Boolean);

          return (
            <div key={floor} className="space-y-2.5 sm:space-y-3.5 pt-1 sm:pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 px-3 py-2 sm:px-4 sm:py-2.5">
                <div className="flex items-center gap-2 sm:gap-3">
                  <span className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-white/10 px-2.5 py-0.5 sm:px-3 sm:py-1 text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-950 dark:text-white shadow-xs">
                    Floor {floor}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-400">
                    {statusFilter === 'all'
                      ? `${floorRooms.length} ${floorRooms.length === 1 ? 'Room' : 'Rooms'}`
                      : `${visibleRooms.length} of ${floorRooms.length} ${floorRooms.length === 1 ? 'Room' : 'Rooms'}`}
                  </span>
                </div>

                {floorSummaryParts.length > 0 && (
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
                    {floorSummaryParts.join(' · ')}
                  </p>
                )}
              </div>

              {/* 2 cards per row on mobile, up to 4 on desktop */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
                {visibleRooms.map((room) => (
                  <RoomTile
                    key={room.id}
                    number={room.number}
                    type={room.roomType}
                    status={room.status}
                    floor={room.floor}
                  />
                ))}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}

function FilterPill({
  status,
  count,
  active,
  dimmed,
  onClick,
}: {
  status: RoomStatus;
  count: number;
  active: boolean;
  dimmed: boolean;
  onClick: () => void;
}) {
  const s = STATUS_META[status];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] sm:px-3 sm:text-xs font-bold shadow-2xs transition-all cursor-pointer ${s.bg} ${s.border} ${s.text} ${
        active ? s.activeRing : ''
      } ${dimmed ? 'opacity-55 hover:opacity-90' : 'hover:brightness-95'}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full shrink-0 ${s.dot}`} />
      <span>{s.label}</span>
      <span className="font-mono text-[10px] sm:text-[11px] font-semibold opacity-75">({count})</span>
    </button>
  );
}

