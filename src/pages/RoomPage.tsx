import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  addParticipant,
  drawMyGift,
  getParticipants,
  getRoom,
  isSupabaseConfigured,
  removeParticipant,
  viewMyGift,
  type GiftResult,
  type Participant,
  type Room,
} from '../lib/supabase';
import { GiftReveal } from '../components/GiftReveal';
import { PinPad } from '../components/PinPad';

export function RoomPage() {
  const { roomId = '' } = useParams();
  const location = useLocation();
  const justCreated = Boolean((location.state as { justCreated?: boolean } | null)?.justCreated);

  const [room, setRoom] = useState<Room | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Add participant form (only while room.status === 'open')
  const [newName, setNewName] = useState('');
  const [newWishlist, setNewWishlist] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // Selected participant modal/panel for Draw or View
  const [activeParticipant, setActiveParticipant] = useState<Participant | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [revealed, setRevealed] = useState<{
    giverName: string;
    result: GiftResult;
  } | null>(null);

  const shareUrl = `${window.location.origin}${window.location.pathname}#/room/${roomId}`;
  const drawnCount = participants.filter((p) => p.has_drawn).length;
  const canStartDraw = participants.length >= 3;

  const loadRoomData = useCallback(async () => {
    if (!roomId || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoadError('');
    try {
      const [fetchedRoom, fetchedParticipants] = await Promise.all([
        getRoom(roomId),
        getParticipants(roomId),
      ]);
      setRoom(fetchedRoom);
      setParticipants(fetchedParticipants);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'โหลดข้อมูลห้องไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    void loadRoomData();
  }, [loadRoomData]);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      window.prompt('คัดลอกลิงก์นี้ส่งเข้ากลุ่ม LINE:', shareUrl);
    }
  }

  async function handleAddParticipant(e: FormEvent) {
    e.preventDefault();
    setAddError('');
    if (!newName.trim()) return;

    setAdding(true);
    try {
      const created = await addParticipant({
        roomId,
        displayName: newName,
        wishlist: newWishlist,
      });
      setParticipants((prev) => [...prev, created]);
      setNewName('');
      setNewWishlist('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'เพิ่มชื่อไม่สำเร็จ');
    } finally {
      setAdding(false);
    }
  }

  async function handleRemoveParticipant(p: Participant) {
    if (!window.confirm(`ลบชื่อ "${p.display_name}" ออกจากห้องใช่ไหม?`)) return;
    try {
      await removeParticipant(p.id);
      setParticipants((prev) => prev.filter((item) => item.id !== p.id));
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'ลบชื่อไม่สำเร็จ');
    }
  }

  function openParticipant(p: Participant) {
    if (!p.has_drawn && !canStartDraw) return;
    setActiveParticipant(p);
    setActionError('');
    setRevealed(null);
  }

  function closeModal() {
    setActiveParticipant(null);
    setActionError('');
    setRevealed(null);
  }

  const handlePinComplete = useCallback(
    async (pin: string) => {
      if (!activeParticipant) return;
      setActionError('');
      setActionLoading(true);
      try {
        const result = activeParticipant.has_drawn
          ? await viewMyGift(roomId, activeParticipant.id, pin)
          : await drawMyGift(roomId, activeParticipant.id, pin);

        setRevealed({ giverName: activeParticipant.display_name, result });

        if (!activeParticipant.has_drawn) {
          await loadRoomData();
        }
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่');
      } finally {
        setActionLoading(false);
      }
    },
    [activeParticipant, roomId, loadRoomData]
  );

  if (!isSupabaseConfigured) {
    return (
      <div className="rounded-3xl border border-amber-300 bg-amber-50 p-6 text-center text-amber-900">
        <p className="text-lg font-bold">⚠️ ยังไม่ได้ตั้งค่า Supabase</p>
        <Link to="/" className="mt-4 inline-block rounded-full bg-red-600 px-5 py-2 text-sm font-bold text-white">
          กลับหน้าหลัก
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-stone-200 bg-white p-10 text-center text-stone-600 shadow-sm">
        <p className="text-3xl" aria-hidden="true">🎁</p>
        <p className="mt-2 text-sm font-medium">กำลังโหลดห้องจับฉลาก...</p>
      </div>
    );
  }

  if (loadError || !room) {
    return (
      <div className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <p className="text-3xl" aria-hidden="true">🤔</p>
        <h2 className="mt-3 text-lg font-bold text-stone-800">
          {loadError ? 'โหลดห้องไม่สำเร็จ' : 'ไม่พบห้องจับฉลากนี้'}
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          {loadError || 'ลิงก์อาจไม่ถูกต้อง'}
        </p>
        <Link
          to="/"
          className="mt-5 inline-block rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white"
        >
          กลับไปสร้างห้องใหม่
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Room Header */}
      <section className="rounded-3xl border border-amber-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-extrabold text-stone-900 sm:text-3xl">
              {room.name}
            </h1>
            {(room.budget || room.note) && (
              <p className="mt-1 text-sm text-stone-600">
                {room.budget && <span className="mr-3">💰 {room.budget}</span>}
                {room.note && <span>📌 {room.note}</span>}
              </p>
            )}
          </div>

          <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
            สุ่มแล้ว {drawnCount} / {participants.length} คน
          </span>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex-1 cursor-pointer rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
          >
            {copiedLink ? '✅ คัดลอกลิงก์แล้ว! เอาไปวางใน LINE ได้เลย' : '📲 คัดลอกลิงก์ส่งเข้า LINE'}
          </button>
          <button
            type="button"
            onClick={() => void loadRoomData()}
            className="cursor-pointer rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            ↻ รีเฟรช
          </button>
        </div>

        {justCreated && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
            🎉 สร้างห้องสำเร็จแล้ว! กดคัดลอกลิงก์ด้านบนส่งให้เพื่อนในกลุ่มได้เลย
          </p>
        )}
      </section>

      {/* Main Action: Tap Your Name */}
      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4">
          <h2 className="text-lg font-extrabold text-stone-900">
            👇 กดเลือกชื่อของคุณ
          </h2>
          <p className="mt-0.5 text-sm text-stone-600">
            {!canStartDraw
              ? `เพิ่มชื่อให้ครบอย่างน้อย 3 คนก่อนนะครับ (ขาดอีก ${3 - participants.length} คน)`
              : room.status === 'completed'
                ? 'ทุกคนสุ่มครบแล้ว! กดชื่อตัวเองเพื่อใส่ PIN 4 หลักกลับมาดูผลได้ตลอด'
                : 'ยังไม่สุ่ม = ตั้ง PIN 4 หลักแล้วสุ่มเลย · สุ่มแล้ว = ใส่ PIN 4 หลักเพื่อดูผล'}
          </p>
        </div>

        {participants.length === 0 ? (
          <p className="rounded-2xl bg-stone-50 py-8 text-center text-sm text-stone-500">
            ยังไม่มีรายชื่อ — เพิ่มชื่อเพื่อนด้านล่างได้เลย
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {participants.map((p) => {
              const disabled = !p.has_drawn && !canStartDraw;
              return (
                <div key={p.id} className="relative">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => openParticipant(p)}
                    className={`flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 px-3 py-5 text-center transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55 ${
                      p.has_drawn
                        ? 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-400'
                        : 'border-red-100 bg-gradient-to-b from-white to-red-50/60 shadow-xs hover:border-red-400 hover:shadow-sm'
                    }`}
                  >
                    <span className="text-3xl" aria-hidden="true">
                      {p.has_drawn ? '✅' : '🎁'}
                    </span>
                    <span className="mt-2 break-words text-sm font-bold text-stone-900 sm:text-base">
                      {p.display_name}
                    </span>
                    <span
                      className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        p.has_drawn
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {p.has_drawn ? 'ดูผล (ใส่ PIN)' : 'กดเพื่อสุ่ม'}
                    </span>
                  </button>

                  {room.status === 'open' && !p.has_drawn && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveParticipant(p)}
                      title={`ลบ ${p.display_name}`}
                      aria-label={`ลบ ${p.display_name}`}
                      className="absolute right-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-stone-100 text-xs font-bold text-stone-500 transition hover:bg-red-100 hover:text-red-700"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Add name inline while room is open (before first draw) */}
        {room.status === 'open' && (
          <form
            onSubmit={handleAddParticipant}
            className="mt-5 rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 p-4"
          >
            <p className="mb-2 text-xs font-bold text-stone-700">
              ＋ เพิ่มชื่อเพื่อน (เพิ่มได้จนกว่าจะมีคนแรกกดสุ่ม)
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                required
                maxLength={80}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="ชื่อเพื่อน"
                className="flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-red-500"
              />
              <input
                type="text"
                maxLength={500}
                value={newWishlist}
                onChange={(e) => setNewWishlist(e.target.value)}
                placeholder="ของที่อยากได้ (ไม่บังคับ)"
                className="flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-red-500"
              />
              <button
                type="submit"
                disabled={adding || !newName.trim()}
                className="shrink-0 cursor-pointer rounded-xl bg-stone-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-stone-900 disabled:bg-stone-300"
              >
                {adding ? '...' : 'เพิ่ม'}
              </button>
            </div>
            {addError && <p className="mt-2 text-xs font-semibold text-red-600">{addError}</p>}
          </form>
        )}

        {room.status !== 'open' && (
          <p className="mt-4 text-center text-xs text-stone-500">
            🔒 เริ่มการสุ่มแล้ว — รายชื่อถูกล็อกอัตโนมัติเพื่อไม่ให้ผลซ้ำหรือคลาดเคลื่อน
          </p>
        )}
      </section>

      {/* Modal for PIN Draw / View */}
      {activeParticipant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !actionLoading) closeModal();
          }}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            {revealed ? (
              <GiftReveal
                giverName={revealed.giverName}
                recipientName={revealed.result.recipientName}
                recipientWishlist={revealed.result.recipientWishlist}
                onHide={closeModal}
              />
            ) : (
              <div>
                <div className="mb-4 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xl font-extrabold text-stone-900">
                      {activeParticipant.has_drawn
                        ? `ดูผลของ ${activeParticipant.display_name}`
                        : `คุณคือ ${activeParticipant.display_name} ใช่ไหม?`}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-stone-600">
                      {activeParticipant.has_drawn
                        ? 'กรอกรหัส PIN 4 หลักที่ตั้งไว้ตอนสุ่ม เพื่อเปิดดูชื่ออีกครั้ง'
                        : 'ตั้งรหัส PIN 4 หลักสำหรับชื่อนี้ (จำไว้ใช้กลับมาดูผลอีกครั้งนะ!)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={closeModal}
                    aria-label="ปิด"
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-stone-100 text-lg text-stone-600 hover:bg-stone-200"
                  >
                    ×
                  </button>
                </div>

                <PinPad
                  disabled={actionLoading}
                  error={actionError}
                  submitLabel={activeParticipant.has_drawn ? '🔓 เปิดดูผล' : '🎁 ยืนยันและสุ่มเลย!'}
                  onComplete={(pin) => void handlePinComplete(pin)}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
