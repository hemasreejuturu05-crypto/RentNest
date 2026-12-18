import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Pencil, Plus, ShieldAlert, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  api,
  extractErrorMessage,
  formatAvailability,
  formatBookingStatus,
  formatCategory,
  formatINR,
  formatListingType,
  formatVerification,
} from '../lib/api';
import type {
  AvailabilityStatus,
  BookingItem,
  BookingStatus,
  FurnishingStatus,
  ListingType,
  PropertyCategory,
  PropertyItem,
} from '../types/rentnest';

const SAMPLE_PHOTOS = [
  { label: 'Apartment Living', url: '/src/assets/images/prop_skyline_apartment_1797533906800.jpg' },
  { label: 'Courtyard Villa', url: '/src/assets/images/prop_villa_courtyard_1797533907872.jpg' },
  { label: 'Commercial Office', url: '/src/assets/images/prop_commercial_office_1797533907756.jpg' },
  { label: 'Studio Loft', url: '/src/assets/images/prop_studio_loft_1797533909740.jpg' },
  { label: 'Land Plot', url: '/src/assets/images/prop_land_plot_1797533908963.jpg' },
  { label: 'Modern Residence', url: '/src/assets/images/hero_modern_residence_1797533906501.jpg' },
];

const COMMON_AMENITIES = [
  '24/7 Security',
  'Covered Parking',
  'Power Backup',
  'Lift Access',
  'Gymnasium',
  'Modular Kitchen',
  'Air Conditioning',
  'High-Speed Wi-Fi',
  'Pet Friendly',
  'EV Charging',
  'Conference Room',
  'Gated Community',
];

interface PropertyFormState {
  title: string;
  description: string;
  category: PropertyCategory;
  listing_type: ListingType;
  bhk: string;
  furnishing: FurnishingStatus;
  carpet_area: string;
  rent_amount: string;
  security_deposit: string;
  maintenance_charges: string;
  address: string;
  locality: string;
  city: string;
  state: string;
  contact_phone: string;
  amenities: string[];
  images: string[];
}

const EMPTY_FORM: PropertyFormState = {
  title: '',
  description: '',
  category: 'residential',
  listing_type: 'rent',
  bhk: '2 BHK',
  furnishing: 'semi_furnished',
  carpet_area: '',
  rent_amount: '',
  security_deposit: '0',
  maintenance_charges: '0',
  address: '',
  locality: '',
  city: '',
  state: '',
  contact_phone: '',
  amenities: ['24/7 Security', 'Covered Parking'],
  images: ['/src/assets/images/prop_skyline_apartment_1797533906800.jpg'],
};

