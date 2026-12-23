import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { generateOrganizerToken, sha256Hex } from '../lib/crypto';
import { createRoom, isSupabaseConfigured } from '../lib/supabase';

export function organizerStorageKey(roomId: string): string {
  return `secret_santa_org_${roomId}`;
}

export function HomePage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [exchangeDate, setExchangeDate] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('กรุณาตั้งชื่อห้องจับฉลาก');
      return;
    }

    setSubmitting(true);
    try {
      const organizerToken = generateOrganizerToken();
      const organizerTokenHash = await sha256Hex(organizerToken);

      const room = await createRoom({
        name,
        budget,
        exchangeDate: exchangeDate || null,
        note,
        organizerTokenHash,
      });

      // เก็บรหัสผู้สร้างห้องไว้เฉพาะในเครื่องของผู้สร้างเท่านั้น (ฐานข้อมูลเก็บแค่ SHA-256 hash)
      try {
        localStorage.setItem(organizerStorageKey(room.id), organizerToken);
      } catch {
        // กรณีเบราว์เซอร์ปิด localStorage ผู้สร้างยังเข้าห้องได้
      }

      navigate(`/room/${room.id}`, { state: { justCreated: true, organizerToken } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการสร้างห้อง');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="rounded-3xl border border-red-100 bg-gradient-to-br from-red-600 via-red-700 to-amber-600 p-6 text-white shadow-lg sm:p-8">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
            <span>🎄</span>
            <span>สวัสดีปีใหม่ · Zero-Knowledge Secret Santa</span>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold leading-snug sm:text-4xl">
            จับฉลากของขวัญปีใหม่
            <br className="hidden sm:block" /> ที่ไม่มีใครรู้ผล — แม้แต่เจ้าของเว็บ
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-red-50 sm:text-base">
            เข้ารหัสทุกขั้นตอนบนเบราว์เซอร์ของคุณด้วย Web Crypto API
            ส่งลิงก์เข้ากลุ่ม LINE ให้เพื่อนลงทะเบียนได้ง่ายๆ ไม่มีเซิร์ฟเวอร์กลางแอบดูผลแน่นอน
          </p>
        </div>
      </section>

      {!isSupabaseConfigured && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">⚠️ ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase</p>
          <p className="mt-1">
            กรุณากำหนดค่า <code className="font-mono-safe rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code>{' '}
            และ <code className="font-mono-safe rounded bg-amber-100 px-1">VITE_SUPABASE_ANON_KEY</code>{' '}
            ในไฟล์ <code className="font-mono-safe">.env</code> (ดูตัวอย่างใน <code className="font-mono-safe">.env.example</code>)
            ก่อนสร้างหรือเข้าห้อง
          </p>
        </div>
      )}

      {/* Create Room Form */}
      <section className="rounded-3xl border border-amber-200/80 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-5">
          <h2 className="text-xl font-bold text-stone-800">
            ✨ สร้างห้องจับฉลากใหม่
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            ผู้สร้างห้องจะเป็นผู้เข้าร่วมธรรมดาเหมือนทุกคน มีสิทธิ์พิเศษอย่างเดียวคือปุ่ม
            <strong> “ล็อกห้อง”</strong> เมื่อเพื่อนลงทะเบียนครบแล้ว
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
              placeholder="เช่น ปาร์ตี้ปีใหม่แก๊งออฟฟิศ 2027"
              className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="room-budget" className="block text-sm font-semibold text-stone-700">
                งบประมาณของขวัญ
              </label>
              <input
                id="room-budget"
                type="text"
                maxLength={120}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="เช่น 300 - 500 บาท"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>
            <div>
              <label htmlFor="room-date" className="block text-sm font-semibold text-stone-700">
                วันแลกของขวัญ
              </label>
              <input
                id="room-date"
                type="date"
                value={exchangeDate}
                onChange={(e) => setExchangeDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="room-note" className="block text-sm font-semibold text-stone-700">
              หมายเหตุเพิ่มเติม (ถ้ามี)
            </label>
            <textarea
              id="room-note"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ห้ามซื้อของกินหมดอายุไว, ธีมสีแดง-ทอง, เจอกันร้าน..."
              className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="w-full cursor-pointer rounded-xl bg-red-600 px-6 py-3 text-base font-bold text-white shadow-md transition hover:bg-red-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            {submitting ? 'กำลังสร้างห้อง...' : '🎁 สร้างห้องและรับลิงก์เชิญเพื่อน'}
          </button>
        </form>
      </section>

      {/* How privacy works diagram */}
      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-stone-800">
            🔐 ระบบปกป้องความลับยังไง?
          </h2>
          <Link
            to="/trust"
            className="text-sm font-semibold text-red-700 underline decoration-red-300 underline-offset-2 hover:text-red-800"
          >
            อ่านรายละเอียดเต็ม →
          </Link>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          <div className="relative rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-center">
            <div className="text-3xl" aria-hidden="true">🔑</div>
            <p className="mt-2 text-xs font-bold uppercase tracking-wide text-amber-800">
              ขั้นที่ 1
            </p>
            <p className="mt-1 text-sm font-bold text-stone-800">สร้างกุญแจส่วนตัว</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              เบราว์เซอร์สร้างคู่กุญแจ RSA-2048 แล้วล็อกกุญแจลับด้วยรหัสผ่านของคุณก่อนอัปโหลด
            </p>
          </div>

          <div className="relative rounded-2xl border border-red-200 bg-red-50/70 p-4 text-center">
            <div className="text-3xl" aria-hidden="true">🔀</div>
            <p className="mt-2 text-xs font-bold uppercase tracking-wide text-red-800">
              ขั้นที่ 2
            </p>
            <p className="mt-1 text-sm font-bold text-stone-800">สุ่มเป็นวงจรเดียว</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              ใช้อัลกอริทึม Sattolo รับประกันว่าไม่มีใครจับได้ตัวเอง และสุ่มได้ครั้งเดียวเท่านั้น
            </p>
          </div>

          <div className="relative rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
            <div className="text-3xl" aria-hidden="true">📦</div>
            <p className="mt-2 text-xs font-bold uppercase tracking-wide text-emerald-800">
              ขั้นที่ 3
            </p>
            <p className="mt-1 text-sm font-bold text-stone-800">ส่งเฉพาะซองปิดผนึก</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              ผลของแต่ละคนถูกเข้ารหัสด้วยแม่กุญแจของคนนั้น ฐานข้อมูลเห็นแค่รหัสลับที่อ่านไม่ออก
            </p>
          </div>

          <div className="relative rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-center">
            <div className="text-3xl" aria-hidden="true">🎉</div>
            <p className="mt-2 text-xs font-bold uppercase tracking-wide text-sky-800">
              ขั้นที่ 4
            </p>
            <p className="mt-1 text-sm font-bold text-stone-800">เปิดดูได้แค่ของตัวเอง</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              กรอกรหัสผ่านจากเครื่องไหนก็ได้เพื่อเปิดซองของตัวเอง เจ้าของเว็บไม่มีทางเปิดดูได้เลย
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
