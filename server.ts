import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import {
  getUserById,
  isValidImageUrl,
  optionalAuth,
  requireAuth,
  requireRole,
  signToken,
  verifyToken,
  type AuthedRequest,
} from './server/auth.ts';
import { db, newId, seedCatalogIfEmpty, UPLOAD_ROOT } from './server/db.ts';
import type {
  AvailabilityStatus,
  BookingRequestType,
  BookingStatus,
  FurnishingStatus,
  ListingType,
  OwnerVerificationStatus,
  PropertyCategory,
  PropertyItem,
  PropertyVerificationStatus,
  UserRole,
} from './src/types/rentnest.ts';

seedCatalogIfEmpty();

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: false,
  },
});

app.use(express.json({ limit: '8mb' }));

// Safely serve uploaded property photos with strict path confinement
app.get('/uploads/:filename', (req, res) => {
  const filename = path.basename(req.params.filename || '');
  if (!/^[a-f0-9-]+\.(png|jpe?g|webp)$/i.test(filename)) {
    res.status(400).json({ error: 'Invalid file reference.' });
    return;
  }
  const resolved = path.resolve(UPLOAD_ROOT, filename);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.sendFile(resolved);
});

interface RawPropertyRow {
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
  amenities: string;
  images: string;
  availability: AvailabilityStatus;
  verification_status: PropertyVerificationStatus;
  verification_notes: string;
  created_at: string;
  updated_at: string;
}

function hydrateProperty(row: RawPropertyRow): PropertyItem {
  let amenities: string[] = [];
  let images: string[] = [];
  try {
    amenities = JSON.parse(row.amenities || '[]');
  } catch {
    amenities = [];
  }
  try {
    images = JSON.parse(row.images || '[]');
  } catch {
    images = [];
  }
  return {
    ...row,
    amenities: Array.isArray(amenities) ? amenities : [],
    images: Array.isArray(images) ? images : [],
  };
}

function normalizeEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function cleanStr(val: unknown, maxLen = 500): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function parseIntSafe(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : fallback;
}

// ==========================================
// AUTHENTICATION & ADMIN BOOTSTRAP ROUTES
// ==========================================

app.get('/api/auth/admin-status', (_req, res) => {
  const adminRow = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as
    | { id: string }
    | undefined;
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  res.json({
    needsAdminSetup: !adminRow && !envPasscode,
    hasAdminAccount: Boolean(adminRow),
    envPasscodeConfigured: Boolean(envPasscode),
  });
});

app.post('/api/auth/setup-admin', (req, res) => {
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as
    | { id: string }
    | undefined;
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

  if (existingAdmin) {
    res.status(403).json({ error: 'Administrator account has already been claimed.' });
    return;
  }

  const name = cleanStr(req.body?.name, 120) || 'Platform Administrator';
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (envPasscode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ error: 'Valid server ADMIN_PASSCODE is required.' });
      return;
    }
  }

  if (!email || !email.includes('@') || password.length < 8) {
    res.status(400).json({ error: 'Valid email and password (min 8 characters) are required.' });
    return;
  }

  const duplicate = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (duplicate) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = newId();
  const passwordHash = bcrypt.hashSync(password, 10);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (
      id, name, email, phone, password_hash, role, verification_status,
      verification_doc_ref, verification_notes, city, is_showcase, created_at
    ) VALUES (?, ?, ?, '', ?, 'admin', 'approved', 'System Administrator', '', '', 0, ?)
  `).run(id, name, email, passwordHash, now);

  const user = getUserById(id)!;
  const token = signToken({ id: user.id, role: user.role });
  res.status(201).json({ token, user });
});

app.post('/api/auth/admin-login', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

  // If ADMIN_PASSCODE is configured, verify it via timing-safe comparison
  if (envPasscode && passcode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      let adminRow = db
        .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
        .get() as { id: string } | undefined;
      if (!adminRow) {
        const id = newId();
        const adminEmail = email && email.includes('@') ? email : 'admin@rentnest.local';
        const fallbackHash = password.length >= 8 ? bcrypt.hashSync(password, 10) : null;
        db.prepare(`
          INSERT INTO users (
            id, name, email, phone, password_hash, role, verification_status,
            verification_doc_ref, verification_notes, city, is_showcase, created_at
          ) VALUES (?, 'Platform Administrator', ?, '', ?, 'admin', 'approved', 'ENV Passcode Verified', '', '', 0, ?)
        `).run(id, adminEmail, fallbackHash, new Date().toISOString());
        adminRow = { id };
      }
      const user = getUserById(adminRow.id)!;
      const token = signToken({ id: user.id, role: user.role });
      res.json({ token, user });
      return;
    }
    res.status(401).json({ error: 'Invalid administrator passcode.' });
    return;
  }

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare("SELECT id, password_hash, role FROM users WHERE email = ? AND role = 'admin'")
    .get(email) as { id: string; password_hash: string | null; role: UserRole } | undefined;

  if (!row || !row.password_hash || !bcrypt.compareSync(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const user = getUserById(row.id)!;
  const token = signToken({ id: user.id, role: user.role });
  res.json({ token, user });
});

app.post('/api/auth/register', (req, res) => {
  const name = cleanStr(req.body?.name, 120);
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const phone = cleanStr(req.body?.phone, 30);
  const city = cleanStr(req.body?.city, 80);
  const role = req.body?.role === 'owner' ? 'owner' : req.body?.role === 'tenant' ? 'tenant' : null;

  if (!role) {
    res.status(400).json({ error: 'Account role must be tenant or owner.' });
    return;
  }
  if (!name || !email || !email.includes('@')) {
    res.status(400).json({ error: 'Please provide a valid full name and email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = newId();
  const passwordHash = bcrypt.hashSync(password, 10);
  const verificationStatus: OwnerVerificationStatus = role === 'tenant' ? 'approved' : 'unsubmitted';
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (
      id, name, email, phone, password_hash, role, verification_status,
      verification_doc_ref, verification_notes, city, is_showcase, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '', ?, 0, ?)
  `).run(id, name, email, phone, passwordHash, role, verificationStatus, city, now);

  const user = getUserById(id)!;
  const token = signToken({ id: user.id, role: user.role });
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expectedRole = req.body?.expectedRole as UserRole | undefined;

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare('SELECT id, password_hash, role FROM users WHERE email = ?')
    .get(email) as { id: string; password_hash: string | null; role: UserRole } | undefined;

  if (!row || !row.password_hash || !bcrypt.compareSync(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (expectedRole && row.role !== expectedRole) {
    res.status(403).json({
      error: `This account is registered as a ${row.role}. Please switch to the ${row.role} sign-in tab.`,
    });
    return;
  }

  const user = getUserById(row.id)!;
  const token = signToken({ id: user.id, role: user.role });
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

// ==========================================
// IMAGE UPLOAD ROUTE (OWNER / ADMIN)
// ==========================================

app.post('/api/uploads/image', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.' });
    return;
  }
  const mime = match[1];
  const base64 = match[2];
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'Image size must be under 4 MB.' });
    return;
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const dest = path.resolve(UPLOAD_ROOT, filename);
  if (!dest.startsWith(UPLOAD_ROOT + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }

  fs.writeFileSync(dest, buffer);
  res.status(201).json({ url: `/uploads/${filename}` });
});

