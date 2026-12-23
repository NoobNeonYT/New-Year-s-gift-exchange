# 🎁 จับฉลากของขวัญปีใหม่ (Zero-Knowledge Secret Santa)

เว็บแอปจับฉลากของขวัญปีใหม่ที่ออกแบบให้ **ไม่มีใครรู้ว่าใครจับได้ใคร — แม้แต่เจ้าของเว็บหรือผู้ดูแลฐานข้อมูล** โดยผู้เข้าร่วมแต่ละคนจะเปิดดูได้เฉพาะชื่อคนที่ตัวเองจับได้เท่านั้น

- **Frontend:** Vite + React + TypeScript + Tailwind CSS (`HashRouter` รองรับ GitHub Pages และส่งลิงก์ใน LINE ได้สะดวก)
- **Backend:** Supabase (Postgres + strict Row Level Security) ไม่ต้องมีเซิร์ฟเวอร์กลาง
- **Cryptography:** Web Crypto API ของเบราว์เซอร์ล้วน (ไม่ใช้ไลบรารีเข้ารหัสภายนอก)
- **Transparency:** แสดง Git Commit SHA ที่ footer พร้อมลิงก์ไปตรวจโค้ดจริงบน GitHub ได้ทันที

---

## 🛠️ วิธีติดตั้งทีละขั้นตอน (สำหรับนำไป Deploy เอง)

### 1. สร้างโปรเจกต์ Supabase และรัน Schema
1. สมัครและสร้างโปรเจกต์ใหม่ที่ [supabase.com](https://supabase.com)
2. ไปที่เมนู **SQL Editor** → กด **New query**
3. คัดลอกเนื้อหาทั้งหมดจากไฟล์ [`supabase/schema.sql`](supabase/schema.sql) ไปวางแล้วกด **Run**
4. ไปที่ **Project Settings → API** แล้วคัดลอกค่า 2 ตัวนี้เก็บไว้:
   - **Project URL** (เช่น `https://xxxxx.supabase.co`)
   - **anon public key** (ห้ามใช้ `service_role` key ใน frontend เด็ดขาด!)

### 2. เพิ่ม Secrets ใน GitHub Repository
1. ไปที่ GitHub Repo ของคุณ → **Settings → Secrets and variables → Actions**
2. กด **New repository secret** แล้วเพิ่ม 2 ค่า:
   - `VITE_SUPABASE_URL` = Project URL จาก Supabase
   - `VITE_SUPABASE_ANON_KEY` = anon public key จาก Supabase

### 3. เปิดใช้งาน GitHub Pages
1. ไปที่ **Settings → Pages**
2. ตรง **Build and deployment → Source** เลือก **GitHub Actions**
3. Push โค้ดขึ้น branch `main` (หรือกด **Run workflow** ในแท็บ Actions)
4. รอ workflow `Deploy to GitHub Pages` ทำงานเสร็จ จะได้ลิงก์เว็บไซต์พร้อมใช้งาน!

### 4. รันบนเครื่องตัวเอง (Local Development)
```bash
cp .env.example .env
# แก้ไข VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ในไฟล์ .env
npm install
npm run dev
```

> **ข้อควรระวัง:** ห้าม commit ไฟล์ `.env` ขึ้น GitHub (`.gitignore` ตั้งกันไว้ให้แล้ว)

---

## 🧪 คำสั่งทดสอบและ Build
```bash
npm test       # รัน Unit Tests (Vitest) สำหรับ crypto.ts และ draw.ts
npm run build  # ตรวจสอบ TypeScript และ build เป็น production bundle ใน dist/
```

---

## 🔍 วิธีตรวจสอบโค้ด (How to Audit)

โปรเจกต์นี้แยกส่วนสำคัญด้านความปลอดภัยไว้อย่างชัดเจน เพื่อให้เพื่อนๆ เข้ามาอ่านตรวจสอบได้ง่าย:

1. **[`src/lib/crypto.ts`](src/lib/crypto.ts)** — การเข้ารหัสทั้งหมด (Web Crypto API ล้วน)
   - สร้างคู่กุญแจ `RSA-OAEP 2048-bit (SHA-256)`
   - ล็อก Private Key (`pkcs8`) ด้วย `PBKDF2-SHA256` จำนวน **600,000 รอบ** + random salt 16 ไบต์ + `AES-256-GCM` random IV 12 ไบต์
   - เข้ารหัสผลจับฉลากด้วย Hybrid Envelope (`AES-256-GCM` + `RSA-OAEP 2048`) เพื่อให้รองรับ wishlist ภาษาไทยยาวๆ ได้ไม่จำกัดขนาด 190 ไบต์
   - คำนวณ Key Fingerprint จาก 8 ไบต์แรกของ `SHA-256(spki)` แสดงเป็น 4 สัญลักษณ์ emoji+คำไทย
2. **[`src/lib/draw.ts`](src/lib/draw.ts)** — อัลกอริทึมการสุ่มจับฉลาก
   - ใช้ `crypto.getRandomValues` + Rejection Sampling เพื่อกัน modulo bias (ไม่มี `Math.random()`)
   - ใช้ **Sattolo's Algorithm** เพื่อรับประกันว่าเป็นวงจรเดียว (single cycle) และไม่มีใครจับได้ตัวเอง
   - เข้ารหัสผลทันทีในเบราว์เซอร์แล้วล้าง mapping ชั่วคราวใน `finally`
3. **[`supabase/schema.sql`](supabase/schema.sql)** — กติกาฐานข้อมูล & Row Level Security
   - ตาราง `rooms`, `participants`, `assignments`
   - ปิดสิทธิ์ UPDATE/DELETE ตรงๆ บน `rooms`, `participants`, `assignments` และปิด INSERT ตรงๆ บน `assignments`
   - ล็อกห้องผ่าน `SECURITY DEFINER` function `lock_room(room_id, organizer_token)` ที่ตรวจ `SHA-256` hash ของ token
   - บันทึกผลจับฉลากผ่าน `SECURITY DEFINER` function `perform_draw(room_id, assignments)` แบบ atomic (สุ่มได้ครั้งเดียวเท่านั้น)
4. **[`vite.config.ts`](vite.config.ts)** — Security Headers & Commit Transparency
   - Inject Strict Content-Security-Policy (CSP) meta tag ใน build output อนุญาตเฉพาะ `'self'` และ Origin ของ Supabase
   - Inject `GITHUB_SHA` เป็น `__COMMIT_SHA__` แสดงใน footer พร้อมลิงก์ไปตรวจสอบ commit จริงบน GitHub
