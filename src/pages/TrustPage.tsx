import { Link } from 'react-router-dom';

export function TrustPage() {
  const commitSha = __COMMIT_SHA__;
  const repoUrl = __REPO_URL__;
  const isValidSha = /^[0-9a-f]{7,40}$/i.test(commitSha);

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-amber-200/80 bg-white p-6 shadow-sm sm:p-7">
        <h1 className="text-2xl font-extrabold text-stone-900">
          🤔 ทำงานยังไง? ทำไมไม่มีใครแอบดูผลได้
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">
          ออกแบบให้ใช้งานง่ายที่สุด แต่ยังคงความเป็นส่วนตัวและความยุติธรรมแบบเต็มร้อยครับ
        </p>

        <ul className="mt-5 space-y-3 text-sm leading-relaxed text-stone-700">
          <li className="rounded-2xl bg-red-50/70 p-4">
            <strong className="text-red-800">1. สุ่มอัตโนมัติในฐานข้อมูล (ไม่ผ่านคนกลาง)</strong>
            <br />
            ทันทีที่คนแรกในห้องกดสุ่ม ระบบ Postgres จะรัน <strong>Sattolo&apos;s Algorithm</strong>{' '}
            จัดเป็นวงจรเดียวครอบคลุมทุกคน รับประกัน 100% ว่าไม่มีใครได้ตัวเอง และไม่มีคนซ้ำกัน
          </li>
          <li className="rounded-2xl bg-amber-50/70 p-4">
            <strong className="text-amber-900">2. ล็อกผลด้วย PIN 4 หลักของแต่ละคน</strong>
            <br />
            เมื่อคุณกดสุ่มและตั้ง PIN 4 หลัก ระบบจะเข้ารหัสชื่อคนที่คุณจับได้ด้วย PIN ของคุณ
            และ<strong>ลิงก์คู่จับฉลากแบบอ่านออกได้ (recipient_id) จะถูกล้างเป็นค่าว่างทันที</strong>
          </li>
          <li className="rounded-2xl bg-emerald-50/70 p-4">
            <strong className="text-emerald-900">3. ปิดการอ่านตารางจับฉลากจาก API 100%</strong>
            <br />
            ตาราง <code className="font-mono-safe rounded bg-white px-1">assignments</code>{' '}
            ถูกปิดสิทธิ์ด้วย Row Level Security แบบไม่มี policy ใดๆ เลย ไม่มีใครดึงรายชื่อคู่ทั้งหมดผ่านเว็บหรือ API ได้
          </li>
          <li className="rounded-2xl bg-sky-50/70 p-4">
            <strong className="text-sky-900">4. ใช้ได้ใน LINE ทันที ไม่ต้องล็อกอิน</strong>
            <br />
            ไม่ต้องเชื่อมบัญชี Google (ซึ่งเบราว์เซอร์ในแอป LINE มักบล็อก) เปิดลิงก์กดชื่อตัวเองใส่ PIN กลับมาดูผลใหม่ได้จากทุกเครื่อง
          </li>
        </ul>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7">
        <h2 className="text-lg font-bold text-stone-800">ตรวจสอบโค้ดจริงได้</h2>
        <p className="mt-2 text-sm text-stone-600">
          โค้ดทั้งหมดเปิดเผยบน GitHub — เช็กได้จาก{' '}
          <code className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 text-xs">
            supabase/schema.sql
          </code>{' '}
          และ{' '}
          {isValidSha ? (
            <a
              href={`${repoUrl}/commit/${commitSha}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 text-xs font-semibold text-red-700 underline"
            >
              commit {commitSha.slice(0, 7)}
            </a>
          ) : (
            <code className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 text-xs">{commitSha}</code>
          )}
        </p>

        <Link
          to="/"
          className="mt-5 inline-block rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700"
        >
          ← กลับไปสร้างห้องจับฉลาก
        </Link>
      </section>
    </div>
  );
}
