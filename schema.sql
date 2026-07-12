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
    voice_embedding jsonb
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