// ==========================================
// PUBLIC & TENANT PROPERTY DISCOVERY ROUTES
// ==========================================

app.get('/api/properties/meta', (_req, res) => {
  const cities = db
    .prepare(
      `SELECT DISTINCT p.city FROM properties p
       JOIN users u ON u.id = p.owner_id
       WHERE p.verification_status = 'approved' AND u.verification_status = 'approved'
       ORDER BY p.city ASC`
    )
    .all() as { city: string }[];

  const localities = db
    .prepare(
      `SELECT DISTINCT p.locality, p.city FROM properties p
       JOIN users u ON u.id = p.owner_id
       WHERE p.verification_status = 'approved' AND u.verification_status = 'approved'
       ORDER BY p.locality ASC`
    )
    .all() as { locality: string; city: string }[];

  const counts = db
    .prepare(
      `SELECT p.category, COUNT(*) as count FROM properties p
       JOIN users u ON u.id = p.owner_id
       WHERE p.verification_status = 'approved' AND u.verification_status = 'approved'
       GROUP BY p.category`
    )
    .all() as { category: string; count: number }[];

  res.json({
    cities: cities.map((c) => c.city),
    localities,
    categoryCounts: counts,
  });
});

app.get('/api/properties', (req, res) => {
  const q = cleanStr(req.query.q, 120).toLowerCase();
  const city = cleanStr(req.query.city, 80);
  const locality = cleanStr(req.query.locality, 80);
  const category = cleanStr(req.query.category, 30);
  const listingType = cleanStr(req.query.listing_type, 20);
  const bhk = cleanStr(req.query.bhk, 30);
  const furnishing = cleanStr(req.query.furnishing, 30);
  const availability = cleanStr(req.query.availability, 30);
  const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
  const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;

  const conditions: string[] = [
    "p.verification_status = 'approved'",
    "u.verification_status = 'approved'",
  ];
  const params: (string | number)[] = [];

  if (q) {
    conditions.push(
      '(LOWER(p.title) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(p.locality) LIKE ? OR LOWER(p.city) LIKE ? OR LOWER(p.address) LIKE ?)'
    );
    const pattern = `%${q}%`;
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  if (city) {
    conditions.push('LOWER(p.city) = LOWER(?)');
    params.push(city);
  }
  if (locality) {
    conditions.push('LOWER(p.locality) LIKE LOWER(?)');
    params.push(`%${locality}%`);
  }
  if (category && ['residential', 'commercial', 'land'].includes(category)) {
    conditions.push('p.category = ?');
    params.push(category);
  }
  if (listingType && ['rent', 'sale'].includes(listingType)) {
    conditions.push('p.listing_type = ?');
    params.push(listingType);
  }
  if (bhk) {
    conditions.push('p.bhk = ?');
    params.push(bhk);
  }
  if (furnishing && ['fully_furnished', 'semi_furnished', 'unfurnished', 'na'].includes(furnishing)) {
    conditions.push('p.furnishing = ?');
    params.push(furnishing);
  }
  if (availability && ['available', 'occupied', 'unavailable'].includes(availability)) {
    conditions.push('p.availability = ?');
    params.push(availability);
  }
  if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
    conditions.push('p.rent_amount >= ?');
    params.push(minPrice);
  }
  if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice > 0) {
    conditions.push('p.rent_amount <= ?');
    params.push(maxPrice);
  }

  const sql = `
    SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
    FROM properties p
    JOIN users u ON u.id = p.owner_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY p.created_at DESC
  `;

  const rows = db.prepare(sql).all(...params) as unknown as RawPropertyRow[];
  res.json({ properties: rows.map(hydrateProperty) });
});

