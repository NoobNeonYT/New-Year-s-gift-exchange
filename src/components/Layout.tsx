import { Link, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const commitSha = __COMMIT_SHA__;
  const repoUrl = __REPO_URL__;
  const isValidSha = /^[0-9a-f]{7,40}$/i.test(commitSha);
  const shortSha = isValidSha ? commitSha.slice(0, 7) : commitSha;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-red-100/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Link
            to="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-red-700 transition hover:text-red-800 sm:text-lg"
          >
            <span className="text-xl sm:text-2xl" aria-hidden="true">
              🎁
            </span>
            <span className="leading-tight">
              จับฉลากปีใหม่
              <span className="ml-1.5 hidden rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 sm:inline-block">
                เข้ารหัส 100%
              </span>
            </span>
          </Link>

          <nav className="flex items-center gap-1.5 text-sm font-medium sm:gap-2">
            <Link
              to="/"
              className={`rounded-full px-3 py-1.5 transition ${
                location.pathname === '/'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-stone-700 hover:bg-red-50 hover:text-red-700'
              }`}
            >
              สร้างห้อง
            </Link>
            <Link
              to="/trust"
              className={`rounded-full px-3 py-1.5 transition ${
                location.pathname === '/trust'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-stone-700 hover:bg-red-50 hover:text-red-700'
              }`}
            >
              ทำไมเชื่อใจได้
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-amber-200/60 bg-white/70 px-4 py-5 text-center text-xs text-stone-600">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-2 sm:flex-row">
          <p>
            🎉 โค้ดเปิดเผยทั้งหมด ไม่มีการเก็บคุกกี้ติดตาม ไม่ใช้ Analytics
          </p>
          <p className="flex flex-wrap items-center justify-center gap-1.5">
            <span>เวอร์ชันที่ใช้งานอยู่:</span>
            {isValidSha ? (
              <a
                href={`${repoUrl}/commit/${commitSha}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono-safe rounded bg-stone-100 px-2 py-0.5 font-semibold text-red-700 underline decoration-red-300 underline-offset-2 transition hover:bg-red-50"
                title={`ตรวจสอบโค้ดของ commit ${commitSha} บน GitHub`}
              >
                {shortSha}
              </a>
            ) : (
              <span className="font-mono-safe rounded bg-stone-100 px-2 py-0.5 font-semibold text-stone-700">
                {shortSha}
              </span>
            )}
            <Link
              to="/trust"
              className="text-stone-500 underline decoration-stone-300 underline-offset-2 hover:text-red-700"
            >
              วิธีตรวจสอบ
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
