-- ============================================================================
-- จับฉลากของขวัญปีใหม่ (Zero-Knowledge Secret Santa) — Supabase Schema
-- รันไฟล์นี้ทั้งหมดใน Supabase SQL Editor เพียงครั้งเดียว
-- ============================================================================

-- ต้องใช้ pgcrypto สำหรับฟังก์ชัน digest(..., 'sha256') ใน lock_room
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0 and char_length(name) <= 120),
  budget text not null default '' check (char_length(budget) <= 120),
  exchange_date date,
  note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'locked', 'drawn')),
  organizer_token_hash text not null check (char_length(organizer_token_hash) = 64),
  created_at timestamptz not null default now(),
  drawn_at timestamptz
);

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0 and char_length(display_name) <= 80),
  -- Public key (SPKI, base64) สำหรับให้คนกดสุ่มเข้ารหัสผลลัพธ์ส่งให้เจ้าของกุญแจ
  public_key text not null check (char_length(public_key) > 0 and char_length(public_key) <= 4096),
  -- Private key (PKCS#8) ที่ถูกเข้ารหัสด้วย AES-256-GCM จากรหัสผ่าน (PBKDF2 600k รอบ)
  wrapped_private_key text not null check (char_length(wrapped_private_key) > 0 and char_length(wrapped_private_key) <= 8192),
  salt text not null check (char_length(salt) > 0 and char_length(salt) <= 256),
  iv text not null check (char_length(iv) > 0 and char_length(iv) <= 256),
  wishlist text not null default '' check (char_length(wishlist) <= 500),
  created_at timestamptz not null default now(),
  unique (room_id, display_name)
);

