import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { EncryptedAssignmentInput } from './draw';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

export type RoomStatus = 'open' | 'locked' | 'drawn';

export interface Room {
  id: string;
  name: string;
  budget: string;
  exchange_date: string | null;
  note: string;
  status: RoomStatus;
  organizer_token_hash: string;
  created_at: string;
  drawn_at: string | null;
}

export interface Participant {
  id: string;
  room_id: string;
  display_name: string;
  public_key: string;
  wrapped_private_key: string;
  salt: string;
  iv: string;
  wishlist: string;
  created_at: string;
}

export interface Assignment {
  giver_id: string;
  room_id: string;
  ciphertext: string;
}

export interface CreateRoomInput {
  name: string;
  budget: string;
  exchangeDate: string | null;
  note: string;
  organizerTokenHash: string;
}

export interface JoinRoomInput {
  roomId: string;
  displayName: string;
  publicKey: string;
  wrappedPrivateKey: string;
  salt: string;
  iv: string;
  wishlist: string;
}

function requireClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase (VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY)'
    );
  }
  return supabase;
}

export async function createRoom(input: CreateRoomInput): Promise<Room> {
  const client = requireClient();
  const { data, error } = await client
    .from('rooms')
    .insert({
      name: input.name.trim(),
      budget: input.budget.trim(),
      exchange_date: input.exchangeDate || null,
      note: input.note.trim(),
      status: 'open',
      organizer_token_hash: input.organizerTokenHash,
    })
    .select()
    .single();

  if (error) {
    throw new Error(`สร้างห้องไม่สำเร็จ: ${error.message}`);
  }
  return data as Room;
}

export async function getRoom(roomId: string): Promise<Room | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();

  if (error) {
    throw new Error(`โหลดข้อมูลห้องไม่สำเร็จ: ${error.message}`);
  }
  return (data as Room | null) ?? null;
}

export async function getParticipants(roomId: string): Promise<Participant[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('participants')
    .select('*')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`โหลดรายชื่อผู้เข้าร่วมไม่สำเร็จ: ${error.message}`);
  }
  return (data ?? []) as Participant[];
}

export async function joinRoom(input: JoinRoomInput): Promise<Participant> {
  const client = requireClient();
  const { data, error } = await client
    .from('participants')
    .insert({
      room_id: input.roomId,
      display_name: input.displayName.trim(),
      public_key: input.publicKey,
      wrapped_private_key: input.wrappedPrivateKey,
      salt: input.salt,
      iv: input.iv,
      wishlist: input.wishlist.trim(),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('มีคนใช้ชื่อนี้ในห้องแล้ว กรุณาใช้ชื่ออื่นหรือเพิ่มชื่อเล่น');
    }
    throw new Error(`เข้าร่วมห้องไม่สำเร็จ: ${error.message}`);
  }
  return data as Participant;
}

export async function lockRoom(roomId: string, organizerToken: string): Promise<Room> {
  const client = requireClient();
  const { data, error } = await client.rpc('lock_room', {
    p_room_id: roomId,
    p_organizer_token: organizerToken,
  });

  if (error) {
    throw new Error(error.message || 'ล็อกห้องไม่สำเร็จ');
  }
  return data as Room;
}

export async function performDraw(
  roomId: string,
  assignments: EncryptedAssignmentInput[]
): Promise<Room> {
  const client = requireClient();
  const { data, error } = await client.rpc('perform_draw', {
    p_room_id: roomId,
    p_assignments: assignments,
  });

  if (error) {
    throw new Error(error.message || 'บันทึกผลจับฉลากไม่สำเร็จ');
  }
  return data as Room;
}

export async function getAssignmentForGiver(
  roomId: string,
  giverId: string
): Promise<Assignment | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('assignments')
    .select('*')
    .eq('room_id', roomId)
    .eq('giver_id', giverId)
    .maybeSingle();

  if (error) {
    throw new Error(`โหลดผลจับฉลากไม่สำเร็จ: ${error.message}`);
  }
  return (data as Assignment | null) ?? null;
}
