'use client';

import { useEffect, useState, useTransition } from 'react';
import { ROLE_LABELS, ROLES, type Role } from '@erp/shared';
import { CustomDropdown } from '@/components/dropdown';
import { MultiRolePicker } from '@/components/multi-role-picker';
import {
  createStaff,
  updateStaffAction,
  toggleStaffStatus,
  removeStaff,
  approveStaffRequestAction,
  rejectStaffRequestAction,
  type ActionState,
} from './actions';

interface StaffAccessRequest {
  id: string;
  email: string;
  fullName: string;
  requestedNote?: string | null;
  createdAt: string;
}

interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: Role | string;
  roles?: string[];
  department: string;
  shift: string;
  isActive: boolean;
  assignedAt: string;
  invitedByName?: string;
}

interface StaffData {
  staff: StaffUser[];
  pendingRequests?: StaffAccessRequest[];
  hierarchy: {
    owners: StaffUser[];
    managers: StaffUser[];
    accountants?: StaffUser[];
    nightAuditors?: StaffUser[];
    frontdesk: StaffUser[];
    fbCaptains?: StaffUser[];
    kitchen?: StaffUser[];
    storekeepers?: StaffUser[];
    banquetSales?: StaffUser[];
    housekeeping: StaffUser[];
    maintenance?: StaffUser[];
  };
  callerRole: string;
  allowedRoles: string[];
  summary: {
    total: number;
    active: number;
    inactive: number;
    pendingRequests?: number;
  };
}

