'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Banner, btnCls, btnGhostCls, CustomDropdown, EmptyState, inputCls, selectCls, StatusBadge } from '@/components/ui';
import { formatStayDates } from '@/lib/format';
import { changeReservation, markReservationNoShowAction } from './actions';
import { StayManageModal } from './stay-manage-modal';
import { WhatsAppVoucherModal } from './whatsapp-voucher-modal';

export interface ReservationRow {
  id: string;
  status: 'reserved' | 'checked_in' | 'checked_out' | 'cancelled';
  checkIn: string;
  checkOut: string;
  totalAmount: number;
  roomNumber: string;
  guestName: string;
  guestPhone: string | null;
  guests?: { id: string; name: string }[] | null;
}

const transitions: Record<ReservationRow['status'], { action: string; label: string }[]> = {
  reserved: [{ action: 'check-in', label: 'Check in' }, { action: 'cancel', label: 'Cancel' }],
  checked_in: [{ action: 'check-out', label: 'Check out' }],
  checked_out: [],
  cancelled: [],
};

export function ReservationTable({
  reservations,
  currency,
  hotelName = 'Hotel Desk',
  defaultCheckInTime = '12:00',
  defaultCheckOutTime = '11:00',
  readOnly,
  userRole = 'front_desk',
}: {
  reservations: ReservationRow[];
  currency: string;
  hotelName?: string;
  defaultCheckInTime?: string;
  defaultCheckOutTime?: string;
  readOnly: boolean;
  userRole?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const [activeWhatsAppReservation, setActiveWhatsAppReservation] = useState<ReservationRow | null>(null);
  const [managedReservationId, setManagedReservationId] = useState<string | null>(null);
  const pageSize = 10;
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return reservations
      .filter((reservation) => status === 'all' || reservation.status === status)
      .filter((reservation) => !term || [
        reservation.guestName,
        reservation.guestPhone ?? '',
        reservation.roomNumber,
      ].some((value) => value.toLocaleLowerCase().includes(term)))
      .sort((a, b) => sort === 'newest'
        ? b.checkIn.localeCompare(a.checkIn)
        : a.checkIn.localeCompare(b.checkIn));
  }, [reservations, query, status, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  function changePage(next: number) {
    setPage(next);
  }

  return (
    <section aria-labelledby="reservation-list-title" className="mt-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="reservation-list-title" className="font-display text-lg font-bold tracking-tight text-ink">Reservations</h2>
          <p className="mt-1 text-xs text-muted">Showing {filtered.length} of {reservations.length} recent stays</p>
        </div>
        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(210px,1fr)_150px_145px]">
          <label className="sr-only" htmlFor="reservation-search">Search reservations</label>
          <input id="reservation-search" type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search guest, phone or room" className={inputCls} />
          <div className="w-full sm:w-[150px]">
            <CustomDropdown
              id="reservation-status"
              value={status}
              onChange={(val) => { setStatus(val); setPage(1); }}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'reserved', label: 'Booked' },
                { value: 'checked_in', label: 'In house' },
                { value: 'checked_out', label: 'Checked out' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
              aria-label="Filter reservation status"
            />
          </div>
          <div className="w-full sm:w-[160px]">
            <CustomDropdown
              id="reservation-sort"
              value={sort}
              onChange={(val) => setSort(val as 'newest' | 'oldest')}
              options={[
                { value: 'newest', label: 'Check-in: newest' },
                { value: 'oldest', label: 'Check-in: oldest' },
              ]}
              aria-label="Sort reservations"
            />
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title={reservations.length === 0 ? 'No reservations yet' : 'No matching reservations'} description={reservations.length === 0 ? 'Create a reservation to add the first stay.' : 'Try a different guest, room, or status filter.'} />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left" aria-label="Reservations list">
                <thead className="border-b border-line bg-slate-100/90 dark:bg-slate-800/80 text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  <tr>
                    <th scope="col" className="px-5 py-4">Guest</th>
                    <th scope="col" className="px-5 py-4">Room</th>
                    <th scope="col" className="px-5 py-4">Stay Duration</th>
                    <th scope="col" className="px-5 py-4">Total Amount</th>
                    <th scope="col" className="px-5 py-4">Status</th>
                    <th scope="col" className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm sm:text-[15px]">
                  {visible.map((reservation) => (
                    <tr key={reservation.id} className="transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <th scope="row" className="px-5 py-4 font-normal text-left">
                        <p className="font-bold text-slate-950 dark:text-white">{reservation.guestName}</p>
                        {reservation.guestPhone && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 font-medium">{reservation.guestPhone}</p>}
                        {(reservation.guests?.length ?? 0) > 1 && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                            + {(reservation.guests?.length ?? 1) - 1} companion{reservation.guests?.length === 2 ? '' : 's'}
                          </p>
                        )}
                      </th>
                      <td className="px-5 py-4 font-black font-mono text-slate-950 dark:text-white">Room {reservation.roomNumber}</td>
                      <td className="whitespace-nowrap px-5 py-4 font-semibold text-slate-800 dark:text-slate-200">{formatStayDates(reservation.checkIn, reservation.checkOut)}</td>
                      <td className="whitespace-nowrap px-5 py-4 font-black text-slate-950 dark:text-white">{money(reservation.totalAmount, currency)}</td>
                      <td className="px-5 py-4"><StatusBadge status={reservation.status} /></td>
                      <td className="px-5 py-4">
                        <Actions
                          reservation={reservation}
                          readOnly={readOnly}
                          onOpenManage={() => setManagedReservationId(reservation.id)}
                          onOpenWhatsApp={() => setActiveWhatsAppReservation(reservation)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4 md:hidden">
            {visible.map((reservation) => (
              <article key={reservation.id} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-slate-950 dark:text-white">{reservation.guestName}</p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">Room {reservation.roomNumber}{reservation.guestPhone ? ` · ${reservation.guestPhone}` : ''}</p>
                  </div>
                  <StatusBadge status={reservation.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">{formatStayDates(reservation.checkIn, reservation.checkOut)}</p>
                  <p className="text-sm sm:text-base font-black text-slate-950 dark:text-white">{money(reservation.totalAmount, currency)}</p>
                </div>
                <div className="mt-3">
                  <Actions
                    reservation={reservation}
                    readOnly={readOnly}
                    onOpenManage={() => setManagedReservationId(reservation.id)}
                    onOpenWhatsApp={() => setActiveWhatsAppReservation(reservation)}
                  />
                </div>
              </article>
            ))}
          </div>

          {filtered.length > pageSize && (
            <nav aria-label="Reservations pagination" className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
              <p className="text-xs text-muted" aria-live="polite">Page {safePage} of {pageCount} ({filtered.length} total stays)</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => changePage(Math.max(1, safePage - 1))}
                  disabled={safePage === 1}
                  aria-label="Go to previous page"
                  className={btnGhostCls}
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => changePage(Math.min(pageCount, safePage + 1))}
                  disabled={safePage === pageCount}
                  aria-label="Go to next page"
                  className={btnGhostCls}
                >
                  Next
                </button>
              </div>
            </nav>
          )}

          {activeWhatsAppReservation && (
            <WhatsAppVoucherModal
              isOpen={true}
              reservation={activeWhatsAppReservation}
              hotelName={hotelName}
              currency={currency}
              onClose={() => setActiveWhatsAppReservation(null)}
            />
          )}

          <StayManageModal
            reservationId={managedReservationId}
            isOpen={Boolean(managedReservationId)}
            onClose={() => setManagedReservationId(null)}
            currency={currency}
            hotelName={hotelName}
            defaultCheckInTime={defaultCheckInTime}
            defaultCheckOutTime={defaultCheckOutTime}
            readOnly={readOnly}
            userRole={userRole}
            onChanged={() => router.refresh()}
          />
        </>
      )}
    </section>
  );
}

function Actions({
  reservation,
  readOnly,
  onOpenManage,
  onOpenWhatsApp,
}: {
  reservation: ReservationRow;
  readOnly: boolean;
  onOpenManage: () => void;
  onOpenWhatsApp: () => void;
}) {
  const actions = readOnly ? [] : transitions[reservation.status];
  return (
    <div className="flex flex-wrap justify-end items-center gap-1.5">
      <button
        type="button"
        onClick={onOpenManage}
        aria-label={`Manage or edit stay for ${reservation.guestName}, Room ${reservation.roomNumber}`}
        className={`${btnCls} min-h-9 px-3 py-1.5 text-xs`}
        title="Edit stay dates, rate, guest info, companions, shift room, or post fees"
      >
        Edit Stay
      </button>

      <button
        type="button"
        onClick={onOpenWhatsApp}
        aria-label={`Send WhatsApp Voucher to ${reservation.guestName}`}
        className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 cursor-pointer"
        title="Send Booking Voucher or Pre-Arrival Check-in via WhatsApp"
      >
        <span>💬</span>
        <span className="hidden xl:inline">WhatsApp</span>
      </button>

      <Link
        href={`/billing?reservationId=${reservation.id}`}
        aria-label={`View bill for ${reservation.guestName}, Room ${reservation.roomNumber}`}
        className="inline-flex min-h-9 items-center justify-center rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-lagoon-dark hover:bg-ground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950"
      >
        View Bill
      </Link>
      {actions.map((item) => (
        <form
          key={item.action}
          action={changeReservation}
          onSubmit={(event) => {
            if (item.action === 'cancel' && !window.confirm(`Cancel the reservation for ${reservation.guestName}?`)) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="id" value={reservation.id} />
          <input type="hidden" name="action" value={item.action} />
          <ActionButton
            action={item.action}
            ariaLabel={`${item.label} for ${reservation.guestName}, Room ${reservation.roomNumber}`}
          >
            {item.label}
          </ActionButton>
        </form>
      ))}

      {reservation.status === 'reserved' && !readOnly && (
        <form
          action={markReservationNoShowAction}
          onSubmit={(e) => {
            if (!window.confirm(`Mark ${reservation.guestName} as No-Show and release Room ${reservation.roomNumber}?`)) {
              e.preventDefault();
            }
          }}
        >
          <input type="hidden" name="id" value={reservation.id} />
          <button
            type="submit"
            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 transition-colors"
            title="Mark as No-Show and release room for walk-ins"
          >
            No-Show
          </button>
        </form>
      )}
    </div>
  );
}

function ActionButton({ action, ariaLabel, children }: { action: string; ariaLabel?: string; children: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={ariaLabel}
      aria-busy={pending}
      className={
        action === 'cancel'
          ? 'inline-flex min-h-9 items-center justify-center rounded-lg border border-danger/20 px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger/5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500'
          : btnGhostCls
      }
    >
      {pending ? 'Saving…' : children}
    </button>
  );
}

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}
