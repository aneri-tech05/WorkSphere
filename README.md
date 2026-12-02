# WorkSphere

WorkSphere is a full-stack project and task management app with a public product landing page and a private dashboard. It gives each user a workspace to organize projects, track task priorities and due dates, and see progress at a glance.

## Features

- Register and sign in with password hashing and JWT authentication
- View an account-specific dashboard with project, task, completion, pending, and overdue totals
- Create, edit, view, and delete projects
- Create, edit, complete, filter, and delete project tasks
- Set task status, priority, and due date
- Protected API routes with project ownership checks
- Responsive dashboard layout for desktop and mobile
- Public landing page with product overview, feature highlights, proposed pricing, and FAQ
- Six-month Momentum trial followed by a Free plan (20 projects, 30 tasks per project)
- Plan limits enforced by the API when creating projects and tasks
- Optional manual UPI checkout with UTR submission and admin review; disabled by default

## Tech stack

- React, TypeScript, Vite, React Router, Axios
- Node.js, Express
- PostgreSQL on Neon
- JWT and bcrypt

## Project layout

```text
client/       React + Vite frontend
server/       Express API and PostgreSQL access
server/schema.sql
              Schema for a new, empty database
server/migrations/001_billing.sql
              Additive trial, plans, subscriptions, and payments schema
render.yaml   Optional Render deployment blueprint
```

## Run locally

Prerequisites: Node.js 20 or newer, npm, and a PostgreSQL database. The current Neon database already contains the required tables.

1. Configure the backend environment. If `server\.env` does not already exist:

   ```powershell
   Copy-Item server\.env.example server\.env
   ```

   If it already exists, keep it and edit it without overwriting its values. Set `DATABASE_URL` to your Neon connection string and `JWT_SECRET` to a long, private random value in `server\.env`. Never commit this file or share its contents.

   For a **new, empty database only**, run [`server/schema.sql`](server/schema.sql) first. Then run [`server/migrations/001_billing.sql`](server/migrations/001_billing.sql) for billing. For an existing database, run only the additive billing migration; it adds tables and gives existing accounts a six-month trial starting when the migration runs. Do not run `schema.sql` against an existing database. Back up the database before applying schema changes.

   Manual UPI checkout is disabled unless you explicitly set `PAYMENT_MODE=upi`, a merchant `UPI_ID`, `UPI_PAYEE_NAME`, and at least one `ADMIN_EMAILS` value in `server/.env`. The example file leaves checkout disabled. Review and confirm the proposed prices in the `plans` table before enabling real payments. Never place merchant or admin settings in the frontend.

2. Install dependencies and start the backend in a terminal:

   ```powershell
   cd server
   npm install
   npm run dev
   ```

   The API runs at `http://localhost:5000`; check `http://localhost:5000/health`.

3. In a second terminal, install dependencies and start the frontend:

   ```powershell
   cd client
   npm install
   if (!(Test-Path .env)) { Copy-Item .env.example .env }
   npm run dev
   ```

   Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The public landing page is at `/`; sign in or register to access the protected dashboard at `/dashboard`. `VITE_API_URL` may be set to the backend origin, such as `http://localhost:5000`; `/api` is added automatically.

## API endpoints

