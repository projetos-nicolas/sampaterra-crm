"use client";

/**
 * Linha do tempo da frota: uma linha por máquina, os dias do mês na
 * horizontal. Locação = barra preta com borda amarela; manutenção que
 * imobiliza = barra listrada âmbar. ◀ ▶ indicam que continua em outro mês.
 * Duas locações sobrepostas na mesma máquina ficam em faixas separadas
 * (e com contorno de alerta), em vez de uma esconder a outra.
 */

import { useMemo } from "react";
import { getPublicUrl, STORAGE_BUCKETS } from "@/lib/supabase";

type Item = {
  id: string;
  tipo: "locacao" | "manutencao";
  ini: number;       // índice do dia (0-based) dentro do mês
  fim: number;
  antes: boolean;    // começou em mês anterior
  depois: boolean;   // termina em mês seguinte
  rotulo: string;
  dica: string;
  conflito: boolean;
  bruto: any;
};

const ALTURA_FAIXA = 30;
const LISTRAS = "repeating-linear-gradient(135deg,#f59e0b 0 7px,#fbbf24 7px 14px)";
const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

function diaLocal(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function fmt(d: Date) {
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function LinhaDoTempo({
  inicioMes,
  rentals,
  machines,
  manutencoes,
  soComMovimento,
  onLocacao,
  onMaquina,
}: {
  inicioMes: Date;
  rentals: any[];
  machines: any[];
  manutencoes: any[];
  soComMovimento: boolean;
  onLocacao: (r: any) => void;
  onMaquina: (id: string) => void;
}) {
  const ano = inicioMes.getFullYear();
  const mes = inicioMes.getMonth();
  const nDias = new Date(ano, mes + 1, 0).getDate();
  const hoje = new Date();
  const hojeIdx = hoje.getFullYear() === ano && hoje.getMonth() === mes ? hoje.getDate() - 1 : -1;

  const dias = useMemo(
    () => Array.from({ length: nDias }, (_, i) => {
      const dow = new Date(ano, mes, i + 1).getDay();
      return { n: i + 1, letra: SEMANA[dow], fds: dow === 0 || dow === 6 };
    }),
    [ano, mes, nDias]
  );

  // Converte um período em índices do mês (cortando nas bordas)
  function recorte(inicio: Date, fim: Date | null) {
    const primeiro = new Date(ano, mes, 1);
    const ultimo = new Date(ano, mes, nDias);
    const a = diaLocal(inicio);
    const b = fim ? diaLocal(fim) : ultimo;
    if (b < primeiro || a > ultimo) return null;
    return {
      ini: a < primeiro ? 0 : a.getDate() - 1,
      fim: b > ultimo ? nDias - 1 : b.getDate() - 1,
      antes: a < primeiro,
      depois: fim ? b > ultimo : true,
    };
  }

  const linhas = useMemo(() => {
    const porMaquina = new Map<string, Item[]>();
    const add = (id: string, it: Item) => {
      if (!porMaquina.has(id)) porMaquina.set(id, []);
      porMaquina.get(id)!.push(it);
    };

    for (const r of rentals) {
      const c = recorte(new Date(r.startDate), new Date(r.endDate));
      if (!c) continue;
      const cliente = r.client ? r.client.company || r.client.name : "";
      add(r.machineId, {
        id: r.id, tipo: "locacao", ...c,
        rotulo: [r.title, r.location].filter(Boolean).join(" · "),
        dica: `${r.title}${cliente ? ` — ${cliente}` : ""}\n${fmt(new Date(r.startDate))} até ${fmt(new Date(r.endDate))}${r.location ? `\n📍 ${r.location}` : ""}`,
        conflito: (r.conflitaCom?.length ?? 0) > 0,
        bruto: r,
      });
    }
    for (const m of manutencoes) {
      const c = recorte(new Date(m.date), m.endDate ? new Date(m.endDate) : null);
      if (!c) continue;
      add(m.machineId, {
        id: m.id, tipo: "manutencao", ...c,
        rotulo: m.description || "Manutenção",
        dica: `Manutenção: ${m.description || ""}\n${fmt(new Date(m.date))} até ${m.endDate ? fmt(new Date(m.endDate)) : "sem previsão"}`,
        conflito: false,
        bruto: m,
      });
    }

    return machines
      .filter((m) => porMaquina.has(m.id) || (!soComMovimento && m.active !== false))
      .map((m) => {
        const itens = (porMaquina.get(m.id) ?? []).sort((a, b) => a.ini - b.ini || b.fim - a.fim);
        // Faixas: cada item vai para a primeira faixa livre
        const fimDaFaixa: number[] = [];
        const comFaixa = itens.map((it) => {
          let f = fimDaFaixa.findIndex((fim) => fim < it.ini);
          if (f === -1) { f = fimDaFaixa.length; fimDaFaixa.push(it.fim); } else fimDaFaixa[f] = it.fim;
          return { ...it, faixa: f };
        });
        const diasLocados = new Set<number>();
        comFaixa.filter((i) => i.tipo === "locacao").forEach((i) => {
          for (let d = i.ini; d <= i.fim; d++) diasLocados.add(d);
        });
        return { m, itens: comFaixa, faixas: Math.max(1, fimDaFaixa.length), diasLocados: diasLocados.size };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rentals, manutencoes, machines, soComMovimento, ano, mes, nDias]);

  const colunas = { gridTemplateColumns: `repeat(${nDias}, minmax(0, 1fr))` };

  if (linhas.length === 0) {
    return (
      <div className="py-12 text-center text-gray-400 text-sm bg-white rounded-xl border border-gray-200">
        Nenhuma locação ou manutenção neste mês.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-x-auto">
      <div className="min-w-[860px]">
        {/* Cabeçalho dos dias */}
        <div className="flex border-b border-gray-200 bg-[#1A1A1A] sticky top-0 z-10">
          <div className="w-[190px] shrink-0 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white/60 sticky left-0 bg-[#1A1A1A] z-10">
            Máquina
          </div>
          <div className="flex-1 grid" style={colunas}>
            {dias.map((d, i) => (
              <div
                key={d.n}
                className={`text-center py-1.5 leading-none ${i === hojeIdx ? "bg-[#F5A623] text-[#1A1A1A]" : d.fds ? "text-white/35" : "text-white/80"}`}
              >
                <div className="text-[9px] font-semibold">{d.letra}</div>
                <div className="text-[11px] font-extrabold mt-0.5">{d.n}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Linhas */}
        {linhas.map(({ m, itens, faixas, diasLocados }) => (
          <div key={m.id} className="flex border-b border-gray-100 last:border-0 group">
            <button
              onClick={() => onMaquina(m.id)}
              className="w-[190px] shrink-0 flex items-center gap-2.5 px-3 py-2 text-left sticky left-0 bg-white group-hover:bg-gray-50 z-[5] border-r border-gray-100 transition"
            >
              <span className="w-10 h-10 rounded-lg bg-gray-100 overflow-hidden shrink-0 flex items-center justify-center">
                {m.photoPath ? (
                  <img src={getPublicUrl(STORAGE_BUCKETS.FROTA, m.photoPath)} alt="" className="w-full h-full object-cover" />
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="#a8a29e" strokeWidth="1.5" className="w-5 h-5">
                    <rect x="1" y="7" width="13" height="9" rx="1" /><path d="M14 10h4l3 3v3h-7z" />
                  </svg>
                )}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[13px] font-extrabold text-gray-900 truncate">{m.name}</span>
                <span className="block text-[10.5px] text-gray-400 truncate">
                  {[m.brand, m.model].filter(Boolean).join(" ") || m.category || ""}
                </span>
                {diasLocados > 0 && (
                  <span className="block text-[10px] font-bold text-[#B7791F] mt-0.5">{diasLocados} dia(s) locada</span>
                )}
              </span>
            </button>

            <div className="flex-1 relative" style={{ minHeight: Math.max(56, faixas * ALTURA_FAIXA + 16) }}>
              {/* Fundo: fins de semana e hoje */}
              <div className="absolute inset-0 grid" style={colunas}>
                {dias.map((d, i) => (
                  <div
                    key={d.n}
                    className={`border-r border-gray-50 ${i === hojeIdx ? "bg-[#F5A623]/15" : d.fds ? "bg-gray-50" : ""}`}
                  />
                ))}
              </div>

              {/* Barras */}
              {itens.map((it) => {
                const left = (it.ini / nDias) * 100;
                const width = ((it.fim - it.ini + 1) / nDias) * 100;
                const top = 8 + it.faixa * ALTURA_FAIXA;
                const locacao = it.tipo === "locacao";
                return (
                  <button
                    key={it.tipo + it.id}
                    title={it.dica}
                    onClick={() => (locacao ? onLocacao(it.bruto) : onMaquina(m.id))}
                    style={{
                      left: `calc(${left}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                      top,
                      height: ALTURA_FAIXA - 6,
                      ...(locacao ? {} : { backgroundImage: LISTRAS }),
                    }}
                    className={`absolute flex items-center gap-1 px-1.5 text-[11px] font-bold overflow-hidden whitespace-nowrap shadow-sm hover:brightness-110 hover:shadow transition
                      ${locacao ? "bg-[#1A1A1A] text-white border-l-4 border-[#F5A623]" : "text-amber-950"}
                      ${it.antes ? "rounded-l-none" : "rounded-l-md"} ${it.depois ? "rounded-r-none" : "rounded-r-md"}
                      ${it.conflito ? "ring-2 ring-red-500" : ""}`}
                  >
                    {it.antes && <span className="opacity-70 text-[9px]">◀</span>}
                    {!locacao && <span>🔧</span>}
                    <span className="truncate flex-1 text-left">{it.rotulo}</span>
                    {it.depois && <span className="opacity-70 text-[9px]">▶</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
