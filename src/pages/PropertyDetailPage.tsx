import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  Heart,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  api,
  extractErrorMessage,
  formatAvailability,
  formatCategory,
  formatFurnishing,
  formatINR,
  formatListingType,
} from '../lib/api';
import type { BookingRequestType, PropertyItem } from '../types/rentnest';

export function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, wishlistIds, toggleWishlist } = useAuth();

  const [property, setProperty] = useState<PropertyItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  // Enquiry / Visit form state
  const [requestType, setRequestType] = useState<BookingRequestType>('visit');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [preferredMoveIn, setPreferredMoveIn] = useState('');
  const [preferredVisitDate, setPreferredVisitDate] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [startingChat, setStartingChat] = useState(false);

  useEffect(() => {
    if (user) {
      setTenantName((prev) => prev || user.name);
      setTenantPhone((prev) => prev || user.phone);
    }
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await api.get<{ property: PropertyItem }>(`/properties/${id}`);
        if (!cancelled) {
          setProperty(res.data.property);
          setActiveImageIdx(0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(extractErrorMessage(err, 'Unable to load property details.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleWishlist = async () => {
    if (!property) return;
    if (!user) {
      navigate('/auth?role=tenant');
      return;
    }
    if (user.role !== 'tenant') return;
    await toggleWishlist(property.id);
  };

  const handleStartChat = async () => {
    if (!property) return;
    if (!user) {
      navigate('/auth?role=tenant');
      return;
    }
    if (user.role !== 'tenant') return;
    setStartingChat(true);
    try {
      const res = await api.post<{ conversationId: string }>('/conversations', {
        property_id: property.id,
      });
      navigate(`/messages?conv=${res.data.conversationId}`);
    } catch (err) {
      setSubmitError(extractErrorMessage(err, 'Could not start conversation.'));
    } finally {
      setStartingChat(false);
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!property) return;
    if (!user) {
      navigate('/auth?role=tenant');
      return;
    }
    if (user.role !== 'tenant') {
      setSubmitError('Please sign in with a Tenant account to submit enquiries or visit requests.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    setSubmitSuccess(null);

    try {
      const res = await api.post<{ conversationId: string }>('/bookings', {
        property_id: property.id,
        request_type: requestType,
        tenant_name: tenantName,
        tenant_phone: tenantPhone,
        preferred_move_in: preferredMoveIn,
        preferred_visit_date: preferredVisitDate,
        message,
      });
      setSubmitSuccess(res.data.conversationId);
      setMessage('');
    } catch (err) {
      setSubmitError(extractErrorMessage(err, 'Failed to submit request.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-96 w-full animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error || !property) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h2 className="font-display text-2xl font-bold text-slate-900">Property Unavailable</h2>
        <p className="mt-2 text-sm text-slate-600">{error || 'Listing not found.'}</p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Listings
        </Link>
      </div>
    );
  }

  const isSaved = wishlistIds.has(property.id);
  const currentImg = property.images[activeImageIdx] || '';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Listings
        </Link>

        {(!user || user.role === 'tenant') && (
          <button
            type="button"
            onClick={handleWishlist}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:border-slate-400"
          >
            <Heart
              className={`h-4 w-4 ${isSaved ? 'fill-[#0F2922] text-[#0F2922]' : 'text-slate-600'}`}
            />
            {isSaved ? 'Saved in Wishlist' : 'Save to Wishlist'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Imagery & Complete Specifications */}
        <div className="space-y-8 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
            {currentImg ? (
              <img
                src={currentImg}
                alt={property.title}
                referrerPolicy="no-referrer"
                className="aspect-[16/10] w-full object-cover"
              />
            ) : (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center bg-slate-100">
                <Building2 className="h-10 w-10 text-slate-400" />
              </div>
            )}
          </div>

          {property.images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {property.images.map((img, i) => (
                <button
                  key={img + i}
                  type="button"
                  onClick={() => setActiveImageIdx(i)}
                  className={`h-20 w-28 shrink-0 overflow-hidden rounded-lg border-2 transition-opacity ${
                    activeImageIdx === i
                      ? 'border-[#0F2922] opacity-100'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img}
                    alt={`${property.title} photo ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Header & Unboxed Metadata */}
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span>{formatCategory(property.category)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatListingType(property.listing_type)}</span>
              <span aria-hidden="true">·</span>
              <span>{property.bhk}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  property.availability === 'available'
                    ? 'text-emerald-700 font-semibold'
                    : 'text-amber-700 font-semibold'
                }
              >
                {formatAvailability(property.availability)}
              </span>
            </div>

            <h1 className="mt-2 font-display text-2xl font-bold text-slate-950 sm:text-3xl">
              {property.title}
            </h1>

            <div className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
              <span>
                {property.address}, {property.locality}, {property.city}, {property.state}
              </span>
            </div>
          </div>

          {/* Structured Key Metrics */}
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
            <div>
              <div className="text-xs text-slate-500">Configuration</div>
              <div className="mt-1 font-display text-sm font-semibold text-slate-900">
                {property.bhk}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Carpet Area</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {property.carpet_area.toLocaleString('en-IN')} sq ft
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Furnishing</div>
              <div className="mt-1 font-display text-sm font-semibold text-slate-900">
                {formatFurnishing(property.furnishing)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Availability</div>
              <div className="mt-1 font-display text-sm font-semibold text-slate-900">
                {formatAvailability(property.availability)}
              </div>
            </div>
          </div>

          {/* Overview Description */}
          <div className="border-t border-slate-200 pt-6">
            <h2 className="font-display text-lg font-semibold text-slate-950">
              Property Description
            </h2>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-700">
              {property.description}
            </p>
          </div>

          {/* Amenities Grid */}
          {property.amenities.length > 0 && (
            <div className="border-t border-slate-200 pt-6">
              <h2 className="font-display text-lg font-semibold text-slate-950">Amenities</h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {property.amenities.map((amenity) => (
                  <div key={amenity} className="flex items-center gap-2 text-sm text-slate-700">
                    <Check className="h-4 w-4 shrink-0 text-[#0F2922]" />
                    <span>{amenity}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Contiguous Pricing & Visit/Enquiry Module */}
        <div className="lg:col-span-5">
          <div className="sticky top-24 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
            {/* Transparent Pricing */}
            <div className="border-b border-slate-100 pb-5">
              <div className="text-xs font-medium text-slate-500">
                {property.listing_type === 'rent' ? 'Monthly Rent' : 'Sale Price'}
              </div>
              <div className="mt-1 font-mono text-3xl font-bold text-slate-950 tabular-nums">
                {formatINR(property.rent_amount, property.listing_type)}
                {property.listing_type === 'rent' && (
                  <span className="font-sans text-sm font-normal text-slate-500"> / month</span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500">Security Deposit</span>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                    {property.security_deposit > 0
                      ? formatINR(property.security_deposit, 'rent')
                      : 'None'}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Maintenance Charges</span>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                    {property.maintenance_charges > 0
                      ? `${formatINR(property.maintenance_charges, 'rent')} / mo`
                      : 'Included'}
                  </div>
                </div>
              </div>
            </div>

            {/* Verified Owner Strip */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-5">
              <div>
                <div className="text-xs text-slate-500">Property Owner</div>
                <div className="mt-0.5 font-display text-sm font-semibold text-slate-950">
                  {property.owner_name || 'Verified Owner'}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Administrator Verified</span>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center justify-end gap-1.5 font-mono text-xs text-slate-700 tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  <span>{property.contact_phone}</span>
                </div>
                {(!user || user.role === 'tenant') && (
                  <button
                    type="button"
                    disabled={startingChat}
                    onClick={handleStartChat}
                    className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-[#0F2922] hover:text-[#0F2922]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Message Owner
                  </button>
                )}
              </div>
            </div>

            {/* Enquiry / Visit Request Form */}
            <form onSubmit={handleBookingSubmit} className="space-y-4">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setRequestType('visit')}
                  className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors ${
                    requestType === 'visit'
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Request Property Visit
                </button>
                <button
                  type="button"
                  onClick={() => setRequestType('enquiry')}
                  className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors ${
                    requestType === 'enquiry'
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Send Rental Enquiry
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Your Name</label>
                  <input
                    type="text"
                    required
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="Full name"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                  <input
                    type="tel"
                    required
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {requestType === 'visit' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Preferred Visit Date
                    </label>
                    <input
                      type="date"
                      required
                      value={preferredVisitDate}
                      onChange={(e) => setPreferredVisitDate(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                    />
                  </div>
                )}
                <div className={requestType === 'enquiry' ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-medium text-slate-700">
                    Preferred Move-In Date
                  </label>
                  <input
                    type="date"
                    value={preferredMoveIn}
                    onChange={(e) => setPreferredMoveIn(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Message to Owner</label>
                <textarea
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share household details, lease duration, or questions..."
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-[#0F2922] focus:outline-none"
                />
              </div>

              {submitError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {submitError}
                </div>
              )}

              {submitSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-medium">
                    Request submitted and sent to {property.owner_name}.
                  </p>
                  <div className="mt-2 flex gap-3">
                    <Link to="/tenant" className="font-semibold underline">
                      Track Request
                    </Link>
                    <Link to={`/messages?conv=${submitSuccess}`} className="font-semibold underline">
                      Open Live Chat
                    </Link>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F2922] px-4 text-sm font-medium text-white transition-colors hover:bg-[#173d33] disabled:opacity-60"
              >
                <Calendar className="h-4 w-4" />
                {submitting
                  ? 'Sending...'
                  : requestType === 'visit'
                    ? 'Submit Visit Request'
                    : 'Send Rental Enquiry'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
