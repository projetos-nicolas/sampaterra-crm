"use client";

/**
 * Resumo da Frota — a primeira coisa que aparece ao abrir a Frota.
 *
 * Responde de relance: o que está trabalhando agora e onde, o que está
 * parado no pátio, e o que pede ação (locação terminando sem próximo
 * cliente, máquina voltando da oficina, preventiva vencida, locação sem
 * diária). Tudo vem de `frota.resumo`, calculado do que já está registrado.
 */

import { useRouter } from "next/navigation";
import { trpc } from "@/trpc/client";
import { getPublicUrl, STORAGE_BUCKETS } from "@/lib/supabase";
import { brl, CATEGORIA_LABEL, mesPorExtenso } from "@/lib/frotaCategorias";
import type { MaintenanceCategory } from "@prisma/client";

function IconeMaquina({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#a8a29e" strokeWidth="1.5" className={className}>
      <rect x="1" y="7" width="13" height="9" rx="1" /><path d="M14 10h4l3 3v3h-7z" />
    </svg>
  );
}

const fmt = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }) : "—";

const COR_NIVEL = { urgente: "bg-red-500", aviso: "bg-amber-500", info: "bg-sky-500" } as const;

function Kpi({ rotulo, valor, cor, icone }: { rotulo: string; valor: string | number; cor: string; icone: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white px-4 py-4 flex items-center gap-3.5">
      <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-gray-50">{icone}</div>
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{rotulo}</div>
        <div className={`text-3xl font-extrabold leading-none mt-1 tabular-nums ${cor}`}>{valor}</div>
      </div>
    </div>
  );
}

