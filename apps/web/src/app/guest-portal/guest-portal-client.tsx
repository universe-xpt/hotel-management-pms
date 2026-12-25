'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

export interface PortalMenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  isVeg: boolean;
  description: string;
}

export interface PortalQuickRequest {
  id?: string;
  code?: string;
  icon: string;
  label: string;
  description?: string | null;
}

export interface LivePortalData {
  tenantSlug: string;
  hotelName: string;
  tagline?: string | null;
  currency?: string;
  defaultCheckInTime?: string;
  defaultCheckOutTime?: string;
  roomNumber: string;
  hasActiveStay: boolean;
  guestName: string | null;
  conciergeSettings?: {
    wifiSsid?: string;
    wifiPassword?: string;
    receptionPhone?: string;
    receptionWhatsapp?: string;
    breakfastTiming?: string;
    poolTiming?: string;
    gymTiming?: string;
    googleReviewUrl?: string;
  } | null;
  menuItems?: PortalMenuItem[];
  quickRequests?: PortalQuickRequest[];
}

export interface GuestPortalClientProps {
  initialRoom?: string;
  initialSettings?: {
    wifiSsid?: string;
    wifiPassword?: string;
    receptionPhone?: string;
    receptionWhatsapp?: string;
    breakfastTiming?: string;
    poolTiming?: string;
    gymTiming?: string;
    googleReviewUrl?: string;
  } | null;
  livePortalData?: LivePortalData | null;
}

