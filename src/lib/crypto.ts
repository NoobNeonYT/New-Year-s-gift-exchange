/**
 * src/lib/crypto.ts
 * ============================================================================
 * ไฟล์นี้รวบรวมโค้ดด้านการเข้ารหัสทั้งหมดของแอป (ใช้ Web Crypto API ของเบราว์เซอร์เท่านั้น)
 * ไม่มี third-party crypto library เพื่อให้เพื่อนๆ สามารถเปิดตรวจสอบ (audit) ได้ง่าย
 *
 * ภาพรวมการออกแบบ (Zero-Knowledge Design):
 * 1. ตอนเข้าร่วมห้อง เบราว์เซอร์สร้างคู่กุญแจ RSA-OAEP 2048-bit (SHA-256)
 * 2. Private key (PKCS#8) ถูกเข้ารหัสด้วย AES-256-GCM จาก passphrase ของผู้ใช้
 *    โดยใช้ PBKDF2-SHA256 จำนวน 600,000 รอบ + random salt (16B) + random IV (12B)
 *    รหัสผ่านและ private key ดิบจะไม่มีวันถูกส่งออกจากเบราว์เซอร์
 * 3. ตอนสุ่มจับฉลาก ใช้ Hybrid Envelope Encryption:
 *    - สร้าง AES-256-GCM key แบบชั่วคราว (ephemeral) ต่อคน 1 ดอก
 *    - เข้ารหัส JSON { recipientId, recipientName, recipientWishlist } ด้วย AES-GCM
 *      (วิธีนี้รองรับ wishlist ภาษาไทยที่ยาวเกินขีดจำกัด 190 ไบต์ของ RSA-OAEP ได้)
 *    - เข้ารหัส raw AES key (32 ไบต์) ด้วย RSA-OAEP 2048 public key ของ "ผู้ให้"
 *    - รูปแบบผลลัพธ์ (base64): [version: 1B (0x01) | wrappedAesKey: 256B | iv: 12B | aesCiphertext]
 * 4. ตอนเปิดผล ผู้ใช้เลือกชื่อตัวเอง + กรอก passphrase เพื่อถอดรหัส private key
 *    แล้วใช้ private key ถอดรหัส ciphertext ของตัวเองในเบราว์เซอร์เท่านั้น
 * ============================================================================
 */

export const PBKDF2_ITERATIONS = 600_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const RSA_MODULUS_LENGTH = 2048;
export const RSA_WRAPPED_KEY_BYTES = RSA_MODULUS_LENGTH / 8; // 256 bytes
const ENVELOPE_VERSION = 0x01;

export interface WrappedPrivateKey {
  wrappedPrivateKey: string; // base64
  salt: string; // base64
  iv: string; // base64
}

export interface AssignmentPayload {
  recipientId: string;
  recipientName: string;
  recipientWishlist: string;
}

export interface KeyFingerprint {
  symbols: string[]; // 4 emoji + word pairs
  hex: string; // first 8 bytes formatted as XXXX-XXXX-XXXX-XXXX
  display: string; // compact emoji + short word string
}

export interface PassphraseStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  colorClass: string;
  barWidth: string;
}

// ตาราง 64 สัญลักษณ์ที่เข้าใจง่ายสำหรับคนไทย (6 บิตต่อรายการ -> 4 สัญลักษณ์จาก hash 64 บิต)
const FINGERPRINT_SYMBOLS: readonly string[] = [
  '🎁 กล่อง', '🎄 สน', '⭐ ดาว', '🎉 ปาร์ตี้',
  '🧧 ซอง', '🍊 ส้ม', '🌸 ซากุระ', '🍀 โคลเวอร์',
  '🐱 แมว', '🐶 หมา', '🐰 กระต่าย', '🐼 แพนด้า',
  '🦊 จิ้งจอก', '🐻 หมี', '🐧 เพนกวิน', '🦉 นกฮูก',
  '🐢 เต่า', '🐳 วาฬ', '🐬 โลมา', '🦋 ผีเสื้อ',
  '🍎 แอปเปิ้ล', '🍓 สตรอว์', '🍑 พีช', '🍍 สับปะรด',
  '🍉 แตงโม', '🍇 องุ่น', '🥭 มะม่วง', '🥥 มะพร้าว',
  '🍰 เค้ก', '🍩 โดนัท', '🍪 คุกกี้', '🍫 ช็อกโก',
  '☕ กาแฟ', '🍵 ชา', '🧋 ชาไข่มุก', '🍯 น้ำผึ้ง',
  '☀️ แดด', '🌙 จันทร์', '☁️ เมฆ', '🌈 รุ้ง',
  '❄️ หิมะ', '🔥 ไฟ', '💧 น้ำ', '🌊 คลื่น',
  '🎈 ลูกโป่ง', '🎀 โบว์', '🏮 โคม', '✨ วิ้ง',
  '🎵 เพลง', '🎸 กีตาร์', '🎧 หูฟัง', '🎨 สี',
  '📚 หนังสือ', '✏️ ดินสอ', '🧭 เข็มทิศ', '🔑 กุญแจ',
  '🚗 รถ', '🚲 จักรยาน', '✈️ เครื่องบิน', '🚀 จรวด',
  '⚽ บอล', '🧸 ตุ๊กตา', '🪁 ว่าว', '🔔 กระดิ่ง',
];

function getSubtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Crypto API');
  }
  return globalThis.crypto.subtle;
}

/** แปลง Uint8Array เป็น Base64 อย่างปลอดภัย (ทำงานแบบ chunk เพื่อไม่ให้ call stack ล้น) */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

/** แปลง Base64 กลับเป็น Uint8Array<ArrayBuffer> */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** แปลง Uint8Array เป็น hex string (ตัวพิมพ์เล็ก) */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** คำนวณ SHA-256 แล้วคืนค่าเป็น hex string 64 ตัวอักษร */
export async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digest = await getSubtle().digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

/** สร้างรหัสลับแบบสุ่ม 32 ไบต์ (hex 64 ตัว) สำหรับผู้สร้างห้องใช้ล็อกห้อง */
export function generateOrganizerToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/** สร้างคู่กุญแจ RSA-OAEP 2048-bit (SHA-256) */
export async function generateKeyPair(): Promise<CryptoKeyPair> {
  return getSubtle().generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: RSA_MODULUS_LENGTH,
      publicExponent: new Uint8Array([1, 0, 1]), // 65537
      hash: 'SHA-256',
    },
    true, // ต้อง extractable เพื่อนำ private key ไปห่อด้วยรหัสผ่าน (PKCS#8)
    ['encrypt', 'decrypt']
  );
}

/** ส่งออก public key ในรูปแบบ SPKI (base64) */
export async function exportPublicKeySpki(publicKey: CryptoKey): Promise<string> {
  const spki = await getSubtle().exportKey('spki', publicKey);
  return bytesToBase64(new Uint8Array(spki));
}

/** นำเข้า public key จากรูปแบบ SPKI (base64) */
export async function importPublicKeySpki(spkiB64: string): Promise<CryptoKey> {
  const spkiBytes = base64ToBytes(spkiB64);
  return getSubtle().importKey(
    'spki',
    spkiBytes,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );
}

/** สร้าง AES-256-GCM key จาก passphrase ด้วย PBKDF2-SHA256 จำนวน 600,000 รอบ */
async function deriveWrappingKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const passphraseBytes = new TextEncoder().encode(passphrase);
  try {
    const keyMaterial = await subtle.importKey(
      'raw',
      passphraseBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      usage
    );
  } finally {
    passphraseBytes.fill(0);
  }
}

/**
 * เข้ารหัส private key (PKCS#8) ด้วยรหัสผ่านของผู้ใช้ (AES-256-GCM + PBKDF2 600k รอบ)
 * ใช้ random salt 16 ไบต์ และ random IV 12 ไบต์
 */
export async function wrapPrivateKeyWithPassphrase(
  privateKey: CryptoKey,
  passphrase: string
): Promise<WrappedPrivateKey> {
  const subtle = getSubtle();
  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const pkcs8Buffer = await subtle.exportKey('pkcs8', privateKey);
  const pkcs8Bytes = new Uint8Array(pkcs8Buffer);
  try {
    const aesKey = await deriveWrappingKey(passphrase, salt, ['encrypt']);
    const ciphertextBuffer = await subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      pkcs8Bytes
    );
    return {
      wrappedPrivateKey: bytesToBase64(new Uint8Array(ciphertextBuffer)),
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
    };
  } finally {
    // ลบข้อมูล private key ดิบในหน่วยความจำทันทีที่ใช้เสร็จ
    pkcs8Bytes.fill(0);
  }
}

