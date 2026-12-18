import { useCallback, useEffect, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { PropertyCard } from '../components/PropertyCard';
import { api, extractErrorMessage } from '../lib/api';
import type { PropertyItem } from '../types/rentnest';

interface FilterState {
  q: string;
  city: string;
  locality: string;
  category: string;
  listing_type: string;
  bhk: string;
  furnishing: string;
  availability: string;
  minPrice: string;
  maxPrice: string;
}

const INITIAL_FILTERS: FilterState = {
  q: '',
  city: '',
  locality: '',
  category: '',
  listing_type: '',
  bhk: '',
  furnishing: '',
  availability: '',
  minPrice: '',
  maxPrice: '',
};

export function HomePage() {
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const fetchMeta = useCallback(async () => {
    try {
      const res = await api.get<{ cities: string[] }>('/properties/meta');
      setCities(res.data.cities);
    } catch {
      // ignore meta error
    }
  }, []);

  const fetchProperties = useCallback(async (activeFilters: FilterState) => {
    setLoading(true);
    setError('');
    try {
      const params: Record<string, string> = {};
      (Object.keys(activeFilters) as (keyof FilterState)[]).forEach((key) => {
        if (activeFilters[key].trim()) {
          params[key] = activeFilters[key].trim();
        }
      });
      const res = await api.get<{ properties: PropertyItem[] }>('/properties', { params });
      setProperties(res.data.properties);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load properties.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMeta();
    fetchProperties(INITIAL_FILTERS);
  }, [fetchMeta, fetchProperties]);

  const updateFilter = (key: keyof FilterState, value: string) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    fetchProperties(next);
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchProperties(filters);
    const el = document.getElementById('listings-catalog');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    fetchProperties(INITIAL_FILTERS);
  };

  const activeFilterCount = Object.values(filters).filter((v) => v.trim() !== '').length;

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Architectural Split Hero */}
      <section className="mx-auto max-w-7xl px-4 pb-8 pt-8 sm:px-6 lg:px-8 lg:pt-12">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 lg:col-span-6 lg:p-10">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#0F2922]">
                Verified Property Marketplace
              </p>
              <h1
                className="mt-4 font-display font-bold tracking-tight text-slate-950"
                style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.25rem)', lineHeight: 1.12, textWrap: 'balance' }}
              >
                Rent and acquire verified properties without broker friction.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                Explore administrator-verified residential homes, commercial suites, and gated land
                plots with transparent rent, security deposit, and maintenance terms, plus instant
                owner messaging and visit scheduling.
              </p>
            </div>

            <form onSubmit={handleHeroSearch} className="mt-8 space-y-3 border-t border-slate-100 pt-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="relative sm:col-span-6">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={filters.q}
                    onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
                    placeholder="Locality, landmark, or keyword..."
                    aria-label="Search keywords"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2922] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={filters.city}
                    onChange={(e) => updateFilter('city', e.target.value)}
                    aria-label="Select city"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0F2922] focus:outline-none"
                  >
                    <option value="">All Cities</option>
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="h-11 w-full rounded-lg bg-[#0F2922] px-4 text-sm font-medium text-white transition-colors hover:bg-[#173d33] whitespace-nowrap"
                  >
                    Search
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:col-span-6">
            <img
              src="/src/assets/images/hero_modern_residence_1797533906501.jpg"
              alt="Sunlit contemporary apartment complex with landscaped courtyard"
              referrerPolicy="no-referrer"
              className="aspect-[16/9] h-full w-full object-cover lg:aspect-auto"
            />
          </div>
        </div>

        {/* Full-Width 4-Column Summary Strip below Hero Split */}
        <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
          <div className="border-slate-100 sm:border-r sm:pr-4">
            <div className="text-xs font-medium text-slate-500">Verified Listings</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
              {properties.length}
            </div>
          </div>
          <div className="border-slate-100 sm:border-r sm:pr-4">
            <div className="text-xs font-medium text-slate-500">Active Cities</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
              {cities.length}
            </div>
          </div>
          <div className="border-slate-100 sm:border-r sm:pr-4">
            <div className="text-xs font-medium text-slate-500">Property Categories</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
              3
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Direct Owner Chat</div>
            <div className="mt-1 font-display text-lg font-semibold text-[#0F2922]">
              Real-Time Messaging
            </div>
          </div>
        </div>
      </section>

      {/* Listings & Discovery Section */}
      <section id="listings-catalog" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950">
              Verified Properties
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Filter by category, listing type, BHK configuration, furnishing, and budget.
            </p>
          </div>

          {/* Primary Segmented Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {[
                { label: 'All', val: '' },
                { label: 'Residential', val: 'residential' },
                { label: 'Commercial', val: 'commercial' },
                { label: 'Land / Plot', val: 'land' },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => updateFilter('category', item.val)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filters.category === item.val
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {[
                { label: 'Rent & Sale', val: '' },
                { label: 'Rent', val: 'rent' },
                { label: 'Sale', val: 'sale' },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => updateFilter('listing_type', item.val)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filters.listing_type === item.val
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400 hover:text-slate-950 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              More Filters
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="flex min-h-[38px] items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Clear ({activeFilterCount})
              </button>
            )}
          </div>
        </div>

        {/* Expanded Filter Panel */}
        {showAdvanced && (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="block text-xs font-medium text-slate-600">Locality</label>
              <input
                type="text"
                value={filters.locality}
                onChange={(e) => updateFilter('locality', e.target.value)}
                placeholder="e.g. Indiranagar"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">BHK / Config</label>
              <select
                value={filters.bhk}
                onChange={(e) => updateFilter('bhk', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              >
                <option value="">Any Configuration</option>
                <option value="1 BHK">1 BHK</option>
                <option value="2 BHK">2 BHK</option>
                <option value="3 BHK">3 BHK</option>
                <option value="4+ BHK">4+ BHK</option>
                <option value="Commercial Suite">Commercial Suite</option>
                <option value="Plot">Plot</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Furnishing</label>
              <select
                value={filters.furnishing}
                onChange={(e) => updateFilter('furnishing', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              >
                <option value="">Any Furnishing</option>
                <option value="fully_furnished">Fully Furnished</option>
                <option value="semi_furnished">Semi-Furnished</option>
                <option value="unfurnished">Unfurnished</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Availability</label>
              <select
                value={filters.availability}
                onChange={(e) => updateFilter('availability', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              >
                <option value="">All Statuses</option>
                <option value="available">Available Now</option>
                <option value="occupied">Occupied</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Min Price (₹)</label>
              <input
                type="number"
                min={0}
                value={filters.minPrice}
                onChange={(e) => updateFilter('minPrice', e.target.value)}
                placeholder="0"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm tabular-nums focus:border-[#0F2922] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Max Price (₹)</label>
              <input
                type="number"
                min={0}
                value={filters.maxPrice}
                onChange={(e) => updateFilter('maxPrice', e.target.value)}
                placeholder="Any"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm tabular-nums focus:border-[#0F2922] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Loading Skeleton Grid */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="aspect-[4/3] w-full animate-pulse bg-slate-200" />
                <div className="space-y-3 p-5">
                  <div className="h-3 w-2/3 animate-pulse rounded bg-slate-200" />
                  <div className="h-5 w-4/5 animate-pulse rounded bg-slate-200" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        ) : properties.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              No matching properties found
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Adjust your location, category, or price range filters to inspect available listings.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 rounded-lg bg-[#0F2922] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d33]"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {properties.map((property) => (
              <PropertyCard key={property.id} property={property} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
