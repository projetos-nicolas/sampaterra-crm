"use client";

/**
 * Busca geral (Ctrl+K): acha cliente, lead, proposta, máquina e anotação de
 * qualquer tela. Setas navegam, Enter abre, Esc fecha.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/trpc/client";

const TIPO_LABEL: Record<string, string> = {
  maquina: "Máquinas",
  cliente: "Clientes",
  lead: "Leads",
  proposta: "Propostas",
  anotacao: "Anotações",
};

const TIPO_SINGULAR: Record<string, string> = {
  maquina: "Máquina",
  cliente: "Cliente",
  lead: "Lead",
  proposta: "Proposta",
  anotacao: "Anotação",
};

const TIPO_COR: Record<string, string> = {
  maquina: "bg-amber-50 text-amber-700",
  cliente: "bg-sky-50 text-sky-700",
  lead: "bg-violet-50 text-violet-700",
  proposta: "bg-gray-100 text-gray-700",
  anotacao: "bg-green-50 text-green-700",
};

/** Atalhos que aparecem com a caixa vazia. */
const ATALHOS = [
  { titulo: "Nova anotação (escrita ou por voz)", href: "/anotacoes", sub: "Anotações" },
  { titulo: "Frota — máquinas e custos", href: "/frota", sub: "Frota" },
  { titulo: "Propostas", href: "/propostas", sub: "Comercial" },
  { titulo: "Processo comercial", href: "/pipeline", sub: "Comercial" },
  { titulo: "Clientes", href: "/clientes", sub: "Cadastros" },
];

export function BuscaGeral({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [qAplicada, setQAplicada] = useState("");
  const [ativo, setAtivo] = useState(0);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    const t = setTimeout(() => setQAplicada(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching } = trpc.busca.global.useQuery(
    { q: qAplicada },
    { enabled: qAplicada.length >= 2, staleTime: 30_000 }
  );

  const itens = useMemo(() => {
    if (qAplicada.length < 2) return ATALHOS.map((a) => ({ ...a, tipo: "atalho", id: a.href }));
    return (data ?? []) as any[];
  }, [data, qAplicada]);

  useEffect(() => setAtivo(0), [itens.length, qAplicada]);

  function abrir(href: string) {
    onClose();
    router.push(href);
  }

  function teclas(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((i) => Math.min(i + 1, itens.length - 1)); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(i - 1, 0)); return; }
    if (e.key === "Enter" && itens[ativo]) { e.preventDefault(); abrir(itens[ativo].href); }
  }

  // Mantém o item ativo visível ao navegar pelas setas
  useEffect(() => {
    document.getElementById(`busca-item-${ativo}`)?.scrollIntoView({ block: "nearest" });
  }, [ativo]);

  let ultimoTipo = "";

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onMouseDown={onClose}>
      <div
        className="w-full max-w-xl rounded-2xl bg-white shadow-2xl overflow-hidden animate-[toastIn_.14s_ease-out]"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={teclas}
        role="dialog"
        aria-label="Busca geral"
      >
        <div className="flex items-center gap-2.5 px-4 border-b border-gray-100">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 text-gray-400 shrink-0">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar cliente, lead, proposta, máquina, anotação..."
            className="flex-1 py-4 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none bg-transparent"
          />
          {isFetching && <span className="w-4 h-4 rounded-full border-2 border-gray-200 border-t-gray-500 animate-spin shrink-0" />}
          <kbd className="hidden sm:inline text-[10px] font-semibold text-gray-400 border border-gray-200 rounded px-1.5 py-0.5">Esc</kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto py-2">
          {qAplicada.length >= 2 && !isFetching && itens.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gray-400">Nada encontrado para “{qAplicada}”.</p>
          ) : (
            itens.map((it: any, i: number) => {
              const cabecalho = it.tipo !== "atalho" && it.tipo !== ultimoTipo ? TIPO_LABEL[it.tipo] : null;
              ultimoTipo = it.tipo;
              return (
                <div key={`${it.tipo}-${it.id}`}>
                  {cabecalho && (
                    <p className="px-4 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">{cabecalho}</p>
                  )}
                  {i === 0 && it.tipo === "atalho" && (
                    <p className="px-4 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">Ir para</p>
                  )}
                  <button
                    id={`busca-item-${i}`}
                    onMouseEnter={() => setAtivo(i)}
                    onClick={() => abrir(it.href)}
                    className={`w-full text-left flex items-center gap-3 px-4 py-2.5 transition ${i === ativo ? "bg-gray-100" : ""}`}
                  >
                    {it.tipo !== "atalho" && (
                      <span className={`shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${TIPO_COR[it.tipo]}`}>
                        {TIPO_SINGULAR[it.tipo]}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-gray-900 truncate">{it.titulo}</span>
                      {it.sub && <span className="block text-[11px] text-gray-400 truncate">{it.sub}</span>}
                    </span>
                    {i === ativo && <span className="text-[10px] text-gray-400 shrink-0">Enter ↵</span>}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-gray-100 bg-gray-50 text-[10px] text-gray-400 flex gap-3">
          <span>↑↓ navegar</span><span>Enter abrir</span><span>Esc fechar</span>
        </div>
      </div>
    </div>
  );
}