/**
 * ถอดรหัส private key ที่ถูกห่อไว้กลับเป็น CryptoKey (extractable: false)
 * หาก passphrase ผิด AES-GCM authentication tag จะไม่ตรงและ throw error ทันที
 */
export async function unwrapPrivateKeyWithPassphrase(
  wrappedPrivateKeyB64: string,
  saltB64: string,
  ivB64: string,
  passphrase: string
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const wrappedBytes = base64ToBytes(wrappedPrivateKeyB64);
  const salt = base64ToBytes(saltB64);
  const iv = base64ToBytes(ivB64);

  const aesKey = await deriveWrappingKey(passphrase, salt, ['decrypt']);
  let pkcs8Bytes: Uint8Array<ArrayBuffer> | null = null;
  try {
    const pkcs8Buffer = await subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      wrappedBytes
    );
    pkcs8Bytes = new Uint8Array(pkcs8Buffer);
    return await subtle.importKey(
      'pkcs8',
      pkcs8Bytes,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false, // ล็อกไม่ให้ export ออกอีกเมื่อนำเข้าใช้งานแล้ว
      ['decrypt']
    );
  } finally {
    if (pkcs8Bytes) {
      pkcs8Bytes.fill(0);
    }
  }
}

/**
 * เข้ารหัสผลจับฉลากด้วย Hybrid Envelope Encryption (AES-256-GCM + RSA-OAEP 2048)
 * รองรับ payload JSON ภาษาไทยยาวๆ ได้โดยไม่ติดข้อจำกัดขนาด 190 ไบต์ของ RSA-OAEP
 */
export async function encryptAssignment(
  publicKeySpkiB64: string,
  payload: AssignmentPayload
): Promise<string> {
  const subtle = getSubtle();
  const publicKey = await importPublicKeySpki(publicKeySpkiB64);

  // สร้าง ephemeral AES-256 key + IV แบบสุ่มสำหรับผู้ให้คนนี้
  const rawAesKey = new Uint8Array(new ArrayBuffer(32));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  globalThis.crypto.getRandomValues(rawAesKey);
  globalThis.crypto.getRandomValues(iv);

  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));
  try {
    const aesKey = await subtle.importKey(
      'raw',
      rawAesKey,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );
    const aesCiphertext = new Uint8Array(
      await subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plaintextBytes)
    );
    const rsaWrappedKey = new Uint8Array(
      await subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawAesKey)
    );

    if (rsaWrappedKey.length !== RSA_WRAPPED_KEY_BYTES) {
      throw new Error('ขนาดคีย์ RSA-OAEP ไม่ถูกต้อง');
    }

    // แพ็ค: [version 1B | rsaWrappedKey 256B | iv 12B | aesCiphertext]
    const packed = new Uint8Array(1 + rsaWrappedKey.length + iv.length + aesCiphertext.length);
    packed[0] = ENVELOPE_VERSION;
    packed.set(rsaWrappedKey, 1);
    packed.set(iv, 1 + rsaWrappedKey.length);
    packed.set(aesCiphertext, 1 + rsaWrappedKey.length + iv.length);

    return bytesToBase64(packed);
  } finally {
    rawAesKey.fill(0);
    plaintextBytes.fill(0);
  }
}

/**
 * ถอดรหัสผลจับฉลากด้วย RSA-OAEP private key ของผู้ให้
 */
export async function decryptAssignment(
  privateKey: CryptoKey,
  ciphertextB64: string
): Promise<AssignmentPayload> {
  const subtle = getSubtle();
  const packed = base64ToBytes(ciphertextB64);

  const minLength = 1 + RSA_WRAPPED_KEY_BYTES + IV_BYTES + 16; // +16B GCM auth tag
  if (packed.length < minLength) {
    throw new Error('ข้อมูลที่เข้ารหัสไม่สมบูรณ์');
  }
  if (packed[0] !== ENVELOPE_VERSION) {
    throw new Error('เวอร์ชันรูปแบบการเข้ารหัสไม่รองรับ');
  }

  const keyStart = 1;
  const keyEnd = keyStart + RSA_WRAPPED_KEY_BYTES;
  const ivEnd = keyEnd + IV_BYTES;

  const rsaWrappedKey = packed.slice(keyStart, keyEnd);
  const iv = packed.slice(keyEnd, ivEnd);
  const aesCiphertext = packed.slice(ivEnd);

  let rawAesKey: Uint8Array<ArrayBuffer> | null = null;
  let plaintextBytes: Uint8Array<ArrayBuffer> | null = null;
  try {
    const rawAesBuffer = await subtle.decrypt(
      { name: 'RSA-OAEP' },
      privateKey,
      rsaWrappedKey
    );
    rawAesKey = new Uint8Array(rawAesBuffer);
    const aesKey = await subtle.importKey(
      'raw',
      rawAesKey,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
    const plaintextBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      aesCiphertext
    );
    plaintextBytes = new Uint8Array(plaintextBuffer);
    const parsed = JSON.parse(new TextDecoder().decode(plaintextBytes)) as AssignmentPayload;

    if (
      !parsed ||
      typeof parsed.recipientId !== 'string' ||
      typeof parsed.recipientName !== 'string' ||
      typeof parsed.recipientWishlist !== 'string'
    ) {
      throw new Error('โครงสร้างข้อมูลผลจับฉลากไม่ถูกต้อง');
    }
    return parsed;
  } finally {
    if (rawAesKey) rawAesKey.fill(0);
    if (plaintextBytes) plaintextBytes.fill(0);
  }
}

