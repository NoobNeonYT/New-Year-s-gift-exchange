import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { createRoomWithParticipants, isSupabaseConfigured } from '../lib/supabase';

export function HomePage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [namesText, setNamesText] = useState('');
  const [budget, setBudget] = useState('');
  const [note, setNote] = useState('');
  const [showOptions, setShowOptions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const parsedNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const line of namesText.split(/\r?\n/)) {
      const clean = line.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
    return list;
  }, [namesText]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('กรุณาตั้งชื่อห้อง');
      return;
    }

    setSubmitting(true);
    try {
      const roomId = await createRoomWithParticipants({
        name,
        budget,
        note,
        names: parsedNames,
      });
      navigate(`/room/${roomId}`, { state: { justCreated: true } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'สร้างห้องไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Compact Hero */}
      <section className="rounded-3xl bg-gradient-to-br from-red-600 via-red-700 to-amber-600 p-6 text-white shadow-lg sm:p-7">
        <h1 className="text-2xl font-extrabold leading-snug sm:text-3xl">
          🎁 จับฉลากของขวัญปีใหม่
        </h1>
        <p className="mt-2 text-sm text-red-50 sm:text-base">
          พิมพ์ชื่อ → ส่งลิงก์เข้า LINE → ทุกคนกดชื่อตัวเองแล้วสุ่มได้เลย!
          <br className="hidden sm:block" />
          ไม่ซ้ำกันแน่นอน ไม่มีคนกลาง กลับมาดูผลด้วย PIN 4 หลักได้ตลอด
        </p>
      </section>

      {!isSupabaseConfigured && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">⚠️ ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase</p>
          <p className="mt-1">
            กรุณากำหนด <code className="font-mono-safe rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code>{' '}
            และ <code className="font-mono-safe rounded bg-amber-100 px-1">VITE_SUPABASE_ANON_KEY</code>
          </p>
        </div>
      )}

      {/* Simple Create Room Form */}
      <section className="rounded-3xl border border-amber-200/80 bg-white p-6 shadow-sm sm:p-7">
        <h2 className="text-xl font-bold text-stone-800">สร้างห้องจับฉลาก</h2>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="room-name" className="block text-sm font-semibold text-stone-700">
              ชื่อห้อง <span className="text-red-600">*</span>
            </label>
            <input
              id="room-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น ปีใหม่แก๊งเพื่อน 2027"
              className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="room-names" className="block text-sm font-semibold text-stone-700">
                รายชื่อเพื่อนในห้อง (บรรทัดละ 1 ชื่อ)
              </label>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                {parsedNames.length} คน
              </span>
            </div>
            <textarea
              id="room-names"
              rows={5}
              value={namesText}
              onChange={(e) => setNamesText(e.target.value)}
              placeholder={'มิว\nต้น\nแนน\nบอส'}
              className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm leading-relaxed outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
            <p className="mt-1 text-xs text-stone-500">
              เพิ่มทีหลังในหน้าห้องก็ได้ (ต้องมีอย่างน้อย 3 คนก่อนเริ่มสุ่ม)
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="cursor-pointer text-xs font-semibold text-stone-600 underline decoration-stone-300 underline-offset-2 hover:text-red-700"
          >
            {showOptions ? '▲ ซ่อนงบประมาณ / หมายเหตุ' : '＋ ใส่งบประมาณหรือหมายเหตุ (ไม่บังคับ)'}
          </button>

          {showOptions && (
            <div className="grid gap-3 rounded-2xl border border-stone-200 bg-stone-50/70 p-4 sm:grid-cols-2">
              <div>
                <label htmlFor="room-budget" className="block text-xs font-semibold text-stone-700">
                  งบประมาณ
                </label>
                <input
                  id="room-budget"
                  type="text"
                  maxLength={120}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="เช่น 300 - 500 บาท"
                  className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label htmlFor="room-note" className="block text-xs font-semibold text-stone-700">
                  หมายเหตุ
                </label>
                <input
                  id="room-note"
                  type="text"
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น แลกของวันศุกร์ 18:00 น."
                  className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-500"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="w-full cursor-pointer rounded-2xl bg-red-600 px-6 py-3.5 text-base font-bold text-white shadow-md transition hover:bg-red-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            {submitting ? 'กำลังสร้างห้อง...' : '🎁 สร้างห้องจับฉลาก'}
          </button>
        </form>
      </section>

      {/* 3-Step Summary */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-amber-200 bg-white p-4 text-center shadow-xs">
          <div className="text-2xl" aria-hidden="true">1️⃣</div>
          <p className="mt-1.5 text-sm font-bold text-stone-800">พิมพ์ชื่อทุกคน</p>
          <p className="mt-0.5 text-xs text-stone-600">ไม่ต้องสมัคร ไม่ต้องล็อกอิน</p>
        </div>
        <div className="rounded-2xl border border-red-200 bg-white p-4 text-center shadow-xs">
          <div className="text-2xl" aria-hidden="true">2️⃣</div>
          <p className="mt-1.5 text-sm font-bold text-stone-800">ส่งลิงก์เข้า LINE</p>
          <p className="mt-0.5 text-xs text-stone-600">กดเปิดได้ทันทีในแอป LINE</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 text-center shadow-xs">
          <div className="text-2xl" aria-hidden="true">3️⃣</div>
          <p className="mt-1.5 text-sm font-bold text-stone-800">กดชื่อตัวเองแล้วสุ่ม</p>
          <p className="mt-0.5 text-xs text-stone-600">ตั้ง PIN 4 หลักไว้กลับมาดูใหม่</p>
        </div>
      </section>
    </div>
  );
}
