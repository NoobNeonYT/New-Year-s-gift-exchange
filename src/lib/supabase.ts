import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

export type RoomStatus = 'open' | 'drawing' | 'completed';

export interface Room {
  id: string;
  name: string;
  budget: string;
  note: string;
  status: RoomStatus;
  created_at: string;
}

export interface Participant {
  id: string;
  room_id: string;
  display_name: string;
  wishlist: string;
  has_drawn: boolean;
  drawn_at: string | null;
  created_at: string;
}

export interface GiftResult {
  recipientName: string;
  recipientWishlist: string;
}

function requireClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase (VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY)'
    );
  }
  return supabase;
}

export async function createRoomWithParticipants(input: {
  name: string;
  budget?: string;
  note?: string;
  names: string[];
}): Promise<string> {
  const client = requireClient();
  const { data, error } = await client.rpc('create_room_with_participants', {
    p_name: input.name.trim(),
    p_budget: (input.budget ?? '').trim(),
    p_note: (input.note ?? '').trim(),
    p_names: input.names,
  });

  if (error || !data) {
    throw new Error(error?.message || 'สร้างห้องไม่สำเร็จ');
  }
  return data as string;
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
    throw new Error(`โหลดรายชื่อไม่สำเร็จ: ${error.message}`);
  }
  return (data ?? []) as Participant[];
}

export async function addParticipant(input: {
  roomId: string;
  displayName: string;
  wishlist?: string;
}): Promise<Participant> {
  const client = requireClient();
  const { data, error } = await client
    .from('participants')
    .insert({
      room_id: input.roomId,
      display_name: input.displayName.trim(),
      wishlist: (input.wishlist ?? '').trim(),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('มีชื่อนี้อยู่ในห้องแล้ว');
    }
    throw new Error(`เพิ่มชื่อไม่สำเร็จ: ${error.message}`);
  }
  return data as Participant;
}

export async function removeParticipant(participantId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('participants')
    .delete()
    .eq('id', participantId);

  if (error) {
    throw new Error(`ลบชื่อไม่สำเร็จ: ${error.message}`);
  }
}

export async function drawMyGift(
  roomId: string,
  participantId: string,
  pin: string
): Promise<GiftResult> {
  const client = requireClient();
  const { data, error } = await client.rpc('draw_my_gift', {
    p_room_id: roomId,
    p_participant_id: participantId,
    p_pin: pin,
  });

  if (error || !data) {
    throw new Error(error?.message || 'สุ่มจับฉลากไม่สำเร็จ');
  }
  return data as GiftResult;
}

export async function viewMyGift(
  roomId: string,
  participantId: string,
  pin: string
): Promise<GiftResult> {
  const client = requireClient();
  const { data, error } = await client.rpc('view_my_gift', {
    p_room_id: roomId,
    p_participant_id: participantId,
    p_pin: pin,
  });

  if (error || !data) {
    throw new Error(error?.message || 'รหัส PIN ไม่ถูกต้อง');
  }
  return data as GiftResult;
}
