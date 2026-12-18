import { useCallback, useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PropertyCard } from '../components/PropertyCard';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage, formatBookingStatus, formatINR } from '../lib/api';
import type { BookingItem, PropertyItem } from '../types/rentnest';

export function TenantDashboard() {
  const { user, socket, refreshWishlist } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'wishlist' | 'bookings'>('wishlist');
  const [wishlist, setWishlist] = useState<PropertyItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [wRes, bRes] = await Promise.all([
        api.get<{ properties: PropertyItem[] }>('/wishlist'),
        api.get<{ bookings: BookingItem[] }>('/bookings'),
      ]);
      setWishlist(wRes.data.properties);
      setBookings(bRes.data.bookings);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load tenant workspace.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'tenant') {
      loadData();
    }
  }, [user?.role, loadData]);

  useEffect(() => {
    if (!socket) return;
    const onBookingUpdate = () => {
      loadData();
    };
    socket.on('booking:updated', onBookingUpdate);
    return () => {
      socket.off('booking:updated', onBookingUpdate);
    };
  }, [socket, loadData]);

  if (!user) return <Navigate to="/auth?role=tenant" replace />;
  if (user.role !== 'tenant') return <Navigate to="/" replace />;

  const handleCancelBooking = async (bookingId: string) => {
    setBusyId(bookingId);
    try {
      await api.patch(`/bookings/${bookingId}`, { status: 'cancelled' });
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not cancel request.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenChat = async (propertyId: string) => {
    try {
      const res = await api.post<{ conversationId: string }>('/conversations', {
        property_id: propertyId,
      });
      navigate(`/messages?conv=${res.data.conversationId}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to open conversation.'));
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">Tenant Workspace</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
            Welcome, {user.name}
          </h1>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('wishlist');
              refreshWishlist();
            }}
            className={`rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'wishlist'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Saved Wishlist ({wishlist.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bookings')}
            className={`rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'bookings'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Enquiries & Visit Requests ({bookings.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 h-64 animate-pulse rounded-xl bg-slate-200" />
      ) : tab === 'wishlist' ? (
        wishlist.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Your wishlist is empty
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Save verified properties while browsing to compare rent, deposits, and locations.
            </p>
            <Link
              to="/"
              className="mt-5 inline-block rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d33]"
            >
              Browse Properties
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {wishlist.map((prop) => (
              <PropertyCard key={prop.id} property={prop} />
            ))}
          </div>
        )
      ) : bookings.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No enquiries or visit requests yet
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Submit a visit request or rental enquiry from any property page to track responses here.
          </p>
          <Link
            to="/"
            className="mt-5 inline-block rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d33]"
          >
            Explore Listings
          </Link>
        </div>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3.5">Property</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Preferred Dates</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Owner Response</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => {
                const canCancel = ['pending', 'reviewed', 'scheduled'].includes(b.status);
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <Link
                        to={`/properties/${b.property_id}`}
                        className="font-medium text-slate-950 hover:text-[#0F2922] hover:underline"
                      >
                        {b.property_title}
                      </Link>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {b.property_locality}, {b.property_city} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatINR(b.property_rent_amount || 0, b.property_listing_type)}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-xs font-medium text-slate-700 capitalize">
                      {b.request_type === 'visit' ? 'Visit Request' : 'Rental Enquiry'}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600 tabular-nums">
                      {b.preferred_visit_date && <div>Visit: {b.preferred_visit_date}</div>}
                      {b.preferred_move_in && <div>Move-in: {b.preferred_move_in}</div>}
                      {!b.preferred_visit_date && !b.preferred_move_in && 'Flexible'}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`text-xs font-semibold ${
                          b.status === 'approved' || b.status === 'scheduled'
                            ? 'text-emerald-700'
                            : b.status === 'rejected' || b.status === 'cancelled'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {formatBookingStatus(b.status)}
                      </span>
                    </td>
                    <td className="max-w-xs px-5 py-4 text-xs text-slate-600">
                      {b.owner_response || b.message}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenChat(b.property_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#0F2922] hover:text-[#0F2922]"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Chat
                        </button>
                        {canCancel && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => handleCancelBooking(b.id)}
                            className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
