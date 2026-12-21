"use client";

/**
 * Anotações: escritas ou faladas, soltas ou ligadas a cliente, lead,
 * máquina ou projeto.
 */

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { trpc } from "@/trpc/client";
import { CapturaVoz, MicIcon } from "@/components/anotacoes/CapturaVoz";
import { mensagemErro } from "@/lib/erros";
import { toastErro, toastOk } from "@/components/Toast";

type Filtro = "todos" | "cliente" | "lead" | "maquina" | "projeto" | "solta";
const FILTRO_LABEL: Record<Filtro, string> = {
  todos: "Todas",
  cliente: "Clientes",
  lead: "Leads",
  maquina: "Máquinas",
  projeto: "Projetos",
  solta: "Sem vínculo",
};

function diaDe(d: Date): string {
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmo = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (mesmo(d, hoje)) return "Hoje";
  if (mesmo(d, ontem)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

/** Chip clicável com o cadastro ligado à anotação. */
function Vinculo({ n }: { n: any }) {
  const base = "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border transition hover:brightness-95";
  if (n.machine)
    return <Link href={`/frota?maquina=${n.machine.id}`} className={`${base} bg-amber-50 text-amber-700 border-amber-200`}>
      {[n.machine.name, [n.machine.brand, n.machine.model].map((x: string) => x?.trim()).filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
    </Link>;
  if (n.client)
    return <Link href={`/clientes?q=${encodeURIComponent(n.client.name)}`} className={`${base} bg-sky-50 text-sky-700 border-sky-200`}>
      {n.client.company || n.client.name}
    </Link>;
  if (n.lead)
    return <Link href={`/pipeline?lead=${n.lead.id}`} className={`${base} bg-violet-50 text-violet-700 border-violet-200`}>
      Lead · {n.lead.title}
    </Link>;
  if (n.project)
    return <Link href="/projetos" className={`${base} bg-green-50 text-green-700 border-green-200`}>
      {n.project.code} · {n.project.name}
    </Link>;
  return null;
}

function CartaoNota({ n, destacada }: { n: any; destacada: boolean }) {
  const utils = trpc.useUtils();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(n.content);
  const [confirmando, setConfirmando] = useState(false);

  const atualizar = trpc.anotacoes.update.useMutation({
    onSuccess: () => { utils.anotacoes.list.invalidate(); setEditando(false); },
    onError: (e) => toastErro(mensagemErro(e)),
  });
  const apagar = trpc.anotacoes.delete.useMutation({
    onSuccess: () => { utils.anotacoes.list.invalidate(); toastOk("Anotação apagada."); },
    onError: (e) => toastErro(mensagemErro(e)),
  });

  return (
    <div
      id={`nota-${n.id}`}
      className={
        "rounded-xl border bg-white px-4 py-3 transition " +
        (destacada ? "border-[#F5A623] ring-2 ring-[#F5A623]/30" : n.pinned ? "border-[#F5A623]/40" : "border-gray-200 hover:border-gray-300")
      }
    >
      {editando ? (
        <div>
          <textarea
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={3}
            className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
          />
          <div className="flex gap-2 mt-2">
            <button
              onClick={() => texto.trim() && atualizar.mutate({ id: n.id, content: texto.trim() })}
              disabled={atualizar.isPending}
              className="px-3 py-1.5 bg-[#F5A623] text-white text-xs font-semibold rounded-lg hover:bg-[#F7BB52] disabled:opacity-60"
            >
              Salvar
            </button>
            <button onClick={() => { setEditando(false); setTexto(n.content); }} className="px-3 py-1.5 text-xs text-gray-500 hover:underline">
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{n.content}</p>
      )}

      <div className="mt-2 flex items-center gap-2 flex-wrap">
        <Vinculo n={n} />
        {n.source === "voz" && (
          <span title="Ditada por voz" className="inline-flex items-center gap-1 text-[10px] text-gray-400">
            <MicIcon className="w-3 h-3" /> voz
          </span>
        )}
        <span className="text-[11px] text-gray-400">
          {new Date(n.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          {n.authorName ? ` · ${n.authorName}` : ""}
        </span>

        <div className="flex-1" />

        {confirmando ? (
          <span className="flex items-center gap-2 text-[11px]">
            <span className="text-red-600">Apagar?</span>
            <button onClick={() => apagar.mutate({ id: n.id })} className="font-semibold text-red-600 hover:underline">Sim</button>
            <button onClick={() => setConfirmando(false)} className="text-gray-400 hover:underline">Não</button>
          </span>
        ) : (
          <span className="flex items-center gap-0.5">
            <button
              onClick={() => atualizar.mutate({ id: n.id, pinned: !n.pinned })}
              title={n.pinned ? "Desafixar" : "Fixar no topo"}
              className={`p-1.5 rounded-md hover:bg-gray-100 ${n.pinned ? "text-[#F5A623]" : "text-gray-300 hover:text-gray-600"}`}
            >
              <svg viewBox="0 0 24 24" fill={n.pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                <path d="M12 17v5M9 3h6l-1 7 3 3H7l3-3-1-7z" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={() => setEditando(true)} title="Editar" className="p-1.5 rounded-md text-gray-300 hover:text-gray-600 hover:bg-gray-100">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={() => setConfirmando(true)} title="Apagar" className="p-1.5 rounded-md text-gray-300 hover:text-red-600 hover:bg-red-50">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

export default function AnotacoesPage() {
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [destaque, setDestaque] = useState<string | null>(null);

  // Vindo da busca geral: ?nota=<id> destaca a anotação; ?q= preenche a busca
  const params = useSearchParams();
  const qDaUrl = params.get("q");
  const notaDaUrl = params.get("nota");
  useEffect(() => {
    if (qDaUrl) { setBusca(qDaUrl); setBuscaAplicada(qDaUrl); }
  }, [qDaUrl]);
  useEffect(() => {
    if (notaDaUrl) { setDestaque(notaDaUrl); setFiltro("todos"); setBusca(""); }
  }, [notaDaUrl]);

  // Espera o usuário parar de digitar antes de consultar o banco
  useEffect(() => {
    const t = setTimeout(() => setBuscaAplicada(busca.trim()), 250);
    return () => clearTimeout(t);
  }, [busca]);

  const { data: notas, isLoading } = trpc.anotacoes.list.useQuery({
    q: buscaAplicada || undefined,
    vinculo: filtro,
    limit: 300,
  });

  useEffect(() => {
    if (!destaque || !notas) return;
    document.getElementById(`nota-${destaque}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [destaque, notas]);

  // Fixadas primeiro; o resto agrupado por dia
  const grupos = useMemo(() => {
    const fixadas = (notas ?? []).filter((n: any) => n.pinned);
    const mapa = new Map<string, any[]>();
    for (const n of (notas ?? []).filter((n: any) => !n.pinned)) {
      const dia = diaDe(new Date(n.createdAt));
      if (!mapa.has(dia)) mapa.set(dia, []);
      mapa.get(dia)!.push(n);
    }
    return { fixadas, dias: Array.from(mapa.entries()) };
  }, [notas]);

  return (
    <div className="max-w-3xl">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 uppercase tracking-wide">Anotações</h1>
        <p className="text-gray-400 text-sm mt-0.5">Escreva ou fale. Lançamentos de custo falados viram registro na Frota.</p>
      </div>

      <CapturaVoz />

      {/* Filtros */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
               className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar nas anotações..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(FILTRO_LABEL) as Filtro[]).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={
                "px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition " +
                (filtro === f ? "bg-[#1A1A1A] text-white border-[#1A1A1A]" : "bg-white text-gray-500 border-gray-200 hover:border-gray-300")
              }
            >
              {FILTRO_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-5">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-20 rounded-xl border border-gray-200 bg-white animate-pulse" />)}
          </div>
        ) : !notas || notas.length === 0 ? (
          <div className="py-14 text-center text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-200">
            {buscaAplicada || filtro !== "todos" ? "Nenhuma anotação com esses filtros." : "Nenhuma anotação ainda. Escreva ou fale na caixa acima."}
          </div>
        ) : (
          <>
            {grupos.fixadas.length > 0 && (
              <section>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#F5A623] mb-2">Fixadas</h2>
                <div className="space-y-2">
                  {grupos.fixadas.map((n: any) => <CartaoNota key={n.id} n={n} destacada={destaque === n.id} />)}
                </div>
              </section>
            )}
            {grupos.dias.map(([dia, lista]) => (
              <section key={dia}>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-2 capitalize">{dia}</h2>
                <div className="space-y-2">
                  {lista.map((n: any) => <CartaoNota key={n.id} n={n} destacada={destaque === n.id} />)}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
