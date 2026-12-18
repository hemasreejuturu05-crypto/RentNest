import React, { useState } from 'react';
import { Building2, Heart, MapPin } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  formatAvailability,
  formatCategory,
  formatFurnishing,
  formatINR,
  formatListingType,
} from '../lib/api';
import type { PropertyItem } from '../types/rentnest';

interface PropertyCardProps {
  property: PropertyItem;
}

export function PropertyCard({ property }: PropertyCardProps) {
  const { user, wishlistIds, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const [imgFailed, setImgFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const isSaved = wishlistIds.has(property.id);
  const primaryImage = property.images[0] || '';

  const handleWishlistClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate('/auth?role=tenant');
      return;
    }
    if (user.role !== 'tenant') {
      return;
    }
    setSaving(true);
    try {
      await toggleWishlist(property.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Link
      to={`/properties/${property.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:border-slate-300"
    >
      {/* 4:3 Architectural Image Frame */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {primaryImage && !imgFailed ? (
          <img
            src={primaryImage}
            alt={property.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-6 text-center">
            <Building2 className="mb-2 h-8 w-8 text-slate-400" />
            <span className="text-xs font-medium text-slate-500">{property.title}</span>
          </div>
        )}

        {(!user || user.role === 'tenant') && (
          <button
            type="button"
            disabled={saving}
            onClick={handleWishlistClick}
            aria-label={isSaved ? 'Remove from saved properties' : 'Save property to wishlist'}
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-lg bg-white/95 text-slate-700 shadow-sm transition-colors hover:bg-white hover:text-[#0F2922] focus-visible:outline-2 focus-visible:outline-[#0F2922]"
          >
            <Heart
              className={`h-4 w-4 ${isSaved ? 'fill-[#0F2922] text-[#0F2922]' : 'text-slate-600'}`}
            />
          </button>
        )}
      </div>

      {/* Zero-pill clean unboxed metadata */}
      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
            <span>{formatCategory(property.category)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatListingType(property.listing_type)}</span>
            <span aria-hidden="true">·</span>
            <span>{property.bhk}</span>
            {property.furnishing !== 'na' && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatFurnishing(property.furnishing)}</span>
              </>
            )}
          </div>

          <h3 className="mt-2 font-display text-base font-semibold leading-snug text-slate-900 line-clamp-2 group-hover:text-[#0F2922]">
            {property.title}
          </h3>

          <div className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">
              {property.locality}, {property.city}
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-3.5">
          <div>
            <div className="font-mono text-base font-semibold text-slate-950 tabular-nums">
              {formatINR(property.rent_amount, property.listing_type)}
              {property.listing_type === 'rent' && (
                <span className="font-sans text-xs font-normal text-slate-500"> / mo</span>
              )}
            </div>
            {property.listing_type === 'rent' && property.security_deposit > 0 && (
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                Deposit {formatINR(property.security_deposit, 'rent')}
              </div>
            )}
          </div>

          <div className="text-right">
            <div className="font-mono text-xs font-medium text-slate-700 tabular-nums">
              {property.carpet_area.toLocaleString('en-IN')} sq ft
            </div>
            <div
              className={`mt-0.5 text-xs font-medium ${
                property.availability === 'available'
                  ? 'text-emerald-700'
                  : property.availability === 'occupied'
                    ? 'text-amber-700'
                    : 'text-slate-500'
              }`}
            >
              {formatAvailability(property.availability)}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