app.get('/api/properties/:id', optionalAuth, (req: AuthedRequest, res) => {
  const id = cleanStr(req.params.id, 100);
  const row = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM properties p
       JOIN users u ON u.id = p.owner_id
       WHERE p.id = ?`
    )
    .get(id) as unknown as RawPropertyRow | undefined;

  if (!row) {
    res.status(404).json({ error: 'Property listing not found.' });
    return;
  }

  const isPubliclyVisible =
    row.verification_status === 'approved' && row.owner_verification_status === 'approved';
  const isOwnerOrAdmin =
    req.user && (req.user.role === 'admin' || req.user.id === row.owner_id);

  if (!isPubliclyVisible && !isOwnerOrAdmin) {
    res.status(403).json({ error: 'This listing is currently awaiting administrator verification.' });
    return;
  }

  res.json({ property: hydrateProperty(row) });
});

// ==========================================
// PROPERTY OWNER ROUTES
// ==========================================

app.post('/api/owner/verification', requireAuth, requireRole('owner'), (req: AuthedRequest, res) => {
  const docRef = cleanStr(req.body?.verification_doc_ref, 400);
  const phone = cleanStr(req.body?.phone, 30) || req.user!.phone;
  const city = cleanStr(req.body?.city, 80) || req.user!.city;

  if (docRef.length < 5) {
    res.status(400).json({ error: 'Please provide your ID / RERA / ownership reference details.' });
    return;
  }

  db.prepare(
    `UPDATE users
     SET verification_doc_ref = ?, phone = ?, city = ?, verification_status = 'pending', verification_notes = ''
     WHERE id = ?`
  ).run(docRef, phone, city, req.user!.id);

  const updated = getUserById(req.user!.id);
  res.json({ user: updated });
});

app.get('/api/owner/properties', requireAuth, requireRole('owner'), (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM properties p
       JOIN users u ON u.id = p.owner_id
       WHERE p.owner_id = ?
       ORDER BY p.updated_at DESC`
    )
    .all(req.user!.id) as unknown as RawPropertyRow[];
  res.json({ properties: rows.map(hydrateProperty) });
});

app.post('/api/owner/properties', requireAuth, requireRole('owner'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const title = cleanStr(b.title, 160);
  const description = cleanStr(b.description, 2500);
  const category = ['residential', 'commercial', 'land'].includes(b.category)
    ? (b.category as PropertyCategory)
    : null;
  const listingType = ['rent', 'sale'].includes(b.listing_type) ? (b.listing_type as ListingType) : null;
  const bhk = cleanStr(b.bhk, 40) || (category === 'land' ? 'Plot' : '2 BHK');
  const furnishing = ['fully_furnished', 'semi_furnished', 'unfurnished', 'na'].includes(b.furnishing)
    ? (b.furnishing as FurnishingStatus)
    : 'semi_furnished';
  const carpetArea = parseIntSafe(b.carpet_area, 0);
  const rentAmount = parseIntSafe(b.rent_amount, 0);
  const securityDeposit = parseIntSafe(b.security_deposit, 0);
  const maintenanceCharges = parseIntSafe(b.maintenance_charges, 0);
  const address = cleanStr(b.address, 300);
  const locality = cleanStr(b.locality, 100);
  const city = cleanStr(b.city, 80);
  const state = cleanStr(b.state, 80);
  const contactPhone = cleanStr(b.contact_phone, 30) || req.user!.phone;

  if (!title || !description || !category || !listingType || !address || !locality || !city || !state) {
    res.status(400).json({ error: 'All property title, category, and location fields are required.' });
    return;
  }
  if (carpetArea <= 0 || rentAmount <= 0) {
    res.status(400).json({ error: 'Carpet area and rent/price amount must be greater than zero.' });
    return;
  }

  const rawAmenities: unknown[] = Array.isArray(b.amenities) ? b.amenities : [];
  const amenities = rawAmenities
    .map((a) => cleanStr(a, 60))
    .filter(Boolean)
    .slice(0, 20);

  const rawImages: unknown[] = Array.isArray(b.images) ? b.images : [];
  const images = rawImages
    .filter((u): u is string => typeof u === 'string' && isValidImageUrl(u))
    .slice(0, 8);

  if (images.length === 0) {
    const defaultImg =
      category === 'commercial'
        ? '/src/assets/images/prop_commercial_office_1797533907756.jpg'
        : category === 'land'
          ? '/src/assets/images/prop_land_plot_1797533908963.jpg'
          : '/src/assets/images/prop_skyline_apartment_1797533906800.jpg';
    images.push(defaultImg);
  }

  const id = newId();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO properties (
      id, owner_id, title, description, category, listing_type, bhk, furnishing,
      carpet_area, rent_amount, security_deposit, maintenance_charges,
      address, locality, city, state, contact_phone, amenities, images,
      availability, verification_status, verification_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', 'pending', '', ?, ?)
  `).run(
    id,
    req.user!.id,
    title,
    description,
    category,
    listingType,
    bhk,
    furnishing,
    carpetArea,
    rentAmount,
    securityDeposit,
    maintenanceCharges,
    address,
    locality,
    city,
    state,
    contactPhone,
    JSON.stringify(amenities),
    JSON.stringify(images),
    now,
    now
  );

  const created = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = ?`
    )
    .get(id) as unknown as RawPropertyRow;

  res.status(201).json({ property: hydrateProperty(created) });
});

