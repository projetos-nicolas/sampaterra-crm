"use client";

/**
 * Desempenho de um ano: quanto a máquina rodou, faturou e custou.
 *
 * Serve para a pergunta "esta máquina está dando lucro e sendo bem
 * aproveitada?". Por isso mostra as três coisas lado a lado mês a mês, e não
 * em telas separadas: ocupação alta com resultado negativo é um problema
 * diferente de ocupação baixa.
 *
 * Quando há locação sem diária preenchida, a tela avisa em vez de exibir um
 * lucro que não corresponde à realidade.
 */

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { brl, corDaOcupacao } from "@/lib/frotaCategorias";

const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function anosDisponiveis(): number[] {
  const atual = new Date().getFullYear();
  return [atual, atual - 1, atual - 2, atual - 3];
}

function corDoResultado(v: number): string {
  if (v > 0) return "text-green-700";
  if (v < 0) return "text-red-600";
  return "text-gray-400";
}

/** Barra proporcional da ocupação do mês, com a faixa de 100% marcada. */
function BarraMes({ percentual }: { percentual: number }) {
  const largura = Math.min(percentual, 150) / 1.5; // 150% preenche a barra
  return (
    <div className="relative h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
      <div
        className={
          "absolute left-0 top-0 h-full rounded-full " +
          (percentual >= 100 ? "bg-violet-500" : percentual >= 70 ? "bg-green-500" : percentual >= 35 ? "bg-amber-400" : "bg-red-300")
        }
        style={{ width: `${largura}%` }}
      />
      {/* Marca dos 100% */}
      <span className="absolute top-0 h-full w-px bg-gray-300" style={{ left: "66.6%" }} />
    </div>
  );
}

export function DesempenhoAnual({ machineId }: { machineId?: string }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const { data, isLoading } = trpc.frota.desempenhoAnual.useQuery({ year, machineId });

  const semPreco = (data ?? []).reduce((t: number, m: any) => t + m.locacoesSemPreco, 0);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
        <label className="flex items-center gap-2 text-sm text-gray-500">
          Ano
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
          >
            {anosDisponiveis().map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </label>
      </div>

      {semPreco > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 mt-0.5 shrink-0">
            <circle cx="12" cy="12" r="9" /><path d="M12 8v4.5M12 16h.01" strokeLinecap="round" />
          </svg>
          <span className="leading-snug">
            {semPreco} locação(ões) deste ano estão sem o valor da diária preenchido, então a
            receita e o resultado abaixo estão incompletos. Abra a locação e informe a diária.
          </span>
        </div>
      )}

      {isLoading ? (
        <p className="py-12 text-center text-sm text-gray-400">Carregando...</p>
      ) : !data || data.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-200">
          Nenhuma máquina para mostrar.
        </div>
      ) : (
        <div className="space-y-5">
          {data.map((m: any) => (
            <div key={m.machineId} className="rounded-xl border border-gray-200 bg-white overflow-hidden">
              {/* Cabeçalho com os totais do ano */}
              <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 border-b border-gray-100 bg-gray-50">
                <div className="min-w-0">
                  <p className="font-bold text-gray-900 text-sm truncate">{m.nome}</p>
                  <p className="text-[11px] text-gray-400">
                    {m.totais.diarias.toLocaleString("pt-BR")} diárias em {m.totais.diasUteisDoAno} dias úteis
                    {m.totalLocacoes > 0 ? ` · ${m.totalLocacoes} locação(ões)` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-right">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Ocupação</div>
                    <div className={`text-sm font-extrabold px-2 py-0.5 rounded-md border inline-block ${corDaOcupacao(m.totais.ocupacaoMedia)}`}>
                      {m.totais.ocupacaoMedia.toLocaleString("pt-BR")}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Receita</div>
                    <div className="text-sm font-bold text-gray-800">{brl(m.totais.receita)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Custo</div>
                    <div className="text-sm font-bold text-gray-800">{brl(m.totais.custo)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Resultado</div>
                    <div className={`text-base font-extrabold ${corDoResultado(m.totais.resultado)}`}>
                      {brl(m.totais.resultado)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Mês a mês */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-gray-400 border-b border-gray-100">
                      <th className="text-left font-semibold px-4 py-2">Mês</th>
                      <th className="text-right font-semibold px-3 py-2">Diárias</th>
                      <th className="text-left font-semibold px-3 py-2 w-40">Ocupação</th>
                      <th className="text-right font-semibold px-3 py-2">Receita</th>
                      <th className="text-right font-semibold px-3 py-2">Custo</th>
                      <th className="text-right font-semibold px-4 py-2">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.meses.map((l: any, i: number) => {
                      const vazio = l.diarias === 0 && l.custo === 0;
                      return (
                        <tr
                          key={l.month}
                          className={"border-b border-gray-50 last:border-0 " + (vazio ? "opacity-40" : "")}
                        >
                          <td className="px-4 py-2 font-medium text-gray-700 capitalize">
                            {MES_CURTO[i]}
                            {l.manual && (
                              <span title="Ocupação corrigida à mão" className="ml-1 text-[9px] text-violet-500">
                                ajustado
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right text-gray-700 tabular-nums">
                            {l.diarias.toLocaleString("pt-BR")}
                            <span className="text-gray-300"> / {l.base}</span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <BarraMes percentual={l.percentual} />
                              <span className="tabular-nums text-gray-500 w-12 text-right shrink-0">
                                {l.percentual.toLocaleString("pt-BR")}%
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right text-gray-700 tabular-nums">
                            {l.receita > 0 ? brl(l.receita) : "—"}
                          </td>
                          <td className="px-3 py-2 text-right text-gray-700 tabular-nums">
                            {l.custo > 0 ? brl(l.custo) : "—"}
                          </td>
                          <td className={`px-4 py-2 text-right font-semibold tabular-nums ${corDoResultado(l.resultado)}`}>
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
                  Custo por diária trabalhada:{" "}
                  <strong className="text-gray-800">{brl(m.totais.custoPorDiaria)}</strong>
                  {m.totais.receita > 0 && (
                    <>
                      {" · "}margem:{" "}
                      <strong className={corDoResultado(m.totais.resultado)}>
                        {Math.round((m.totais.resultado / m.totais.receita) * 1000) / 10}%
                      </strong>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
