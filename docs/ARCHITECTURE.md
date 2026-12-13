# Architecture — Thandanani Day Care (`uThando_dayCare`)

## Overview

The application is structured at the repository root so it can be deployed directly to static hosts (GitHub Pages, Netlify, Vercel) **or** run with its built-in zero-dependency Node.js server (`server.mjs`) for centralized JSON persistence and token-authenticated staff access.

## File Layout

```text
├── index.html             # Landing page: programs, ZAR fees, hours, location, gallery
├── register.html          # Enrollment form with live fee preview & POPIA terms modal
├── admin.html             # Staff-authenticated admin dashboard (search, filter, status, CSV)
├── fees.js                # Shared ZAR fee calculator, SA phone validator, CSV serializer
├── app.js                 # XSS-safe DOM client with API + localStorage offline fallback
├── server.mjs             # Zero-dependency Node HTTP server, JSON store, Bearer auth
├── styles.css             # Responsive dark theme, scoped selectors, sticky footer
├── images/                # Day care photo gallery assets
├── tests/daycare.test.mjs # Automated Node test suite (domain + API + XSS checks)
└── .env.example           # Server port and staff credentials configuration
```

## Security Controls

- **XSS Prevention:** `app.js` constructs every table cell via `document.createElement` + `textContent` and never assigns raw user input to `innerHTML`.
- **Staff Authentication:** `GET /api/enrollments`, `PATCH /api/enrollments/:id`, and `DELETE /api/enrollments/:id` require a valid Bearer token issued by `POST /api/auth/login`.
- **CSV Formula Neutralization:** `recordsToCsv` prefixes values starting with `=`, `+`, `-`, or `@` with a single quote before quoting.
- **HTTP Security Headers:** `server.mjs` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Content-Security-Policy`.