app.patch('/api/owner/properties/:id', requireAuth, requireRole('owner'), (req: AuthedRequest, res) => {
  const id = cleanStr(req.params.id, 100);
  const existing = db.prepare('SELECT * FROM properties WHERE id = ?').get(id) as unknown as
    | RawPropertyRow
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  if (existing.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'You can only update your own property listings.' });
    return;
  }

  const b = req.body || {};
  const title = b.title !== undefined ? cleanStr(b.title, 160) : existing.title;
  const description = b.description !== undefined ? cleanStr(b.description, 2500) : existing.description;
  const category =
    b.category && ['residential', 'commercial', 'land'].includes(b.category)
      ? (b.category as PropertyCategory)
      : existing.category;
  const listingType =
    b.listing_type && ['rent', 'sale'].includes(b.listing_type)
      ? (b.listing_type as ListingType)
      : existing.listing_type;
  const bhk = b.bhk !== undefined ? cleanStr(b.bhk, 40) : existing.bhk;
  const furnishing =
    b.furnishing && ['fully_furnished', 'semi_furnished', 'unfurnished', 'na'].includes(b.furnishing)
      ? (b.furnishing as FurnishingStatus)
      : existing.furnishing;
  const carpetArea = b.carpet_area !== undefined ? parseIntSafe(b.carpet_area, existing.carpet_area) : existing.carpet_area;
  const rentAmount = b.rent_amount !== undefined ? parseIntSafe(b.rent_amount, existing.rent_amount) : existing.rent_amount;
  const securityDeposit =
    b.security_deposit !== undefined ? parseIntSafe(b.security_deposit, existing.security_deposit) : existing.security_deposit;
  const maintenanceCharges =
    b.maintenance_charges !== undefined
      ? parseIntSafe(b.maintenance_charges, existing.maintenance_charges)
      : existing.maintenance_charges;
  const address = b.address !== undefined ? cleanStr(b.address, 300) : existing.address;
  const locality = b.locality !== undefined ? cleanStr(b.locality, 100) : existing.locality;
  const city = b.city !== undefined ? cleanStr(b.city, 80) : existing.city;
  const state = b.state !== undefined ? cleanStr(b.state, 80) : existing.state;
  const contactPhone = b.contact_phone !== undefined ? cleanStr(b.contact_phone, 30) : existing.contact_phone;
  const availability =
    b.availability && ['available', 'occupied', 'unavailable'].includes(b.availability)
      ? (b.availability as AvailabilityStatus)
      : existing.availability;

  let amenitiesJson = existing.amenities;
  if (Array.isArray(b.amenities)) {
    amenitiesJson = JSON.stringify(
      b.amenities
        .map((a: unknown) => cleanStr(a, 60))
        .filter(Boolean)
        .slice(0, 20)
    );
  }

  let imagesJson = existing.images;
  if (Array.isArray(b.images)) {
    const validImgs = b.images.filter((u: unknown): u is string => typeof u === 'string' && isValidImageUrl(u)).slice(0, 8);
    if (validImgs.length > 0) {
      imagesJson = JSON.stringify(validImgs);
    }
  }

  // If previously rejected and owner edits details, resubmit as pending
  const isAvailabilityOnly = Object.keys(b).length === 1 && b.availability !== undefined;
  const nextVerification =
    !isAvailabilityOnly && existing.verification_status === 'rejected'
      ? 'pending'
      : existing.verification_status;

  db.prepare(`
    UPDATE properties SET
      title = ?, description = ?, category = ?, listing_type = ?, bhk = ?, furnishing = ?,
      carpet_area = ?, rent_amount = ?, security_deposit = ?, maintenance_charges = ?,
      address = ?, locality = ?, city = ?, state = ?, contact_phone = ?,
      amenities = ?, images = ?, availability = ?, verification_status = ?, updated_at = ?
    WHERE id = ?
  `).run(
    title,
    description,
    category,
    listingType,
    bhk,
    furnishing,
    carpetArea,
    rentAmount,
    securityDeposit,
    maintenanceCharges,
    address,
    locality,
    city,
    state,
    contactPhone,
    amenitiesJson,
    imagesJson,
    availability,
    nextVerification,
    new Date().toISOString(),
    id
  );

  const updated = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = ?`
    )
    .get(id) as unknown as RawPropertyRow;
  res.json({ property: hydrateProperty(updated) });
});

app.delete('/api/owner/properties/:id', requireAuth, requireRole('owner'), (req: AuthedRequest, res) => {
  const id = cleanStr(req.params.id, 100);
  const existing = db.prepare('SELECT id, owner_id FROM properties WHERE id = ?').get(id) as
    | { id: string; owner_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  if (existing.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'You can only delete your own property listings.' });
    return;
  }
  db.prepare('DELETE FROM properties WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ==========================================
// TENANT WISHLIST ROUTES
// ==========================================

app.get('/api/wishlist', requireAuth, requireRole('tenant'), (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM wishlists w
       JOIN properties p ON p.id = w.property_id
       JOIN users u ON u.id = p.owner_id
       WHERE w.tenant_id = ?
       ORDER BY w.created_at DESC`
    )
    .all(req.user!.id) as unknown as RawPropertyRow[];
  res.json({ properties: rows.map(hydrateProperty) });
});