export function ResumoFrota({ onNovaLocacao }: { onNovaLocacao?: () => void }) {
  const router = useRouter();
  const { data, isLoading } = trpc.frota.resumo.useQuery(undefined, { refetchOnWindowFocus: true });
  const abrir = (id: string) => router.push(`/frota?maquina=${id}`);

  if (isLoading || !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[84px] rounded-2xl bg-white border border-gray-200" />)}
        </div>
        <div className="h-64 rounded-2xl bg-white border border-gray-200" />
      </div>
    );
  }

  const { contagem, trabalhando, disponiveis, alertas, mes, custosPorCategoria } = data;
  const maiorCusto = Math.max(1, ...custosPorCategoria.map((c: any) => c.total));

  return (
    <div>
      {/* Números do momento */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Kpi rotulo="Locadas agora" valor={contagem.locadas} cor="text-blue-600"
          icone={<svg viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" className="w-5 h-5"><rect x="1" y="7" width="13" height="9" rx="1" /><path d="M14 10h4l3 3v3h-7z" /><circle cx="5" cy="18" r="1.6" /><circle cx="17" cy="18" r="1.6" /></svg>} />
        <Kpi rotulo="Disponíveis" valor={contagem.disponiveis} cor="text-green-600"
          icone={<svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" className="w-5 h-5"><path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" /></svg>} />
        <Kpi rotulo="Em manutenção" valor={contagem.manutencao} cor="text-amber-600"
          icone={<svg viewBox="0 0 24 24" fill="none" stroke="#d97706" strokeWidth="2" className="w-5 h-5"><path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" strokeLinejoin="round" /></svg>} />
        <Kpi rotulo={`Ocupação de ${mesPorExtenso(mes.month).split(" ")[0]}`} valor={`${mes.ocupacao.toLocaleString("pt-BR")}%`} cor="text-gray-900"
          icone={<span className="text-lg font-extrabold text-gray-400">%</span>} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          {/* Trabalhando agora */}
          <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-gray-900">Trabalhando agora</h2>
              {trabalhando.length > 0 && <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">clique para abrir</span>}
            </div>

            {trabalhando.length === 0 ? (
              <div className="py-10 text-center rounded-xl bg-gray-50 border border-dashed border-gray-200">
                <p className="text-sm text-gray-500">Nenhuma máquina locada ou em manutenção neste momento.</p>
                {onNovaLocacao && (
                  <button onClick={onNovaLocacao} className="mt-3 px-4 py-2 bg-[#F5A623] hover:bg-[#F7BB52] text-white text-sm font-semibold rounded-lg transition">
                    + Nova Locação
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-3">
                {trabalhando.map((t: any) => {
                  const locada = t.tipo === "locacao";
                  const cor = locada ? "bg-blue-600" : "bg-amber-500";
                  return (
                    <button
                      key={t.maquina.id + t.tipo}
                      onClick={() => abrir(t.maquina.id)}
                      className="text-left rounded-xl border border-gray-200 overflow-hidden bg-white hover:shadow-md hover:-translate-y-px transition"
                    >
                      <div className="relative h-32 bg-gray-100 flex items-center justify-center">
                        {t.maquina.photoPath ? (
                          <img src={getPublicUrl(STORAGE_BUCKETS.FROTA, t.maquina.photoPath)} alt={t.maquina.nome} className="absolute inset-0 w-full h-full object-cover" />
                        ) : (
                          <IconeMaquina className="w-12 h-12" />
                        )}
                        <span className={`absolute left-0 right-0 top-0 h-1 ${cor}`} />
                        <span className={`absolute left-2 bottom-2 text-[9px] font-extrabold uppercase tracking-wider text-white px-2 py-0.5 rounded-full ${cor}`}>
                          {locada ? "Locada" : "Manutenção"}
                        </span>
                      </div>
                      <div className="px-3 py-2.5">
                        <p className="font-bold text-sm text-gray-900 truncate">{t.maquina.nome}</p>
                        <p className="text-[11px] text-gray-500 truncate">
                          {t.titulo}{t.cliente && t.cliente !== t.titulo ? ` · ${t.cliente}` : ""}
                        </p>
                        <div className="flex items-center gap-1 mt-1.5 text-[11px] text-gray-600">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3 shrink-0 text-gray-400">
                            <path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" />
                          </svg>
                          <span className="truncate">{t.local || "—"}</span>
                          <span className="ml-auto shrink-0 text-gray-400">{t.fim ? `até ${fmt(t.fim)}` : "sem previsão"}</span>
                        </div>
                        {t.proxima && (
                          <p className="mt-1.5 text-[10px] text-gray-400 truncate">Depois: {t.proxima.titulo} ({fmt(t.proxima.inicio)})</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Disponíveis */}
          <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-gray-900">Disponíveis</h2>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{disponiveis.length} máquina(s)</span>
            </div>
            {disponiveis.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">Toda a frota está em uso.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {disponiveis.map((d: any) => (
                  <button
                    key={d.maquina.id}
                    onClick={() => abrir(d.maquina.id)}
                    title={d.ondeEsta ? `Onde está: ${d.ondeEsta}` : undefined}
                    className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white pl-1.5 pr-3 py-1.5 hover:border-gray-300 hover:shadow-sm transition"
                  >
                    <span className="w-8 h-8 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center shrink-0">
                      {d.maquina.photoPath
                        ? <img src={getPublicUrl(STORAGE_BUCKETS.FROTA, d.maquina.photoPath)} alt="" className="w-full h-full object-cover" />
                        : <IconeMaquina className="w-4 h-4" />}
                    </span>
                    <span className="text-left leading-tight">
                      <span className="block text-xs font-bold text-gray-900">{d.maquina.codigo}</span>
                      <span className="block text-[10px] text-gray-400 max-w-[140px] truncate">
                        {d.proxima ? `Próxima: ${fmt(d.proxima.inicio)}` : d.ondeEsta || d.maquina.nome.split(" · ")[1] || d.maquina.categoria || ""}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          {/* Atenção */}
          <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-gray-900 mb-2">Atenção</h2>
            {alertas.length === 0 ? (
              <p className="text-sm text-gray-400 py-3">Nada pendente por aqui.</p>
            ) : (
              <ul>
                {alertas.map((a: any, i: number) => (
                  <li key={i} className="flex gap-2.5 py-2.5 border-b border-gray-100 last:border-0 text-[13px] leading-snug text-gray-700">
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${COR_NIVEL[a.nivel as keyof typeof COR_NIVEL]}`} />
                    {a.machineId ? (
                      <button onClick={() => abrir(a.machineId)} className="text-left hover:underline">{a.texto}</button>
                    ) : (
                      <span>{a.texto}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Mês em números */}
          <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-gray-900 mb-3">{mesPorExtenso(mes.month)}</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                ["Diárias", mes.diarias.toLocaleString("pt-BR")],
                ["Ocupação", `${mes.ocupacao.toLocaleString("pt-BR")}%`],
                ["Receita", brl(mes.receita)],
                ["Custo", brl(mes.custo)],
              ].map(([r, v]) => (
                <div key={r} className="rounded-xl bg-gray-50 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{r}</div>
                  <div className="text-base font-extrabold text-gray-900 tabular-nums mt-0.5 whitespace-nowrap">{v}</div>
                </div>
              ))}
            </div>

            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-5 mb-2">Custos do ano por categoria</div>
            {custosPorCategoria.length === 0 ? (
              <p className="text-xs text-gray-400">Nenhum custo lançado este ano.</p>
            ) : (
              <div className="space-y-2">
                {custosPorCategoria.map((c: any) => (
                  <div key={c.category} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-20 shrink-0 text-gray-600 truncate">{CATEGORIA_LABEL[c.category as MaintenanceCategory]}</span>
                    <span className="flex-1 min-w-[40px] h-2 rounded-full bg-gray-100 overflow-hidden">
                      <span className="block h-full rounded-full bg-[#1A1A1A]" style={{ width: `${(c.total / maiorCusto) * 100}%` }} />
                    </span>
                    <span className="shrink-0 text-right font-bold text-gray-800 tabular-nums whitespace-nowrap">{brl(c.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
