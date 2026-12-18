export type UserRole = 'tenant' | 'owner' | 'admin';

export type OwnerVerificationStatus = 'unsubmitted' | 'pending' | 'approved' | 'rejected';

export type PropertyCategory = 'residential' | 'commercial' | 'land';

export type ListingType = 'rent' | 'sale';

export type FurnishingStatus = 'fully_furnished' | 'semi_furnished' | 'unfurnished' | 'na';

export type AvailabilityStatus = 'available' | 'occupied' | 'unavailable';

export type PropertyVerificationStatus = 'pending' | 'approved' | 'rejected';

export type BookingRequestType = 'enquiry' | 'visit';

export type BookingStatus =
  | 'pending'
  | 'reviewed'
  | 'scheduled'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  verification_status: OwnerVerificationStatus;
  verification_doc_ref: string;
  verification_notes: string;
  city: string;
  is_showcase: number;
  created_at: string;
}

export interface PropertyItem {
  id: string;
  owner_id: string;
  owner_name?: string;
  owner_verification_status?: OwnerVerificationStatus;
  title: string;
  description: string;
  category: PropertyCategory;
  listing_type: ListingType;
  bhk: string;
  furnishing: FurnishingStatus;
  carpet_area: number;
  rent_amount: number;
  security_deposit: number;
  maintenance_charges: number;
  address: string;
  locality: string;
  city: string;
  state: string;
  contact_phone: string;
  amenities: string[];
  images: string[];
  availability: AvailabilityStatus;
  verification_status: PropertyVerificationStatus;
  verification_notes: string;
  created_at: string;
  updated_at: string;
}

export interface BookingItem {
  id: string;
  property_id: string;
  property_title?: string;
  property_city?: string;
  property_locality?: string;
  property_rent_amount?: number;
  property_listing_type?: ListingType;
  property_image?: string;
  tenant_id: string;
  owner_id: string;
  owner_name?: string;
  request_type: BookingRequestType;
  tenant_name: string;
  tenant_phone: string;
  preferred_move_in: string;
  preferred_visit_date: string;
  message: string;
  status: BookingStatus;
  owner_response: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationItem {
  id: string;
  property_id: string;
  property_title: string;
  property_city: string;
  property_image: string;
  tenant_id: string;
  tenant_name: string;
  owner_id: string;
  owner_name: string;
  owner_verification_status: OwnerVerificationStatus;
  last_message: string | null;
  last_message_at: string;
  unread_count: number;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name?: string;
  body: string;
  is_read: number;
  created_at: string;
}

export interface AdminStats {
  totalUsers: number;
  tenantsCount: number;
  ownersCount: number;
  pendingOwnerVerifications: number;
  totalProperties: number;
  approvedProperties: number;
  pendingProperties: number;
  rejectedProperties: number;
  totalBookings: number;
  pendingBookings: number;
  totalConversations: number;
}