app.post('/api/wishlist/:propertyId', requireAuth, requireRole('tenant'), (req: AuthedRequest, res) => {
  const propertyId = cleanStr(req.params.propertyId, 100);
  const prop = db.prepare('SELECT id FROM properties WHERE id = ?').get(propertyId);
  if (!prop) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO wishlists (id, tenant_id, property_id, created_at) VALUES (?, ?, ?, ?)').run(
    newId(),
    req.user!.id,
    propertyId,
    new Date().toISOString()
  );
  res.status(201).json({ saved: true });
});

app.delete('/api/wishlist/:propertyId', requireAuth, requireRole('tenant'), (req: AuthedRequest, res) => {
  const propertyId = cleanStr(req.params.propertyId, 100);
  db.prepare('DELETE FROM wishlists WHERE tenant_id = ? AND property_id = ?').run(req.user!.id, propertyId);
  res.json({ saved: false });
});

// ==========================================
// ENQUIRIES & VISIT REQUESTS (BOOKINGS)
// ==========================================

app.get('/api/bookings', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  let sql = '';
  if (user.role === 'tenant') {
    sql = `
      SELECT b.*, p.title as property_title, p.city as property_city, p.locality as property_locality,
             p.rent_amount as property_rent_amount, p.listing_type as property_listing_type,
             p.images as property_images, u.name as owner_name
      FROM bookings b
      JOIN properties p ON p.id = b.property_id
      JOIN users u ON u.id = b.owner_id
      WHERE b.tenant_id = ?
      ORDER BY b.created_at DESC
    `;
  } else if (user.role === 'owner') {
    sql = `
      SELECT b.*, p.title as property_title, p.city as property_city, p.locality as property_locality,
             p.rent_amount as property_rent_amount, p.listing_type as property_listing_type,
             p.images as property_images, u.name as owner_name
      FROM bookings b
      JOIN properties p ON p.id = b.property_id
      JOIN users u ON u.id = b.owner_id
      WHERE b.owner_id = ?
      ORDER BY b.created_at DESC
    `;
  } else {
    res.status(403).json({ error: 'Use /api/admin/bookings for admin access.' });
    return;
  }

  const rows = db.prepare(sql).all(user.id) as Record<string, unknown>[];
  const bookings = rows.map((r) => {
    let firstImage = '';
    try {
      const imgs = JSON.parse(String(r.property_images || '[]'));
      firstImage = Array.isArray(imgs) && imgs[0] ? String(imgs[0]) : '';
    } catch {
      firstImage = '';
    }
    const { property_images: _omit, ...rest } = r;
    return { ...rest, property_image: firstImage };
  });

  res.json({ bookings });
});

