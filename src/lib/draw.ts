/**
 * src/lib/draw.ts
 * ============================================================================
 * ไฟล์นี้รวบรวมอัลกอริทึมการสุ่มจับฉลากทั้งหมด เพื่อให้ตรวจสอบ (audit) ได้ง่าย
 *
 * หลักประกัน:
 * 1. ใช้ crypto.getRandomValues() + Rejection Sampling เท่านั้น (ไม่ใช้ Math.random() และไม่มี modulo bias)
 * 2. ใช้ Sattolo's Algorithm ซึ่งรับประกันทางคณิตศาสตร์ว่าจะได้ "วงจรเดียว (single cycle)"
 *    ครอบคลุมผู้เข้าร่วมทุกคน และไม่มีใครจับได้ตัวเอง (no fixed points)
 * 3. ผลลัพธ์จะถูกเข้ารหัสด้วย public key ของ "ผู้ให้" ทันทีในเบราว์เซอร์
 *    แล้วล้างตัวแปรที่เก็บคู่จับฉลากออกจากหน่วยความจำทันที ไม่มี console.log หรือ localStorage
 * ============================================================================
 */

import { encryptAssignment, type AssignmentPayload } from './crypto';

export interface DrawParticipant {
  id: string;
  display_name: string;
  public_key: string;
  wishlist: string;
}

export interface EncryptedAssignmentInput {
  giver_id: string;
  ciphertext: string;
}

/**
 * สุ่มจำนวนเต็มในช่วง [0, maxExclusive) แบบไร้ความเอนเอียง (unbiased rejection sampling)
 * โดยใช้ crypto.getRandomValues เท่านั้น
 */
export function randomIntBelow(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x1_0000_0000) {
    throw new Error('ช่วงการสุ่มไม่ถูกต้อง');
  }
  if (maxExclusive === 1) return 0;

  const uint32Max = 0x1_0000_0000;
  // ตัดเศษส่วนบนออกเพื่อไม่ให้เกิด modulo bias
  const limit = uint32Max - (uint32Max % maxExclusive);
  const buffer = new Uint32Array(1);

  let value = 0;
  do {
    globalThis.crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);

  return value % maxExclusive;
}

/**
 * Sattolo's algorithm: สับเปลี่ยน array ให้กลายเป็นวงจรเดียว (single cycle)
 * ตัวอย่าง: ถ้า input = [A, B, C, D] ผลลัพธ์อาจเป็น [C, A, D, B]
 * โดย index i (ผู้ให้) จะจับได้ result[i] (ผู้รับ) เสมอ
 * คุณสมบัติ:
 * - ไม่มีการจับได้ตัวเอง (result[i] !== items[i] ทุก i)
 * - ทุกคนเชื่อมต่อกันเป็นลูปเดียว ไม่มีกลุ่มย่อยแยกกัน
 * - ความน่าจะเป็นของแต่ละ single cycle เท่ากันทุกแบบ (1 / (n - 1)!)
 */
export function sattoloCycle<T>(items: readonly T[]): T[] {
  if (items.length < 2) {
    throw new Error('Sattolo algorithm ต้องมีสมาชิกอย่างน้อย 2 คน');
  }

  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    // สุ่ม j ในช่วง [0, i) — จุดสำคัญที่ต่างจาก Fisher-Yates (ซึ่งสุ่ม [0, i])
    const j = randomIntBelow(i);
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

/**
 * สร้างผลจับฉลากและเข้ารหัสสำหรับผู้ให้ทุกคน
 * คืนค่าเฉพาะ { giver_id, ciphertext }[] เท่านั้น เพื่อส่งไปยัง perform_draw RPC
 */
export async function generateEncryptedDraw(
  participants: readonly DrawParticipant[]
): Promise<EncryptedAssignmentInput[]> {
  if (participants.length < 3) {
    throw new Error('ต้องมีผู้เข้าร่วมอย่างน้อย 3 คนจึงจะสุ่มจับฉลากได้');
  }

  // สร้างลูปเดียวแบบสุ่ม
  let recipients: Array<DrawParticipant | null> = sattoloCycle(participants);
  const encrypted: EncryptedAssignmentInput[] = [];

  try {
    for (let i = 0; i < participants.length; i++) {
      const giver = participants[i];
      const recipient = recipients[i];

      if (!recipient || giver.id === recipient.id) {
        throw new Error('เกิดข้อผิดพลาดในการสร้างผลจับฉลากแบบวงจรเดียว');
      }

      const payload: AssignmentPayload = {
        recipientId: recipient.id,
        recipientName: recipient.display_name,
        recipientWishlist: recipient.wishlist || '',
      };

      const ciphertext = await encryptAssignment(giver.public_key, payload);

      // ล้างค่าอ้างอิงใน payload ทันทีหลังเข้ารหัสเสร็จ
      payload.recipientId = '';
      payload.recipientName = '';
      payload.recipientWishlist = '';
      recipients[i] = null;

      encrypted.push({
        giver_id: giver.id,
        ciphertext,
      });
    }

    return encrypted;
  } finally {
    // ล้าง mapping ชั่วคราวทั้งหมดออกจากหน่วยความจำให้เร็วที่สุด
    recipients.fill(null);
    recipients = [];
  }
}
