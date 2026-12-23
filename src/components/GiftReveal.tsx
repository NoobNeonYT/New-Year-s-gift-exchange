import { useEffect, useState, type CSSProperties } from 'react';
import type { AssignmentPayload } from '../lib/crypto';

interface GiftRevealProps {
  giverName: string;
  result: AssignmentPayload;
  onHide: () => void;
}

const CONFETTI_ITEMS: Array<{ emoji: string; tx: string; ty: string; rot: string }> = [
  { emoji: '🎊', tx: '-110px', ty: '-95px', rot: '-210deg' },
  { emoji: '✨', tx: '-65px', ty: '-125px', rot: '180deg' },
  { emoji: '🎉', tx: '0px', ty: '-135px', rot: '-140deg' },
  { emoji: '⭐', tx: '65px', ty: '-120px', rot: '220deg' },
  { emoji: '🎊', tx: '115px', ty: '-90px', rot: '260deg' },
  { emoji: '🧧', tx: '-95px', ty: '-40px', rot: '-180deg' },
  { emoji: '✨', tx: '95px', ty: '-35px', rot: '190deg' },
  { emoji: '🎈', tx: '-40px', ty: '-95px', rot: '-90deg' },
  { emoji: '🎀', tx: '40px', ty: '-100px', rot: '110deg' },
];

export function GiftReveal({ giverName, result, onHide }: GiftRevealProps) {
  const [stage, setStage] = useState<'shaking' | 'opening' | 'revealed'>('shaking');

  useEffect(() => {
    const t1 = window.setTimeout(() => setStage('opening'), 750);
    const t2 = window.setTimeout(() => setStage('revealed'), 1400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [result.recipientId]);

  if (stage !== 'revealed') {
    return (
      <div className="relative overflow-hidden rounded-3xl border-2 border-amber-300 bg-gradient-to-b from-red-50 via-amber-50 to-white px-6 py-12 text-center shadow-lg">
        <p className="mb-6 text-sm font-medium text-red-700">
          กำลังเปิดกล่องของขวัญของ {giverName}...
        </p>

        <div className="relative mx-auto flex h-36 w-36 items-center justify-center">
          {stage === 'opening' &&
            CONFETTI_ITEMS.map((item, idx) => (
              <span
                key={idx}
                className="confetti-piece"
                style={
                  {
                    '--tx': item.tx,
                    '--ty': item.ty,
                    '--rot': item.rot,
                  } as CSSProperties
                }
                aria-hidden="true"
              >
                {item.emoji}
              </span>
            ))}

          <div
            className={`relative h-28 w-28 ${stage === 'shaking' ? 'animate-gift-shake' : ''}`}
          >
            {/* ฝากล่อง */}
            <div
              className={`absolute inset-x-0 top-0 z-10 h-9 rounded-lg border-2 border-red-800 bg-gradient-to-r from-red-500 to-red-600 shadow-md ${
                stage === 'opening' ? 'animate-gift-lid-open' : ''
              }`}
            >
              <div className="mx-auto h-full w-5 bg-amber-300" />
              <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-2xl" aria-hidden="true">
                🎀
              </div>
            </div>

            {/* ตัวกล่อง */}
            <div className="absolute inset-x-2 bottom-0 top-7 overflow-hidden rounded-b-xl border-2 border-red-800 bg-gradient-to-b from-red-600 to-red-700 shadow-inner">
              <div className="mx-auto h-full w-5 bg-amber-300" />
              <div className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 bg-amber-300/90" />
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-stone-500">
          ถอดรหัสสำเร็จในเครื่องของคุณแล้ว
        </p>
      </div>
    );
  }

  return (
    <div className="animate-reveal-pop relative overflow-hidden rounded-3xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-white to-red-50 p-6 text-center shadow-xl sm:p-8">
      <div className="mb-2 text-4xl" aria-hidden="true">
        🎉
      </div>
      <p className="text-sm font-medium text-stone-600">
        {giverName} จับได้ของขวัญให้...
      </p>
      <h3 className="mt-2 break-words text-3xl font-extrabold text-red-700 sm:text-4xl">
        {result.recipientName}
      </h3>

      <div className="mx-auto mt-5 max-w-md rounded-2xl border border-amber-200 bg-white/90 p-4 text-left shadow-sm">
        <p className="text-xs font-semibold text-amber-800">
          📝 ของที่อยากได้ / คำใบ้ (Wishlist)
        </p>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-700">
          {result.recipientWishlist.trim()
            ? result.recipientWishlist
            : 'ไม่ได้ระบุของที่อยากได้ — ลองเลือกของขวัญเซอร์ไพรส์เลย!'}
        </p>
      </div>

      <p className="mt-5 text-xs text-stone-500">
        🤫 อย่าแคปหน้าจอส่งผิดกลุ่มแชตนะ! ผลลัพธ์นี้แสดงเฉพาะในหน้าจอของคุณเท่านั้น
      </p>

      <div className="mt-5 flex justify-center">
        <button
          type="button"
          onClick={onHide}
          className="cursor-pointer rounded-full border border-stone-300 bg-white px-5 py-2 text-sm font-semibold text-stone-700 shadow-sm transition hover:bg-stone-50 active:scale-95"
        >
          🔒 ซ่อนผลจับฉลาก
        </button>
      </div>
    </div>
  );
}
