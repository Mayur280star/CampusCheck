-- ============================================================
--  CampusCheck — Fresh database setup (run once per new school)
-- ============================================================
--  Paste this whole file into a NEW Supabase project's SQL Editor and Run.
--  It creates every table the app needs and disables RLS so the backend key
--  can read/write (the app talks to Supabase only from the server side).
--
--  No data seeding required:
--    - app_settings auto-creates its single config row on first use
--    - the first admin is created from the app's "register -> Admin" screen
--    - teachers self-register (face) and start PENDING until an admin approves
-- ============================================================

-- ---------- Tables ----------
create table admins (
    id uuid primary key default gen_random_uuid(),
    username text unique not null,
    password text not null,
    name text
);

create table workers (
    worker_id uuid primary key default gen_random_uuid(),
    name text not null,
    hourly_rate numeric default 0,
    face_embedding jsonb,
    voice_embedding jsonb,
    approved boolean not null default false   -- new signups stay pending until approved
);

create table attendance_logs (
    id bigint generated always as identity primary key,
    worker_id uuid references workers(worker_id),
    check_in timestamptz not null,
    check_out timestamptz,
    hours_worked numeric,
    is_overtime boolean default false,
    closed_manually boolean default false,
    area_name text
);

-- Admin-drawn geofences. Each area is a polygon: a JSON array of [lat, lon]
-- vertices. Check-in is allowed when a teacher's location falls inside any area.
create table attendance_areas (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    polygon jsonb not null,
    created_at timestamptz default now()
);

-- Single-row app configuration (id is always 1).
create table app_settings (
    id int primary key default 1,
    expected_start_time text default '08:00:00'
);

create table login_attempts (
    username text primary key,
    failed_count int default 0,
    locked_until timestamptz
);

-- In-app messages between admin/principal and a teacher (one thread per teacher).
create table messages (
    id bigint generated always as identity primary key,
    worker_id uuid references workers(worker_id) on delete cascade,
    sender text not null check (sender in ('admin', 'teacher')),
    body text not null,
    created_at timestamptz not null default now(),
    read_by_recipient boolean not null default false
);
create index if not exists messages_worker_idx on messages (worker_id, created_at);

-- Audit trail for identity events (signups, face logins, approvals, removals).
create table audit_events (
    id bigint generated always as identity primary key,
    type text not null,
    worker_id uuid,
    worker_name text,
    detail text,
    created_at timestamptz not null default now()
);
create index if not exists audit_events_created_idx on audit_events (created_at desc);

-- ---------- Disable RLS (backend key reads/writes; key is server-side only) ----------
alter table admins           disable row level security;
alter table workers          disable row level security;
alter table attendance_logs  disable row level security;
alter table attendance_areas disable row level security;
alter table app_settings     disable row level security;
alter table login_attempts   disable row level security;
alter table messages         disable row level security;
alter table audit_events     disable row level security;
