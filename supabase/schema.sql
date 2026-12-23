-- ============================================================================
-- จับฉลากของขวัญปีใหม่ (Secret Santa) — Simple & Zero-Middleman Schema
-- รันไฟล์นี้ทั้งหมดใน Supabase SQL Editor เพียงครั้งเดียว
-- (หมายเหตุ: หากเคยรัน schema เวอร์ชันเก่าแล้ว ไฟล์นี้จะล้างตารางเดิมให้เป็นเวอร์ชันใหม่)
-- ============================================================================

create extension if not exists pgcrypto;

-- ล้างของเดิม (ถ้ามี) เพื่อให้รันซ้ำได้สะอาด
drop function if exists public.view_my_gift(uuid, uuid, text);
drop function if exists public.draw_my_gift(uuid, uuid, text);
drop function if exists public.create_room_with_participants(text, text, text, text[]);
drop function if exists public._generate_room_cycle(uuid);
drop function if exists public.perform_draw(uuid, jsonb);
drop function if exists public.lock_room(uuid, text);

drop table if exists public.assignments cascade;
drop table if exists public.participants cascade;
drop table if exists public.rooms cascade;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0 and char_length(name) <= 120),
  budget text not null default '' check (char_length(budget) <= 120),
  note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'drawing', 'completed')),
  created_at timestamptz not null default now()
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0 and char_length(display_name) <= 80),
  wishlist text not null default '' check (char_length(wishlist) <= 500),
  has_drawn boolean not null default false,
  drawn_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, display_name)
);

