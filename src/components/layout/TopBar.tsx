"use client";

import { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useMobileNav } from "@/components/layout/MobileNavContext";
import { BuscaGeral } from "@/components/layout/BuscaGeral";
import { CapturaVoz, MicIcon } from "@/components/anotacoes/CapturaVoz";

export function TopBar() {
  const { data: session } = useSession();
  const user = session?.user;
  const { toggle } = useMobileNav();

  // Antes o avatar deslogava no primeiro clique, sem perguntar nada — um
  // toque errado derrubava a sessão. Agora abre um menu.
  const [aberto, setAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [buscando, setBuscando] = useState(false);
  const [capturando, setCapturando] = useState(false);
  const capturaRef = useRef<HTMLDivElement>(null);

  // Ctrl+K (ou Cmd+K no Mac) abre a busca de qualquer tela
  useEffect(() => {
    function atalho(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBuscando((v) => !v);
      }
    }
    window.addEventListener("keydown", atalho);
    return () => window.removeEventListener("keydown", atalho);
  }, []);

  // Fecha a captura rápida ao clicar fora (o ditado em andamento para junto)
  useEffect(() => {
    if (!capturando) return;
    function fora(e: MouseEvent) {
      if (capturaRef.current && !capturaRef.current.contains(e.target as Node)) setCapturando(false);
    }
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [capturando]);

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
        <button
          onClick={() => setBuscando(true)}
          className="flex items-center gap-2 h-9 pl-3 pr-2 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-400 text-sm transition w-9 sm:w-72"
          title="Buscar (Ctrl+K)"
          aria-label="Buscar"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <span className="hidden sm:inline flex-1 text-left truncate">Buscar no CRM...</span>
          <kbd className="hidden sm:inline text-[10px] font-semibold text-gray-400 border border-gray-200 bg-white rounded px-1.5 py-0.5">Ctrl K</kbd>
        </button>
      </div>
      {buscando && <BuscaGeral onClose={() => setBuscando(false)} />}

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="relative" ref={capturaRef}>
          <button
            onClick={() => setCapturando((v) => !v)}
            title="Anotar ou lançar custo por voz"
            aria-label="Anotar por voz"
            className={
              "w-9 h-9 rounded-lg flex items-center justify-center transition " +
              (capturando ? "bg-[#F5A623] text-white" : "text-gray-500 hover:bg-gray-100")
            }
          >
            <MicIcon className="w-[18px] h-[18px]" />
          </button>
          {capturando && (
            <div className="absolute right-0 top-11 z-50 w-[min(92vw,440px)] rounded-xl border border-gray-200 bg-white shadow-2xl p-3 animate-[toastIn_.14s_ease-out]">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Anotar ou lançar custo</p>
                <button onClick={() => setCapturando(false)} className="text-gray-300 hover:text-gray-600 text-lg leading-none">×</button>
              </div>
              <CapturaVoz compacto onSaved={() => setCapturando(false)} />
            </div>
          )}
        </div>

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