export function GuestPortalClient({
  initialRoom = '204',
  initialSettings,
  livePortalData,
}: GuestPortalClientProps) {
  const router = useRouter();
  const [roomNumber, setRoomNumber] = useState(livePortalData?.roomNumber || initialRoom || '204');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [activeTab, setActiveTab] = useState<'requests' | 'dining' | 'hotel-info'>('requests');
  const [activeToast, setActiveToast] = useState<string | null>(null);
  const [orderPlacedTicket, setOrderPlacedTicket] = useState<string | null>(null);
  const [copiedWifi, setCopiedWifi] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const mergedSettings = initialSettings || livePortalData?.conciergeSettings || null;
  const hotelName = livePortalData?.hotelName || 'Hotel Guest Portal';
  const hotelTagline = livePortalData?.tagline || 'In-Room Smart Guest Concierge';
  const guestName = livePortalData?.guestName || 'Valued Guest';
  const hasActiveStay = Boolean(livePortalData?.hasActiveStay);
  const tenantSlug = livePortalData?.tenantSlug || '';

  const initials = hotelName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'HP';

  const wifiSsid = mergedSettings?.wifiSsid || `${hotelName.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)}_Guest`;
  const wifiPassword = mergedSettings?.wifiPassword || 'Ask Front Desk';
  const receptionPhone = mergedSettings?.receptionPhone || '';
  const receptionWhatsapp = mergedSettings?.receptionWhatsapp || receptionPhone || '';
  const breakfastTiming = mergedSettings?.breakfastTiming || '7:30 AM - 10:30 AM';
  const poolTiming = mergedSettings?.poolTiming || '6:00 AM - 8:00 PM';
  const gymTiming = mergedSettings?.gymTiming || '24 Hours (Keycard Access)';
  const checkInTimeLabel = livePortalData?.defaultCheckInTime || '12:00';
  const checkOutTimeLabel = livePortalData?.defaultCheckOutTime || '11:00';
  const googleReviewUrl = mergedSettings?.googleReviewUrl || 'https://maps.google.com';

  const menuItems = useMemo(() => livePortalData?.menuItems ?? [], [livePortalData?.menuItems]);
  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(menuItems.map((m) => m.category)))],
    [menuItems],
  );
  const filteredMenu = useMemo(
    () => (selectedCategory === 'ALL' ? menuItems : menuItems.filter((m) => m.category === selectedCategory)),
    [menuItems, selectedCategory],
  );

  const quickRequests: PortalQuickRequest[] = useMemo(() => {
    if (livePortalData?.quickRequests && livePortalData.quickRequests.length > 0) {
      return livePortalData.quickRequests;
    }
    return [
      { id: 'towels', icon: '🧹', label: 'Clean Room & Fresh Towels', description: 'Housekeeping turnaround' },
      { id: 'water', icon: '💧', label: '2x Mineral Water Bottles', description: 'Delivered to your room' },
      { id: 'iron', icon: '👔', label: 'Iron & Ironing Board', description: 'Sent from housekeeping' },
      { id: 'bellboy', icon: '🧳', label: 'Bellboy Luggage Assistance', description: 'Luggage pickup / porter' },
      { id: 'wakeup', icon: '⏰', label: 'Morning Wake-Up Call', description: 'Front desk wake-up call' },
    ];
  }, [livePortalData?.quickRequests]);

  const showToast = (msg: string) => {
    setActiveToast(msg);
    setTimeout(() => setActiveToast(null), 4000);
  };

  const handleRoomReload = (nextRoom: string) => {
    const trimmed = nextRoom.trim();
    if (!trimmed) return;
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    params.set('room', trimmed);
    if (tenantSlug) params.set('tenant', tenantSlug);
    router.replace(`/guest-portal?${params.toString()}`);
  };

  const handleCopyWifi = () => {
    navigator.clipboard?.writeText(wifiPassword);
    setCopiedWifi(true);
    setTimeout(() => setCopiedWifi(false), 2500);
    showToast('Wi-Fi password copied to clipboard!');
  };

  const handleServiceRequest = async (req: PortalQuickRequest) => {
    if (!tenantSlug) {
      showToast(`Preview mode: "${req.label}" requires a live property QR code.`);
      return;
    }
    setBusyAction(true);
    try {
      const res = await fetch('/api/guest/concierge-request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tenantSlug,
          roomNumber,
          requestTitle: req.label,
          category: req.description || 'housekeeping',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showToast(data?.message || 'Unable to send request right now. Please contact reception.');
      } else {
        showToast(`🛎️ Sent! "${req.label}" for Room ${roomNumber} is now live on the Housekeeping Board.`);
      }
    } catch {
      showToast('Network error while sending request.');
    } finally {
      setBusyAction(false);
    }
  };

  const updateCart = (itemId: string, delta: number) => {
    setCart((prev) => {
      const current = prev[itemId] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const cartTotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const item = menuItems.find((m) => m.id === id);
    return sum + (item ? item.price * qty : 0);
  }, 0);

  const totalItemsCount = Object.values(cart).reduce((a, b) => a + b, 0);

  const handlePlaceOrder = async () => {
    if (!tenantSlug || totalItemsCount === 0) return;
    setBusyAction(true);
    try {
      const items = Object.entries(cart).map(([menuItemId, quantity]) => ({
        menuItemId,
        quantity,
      }));
      const res = await fetch('/api/guest/room-service/order', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tenantSlug,
          roomNumber,
          items,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.message || 'Only currently checked-in rooms can post Room Service orders.');
      } else {
        const ticket = data?.kotNumber || `RS-${roomNumber}`;
        setOrderPlacedTicket(ticket);
        setCart({});
        showToast(`🍽️ Order ${ticket} sent directly to the Kitchen KOT screen!`);
      }
    } catch {
      showToast('Failed to send room service order.');
    } finally {
      setBusyAction(false);
    }
  };

  const cleanWa = receptionWhatsapp.replace(/\D/g, '');
  const whatsappUrl = cleanWa
    ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(
        `Hello ${hotelName} Front Desk, I am in Room ${roomNumber}${hasActiveStay ? ` (${guestName})` : ''}. I need assistance with: `,
      )}`
    : undefined;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center p-3 sm:p-6 font-sans">
      {activeToast && (
        <div className="fixed top-4 z-50 max-w-sm rounded-2xl bg-teal-500 text-slate-950 px-4 py-3 text-xs font-bold shadow-2xl animate-in slide-in-from-top duration-200">
          {activeToast}
        </div>
      )}

      <div className="w-full max-w-md space-y-4 pb-20">
        {/* Brand & Property Card */}
        <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-400 text-slate-950 font-black text-sm">
                {initials}
              </span>
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-white tracking-wide uppercase truncate">{hotelName}</h1>
                <p className="text-[10px] text-teal-400 font-semibold truncate">{hotelTagline}</p>
              </div>
            </div>

            <form
              data-skip-validation="true"
              onSubmit={(e) => {
                e.preventDefault();
                handleRoomReload(roomNumber);
              }}
              className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-mono font-bold text-white border border-white/15 shrink-0"
              title="Enter your room number and press Enter to refresh guest stay info"
            >
              <span>Room</span>
              <input
                type="text"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                onBlur={() => {
                  if (roomNumber !== (livePortalData?.roomNumber || initialRoom)) {
                    handleRoomReload(roomNumber);
                  }
                }}
                className="w-10 bg-transparent text-center font-black text-teal-300 focus:outline-none"
              />
            </form>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
            <div>
              <p className="text-slate-400 text-[11px]">
                {hasActiveStay ? 'Welcome back,' : 'Room Portal Status'}
              </p>
              <p className="font-bold text-white text-sm">{guestName}</p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                hasActiveStay
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-200 border-amber-500/30'
              }`}
            >
              {hasActiveStay ? 'Checked-In' : 'Preview Mode'}
            </span>
          </div>
        </div>

        {/* In-Room Wi-Fi Card */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 backdrop-blur-sm flex items-center justify-between shadow-lg">
          <div className="space-y-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">📶 Room High-Speed Wi-Fi</span>
            <p className="text-xs font-bold text-white">Network: {wifiSsid}</p>
            <p className="text-[11px] font-mono text-teal-300">Password: {wifiPassword}</p>
          </div>
          <button
            type="button"
            onClick={handleCopyWifi}
            className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-bold text-white transition active:scale-95 cursor-pointer"
          >
            {copiedWifi ? '✓ Copied' : '📋 Copy Wi-Fi'}
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900 p-1 border border-white/10 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`rounded-xl py-2 transition cursor-pointer ${
              activeTab === 'requests' ? 'bg-teal-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            🛎️ Quick Requests
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dining')}
            className={`rounded-xl py-2 transition cursor-pointer ${
              activeTab === 'dining' ? 'bg-teal-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            🍽️ Room Dining
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('hotel-info')}
            className={`rounded-xl py-2 transition cursor-pointer ${
              activeTab === 'hotel-info' ? 'bg-teal-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            ℹ️ Hotel Guide
          </button>
        </div>

        {/* TAB 1: 1-Tap Quick Requests */}
        {activeTab === 'requests' && (
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
              Tap to Notify Housekeeping &amp; Front Desk (Room {roomNumber})
            </h2>
            <div className="space-y-2">
              {quickRequests.map((req, idx) => (
                <button
                  key={req.id || req.code || idx}
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleServiceRequest(req)}
                  className="w-full flex items-center justify-between rounded-2xl border border-white/10 bg-slate-900/90 p-3.5 hover:bg-slate-800/80 transition active:scale-[0.99] text-left cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-xl shrink-0">
                      {req.icon || '🛎️'}
                    </span>
                    <div>
                      <p className="text-xs font-bold text-white">{req.label}</p>
                      {req.description && (
                        <p className="text-[11px] text-slate-400">{req.description}</p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-teal-400">Request ›</span>
                </button>
              ))}
            </div>

            {whatsappUrl && (
              <div className="mt-4 pt-2">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-primary hover:opacity-90 text-primary-foreground py-3 text-xs font-bold shadow-lg transition active:scale-[0.99] cursor-pointer"
                >
                  <span>💬 Chat with Front Desk on WhatsApp</span>
                </a>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Live In-Room Dining Menu */}
        {activeTab === 'dining' && (
          <div className="space-y-3">
            {orderPlacedTicket && (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-emerald-200 text-xs">
                <p className="font-bold text-sm">✅ Kitchen Order Sent: {orderPlacedTicket}</p>
                <p className="mt-1 text-[11px] text-emerald-300/80">
                  Our kitchen is preparing your food for Room {roomNumber}. Charges are posted to your room folio.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Live In-Room Dining ({filteredMenu.length})
              </h2>
              <span className="text-[10px] text-teal-400 font-semibold">Live Kitchen Sync</span>
            </div>

            {categories.length > 1 && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-teal-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-white/10 hover:bg-slate-800'
                    }`}
                  >
                    {cat === 'ALL' ? 'All Items' : cat}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {filteredMenu.map((item) => {
                const qty = cart[item.id] || 0;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-900/90 p-3.5"
                  >
                    <div className="flex-1 pr-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            item.isVeg
                              ? 'bg-emerald-900/60 text-emerald-400 border border-emerald-600/40'
                              : 'bg-rose-900/60 text-rose-400 border border-rose-600/40'
                          }`}
                        >
                          {item.isVeg ? '🟢 VEG' : '🔴 NON-VEG'}
                        </span>
                        <h3 className="text-xs font-bold text-white">{item.name}</h3>
                      </div>
                      {item.description && (
                        <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">{item.description}</p>
                      )}
                      <p className="mt-1 font-mono text-xs font-bold text-teal-300">₹{item.price}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {qty > 0 ? (
                        <div className="flex items-center gap-2 rounded-xl bg-teal-500 text-slate-950 px-2 py-1 font-bold text-xs">
                          <button
                            type="button"
                            onClick={() => updateCart(item.id, -1)}
                            className="px-1 text-sm active:scale-90 cursor-pointer"
                          >
                            -
                          </button>
                          <span>{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCart(item.id, 1)}
                            className="px-1 text-sm active:scale-90 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateCart(item.id, 1)}
                          className="rounded-xl border border-teal-500/60 bg-teal-500/10 hover:bg-teal-500 hover:text-slate-950 text-teal-300 px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                        >
                          + Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredMenu.length === 0 && (
                <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                  No menu items are currently available for Room Service. Contact Front Desk for special requests.
                </div>
              )}
            </div>

            {totalItemsCount > 0 && (
              <div className="sticky bottom-4 z-40 rounded-2xl bg-teal-500 text-slate-950 p-3.5 shadow-2xl flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider">{totalItemsCount} Items Selected</p>
                  <p className="text-sm font-black font-mono">Total: ₹{cartTotal.toFixed(2)}</p>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handlePlaceOrder()}
                  className="rounded-xl bg-slate-950 text-white px-4 py-2 text-xs font-bold hover:bg-slate-900 transition active:scale-95 shadow-md cursor-pointer disabled:opacity-60"
                >
                  {busyAction ? 'Sending…' : `Order to Room ${roomNumber} ›`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Hotel Guide */}
        {activeTab === 'hotel-info' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-slate-900/90 p-4 space-y-3 text-xs">
              <h3 className="font-bold text-white uppercase tracking-wider text-[11px]">🏨 {hotelName} Hours &amp; Timings</h3>
              <div className="space-y-2 text-slate-300">
                <div className="flex justify-between border-b border-white/5 pb-1.5">
                  <span>🕒 Standard Check-In / Check-Out:</span>
                  <span className="font-semibold text-white">{checkInTimeLabel} / {checkOutTimeLabel}</span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1.5">
                  <span>🍳 Breakfast Buffet:</span>
                  <span className="font-semibold text-white">{breakfastTiming}</span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1.5">
                  <span>🏊 Swimming Pool:</span>
                  <span className="font-semibold text-white">{poolTiming}</span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1.5">
                  <span>🏋️ Fitness Center (Gym):</span>
                  <span className="font-semibold text-white">{gymTiming}</span>
                </div>
                <div className="flex justify-between">
                  <span>🛎️ Reception Helpline:</span>
                  <span className="font-semibold text-teal-400">{receptionPhone || 'Dial 9 from Room Phone'}</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-950/30 via-slate-900 to-slate-900 p-4 text-center space-y-2">
              <span className="text-2xl">⭐</span>
              <h3 className="font-bold text-white text-sm">Loving your stay at {hotelName}?</h3>
              <p className="text-[11px] text-slate-400">
                Take 30 seconds to share your feedback and help our team serve you even better.
              </p>
              <div className="flex justify-center gap-2 py-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => {
                      setRating(star);
                      showToast(`Thank you for rating ${star} stars!`);
                    }}
                    className={`text-2xl transition hover:scale-125 cursor-pointer ${
                      (rating || 5) >= star ? 'text-amber-400' : 'text-slate-600'
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block mt-2 rounded-xl bg-primary text-primary-foreground px-4 py-2 text-xs font-bold shadow-md hover:opacity-90 transition"
              >
                Post Review on Google Maps ›
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
