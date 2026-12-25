# 360Ghar Admin + Agent Portal

A comprehensive Admin + Agent dashboard for the 360Ghar real estate and short stays booking platform. Built with React, TypeScript, and modern UI libraries, this portal allows Admins to manage the entire system while Agents act as sub-admins managing their assigned users and properties.

## Goal
Admins can manage the full platform (properties, users, bookings, reports, settings). Agents act as sub-admins, with full permissions to manage the properties and users assigned to them (add/edit/delete/update). The frontend integrates with an existing FastAPI backend and Supabase for authentication and row-level security (RLS). File storage is handled by Cloudinary via the backend API.

## Tech Stack & Project Setup

**Framework**: React 18+ (using Vite for faster setup)
**UI Library**: Shadcn/ui (built on Radix UI and Tailwind CSS)
**Design System**: "Command Center" theme — dark-first glass UI, CSS custom property tokens (`src/index.css`), light variant retained
**Motion & Effects**: ReactBits (vendored from reactbits.dev, MIT) — FadeContent, CountUp, SplitText, TiltedCard, ambient background, etc.
**Theming**: next-themes (`class` strategy) with a pre-paint `public/theme.js` — dark by default, no flash-of-wrong-theme
**State Management**: Redux Toolkit (RTK) with RTK Query for efficient data fetching, caching, and state management
**Routing**: React Router DOM v6+
**Styling**: Tailwind CSS for utility-first, responsive design
**HTTP Client**: RTK Query (`fetchBaseQuery`) — the only HTTP client
**Authentication**: Supabase Auth (JWT via Bearer token)
**Type Safety**: TypeScript
**Form Handling**: React Hook Form + Zod for validation
**Icons**: Lucide React
**Charts**: Recharts for data visualization
**Map Integration**: Leaflet for property locations

### Installation & Setup

1. **Clone and Install Dependencies**:
   ```bash
   npm ci
   ```

2. **Environment Configuration**:
   ```bash
   cp .env.example .env
   # Edit .env with your values:
   # VITE_API_BASE_URL=https://api.360ghar.com/api/v1
   # VITE_SUPABASE_URL=your-supabase-url
   # VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   ```

3. **(Optional) Regenerate the legacy Cohere design spec** (the repo's `DESIGN.md` is now the project's own "Command Center" design doc):
   ```bash
   npx getdesign@latest add cohere
   ```

4. **Run Development Server**:
   ```bash
   npm run dev
   ```

### Project Structure
- `src/features/<domain>/`: Feature modules (api, components, pages, slices, validations)
- `src/components/layout/`: Sidebar, TopBar, DashboardLayout, BottomNav
- `src/components/ui/`: Shadcn UI components + EmptyState, LoadingState, DataTable
- `src/store/api.ts`: Base RTK Query API with auth
- `src/store/index.ts`: Store config and session-bound cache cleanup
- `src/types/`: TypeScript interfaces (api.ts, blog.ts)
- `src/lib/`: Utilities (config.ts, auth.ts, errors.ts, supabase.ts, utils.ts)
- `src/hooks/`: Custom React hooks

## Authentication & Authorization

### Login Flow
- User enters phone and password at `/login`
- Frontend signs in directly with Supabase Auth SDK
- Backend receives `Authorization: Bearer <supabase_access_token>` on protected routes
- The backend profile is loaded from `/users/profile` and checked against the Supabase user ID
- The backend `role` and active status control access; cached display data does not grant access
- Successful login returns to the intended protected route, or to the dashboard

### Protected Routes
- `PrivateRoute`: Checks authentication status
- `RoleBasedRoute`: Enforces role-based access (admin/agent)
- Access denied redirects to `/access-denied`

### API Integration
- RTK Query handles authenticated requests with Bearer token headers
- Supabase SDK manages session persistence and refresh
- Auth slice manages user state derived from active Supabase session
- Logout signs out Supabase session, clears credentials, and redirects to login

See [portal state handling](docs/STATE_HANDLING.md) for cache rules, storage scope, session cleanup, page states, and the feature checklist. The [non-PM](docs/NON_PM_STATE_CHECKLIST.md) and [PM](docs/PM_STATE_CHECKLIST.md) route checklists record source checks and remaining acceptance work.

### Verification

```bash
npm run typecheck
npm run typecheck:tests
npm run lint
npm test
npm run build
npm run test:browser
```

The browser checks use deterministic API fixtures and a test-only Supabase session in browser storage. They do not add a production authentication bypass. Representative browser captures are in `artifacts/screenshots/`.

## Core Features

### Dashboard
**Agent Dashboard**: Properties managed, active users, upcoming visits, pending bookings, satisfaction score
**Admin Dashboard**: System health metrics, user growth, booking trends, agent workload distribution

### Property Management
- **List View**: Search, filters, pagination
- **CRUD Operations**: Create/edit/delete properties
- **Features**: Media uploads, location picker, amenities selection
- **Role-Based**: Agents see only their assigned users' properties