/**
 * คำนวณ Key Fingerprint จาก 8 ไบต์แรกของ SHA-256(spki)
 * แสดงเป็น 4 สัญลักษณ์ emoji+คำไทย เพื่อให้ง่ายต่อการเทียบในกลุ่มแชต (เช่น LINE)
 */
export async function computeKeyFingerprint(spkiB64: string): Promise<KeyFingerprint> {
  const spkiBytes = base64ToBytes(spkiB64);
  const hashBuffer = await getSubtle().digest('SHA-256', spkiBytes);
  const first8 = new Uint8Array(hashBuffer).slice(0, 8);

  const symbols: string[] = [];
  for (let i = 0; i < 4; i++) {
    // อ่าน 2 ไบต์เป็นเลข 16 บิต แล้ว map เข้าตาราง 64 สัญลักษณ์ (64*4 = 256 -> ไม่ biased)
    const value16 = (first8[i * 2] << 8) | first8[i * 2 + 1];
    symbols.push(FINGERPRINT_SYMBOLS[value16 % FINGERPRINT_SYMBOLS.length]);
  }

  const hexFull = bytesToHex(first8).toUpperCase();
  const hex = `${hexFull.slice(0, 4)}-${hexFull.slice(4, 8)}-${hexFull.slice(8, 12)}-${hexFull.slice(12, 16)}`;

  return {
    symbols,
    hex,
    display: symbols.join(' · '),
  };
}

/** ประเมินความแข็งแรงของรหัสผ่านสำหรับแสดงแถบสีในฟอร์มลงทะเบียน */
export function evaluatePassphraseStrength(passphrase: string): PassphraseStrength {
  if (!passphrase) {
    return { score: 0, label: 'ยังไม่ได้ตั้งรหัสผ่าน', colorClass: 'bg-stone-200', barWidth: 'w-0' };
  }

  let points = 0;
  if (passphrase.length >= 8) points += 1;
  if (passphrase.length >= 12) points += 1;
  if (/[0-9]/.test(passphrase)) points += 1;
  if (/[A-Z]/.test(passphrase) && /[a-z]/.test(passphrase)) points += 1;
  if (/[^A-Za-z0-9\s]/.test(passphrase) || /[\u0E00-\u0E7F]/.test(passphrase)) points += 1;
  if (passphrase.trim().split(/\s+/).length >= 3 && passphrase.length >= 14) points += 1;

  if (passphrase.length < 8) {
    return { score: 1, label: 'สั้นเกินไป (อย่างน้อย 8 ตัวอักษร)', colorClass: 'bg-red-500', barWidth: 'w-1/4' };
  }
  if (points <= 2) {
    return { score: 1, label: 'อ่อน — แนะนำให้ยาวขึ้นหรือเพิ่มตัวเลข/คำไทย', colorClass: 'bg-orange-500', barWidth: 'w-1/4' };
  }
  if (points === 3) {
    return { score: 2, label: 'ปานกลาง — พอใช้ได้', colorClass: 'bg-amber-400', barWidth: 'w-2/4' };
  }
  if (points === 4) {
    return { score: 3, label: 'แข็งแรง — ปลอดภัยดี', colorClass: 'bg-emerald-500', barWidth: 'w-3/4' };
  }
  return { score: 4, label: 'แข็งแรงมาก — ยอดเยี่ยม!', colorClass: 'bg-emerald-600', barWidth: 'w-full' };
}
