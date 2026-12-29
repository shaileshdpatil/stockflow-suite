# StockFlow Suite

Multi-tenant retail operations suite for inventory, warehouse stock control, order lifecycle management, live analytics, and a read-only AI operations assistant.

## Tech Stack

- **Framework**: Next.js 16 (App Router, `proxy.ts`, Turbopack), React 19, TypeScript
- **Database**: MongoDB Atlas with Mongoose (transactions on replica set)
- **Auth & RBAC**: NextAuth v5 (Credentials + JWT), `bcryptjs`, `zod`
- **UI & Styling**: `shadcn/ui`, SCSS Modules, Tailwind CSS v4, `lucide-react`, `Poppins` (`next/font/google`)
- **AI Assistant**: OpenRouter (`openrouter/free` default), `react-markdown`, `remark-gfm`
- **Brand Showcase**: GSAP + ScrollTrigger (`/brand` for Aurelle)
- **Testing & CI**: Vitest, `mongodb-memory-server` (replica set), GitHub Actions

## Architecture

```mermaid
flowchart LR
  U[Browser / Mobile] --> P[Next.js proxy.ts]
  P -->|/brand, /login| Pub[Public Pages]
  P -->|/dashboard, /inventory, /orders, /assistant| App[Protected App Router]
  App -->|requireRole + session companyId| Svc[Services & Aggregations]
  App -->|/api/ai/chat| AI[OpenRouter Streaming Route]
  AI -->|Fixed Read-Only Tools + companyId| Svc
  Svc -->|Mongoose Transactions & Indexes| DB[(MongoDB Atlas)]
```

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` (or `.env`) and fill in the values:
   ```bash
   cp .env.example .env.local
   ```
3. Environment variables:
   - `MONGODB_URI`: MongoDB Atlas connection string (replica set required for transactions).
   - `AUTH_SECRET`: NextAuth v5 secret (generate with `npx auth secret`).
   - `SEED_DEMO_PASSWORD`: Password assigned to all seeded demo accounts.
   - `OPENROUTER_API_KEY`: Server-only OpenRouter API key for `/api/ai/chat`.
   - `OPENROUTER_MODEL`: Optional OpenRouter model ID (defaults to `openrouter/free`).
4. Seed demo data (2 companies, 6 users, 4 warehouses, 240 products, 20 customers, 2,100 orders):
   ```bash
   npm run seed
   ```
5. Start the development server:
   ```bash
   npm run dev
   ```

## Test Logins

All 6 seeded accounts use the password stored in your `SEED_DEMO_PASSWORD` environment variable:

| Company | Role | Email |
| :--- | :--- | :--- |
| Acme Retail Group | `ADMIN` | `admin@acme-retail.test` |
| Acme Retail Group | `SALES` | `sales@acme-retail.test` |
| Acme Retail Group | `WAREHOUSE` | `warehouse@acme-retail.test` |
| Northstar Goods | `ADMIN` | `admin@northstar-goods.test` |
| Northstar Goods | `SALES` | `sales@northstar-goods.test` |
| Northstar Goods | `WAREHOUSE` | `warehouse@northstar-goods.test` |

## Database Design

Every tenant-owned collection includes `companyId` and compound indexes starting with `companyId`:

- **Company**: `name`, `slug` (unique), `isActive`
- **User**: `companyId`, `name`, `email` (unique), `passwordHash` (`select: false`), `role` (`ADMIN | SALES | WAREHOUSE`), `isActive`
- **Product**: `companyId`, `sku`, `name`, `price`, `reorderLevel`, `isActive` — unique `{ companyId, sku }`
- **Warehouse**: `companyId`, `name`, `code`, `isActive` — unique `{ companyId, code }`
- **Stock**: `companyId`, `productId`, `warehouseId`, `onHand`, `reserved` — unique `{ companyId, productId, warehouseId }`
- **StockHistory**: `companyId`, `productId`, `warehouseId`, `userId`, `why`, `units`, `requestId`, `createdAt` — unique `{ companyId, requestId, productId, warehouseId }`
- **Customer**: `companyId`, `name`, `code`, `email`, `phone`, `address`, `isActive` — unique `{ companyId, code }`
- **Order**: `companyId`, `orderNumber`, `customerId`, `warehouseId`, `items[]`, `total`, `status`, `timeline[]` — unique `{ companyId, orderNumber }`, plus status/warehouse/date indexes

## Key Decisions

- **Session-derived `companyId` & `requireRole`**: Every protected page, Server Action, and API route calls `requireRole(...)` (or `auth()`) on the server and derives `companyId` strictly from the JWT session.
- **Transactional Stock & Order Integrity**: Stock adjustments and order status transitions run inside MongoDB transactions with atomic `$expr` / status-match guards and deterministic `StockHistory.requestId`s so available stock never goes negative and retries/double-clicks are idempotent.
- **Server-side Calculations**: Order `unitPrice` and `total` are always computed on the server from `Product` records.
- **AI Assistant Guardrails**: `/api/ai/chat` only exposes 4 fixed read-only tools scoped by session `companyId`, enforces idle (`15s`) and max (`55s`) timeouts, logs token usage, and streams replies.

### Chat Persistence Choice

- Assistant chat history (up to the last 20 messages) is stored in browser `localStorage` keyed by `stockflow:assistant:<companyId>:<userId>` with a 24-hour expiration, rather than in MongoDB. This keeps read-only Q&A sessions fast and lightweight per user/company, avoids storing transient AI chatter in the primary operational database, and is automatically cleared on sign-out or via the **Clear chat** button.

## Extra Packages & Why

- `bcryptjs`: Password hashing and verification in Node.js without native C++ build dependencies.
- `zod`: Server-side schema validation for login, inventory actions, orders, and AI tool arguments.
- `tsx`: Runs TypeScript scripts (`scripts/seed.ts`) directly.
- `vitest` & `mongodb-memory-server`: Unit and replica-set transaction tests.
- `react-markdown` & `remark-gfm`: Safely renders streamed Markdown responses (including GFM tables) from the AI Assistant into React elements without allowing raw HTML.
- `gsap`: Smooth scroll-triggered reveal on the public `/brand` page with `prefers-reduced-motion` support.

## Known Gaps

- **Local Windows `mongod` binary restriction**: Windows Application Control blocks `mongodb-memory-server`'s `mongod.exe` locally (`spawn UNKNOWN`), so replica-set tests skip locally unless `CI=true` (they run in full on Linux GitHub Actions).
- **Per-field role filtering in AI tools**: All 3 roles (`ADMIN`, `SALES`, `WAREHOUSE`) have read-only access to the 4 assistant tools, matching their read access on `/dashboard`, `/inventory`, and `/orders`.
- **Single-company membership per email**: `User.email` is globally unique, so one email belongs to one company.

## Scripts

- `npm run dev` — Start development server
- `npm run lint` — Run ESLint
- `npm test` — Run Vitest suite
- `npm run build` — Run production build
- `npm run seed` — Seed companies, users, warehouses, products, customers, and orders
