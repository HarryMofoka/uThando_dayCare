# uThando Day Care — Thandanani Day Care Portal

An accessible early-childhood enrollment web application for **Thandanani Day Care** (repository name `uThando_dayCare`, reflecting the isiZulu/Sesotho root *"love & care"* behind the center's community name *Thandanani*).

## Features

- **Informative Landing Page (`index.html`):** Showcases programs, age-based ZAR monthly fees, operating hours, location/contact details, responsive 4:3 photo gallery, and direct enrollment CTA.
- **Validated Online Registration (`register.html`):**
  - Live monthly ZAR fee calculator (`Age 2–3: R1,000`, `Age 4–5: R1,200`, `Age 6+: R1,500`).
  - Captures child details, parent/guardian name, email, South African phone & emergency numbers, preferred start date, and allergy/medical notes.
  - Inline accessible feedback (no blocking `window.alert`) and an interactive Terms & Conditions / POPIA Privacy Notice dialog.
- **Protected Staff Admin Portal (`admin.html`):**
  - Staff sign-in gate protecting child and guardian PII.
  - XSS-safe DOM rendering (`textContent`), search, age/status filters, inline status updates (`Pending` / `Approved` / `Paid`), record deletion, and formula-safe CSV export.
- **Dual Persistence Mode:**
  - **Live Server Mode (`npm start`):** Zero-dependency Node.js server (`server.mjs`) storing enrollments in `data/enrollments.json` behind Bearer token staff auth.
  - **Static / GitHub Pages Mode:** Automatically falls back to browser `localStorage` when opened without the Node backend.

## Running Locally

```bash
# Start the Node.js server with persistent JSON storage & staff auth
npm start
# Open http://localhost:3000
```

Default demo staff credentials (override via `.env` — see `.env.example`):
- **Username:** `admin`
- **Password:** `thandanani2026`

## Verification & Testing

```bash
npm run lint
npm test
```

## Documentation & License

- Architecture overview: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- License: [MIT](LICENSE)
