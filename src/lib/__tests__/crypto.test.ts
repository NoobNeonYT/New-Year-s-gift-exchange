import { describe, expect, it } from 'vitest';
import {
  computeKeyFingerprint,
  decryptAssignment,
  encryptAssignment,
  evaluatePassphraseStrength,
  exportPublicKeySpki,
  generateKeyPair,
  generateOrganizerToken,
  PBKDF2_ITERATIONS,
  sha256Hex,
  unwrapPrivateKeyWithPassphrase,
  wrapPrivateKeyWithPassphrase,
} from '../crypto';

describe('crypto.ts', () => {
  it('uses 600,000 PBKDF2 iterations', () => {
    expect(PBKDF2_ITERATIONS).toBe(600_000);
  });

  it('encrypt/decrypt roundtrip works including long Thai UTF-8 wishlist (>200 bytes)', async () => {
    const keyPair = await generateKeyPair();
    const spki = await exportPublicKeySpki(keyPair.publicKey);

    const longWishlist =
      'อยากได้แก้วเก็บความเย็นสีขาวมินิมอล หรือหนังสือพัฒนาตัวเองแนวการเงิน หรือกาแฟดริปคั่วกลางจากดอยช้าง กลิ่นฟรุตตี้ๆ ไม่เอาขนมหวานมากเพราะกำลังคุมน้ำตาลครับ ขอบคุณมากเลยนะครับ! 🎉🎁';
    expect(new TextEncoder().encode(longWishlist).length).toBeGreaterThan(200);

    const payload = {
      recipientId: '11111111-2222-3333-4444-555555555555',
      recipientName: 'น้องมิว ปีใหม่',
      recipientWishlist: longWishlist,
    };

    const ciphertext = await encryptAssignment(spki, payload);
    const decrypted = await decryptAssignment(keyPair.privateKey, ciphertext);

    expect(decrypted).toEqual(payload);
  });

  it('passphrase wrap/unwrap roundtrip restores working private key', async () => {
    const keyPair = await generateKeyPair();
    const spki = await exportPublicKeySpki(keyPair.publicKey);
    const passphrase = 'ปีใหม่2027!สุขสันต์';

    const wrapped = await wrapPrivateKeyWithPassphrase(keyPair.privateKey, passphrase);
    expect(wrapped.wrappedPrivateKey.length).toBeGreaterThan(0);
    expect(wrapped.salt.length).toBeGreaterThan(0);
    expect(wrapped.iv.length).toBeGreaterThan(0);

    const payload = {
      recipientId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      recipientName: 'พี่ต้น',
      recipientWishlist: 'ถุงเท้าลายน่ารักๆ',
    };
    const ciphertext = await encryptAssignment(spki, payload);

    const unwrappedKey = await unwrapPrivateKeyWithPassphrase(
      wrapped.wrappedPrivateKey,
      wrapped.salt,
      wrapped.iv,
      passphrase
    );
    expect(unwrappedKey.extractable).toBe(false);

    const decrypted = await decryptAssignment(unwrappedKey, ciphertext);
    expect(decrypted).toEqual(payload);
  });

  it('fails to unwrap private key with wrong passphrase', async () => {
    const keyPair = await generateKeyPair();
    const wrapped = await wrapPrivateKeyWithPassphrase(keyPair.privateKey, 'CorrectHorseBattery');

    await expect(
      unwrapPrivateKeyWithPassphrase(
        wrapped.wrappedPrivateKey,
        wrapped.salt,
        wrapped.iv,
        'WrongPassphrase123'
      )
    ).rejects.toThrow();
  });

  it('computes deterministic, distinct key fingerprints from SPKI', async () => {
    const kp1 = await generateKeyPair();
    const kp2 = await generateKeyPair();
    const spki1 = await exportPublicKeySpki(kp1.publicKey);
    const spki2 = await exportPublicKeySpki(kp2.publicKey);

    const fp1a = await computeKeyFingerprint(spki1);
    const fp1b = await computeKeyFingerprint(spki1);
    const fp2 = await computeKeyFingerprint(spki2);

    expect(fp1a).toEqual(fp1b);
    expect(fp1a.symbols).toHaveLength(4);
    expect(fp1a.hex).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(fp1a.hex).not.toBe(fp2.hex);
  });

  it('generates 64-char hex organizer token and SHA-256 hash', async () => {
    const t1 = generateOrganizerToken();
    const t2 = generateOrganizerToken();
    expect(t1).toMatch(/^[0-9a-f]{64}$/);
    expect(t1).not.toBe(t2);

    const hash = await sha256Hex(t1);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(await sha256Hex(t1));
  });

  it('evaluates passphrase strength accurately', () => {
    expect(evaluatePassphraseStrength('').score).toBe(0);
    expect(evaluatePassphraseStrength('12345').score).toBe(1);
    expect(evaluatePassphraseStrength('MyStrong!Pass2027').score).toBeGreaterThanOrEqual(3);
  });
});