app.post('/api/bookings', requireAuth, requireRole('tenant'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const propertyId = cleanStr(b.property_id, 100);
  const requestType = b.request_type === 'visit' ? 'visit' : ('enquiry' as BookingRequestType);
  const tenantName = cleanStr(b.tenant_name, 120) || req.user!.name;
  const tenantPhone = cleanStr(b.tenant_phone, 30) || req.user!.phone;
  const preferredMoveIn = cleanStr(b.preferred_move_in, 40);
  const preferredVisitDate = cleanStr(b.preferred_visit_date, 40);
  const message = cleanStr(b.message, 1500);

  if (!propertyId || !tenantPhone || !message) {
    res.status(400).json({ error: 'Property, contact phone, and message are required.' });
    return;
  }

  const prop = db
    .prepare(
      `SELECT p.id, p.owner_id, p.title, p.verification_status, u.verification_status as owner_status
       FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = ?`
    )
    .get(propertyId) as
    | { id: string; owner_id: string; title: string; verification_status: string; owner_status: string }
    | undefined;

  if (!prop || prop.verification_status !== 'approved' || prop.owner_status !== 'approved') {
    res.status(404).json({ error: 'Verified property listing not found.' });
    return;
  }

  const id = newId();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO bookings (
      id, property_id, tenant_id, owner_id, request_type, tenant_name, tenant_phone,
      preferred_move_in, preferred_visit_date, message, status, owner_response, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)
  `).run(
    id,
    prop.id,
    req.user!.id,
    prop.owner_id,
    requestType,
    tenantName,
    tenantPhone,
    preferredMoveIn,
    preferredVisitDate,
    message,
    now,
    now
  );

  // Also ensure a direct conversation exists for seamless Socket.IO follow-up
  let conv = db
    .prepare('SELECT id FROM conversations WHERE property_id = ? AND tenant_id = ? AND owner_id = ?')
    .get(prop.id, req.user!.id, prop.owner_id) as { id: string } | undefined;

  if (!conv) {
    const convId = newId();
    db.prepare(
      'INSERT INTO conversations (id, property_id, tenant_id, owner_id, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(convId, prop.id, req.user!.id, prop.owner_id, now, now);
    conv = { id: convId };
  }

  const summaryPrefix =
    requestType === 'visit'
      ? `[Visit Request${preferredVisitDate ? ` for ${preferredVisitDate}` : ''}${preferredMoveIn ? ` · Move-in: ${preferredMoveIn}` : ''}] `
      : `[Rental Enquiry${preferredMoveIn ? ` · Move-in: ${preferredMoveIn}` : ''}] `;

  const msgId = newId();
  db.prepare(
    'INSERT INTO messages (id, conversation_id, sender_id, body, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)'
  ).run(msgId, conv.id, req.user!.id, `${summaryPrefix}${message}`, now);
  db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(now, conv.id);

  io.to(`user:${prop.owner_id}`).emit('booking:created', { bookingId: id, propertyId: prop.id });
  io.to(`user:${prop.owner_id}`).emit('conversation:update', { conversationId: conv.id });

  const created = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  res.status(201).json({ booking: created, conversationId: conv.id });
});

app.patch('/api/bookings/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = cleanStr(req.params.id, 100);
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as
    | { id: string; tenant_id: string; owner_id: string; status: BookingStatus }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Booking or enquiry not found.' });
    return;
  }

  const user = req.user!;
  const nextStatus = cleanStr(req.body?.status, 30) as BookingStatus;
  const ownerResponse = cleanStr(req.body?.owner_response, 1000);

  if (user.role === 'tenant') {
    if (existing.tenant_id !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (nextStatus !== 'cancelled' || !['pending', 'reviewed', 'scheduled'].includes(existing.status)) {
      res.status(400).json({ error: 'Only pending, reviewed, or scheduled requests can be cancelled.' });
      return;
    }
    db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(
      'cancelled',
      new Date().toISOString(),
      id
    );
    io.to(`user:${existing.owner_id}`).emit('booking:updated', { bookingId: id, status: 'cancelled' });
  } else if (user.role === 'owner') {
    if (existing.owner_id !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!['reviewed', 'scheduled', 'approved', 'rejected'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid status transition.' });
      return;
    }
    db.prepare('UPDATE bookings SET status = ?, owner_response = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      ownerResponse,
      new Date().toISOString(),
      id
    );
    io.to(`user:${existing.tenant_id}`).emit('booking:updated', { bookingId: id, status: nextStatus });
  } else {
    res.status(403).json({ error: 'Use admin booking routes.' });
    return;
  }

  const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  res.json({ booking: updated });
});

// ==========================================
// MESSAGING & CONVERSATIONS (REST + SOCKET.IO)
// ==========================================

app.get('/api/conversations', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const rows = db
    .prepare(
      `SELECT
        c.id, c.property_id, c.tenant_id, c.owner_id, c.last_message_at, c.created_at,
        p.title as property_title, p.city as property_city, p.images as property_images,
        t.name as tenant_name,
        o.name as owner_name, o.verification_status as owner_verification_status,
        (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) as unread_count
      FROM conversations c
      JOIN properties p ON p.id = c.property_id
      JOIN users t ON t.id = c.tenant_id
      JOIN users o ON o.id = c.owner_id
      WHERE c.tenant_id = ? OR c.owner_id = ?
      ORDER BY c.last_message_at DESC`
    )
    .all(uid, uid, uid) as Record<string, unknown>[];

  const conversations = rows.map((r) => {
    let firstImage = '';
    try {
      const imgs = JSON.parse(String(r.property_images || '[]'));
      firstImage = Array.isArray(imgs) && imgs[0] ? String(imgs[0]) : '';
    } catch {
      firstImage = '';
    }
    const { property_images: _omit, ...rest } = r;
    return { ...rest, property_image: firstImage };
  });

  res.json({ conversations });
});

app.post('/api/conversations', requireAuth, requireRole('tenant'), (req: AuthedRequest, res) => {
  const propertyId = cleanStr(req.body?.property_id, 100);
  if (!propertyId) {
    res.status(400).json({ error: 'property_id is required.' });
    return;
  }

  const prop = db
    .prepare(
      `SELECT p.id, p.owner_id, p.verification_status, u.verification_status as owner_status
       FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = ?`
    )
    .get(propertyId) as
    | { id: string; owner_id: string; verification_status: string; owner_status: string }
    | undefined;

  if (!prop || prop.verification_status !== 'approved' || prop.owner_status !== 'approved') {
    res.status(404).json({ error: 'Verified property not found.' });
    return;
  }

  let conv = db
    .prepare('SELECT id FROM conversations WHERE property_id = ? AND tenant_id = ? AND owner_id = ?')
    .get(prop.id, req.user!.id, prop.owner_id) as { id: string } | undefined;

  if (!conv) {
    const id = newId();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO conversations (id, property_id, tenant_id, owner_id, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, prop.id, req.user!.id, prop.owner_id, now, now);
    conv = { id };
  }

  res.status(201).json({ conversationId: conv.id });
});

app.get('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res) => {
  const convId = cleanStr(req.params.id, 100);
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ?')
    .get(convId) as { id: string; tenant_id: string; owner_id: string } | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  if (conv.tenant_id !== req.user!.id && conv.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'You are not a participant in this conversation.' });
    return;
  }

  const messages = db
    .prepare(
      `SELECT m.*, u.name as sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC`
    )
    .all(convId);

  res.json({ messages });
});

app.post('/api/conversations/:id/read', requireAuth, (req: AuthedRequest, res) => {
  const convId = cleanStr(req.params.id, 100);
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ?')
    .get(convId) as { id: string; tenant_id: string; owner_id: string } | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  if (conv.tenant_id !== req.user!.id && conv.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  db.prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0').run(
    convId,
    req.user!.id
  );
  io.to(`conv:${convId}`).emit('messages:read', { conversationId: convId, readerId: req.user!.id });
  io.to(`user:${req.user!.id}`).emit('conversation:update', { conversationId: convId });
  res.json({ ok: true });
});

// ==========================================
// ADMINISTRATOR MANAGEMENT ROUTES
// ==========================================

app.get('/api/admin/stats', requireAuth, requireRole('admin'), (_req, res) => {
  const users = db.prepare('SELECT role, verification_status FROM users WHERE is_showcase = 0').all() as {
    role: UserRole;
    verification_status: OwnerVerificationStatus;
  }[];
  const props = db.prepare('SELECT verification_status FROM properties').all() as {
    verification_status: PropertyVerificationStatus;
  }[];
  const bookings = db.prepare('SELECT status FROM bookings').all() as { status: BookingStatus }[];
  const convs = db.prepare('SELECT COUNT(*) as cnt FROM conversations').get() as { cnt: number };

  res.json({
    stats: {
      totalUsers: users.length,
      tenantsCount: users.filter((u) => u.role === 'tenant').length,
      ownersCount: users.filter((u) => u.role === 'owner').length,
      pendingOwnerVerifications: users.filter((u) => u.role === 'owner' && u.verification_status === 'pending')
        .length,
      totalProperties: props.length,
      approvedProperties: props.filter((p) => p.verification_status === 'approved').length,
      pendingProperties: props.filter((p) => p.verification_status === 'pending').length,
      rejectedProperties: props.filter((p) => p.verification_status === 'rejected').length,
      totalBookings: bookings.length,
      pendingBookings: bookings.filter((b) => b.status === 'pending').length,
      totalConversations: convs.cnt,
    },
  });
});

app.get('/api/admin/users', requireAuth, requireRole('admin'), (_req, res) => {
  const users = db
    .prepare(
      `SELECT id, name, email, phone, role, verification_status, verification_doc_ref,
              verification_notes, city, is_showcase, created_at
       FROM users
       ORDER BY is_showcase ASC, created_at DESC`
    )
    .all();
  res.json({ users });
});

app.patch('/api/admin/users/:id/verification', requireAuth, requireRole('admin'), (req, res) => {
  const id = cleanStr(req.params.id, 100);
  const status = req.body?.verification_status as OwnerVerificationStatus;
  const notes = cleanStr(req.body?.verification_notes, 500);

  if (!['pending', 'approved', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }

  const target = getUserById(id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.prepare('UPDATE users SET verification_status = ?, verification_notes = ? WHERE id = ?').run(
    status,
    notes,
    id
  );
  res.json({ user: getUserById(id) });
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = cleanStr(req.params.id, 100);
  const role = req.body?.role as UserRole;

  if (!['tenant', 'owner', 'admin'].includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  if (id === req.user!.id && role !== 'admin') {
    res.status(400).json({ error: 'You cannot demote your own administrator account.' });
    return;
  }

  const target = getUserById(id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  res.json({ user: getUserById(id) });
});

app.delete('/api/admin/users/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = cleanStr(req.params.id, 100);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  const target = getUserById(id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/admin/properties', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM properties p
       JOIN users u ON u.id = p.owner_id
       ORDER BY CASE WHEN p.verification_status = 'pending' THEN 0 ELSE 1 END, p.created_at DESC`
    )
    .all() as unknown as RawPropertyRow[];
  res.json({ properties: rows.map(hydrateProperty) });
});