-- ตารางจับฉลากลับ: ปิดการอ่าน/เขียนตรงๆ จาก API 100% (เข้าถึงได้ผ่าน RPC เท่านั้น)
-- เมื่อแต่ละคนกดสุ่มและตั้ง PIN 4 หลักแล้ว ระบบจะเข้ารหัสผลเก็บใน encrypted_result
-- และล้าง recipient_id เป็น NULL ทันที เพื่อไม่ให้เหลือคู่จับฉลากแบบ plaintext
create table public.assignments (
  giver_id uuid primary key references public.participants(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  recipient_id uuid references public.participants(id) on delete set null,
  pin_hash text,
  encrypted_result text
);

create index idx_participants_room_id on public.participants(room_id);
create index idx_assignments_room_id on public.assignments(room_id);

-- ----------------------------------------------------------------------------
-- 2. Row Level Security (RLS)
-- ----------------------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.assignments enable row level security;

-- rooms: อ่านได้ทุกคน, สร้างห้องใหม่ได้เฉพาะสถานะ 'open', ห้ามแก้/ลบตรงๆ
create policy "rooms_select_all"
  on public.rooms for select
  to anon, authenticated
  using (true);

create policy "rooms_insert_open"
  on public.rooms for insert
  to anon, authenticated
  with check (status = 'open');

-- participants: อ่านได้ทุกคน, เพิ่ม/ลบรายชื่อได้เฉพาะตอนยังไม่มีใครกดสุ่ม (status = 'open')
create policy "participants_select_all"
  on public.participants for select
  to anon, authenticated
  using (true);

create policy "participants_insert_when_open"
  on public.participants for insert
  to anon, authenticated
  with check (
    has_drawn = false
    and drawn_at is null
    and exists (
      select 1 from public.rooms r
      where r.id = room_id and r.status = 'open'
    )
  );

create policy "participants_delete_when_open"
  on public.participants for delete
  to anon, authenticated
  using (
    exists (
      select 1 from public.rooms r
      where r.id = room_id and r.status = 'open'
    )
  );

-- assignments: ไม่มี policy เลย = ห้ามอ่าน/เขียนตรงๆ จาก API โดยเด็ดขาด!
revoke update, delete on public.rooms from anon, authenticated;
revoke update on public.participants from anon, authenticated;
revoke all on public.assignments from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Internal Helper: สร้างลูปสุ่ม Sattolo's Algorithm ใน Postgres
--    (ไม่ผ่านมนุษย์เป็นคนกลาง รับประกัน 100% ว่าไม่ซ้ำและไม่มีใครได้ตัวเอง)
-- ----------------------------------------------------------------------------

create or replace function public._generate_room_cycle(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ids uuid[];
  v_recipients uuid[];
  v_n integer;
  v_i integer;
  v_j integer;
  v_tmp uuid;
  v_bytes bytea;
  v_rand bigint;
  v_limit bigint;
begin
  select array_agg(id order by id)
    into v_ids
  from public.participants
  where room_id = p_room_id;

  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n < 3 then
    raise exception 'ต้องมีผู้เข้าร่วมอย่างน้อย 3 คนจึงจะเริ่มสุ่มได้ (ปัจจุบันมี % คน)', v_n;
  end if;

  v_recipients := v_ids;

  -- Sattolo's algorithm (1-indexed array): สับให้เป็นวงจรเดียว ไม่มีใครจับได้ตัวเอง
  for v_i in reverse v_n..2 loop
    v_limit := 4294967296 - (4294967296 % (v_i - 1));
    loop
      v_bytes := gen_random_bytes(4);
      v_rand := (get_byte(v_bytes, 0)::bigint << 24)
              + (get_byte(v_bytes, 1)::bigint << 16)
              + (get_byte(v_bytes, 2)::bigint << 8)
              +  get_byte(v_bytes, 3)::bigint;
      exit when v_rand < v_limit;
    end loop;

    v_j := ((v_rand % (v_i - 1))::integer) + 1;
    v_tmp := v_recipients[v_i];
    v_recipients[v_i] := v_recipients[v_j];
    v_recipients[v_j] := v_tmp;
  end loop;

  for v_i in 1..v_n loop
    insert into public.assignments (giver_id, room_id, recipient_id)
    values (v_ids[v_i], p_room_id, v_recipients[v_i]);
  end loop;

  update public.rooms
  set status = 'drawing'
  where id = p_room_id;
end;
$$;

revoke all on function public._generate_room_cycle(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Public RPC Functions
-- ----------------------------------------------------------------------------

-- สร้างห้องพร้อมเพิ่มรายชื่อทั้งหมดในครั้งเดียว
create or replace function public.create_room_with_participants(
  p_name text,
  p_budget text default '',
  p_note text default '',
  p_names text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_raw_name text;
  v_clean_name text;
begin
  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'กรุณาตั้งชื่อห้อง';
  end if;

  insert into public.rooms (name, budget, note, status)
  values (
    left(trim(p_name), 120),
    left(coalesce(trim(p_budget), ''), 120),
    left(coalesce(trim(p_note), ''), 1000),
    'open'
  )
  returning id into v_room_id;

  if p_names is not null then
    foreach v_raw_name in array p_names loop
      v_clean_name := left(trim(coalesce(v_raw_name, '')), 80);
      if char_length(v_clean_name) > 0 then
        insert into public.participants (room_id, display_name)
        values (v_room_id, v_clean_name)
        on conflict (room_id, display_name) do nothing;
      end if;
    end loop;
  end if;

  return v_room_id;
end;
$$;

-- กดสุ่มของขวัญด้วยตัวเอง: ตั้ง PIN 4 หลัก เพื่อล็อกผลของตัวเองแล้วล้างคู่ plaintext ทันที
create or replace function public.draw_my_gift(
  p_room_id uuid,
  p_participant_id uuid,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_room public.rooms;
  v_participant public.participants;
  v_recipient_id uuid;
  v_recipient public.participants;
  v_payload jsonb;
  v_remaining integer;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'รหัส PIN ต้องเป็นตัวเลข 4 หลัก';
  end if;

  -- ล็อกแถวห้องเพื่อป้องกัน race condition เมื่อหลายคนกดสุ่มพร้อมกัน
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ไม่พบห้องจับฉลากนี้';
  end if;

  select * into v_participant
  from public.participants
  where id = p_participant_id
    and room_id = p_room_id
  for update;

  if not found then
    raise exception 'ไม่พบชื่อนี้ในห้อง';
  end if;

  if v_participant.has_drawn then
    raise exception 'ชื่อนี้กดสุ่มไปแล้ว กรุณาใช้รหัส PIN เพื่อเปิดดูผลแทน';
  end if;

  -- ถ้าเป็นคนแรกที่กดสุ่ม ระบบจะสร้างลูปสุ่มแบบไม่มีใครซ้ำให้อัตโนมัติทันที
  if v_room.status = 'open' then
    perform public._generate_room_cycle(p_room_id);
  end if;

  select recipient_id into v_recipient_id
  from public.assignments
  where giver_id = p_participant_id
    and room_id = p_room_id
  for update;

  if v_recipient_id is null then
    raise exception 'ไม่พบผลการจับฉลากสำหรับชื่อนี้';
  end if;

  select * into v_recipient
  from public.participants
  where id = v_recipient_id;

  v_payload := jsonb_build_object(
    'recipientName', v_recipient.display_name,
    'recipientWishlist', coalesce(v_recipient.wishlist, '')
  );

  -- เข้ารหัสผลด้วย PIN 4 หลักของผู้ใช้ และล้าง recipient_id ทิ้งทันที
  update public.assignments
  set pin_hash = crypt(p_pin, gen_salt('bf', 8)),
      encrypted_result = encode(pgp_sym_encrypt(v_payload::text, p_pin), 'base64'),
      recipient_id = null
  where giver_id = p_participant_id
    and room_id = p_room_id;

  update public.participants
  set has_drawn = true,
      drawn_at = now()
  where id = p_participant_id;

  -- ถ้าสุ่มครบทุกคนแล้ว เปลี่ยนสถานะห้องเป็น completed
  select count(*) into v_remaining
  from public.participants
  where room_id = p_room_id
    and has_drawn = false;

  if v_remaining = 0 then
    update public.rooms
    set status = 'completed'
    where id = p_room_id;
  end if;

  return v_payload;
end;
$$;

-- กลับมาเปิดดูผลจับฉลากของตัวเองอีกครั้งด้วย PIN 4 หลัก
create or replace function public.view_my_gift(
  p_room_id uuid,
  p_participant_id uuid,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_has_drawn boolean;
  v_pin_hash text;
  v_encrypted text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'รหัส PIN ต้องเป็นตัวเลข 4 หลัก';
  end if;

  select has_drawn into v_has_drawn
  from public.participants
  where id = p_participant_id
    and room_id = p_room_id;

  if not found then
    raise exception 'ไม่พบชื่อนี้ในห้อง';
  end if;

  if not v_has_drawn then
    raise exception 'ชื่อนี้ยังไม่ได้กดสุ่ม';
  end if;

  select pin_hash, encrypted_result
    into v_pin_hash, v_encrypted
  from public.assignments
  where giver_id = p_participant_id
    and room_id = p_room_id;

  if v_pin_hash is null or v_encrypted is null then
    raise exception 'ไม่พบข้อมูลผลจับฉลากที่เข้ารหัส';
  end if;

  if crypt(p_pin, v_pin_hash) <> v_pin_hash then
    raise exception 'รหัส PIN ไม่ถูกต้อง ลองใหม่อีกครั้งนะครับ';
  end if;

  return pgp_sym_decrypt(decode(v_encrypted, 'base64'), p_pin)::jsonb;
end;
$$;

revoke all on function public.create_room_with_participants(text, text, text, text[]) from public;
revoke all on function public.draw_my_gift(uuid, uuid, text) from public;
revoke all on function public.view_my_gift(uuid, uuid, text) from public;

grant execute on function public.create_room_with_participants(text, text, text, text[]) to anon, authenticated;
grant execute on function public.draw_my_gift(uuid, uuid, text) to anon, authenticated;
grant execute on function public.view_my_gift(uuid, uuid, text) to anon, authenticated;
