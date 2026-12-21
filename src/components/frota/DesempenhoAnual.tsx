"use client";

/**
 * Desempenho de um ano: quanto cada máquina rodou, faturou e custou.
 *
 * Responde "esta máquina dá lucro e está sendo bem aproveitada?". A primeira
 * versão abria 14 tabelas de 12 meses de uma vez — ninguém conseguia usar.
 * Agora é uma lista compacta (foto, mini-gráfico do ano, números do ano) com
 * busca e ordenação; o detalhe mês a mês só abre ao clicar na máquina.
 *
 * Com `machineId` (dentro da tela da máquina) mostra só ela, já aberta.
 */

import { useMemo, useState } from "react";
import { trpc } from "@/trpc/client";
import { brl, corDaOcupacao } from "@/lib/frotaCategorias";
import { getPublicUrl, STORAGE_BUCKETS } from "@/lib/supabase";

const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type Ordem = "resultado" | "ocupacao" | "receita" | "custo" | "nome";
const ORDEM_LABEL: Record<Ordem, string> = {
  resultado: "Maior resultado",
  ocupacao: "Maior ocupação",
  receita: "Maior receita",
  custo: "Maior custo",
  nome: "Nome (A–Z)",
};

function anosDisponiveis(): number[] {
  const atual = new Date().getFullYear();
  return [atual, atual - 1, atual - 2, atual - 3];
}

function corDoResultado(v: number): string {
  if (v > 0) return "text-green-700";
  if (v < 0) return "text-red-600";
  return "text-gray-400";
}

function corDaBarra(p: number): string {
  if (p <= 0) return "bg-gray-200";
  if (p >= 100) return "bg-violet-500";
  if (p >= 70) return "bg-green-500";
  if (p >= 35) return "bg-amber-400";
  return "bg-red-300";
}

/** Normaliza para busca: sem acento, sem espaço, minúsculo. "EH 03" acha "EH03". */
function normalizar(t: string): string {
  return (t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s\-_.·]/g, "")
    .toLowerCase();
}

function temMovimento(m: any): boolean {
  return m.totais.diarias > 0 || m.totais.custo > 0 || m.totais.receita > 0;
}

/** Doze barrinhas, uma por mês, altura pela ocupação. */
function MiniAno({ meses }: { meses: any[] }) {
  return (
    <div className="flex items-end gap-[3px] h-8" aria-hidden>
      {meses.map((l: any, i: number) => {
        const altura = l.percentual <= 0 ? 2 : Math.max(4, (Math.min(l.percentual, 150) / 150) * 32);
        return (
          <div
            key={l.month}
            title={`${MES_CURTO[i]}: ${l.percentual.toLocaleString("pt-BR")}%`}
            className={`w-[7px] rounded-sm ${corDaBarra(l.percentual)}`}
            style={{ height: altura }}
          />
        );
      })}
    </div>
  );
}

function Foto({ path, nome, grande = false }: { path: string | null; nome: string; grande?: boolean }) {
  const tam = grande ? "w-16 h-16" : "w-12 h-12";
  return (
    <div className={`${tam} rounded-lg bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center shrink-0`}>
      {path ? (
        <img src={getPublicUrl(STORAGE_BUCKETS.FROTA, path)} alt={nome} className="w-full h-full object-cover" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" strokeWidth="1.5" className="w-6 h-6">
          <rect x="1" y="7" width="13" height="9" rx="1" /><path d="M14 10h4l3 3v3h-7z" />
        </svg>
      )}
    </div>
  );
}

