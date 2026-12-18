# RentNest — Property Rental & Verified Listings Platform

RentNest is a full-stack web application for property discovery, rental enquiries, property visit scheduling, owner/listing verification, and real-time tenant–owner messaging.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, React Router DOM, Axios, Tailwind CSS v4, Lucide Icons, Socket.IO Client
- **Backend:** Node.js, Express.js, Socket.IO, JSON Web Tokens (`jsonwebtoken`), Password Hashing (`bcryptjs`)
- **Database & Storage:** Embedded SQLite (`node:sqlite` / `DatabaseSync`) stored at `data/rentnest.db`, with uploaded property photos stored in `data/uploads/`

---

## Project Structure

```text
├── server.ts                    # Express REST API, Socket.IO server, Vite dev middleware / static serving
├── server/
│   ├── auth.ts                  # JWT signing/verification, Express auth & role guards, image URL validator
│   └── db.ts                    # SQLite schema initialization and initial showcase catalog seeding
├── src/
│   ├── App.tsx                  # Client router, AuthProvider, Navbar, and Footer layout
│   ├── index.css                # Tailwind CSS v4 theme variables and base typography rules
│   ├── types/
│   │   └── rentnest.ts          # Shared TypeScript models for users, properties, bookings, and chat
│   ├── lib/
│   │   └── api.ts               # Axios instance (in-memory Bearer token) and INR/status formatters
│   ├── context/
│   │   └── AuthContext.tsx      # Session state, Socket.IO lifecycle, wishlist sync, and unread counters
│   ├── components/
│   │   ├── Navbar.tsx           # Top navigation bar and mobile drawer
│   │   ├── PropertyCard.tsx     # Property listing card with wishlist toggle
│   │   └── Footer.tsx           # Application footer
│   └── pages/
│       ├── HomePage.tsx         # Storefront hero, keyword/location/category/price filters, property grid
│       ├── PropertyDetailPage.tsx # Image gallery, pricing breakdown, amenities, visit/enquiry form, chat launch
│       ├── AuthPage.tsx         # Tenant, Property Owner, and Administrator sign-in / registration / admin claim
│       ├── TenantDashboard.tsx  # Saved wishlist and enquiry/visit status tracker
│       ├── OwnerDashboard.tsx   # Owner verification submission, listing CRUD, image upload, enquiry management
│       ├── AdminDashboard.tsx   # Platform metrics, owner/property moderation, user roles, booking monitor
│       └── MessagesPage.tsx     # Real-time Socket.IO messaging console with typing & read receipts
└── data/
    ├── rentnest.db              # SQLite database (auto-created on startup)
    └── uploads/                 # Owner-uploaded property photos
```

---

## Database Schema (`server/db.ts`)

| Table | Purpose |
| :--- | :--- |
| `users` | Tenant, owner, and administrator accounts, bcrypt password hashes, and owner verification state (`unsubmitted`, `pending`, `approved`, `rejected`) |
| `properties` | Residential, commercial, and land/plot listings (`rent` or `sale`), pricing, deposit, maintenance, specs, amenities JSON, images JSON, availability, and admin approval status |
| `wishlists` | Tenant-saved properties (`UNIQUE(tenant_id, property_id)`) |
| `bookings` | Rental enquiries and property visit requests (`pending`, `reviewed`, `scheduled`, `approved`, `rejected`, `cancelled`) |
| `conversations` | Direct chat threads scoped to `(property_id, tenant_id, owner_id)` |
| `messages` | Persisted chat messages with `is_read` status and timestamps |

---

## Authentication & Security Model

- **Password Hashing:** All user passwords are hashed server-side using `bcryptjs`.
- **Stateless Bearer JWTs:** Tokens are signed with `process.env.JWT_SECRET` (or a generated 256-bit in-memory fallback) and kept in React memory (`src/lib/api.ts` & `AuthContext.tsx`), never stored in `localStorage` or `sessionStorage`.
- **Role-Based Access Control:** Protected routes enforce `requireAuth` and `requireRole('tenant' | 'owner' | 'admin')`, plus resource-ownership checks on property edits/deletes, booking cancellations/updates, and chat rooms.
- **First-Run Administrator Claim:**
  - If `ADMIN_PASSCODE` is unset and no admin exists, visiting `/auth?role=admin` presents a one-time **Claim Administrator Account** form (`POST /api/auth/setup-admin`) that locks once claimed.
  - If `ADMIN_PASSCODE` is configured in the environment, admin sign-in verifies the passcode via `crypto.timingSafeEqual`.
