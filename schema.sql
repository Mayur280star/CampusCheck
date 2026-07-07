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
    closed_manually boolean default false
);

create table school_config (
    id int primary key,
    school_lat double precision,
    school_lon double precision,
    radius_m double precision default 150,
    updated_at timestamptz
);

create table login_attempts (
    username text primary key,
    failed_count int default 0,
    locked_until timestamptz
);