export function StaffView({
  initialData,
  lookups = [],
}: {
  initialData: StaffData;
  lookups?: {
    id: string;
    kind: string;
    code: string;
    label: string;
    icon?: string;
    description?: string | null;
    isActive?: boolean;
  }[];
}) {
  const departmentOptions = (() => {
    const db = lookups.filter((l) => l.kind === 'department' && l.isActive !== false);
    if (db.length > 0) return db.map((d) => ({ value: d.label, label: `${d.icon || '🏢'} ${d.label}` }));
    return [
      { value: 'Front Office', label: '🛎️ Front Office' },
      { value: 'Housekeeping', label: '🧹 Housekeeping' },
      { value: 'F&B Service', label: '🍽️ F&B Service' },
      { value: 'Kitchen / Culinary', label: '🍳 Kitchen / Culinary' },
      { value: 'Accounts & Finance', label: '📊 Accounts & Finance' },
      { value: 'Maintenance & Engineering', label: '🔧 Maintenance & Engineering' },
      { value: 'Management', label: '👔 Management' },
    ];
  })();

  const shiftOptions = (() => {
    const db = lookups.filter((l) => l.kind === 'shift' && l.isActive !== false);
    if (db.length > 0) return db.map((s) => ({ value: s.label, label: `${s.icon || '⏰'} ${s.label}` }));
    return [
      { value: 'Morning Shift (07:00 - 15:00)', label: '🌅 Morning Shift (07:00 - 15:00)' },
      { value: 'Evening Shift (15:00 - 23:00)', label: '🌆 Evening Shift (15:00 - 23:00)' },
      { value: 'Night Shift (23:00 - 07:00)', label: '🌙 Night Shift (23:00 - 07:00)' },
      { value: 'General Shift (10:00 - 19:00)', label: '☀️ General Shift (10:00 - 19:00)' },
    ];
  })();
  const [data, setData] = useState(initialData);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'hierarchy' | 'shifts'>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [pending, startTransition] = useTransition();
  const [formState, setFormState] = useState<ActionState>(null);
  const [editingStaff, setEditingStaff] = useState<{
    id: string;
    fullName: string;
    role: string;
    roles: string[];
    department: string;
    shift: string;
  } | null>(null);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [reqSelections, setReqSelections] = useState<Record<string, { role: string; roles: string[]; department: string; shift: string }>>({});
  const [reqMessage, setReqMessage] = useState<{ ok?: string; error?: string } | null>(null);

  const canManageStaffRow = (targetRolesInput: string | string[]) => {
    const targetList = Array.isArray(targetRolesInput) ? targetRolesInput : [targetRolesInput];
    if (targetList.includes('owner')) return false;
    if (data.callerRole === 'owner') return true;
    if (data.callerRole === 'manager') {
      return !targetList.some((r) => ['owner', 'manager', 'accountant'].includes(r));
    }
    return false;
  };

  const getReqSelection = (reqId: string) => {
    const defaultRole = data.allowedRoles.includes('frontdesk')
      ? 'frontdesk'
      : data.allowedRoles[0] || 'frontdesk';
    return (
      reqSelections[reqId] || {
        role: defaultRole,
        roles: [defaultRole],
        department: departmentOptions[0]?.value || 'Front Office',
        shift: shiftOptions[0]?.value || 'General Shift (10:00 - 19:00)',
      }
    );
  };

  const handleApproveRequest = (reqId: string) => {
    const sel = getReqSelection(reqId);
    setReqMessage(null);
    startTransition(async () => {
      const res = await approveStaffRequestAction(reqId, {
        role: sel.roles[0] || sel.role,
        roles: sel.roles,
        department: sel.department,
        shift: sel.shift,
      });
      if (res.ok) {
        setReqMessage({ ok: res.message });
        setData((prev) => ({
          ...prev,
          pendingRequests: (prev.pendingRequests || []).filter((r) => r.id !== reqId),
        }));
        window.location.reload();
      } else {
        setReqMessage({ error: res.error });
      }
    });
  };

  const handleRejectRequest = (reqId: string) => {
    setReqMessage(null);
    startTransition(async () => {
      const res = await rejectStaffRequestAction(reqId);
      if (res.ok) {
        setReqMessage({ ok: res.message });
        setData((prev) => ({
          ...prev,
          pendingRequests: (prev.pendingRequests || []).filter((r) => r.id !== reqId),
        }));
      } else {
        setReqMessage({ error: res.error });
      }
    });
  };

  const handleSaveEditStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setEditErr(null);
    startTransition(async () => {
      const res = await updateStaffAction(editingStaff.id, {
        fullName: editingStaff.fullName,
        role: editingStaff.roles[0] || editingStaff.role,
        roles: editingStaff.roles,
        department: editingStaff.department,
        shift: editingStaff.shift,
      });
      if (!res.ok) {
        setEditErr(res.error || 'Failed to update staff member.');
        return;
      }
      setData((prev) => ({
        ...prev,
        staff: prev.staff.map((m) =>
          m.id === editingStaff.id
            ? {
                ...m,
                fullName: editingStaff.fullName,
                role: (editingStaff.roles[0] || editingStaff.role) as StaffUser['role'],
                roles: editingStaff.roles,
                department: editingStaff.department,
                shift: editingStaff.shift,
              }
            : m,
        ),
      }));
      setEditingStaff(null);
    });
  };

  useEffect(() => {
    if (!isAddOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAddOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAddOpen]);

  const filteredStaff = data.staff.filter((s) => {
    const sRoles = s.roles && s.roles.length > 0 ? s.roles : [String(s.role)];
    const matchesRole = roleFilter === 'all' || sRoles.includes(roleFilter);
    const matchesSearch =
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      s.department.toLowerCase().includes(search.toLowerCase());
    return matchesRole && matchesSearch;
  });

  const roleBadge = (role: string) => {
    const label = ROLE_LABELS[role as Role] || role;
    switch (role) {
      case 'owner':
        return { label, bg: 'bg-purple-100 text-purple-900 border-purple-300' };
      case 'manager':
        return { label, bg: 'bg-blue-100 text-blue-900 border-blue-300' };
      case 'accountant':
        return { label, bg: 'bg-emerald-100 text-emerald-900 border-emerald-300' };
      case 'night_auditor':
        return { label, bg: 'bg-indigo-100 text-indigo-900 border-indigo-300' };
      case 'frontdesk':
        return { label, bg: 'bg-teal-100 text-teal-900 border-teal-300' };
      case 'fb_captain':
        return { label, bg: 'bg-orange-100 text-orange-900 border-orange-300' };
      case 'kitchen':
        return { label, bg: 'bg-rose-100 text-rose-900 border-rose-300' };
      case 'storekeeper':
        return { label, bg: 'bg-cyan-100 text-cyan-900 border-cyan-300' };
      case 'banquet_sales':
        return { label, bg: 'bg-pink-100 text-pink-900 border-pink-300' };
      case 'housekeeping':
        return { label, bg: 'bg-amber-100 text-amber-900 border-amber-300' };
      case 'maintenance':
        return { label, bg: 'bg-slate-200 text-slate-900 border-slate-300' };
      default:
        return { label, bg: 'bg-slate-100 text-slate-900 border-slate-300' };
    }
  };

  const handleToggleStatus = (userId: string) => {
    if (!confirm('Are you sure you want to change this staff member account status?')) return;
    startTransition(async () => {
      const res = await toggleStaffStatus(userId);
      if (res?.success) {
        setData((prev) => ({
          ...prev,
          staff: prev.staff.map((s) => (s.id === userId ? { ...s, isActive: !s.isActive } : s)),
        }));
      } else if (res?.error) {
        alert(res.error);
      }
    });
  };

  const handleRemoveStaff = (userId: string, name: string) => {
    if (!confirm(`Are you sure you want to remove ${name} from this hotel?`)) return;
    startTransition(async () => {
      const res = await removeStaff(userId);
      if (res?.success) {
        setData((prev) => ({
          ...prev,
          staff: prev.staff.filter((s) => s.id !== userId),
        }));
      } else if (res?.error) {
        alert(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Metrics */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-wider text-slate-700 shadow-2xs">
              Staff &amp; Enterprise Hierarchy
            </span>
            <span className="text-xs font-medium text-slate-500">
              Delegation &amp; Access Control
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
            Hotel Staff &amp; Delegation Roster
          </h1>
          <p className="mt-1 text-sm text-slate-500 font-normal">
            Enterprise chain multi-tier role delegation: Super Admin ➔ Property Owner ➔ General Manager ➔ Front Desk &amp; Housekeeping.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormState(null);
            setIsAddOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 transition-colors shrink-0"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
          </svg>
          <span>+ Add Staff Member</span>
        </button>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Total Hotel Staff</p>
          <p className="mt-1 sm:mt-2 text-xl sm:text-3xl font-black text-foreground tabular-nums tracking-tight truncate">{data.summary.total}</p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-medium truncate">{data.summary.active} active accounts</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Owners &amp; GMs</p>
          <p className="mt-1 sm:mt-2 text-xl sm:text-3xl font-black text-foreground tabular-nums tracking-tight truncate">
            {data.hierarchy.owners.length + data.hierarchy.managers.length}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-medium truncate">Executive leadership</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Front Desk</p>
          <p className="mt-1 sm:mt-2 text-xl sm:text-3xl font-black text-foreground tabular-nums tracking-tight truncate">{data.hierarchy.frontdesk.length}</p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-medium truncate">Check-in &amp; Billing</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Housekeeping</p>
          <p className="mt-1 sm:mt-2 text-xl sm:text-3xl font-black text-foreground tabular-nums tracking-tight truncate">{data.hierarchy.housekeeping.length}</p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-medium truncate">Turnover &amp; repairs</p>
        </div>
      </div>

      {/* Role Delegation Governance Banner */}
      <div className="rounded-2xl border border-border bg-muted/50 p-4 sm:p-5 text-xs text-muted-foreground shadow-2xs">
        <div className="flex items-start gap-3">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            i
          </span>
          <div className="space-y-1">
            <h4 className="font-bold text-foreground">
              Enterprise Delegation Rules Enforced ({data.callerRole === 'owner' ? 'Logged in as Property Owner' : 'Logged in as General Manager'})
            </h4>
            <p className="text-muted-foreground leading-relaxed font-normal">
              • <strong>Property Owners</strong> have full authority to appoint General Managers (GM), Accountants, and all 11 hospitality department roles.<br />
              • <strong>General Managers (GM)</strong> can provision and approve all operational department roles (Night Auditor, Front Desk, F&amp;B Captain, Kitchen, Storekeeper, Banquets &amp; Sales, Housekeeping, Maintenance). GMs cannot appoint, edit, or suspend Owners, Accountants, or Managers.<br />
              • <strong>Google 1-Click Staff Requests:</strong> Any staff member who signs in via Google 1-Click Login and selects your hotel can send an access request below for you to assign their role.
            </p>
          </div>
        </div>
      </div>

      {/* Pending Google 1-Click Staff Access Requests */}
      {((data.pendingRequests && data.pendingRequests.length > 0) || reqMessage) && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <span>📩 Pending Staff Access Requests ({data.pendingRequests?.length || 0})</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Staff who verified via Google 1-Click Login and requested to join this hotel. Assign a role within your hierarchy and approve.
              </p>
            </div>
          </div>

          {reqMessage?.ok && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
              {reqMessage.ok}
            </div>
          )}
          {reqMessage?.error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900">
              {reqMessage.error}
            </div>
          )}

          {(data.pendingRequests || []).length > 0 && (
            <div className="space-y-3">
              {(data.pendingRequests || []).map((req) => {
                const sel = getReqSelection(req.id);
                return (
                  <div key={req.id} className="rounded-xl border border-border bg-card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-foreground">{req.fullName}</div>
                      <div className="text-xs font-mono text-muted-foreground">{req.email}</div>
                      {req.requestedNote && (
                        <div className="text-[11px] text-foreground/80 mt-1">Note: {req.requestedNote}</div>
                      )}
                    </div>
                    <div className="flex flex-col gap-3 flex-1">
                      <MultiRolePicker
                        allowedRoles={data.allowedRoles}
                        value={sel.roles}
                        onChange={(nextRoles) =>
                          setReqSelections((prev) => ({
                            ...prev,
                            [req.id]: { ...sel, role: nextRoles[0], roles: nextRoles },
                          }))
                        }
                        roleInputName=""
                        rolesJsonInputName=""
                        label="Assign Roles (1 or Multiple)"
                        compact
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="w-44">
                          <CustomDropdown
                            size="sm"
                            value={sel.department}
                            onChange={(v) => setReqSelections((prev) => ({ ...prev, [req.id]: { ...sel, department: v } }))}
                            options={departmentOptions}
                            aria-label="Assign department"
                          />
                        </div>
                        <div className="w-48">
                          <CustomDropdown
                            size="sm"
                            value={sel.shift}
                            onChange={(v) => setReqSelections((prev) => ({ ...prev, [req.id]: { ...sel, shift: v } }))}
                            options={shiftOptions}
                            aria-label="Assign shift"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleApproveRequest(req.id)}
                        className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Approve &amp; Add
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleRejectRequest(req.id)}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Reject
                      </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tabs & Search Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-border pb-3">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 sm:pb-0" role="tablist" aria-label="Staff roster sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            onClick={() => setActiveTab('all')}
            className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'all'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            All Staff ({data.staff.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'hierarchy'}
            onClick={() => setActiveTab('hierarchy')}
            className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'hierarchy'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            Organizational Tree
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shifts'}
            onClick={() => setActiveTab('shifts')}
            className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'shifts'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            Shift Schedule
          </button>
        </div>

        {activeTab === 'all' && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
            <input
              type="text"
              placeholder="Search staff, email, dept..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 flex-1 sm:w-52 rounded-xl border border-border bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            <div className="w-full sm:w-44">
              <CustomDropdown
                value={roleFilter}
                onChange={(val) => setRoleFilter(val)}
                size="sm"
                options={[
                  { value: 'all', label: 'All Roles' },
                  ...ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
                ]}
                aria-label="Filter staff by role"
              />
            </div>
          </div>
        )}
      </div>

      {/* Tab 1: All Staff Table / Mobile Cards */}
      {activeTab === 'all' && (
        <div className="overflow-hidden rounded-2xl sm:rounded-3xl border border-border bg-card shadow-sm">
          {/* Mobile Cards View */}
          <div className="divide-y divide-border md:hidden">
            {filteredStaff.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground font-medium">
                No staff members match the selected filter.
              </div>
            ) : (
              filteredStaff.map((s) => {
                const badge = roleBadge(s.role);
                return (
                  <div key={s.id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-foreground truncate">{s.fullName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{s.email}</p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          s.isActive
                            ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {s.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(s.roles && s.roles.length > 0 ? s.roles : [String(s.role)]).map((r) => {
                        const rBadge = roleBadge(r);
                        return (
                          <span key={r} className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-bold ${rBadge.bg}`}>
                            {rBadge.label}
                          </span>
                        );
                      })}
                      <span className="text-[11px] text-muted-foreground">{s.department} · {s.shift}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      {canManageStaffRow(s.roles ?? [String(s.role)]) ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditErr(null);
                              const currentRoles = s.roles && s.roles.length > 0 ? s.roles : [String(s.role)];
                              setEditingStaff({
                                id: s.id,
                                fullName: s.fullName,
                                role: currentRoles[0],
                                roles: currentRoles,
                                department: s.department,
                                shift: s.shift,
                              });
                            }}
                            className="min-h-[34px] rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted transition-colors cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(s.id)}
                            disabled={pending}
                            className="flex-1 min-h-[34px] rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted transition-colors"
                          >
                            {s.isActive ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStaff(s.id, s.fullName)}
                            disabled={pending}
                            className="flex-1 min-h-[34px] rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition-colors"
                          >
                            Remove
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-semibold text-muted-foreground">Owner-managed tier</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[750px] text-left">
            <thead className="border-b border-border bg-muted/60 font-black uppercase tracking-wider text-xs text-foreground">
              <tr>
                <th className="px-5 py-4">Staff Member</th>
                <th className="px-5 py-4">Role &amp; Hierarchy</th>
                <th className="px-5 py-4">Department</th>
                <th className="px-5 py-4">Assigned Shift</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm sm:text-[15px]">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 font-medium">
                    No staff members match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredStaff.map((s) => {
                  const badge = roleBadge(s.role);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-black text-slate-950">{s.fullName}</div>
                        <div className="text-xs sm:text-[13px] text-slate-600 font-medium mt-0.5">{s.email}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          {(s.roles && s.roles.length > 0 ? s.roles : [String(s.role)]).map((r) => {
                            const rBadge = roleBadge(r);
                            return (
                              <span
                                key={r}
                                className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-black ${rBadge.bg}`}
                              >
                                {rBadge.label}
                              </span>
                            );
                          })}
                        </div>
                        {s.invitedByName && (
                          <div className="mt-1 text-xs text-slate-500 font-semibold">
                            Invited by {s.invitedByName}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 font-bold text-slate-900">{s.department}</td>
                      <td className="px-5 py-4 text-slate-700 font-semibold capitalize">{s.shift}</td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${
                            s.isActive
                              ? 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                              : 'bg-rose-100 text-rose-950 border border-rose-300'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              s.isActive ? 'bg-emerald-600' : 'bg-rose-600'
                            }`}
                          />
                          {s.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right space-x-2 whitespace-nowrap">
                        {canManageStaffRow(s.roles ?? [String(s.role)]) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditErr(null);
                                const currentRoles = s.roles && s.roles.length > 0 ? s.roles : [String(s.role)];
                                setEditingStaff({
                                  id: s.id,
                                  fullName: s.fullName,
                                  role: currentRoles[0],
                                  roles: currentRoles,
                                  department: s.department,
                                  shift: s.shift,
                                });
                              }}
                              disabled={pending}
                              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 transition-colors shadow-2xs cursor-pointer"
                            >
                              ✏️ Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(s.id)}
                              disabled={pending}
                              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 transition-colors shadow-2xs"
                            >
                              {s.isActive ? 'Suspend' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStaff(s.id, s.fullName)}
                              disabled={pending}
                              className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 transition-colors shadow-2xs"
                            >
                              Remove
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400">Owner-managed</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Tab 2: Organizational Hierarchy Tree */}
      {activeTab === 'hierarchy' && (
        <div className="space-y-6">
          {/* Level 1: Property Owners */}
          <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-purple-200 pb-3">
              <div>
                <span className="rounded bg-purple-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-purple-900">
                  Level 1 · Board & Asset Ownership
                </span>
                <h3 className="mt-1 font-display text-base font-bold text-purple-950">
                  Property Owners & Managing Directors
                </h3>
              </div>
              <span className="text-xs font-bold text-purple-800">
                {data.hierarchy.owners.length} Assigned
              </span>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.hierarchy.owners.map((u) => (
                <div key={u.id} className="rounded-xl border border-purple-200 bg-white p-3 shadow-xs">
                  <div className="font-bold text-slate-950">{u.fullName}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-purple-700">
                    Full Chain & Hotel Ownership Authority
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Level 2: General Managers */}
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-blue-200 pb-3">
              <div>
                <span className="rounded bg-blue-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-blue-900">
                  Level 2 · Executive Operations
                </span>
                <h3 className="mt-1 font-display text-base font-bold text-blue-950">
                  General Managers (GM) & Operations Heads
                </h3>
              </div>
              <span className="text-xs font-bold text-blue-800">
                {data.hierarchy.managers.length} Assigned
              </span>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.hierarchy.managers.map((u) => (
                <div key={u.id} className="rounded-xl border border-blue-200 bg-white p-3 shadow-xs">
                  <div className="font-bold text-slate-950">{u.fullName}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                    Directs Daily Hotel Operations & Recruits Frontline
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Level 3: Front Desk & Housekeeping */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-5 shadow-xs">
              <div className="border-b border-teal-200 pb-3">
                <span className="rounded bg-teal-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-teal-900">
                  Level 3A · Front Office & Cashiering
                </span>
                <h3 className="mt-1 font-display text-base font-bold text-teal-950">
                  Front Desk Agents & Night Auditors
                </h3>
              </div>
              <div className="mt-4 space-y-2.5">
                {data.hierarchy.frontdesk.map((u) => (
                  <div key={u.id} className="rounded-xl border border-teal-200 bg-white p-3 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-950">{u.fullName}</div>
                      <span className="text-[10px] font-bold text-teal-700">{u.shift}</span>
                    </div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-xs">
              <div className="border-b border-amber-200 pb-3">
                <span className="rounded bg-amber-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-900">
                  Level 3B · Housekeeping & Facility
                </span>
                <h3 className="mt-1 font-display text-base font-bold text-amber-950">
                  Housekeeping Supervisors & Attendants
                </h3>
              </div>
              <div className="mt-4 space-y-2.5">
                {data.hierarchy.housekeeping.map((u) => (
                  <div key={u.id} className="rounded-xl border border-amber-200 bg-white p-3 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-950">{u.fullName}</div>
                      <span className="text-[10px] font-bold text-amber-700">{u.shift}</span>
                    </div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Shift Schedule */}
      {activeTab === 'shifts' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-slate-900">Morning Shift (07:00 - 15:30)</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                Peak Check-Out
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {data.staff
                .filter((s) => s.shift.toLowerCase().includes('morning'))
                .map((s) => (
                  <div key={s.id} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="font-bold text-slate-950">{s.fullName}</p>
                    <p className="text-[11px] text-slate-500">{s.department}</p>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-slate-900">Evening Shift (15:00 - 23:30)</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                Peak Check-In
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {data.staff
                .filter((s) => s.shift.toLowerCase().includes('evening'))
                .map((s) => (
                  <div key={s.id} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="font-bold text-slate-950">{s.fullName}</p>
                    <p className="text-[11px] text-slate-500">{s.department}</p>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-slate-900">Night Shift (23:00 - 07:30)</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                Night Audit Run
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {data.staff
                .filter((s) => s.shift.toLowerCase().includes('night'))
                .map((s) => (
                  <div key={s.id} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="font-bold text-slate-950">{s.fullName}</p>
                    <p className="text-[11px] text-slate-500">{s.department}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in-50" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-staff-dialog-title"
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 id="add-staff-dialog-title" className="font-display text-lg font-bold text-slate-950">
                  Provision Hotel Staff Member
                </h3>
                <p className="text-xs text-slate-500">
                  Credentials and role-scoped permissions for hotel operations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {formState?.error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-900">
                {formState.error}
              </div>
            )}
            {formState?.success && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                {formState.success}
              </div>
            )}

            <form
              action={async (formData) => {
                startTransition(async () => {
                  const res = await createStaff(formState, formData);
                  setFormState(res);
                  if (res?.success) {
                    setTimeout(() => {
                      setIsAddOpen(false);
                      window.location.reload();
                    }, 1200);
                  }
                });
              }}
              className="mt-4 space-y-3.5 text-xs"
            >
              <div>
                <label htmlFor="staff-full-name" className="block font-bold text-slate-900">Full Name</label>
                <input
                  id="staff-full-name"
                  name="fullName"
                  required
                  placeholder="e.g. Vikramaditya Rathore"
                  className="mt-1 h-9 w-full rounded-xl border border-slate-300 px-3 font-medium text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="staff-email" className="block font-bold text-slate-900">Staff Email Address</label>
                <input
                  id="staff-email"
                  name="email"
                  type="email"
                  required
                  placeholder="e.g. v.rathore@hotel.com"
                  className="mt-1 h-9 w-full rounded-xl border border-slate-300 px-3 font-medium text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <MultiRolePicker
                allowedRoles={data.allowedRoles}
                defaultValue={[data.allowedRoles.includes('frontdesk') ? 'frontdesk' : data.allowedRoles[0] || 'frontdesk']}
                label="Delegated Roles (Select 1 or Multiple, or pick a 1-Click Preset)"
              />

              <div>
                <label htmlFor="staff-department" className="block font-bold text-slate-900 mb-1">Primary Department</label>
                <CustomDropdown
                  name="department"
                  defaultValue={departmentOptions[0]?.value || 'Front Office'}
                  size="sm"
                  options={departmentOptions}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label id="staff-shift-label" className="block font-bold text-slate-900 mb-1">Assigned Shift</label>
                  <CustomDropdown
                    name="shift"
                    defaultValue={shiftOptions[0]?.value || 'Morning Shift (07:00 - 15:00)'}
                    size="sm"
                    options={shiftOptions}
                    aria-labelledby="staff-shift-label"
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor="staff-password" className="block font-bold text-slate-900">
                    Password (Optional — Google 1-Click Ready)
                  </label>
                  <input
                    id="staff-password"
                    name="password"
                    type="password"
                    minLength={8}
                    data-validate="min-password:8"
                    placeholder="Leave blank for Google 1-Click / OTP"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-300 px-3 font-mono font-medium text-slate-900 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer"
                >
                  {pending ? 'Provisioning...' : 'Provision Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-950">✏️ Edit Staff Profile</h3>
              <button type="button" onClick={() => setEditingStaff(null)} className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer">✕</button>
            </div>
            {editErr && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">{editErr}</div>
            )}
            <form onSubmit={handleSaveEditStaff} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-900 mb-1">Full Name *</label>
                <input
                  name="fullName"
                  data-validate="person-name"
                  required
                  value={editingStaff.fullName}
                  onChange={(e) => setEditingStaff({ ...editingStaff, fullName: e.target.value })}
                  className="h-9 w-full rounded-xl border border-slate-300 px-3 font-medium text-slate-900"
                />
              </div>
              <MultiRolePicker
                allowedRoles={data.allowedRoles}
                value={editingStaff.roles}
                onChange={(nextRoles) =>
                  setEditingStaff({ ...editingStaff, role: nextRoles[0], roles: nextRoles })
                }
                roleInputName=""
                rolesJsonInputName=""
                label="Assigned Roles (1 or Multiple)"
                compact
              />
              <div>
                <label className="block font-bold text-slate-900 mb-1">Department</label>
                <CustomDropdown
                  value={editingStaff.department}
                  onChange={(v) => setEditingStaff({ ...editingStaff, department: v })}
                  options={departmentOptions}
                />
              </div>
              <div>
                <label className="block font-bold text-slate-900 mb-1">Assigned Shift</label>
                <CustomDropdown
                  value={editingStaff.shift}
                  onChange={(v) => setEditingStaff({ ...editingStaff, shift: v })}
                  options={shiftOptions}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setEditingStaff(null)} className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={pending} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer">
                  {pending ? 'Saving…' : 'Save Staff Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
