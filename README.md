# 🎁 จับฉลากของขวัญปีใหม่ (Secret Santa)

เว็บจับฉลากของขวัญปีใหม่ที่ **ใช้งานง่ายที่สุด** แชร์ลิงก์ให้เพื่อนเปิดได้ทันที ไม่ต้องล็อกอิน ไม่ต้องเชื่อม Google และ **ไม่มีคนกลาง**

## ✨ วิธีใช้งาน (3 ขั้นตอน)
1. **สร้างห้อง & พิมพ์ชื่อทุกคน** — บรรทัดละ 1 ชื่อ (เพิ่มทีหลังในหน้าห้องก็ได้)
2. **แชร์ลิงก์ให้เพื่อน** — กดคัดลอกลิงก์ปุ่มเดียวแล้วส่งให้เพื่อนได้เลย
3. **ทุกคนกดชื่อตัวเอง → ตั้ง PIN 4 หลัก → สุ่มเลย!**
   - เมื่อคนแรกกดสุ่ม ระบบฐานข้อมูล (Postgres) จะสร้างลูปสุ่มแบบ **Sattolo's Algorithm** ให้อัตโนมัติ (ไม่ซ้ำกัน 100%, ไม่มีใครจับได้ตัวเอง)
   - ผลของแต่ละคนจะถูกเข้ารหัสด้วย **PIN 4 หลัก** และล้างคู่ plaintext (`recipient_id`) ทิ้งทันที
   - กลับมาดูผลใหม่ได้ตลอดเวลาจากเครื่องไหนก็ได้ด้วย PIN 4 หลักของตัวเอง

## 🛠️ วิธีติดตั้ง (Supabase + GitHub Pages)

### 1. รัน SQL ใน Supabase
1. เข้าโปรเจกต์ Supabase → **SQL Editor** → **New query**
2. คัดลอกเนื้อหาทั้งหมดจาก [`supabase/schema.sql`](supabase/schema.sql) ไปวางแล้วกด **Run**
   *(ไฟล์นี้ล้างตารางเวอร์ชันเก่าและสร้างใหม่ให้อัตโนมัติ สามารถรันอัปเดตทับได้ทันที)*

### 2. ตั้งค่า GitHub Secrets & GitHub Pages
1. ไปที่ **Settings → Secrets and variables → Actions** เพิ่ม 2 ค่า:
   - `VITE_SUPABASE_URL` = Project URL จาก Supabase
   - `VITE_SUPABASE_ANON_KEY` = anon public key จาก Supabase (ห้ามใช้ `service_role`)
2. ไปที่ **Settings → Pages → Source** เลือก **`GitHub Actions`**
3. Push ขึ้น branch `main` (หรือกด **Run workflow** ในแท็บ Actions)

### 3. รันทดสอบบนเครื่อง
```bash
cp .env.example .env
# ใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ในไฟล์ .env
npm install
npm run dev
```

## 🔍 ความปลอดภัย (Zero-Middleman)
- ตาราง `assignments` เปิด RLS แบบ **ไม่มี policy ใดๆ** และ `revoke all` จาก `anon, authenticated` จึงไม่สามารถอ่านหรือดึงผลลัพธ์ตรงๆ ผ่าน API ได้
- โค้ดฟังก์ชันสุ่มทั้งหมดอยู่ใน [`supabase/schema.sql`](supabase/schema.sql) (`_generate_room_cycle`, `draw_my_gift`, `view_my_gift`)
- ใช้ `HashRouter` และ Strict CSP ใน [`vite.config.ts`](vite.config.ts) พร้อมแสดง Commit SHA ที่ footer
