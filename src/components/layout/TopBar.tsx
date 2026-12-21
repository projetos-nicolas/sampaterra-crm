"use client";

import { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useMobileNav } from "@/components/layout/MobileNavContext";

export function TopBar() {
  const { data: session } = useSession();
  const user = session?.user;
  const { toggle } = useMobileNav();

  // Antes o avatar deslogava no primeiro clique, sem perguntar nada — um
  // toque errado derrubava a sessão. Agora abre um menu.
  const [aberto, setAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function fora(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setAberto(false);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <header className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4 sm:px-6 flex-shrink-0">
      <div className="flex items-center gap-3">
        <button
          onClick={toggle}
          className="md:hidden -ml-1 p-2 text-gray-600 hover:bg-gray-100 rounded-md"
          aria-label="Abrir menu"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
            <line x1="3" y1="6" x2="21" y2="6" strokeLinecap="round" />
            <line x1="3" y1="12" x2="21" y2="12" strokeLinecap="round" />
            <line x1="3" y1="18" x2="21" y2="18" strokeLinecap="round" />
          </svg>
        </button>
        <span className="hidden sm:inline text-sm text-gray-400">Sampa Terra CRM</span>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="text-right hidden sm:block">
          <p className="text-sm font-semibold text-gray-900 leading-tight">{user?.name ?? "Usuário"}</p>
          <p className="text-xs text-gray-400">{user?.email}</p>
        </div>

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setAberto((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={aberto}
            title="Sua conta"
            className="w-8 h-8 rounded-full bg-[#1A1A1A] text-white text-xs font-bold flex items-center justify-center hover:bg-[#2C2C2C] transition flex-shrink-0"
          >
            {user?.name?.charAt(0).toUpperCase() ?? "?"}
          </button>

          {aberto && (
            <div
              role="menu"
              className="absolute right-0 top-10 z-50 w-56 rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden animate-[toastIn_.14s_ease-out]"
            >
              <div className="px-4 py-3 border-b border-gray-100 sm:hidden">
                <p className="text-sm font-semibold text-gray-900 truncate">{user?.name ?? "Usuário"}</p>
                <p className="text-xs text-gray-400 truncate">{user?.email}</p>
              </div>

              <Link
                href="/dashboard"
                role="menuitem"
                onClick={() => setAberto(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-gray-400">
                  <path d="M3 10.5L12 3l9 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M5 9.5V20a1 1 0 001 1h12a1 1 0 001-1V9.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Voltar para a home
              </Link>

              <button
                role="menuitem"
                onClick={() => { setAberto(false); signOut({ callbackUrl: "/login" }); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition border-t border-gray-100"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                  <path d="M15 17l5-5-5-5M20 12H9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M12 21H6a2 2 0 01-2-2V5a2 2 0 012-2h6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Sair da conta
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