### PM Portal (Property Management)
- **Dashboard**: Revenue, occupancy, activity feed
- **Owners & Properties**: Manage owners, properties, management settings
- **Leases & Rent**: Lease lifecycle, rent ledger, payment tracking
- **Operations**: Expenses, maintenance requests, documents, inspections
- **Applications**: Rental application forms and inbox
- **Reports**: Rent roll, income, expense, P&L, occupancy, maintenance reports
- **Settings**: Payment defaults, late fee policy, notification preferences

### User Management
- **List View**: Search and filter users
- **Profile Management**: View/edit user details
- **Agent Assignment**: Admins can assign/reassign agents to users
- **Role-Based**: Agents see only their assigned users

### Visit Management
- **Scheduling**: Create visits for users and properties
- **Actions**: Reschedule, cancel, mark as completed
- **Filtering**: By date, property, user, status

### Booking Management
- **List View**: Comprehensive booking overview
- **Actions**: Cancel, process payments, add reviews
- **Status Tracking**: Pending, confirmed, completed

### Agent Management (Admin Only)
- **CRUD Operations**: Create, edit, deactivate agents
- **Performance Stats**: KPIs, satisfaction scores, workload metrics
- **Assignment**: Manage user-agent relationships

### Flatmates Moderation (Admin Only)
- **Listing Queue**: Approve/reject/pause flatmate listings
- **Report Queue**: Review and action user reports

### 360 Tours (Admin Only)
Open **Admin Tools > 360 Tours** in the sidebar. `/tours` opens the jobs page.

- **Tour Jobs** (`/tours/jobs`) lists every user's tour AI jobs, newest first.
  Filter by status, job type, queue, user or tour. The URL keeps the filters.
  The list refreshes every 15 seconds while the tab has focus.
  - Select **Stitch panorama v3** under **Job type**. Check the badge on each
    job or use the **Queue** filter. New stitches run on CPU. Older jobs can
    show GPU. **Prepare panorama** is a separate CPU job.
  - Open **Details** to check the owner, tour, attempts, queue wait, run time,
    credits, GPU use and errors. A dash means the API supplied no GPU time or
    cost. A reported zero stays visible. The job shows its recorded credit
    cost. **Tour Credits** shows current rates, including zero for preparation.
  - The dialog reads the job each time it opens. It refreshes every 15 seconds
    while the job is pending or processing. The admin API has no action to
    cancel or retry a job.
- **Tour Credits** (`/tours/credits/:userId`): Find a user by name, email or phone, or type a user id. `#123` is an id only. `123` is offered as an id and is also a search. A number above 2147483647, the int4 maximum of the tours tables (for example a 10-digit mobile number), is a search only. See the tier, the monthly grant and the credits of this UTC month (balance, used, refunded, adjusted) and the credit cost of each job type. Set the tier and the monthly grant; the form shows the current grant and asks to confirm before it sends an empty grant (the tier default) for a user whose tier an admin set. Add or take away credits with a reason. The ledger shows monthly sums and adjustments made in this session. Use **Ledger history** to page through earlier entries and filter by month and reason.
- **Tour Moderation** (`/tours/moderation`) opens on Flagged. The other tabs
  show rejected and approved tours. Flagging or rejecting requires a note.
  Use **Flag or reject a tour by id** for tours outside these tabs.
  - Use **Review privately** for a flagged or rejected tour. **Open in viewer**
    appears only for tours the public can see. Private, draft, archived,
    flagged and rejected tours have no public viewer link.
  - Open **Approve** to start a fresh checklist. **Review privately** does
    not count towards approval. The dialog's **Approve** button stays
    disabled until you review every item in that dialog.
  - Inspect every original, alternate image, floor plan, layout and model
    in the current revision. Use **Confirm empty layout** for each floor
    whose preview has no rooms, walls, openings or furniture.
    If layout data is incomplete, refresh the preview before continuing.
  - A zero scene count permits an omitted scene list. Review any other items.
    Use **Confirm no media** in the approval dialog only when the entire
    checklist is empty. A new revision, preview request or session requires
    a fresh review.
  - The CPU preview shows geometry only. Before you approve a model, use
    a WebGL device to check textures and other surface details, even if
    the model fits within the CPU limits.
  - Use a WebGL device when the CPU preview reaches a limit. The CPU
    rasterizer accepts up to 2,000,000 points or splats and stores up to
    4,194,304 translucent fragments. For meshes mixed with points, each draw
    allows 131,072 triangles including extra triangles from clipping, and
    4,194,304 pixel tests across all clipped triangle bounding boxes.
  - Use WebGL for instanced or skinned meshes, active morph targets,
    models with both visible points and visible lines, line loops or
    indexed line strips. The SVG preview needs
    separate attribute buffers. It supports line segments and non-indexed
    line strips. Across the model, it accepts up to 16,384
    triangles and line segments combined, 65,536 positions, 16,384 geometry
    groups and 262,144 operations on other attributes, morph targets and lights.
    A repeated mesh counts each time it appears.

### Blog & Content (Admin Only)
- **Posts**: Create/edit blog posts with categories and tags
- **Categories & Tags**: Manage content taxonomy

### Analytics & Reporting (Admin Only)
- **System Metrics**: User growth, property trends, revenue
- **Agent Performance**: Leaderboards, completion rates
- **Charts**: Visual representations of key data