- **File Upload Safety:** `POST /api/uploads/image` accepts only PNG, JPEG, or WebP payloads up to 4 MB and saves UUID-named files inside `data/uploads/` with path-traversal confinement on `/uploads/:filename`.

---

## REST API Reference

### Authentication
- `GET /api/auth/admin-status` — Checks whether first-run admin setup is needed or `ADMIN_PASSCODE` is configured
- `POST /api/auth/setup-admin` — Claims the initial administrator account (locks after first admin creation)
- `POST /api/auth/admin-login` — Authenticates administrator via credentials or `ADMIN_PASSCODE`
- `POST /api/auth/register` — Registers a `tenant` or `owner` account
- `POST /api/auth/login` — Authenticates an existing user and returns a JWT
- `GET /api/auth/me` — Returns the current authenticated user profile

### Property Discovery & Management
- `GET /api/properties` — Lists verified public properties with query filters (`q`, `city`, `locality`, `category`, `listing_type`, `bhk`, `furnishing`, `availability`, `minPrice`, `maxPrice`)
- `GET /api/properties/meta` — Returns distinct cities, localities, and category counts
- `GET /api/properties/:id` — Returns property details (or unapproved preview for the owning landlord/admin)
- `POST /api/owner/verification` — Submits owner ID/RERA details for administrator approval
- `GET /api/owner/properties` — Lists all listings belonging to the signed-in owner
- `POST /api/owner/properties` — Creates a new property listing (`pending` moderation)
- `PATCH /api/owner/properties/:id` — Updates listing details or availability (`available`, `occupied`, `unavailable`)
- `DELETE /api/owner/properties/:id` — Deletes an owner's listing
- `POST /api/uploads/image` — Uploads a property image and returns its `/uploads/...` URL

### Wishlist, Enquiries & Visits
- `GET /api/wishlist` — Lists properties saved by the signed-in tenant
- `POST /api/wishlist/:propertyId` — Saves a property to wishlist
- `DELETE /api/wishlist/:propertyId` — Removes a property from wishlist
- `GET /api/bookings` — Lists enquiries/visit requests for the current tenant or owner
- `POST /api/bookings` — Submits a rental enquiry or visit request and initializes a chat thread
- `PATCH /api/bookings/:id` — Allows tenants to cancel eligible requests or owners to update status and response notes

### Conversations & Administrator Endpoints
- `GET /api/conversations` — Lists user conversations with last message preview and unread counts
- `POST /api/conversations` — Gets or creates a tenant–owner conversation for a property
- `GET /api/conversations/:id/messages` — Fetches chronological message history
- `POST /api/conversations/:id/read` — Marks incoming messages in a conversation as read
- `GET /api/admin/stats` — Returns platform-wide user, property, booking, and conversation totals
- `GET /api/admin/users`, `PATCH /api/admin/users/:id/verification`, `PATCH /api/admin/users/:id/role`, `DELETE /api/admin/users/:id`
- `GET /api/admin/properties`, `PATCH /api/admin/properties/:id/verification`, `DELETE /api/admin/properties/:id`
- `GET /api/admin/bookings`, `PATCH /api/admin/bookings/:id`, `DELETE /api/admin/bookings/:id`

---

## Real-Time Socket.IO Events

Socket connections authenticate on handshake using `auth: { token }`.

| Direction | Event | Purpose |
| :--- | :--- | :--- |
| Client → Server | `conversation:join` | Verifies membership and joins room `conv:<id>` |
| Client → Server | `message:send` | Persists message to SQLite and broadcasts to participants |
| Client → Server | `typing:start` / `typing:stop` | Relays live typing indicators to the other participant |
| Client → Server | `messages:markRead` | Marks messages read in SQLite and notifies the sender |
| Server → Client | `message:new` | Delivers new message payload to the active thread |
| Server → Client | `typing:update` | Updates typing indicator state in `MessagesPage` |
| Server → Client | `messages:read` | Updates `Read` status on sent messages |
| Server → Client | `conversation:update` | Refreshes conversation previews and unread counts |
| Server → Client | `booking:created` / `booking:updated` | Refreshes owner/tenant enquiry lists in real time |

---

## Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional environment variables (`.env`, see `.env.example`):
   - `ADMIN_PASSCODE` — Optional passcode for administrator login/bootstrap
   - `JWT_SECRET` — Optional custom secret for signing JWTs
3. Start development server on port `3000`:
   ```bash
   npm run dev
   ```
4. Type-check and build for production:
   ```bash
   npm run lint
   npm run build
   ```
project documentation: https://drive.google.com/file/d/1x28mhYLYXNM6luci_qLKiJ66fglK9ZRI/view?usp=drive_link