app.patch('/api/admin/properties/:id/verification', requireAuth, requireRole('admin'), (req, res) => {
  const id = cleanStr(req.params.id, 100);
  const status = req.body?.verification_status as PropertyVerificationStatus;
  const notes = cleanStr(req.body?.verification_notes, 500);

  if (!['pending', 'approved', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM properties WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }

  db.prepare(
    'UPDATE properties SET verification_status = ?, verification_notes = ?, updated_at = ? WHERE id = ?'
  ).run(status, notes, new Date().toISOString(), id);

  const updated = db
    .prepare(
      `SELECT p.*, u.name as owner_name, u.verification_status as owner_verification_status
       FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = ?`
    )
    .get(id) as unknown as RawPropertyRow;
  res.json({ property: hydrateProperty(updated) });
});

app.delete('/api/admin/properties/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = cleanStr(req.params.id, 100);
  const existing = db.prepare('SELECT id FROM properties WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  db.prepare('DELETE FROM properties WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/admin/bookings', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT b.*, p.title as property_title, p.city as property_city, p.locality as property_locality,
              p.rent_amount as property_rent_amount, p.listing_type as property_listing_type,
              u.name as owner_name
       FROM bookings b
       JOIN properties p ON p.id = b.property_id
       JOIN users u ON u.id = b.owner_id
       ORDER BY b.created_at DESC`
    )
    .all();
  res.json({ bookings: rows });
});

app.patch('/api/admin/bookings/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = cleanStr(req.params.id, 100);
  const status = cleanStr(req.body?.status, 30) as BookingStatus;
  if (!['pending', 'reviewed', 'scheduled', 'approved', 'rejected', 'cancelled'].includes(status)) {
    res.status(400).json({ error: 'Invalid booking status.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM bookings WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Booking record not found.' });
    return;
  }
  db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    new Date().toISOString(),
    id
  );
  const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  res.json({ booking: updated });
});

app.delete('/api/admin/bookings/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = cleanStr(req.params.id, 100);
  db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ==========================================
// SOCKET.IO REAL-TIME MESSAGING ENGINE
// ==========================================

io.use((socket, next) => {
  const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    next(new Error('Unauthorized'));
    return;
  }
  const user = getUserById(payload.sub);
  if (!user) {
    next(new Error('Unauthorized'));
    return;
  }
  socket.data.user = user;
  next();
});

io.on('connection', (socket) => {
  const user = socket.data.user as { id: string; name: string; role: UserRole };
  socket.join(`user:${user.id}`);

  socket.on('conversation:join', (conversationId: unknown) => {
    const convId = cleanStr(conversationId, 100);
    if (!convId) return;
    const conv = db
      .prepare('SELECT id, tenant_id, owner_id FROM conversations WHERE id = ?')
      .get(convId) as { id: string; tenant_id: string; owner_id: string } | undefined;
    if (!conv || (conv.tenant_id !== user.id && conv.owner_id !== user.id)) return;
    socket.join(`conv:${convId}`);
  });

  socket.on('message:send', (payload: unknown) => {
    if (!payload || typeof payload !== 'object') return;
    const { conversationId, body } = payload as { conversationId?: unknown; body?: unknown };
    const convId = cleanStr(conversationId, 100);
    const text = cleanStr(body, 2000);
    if (!convId || !text) return;

    const conv = db
      .prepare('SELECT id, tenant_id, owner_id FROM conversations WHERE id = ?')
      .get(convId) as { id: string; tenant_id: string; owner_id: string } | undefined;
    if (!conv || (conv.tenant_id !== user.id && conv.owner_id !== user.id)) return;

    const msgId = newId();
    const now = new Date().toISOString();

    db.prepare(
      'INSERT INTO messages (id, conversation_id, sender_id, body, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    ).run(msgId, convId, user.id, text, now);
    db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(now, convId);

    const messagePayload = {
      id: msgId,
      conversation_id: convId,
      sender_id: user.id,
      sender_name: user.name,
      body: text,
      is_read: 0,
      created_at: now,
    };

    io.to(`conv:${convId}`).emit('message:new', messagePayload);
    const recipientId = conv.tenant_id === user.id ? conv.owner_id : conv.tenant_id;
    io.to(`user:${recipientId}`).emit('conversation:update', { conversationId: convId });
    io.to(`user:${user.id}`).emit('conversation:update', { conversationId: convId });
  });

  socket.on('typing:start', (payload: unknown) => {
    const convId = cleanStr((payload as { conversationId?: unknown })?.conversationId, 100);
    if (!convId) return;
    const conv = db
      .prepare('SELECT id, tenant_id, owner_id FROM conversations WHERE id = ?')
      .get(convId) as { id: string; tenant_id: string; owner_id: string } | undefined;
    if (!conv || (conv.tenant_id !== user.id && conv.owner_id !== user.id)) return;
    socket.to(`conv:${convId}`).emit('typing:update', {
      conversationId: convId,
      userId: user.id,
      userName: user.name,
      isTyping: true,
    });
  });

  socket.on('typing:stop', (payload: unknown) => {
    const convId = cleanStr((payload as { conversationId?: unknown })?.conversationId, 100);
    if (!convId) return;
    socket.to(`conv:${convId}`).emit('typing:update', {
      conversationId: convId,
      userId: user.id,
      userName: user.name,
      isTyping: false,
    });
  });

  socket.on('messages:markRead', (payload: unknown) => {
    const convId = cleanStr((payload as { conversationId?: unknown })?.conversationId, 100);
    if (!convId) return;
    const conv = db
      .prepare('SELECT id, tenant_id, owner_id FROM conversations WHERE id = ?')
      .get(convId) as { id: string; tenant_id: string; owner_id: string } | undefined;
    if (!conv || (conv.tenant_id !== user.id && conv.owner_id !== user.id)) return;

    db.prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0').run(
      convId,
      user.id
    );
    io.to(`conv:${convId}`).emit('messages:read', { conversationId: convId, readerId: user.id });
    io.to(`user:${user.id}`).emit('conversation:update', { conversationId: convId });
  });
});

// ==========================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC
// ==========================================

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RentNest server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
