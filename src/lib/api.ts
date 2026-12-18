import axios from 'axios';
import type {
  AvailabilityStatus,
  BookingStatus,
  FurnishingStatus,
  ListingType,
  OwnerVerificationStatus,
  PropertyCategory,
  PropertyVerificationStatus,
} from '../types/rentnest';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export const api = axios.create({
  baseURL: '/api',
});

api.interceptors.request.use((config) => {
  if (memoryToken) {
    config.headers.Authorization = `Bearer ${memoryToken}`;
  }
  return config;
});

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { error?: string } | undefined)?.error;
    if (msg) return msg;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function formatINR(amount: number, listingType?: ListingType): string {
  if (!Number.isFinite(amount)) return '—';
  if (listingType === 'sale') {
    if (amount >= 10000000) {
      return `₹${(amount / 10000000).toFixed(2)} Cr`;
    }
    if (amount >= 100000) {
      return `₹${(amount / 100000).toFixed(2)} L`;
    }
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCategory(cat: PropertyCategory): string {
  if (cat === 'residential') return 'Residential';
  if (cat === 'commercial') return 'Commercial';
  return 'Land / Plot';
}

export function formatListingType(type: ListingType): string {
  return type === 'rent' ? 'For Rent' : 'For Sale';
}

export function formatFurnishing(status: FurnishingStatus): string {
  if (status === 'fully_furnished') return 'Fully Furnished';
  if (status === 'semi_furnished') return 'Semi-Furnished';
  if (status === 'unfurnished') return 'Unfurnished';
  return 'Not Applicable';
}

export function formatAvailability(status: AvailabilityStatus): string {
  if (status === 'available') return 'Available';
  if (status === 'occupied') return 'Occupied';
  return 'Unavailable';
}

export function formatVerification(
  status: OwnerVerificationStatus | PropertyVerificationStatus
): string {
  if (status === 'approved') return 'Verified';
  if (status === 'pending') return 'Pending Review';
  if (status === 'rejected') return 'Rejected';
  return 'Not Submitted';
}

export function formatBookingStatus(status: BookingStatus): string {
  if (status === 'pending') return 'Pending';
  if (status === 'reviewed') return 'Reviewed';
  if (status === 'scheduled') return 'Visit Scheduled';
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Declined';
  return 'Cancelled';
}
