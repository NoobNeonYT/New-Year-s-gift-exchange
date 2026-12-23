import { Link } from 'react-router-dom';

export function TrustPage() {
  const commitSha = __COMMIT_SHA__;
  const repoUrl = __REPO_URL__;
  const isValidSha = /^[0-9a-f]{7,40}$/i.test(commitSha);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-amber-200/80 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold text-stone-900 sm:text-3xl">
          🛡️ ทำไมถึงเชื่อใจเว็บนี้ได้?
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600 sm:text-base">
          เว็บจับฉลากทั่วไปมักจะสุ่มบนเซิร์ฟเวอร์แล้วเก็บผลเป็นข้อความธรรมดาในฐานข้อมูล
          แปลว่าเจ้าของเว็บหรือแอดมินฐานข้อมูลสามารถเปิดดูได้ว่าใครจับได้ใคร —
          แต่เว็บนี้ออกแบบใหม่แบบ <strong>Zero-Knowledge</strong> เพื่อไม่ให้แม้แต่เจ้าของเว็บแอบดูได้
        </p>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-bold text-stone-800">
          1. สิ่งที่ฐานข้อมูลเห็น vs ไม่เห็น
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <h3 className="font-bold text-emerald-900">✅ สิ่งที่ฐานข้อมูลเก็บ (เปิดเผยได้)</h3>
            <ul className="mt-2 list-inside list-disc space-y-1.5 text-sm text-emerald-950">
              <li>ชื่อห้อง งบประมาณ วันแลกของขวัญ และชื่อผู้เข้าร่วม</li>
              <li>ของที่อยากได้ (Wishlist) ซึ่งเป็นข้อความตั้งใจแชร์ให้ผู้ให้</li>
              <li><strong>Public Key</strong> (แม่กุญแจ) ของแต่ละคน</li>
              <li>
                <strong>Wrapped Private Key</strong> (ลูกกุญแจที่ถูกล็อกด้วยรหัสผ่านของคุณอีกชั้นผ่าน PBKDF2 600,000 รอบ + AES-256-GCM)
              </li>
              <li>
                <strong>Ciphertext</strong> (ซองผลจับฉลากที่ถูกปิดผนึกด้วยแม่กุญแจของผู้ให้)
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
            <h3 className="font-bold text-red-900">🚫 สิ่งที่ไม่มีวันถูกส่งออกจากเครื่องคุณ</h3>
            <ul className="mt-2 list-inside list-disc space-y-1.5 text-sm text-red-950">
              <li>รหัสผ่าน (Passphrase) ของคุณ</li>
              <li>Private Key แบบไม่เข้ารหัส</li>
              <li>ตารางจับฉลากแบบข้อความธรรมดา (ว่าใครได้ใคร)</li>
              <li>ไม่มี Analytics, ไม่มีโฆษณา, ไม่มีสคริปต์หรือฟอนต์จากภายนอก</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-bold text-stone-800">
          2. ฐานข้อมูลล็อกแน่นด้วย Row Level Security
        </h2>
        <ul className="mt-3 list-inside list-disc space-y-2 text-sm leading-relaxed text-stone-700">
          <li>
            <strong>ห้ามแก้ไขหรือลบรายชื่อหลังลงทะเบียน:</strong>{' '}
            ไม่มีใครแอบสลับ Public Key ของเพื่อนทีหลังได้ และระบบจะแสดง Key Fingerprint (4 อีโมจิ+คำไทย) ให้เทียบกันในแชต
          </li>
          <li>
            <strong>ล็อกห้องได้เฉพาะผู้สร้างห้อง:</strong>{' '}
            ใช้ token สุ่ม 32 ไบต์ที่เก็บไว้เป็น SHA-256 hash ในฐานข้อมูล และเก็บตัวจริงไว้ในเครื่องผู้สร้างห้อง
          </li>
          <li>
            <strong>สุ่มได้ครั้งเดียวแบบ Atomic:</strong>{' '}
            การบันทึกผลต้องผ่านฟังก์ชัน <code className="font-mono-safe rounded bg-stone-100 px-1">perform_draw()</code>{' '}
            ใน Postgres เท่านั้น ระบบจะเช็กว่าห้องถูกล็อกแล้ว ยังไม่เคยสุ่มมาก่อน และจำนวนผลตรงกับจำนวนผู้เข้าร่วมแบบ 1 ต่อ 1
          </li>
        </ul>
      </section>

      <section className="rounded-3xl border border-amber-300 bg-amber-50/80 p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-bold text-amber-950">
          3. ข้อจำกัดที่ควรรู้ (บอกกันตรงๆ!)
        </h2>
        <p className="mt-2 text-sm text-amber-900">
          ไม่มีระบบไหนปลอดภัย 100% แบบไร้เงื่อนไข สิ่งเหล่านี้คือข้อจำกัดจริงของระบบนี้ที่คุณควรทราบ:
        </p>
        <ul className="mt-3 space-y-3 text-sm leading-relaxed text-amber-950">
          <li className="rounded-xl bg-white/80 p-3.5">
            <strong>👀 คนที่กดปุ่ม “สุ่มเลย!” จะมีผลลัพธ์อยู่ในหน่วยความจำชั่วเสี้ยววินาที:</strong>{' '}
            เพราะการสุ่มและการเข้ารหัสเกิดขึ้นบนเบราว์เซอร์ของคนที่กดปุ่ม แม้โค้ดจะไม่เคยบันทึก ไม่แสดงผล และลบทิ้งจากหน่วยความจำทันทีหลังเข้ารหัส
            แต่คนที่จงใจเปิด DevTools ดักดูหรือแก้โค้ดในเครื่องตัวเองก็อาจแอบเห็นได้ —
            จึงแนะนำให้<strong>คนที่ไม่ใช่ผู้สร้างห้อง</strong> หรือคนที่ทุกคนไว้ใจกดสุ่มครับ
          </li>
          <li className="rounded-xl bg-white/80 p-3.5">
            <strong>🔑 รหัสผ่านที่เดาง่ายอาจถูกสุ่มเดาแบบออฟไลน์ (Offline Brute-Force):</strong>{' '}
            เพราะฐานข้อมูลเก็บ Wrapped Private Key ให้เปิดได้จากทุกเครื่อง หากใครได้ข้อมูลนั้นไปและคุณตั้งรหัสผ่านง่ายๆ อย่าง
            <code className="font-mono-safe mx-1 rounded bg-amber-100 px-1">12345678</code>{' '}
            อาจมีโอกาสถูกเดาออก แม้เราจะหน่วงด้วย PBKDF2 600,000 รอบแล้วก็ตาม —
            จึงควรตั้งรหัสผ่านให้ยาวและคาดเดายาก!
          </li>
          <li className="rounded-xl bg-white/80 p-3.5">
            <strong>🔄 ถ้าลืมรหัสผ่าน = กู้คืนไม่ได้จริงๆ:</strong>{' '}
            ไม่มีปุ่ม “ลืมรหัสผ่าน” เพราะไม่มีใครถือรหัสผ่านหรือ Private Key ของคุณไว้เลย
          </li>
          <li className="rounded-xl bg-white/80 p-3.5">
            <strong>🛡️ การแอบเปลี่ยนกุญแจก่อนกดสุ่ม:</strong>{' '}
            หากมีใครควบคุมฐานข้อมูลได้โดยตรง เขาอาจสลับ Public Key ของผู้เข้าร่วมก่อนกดสุ่ม
            การให้ทุกคนเทียบ <strong>Key Fingerprint</strong> ในกลุ่มแชตจะช่วยจับความผิดปกตินี้ได้ทันที
          </li>
        </ul>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-bold text-stone-800">
          4. วิธีตรวจสอบว่าเว็บที่เปิดอยู่ตรงกับโค้ดบน GitHub
        </h2>
        <ol className="mt-3 list-inside list-decimal space-y-2 text-sm leading-relaxed text-stone-700">
          <li>
            ดูที่มุมขวาล่าง (footer) ของหน้านี้ จะมีรหัส commit (เช่น{' '}
            {isValidSha ? (
              <a
                href={`${repoUrl}/commit/${commitSha}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 font-semibold text-red-700 underline"
              >
                {commitSha.slice(0, 7)}
              </a>
            ) : (
              <code className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5">{commitSha}</code>
            )}
            )
          </li>
          <li>คลิกที่รหัส commit เพื่อเปิดดูโค้ดจริงชุดเดียวกับที่ถูก build ขึ้น GitHub Pages</li>
          <li>
            ไฟล์สำคัญที่ตรวจสอบได้ง่ายที่สุดมีแค่ 3 ไฟล์:
            <ul className="mt-2 ml-6 list-disc space-y-1">
              <li>
                <code className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 text-xs">
                  src/lib/crypto.ts
                </code>{' '}
                — โค้ดการเข้ารหัสทั้งหมด (Web Crypto API ล้วน)
              </li>
              <li>
                <code className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 text-xs">
                  src/lib/draw.ts
                </code>{' '}
                — อัลกอริทึมสุ่ม Sattolo และ rejection sampling
              </li>
              <li>
                <code className="font-mono-safe rounded bg-stone-100 px-1.5 py-0.5 text-xs">
                  supabase/schema.sql
                </code>{' '}
                — กติกา RLS และฟังก์ชันล็อก/สุ่มในฐานข้อมูล
              </li>
            </ul>
          </li>
        </ol>

        <div className="mt-6">
          <Link
            to="/"
            className="inline-block rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700"
          >
            ← กลับไปสร้างห้องจับฉลาก
          </Link>
        </div>
      </section>
    </div>
  );
}
