import { useEffect, useState } from 'react';

interface PinPadProps {
  disabled?: boolean;
  error?: string;
  submitLabel: string;
  onComplete: (pin: string) => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export function PinPad({ disabled = false, error = '', submitLabel, onComplete }: PinPadProps) {
  const [pin, setPin] = useState('');

  // ล้าง PIN อัตโนมัติเมื่อเกิด error (เช่น PIN ผิด)
  useEffect(() => {
    if (error) {
      setPin('');
    }
  }, [error]);

  // รองรับการพิมพ์เลขจากคีย์บอร์ด
  useEffect(() => {
    if (disabled) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) {
        setPin((prev) => (prev.length < 4 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter' && pin.length === 4) {
        onComplete(pin);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, pin, onComplete]);

  function handlePress(key: string) {
    if (disabled) return;
    if (key === 'del') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    if (pin.length < 4) {
      setPin(pin + key);
    }
  }

  return (
    <div className="mx-auto w-full max-w-xs select-none">
      {/* 4 Dot Indicators */}
      <div className="mb-5 flex items-center justify-center gap-4" aria-label={`กรอกแล้ว ${pin.length} จาก 4 หลัก`}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < pin.length;
          return (
            <div
              key={idx}
              className={`flex h-12 w-12 items-center justify-center rounded-2xl border-2 text-2xl font-bold transition ${
                filled
                  ? 'border-red-500 bg-red-50 text-red-700 scale-105'
                  : 'border-stone-200 bg-stone-50 text-stone-300'
              }`}
            >
              {filled ? '●' : ''}
            </div>
          );
        })}
      </div>

      {error && (
        <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      {/* Keypad */}
      <div className="grid grid-cols-3 gap-2.5">
        {KEYS.map((key, idx) => {
          if (key === '') {
            return <div key={idx} />;
          }
          const isDel = key === 'del';
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled || (isDel && pin.length === 0)}
              onClick={() => handlePress(key)}
              className={`flex h-14 cursor-pointer items-center justify-center rounded-2xl text-xl font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
                isDel
                  ? 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  : 'border border-stone-200 bg-white text-stone-800 shadow-xs hover:border-red-300 hover:bg-red-50'
              }`}
            >
              {isDel ? '⌫' : key}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={disabled || pin.length !== 4}
        onClick={() => onComplete(pin)}
        className="mt-4 w-full cursor-pointer rounded-2xl bg-red-600 px-5 py-3.5 text-base font-bold text-white shadow-md transition hover:bg-red-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
      >
        {disabled ? 'กำลังดำเนินการ...' : submitLabel}
      </button>
    </div>
  );
}
