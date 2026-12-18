import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'rentnest.db');
export const UPLOAD_ROOT = UPLOADS_DIR;

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    password_hash TEXT,
    role TEXT NOT NULL CHECK (role IN ('tenant', 'owner', 'admin')),
    verification_status TEXT NOT NULL DEFAULT 'unsubmitted' CHECK (verification_status IN ('unsubmitted', 'pending', 'approved', 'rejected')),
    verification_doc_ref TEXT NOT NULL DEFAULT '',
    verification_notes TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    is_showcase INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS properties (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('residential', 'commercial', 'land')),
    listing_type TEXT NOT NULL CHECK (listing_type IN ('rent', 'sale')),
    bhk TEXT NOT NULL,
    furnishing TEXT NOT NULL CHECK (furnishing IN ('fully_furnished', 'semi_furnished', 'unfurnished', 'na')),
    carpet_area INTEGER NOT NULL,
    rent_amount INTEGER NOT NULL,
    security_deposit INTEGER NOT NULL DEFAULT 0,
    maintenance_charges INTEGER NOT NULL DEFAULT 0,
    address TEXT NOT NULL,
    locality TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    contact_phone TEXT NOT NULL,
    amenities TEXT NOT NULL DEFAULT '[]',
    images TEXT NOT NULL DEFAULT '[]',
    availability TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'occupied', 'unavailable')),
    verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'approved', 'rejected')),
    verification_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wishlists (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(tenant_id, property_id)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_type TEXT NOT NULL CHECK (request_type IN ('enquiry', 'visit')),
    tenant_name TEXT NOT NULL,
    tenant_phone TEXT NOT NULL,
    preferred_move_in TEXT NOT NULL DEFAULT '',
    preferred_visit_date TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'scheduled', 'approved', 'rejected', 'cancelled')),
    owner_response TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_message_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(property_id, tenant_id, owner_id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

export function seedCatalogIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM properties').get() as { cnt: number };
  if (countRow.cnt > 0) {
    return;
  }

  const now = new Date().toISOString();

  // Showcase property owners have NULL password_hash (cannot be signed into as accounts)
  const owners = [
    {
      id: 'showcase-owner-1',
      name: 'Arjun Deshmukh',
      email: 'arjun.deshmukh@showcase.rentnest.local',
      phone: '+91 98450 11204',
      city: 'Bengaluru',
      docRef: 'RERA-KA-2025-88412 · Aadhaar & Title Verified',
    },
    {
      id: 'showcase-owner-2',
      name: 'Meera Nair Properties',
      email: 'meera.nair@showcase.rentnest.local',
      phone: '+91 98201 44519',
      city: 'Mumbai',
      docRef: 'MH-RERA-2024-51903 · Corporate Lease Deed Verified',
    },
    {
      id: 'showcase-owner-3',
      name: 'Vikramaditya Estates',
      email: 'vikram.estates@showcase.rentnest.local',
      phone: '+91 99104 77820',
      city: 'Pune',
      docRef: 'PN-ESTATE-2025-19044 · Land Registry & Tax Verified',
    },
  ];

  const insertOwner = db.prepare(`
    INSERT OR IGNORE INTO users (
      id, name, email, phone, password_hash, role, verification_status,
      verification_doc_ref, verification_notes, city, is_showcase, created_at
    ) VALUES (?, ?, ?, ?, NULL, 'owner', 'approved', ?, 'Verified showcase landlord', ?, 1, ?)
  `);

  for (const owner of owners) {
    insertOwner.run(owner.id, owner.name, owner.email, owner.phone, owner.docRef, owner.city, now);
  }

  const properties = [
    {
      id: 'prop-skyline-indiranagar',
      owner_id: 'showcase-owner-1',
      title: 'Sunlit 3 BHK Corner Residence at The Meridian',
      description:
        'Floor-to-ceiling low-emissivity glazing overlooking tree-lined Indiranagar avenues. Features engineered European white oak flooring, modular utility kitchen, acoustic double-glazed bedrooms, and two covered EV-ready parking bays.',
      category: 'residential',
      listing_type: 'rent',
      bhk: '3 BHK',
      furnishing: 'semi_furnished',
      carpet_area: 1840,
      rent_amount: 68000,
      security_deposit: 250000,
      maintenance_charges: 5500,
      address: '42, 12th Main Road, HAL 2nd Stage',
      locality: 'Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      contact_phone: '+91 98450 11204',
      amenities: [
        '24/7 Security',
        'Covered Parking',
        'EV Charging',
        'Power Backup',
        'Landscaped Courtyard',
        'Gymnasium',
        'Lift Access',
      ],
      images: [
        '/src/assets/images/prop_skyline_apartment_1797533906800.jpg',
        '/src/assets/images/hero_modern_residence_1797533906501.jpg',
      ],
      availability: 'available',
    },
    {
      id: 'prop-villa-jubilee',
      owner_id: 'showcase-owner-1',
      title: 'Teak & Concrete 4 BHK Courtyard Villa',
      description:
        'Architectural standalone residence set in a quiet gated enclave with private landscaped lawn, shaded teak pergola terrace, solar water heating, dedicated home office wing, and maid quarters.',
      category: 'residential',
      listing_type: 'rent',
      bhk: '4+ BHK',
      furnishing: 'fully_furnished',
      carpet_area: 3420,
      rent_amount: 145000,
      security_deposit: 600000,
      maintenance_charges: 8500,
      address: 'Plot 18, Road No. 45, Jubilee Enclave',
      locality: 'Jubilee Hills',
      city: 'Hyderabad',
      state: 'Telangana',
      contact_phone: '+91 98450 11204',
      amenities: [
        'Private Lawn',
        'Covered Parking',
        'Power Backup',
        '24/7 Security',
        'Solar Heating',
        'Pet Friendly',
      ],
      images: ['/src/assets/images/prop_villa_courtyard_1797533907872.jpg'],
      availability: 'available',
    },
    {
      id: 'prop-office-bkc',
      owner_id: 'showcase-owner-2',
      title: 'Grade-A Acoustic Commercial Studio Suite',
      description:
        'Turnkey 38-seat corporate floorplate inside a LEED Gold commercial tower. Includes frameless glass boardroom, acoustic oak wall baffles, dedicated server closet, high-speed fiber risers, and pantry lounge.',
      category: 'commercial',
      listing_type: 'rent',
      bhk: 'Commercial Suite',
      furnishing: 'fully_furnished',
      carpet_area: 2650,
      rent_amount: 215000,
      security_deposit: 900000,
      maintenance_charges: 18000,
      address: 'Level 9, North Crescent Commercial Tower, G Block',
      locality: 'Bandra Kurla Complex',
      city: 'Mumbai',
      state: 'Maharashtra',
      contact_phone: '+91 98201 44519',
      amenities: [
        'Conference Room',
        'Fiber Internet Ready',
        'Central AC',
        '24/7 Security',
        'Cafeteria Access',
        'Lift Access',
        'Power Backup',
      ],
      images: ['/src/assets/images/prop_commercial_office_1797533907756.jpg'],
      availability: 'available',
    },
    {
      id: 'prop-loft-bandra',
      owner_id: 'showcase-owner-2',
      title: 'Walnut & Quartz 1 BHK Urban Loft',
      description:
        'Thoughtfully proportioned city residence tailored for professionals. Complete with custom walnut millwork, quartz breakfast island, Bosch kitchen appliances, blackout linen drapery, and balcony planters.',
      category: 'residential',
      listing_type: 'rent',
      bhk: '1 BHK',
      furnishing: 'fully_furnished',
      carpet_area: 680,
      rent_amount: 44000,
      security_deposit: 150000,
      maintenance_charges: 3200,
      address: '304, Pali Crest Apartments, 16th Road',
      locality: 'Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      contact_phone: '+91 98201 44519',
      amenities: [
        'Modular Kitchen',
        'Air Conditioning',
        'High-Speed Wi-Fi',
        'Lift Access',
        '24/7 Security',
      ],
      images: ['/src/assets/images/prop_studio_loft_1797533909740.jpg'],
      availability: 'available',
    },
    {
      id: 'prop-meridian-2bhk-sale',
      owner_id: 'showcase-owner-3',
      title: '2 BHK Courtyard-Facing Residence at Koregaon Park',
      description:
        'Rare resale opportunity in a low-density limestone and cedar residential complex. Unobstructed central pond and garden vista, cross-ventilated layout, and immediate clear title possession.',
      category: 'residential',
      listing_type: 'sale',
      bhk: '2 BHK',
      furnishing: 'semi_furnished',
      carpet_area: 1280,
      rent_amount: 16500000,
      security_deposit: 0,
      maintenance_charges: 4800,
      address: '702, The Meridian Residences, Lane 7',
      locality: 'Koregaon Park',
      city: 'Pune',
      state: 'Maharashtra',
      contact_phone: '+91 99104 77820',
      amenities: [
        'Landscaped Courtyard',
        'Covered Parking',
        'Clubhouse',
        '24/7 Security',
        'Rainwater Harvesting',
        'Lift Access',
      ],
      images: [
        '/src/assets/images/hero_modern_residence_1797533906501.jpg',
        '/src/assets/images/prop_skyline_apartment_1797533906800.jpg',
      ],
      availability: 'available',
    },
    {
      id: 'prop-plot-sarjapur',
      owner_id: 'showcase-owner-3',
      title: 'East-Facing Gated Corner Residential Land Plot',
      description:
        'Ready-to-build RERA-approved corner residential plot in a mature tree-lined gated layout with underground cabling, stone-paved 40ft internal avenues, and municipal water connection.',
      category: 'land',
      listing_type: 'sale',
      bhk: 'Plot',
      furnishing: 'na',
      carpet_area: 2400,
      rent_amount: 19200000,
      security_deposit: 0,
      maintenance_charges: 2500,
      address: 'Corner Plot 114, Oakridge Meadows',
      locality: 'Sarjapur Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      contact_phone: '+91 99104 77820',
      amenities: [
        'Gated Community',
        'Underground Utilities',
        'Paved Avenue',
        '24/7 Security',
        'Park Facing',
      ],
      images: ['/src/assets/images/prop_land_plot_1797533908963.jpg'],
      availability: 'available',
    },
  ];

  const insertProp = db.prepare(`
    INSERT INTO properties (
      id, owner_id, title, description, category, listing_type, bhk, furnishing,
      carpet_area, rent_amount, security_deposit, maintenance_charges,
      address, locality, city, state, contact_phone, amenities, images,
      availability, verification_status, verification_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'Verified showcase listing', ?, ?)
  `);

  for (const p of properties) {
    insertProp.run(
      p.id,
      p.owner_id,
      p.title,
      p.description,
      p.category,
      p.listing_type,
      p.bhk,
      p.furnishing,
      p.carpet_area,
      p.rent_amount,
      p.security_deposit,
      p.maintenance_charges,
      p.address,
      p.locality,
      p.city,
      p.state,
      p.contact_phone,
      JSON.stringify(p.amenities),
      JSON.stringify(p.images),
      p.availability,
      now,
      now
    );
  }
}

export function newId(): string {
  return crypto.randomUUID();
}
