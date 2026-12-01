# JK Travels frontend (Next.js 16)

One Next.js app containing two fully separate front-ends, each with its own **root layout** (separate `<html>`, CSS entry, metadata):

| Area | Route group | URLs | Notes |
|---|---|---|---|
| Public website | `app/(website)` | `/`, `/about-us`, `/car-rental`, `/services/[slug]`, `/fleet`, `/contact`, `/payment`, legal pages | indexed, cached |
| Admin portal | `app/(admin)/admin` | `/admin/login`, `/admin/dashboard`, `/admin/[module]` | `noindex`, TanStack Query cache |

Commands: `npm run dev`, `npm run build`, `npm run lint`. Env vars: see `.env.example`.

## Layout

```
app/(website)/…           website pages (thin: fetch data + compose sections)
app/(admin)/admin/…       login (no shell) and (portal) group (sidebar shell)
components/ui/            shared primitives used by BOTH areas (Button, Field, Carousel, Skeleton…)
components/common/        lazy-on-view.tsx (lazy-loading factory)
components/website/       layout/ (header, footer…), sections/ (page blocks), forms/
components/admin/         layout/ (shell, sidebar), ui/ (DataTable, ModuleList…)
content/                  static content typed in types/website.ts (temporary stand-in for the API)
lib/data/website.ts       cached data getters ('use cache' + cacheLife + cacheTag)
lib/api/client.ts         fetch wrapper for the Node backend
lib/actions/enquiry.ts    server action behind every public form
lib/admin/queries.ts      TanStack Query hooks + query keys (admin client cache)
config/                   site info, route constants, legacy *.html redirects, admin module list
styles/theme.css          design tokens shared by both areas
```

## Conventions

- **Reusable sections**: pages hold no markup of their own; they call getters and pass data to sections. `PageBanner`, `Testimonials`, `ServicePage` and `EnquiryForm` are reused across pages.
- **Config-driven**: services (`content/services.ts`) drive nav, footer, home cards, quick-booking tabs, service pages and payment options. Admin modules (`config/admin-navigation.ts`) drive the sidebar and every list page.
- **Lazy loading**: below-the-fold client sections are exported from `components/website/sections/lazy.tsx` via `lazyOnView` (chunk loads when scrolled near). Admin tables use `next/dynamic`. Images use `next/image`.
- **Caching**: website data goes through `'use cache'` getters; invalidate with `revalidateTag("services" | "cars" | …)` when backend data changes. Admin data is cached client-side by TanStack Query (5 min fresh).
- **Switching to the real API**: replace the body of a getter in `lib/data/website.ts` with `apiRequest(...)`; callers don't change.

## Admin authentication (live)

- The browser only talks to this app. `next.config.ts` proxies `/api/*` to the backend (`API_BASE_URL` in `.env`), so the HttpOnly session cookie and the CSRF header stay same-origin and no CORS is needed. **Restart `next dev` after changing `.env` or `next.config.ts`.**
- Login (`components/admin/auth/LoginForm.tsx`): fetches the server's RSA public key and a single-use captcha, encrypts the password in the browser (`lib/auth/crypto.ts`, Web Crypto - needs HTTPS or `http://localhost`), posts to `/api/auth/login`.
- `proxy.ts`: no session cookie -> redirect to `/admin/login`. `AuthGuard` (portal layout) then asks the backend `/api/auth/session`; expired/revoked/locked sessions go back to the login page with a reason message.
- Sign out (`lib/admin/auth.ts`) ends the user's sessions on every device.
- `config/api.ts` holds the feature flags (`adminModules`, `enquiries`): flip them to `true` when those backend endpoints exist.
- Backend setting: run it with `TRUST_PROXY=1` so it sees the real client IP forwarded by this app.

## Not implemented yet (marked `TODO` in code)

Admin module endpoints (lists/CRUD), website enquiry endpoint, password reset (done by an administrator for now), payment gateway.