## Backend Integration

### Required Endpoints
- **Auth**: No backend login endpoint; clients authenticate directly with Supabase Auth SDK
- **Properties**: `GET/POST/PUT/DELETE /properties/`, `GET /properties/{id}/`, `POST /properties/search/`
- **Users**: `GET /users/`, `GET /users/{id}/`, `PUT /users/{id}/`, `POST /users/{id}/assign-agent/`
- **Visits**: `GET /visits/all`, `POST /visits/schedule/`, `GET /visits/{id}/`, `POST /visits/{id}/reschedule`, `POST /visits/{id}/cancel`, `POST /visits/{id}/complete`
- **Bookings**: `GET /bookings/all`, `GET /bookings/{id}/`, `POST /bookings/`, `POST /bookings/cancel/`, `POST /bookings/payment/`, `POST /bookings/review/`
- **Agents**: `GET /agents/`, `POST /agents/`, `GET/PUT /agents/{id}/`, `GET /agents/{id}/stats/`
- **Analytics**: `GET /agents/system/stats/`, `GET /agents/system/workload/`
- **Amenities**: `GET /amenities/`
- **Upload**: `POST /upload/`
- **Notifications**: `GET /notifications/me`, `POST /notifications/deliveries/{delivery_id}/opened`, `POST /notifications/send/typed/user`, `POST /notifications/marketing/broadcast`, `POST /notifications/marketing/segment`
- **PM**: `GET/POST /pm/properties/`, `GET/POST /pm/leases/`, `GET/POST /pm/expenses/`, `GET/POST /pm/maintenance/requests`, `GET /pm/documents/`, `POST /pm/documents/upload`, `GET/POST /pm/inspections/`, `GET /pm/reports/*`, `GET /pm/applications/`, `GET/POST /pm/applications/forms`
- **Blog**: `GET/POST/PUT/DELETE /blog/posts/`, `GET/POST /blog/categories/`, `GET/POST /blog/tags/`
- **Flatmates**: `GET /flatmates/moderation/listings`, `PUT /flatmates/moderation/listings/{listing_id}`, `GET /flatmates/moderation/reports`, `PUT /flatmates/moderation/reports/{report_id}`
- **360 Tours (admin)**: `GET /admin/tours/jobs`, `GET /admin/tours/jobs/{job_id}`, `GET/PUT /admin/tours/entitlements/{user_id}`, `POST /admin/tours/credits/{user_id}/adjust`, `GET /admin/tours/moderation`, `POST /admin/tours/{tour_id}/moderation`
- **Swipes**: `GET /swipes/`, `POST /swipes/`
- **Core**: `POST /bugs/`, `GET/POST /pages/`, `GET/POST /app-updates/`

### Assumptions
- Backend enforces role-based access control
- Agents can only access data for their assigned users/properties
- CORS configured for frontend origin
- Supabase handles authentication; file storage is via Cloudinary through the backend API
- Row-level security (RLS) implemented in database

## Design System

The portal uses the **"Command Center"** design system — a dark-first, glassy operations
console look implemented with shadcn/ui tokens mapped to CSS custom properties in
`src/index.css` (Cohere-inspired accents; dark is the **default** surface, a full light
variant remains available via the theme toggle in the top bar).

- **Theme**: next-themes `class` strategy; `public/theme.js` applies the saved/preferred
  theme before React mounts (external file so the production CSP stays `script-src 'self'`).
- **Tokens**: `--background`/`--foreground`/`--card`/`--popover`/`--primary`/`--muted`/
  `--accent`/`--destructive`/`--border`/`--ring` (per-variant), Cohere accents
  (`cohere-coral`, `cohere-action-blue`, ...), and command-center glass tokens
  (`--glass-bg`, `--glass-border`, `.card-glow`).
- **Typography**: Inter Variable everywhere (Tailwind `sans`); Space Grotesk Variable is the
  `display` token. Both fonts are bundled locally so the production CSP can keep `font-src 'self'`.
- **Motion**: ReactBits components vendored into `src/components/reactbits/` (MIT
  attribution headers; ~10 used across pages: FadeContent, CountUp, SplitText, TiltedCard,
  ShinyText, GlitchText, ambient-background, BlurText, Magnet, GradientText). All animation
  respects `prefers-reduced-motion` (final state renders instantly; no WebGL canvas under
  reduced motion or without WebGL support).
- **A11y**: SplitText/BlurText carry `aria-label`; scroll-triggered effects target the
  `#main-content` scroller; motion imports use `motion/react` (no `framer-motion`).

See `DESIGN.md` for the full specification (tokens, component catalog, per-page treatment
map, do's and don'ts).

## Development Notes
- All API calls use RTK Query (no axios or direct fetch except in `lib/auth.ts`)
- TypeScript for type safety across the application
- Progressive enhancement with Shadcn UI components
- Responsive design with Tailwind CSS
- Form validation with Zod schemas (centralized per feature in `validations.ts`)
- Toast notifications for user feedback
- Empty/Loading states use `<EmptyState>` and `<LoadingState>` components