export function OwnerDashboard() {
  const { user, unreadTotal, socket, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'listings' | 'enquiries'>('listings');
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Owner Verification Form
  const [docRef, setDocRef] = useState('');
  const [verPhone, setVerPhone] = useState('');
  const [verCity, setVerCity] = useState('');
  const [verSubmitting, setVerSubmitting] = useState(false);

  // Property Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PropertyFormState>(EMPTY_FORM);
  const [savingProp, setSavingProp] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  // Booking response drafts
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({});
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, bRes] = await Promise.all([
        api.get<{ properties: PropertyItem[] }>('/owner/properties'),
        api.get<{ bookings: BookingItem[] }>('/bookings'),
      ]);
      setProperties(pRes.data.properties);
      setBookings(bRes.data.bookings);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load owner dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'owner') {
      setDocRef(user.verification_doc_ref || '');
      setVerPhone(user.phone || '');
      setVerCity(user.city || '');
      loadData();
    }
  }, [user, loadData]);

  useEffect(() => {
    if (!socket) return;
    const reload = () => loadData();
    socket.on('booking:created', reload);
    socket.on('booking:updated', reload);
    return () => {
      socket.off('booking:created', reload);
      socket.off('booking:updated', reload);
    };
  }, [socket, loadData]);

  if (!user) return <Navigate to="/auth?role=owner" replace />;
  if (user.role !== 'owner') return <Navigate to="/" replace />;

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerSubmitting(true);
    setError('');
    try {
      await api.post('/owner/verification', {
        verification_doc_ref: docRef,
        phone: verPhone,
        city: verCity,
      });
      await refreshUser();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to submit verification request.'));
    } finally {
      setVerSubmitting(false);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      contact_phone: user.phone || '',
      city: user.city || '',
    });
    setModalOpen(true);
  };

  const openEditModal = (prop: PropertyItem) => {
    setEditingId(prop.id);
    setForm({
      title: prop.title,
      description: prop.description,
      category: prop.category,
      listing_type: prop.listing_type,
      bhk: prop.bhk,
      furnishing: prop.furnishing,
      carpet_area: String(prop.carpet_area),
      rent_amount: String(prop.rent_amount),
      security_deposit: String(prop.security_deposit),
      maintenance_charges: String(prop.maintenance_charges),
      address: prop.address,
      locality: prop.locality,
      city: prop.city,
      state: prop.state,
      contact_phone: prop.contact_phone,
      amenities: prop.amenities,
      images: prop.images,
    });
    setModalOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    setError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      const res = await api.post<{ url: string }>('/uploads/image', {
        filename: file.name,
        dataUrl,
      });
      setForm((prev) => ({
        ...prev,
        images: [...prev.images.slice(0, 7), res.data.url],
      }));
    } catch (err) {
      setError(extractErrorMessage(err, 'Image upload failed.'));
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProp(true);
    setError('');
    try {
      const payload = {
        ...form,
        carpet_area: Number(form.carpet_area),
        rent_amount: Number(form.rent_amount),
        security_deposit: Number(form.security_deposit) || 0,
        maintenance_charges: Number(form.maintenance_charges) || 0,
      };
      if (editingId) {
        await api.patch(`/owner/properties/${editingId}`, payload);
      } else {
        await api.post('/owner/properties', payload);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not save property listing.'));
    } finally {
      setSavingProp(false);
    }
  };

  const handleToggleAvailability = async (propId: string, availability: AvailabilityStatus) => {
    try {
      await api.patch(`/owner/properties/${propId}`, { availability });
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update availability.'));
    }
  };

  const handleDeleteProperty = async (propId: string) => {
    try {
      await api.delete(`/owner/properties/${propId}`);
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete property.'));
    }
  };

  const handleUpdateBooking = async (bookingId: string, status: BookingStatus) => {
    setBusyBookingId(bookingId);
    try {
      await api.patch(`/bookings/${bookingId}`, {
        status,
        owner_response: responseDrafts[bookingId] || '',
      });
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update booking status.'));
    } finally {
      setBusyBookingId(null);
    }
  };

  const approvedCount = properties.filter((p) => p.verification_status === 'approved').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">Property Owner Console</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">{user.name}</h1>
          <div className="mt-1 flex items-center gap-2 text-xs">
            {user.verification_status === 'approved' ? (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified Property Owner
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                <ShieldAlert className="h-3.5 w-3.5" />
                Account Verification: {formatVerification(user.verification_status)}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d33] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Property Listing
        </button>
      </div>

      {/* Owner Verification Panel when not approved */}
      {user.verification_status !== 'approved' && (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-950">
            Administrator Owner Verification
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Submit your government ID, RERA number, or ownership title reference so an administrator
            can verify your account. Properties become publicly visible once both your owner profile
            and listing are approved.
          </p>
          {user.verification_notes && (
            <p className="mt-2 text-xs font-medium text-amber-800">
              Admin Note: {user.verification_notes}
            </p>
          )}
          <form
            onSubmit={handleSubmitVerification}
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12"
          >
            <input
              type="text"
              required
              value={docRef}
              onChange={(e) => setDocRef(e.target.value)}
              placeholder="RERA ID, Aadhaar / PAN ref, or Property Tax Deed number"
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm sm:col-span-6 focus:border-[#0F2922] focus:outline-none"
            />
            <input
              type="tel"
              required
              value={verPhone}
              onChange={(e) => setVerPhone(e.target.value)}
              placeholder="Contact phone"
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm sm:col-span-2 focus:border-[#0F2922] focus:outline-none"
            />
            <input
              type="text"
              required
              value={verCity}
              onChange={(e) => setVerCity(e.target.value)}
              placeholder="Primary city"
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm sm:col-span-2 focus:border-[#0F2922] focus:outline-none"
            />
            <button
              type="submit"
              disabled={verSubmitting}
              className="h-10 rounded-lg bg-[#0F2922] px-4 text-xs font-medium text-white hover:bg-[#173d33] sm:col-span-2"
            >
              {verSubmitting
                ? 'Submitting...'
                : user.verification_status === 'pending'
                  ? 'Update Submission'
                  : 'Submit for Review'}
            </button>
          </form>
        </div>
      )}

      {/* 4-Column KPI Row */}
      <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
        <div className="border-slate-100 sm:border-r sm:pr-4">
          <div className="text-xs text-slate-500">Total Listings</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {properties.length}
          </div>
        </div>
        <div className="border-slate-100 sm:border-r sm:pr-4">
          <div className="text-xs text-slate-500">Publicly Live</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {approvedCount}
          </div>
        </div>
        <div className="border-slate-100 sm:border-r sm:pr-4">
          <div className="text-xs text-slate-500">Tenant Requests</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {bookings.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Unread Messages</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#0F2922] tabular-nums">
            {unreadTotal}
          </div>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="mt-6 flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('listings')}
          className={`rounded-md px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'listings'
              ? 'bg-white text-slate-950 shadow-sm'
              : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          My Listings ({properties.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('enquiries')}
          className={`rounded-md px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'enquiries'
              ? 'bg-white text-slate-950 shadow-sm'
              : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          Enquiries & Visits ({bookings.length})
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 h-64 animate-pulse rounded-xl bg-slate-200" />
      ) : tab === 'listings' ? (
        properties.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              No property listings created yet
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Add your first residential, commercial, or land listing to start receiving tenant
              enquiries.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white"
            >
              Create First Listing
            </button>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Property</th>
                  <th className="px-5 py-3.5">Category & Type</th>
                  <th className="px-5 py-3.5">Rent / Price</th>
                  <th className="px-5 py-3.5">Availability</th>
                  <th className="px-5 py-3.5">Admin Approval</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {properties.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="font-medium text-slate-950">{p.title}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {p.locality}, {p.city} · {p.bhk} ·{' '}
                        <span className="font-mono tabular-nums">{p.carpet_area} sq ft</span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-700">
                      {formatCategory(p.category)} · {formatListingType(p.listing_type)}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatINR(p.rent_amount, p.listing_type)}
                    </td>
                    <td className="px-5 py-4">
                      <select
                        value={p.availability}
                        onChange={(e) =>
                          handleToggleAvailability(p.id, e.target.value as AvailabilityStatus)
                        }
                        aria-label={`Availability for ${p.title}`}
                        className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-[#0F2922] focus:outline-none"
                      >
                        <option value="available">{formatAvailability('available')}</option>
                        <option value="occupied">{formatAvailability('occupied')}</option>
                        <option value="unavailable">{formatAvailability('unavailable')}</option>
                      </select>
                    </td>
                    <td className="px-5 py-4">
                      <div
                        className={`text-xs font-semibold ${
                          p.verification_status === 'approved'
                            ? 'text-emerald-700'
                            : p.verification_status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {formatVerification(p.verification_status)}
                      </div>
                      {p.verification_notes && (
                        <div className="mt-0.5 text-xs text-slate-500">{p.verification_notes}</div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProperty(p.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : bookings.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No tenant enquiries or visit requests yet
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Incoming tenant visit schedules and rental enquiries for your properties will appear
            here.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {bookings.map((b) => (
            <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">
                      {b.request_type === 'visit' ? 'Visit Request' : 'Rental Enquiry'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{b.property_title}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#0F2922]">
                      {formatBookingStatus(b.status)}
                    </span>
                  </div>
                  <div className="mt-2 text-sm font-medium text-slate-950">
                    {b.tenant_name} · <span className="font-mono">{b.tenant_phone}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-700">{b.message}</p>
                  <div className="mt-2 flex flex-wrap gap-4 font-mono text-xs text-slate-500 tabular-nums">
                    {b.preferred_visit_date && <span>Visit Date: {b.preferred_visit_date}</span>}
                    {b.preferred_move_in && <span>Move-In: {b.preferred_move_in}</span>}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/messages')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:border-[#0F2922] whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Open Chat
                </button>
              </div>

              {b.status !== 'cancelled' && (
                <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={responseDrafts[b.id] ?? b.owner_response ?? ''}
                    onChange={(e) =>
                      setResponseDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))
                    }
                    placeholder="Add response note or visit confirmation time..."
                    className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-xs focus:border-[#0F2922] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { status: 'reviewed', label: 'Mark Reviewed' },
                        { status: 'scheduled', label: 'Confirm Visit' },
                        { status: 'approved', label: 'Approve' },
                        { status: 'rejected', label: 'Decline' },
                      ] as const
                    ).map((act) => (
                      <button
                        key={act.status}
                        type="button"
                        disabled={busyBookingId === b.id}
                        onClick={() => handleUpdateBooking(b.id, act.status)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          act.status === 'rejected'
                            ? 'border border-red-200 text-red-700 hover:bg-red-50'
                            : 'border border-slate-300 text-slate-800 hover:border-[#0F2922] hover:text-[#0F2922]'
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Property Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="font-display text-xl font-bold text-slate-950">
                {editingId ? 'Update Property Listing' : 'Create New Property Listing'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProperty} className="mt-6 space-y-5">
              <div>
                <label className="block text-xs font-medium text-slate-700">Property Title</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Bright 3 BHK Corner Apartment in Indiranagar"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as PropertyCategory })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="residential">Residential</option>
                    <option value="commercial">Commercial</option>
                    <option value="land">Land / Plot</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Listing Type</label>
                  <select
                    value={form.listing_type}
                    onChange={(e) =>
                      setForm({ ...form, listing_type: e.target.value as ListingType })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="rent">For Rent</option>
                    <option value="sale">For Sale</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">BHK / Config</label>
                  <select
                    value={form.bhk}
                    onChange={(e) => setForm({ ...form, bhk: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="1 BHK">1 BHK</option>
                    <option value="2 BHK">2 BHK</option>
                    <option value="3 BHK">3 BHK</option>
                    <option value="4+ BHK">4+ BHK</option>
                    <option value="Studio">Studio</option>
                    <option value="Commercial Suite">Commercial Suite</option>
                    <option value="Plot">Plot</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Furnishing</label>
                  <select
                    value={form.furnishing}
                    onChange={(e) =>
                      setForm({ ...form, furnishing: e.target.value as FurnishingStatus })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="fully_furnished">Fully Furnished</option>
                    <option value="semi_furnished">Semi-Furnished</option>
                    <option value="unfurnished">Unfurnished</option>
                    <option value="na">Not Applicable</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Carpet Area (sq ft)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.carpet_area}
                    onChange={(e) => setForm({ ...form, carpet_area: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {form.listing_type === 'rent' ? 'Monthly Rent (₹)' : 'Sale Price (₹)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.rent_amount}
                    onChange={(e) => setForm({ ...form, rent_amount: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Security Deposit (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.security_deposit}
                    onChange={(e) => setForm({ ...form, security_deposit: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Maintenance / mo (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.maintenance_charges}
                    onChange={(e) => setForm({ ...form, maintenance_charges: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Complete Address</label>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Building name, street, block"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Locality</label>
                  <input
                    type="text"
                    required
                    value={form.locality}
                    onChange={(e) => setForm({ ...form, locality: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">State</label>
                  <input
                    type="text"
                    required
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Contact Phone</label>
                  <input
                    type="tel"
                    required
                    value={form.contact_phone}
                    onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={3}
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"
                />
              </div>

              {/* Amenities Checkboxes */}
              <div>
                <label className="block text-xs font-medium text-slate-700">Amenities</label>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {COMMON_AMENITIES.map((item) => {
                    const checked = form.amenities.includes(item);
                    return (
                      <label key={item} className="flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setForm((prev) => ({
                              ...prev,
                              amenities: checked
                                ? prev.amenities.filter((a) => a !== item)
                                : [...prev.amenities, item],
                            }))
                          }
                          className="h-4 w-4 accent-[#0F2922]"
                        />
                        <span>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Property Photos: Upload or Gallery Picker */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">
                    Property Images ({form.images.length})
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingImg ? 'Uploading...' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="mt-2 flex flex-wrap gap-2">
                  {SAMPLE_PHOTOS.map((s) => {
                    const active = form.images.includes(s.url);
                    return (
                      <button
                        key={s.url}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            images: active
                              ? prev.images.filter((u) => u !== s.url)
                              : [...prev.images, s.url],
                          }))
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          active
                            ? 'border-[#0F2922] bg-[#0F2922] text-white'
                            : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProp}
                  className="h-10 rounded-lg bg-[#0F2922] px-5 text-sm font-medium text-white hover:bg-[#173d33] disabled:opacity-60"
                >
                  {savingProp ? 'Saving...' : editingId ? 'Save Changes' : 'Submit Listing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