/** A tabela mês a mês — só aparece com a máquina aberta. */
function DetalheMensal({ m }: { m: any }) {
  return (
    <div className="border-t border-gray-100">
      <div className="overflow-x-auto">
        <table className="w-full text-xs whitespace-nowrap">
          <thead>
            <tr className="text-gray-400 border-b border-gray-100 bg-gray-50/60">
              <th className="text-left font-semibold px-4 py-2">Mês</th>
              <th className="text-right font-semibold px-3 py-2">Diárias</th>
              <th className="text-left font-semibold px-3 py-2 w-44">Ocupação</th>
              <th className="text-right font-semibold px-3 py-2">Receita</th>
              <th className="text-right font-semibold px-3 py-2">Custo</th>
              <th className="text-right font-semibold px-4 py-2">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {m.meses.map((l: any, i: number) => {
              const vazio = l.diarias === 0 && l.custo === 0 && l.receita === 0;
              return (
                <tr key={l.month} className={"border-b border-gray-50 last:border-0 " + (vazio ? "text-gray-300" : "")}>
                  <td className="px-4 py-2 font-medium capitalize">
                    <span className={vazio ? "" : "text-gray-700"}>{MES_CURTO[i]}</span>
                    {l.manual && (
                      <span title="Ocupação corrigida à mão" className="ml-1.5 text-[9px] font-semibold text-violet-500">
                        ajustado
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <span className={vazio ? "" : "text-gray-700"}>{l.diarias.toLocaleString("pt-BR")}</span>
                    <span className="text-gray-300"> / {l.base}</span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="relative h-1.5 flex-1 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className={`absolute left-0 top-0 h-full rounded-full ${corDaBarra(l.percentual)}`}
                          style={{ width: `${Math.min(l.percentual, 150) / 1.5}%` }}
                        />
                        <span className="absolute top-0 h-full w-px bg-gray-300" style={{ left: "66.6%" }} />
                      </div>
                      <span className="tabular-nums w-12 text-right shrink-0">{l.percentual.toLocaleString("pt-BR")}%</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.receita > 0 ? brl(l.receita) : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.custo > 0 ? brl(l.custo) : "—"}</td>
                  <td className={`px-4 py-2 text-right font-semibold tabular-nums ${vazio ? "" : corDoResultado(l.resultado)}`}>
                    {l.resultado !== 0 ? brl(l.resultado) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {m.totais.custoPorDiaria != null && (
        <div className="px-4 py-2.5 border-t border-gray-100 bg-gray-50 text-[11px] text-gray-500">
          Custo por diária trabalhada: <strong className="text-gray-800">{brl(m.totais.custoPorDiaria)}</strong>
          {m.totais.receita > 0 && (
            <>
              {" · "}margem:{" "}
              <strong className={corDoResultado(m.totais.resultado)}>
                {(Math.round((m.totais.resultado / m.totais.receita) * 1000) / 10).toLocaleString("pt-BR")}%
              </strong>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Uma máquina na lista: cabeçalho clicável + detalhe opcional. */
function LinhaMaquina({ m, aberta, onToggle, fixa }: { m: any; aberta: boolean; onToggle: () => void; fixa?: boolean }) {
  const parada = !temMovimento(m);
  const sub = [m.placa, m.categoria].filter(Boolean).join(" · ");
  return (
    <div className={`rounded-xl border bg-white overflow-hidden transition ${aberta ? "border-gray-300 shadow-sm" : "border-gray-200 hover:border-gray-300"}`}>
      <button
        type="button"
        onClick={fixa ? undefined : onToggle}
        aria-expanded={aberta}
        className={`w-full text-left flex items-center gap-3 px-3 sm:px-4 py-3 ${fixa ? "cursor-default" : "cursor-pointer"} ${parada ? "opacity-60" : ""}`}
      >
        <Foto path={m.photoPath} nome={m.nome} />

        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900 text-sm truncate">{m.nome}</p>
          <p className="text-[11px] text-gray-400 truncate">
            {parada
              ? "Sem movimento no ano"
              : `${m.totais.diarias.toLocaleString("pt-BR")} diárias${m.totalLocacoes ? ` · ${m.totalLocacoes} locação(ões)` : ""}`}
            {sub ? ` · ${sub}` : ""}
          </p>
        </div>

        <div className="hidden md:block shrink-0">
          <MiniAno meses={m.meses} />
        </div>

        <span className={`shrink-0 text-[11px] font-extrabold px-2 py-0.5 rounded-full border ${corDaOcupacao(m.totais.ocupacaoMedia)}`}>
          {m.totais.ocupacaoMedia.toLocaleString("pt-BR")}%
        </span>

        <div className="hidden sm:grid grid-cols-3 gap-4 text-right shrink-0 w-[380px] whitespace-nowrap">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-gray-400">Receita</div>
            <div className="text-xs font-semibold text-gray-800 tabular-nums">{brl(m.totais.receita)}</div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-gray-400">Custo</div>
            <div className="text-xs font-semibold text-gray-800 tabular-nums">{brl(m.totais.custo)}</div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-gray-400">Resultado</div>
            <div className={`text-sm font-extrabold tabular-nums ${corDoResultado(m.totais.resultado)}`}>{brl(m.totais.resultado)}</div>
          </div>
        </div>

        {/* Celular: só o resultado */}
        <div className={`sm:hidden text-sm font-extrabold tabular-nums shrink-0 whitespace-nowrap ${corDoResultado(m.totais.resultado)}`}>
          {brl(m.totais.resultado)}
        </div>

        {!fixa && (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
               className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${aberta ? "rotate-180" : ""}`}>
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>

      {aberta && <DetalheMensal m={m} />}
    </div>
  );
}

export function DesempenhoAnual({ machineId }: { machineId?: string }) {
  const umaSo = !!machineId;
  const [year, setYear] = useState(new Date().getFullYear());
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("resultado");
  const [soComMovimento, setSoComMovimento] = useState(false);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());

  const { data, isLoading } = trpc.frota.desempenhoAnual.useQuery({ year, machineId });

  const lista = useMemo(() => {
    let l = [...(data ?? [])];
    const q = normalizar(busca);
    if (q) {
      l = l.filter((m: any) =>
        normalizar([m.nome, m.codigo, m.placa, m.categoria].filter(Boolean).join(" ")).includes(q)
      );
    }
    if (soComMovimento) l = l.filter(temMovimento);

    const chave: Record<Ordem, (m: any) => number | string> = {
      resultado: (m) => m.totais.resultado,
      ocupacao: (m) => m.totais.ocupacaoMedia,
      receita: (m) => m.totais.receita,
      custo: (m) => m.totais.custo,
      nome: (m) => m.nome,
    };
    l.sort((a: any, b: any) => {
      // Máquina parada vai para o fim em qualquer ordenação numérica
      if (ordem !== "nome" && temMovimento(a) !== temMovimento(b)) return temMovimento(a) ? -1 : 1;
      const va = chave[ordem](a), vb = chave[ordem](b);
      if (ordem === "nome") return String(va).localeCompare(String(vb), "pt-BR", { numeric: true });
      return (vb as number) - (va as number);
    });
    return l;
  }, [data, busca, ordem, soComMovimento]);

  const resumo = useMemo(() => {
    const todas = data ?? [];
    const soma = (f: (m: any) => number) => todas.reduce((t: number, m: any) => t + f(m), 0);
    const diarias = soma((m) => m.totais.diarias);
    const base = soma((m) => m.totais.diasUteisDoAno);
    return {
      receita: soma((m) => m.totais.receita),
      custo: soma((m) => m.totais.custo),
      resultado: soma((m) => m.totais.resultado),
      ocupacao: base > 0 ? Math.round((diarias / base) * 1000) / 10 : 0,
      ativas: todas.filter(temMovimento).length,
      total: todas.length,
      semPreco: soma((m) => m.locacoesSemPreco),
    };
  }, [data]);

  const alternar = (id: string) =>
    setAbertas((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const selectCls =
    "px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]";

  return (
    <div>
      {/* Barra de ferramentas */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={selectCls} aria-label="Ano">
          {anosDisponiveis().map((a) => <option key={a} value={a}>{a}</option>)}
        </select>

        {!umaSo && (
          <>
            <div className="relative flex-1 min-w-[180px]">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                   className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar máquina, código, modelo..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
              />
            </div>
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className={selectCls} aria-label="Ordenar">
              {(Object.keys(ORDEM_LABEL) as Ordem[]).map((o) => <option key={o} value={o}>{ORDEM_LABEL[o]}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-xs text-gray-500 select-none cursor-pointer px-1">
              <input type="checkbox" checked={soComMovimento} onChange={(e) => setSoComMovimento(e.target.checked)} className="accent-[#1A1A1A]" />
              Só com movimento
            </label>
            {abertas.size > 0 && (
              <button onClick={() => setAbertas(new Set())} className="text-xs text-gray-400 hover:text-gray-700 underline px-1">
                Fechar todas
              </button>
            )}
          </>
        )}
      </div>

      {/* Resumo da frota no ano */}
      {!umaSo && data && data.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Receita {year}</div>
            <div className="text-lg font-extrabold text-gray-900 tabular-nums">{brl(resumo.receita)}</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Custo {year}</div>
            <div className="text-lg font-extrabold text-gray-900 tabular-nums">{brl(resumo.custo)}</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Resultado {year}</div>
            <div className={`text-lg font-extrabold tabular-nums ${corDoResultado(resumo.resultado)}`}>{brl(resumo.resultado)}</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Ocupação média</div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-extrabold text-gray-900 tabular-nums">{resumo.ocupacao.toLocaleString("pt-BR")}%</span>
              <span className="text-[11px] text-gray-400">{resumo.ativas} de {resumo.total} rodaram</span>
            </div>
          </div>
        </div>
      )}

      {resumo.semPreco > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 mt-0.5 shrink-0">
            <circle cx="12" cy="12" r="9" /><path d="M12 8v4.5M12 16h.01" strokeLinecap="round" />
          </svg>
          <span className="leading-snug">
            {resumo.semPreco} locação(ões) de {year} estão sem o valor da diária, então a receita e o resultado estão
            incompletos. Abra a locação na aba Locação e informe a diária.
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: umaSo ? 1 : 5 }).map((_, i) => (
            <div key={i} className="h-[68px] rounded-xl border border-gray-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : !data || data.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-200">
          Nenhuma máquina para mostrar.
        </div>
      ) : lista.length === 0 ? (
        <div className="py-12 text-center text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-200">
          Nenhuma máquina encontrada{busca ? ` para "${busca}"` : ""}.
        </div>
      ) : (
        <div className="space-y-2">
          {lista.map((m: any) => (
            <LinhaMaquina
              key={m.machineId}
              m={m}
              fixa={umaSo}
              aberta={umaSo || abertas.has(m.machineId)}
              onToggle={() => alternar(m.machineId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
