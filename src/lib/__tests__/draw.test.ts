import { describe, expect, it } from 'vitest';
import { decryptAssignment, exportPublicKeySpki, generateKeyPair } from '../crypto';
import { generateEncryptedDraw, randomIntBelow, sattoloCycle, type DrawParticipant } from '../draw';

function assertSingleCycle(items: string[], mapped: string[]): void {
  expect(mapped).toHaveLength(items.length);

  // ต้องเป็น permutation ของ items
  expect([...mapped].sort()).toEqual([...items].sort());

  // สร้าง map giver -> recipient
  const next = new Map<string, string>();
  for (let i = 0; i < items.length; i++) {
    // ห้ามจับได้ตัวเอง (no fixed points)
    expect(mapped[i]).not.toBe(items[i]);
    next.set(items[i], mapped[i]);
  }

  // เดินตามลูปจากคนแรก ต้องกลับมาที่คนแรกหลังครบพอดี items.length ก้าว
  const visited = new Set<string>();
  let current = items[0];
  for (let step = 0; step < items.length; step++) {
    expect(visited.has(current)).toBe(false);
    visited.add(current);
    const target = next.get(current);
    expect(target).toBeDefined();
    current = target!;
  }
  expect(current).toBe(items[0]);
  expect(visited.size).toBe(items.length);
}

describe('draw.ts', () => {
  it('randomIntBelow stays strictly within [0, maxExclusive)', () => {
    for (let i = 0; i < 500; i++) {
      const v = randomIntBelow(7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
      expect(Number.isInteger(v)).toBe(true);
    }
    expect(randomIntBelow(1)).toBe(0);
  });

  it('sattoloCycle produces a valid single cycle with no fixed points across many runs', () => {
    for (const size of [3, 5, 10, 20]) {
      const items = Array.from({ length: size }, (_, i) => `person-${i}`);
      for (let run = 0; run < 250; run++) {
        const result = sattoloCycle(items);
        assertSingleCycle(items, result);
      }
    }
  });

  it('sattoloCycle rejects arrays with fewer than 2 items', () => {
    expect(() => sattoloCycle([])).toThrow();
    expect(() => sattoloCycle(['only-one'])).toThrow();
  });

  it('generateEncryptedDraw creates valid single-cycle ciphertexts readable only by each giver', async () => {
    const names = ['เอ', 'บี', 'ซี', 'ดี'];
    const entries = await Promise.all(
      names.map(async (name, idx) => {
        const keyPair = await generateKeyPair();
        const spki = await exportPublicKeySpki(keyPair.publicKey);
        const participant: DrawParticipant = {
          id: `00000000-0000-0000-0000-00000000000${idx + 1}`,
          display_name: name,
          public_key: spki,
          wishlist: `ของขวัญที่ ${name} อยากได้`,
        };
        return { participant, privateKey: keyPair.privateKey };
      })
    );

    const drawOutput = await generateEncryptedDraw(entries.map((e) => e.participant));
    expect(drawOutput).toHaveLength(entries.length);

    const giverIds: string[] = [];
    const recipientIds: string[] = [];

    for (let i = 0; i < entries.length; i++) {
      const { participant, privateKey } = entries[i];
      const assignment = drawOutput.find((a) => a.giver_id === participant.id);
      expect(assignment).toBeDefined();

      const decrypted = await decryptAssignment(privateKey, assignment!.ciphertext);
      expect(decrypted.recipientId).not.toBe(participant.id);
      expect(decrypted.recipientWishlist).toContain('อยากได้');

      giverIds.push(participant.id);
      recipientIds.push(decrypted.recipientId);

      // กุญแจของคนอื่นต้องถอดรหัสไม่ได้
      const wrongKey = entries[(i + 1) % entries.length].privateKey;
      await expect(decryptAssignment(wrongKey, assignment!.ciphertext)).rejects.toThrow();
    }

    assertSingleCycle(giverIds, recipientIds);
  });

  it('generateEncryptedDraw rejects fewer than 3 participants', async () => {
    const kp1 = await generateKeyPair();
    const kp2 = await generateKeyPair();
    await expect(
      generateEncryptedDraw([
        {
          id: '1',
          display_name: 'A',
          public_key: await exportPublicKeySpki(kp1.publicKey),
          wishlist: '',
        },
        {
          id: '2',
          display_name: 'B',
          public_key: await exportPublicKeySpki(kp2.publicKey),
          wishlist: '',
        },
      ])
    ).rejects.toThrow();
  });
});
