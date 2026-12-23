import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  computeKeyFingerprint,
  decryptAssignment,
  evaluatePassphraseStrength,
  exportPublicKeySpki,
  generateKeyPair,
  unwrapPrivateKeyWithPassphrase,
  wrapPrivateKeyWithPassphrase,
  type AssignmentPayload,
  type KeyFingerprint,
} from '../lib/crypto';
import { generateEncryptedDraw } from '../lib/draw';
import {
  getAssignmentForGiver,
  getParticipants,
  getRoom,
  isSupabaseConfigured,
  joinRoom,
  lockRoom,
  performDraw,
  type Participant,
  type Room,
} from '../lib/supabase';
import { GiftReveal } from '../components/GiftReveal';
import { organizerStorageKey } from './HomePage';

interface LocationState {
  justCreated?: boolean;
  organizerToken?: string;
}

const STATUS_BADGE: Record<Room['status'], { label: string; className: string }> = {
  open: {
    label: '🟢 เปิดรับลงทะเบียน',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  locked: {
    label: '🟡 ล็อกห้องแล้ว · พร้อมสุ่ม!',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  drawn: {
    label: '🎉 จับฉลากเรียบร้อยแล้ว',
    className: 'bg-red-100 text-red-800 border-red-200',
  },
};

function formatThaiDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function RoomPage() {
  const { roomId = '' } = useParams();
  const location = useLocation();
  const navState = (location.state as LocationState | null) ?? null;

  const [room, setRoom] = useState<Room | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [fingerprints, setFingerprints] = useState<Record<string, KeyFingerprint>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Join form state
  const [displayName, setDisplayName] = useState('');
  const [wishlist, setWishlist] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinedSuccess, setJoinedSuccess] = useState<{
    name: string;
    fingerprint: KeyFingerprint;
  } | null>(null);

  // Organizer lock state
  const [organizerToken, setOrganizerToken] = useState<string>('');
  const [manualToken, setManualToken] = useState('');
  const [showTokenBackup, setShowTokenBackup] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [locking, setLocking] = useState(false);
  const [lockError, setLockError] = useState('');

  // Draw state
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState('');

  // Reveal state
  const [selectedGiverId, setSelectedGiverId] = useState('');
  const [revealPassphrase, setRevealPassphrase] = useState('');
  const [showRevealPassphrase, setShowRevealPassphrase] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [revealedResult, setRevealedResult] = useState<{
    giverName: string;
    payload: AssignmentPayload;
  } | null>(null);

  const shareUrl = `${window.location.origin}${window.location.pathname}#/room/${roomId}`;
  const strength = evaluatePassphraseStrength(passphrase);

  const loadRoomData = useCallback(async () => {
    if (!roomId || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoadError('');
    try {
      const [fetchedRoom, fetchedParticipants] = await Promise.all([
        getRoom(roomId),
        getParticipants(roomId),
      ]);
      setRoom(fetchedRoom);
      setParticipants(fetchedParticipants);

      // คำนวณ Key Fingerprint ของทุกคนจาก public_key (SPKI)
      const fpEntries = await Promise.all(
        fetchedParticipants.map(async (p) => {
          const fp = await computeKeyFingerprint(p.public_key);
          return [p.id, fp] as const;
        })
      );
      setFingerprints(Object.fromEntries(fpEntries));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'โหลดข้อมูลห้องไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    let saved = navState?.organizerToken || '';
    if (!saved && roomId) {
      try {
        saved = localStorage.getItem(organizerStorageKey(roomId)) || '';
      } catch {
        saved = '';
      }
    }
    setOrganizerToken(saved);
    void loadRoomData();
  }, [roomId, navState?.organizerToken, loadRoomData]);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      window.prompt('คัดลอกลิงก์นี้ส่งเข้ากลุ่มแชต:', shareUrl);
    }
  }

  async function handleCopyToken() {
    if (!organizerToken) return;
    try {
      await navigator.clipboard.writeText(organizerToken);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 2500);
    } catch {
      window.prompt('รหัสผู้สร้างห้อง (เก็บไว้เป็นความลับ):', organizerToken);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    setJoinError('');
    setJoinedSuccess(null);

    if (!displayName.trim()) {
      setJoinError('กรุณากรอกชื่อที่จะแสดงในห้อง');
      return;
    }
    if (passphrase.length < 8) {
      setJoinError('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setJoinError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      return;
    }

    setJoining(true);
    try {
      // 1. สร้างคู่กุญแจ RSA-OAEP 2048 ในเบราว์เซอร์
      const keyPair = await generateKeyPair();
      const publicKeySpki = await exportPublicKeySpki(keyPair.publicKey);

      // 2. เข้ารหัส private key ด้วยรหัสผ่าน (PBKDF2 600,000 รอบ + AES-256-GCM)
      const wrapped = await wrapPrivateKeyWithPassphrase(keyPair.privateKey, passphrase);

      // 3. คำนวณ fingerprint เพื่อให้ผู้ใช้เทียบกับเพื่อนในกลุ่มแชตได้ทันที
      const fp = await computeKeyFingerprint(publicKeySpki);

      // 4. ส่งเฉพาะ public key และ wrapped private key ไปเก็บที่ Supabase
      const created = await joinRoom({
        roomId,
        displayName,
        publicKey: publicKeySpki,
        wrappedPrivateKey: wrapped.wrappedPrivateKey,
        salt: wrapped.salt,
        iv: wrapped.iv,
        wishlist,
      });

      setParticipants((prev) => [...prev, created]);
      setFingerprints((prev) => ({ ...prev, [created.id]: fp }));
      setJoinedSuccess({ name: created.display_name, fingerprint: fp });

      // ล้างรหัสผ่านออกจาก state ทันที
      setDisplayName('');
      setWishlist('');
      setPassphrase('');
      setConfirmPassphrase('');
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'เข้าร่วมห้องไม่สำเร็จ');
    } finally {
      setJoining(false);
    }
  }

  async function handleLockRoom(tokenToUse: string) {
    setLockError('');
    if (!tokenToUse.trim()) {
      setLockError('กรุณาระบุรหัสผู้สร้างห้อง');
      return;
    }
    if (participants.length < 3) {
      setLockError('ต้องมีผู้เข้าร่วมอย่างน้อย 3 คนจึงจะล็อกห้องได้');
      return;
    }

    const confirmed = window.confirm(
      `ยืนยันล็อกห้องและปิดรับลงทะเบียน?\n\nปัจจุบันมีผู้เข้าร่วม ${participants.length} คน หลังจากล็อกแล้วจะไม่สามารถเพิ่มหรือแก้ไขรายชื่อได้อีก`
    );
    if (!confirmed) return;

    setLocking(true);
    try {
      const updated = await lockRoom(roomId, tokenToUse.trim());
      setRoom(updated);
      try {
        localStorage.setItem(organizerStorageKey(roomId), tokenToUse.trim());
      } catch {
        // ignore storage error
      }
      setOrganizerToken(tokenToUse.trim());
      setManualToken('');
    } catch (err) {
      setLockError(err instanceof Error ? err.message : 'ล็อกห้องไม่สำเร็จ');
    } finally {
      setLocking(false);
    }
  }

  async function handleDraw() {
    setDrawError('');
    const confirmed = window.confirm(
      'ยืนยันสุ่มจับฉลากตอนนี้?\n\n⚠️ สามารถสุ่มได้เพียงครั้งเดียวเท่านั้น ไม่สามารถสุ่มใหม่ได้หลังบันทึกผล'
    );
    if (!confirmed) return;

    setDrawing(true);
    try {
      // โหลดรายชื่อล่าสุดก่อนสุ่มเพื่อความแน่ใจ
      const latestParticipants = await getParticipants(roomId);
      const encryptedAssignments = await generateEncryptedDraw(latestParticipants);
      const updatedRoom = await performDraw(roomId, encryptedAssignments);
      setRoom(updatedRoom);
      setParticipants(latestParticipants);
    } catch (err) {
      setDrawError(err instanceof Error ? err.message : 'สุ่มจับฉลากไม่สำเร็จ');
      // รีเฟรชสถานะเผื่อมีเพื่อนอีกคนกดสุ่มสำเร็จไปแล้ว
      await loadRoomData();
    } finally {
      setDrawing(false);
    }
  }

  async function handleReveal(e: FormEvent) {
    e.preventDefault();
    setRevealError('');
    setRevealedResult(null);

    const participant = participants.find((p) => p.id === selectedGiverId);
    if (!participant) {
      setRevealError('กรุณาเลือกชื่อของคุณ');
      return;
    }
    if (!revealPassphrase) {
      setRevealError('กรุณากรอกรหัสผ่านที่ตั้งไว้ตอนลงทะเบียน');
      return;
    }

    setRevealing(true);
    try {
      // 1. ดึง ciphertext ของตัวเอง
      const assignment = await getAssignmentForGiver(roomId, participant.id);
      if (!assignment) {
        setRevealError('ไม่พบข้อมูลผลจับฉลากสำหรับชื่อนี้');
        return;
      }

      // 2. ถอดรหัส private key ด้วย passphrase (PBKDF2 600,000 รอบ + AES-GCM)
      let privateKey: CryptoKey;
      try {
        privateKey = await unwrapPrivateKeyWithPassphrase(
          participant.wrapped_private_key,
          participant.salt,
          participant.iv,
          revealPassphrase
        );
      } catch {
        setRevealError(
          'รหัสผ่านไม่ถูกต้อง! ลองตรวจสอบตัวพิมพ์เล็ก-ใหญ่ เว้นวรรค หรือเลือกชื่อให้ตรงกับของคุณ'
        );
        return;
      }

      // 3. ถอดรหัสผลจับฉลากด้วย private key ของตัวเอง
      const payload = await decryptAssignment(privateKey, assignment.ciphertext);
      setRevealPassphrase('');
      setRevealedResult({ giverName: participant.display_name, payload });
    } catch (err) {
      setRevealError(err instanceof Error ? err.message : 'ไม่สามารถเปิดผลจับฉลากได้');
    } finally {
      setRevealing(false);
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="rounded-3xl border border-amber-300 bg-amber-50 p-6 text-center text-amber-900">
        <p className="text-lg font-bold">⚠️ ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase</p>
        <p className="mt-2 text-sm">
          กรุณาตั้งค่า <code className="font-mono-safe">VITE_SUPABASE_URL</code> และ{' '}
          <code className="font-mono-safe">VITE_SUPABASE_ANON_KEY</code> ก่อนใช้งาน
        </p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-full bg-red-600 px-5 py-2 text-sm font-semibold text-white"
        >
          กลับหน้าหลัก
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-stone-200 bg-white p-10 text-center text-stone-600 shadow-sm">
        <p className="text-3xl" aria-hidden="true">🎁</p>
        <p className="mt-3 text-sm font-medium">กำลังโหลดข้อมูลห้อง...</p>
      </div>
    );
  }

  if (loadError || !room) {
    return (
      <div className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <p className="text-3xl" aria-hidden="true">🤔</p>
        <h2 className="mt-3 text-lg font-bold text-stone-800">
          {loadError ? 'โหลดข้อมูลห้องไม่สำเร็จ' : 'ไม่พบห้องจับฉลากนี้'}
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          {loadError || 'ลิงก์อาจไม่ถูกต้อง หรือห้องนี้ไม่มีอยู่ในระบบ'}
        </p>
        <Link
          to="/"
          className="mt-5 inline-block rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-700"
        >
          กลับไปสร้างห้องใหม่
        </Link>
      </div>
    );
  }

  const badge = STATUS_BADGE[room.status];
  const exchangeDateText = formatThaiDate(room.exchange_date);

  return (
    <div className="space-y-6">
      {/* Room Header & Share Link */}
      <section className="rounded-3xl border border-amber-200/80 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${badge.className}`}
            >
              {badge.label}
            </span>
            <h1 className="mt-2.5 break-words text-2xl font-extrabold text-stone-900 sm:text-3xl">
              {room.name}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => void loadRoomData()}
            className="cursor-pointer rounded-full border border-stone-200 bg-stone-50 px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            ↻ รีเฟรช
          </button>
        </div>

        {(room.budget || exchangeDateText || room.note) && (
          <div className="mt-4 grid gap-2 rounded-2xl bg-amber-50/70 p-4 text-sm text-stone-700 sm:grid-cols-2">
            {room.budget && (
              <p>
                <span className="font-semibold text-amber-900">💰 งบประมาณ:</span> {room.budget}
              </p>
            )}
            {exchangeDateText && (
              <p>
                <span className="font-semibold text-amber-900">📅 วันแลกของขวัญ:</span>{' '}
                {exchangeDateText}
              </p>
            )}
            {room.note && (
              <p className="whitespace-pre-wrap sm:col-span-2">
                <span className="font-semibold text-amber-900">📌 หมายเหตุ:</span> {room.note}
              </p>
            )}
          </div>
        )}

        {/* Share link box (LINE friendly) */}
        <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
          <p className="text-xs font-semibold text-stone-600">
            📲 ลิงก์ชวนเพื่อนเข้าร่วมห้อง (คัดลอกส่งในกลุ่ม LINE ได้เลย)
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono-safe w-full flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-700 outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="shrink-0 cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-95"
            >
              {copiedLink ? '✅ คัดลอกแล้ว!' : 'คัดลอกลิงก์'}
            </button>
          </div>
        </div>

        {navState?.justCreated && organizerToken && (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-bold">🎉 สร้างห้องสำเร็จแล้ว!</p>
            <p className="mt-1">
              เบราว์เซอร์นี้บันทึกสิทธิ์ <strong>ผู้สร้างห้อง</strong> ไว้ให้แล้ว (ใช้สำหรับกดปุ่มล็อกห้อง)
              อย่าลืมส่งลิงก์ด้านบนให้เพื่อน และกดลงทะเบียนเข้าร่วมเหมือนทุกคนด้วยนะ!
            </p>
          </div>
        )}
      </section>

      {/* Join Form (when room is open) */}
      {room.status === 'open' && (
        <section className="rounded-3xl border border-red-100 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-lg font-bold text-stone-800 sm:text-xl">
            🙋 ลงทะเบียนเข้าร่วมจับฉลาก
          </h2>

          {joinedSuccess && (
            <div className="mt-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
              <p className="font-bold">
                ✅ ลงทะเบียนชื่อ “{joinedSuccess.name}” สำเร็จ!
              </p>
              <p className="mt-1.5 text-xs text-emerald-900">
                Fingerprint ของคุณคือ (ส่งให้เพื่อนในแชตช่วยยืนยันได้):
              </p>
              <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-stone-800">
                <span>{joinedSuccess.fingerprint.display}</span>
                <span className="font-mono-safe text-xs text-stone-500">
                  ({joinedSuccess.fingerprint.hex})
                </span>
              </div>
            </div>
          )}

          <form onSubmit={handleJoin} className="mt-4 space-y-4">
            <div>
              <label htmlFor="display-name" className="block text-sm font-semibold text-stone-700">
                ชื่อของคุณ <span className="text-red-600">*</span>
              </label>
              <input
                id="display-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="เช่น มิว, ต้น, แนน (ควรเป็นชื่อที่เพื่อนจำได้)"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>

            <div>
              <label htmlFor="wishlist" className="block text-sm font-semibold text-stone-700">
                ของที่อยากได้ / คำใบ้ (ไม่บังคับ)
              </label>
              <textarea
                id="wishlist"
                rows={2}
                maxLength={500}
                value={wishlist}
                onChange={(e) => setWishlist(e.target.value)}
                placeholder="เช่น แก้วเก็บความเย็น, หนังสือพัฒนาตัวเอง (ข้อความนี้ไม่เป็นความลับ)"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>

            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
              <div className="mb-3 flex items-start gap-2 text-sm text-amber-950">
                <span className="text-lg leading-none" aria-hidden="true">⚠️</span>
                <p className="font-bold leading-snug">
                  ถ้าลืมรหัสผ่าน จะไม่มีใครกู้ผลให้ได้ แม้แต่เจ้าของเว็บ
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="join-passphrase"
                      className="block text-sm font-semibold text-stone-800"
                    >
                      ตั้งรหัสผ่านสำหรับเปิดดูผล (อย่างน้อย 8 ตัว) <span className="text-red-600">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassphrase((v) => !v)}
                      className="cursor-pointer text-xs font-semibold text-amber-900 underline"
                    >
                      {showPassphrase ? 'ซ่อน' : 'แสดง'}
                    </button>
                  </div>
                  <input
                    id="join-passphrase"
                    type={showPassphrase ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="ตั้งรหัสผ่านที่จำได้ง่ายแต่คนอื่นเดายาก"
                    className="mt-1.5 w-full rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
                  />

                  {/* Strength meter */}
                  <div className="mt-2">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200/70">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${strength.colorClass} ${strength.barWidth}`}
                      />
                    </div>
                    <p className="mt-1 text-xs font-medium text-stone-700">{strength.label}</p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="join-passphrase-confirm"
                    className="block text-sm font-semibold text-stone-800"
                  >
                    ยืนยันรหัสผ่านอีกครั้ง <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="join-passphrase-confirm"
                    type={showPassphrase ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassphrase}
                    onChange={(e) => setConfirmPassphrase(e.target.value)}
                    placeholder="พิมพ์รหัสผ่านเดิมอีกครั้ง"
                    className="mt-1.5 w-full rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
                  />
                  {confirmPassphrase && passphrase !== confirmPassphrase && (
                    <p className="mt-1 text-xs font-semibold text-red-600">
                      รหัสผ่านทั้งสองช่องยังไม่ตรงกัน
                    </p>
                  )}
                </div>
              </div>
            </div>

            {joinError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {joinError}
              </div>
            )}

            <button
              type="submit"
              disabled={joining}
              className="w-full cursor-pointer rounded-xl bg-red-600 px-6 py-3 text-base font-bold text-white shadow-md transition hover:bg-red-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              {joining
                ? '🔐 กำลังสร้างกุญแจและเข้ารหัส (อาจใช้เวลาสักครู่)...'
                : 'เข้าร่วมห้องจับฉลาก'}
            </button>

            <p className="text-center text-xs text-stone-500">
              รหัสผ่านของคุณจะไม่ถูกส่งออกจากเบราว์เซอร์เด็ดขาด ใช้ล็อกกุญแจส่วนตัวในเครื่องนี้ด้วย PBKDF2 600,000 รอบ
            </p>
          </form>
        </section>
      )}

      {/* Organizer Lock Section (when room is open) */}
      {room.status === 'open' && (
        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-lg font-bold text-stone-800">
            🔒 สำหรับผู้สร้างห้อง: ล็อกการลงทะเบียน
          </h2>

          {organizerToken ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-stone-600">
                เมื่อเพื่อนลงทะเบียนครบทุกคนแล้ว (อย่างน้อย 3 คน) กดปุ่มนี้เพื่อปิดรับลงทะเบียนและเปิดให้กดสุ่มจับฉลาก
              </p>

              {lockError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {lockError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={locking || participants.length < 3}
                  onClick={() => void handleLockRoom(organizerToken)}
                  className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-stone-950 shadow-sm transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                >
                  {locking
                    ? 'กำลังล็อกห้อง...'
                    : participants.length < 3
                      ? `ล็อกห้อง (ต้องมีอย่างน้อย 3 คน · ตอนนี้มี ${participants.length})`
                      : `🔒 ล็อกห้อง (ครบ ${participants.length} คนแล้ว)`}
                </button>

                <button
                  type="button"
                  onClick={() => setShowTokenBackup((v) => !v)}
                  className="cursor-pointer rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
                >
                  {showTokenBackup ? 'ซ่อนรหัสผู้สร้างห้อง' : 'ดูรหัสสำรองผู้สร้างห้อง'}
                </button>
              </div>

              {showTokenBackup && (
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
                  <p className="mb-1.5 font-semibold">
                    รหัสลับสำหรับผู้สร้างห้อง (เผื่อเปลี่ยนเครื่องหรือเปิดจากเบราว์เซอร์อื่น ห้ามส่งให้คนอื่น):
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={organizerToken}
                      className="font-mono-safe w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyToken()}
                      className="shrink-0 cursor-pointer rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      {copiedToken ? 'คัดลอกแล้ว' : 'คัดลอก'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 space-y-3 text-sm text-stone-600">
              <p>
                เฉพาะเบราว์เซอร์ของผู้สร้างห้องเท่านั้นที่ล็อกห้องได้ หากคุณเป็นผู้สร้างห้องแต่เปิดจากเครื่องอื่น
                สามารถวางรหัสผู้สร้างห้องด้านล่างได้
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="password"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  placeholder="วางรหัสผู้สร้างห้อง (organizer token)"
                  className="font-mono-safe flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={locking || !manualToken.trim() || participants.length < 3}
                  onClick={() => void handleLockRoom(manualToken)}
                  className="cursor-pointer rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-stone-950 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                >
                  ล็อกห้อง
                </button>
              </div>
              {lockError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {lockError}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Draw Section (when room is locked) */}
      {room.status === 'locked' && (
        <section className="rounded-3xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-white to-red-50 p-6 text-center shadow-md sm:p-8">
          <div className="text-4xl" aria-hidden="true">🎰</div>
          <h2 className="mt-2 text-2xl font-extrabold text-stone-900">
            ล็อกห้องเรียบร้อย! พร้อมสุ่มแล้ว
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-stone-700">
            มีผู้เข้าร่วมทั้งหมด <strong>{participants.length} คน</strong> ก่อนกดสุ่ม
            แนะนำให้ทุกคนเทียบ Key Fingerprint ของตัวเองในกลุ่มแชตให้ตรงกันก่อนนะครับ
          </p>

          <div className="mx-auto mt-4 max-w-lg rounded-2xl border border-amber-300 bg-amber-100/70 px-4 py-3 text-sm font-semibold text-amber-950">
            💡 แนะนำให้คนที่ไม่ใช่ผู้สร้างห้องเป็นคนกด
          </div>

          {drawError && (
            <div className="mx-auto mt-4 max-w-lg rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {drawError}
            </div>
          )}

          <button
            type="button"
            disabled={drawing}
            onClick={() => void handleDraw()}
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-red-600 px-8 py-4 text-lg font-extrabold text-white shadow-lg transition hover:bg-red-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            <span>{drawing ? '🔐 กำลังสุ่มและเข้ารหัสผล...' : '🎲 สุ่มเลย!'}</span>
          </button>

          <p className="mt-3 text-xs text-stone-500">
            สุ่มได้ครั้งเดียวเท่านั้น ระบบใช้ Sattolo&apos;s Algorithm รับประกันว่าไม่มีใครจับได้ตัวเอง
            และเข้ารหัสผลทันทีก่อนส่งขึ้นฐานข้อมูล
          </p>
        </section>
      )}

      {/* Reveal Section (when room is drawn) */}
      {room.status === 'drawn' && (
        <section className="rounded-3xl border-2 border-red-200 bg-white p-5 shadow-md sm:p-7">
          <div className="mb-4">
            <h2 className="text-xl font-extrabold text-red-700">
              🎁 เปิดดูผลจับฉลากของคุณ
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              เลือกชื่อตัวเองและกรอกรหัสผ่านที่ตั้งไว้ตอนลงทะเบียน เปิดดูได้จากมือถือหรือคอมเครื่องไหนก็ได้
            </p>
          </div>

          {revealedResult ? (
            <GiftReveal
              giverName={revealedResult.giverName}
              result={revealedResult.payload}
              onHide={() => setRevealedResult(null)}
            />
          ) : (
            <form onSubmit={handleReveal} className="space-y-4">
              <div>
                <label htmlFor="reveal-name" className="block text-sm font-semibold text-stone-700">
                  เลือกชื่อของคุณ
                </label>
                <select
                  id="reveal-name"
                  required
                  value={selectedGiverId}
                  onChange={(e) => {
                    setSelectedGiverId(e.target.value);
                    setRevealError('');
                  }}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
                >
                  <option value="">-- เลือกชื่อของคุณ --</option>
                  {participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="reveal-passphrase"
                    className="block text-sm font-semibold text-stone-700"
                  >
                    รหัสผ่านของคุณ
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowRevealPassphrase((v) => !v)}
                    className="cursor-pointer text-xs font-semibold text-stone-600 underline"
                  >
                    {showRevealPassphrase ? 'ซ่อน' : 'แสดง'}
                  </button>
                </div>
                <input
                  id="reveal-passphrase"
                  type={showRevealPassphrase ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={revealPassphrase}
                  onChange={(e) => {
                    setRevealPassphrase(e.target.value);
                    setRevealError('');
                  }}
                  placeholder="กรอกรหัสผ่านที่ตั้งไว้ตอนเข้าร่วมห้อง"
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
                />
              </div>

              {revealError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {revealError}
                </div>
              )}

              <button
                type="submit"
                disabled={revealing}
                className="w-full cursor-pointer rounded-xl bg-red-600 px-6 py-3.5 text-base font-bold text-white shadow-md transition hover:bg-red-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-300"
              >
                {revealing ? '🔓 กำลังถอดรหัสในเครื่องของคุณ...' : '🎁 เปิดกล่องของขวัญ!'}
              </button>
            </form>
          )}
        </section>
      )}

      {/* Participant List & Key Fingerprints */}
      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-stone-800">
            👥 ผู้เข้าร่วม ({participants.length} คน)
          </h2>
          {room.status === 'open' && participants.length < 3 && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              ขาดอีก {3 - participants.length} คนถึงจะล็อกห้องได้
            </span>
          )}
        </div>

        <div className="mt-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium leading-relaxed text-sky-900 sm:text-sm">
          🛡️ เทียบ fingerprint ของตัวเองในกลุ่มแชต ถ้าไม่ตรง แปลว่ามีคนแอบเปลี่ยนกุญแจ
        </div>

        {participants.length === 0 ? (
          <p className="mt-6 text-center text-sm text-stone-500">
            ยังไม่มีผู้เข้าร่วม — มาเป็นคนแรกเลย!
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-stone-100">
            {participants.map((p, index) => {
              const fp = fingerprints[p.id];
              return (
                <li key={p.id} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-bold text-stone-800">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 text-xs font-bold text-red-700">
                        {index + 1}
                      </span>
                      <span className="break-words">{p.display_name}</span>
                    </p>
                    {p.wishlist && (
                      <p className="mt-1 pl-8 text-xs text-stone-600">
                        อยากได้: {p.wishlist}
                      </p>
                    )}
                  </div>

                  {fp && (
                    <div className="ml-8 sm:ml-0 sm:text-right">
                      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700">
                        <span>{fp.display}</span>
                      </div>
                      <p className="font-mono-safe mt-0.5 text-[10px] text-stone-400">
                        {fp.hex}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
