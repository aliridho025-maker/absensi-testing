-- ============================================================
--  HADIR·  — Setup database Supabase (jalankan di SQL Editor)
--  Buat: tabel profiles, attendance, leaves + Row Level Security
-- ============================================================

-- ---------- 1. TABEL ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  nama       text not null default 'Karyawan',
  nip        text default '',
  divisi     text default '',
  role       text not null default 'karyawan',   -- 'karyawan' | 'admin'
  created_at timestamptz default now()
);

create table if not exists public.attendance (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  nama       text,
  nip        text,
  divisi     text,
  tanggal    date not null,
  masuk_jam  text,
  masuk_lat  double precision,
  masuk_lng  double precision,
  pulang_jam text,
  pulang_lat double precision,
  pulang_lng double precision,
  terlambat  boolean default false,
  foto       text,                                -- selfie (base64) saat masuk
  created_at timestamptz default now()
);

create table if not exists public.leaves (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  nama       text,
  tipe       text not null,                       -- cuti | izin | sakit | dinas
  mulai      date not null,
  selesai    date not null,
  alasan     text,
  status     text not null default 'menunggu',    -- menunggu | disetujui | ditolak
  created_at timestamptz default now()
);

-- ---------- 2. FUNGSI: cek apakah user saat ini admin ----------
-- SECURITY DEFINER agar bisa membaca profiles tanpa memicu rekursi RLS.
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ---------- 3. AKTIFKAN RLS ----------
alter table public.profiles   enable row level security;
alter table public.attendance enable row level security;
alter table public.leaves     enable row level security;

-- ---------- 4. KEBIJAKAN (POLICIES) ----------
-- profiles: lihat punya sendiri (atau semua kalau admin); ubah punya sendiri
create policy "profiles_select" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid());

-- attendance: lihat & ubah punya sendiri; admin bisa semua; insert hanya untuk diri sendiri
create policy "att_select" on public.attendance
  for select using (user_id = auth.uid() or public.is_admin());
create policy "att_insert" on public.attendance
  for insert with check (user_id = auth.uid());
create policy "att_update" on public.attendance
  for update using (user_id = auth.uid() or public.is_admin());

-- leaves: lihat punya sendiri (admin semua); insert sendiri; hanya admin yang ubah status
create policy "leave_select" on public.leaves
  for select using (user_id = auth.uid() or public.is_admin());
create policy "leave_insert" on public.leaves
  for insert with check (user_id = auth.uid());
create policy "leave_update" on public.leaves
  for update using (public.is_admin());

-- ---------- 5. TRIGGER: buat profil otomatis saat daftar ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nama, nip, divisi, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nama', 'Karyawan'),
    coalesce(new.raw_user_meta_data->>'nip', ''),
    coalesce(new.raw_user_meta_data->>'divisi', ''),
    'karyawan'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
--  MENJADIKAN AKUN SEBAGAI ADMIN (jalankan SETELAH daftar):
--  ganti email di bawah dengan email akun yang mau jadi admin.
--
--  update public.profiles set role = 'admin'
--  where id = (select id from auth.users where email = 'kamu@email.com');
-- ============================================================
