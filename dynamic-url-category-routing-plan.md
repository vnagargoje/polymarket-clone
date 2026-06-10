# Implementation Plan: URL-Based Dynamic Category Routing

## Status: AWAITING APPROVAL — No code written yet

---

## What We're Building

Right now the entire app lives at `/` and changes category via Zustand store state.
Goal: make the URL the source of truth, exactly like Polymarket:

```
/politics               → Politics category, no sub-filter active
/politics/midterms      → Politics category, "midterms" sub-filter active
/sports                 → Sports category
/sports/football        → Sports → Football (direct child)
/sports/football/nfl    → Sports → Football → NFL (grandchild)
```

The sidebar, market list, and sub-filters all react to the URL — not store state.

---

## Current State (What Exists)

| Thing | Current |
|---|---|
| Routing | Single `_index.tsx` at `/` — no dynamic routes |
| Category state | Zustand `filter.category` + `filter.assetFilter` |
| Category navigation | `category-bar.tsx` calls `setFilter('category', slug)` + `navigate('/')` |
| Sidebar nav | `market-sidebar.tsx` calls `setFilter('assetFilter', label)` |
| Sub-filter nav | `market-sub-filters.tsx` calls `setFilter('assetFilter', label)` |
| API call | `getMarkets({ category, assetFilter })` driven by store state |

---

## What Changes

### New Files

#### 1. `app/routes/$category.tsx`
Catch-all route for `/politics`, `/sports`, `/crypto`, etc.

```
URL: /sports
params.category = "sports"
```

#### 2. `app/routes/$category.$sub.tsx`
Two-level route.

```
URL: /sports/football
params.category = "sports", params.sub = "football"
```

#### 3. `app/routes/$category.$sub.$leaf.tsx`
Three-level route.

```
URL: /sports/football/nfl
params.category = "sports", params.sub = "football", params.leaf = "nfl"
```

All three route files render the **same shared component** (extracted from `_index.tsx`) — just with different URL params.

---

### Modified Files

#### `app/routes/_index.tsx`
- Extract shared market listing UI into `app/components/market/market-page.tsx`
- `_index.tsx` becomes thin — renders `<MarketPage />` with no URL params (home/all view)

#### `app/components/layout/category-bar.tsx`
- Change click handler from `setFilter('category', slug)` to `navigate(`/${slug}`)`
- Remove `setFilter` calls — URL drives everything

#### `app/components/market/market-sidebar.tsx`
- Change sidebar item click from `setFilter('assetFilter', label)` to `navigate(`/${category}/${slug}`)`
- Child item click navigates to `/${category}/${parentSlug}/${childSlug}`

#### `app/components/market/market-sub-filters.tsx`
- Same as sidebar — replace `setFilter` with `navigate()`

#### `app/stores/useStore.ts`
- Keep `filter.category`, `filter.assetFilter`, `filter.timeFilter` — they still drive the API call
- Add a new `syncFromURL(pathname)` action that parses the URL and sets the store
- OR: derive everything from `useParams()` directly in components (preferred — no store sync needed)

---

## Detailed Logic

### URL → State Flow

Each route component reads `useParams()` and passes directly to the API:

```tsx
// $category.$sub.$leaf.tsx
const { category, sub, leaf } = useParams();
const activeFilter = leaf || sub || null;  // last segment = active filter
const categorySlug = category;             // top-level category

// Pass to getMarkets
getMarkets({ category: categorySlug, assetFilter: activeFilter })
```

The "last segment" rule means:
- `/sports` → `assetFilter = null`, category = sports
- `/sports/football` → `assetFilter = "football"`, category = sports
- `/sports/football/nfl` → `assetFilter = "nfl"`, category = sports

This matches Polymarket's behavior exactly — the deepest segment always drives the market list.

---

### Sidebar Highlight Logic

The sidebar needs to know which items are active to highlight them:

```tsx
// In market-sidebar.tsx
const { category, sub, leaf } = useParams();

// A group is "active" if its slug matches the sub param
const isGroupActive = group.slug === sub;

// A child is "active" if its slug matches the leaf param
const isChildActive = child.slug === leaf;
```

Auto-expand: if `sub` param matches a group's slug → expand that accordion by default.

---

### Navigation Links

Replace all `setFilter` calls with `<Link>` / `navigate()`:

```tsx
// Category bar
navigate(`/${cat.slug}`)

// Sidebar top-level item (direct child of category)
navigate(`/${category}/${group.slug}`)

// Sidebar child item (grandchild)
navigate(`/${category}/${group.parentSlug}/${child.slug}`)

// Sub-filter tab
navigate(`/${category}/${tag.slug}`)
```

---

### Zustand Store Role (After Change)

The store is **NOT** the source of truth for category/assetFilter anymore — the URL is.

- `filter.category` and `filter.assetFilter` are read from `useParams()` directly
- `filter.timeFilter` stays in Zustand (not reflected in URL — same as Polymarket)
- `filter.search` stays in Zustand (search doesn't change URL)
- `filter.sortBy` stays in Zustand
- `filter.topFilter` (crypto) stays in Zustand

This means the `queryKey` for React Query changes:

```tsx
// Before
queryKey: ['markets', filter]

// After
queryKey: ['markets', category, sub, leaf, filter.timeFilter, filter.sortBy]
```

---

### Shared `<MarketPage />` Component

All four routes (`_index`, `$category`, `$category.$sub`, `$category.$sub.$leaf`) render this one component. It accepts:

```tsx
interface MarketPageProps {
  category?: string;
  assetFilter?: string;  // = last URL segment after category
}
```

This avoids duplicating the infinite scroll, sidebar, grid, recurring markets logic across 4 files.

---

### React Router Config

React Router v7 file-based routing will auto-detect these files. No `routes.ts` manual config needed — just creating the files is enough.

Collision check:
- `/market/$id` already exists → won't collide because `market` is a static segment, not a dynamic `$category`
- `/portfolio` → same, static segment wins over `$category`
- `/api/*` → same

---

## File Map

| File | Action | What |
|------|--------|------|
| `app/routes/$category.tsx` | **Create** | `/sports`, `/politics` etc. |
| `app/routes/$category.$sub.tsx` | **Create** | `/sports/football` |
| `app/routes/$category.$sub.$leaf.tsx` | **Create** | `/sports/football/nfl` |
| `app/components/market/market-page.tsx` | **Create** | Shared market listing UI (extracted from `_index.tsx`) |
| `app/routes/_index.tsx` | **Edit** | Thin wrapper → renders `<MarketPage />` |
| `app/components/layout/category-bar.tsx` | **Edit** | `setFilter` → `navigate('/${slug}')` |
| `app/components/market/market-sidebar.tsx` | **Edit** | `setFilter` → `navigate()`, highlight from `useParams()` |
| `app/components/market/market-sub-filters.tsx` | **Edit** | `setFilter` → `navigate()` |
| `app/stores/useStore.ts` | **Edit** | Remove `category` + `assetFilter` from persisted filter (URL owns them now) |

---

## What Does NOT Change

- `app/routes/api/markets/loader.ts` — untouched, already accepts `category` + `assetFilter` params
- `app/routes/market/$id.tsx` — untouched
- `app/routes/portfolio.tsx` — untouched
- All Crypto / recurring market logic — untouched
- `buildTopicFilters` — untouched

---

## Collision Risk: `$category` vs `/market`, `/portfolio`, `/api`

React Router static segments always win over dynamic params. So:
- `/market/123` → matches `routes/market/$id.tsx` ✅ (not `$category`)
- `/portfolio` → matches `routes/portfolio.tsx` ✅ (not `$category`)
- `/api/markets` → matches `routes/api/...` ✅

No collision.

---

## Approval Checklist

- [ ] Plan reviewed and approved
- [ ] Coding begins only after approval
