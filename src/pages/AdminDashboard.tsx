import { useCallback, useEffect, useState } from 'react';
import { Check, ShieldCheck, Trash2, X } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  api,
  extractErrorMessage,
  formatBookingStatus,
  formatCategory,
  formatINR,
  formatListingType,
  formatVerification,
} from '../lib/api';
import type {
  AdminStats,
  BookingItem,
  BookingStatus,
  PropertyItem,
  UserPublic,
  UserRole,
} from '../types/rentnest';

type AdminTab = 'owners' | 'properties' | 'users' | 'bookings';

export function AdminDashboard() {
  const { user } = useAuth();

  const [tab, setTab] = useState<AdminTab>('owners');
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [propFilter, setPropFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sRes, uRes, pRes, bRes] = await Promise.all([
        api.get<{ stats: AdminStats }>('/admin/stats'),
        api.get<{ users: UserPublic[] }>('/admin/users'),
        api.get<{ properties: PropertyItem[] }>('/admin/properties'),
        api.get<{ bookings: BookingItem[] }>('/admin/bookings'),
      ]);
      setStats(sRes.data.stats);
      setUsers(uRes.data.users);
      setProperties(pRes.data.properties);
      setBookings(bRes.data.bookings);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load administrator data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadAll();
    }
  }, [user?.role, loadAll]);

  if (!user) return <Navigate to="/auth?role=admin" replace />;
  if (user.role !== 'admin') return <Navigate to="/" replace />;

  const handleOwnerVerification = async (
    targetId: string,
    verification_status: 'approved' | 'rejected'
  ) => {
    setBusyId(targetId);
    try {
      await api.patch(`/admin/users/${targetId}/verification`, {
        verification_status,
        verification_notes: notes[targetId] || '',
      });
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update owner verification.'));
    } finally {
      setBusyId(null);
    }
  };

  const handlePropertyVerification = async (
    propId: string,
    verification_status: 'approved' | 'rejected'
  ) => {
    setBusyId(propId);
    try {
      await api.patch(`/admin/properties/${propId}/verification`, {
        verification_status,
        verification_notes: notes[propId] || '',
      });
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update property verification.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProperty = async (propId: string) => {
    try {
      await api.delete(`/admin/properties/${propId}`);
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete property.'));
    }
  };

  const handleChangeRole = async (targetId: string, role: UserRole) => {
    try {
      await api.patch(`/admin/users/${targetId}/role`, { role });
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update user role.'));
    }
  };

  const handleDeleteUser = async (targetId: string) => {
    try {
      await api.delete(`/admin/users/${targetId}`);
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete user.'));
    }
  };

  const handleBookingStatus = async (bookingId: string, status: BookingStatus) => {
    try {
      await api.patch(`/admin/bookings/${bookingId}`, { status });
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update booking.'));
    }
  };

  const handleDeleteBooking = async (bookingId: string) => {
    try {
      await api.delete(`/admin/bookings/${bookingId}`);
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete booking record.'));
    }
  };

  const owners = users.filter((u) => u.role === 'owner');
  const filteredOwners = owners.filter((o) =>
    ownerFilter === 'all' ? true : o.verification_status === ownerFilter
  );
  const filteredProperties = properties.filter((p) =>
    propFilter === 'all' ? true : p.verification_status === propFilter
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-slate-500">Administration & Moderation</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
          RentNest Control Center
        </h1>
      </div>

      {/* Platform KPI Strip */}
      {stats && (
        <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
          <div className="border-slate-100 sm:border-r sm:pr-4">
            <div className="text-xs text-slate-500">Registered Accounts</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
              {stats.totalUsers}
            </div>
            <div className="text-xs text-slate-500">
              {stats.tenantsCount} Tenants · {stats.ownersCount} Owners
            </div>
          </div>
          <div className="border-slate-100 sm:border-r sm:pr-4">
            <div className="text-xs text-slate-500">Pending Owner Reviews</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {stats.pendingOwnerVerifications}
            </div>
          </div>
          <div className="border-slate-100 sm:border-r sm:pr-4">
            <div className="text-xs text-slate-500">Property Listings</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
              {stats.totalProperties}
            </div>
            <div className="text-xs text-slate-500">
              {stats.approvedProperties} Live · {stats.pendingProperties} Pending
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Enquiries & Visits</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#0F2922] tabular-nums">
              {stats.totalBookings}
            </div>
            <div className="text-xs text-slate-500">{stats.pendingBookings} Pending</div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="mt-6 flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {(
          [
            { id: 'owners', label: `Owner Verifications (${owners.length})` },
            { id: 'properties', label: `Property Listings (${properties.length})` },
            { id: 'users', label: `All Users (${users.length})` },
            { id: 'bookings', label: `Bookings (${bookings.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 h-64 animate-pulse rounded-xl bg-slate-200" />
      ) : tab === 'owners' ? (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
            {(
              [
                { id: 'all', label: `All (${owners.length})` },
                {
                  id: 'pending',
                  label: `Pending (${owners.filter((o) => o.verification_status === 'pending').length})`,
                },
                {
                  id: 'approved',
                  label: `Verified (${owners.filter((o) => o.verification_status === 'approved').length})`,
                },
                {
                  id: 'rejected',
                  label: `Rejected (${owners.filter((o) => o.verification_status === 'rejected').length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOwnerFilter(f.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  ownerFilter === f.id
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredOwners.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
              No owners in this status category.
            </div>
          ) : (
            filteredOwners.map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-semibold text-slate-950">
                        {o.name}
                      </span>
                      <span className="text-xs text-slate-500">· {o.email}</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      Phone: <span className="font-mono">{o.phone || '—'}</span> · City:{' '}
                      {o.city || '—'} · Status:{' '}
                      <span
                        className={`font-semibold ${
                          o.verification_status === 'approved'
                            ? 'text-emerald-700'
                            : o.verification_status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {formatVerification(o.verification_status)}
                      </span>
                    </div>
                    <div className="mt-2 text-xs text-slate-700">
                      Submitted Reference:{' '}
                      <span className="font-mono">
                        {o.verification_doc_ref || 'No document reference submitted yet'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={notes[o.id] ?? o.verification_notes ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [o.id]: e.target.value }))}
                    placeholder="Verification review notes..."
                    className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-xs focus:border-[#0F2922] focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    {o.verification_status === 'approved' ? (
                      <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-emerald-700">
                        <ShieldCheck className="h-4 w-4" />
                        Approved
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => handleOwnerVerification(o.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F2922] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173d33] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {busyId === o.id ? 'Saving...' : 'Approve Owner'}
                      </button>
                    )}

                    {o.verification_status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => handleOwnerVerification(o.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        {o.verification_status === 'approved' ? 'Revoke' : 'Reject'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'properties' ? (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
            {(
              [
                { id: 'all', label: `All (${properties.length})` },
                {
                  id: 'pending',
                  label: `Pending (${properties.filter((p) => p.verification_status === 'pending').length})`,
                },
                {
                  id: 'approved',
                  label: `Verified (${properties.filter((p) => p.verification_status === 'approved').length})`,
                },
                {
                  id: 'rejected',
                  label: `Rejected (${properties.filter((p) => p.verification_status === 'rejected').length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPropFilter(f.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  propFilter === f.id
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredProperties.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
              No property listings in this status category.
            </div>
          ) : (
            filteredProperties.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="text-xs text-slate-500">
                      {formatCategory(p.category)} · {formatListingType(p.listing_type)} · {p.bhk} ·{' '}
                      Owner: {p.owner_name} ({formatVerification(p.owner_verification_status || 'pending')})
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-slate-950">
                      {p.title}
                    </h3>
                    <div className="mt-1 text-xs text-slate-600">
                      {p.address}, {p.locality}, {p.city} ·{' '}
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(p.rent_amount, p.listing_type)}
                      </span>{' '}
                      · Status:{' '}
                      <span
                        className={`font-semibold ${
                          p.verification_status === 'approved'
                            ? 'text-emerald-700'
                            : p.verification_status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {formatVerification(p.verification_status)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteProperty(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Listing
                  </button>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={notes[p.id] ?? p.verification_notes ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder="Add property verification notes..."
                    className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-xs focus:border-[#0F2922] focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    {p.verification_status === 'approved' ? (
                      <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-emerald-700">
                        <ShieldCheck className="h-4 w-4" />
                        Approved
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handlePropertyVerification(p.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F2922] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173d33] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {busyId === p.id ? 'Saving...' : 'Approve Listing'}
                      </button>
                    )}

                    {p.verification_status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handlePropertyVerification(p.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        {p.verification_status === 'approved' ? 'Revoke' : 'Reject'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'users' ? (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">City & Phone</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Verification</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <div className="font-medium text-slate-950">{u.name}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-600">
                    <div>{u.city || '—'}</div>
                    <div className="font-mono">{u.phone || '—'}</div>
                  </td>
                  <td className="px-5 py-4">
                    <select
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={(e) => handleChangeRole(u.id, e.target.value as UserRole)}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium disabled:opacity-60"
                    >
                      <option value="tenant">Tenant</option>
                      <option value="owner">Owner</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-700">
                    {formatVerification(u.verification_status)}
                  </td>
                  <td className="px-5 py-4 text-right">
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : bookings.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-600">
          No booking or enquiry records across the platform yet.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3.5">Property</th>
                <th className="px-5 py-3.5">Tenant</th>
                <th className="px-5 py-3.5">Owner</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <div className="font-medium text-slate-950">{b.property_title}</div>
                    <div className="text-xs text-slate-500">
                      {b.request_type === 'visit' ? 'Visit Request' : 'Rental Enquiry'} ·{' '}
                      {b.property_city}
                    </div>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-700">
                    <div>{b.tenant_name}</div>
                    <div className="font-mono text-slate-500">{b.tenant_phone}</div>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-700">{b.owner_name}</td>
                  <td className="px-5 py-4">
                    <select
                      value={b.status}
                      onChange={(e) => handleBookingStatus(b.id, e.target.value as BookingStatus)}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium"
                    >
                      {(
                        ['pending', 'reviewed', 'scheduled', 'approved', 'rejected', 'cancelled'] as const
                      ).map((st) => (
                        <option key={st} value={st}>
                          {formatBookingStatus(st)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteBooking(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