Protected endpoints require `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Register a user |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/auth/me` | Get the authenticated user profile |
| GET | `/api/projects` | List owned projects and their task counts |
| POST | `/api/projects` | Create a project |
| GET | `/api/projects/:id` | View an owned project |
| PATCH | `/api/projects/:id` | Update an owned project |
| DELETE | `/api/projects/:id` | Delete an owned project and its tasks |
| GET | `/api/projects/:id/tasks` | List tasks in an owned project |
| POST | `/api/projects/:id/tasks` | Create a task |
| PATCH | `/api/tasks/:id` | Update an owned task |
| DELETE | `/api/tasks/:id` | Delete an owned task |
| GET | `/api/dashboard/summary` | Get database-backed totals and recent work |
| GET | `/api/billing/config` | Check whether checkout is enabled |
| GET | `/api/billing/plans` | List paid plan prices and limits |
| GET | `/api/billing/summary` | Get the authenticated user's trial, plan, and usage |
| POST | `/api/billing/upi/create` | Create an authenticated manual UPI payment request |
| POST | `/api/billing/upi/submit` | Submit a 12-digit UTR for manual verification |
| GET | `/api/billing/upi/mine` | View the authenticated user's payment requests |
| GET | `/api/billing/admin/payments` | List submitted payments (admin email allowlist only) |
| POST | `/api/billing/admin/payments/:id/approve` | Verify and activate a plan (admin only) |
| POST | `/api/billing/admin/payments/:id/reject` | Reject a submitted payment (admin only) |
| GET | `/health` | Check API availability |

Task statuses are `pending`, `in_progress`, and `completed`. Priorities are `low`, `medium`, and `high`.

## Screenshots

Add portfolio screenshots under `docs/screenshots/`, for example:

- `docs/screenshots/dashboard.png`
- `docs/screenshots/project-tasks.png`
- `docs/screenshots/mobile.png`

## Deployment

### Render

The optional [`render.yaml`](render.yaml) blueprint describes a Render Node web service and static frontend. Connect the repository to Render and provide the Neon `DATABASE_URL`; the blueprint generates a JWT secret and wires the deployed API host into the Vite build.

### Vercel

Deploy this monorepo as **two Vercel projects**; Vercel's `vercel.json` does not support defining multiple services in a `services` object.

1. Import the GitHub repository as a Vercel project with **Root Directory** set to `server`. Vercel detects the Express app in `server.js`; set `DATABASE_URL` to the Neon connection string and set `JWT_SECRET` to a long, private random value in the project's Environment Variables.
2. Import the same repository as a second Vercel project with **Root Directory** set to `client`, framework **Vite**, build command `npm ci && npm run build`, and output directory `dist`.
3. Set `VITE_API_URL` in the frontend project's Environment Variables to the deployed backend origin (for example, `https://worksphere-api.vercel.app`, without `/api`). Vite reads this value at build time, and the frontend app adds `/api` automatically. Redeploy the frontend after changing it.
4. The [`client/vercel.json`](client/vercel.json) rewrite supports direct navigation to React Router pages. The backend must use the same Neon database where the project schema and billing migration have been applied.

Free-tier limits, sleeping behavior, database quotas, and pricing can change. Review the current provider plans before deployment and use a paid plan if the project needs reliable availability.

For other providers, deploy `server/` as a Node service with `npm ci` and `npm start`, then deploy `client/` as a static Vite site with `npm ci && npm run build` and `dist` as its publish directory. Set `DATABASE_URL` and `JWT_SECRET` only in the backend provider’s secret settings; set `VITE_API_URL` to the backend origin in the frontend build environment.

## Security notes

- Local development secrets belong in `server/.env`, which is ignored by Git.
- The browser stores the demo JWT in `localStorage`; this is convenient for a portfolio demo, but an HttpOnly, Secure cookie-based session is preferable for production applications.
- The API scopes project and task queries to the authenticated user.
- UPI submissions are not proof of payment. Admins must verify the credit and UTR in their own bank or UPI app before approving. Checkout is manual, does not auto-renew, and does not provide automatic refunds or invoices.
- The displayed plan prices are proposed amounts until reviewed. Razorpay, payment webhooks, email reminders, and production billing/legal terms are not configured.

## Billing checks

Run backend checks from `server/`:

```powershell
npm test
```

The billing migration is a database change and is intentionally not run automatically by the app. Apply it in the database SQL editor before using the billing page or plan-limit checks.

## Manual smoke-test checklist

- [ ] Register and sign in
- [ ] Load the dashboard and verify totals match the database
- [ ] Create, open, edit, and delete a project
- [ ] Create, edit, filter, complete, and delete tasks
- [ ] Sign out, sign in again, and confirm saved records remain
