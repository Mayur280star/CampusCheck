# Onboarding a New School (fresh, isolated database)

How to stand up CampusCheck for a new school with its own clean database,
kept separate from your development/testing project.

> **Secrets note:** never commit real Supabase URLs/keys. They live only in
> your local `.env` (dev) and in the host's environment variables (prod).

---

## The two-project model

| Project | Purpose | Where its credentials live |
|---------|---------|----------------------------|
| **Dev** | Your testing sandbox (has test data) | local `.env` |
| **Prod (per school)** | The real school's clean data | Render/host env vars |

Supabase's free tier allows 2 projects, so this is free. Repeat the steps
below for each additional school (each gets its own project).

---

## Steps

### 1. Create a new Supabase project
- Supabase dashboard → **New project**.
- Name: `campuscheck-<schoolname>`.
- Set a strong DB password; pick a **region near the school**
  (India → `Mumbai / ap-south-1`).
- Wait ~2 minutes for provisioning.

### 2. Build the schema
- Open **SQL Editor → New query**.
- Paste the entire contents of [`schema_fresh.sql`](./schema_fresh.sql) and **Run**.
- This creates all tables and disables RLS. No data seeding needed.

### 3. Point the deployed backend at this project
- New project → **Project Settings → API** → copy:
  - **Project URL** → `SUPABASE_URL`
  - **publishable / anon key** → `SUPABASE_KEY`
- In your host (Render) → the `campuscheck-api` service → **Environment** →
  set/update `SUPABASE_URL` and `SUPABASE_KEY` → Save (auto-redeploys).

### 4. Seed the first admin
The DB starts empty, so create the school's admin from the **deployed app**:
- Go to **Register → Admin** → create username + password.
- That's the school's login. Keep it safe.

### 5. Teachers onboard themselves
- Each teacher opens the site → **Register** (face capture) → lands **pending**.
- Admin logs in → **Pending approvals** → **Approve** each real teacher
  (Reject spam/mistakes).
- Approved teachers can then log in (face + liveness) and check in inside a
  configured geofence.

### 6. Configure attendance areas & start time
As admin:
- **Settings** → draw the campus geofence area(s) on the map, name & save.
- Set the **expected start time** (used to flag "late") if desired.

---

## Keep dev and prod separate
- Your **local `.env`** stays pointed at the **dev** project — never change it to prod.
- Only the **host's environment variables** point at a school's **prod** project.
- To test locally, use dev. To serve a school, the deployed app uses that
  school's prod project.

## Wiping a database (start over)
If you ever need to reset a project's data (but keep the schema), run in its
SQL Editor:

```sql
truncate messages, audit_events, attendance_logs, attendance_areas,
         login_attempts, workers, admins restart identity cascade;
```

(Leave `app_settings` — it re-seeds itself. Omit `admins` from the list if you
want to keep existing admin logins.)
