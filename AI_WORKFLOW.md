# AI Development Workflow

## Tools

- **Claude**: Used for feature planning, writing structured prompts, reviewing edge cases, and defining testing steps.
- **Antigravity with Gemini**: Used for writing code, debugging runtime/CI errors, running `lint`/`test`/`build`, and verifying database queries.

## Process

1. **Context given**: Assignment rules, `AGENTS.md`, and the installed Next.js 16 docs in `node_modules/next/dist/docs/` (such as `proxy.ts` replacing `middleware.ts`).
2. **Planning**: Each feature (`auth`, `inventory`, `orders`, `dashboard`, `ai-assistant`, `brand`) started with a short plan of files, schemas, and indexes for approval before editing.
3. **Checks**: Every change was verified with `npm run lint`, `npm test`, `npm run build`, GitHub Actions CI (`pull_request`), and manual testing across `ADMIN`, `SALES`, and `WAREHOUSE` accounts.

## Most Useful Prompts

1. **Orders & Stock Transaction Rules**
   > "Stock rules, each in one MongoDB transaction: approve reserves; dispatch deducts onHand and reserved; reject reserves nothing; cancel of APPROVED or PACKED releases. Never below zero. Change status only if the current status matches, so double clicks and retries do nothing. Write StockHistory."
   - *Why it helped*: Locked down atomic stock updates, status matching, and rollback behavior inside one MongoDB transaction.
2. **Database Search, Filters & Indexes**
   > "Also follow the assignment rule: search, filters and pagination must stay fast on the seeded data. Add indexes that match the product search, filters and history queries, always starting with companyId. Run filtering and pagination in the database, not in the browser. Explain each index."
   - *Why it helped*: Ensured search, filtering, and pagination run in MongoDB using `companyId`-prefixed compound indexes.
3. **AI Assistant Timeout & Formatting Fix**
   > "Fix the AI assistant. The answer for \"pending orders above $200\" is cut off with \"Request timed out\" and shows raw ** symbols.
   > 2. List tools return at most 10 rows plus the total count and total value. The reply says \"showing 10 of N\" and links to the Orders page.
   > 4. Replace the single overall timeout with an idle timeout that resets on each chunk, plus a safe maximum. Set maxDuration = 60 on the chat route.
   > 5. If it fails midway, keep the partial text and show a clear message with a Retry button."
   - *Why it helped*: Led to `react-markdown` + `remark-gfm` rendering, capping tool lists at 10 rows with totals, and an idle timeout that resets on each chunk.

## AI Mistakes and Fixes

1. **CI `dashboard-metrics.test.ts` missing `MONGODB_URI`**
   - *What went wrong*: `tests/dashboard-metrics.test.ts` called `mongoose.connect(replSet.getUri())` directly without setting `process.env.MONGODB_URI`, while `getDashboardMetrics()` calls `connectDB()`.
   - *How it was caught*: GitHub Actions CI failed on both tests in `tests/dashboard-metrics.test.ts` with `Error: MONGODB_URI environment variable is not defined` at `src/lib/db.ts:30`.
   - *Fix*: Set `process.env.MONGODB_URI = replSet.getUri()` and called `connectDB()` in `beforeAll` of `tests/dashboard-metrics.test.ts`.
2. **`crypto.randomUUID()` during SSR prerender**
   - *What went wrong*: `InventoryControls` initialized `adjustRequestId` with `useState(() => crypto.randomUUID())`, which ran during server rendering.
   - *How it was caught*: Next.js reported `Error: Route "/inventory": Next.js encountered the unstable value crypto.getRandomValues() while prerendering`.
   - *Fix*: Initialized state to `""` and generated `crypto.randomUUID()` only on client interaction in `src/components/inventory/inventory-controls.tsx`.
3. **Mongoose `MissingSchemaError` on cold `.populate()`**
   - *What went wrong*: `src/lib/ai/tools.ts` populated `customerId` and `warehouseId` on `Order` without importing `Customer` or `Warehouse`.
   - *How it was caught*: Running a standalone query script failed with `MissingSchemaError: Schema hasn't been registered for model "Customer"`.
   - *Fix*: Added side-effect imports `import "@/models/Customer"` and `import "@/models/Warehouse"` in `src/lib/ai/tools.ts`.