create table if not exists public.assignments (
  giver_id uuid primary key references public.participants(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  -- Ciphertext แบบ hybrid envelope (RSA-OAEP + AES-256-GCM) ไม่มีข้อมูล plaintext ใดๆ
  ciphertext text not null check (char_length(ciphertext) > 0 and char_length(ciphertext) <= 16384)
);

create index if not exists idx_participants_room_id on public.participants(room_id);
create index if not exists idx_assignments_room_id on public.assignments(room_id);

-- ----------------------------------------------------------------------------
-- 2. Row Level Security (RLS)
-- ----------------------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.assignments enable row level security;

-- ลบ policy เก่าหากรันซ้ำ (idempotent)
drop policy if exists "rooms_select_all" on public.rooms;
drop policy if exists "rooms_insert_open" on public.rooms;
drop policy if exists "participants_select_all" on public.participants;
drop policy if exists "participants_insert_when_open" on public.participants;
drop policy if exists "assignments_select_all" on public.assignments;

-- rooms: อ่านได้ทุกคน สร้างห้องใหม่ได้เฉพาะสถานะ 'open' เท่านั้น ห้าม UPDATE/DELETE ตรงๆ
create policy "rooms_select_all"
  on public.rooms
  for select
  to anon, authenticated
  using (true);

create policy "rooms_insert_open"
  on public.rooms
  for insert
  to anon, authenticated
  with check (status = 'open' and drawn_at is null);

-- participants: อ่านได้ทุกคน (ข้อมูลลับถูกเข้ารหัสแล้ว) เพิ่มคนได้เฉพาะตอนห้องยัง 'open' เท่านั้น
-- ห้าม UPDATE/DELETE ตรงๆ เพื่อป้องกันการแอบเปลี่ยนกุญแจหลังลงทะเบียนหรือหลังล็อกห้อง
create policy "participants_select_all"
  on public.participants
  for select
  to anon, authenticated
  using (true);

create policy "participants_insert_when_open"
  on public.participants
  for insert
  to anon, authenticated
  with check (
    exists (
      select 1
      from public.rooms r
      where r.id = room_id
        and r.status = 'open'
    )
  );

-- assignments: อ่านได้ทุกคน (ทุกแถวเป็น ciphertext) ห้าม INSERT/UPDATE/DELETE ตรงๆ
-- ต้องบันทึกผ่าน SECURITY DEFINER function perform_draw() เท่านั้น
create policy "assignments_select_all"
  on public.assignments
  for select
  to anon, authenticated
  using (true);

-- จำกัดสิทธิ์ระดับตารางเพิ่มเติม (defense in depth)
revoke update, delete on public.rooms from anon, authenticated;
revoke update, delete on public.participants from anon, authenticated;
revoke insert, update, delete on public.assignments from anon, authenticated;

-- หมายเหตุ: ไม่ควรให้ frontend เห็น organizer_token_hash แม้จะเป็น hash ก็ตาม
-- แต่เพื่อให้ select(*) ทำงานเรียบง่าย เราคงคอลัมน์นี้ไว้เป็น SHA-256 hash ของสุ่ม 32 ไบต์
-- ซึ่งไม่สามารถย้อนกลับเป็น token ดิบได้

-- ----------------------------------------------------------------------------
-- 3. SECURITY DEFINER RPC Functions
-- ----------------------------------------------------------------------------

-- ล็อกห้องลงทะเบียน: ต้องใช้ organizer_token ที่ตรงกับ hash ในห้อง และต้องมีผู้เข้าร่วม >= 3 คน
create or replace function public.lock_room(
  p_room_id uuid,
  p_organizer_token text
)
returns public.rooms
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_room public.rooms;
  v_token_hash text;
  v_participant_count integer;
begin
  if p_organizer_token is null or char_length(trim(p_organizer_token)) = 0 then
    raise exception 'ต้องระบุรหัสผู้สร้างห้อง (organizer token)';
  end if;

  -- ล็อกแถวห้องเพื่อป้องกัน race condition
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ไม่พบห้องนี้';
  end if;

  if v_room.status <> 'open' then
    raise exception 'ห้องนี้ไม่ได้อยู่ในสถานะเปิดรับลงทะเบียน';
  end if;

  v_token_hash := encode(digest(p_organizer_token, 'sha256'), 'hex');
  if v_token_hash <> v_room.organizer_token_hash then
    raise exception 'รหัสผู้สร้างห้องไม่ถูกต้อง';
  end if;

  select count(*) into v_participant_count
  from public.participants
  where room_id = p_room_id;

  if v_participant_count < 3 then
    raise exception 'ต้องมีผู้เข้าร่วมอย่างน้อย 3 คนจึงจะล็อกห้องได้ (ปัจจุบันมี % คน)', v_participant_count;
  end if;

  update public.rooms
  set status = 'locked'
  where id = p_room_id
  returning * into v_room;

  return v_room;
end;
$$;

-- บันทึกผลการจับฉลากทั้งหมดแบบ Atomic (สุ่มได้ครั้งเดียว ห้ามสุ่มซ้ำ)
-- p_assignments รูปแบบ: [{ "giver_id": "<uuid>", "ciphertext": "<base64>" }, ...]
create or replace function public.perform_draw(
  p_room_id uuid,
  p_assignments jsonb
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
  v_participant_count integer;
  v_input_count integer;
  v_distinct_givers integer;
  v_matched_givers integer;
  v_empty_ciphertexts integer;
  v_existing_assignments integer;
begin
  if p_assignments is null or jsonb_typeof(p_assignments) <> 'array' then
    raise exception 'รูปแบบข้อมูลผลจับฉลากไม่ถูกต้อง';
  end if;

  -- ล็อกแถวห้องเพื่อรับประกันว่ากดสุ่มพร้อมกันสองคนจะสำเร็จได้เพียงคนเดียว
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ไม่พบห้องนี้';
  end if;

  if v_room.status = 'drawn' or v_room.drawn_at is not null then
    raise exception 'ห้องนี้ทำการจับฉลากไปแล้ว ไม่สามารถสุ่มซ้ำได้';
  end if;

  if v_room.status <> 'locked' then
    raise exception 'ต้องล็อกห้องก่อนจึงจะจับฉลากได้';
  end if;

  select count(*) into v_existing_assignments
  from public.assignments
  where room_id = p_room_id;

  if v_existing_assignments > 0 then
    raise exception 'ห้องนี้มีผลการจับฉลากอยู่แล้ว';
  end if;

  select count(*) into v_participant_count
  from public.participants
  where room_id = p_room_id;

  if v_participant_count < 3 then
    raise exception 'ต้องมีผู้เข้าร่วมอย่างน้อย 3 คนจึงจะจับฉลากได้';
  end if;

  v_input_count := jsonb_array_length(p_assignments);
  if v_input_count <> v_participant_count then
    raise exception 'จำนวนผลจับฉลาก (%) ไม่ตรงกับจำนวนผู้เข้าร่วม (%)', v_input_count, v_participant_count;
  end if;

  -- ตรวจสอบว่าไม่มี ciphertext ว่าง และทุก giver_id ไม่ซ้ำกันและอยู่ในห้องนี้จริง
  with parsed as (
    select
      nullif(trim(elem->>'giver_id'), '')::uuid as giver_id,
      nullif(trim(elem->>'ciphertext'), '') as ciphertext
    from jsonb_array_elements(p_assignments) as elem
  )
  select
    count(distinct parsed.giver_id),
    count(distinct p.id),
    count(*) filter (where parsed.ciphertext is null or parsed.giver_id is null)
  into v_distinct_givers, v_matched_givers, v_empty_ciphertexts
  from parsed
  left join public.participants p
    on p.id = parsed.giver_id
   and p.room_id = p_room_id;

  if v_empty_ciphertexts > 0 then
    raise exception 'พบข้อมูล ciphertext หรือ giver_id ที่ว่างเปล่า';
  end if;

  if v_distinct_givers <> v_participant_count or v_matched_givers <> v_participant_count then
    raise exception 'รายการผู้ให้ต้องตรงกับผู้เข้าร่วมทุกคนในห้องแบบ 1 ต่อ 1';
  end if;

  insert into public.assignments (giver_id, room_id, ciphertext)
  select
    (elem->>'giver_id')::uuid,
    p_room_id,
    elem->>'ciphertext'
  from jsonb_array_elements(p_assignments) as elem;

  update public.rooms
  set status = 'drawn',
      drawn_at = now()
  where id = p_room_id
  returning * into v_room;

  return v_room;
end;
$$;

-- อนุญาตให้ anon / authenticated เรียก RPC ทั้งสองตัวได้
revoke all on function public.lock_room(uuid, text) from public;
revoke all on function public.perform_draw(uuid, jsonb) from public;
grant execute on function public.lock_room(uuid, text) to anon, authenticated;
grant execute on function public.perform_draw(uuid, jsonb) to anon, authenticated;
