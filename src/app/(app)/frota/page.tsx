"use client";

import { useEffect, useState, useTransition } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { trpc } from "@/trpc/client";
import { getPublicUrl, STORAGE_BUCKETS } from "@/lib/supabase";
import { MachineModal, STATUS_LABEL } from "@/components/frota/MachineModal";
import { MachineDetail } from "@/components/frota/MachineDetail";
import { LocacaoCalendar } from "@/components/frota/LocacaoCalendar";
import { OperadoresTab } from "@/components/frota/OperadoresTab";
import { CustosTab } from "@/components/frota/CustosTab";
import { DesempenhoAnual } from "@/components/frota/DesempenhoAnual";
import { ResumoFrota } from "@/components/frota/ResumoFrota";
import { CustoModal } from "@/components/frota/CustoModal";
import { OcupacaoModal } from "@/components/frota/OcupacaoModal";
import {
  corDaOcupacao,
  linkDoMapa,
  mesAtual,
  mesPorExtenso,
  ultimosMeses,
} from "@/lib/frotaCategorias";
import { mensagemErro } from "@/lib/erros";
import { toastErro } from "@/components/Toast";

const STATUS_COLOR: Record<string, string> = {
  disponivel: "bg-green-100 text-green-700",
  em_locacao: "bg-blue-100 text-blue-700",
  em_manutencao: "bg-amber-100 text-amber-700",
  inativa: "bg-gray-100 text-gray-500",
};

/** Ícone de pino, usado nas linhas de localização. */
function PinIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" strokeLinejoin="round" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

/**
 * Onde a máquina está, direto no card.
 *
 * Locada, o endereço vem da locação ativa e não se edita aqui — mudar isso
 * é mudar a locação. Parada, vira um campo editável no próprio card, para
 * não precisar abrir a tela de edição só para anotar "foi para a oficina".
 */
function LocalizacaoLinha({ machine, onSaved }: { machine: any; onSaved: () => void }) {
  const locacao = machine.rentals?.[0] ?? null;
  const daLocacao: string | null = locacao?.location ?? null;
  const endereco: string | null = daLocacao ?? machine.currentLocation ?? null;

  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(machine.currentLocation ?? "");

  const salvar = trpc.frota.updateMachine.useMutation({
    onSuccess: () => {
      setEditando(false);
      onSaved();
    },
    onError: (e) => toastErro(mensagemErro(e)),
  });

  if (editando) {
    return (
      <div className="mt-2 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") salvar.mutate({ id: machine.id, data: { currentLocation: texto.trim() || null } });
            if (e.key === "Escape") setEditando(false);
          }}
          placeholder="Pátio, oficina, endereço..."
          className="flex-1 min-w-0 px-2 py-1 rounded-md border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
        />
        <button
          onClick={() => salvar.mutate({ id: machine.id, data: { currentLocation: texto.trim() || null } })}
          disabled={salvar.isPending}
          className="text-[11px] font-semibold text-[#F5A623] hover:underline shrink-0 disabled:opacity-60"
        >
          {salvar.isPending ? "..." : "Salvar"}
        </button>
        <button onClick={() => setEditando(false)} className="text-[11px] text-gray-400 hover:underline shrink-0">
          Cancelar
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-1.5 text-xs" onClick={(e) => e.stopPropagation()}>
      <span className={endereco ? "text-gray-400" : "text-gray-300"}>
        <PinIcon />
      </span>

      {endereco ? (
        <span className="text-gray-600 truncate flex-1 min-w-0" title={endereco}>
          {endereco}
        </span>
      ) : (
        <button onClick={() => setEditando(true)} className="text-gray-400 hover:text-gray-600 italic flex-1 text-left">
          Onde está?
        </button>
      )}

      {endereco && (
        <a
          href={linkDoMapa(endereco)}
          target="_blank"
          rel="noopener noreferrer"
          title="Abrir no Google Maps"
          className="shrink-0 px-2 py-0.5 rounded-md border border-gray-200 text-[10px] font-semibold text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition"
        >
          Ver no mapa
        </a>
      )}

      {/* Só dá para editar o que é da máquina; endereço de locação vem da locação. */}
      {!daLocacao && endereco && (
        <button
          onClick={() => { setTexto(machine.currentLocation ?? ""); setEditando(true); }}
          title="Alterar onde a máquina está"
          className="shrink-0 text-gray-300 hover:text-gray-600"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

function ManutencaoTab({ abrirMaquina }: { abrirMaquina?: string | null }) {
  const { data: machines, refetch } = trpc.frota.listMachines.useQuery({ includeInactive: true });
  const [newMachine, setNewMachine] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  // Pedido de abrir uma máquina vindo da página (busca geral / anotação)
  useEffect(() => {
    if (abrirMaquina) setDetailId(abrirMaquina);
  }, [abrirMaquina]);
  const [lancandoCusto, setLancandoCusto] = useState<string | null>(null);
  const [month, setMonth] = useState(mesAtual());
  const [ocupacaoDe, setOcupacaoDe] = useState<any | null>(null);

  const { data: ocupacoes } = trpc.frota.ocupacaoDoMes.useQuery({ month });
  const porMaquina = new Map<string, any>((ocupacoes ?? []).map((o: any) => [o.machineId, o]));

  const utils = trpc.useUtils();
  // O status da máquina é derivado; o que se liga/desliga aqui é a máquina
  // estar ou não em operação. Invalida todas as telas que mostram frota.
  const setMachineActive = trpc.frota.setMachineActive.useMutation({
    onSuccess: () => {
      utils.frota.listMachines.invalidate();
      utils.frota.listRentals.invalidate();
      utils.frota.getMachine.invalidate();
      refetch();
    },
  });

  return (
    <div>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
        <div className="flex items-center gap-3 flex-wrap">
          <p className="text-gray-400 text-sm">{machines?.length ?? 0} máquina(s) cadastrada(s)</p>
          <label className="flex items-center gap-1.5 text-xs text-gray-400">
            Ocupação de
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2 py-1 rounded-lg border border-gray-200 bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
            >
              {ultimosMeses(18).map((m) => (
                <option key={m} value={m}>
                  {mesPorExtenso(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          onClick={() => setNewMachine(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-[#F5A623] text-white text-sm font-semibold rounded-lg hover:bg-[#F7BB52] transition whitespace-nowrap"
        >
          + Nova Máquina
        </button>
      </div>

      {!machines || machines.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-200">
          Nenhuma máquina cadastrada ainda. Clique em "Nova Máquina" para começar.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {machines.map((m: any) => {
            const ocupacao = porMaquina.get(m.id);
            const locacao = m.rentals?.[0] ?? null;
            // "EH03 · Sany 75" — o código vem de `name`, que é como a frota é
            // chamada em campo; `plateOrCode` guarda a placa e fica na linha de baixo.
            const modelo = [m.brand, m.model].map((x: string) => x?.trim()).filter(Boolean).join(" ");
            const identificacao = [m.name, modelo].filter(Boolean).join(" · ");
            const complemento = [m.plateOrCode, m.category].filter(Boolean).join(" · ");

            return (
              <div
                key={m.id}
                className="bg-white rounded-xl border border-gray-200 p-4 hover:border-gray-300 hover:shadow-sm transition"
              >
                <div className="flex items-start gap-3 cursor-pointer" onClick={() => setDetailId(m.id)}>
                  <div className="w-16 h-16 rounded-lg bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center shrink-0">
                    {m.photoPath ? (
                      <img src={getPublicUrl(STORAGE_BUCKETS.FROTA, m.photoPath)} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" strokeWidth="1.5" className="w-7 h-7">
                        <rect x="1" y="7" width="13" height="9" rx="1" /><path d="M14 10h4l3 3v3h-7z" />
                      </svg>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-gray-900 text-sm truncate">{identificacao || m.name}</p>
                      {ocupacao && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setOcupacaoDe({ machine: m, ocupacao }); }}
                          title={
                            ocupacao.manual
                              ? "Ocupação corrigida à mão — clique para ajustar"
                              : "Calculado pelas locações — clique para ajustar"
                          }
                          className={`shrink-0 text-[11px] font-extrabold px-2 py-0.5 rounded-full border transition hover:brightness-95 ${corDaOcupacao(ocupacao.percentual)}`}
                        >
                          {ocupacao.percentual.toLocaleString("pt-BR")}%
                          {ocupacao.manual && <span className="ml-0.5 opacity-60">·</span>}
                        </button>
                      )}
                    </div>
                    {complemento && <p className="text-xs text-gray-400 truncate">{complemento}</p>}
                    <span className={`inline-block mt-1.5 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${STATUS_COLOR[m.status]}`}>
                      {STATUS_LABEL[m.status] ?? m.status}
                    </span>
                  </div>
                </div>

                {/* Cliente/obra atual — da locação ativa */}
                {locacao && (
                  <p className="mt-2.5 text-xs text-gray-700 truncate" title={locacao.title}>
                    <span className="text-gray-400">Obra: </span>
                    <span className="font-medium">{locacao.title}</span>
                    {locacao.client && (
                      <span className="text-gray-400"> · {locacao.client.company || locacao.client.name}</span>
                    )}
                  </p>
                )}

                {/* Onde a máquina está + atalho para o mapa */}
                <LocalizacaoLinha machine={m} onSaved={() => { refetch(); utils.frota.listMachines.invalidate(); }} />

                {/* Banner de locação ativa */}
                {locacao && (
                  <div className="mt-3 -mx-1 px-3 py-2 bg-blue-50 border border-blue-100 rounded-lg">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                      <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Em Locação</span>
                    </div>
                    <p className="text-[10px] text-blue-400 mt-0.5">
                      até {new Date(locacao.endDate).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                )}

                {/* Banner de manutenção imobilizando a máquina agora */}
                {m.manutencaoAtiva && (
                  <div className="mt-3 -mx-1 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                      <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">Em Manutenção</span>
                    </div>
                    <p className="text-xs font-semibold text-amber-800 truncate">{m.manutencaoAtiva.description}</p>
                    <p className="text-[10px] text-amber-500 mt-0.5">
                      desde {new Date(m.manutencaoAtiva.date).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                      {m.manutencaoAtiva.endDate
                        ? ` · previsão ${new Date(m.manutencaoAtiva.endDate).toLocaleDateString("pt-BR", { timeZone: "UTC" })}`
                        : " · sem previsão de término"}
                    </p>
                  </div>
                )}

                {/* Operadores alocados na locação em curso */}
                {locacao?.operators?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {locacao.operators.map((ro: any) => (
                      <span
                        key={ro.id}
                        className={`text-[10px] px-2 py-0.5 rounded-full border truncate ${
                          ro.role === "ajudante"
                            ? "bg-purple-50 text-purple-600 border-purple-100"
                            : "bg-gray-50 text-gray-600 border-gray-200"
                        }`}
                      >
                        {ro.operator.name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Rodapé: última manutenção + ações rápidas */}
                <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                  <div className="text-xs text-gray-500 min-w-0 truncate">
                    {m.ultimaManutencao ? (
                      <span className="text-gray-400">
                        Últ. manutenção: {new Date(m.ultimaManutencao.date).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                      </span>
                    ) : (
                      <span className="text-gray-400">Sem manutenção registrada</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={(e) => { e.stopPropagation(); setLancandoCusto(m.id); }}
                      title="Lançar um gasto desta máquina"
                      className="text-[10px] font-bold px-2.5 py-1 rounded-full border border-gray-300 text-gray-600 bg-white hover:bg-gray-50 transition"
                    >
                      + Custo
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMachineActive.mutate({ id: m.id, active: !m.active });
                      }}
                      disabled={setMachineActive.isPending}
                      title={
                        m.active
                          ? "Tirar de operação (vendida, sucateada, parada por tempo indeterminado)"
                          : "Devolver à operação"
                      }
                      className={`flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border transition disabled:opacity-50 ${
                        m.active
                          ? "border-green-300 text-green-700 bg-green-50 hover:bg-green-100"
                          : "border-gray-300 text-gray-500 bg-gray-50 hover:bg-gray-100"
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${m.active ? "bg-green-500" : "bg-gray-400"}`} />
                      {m.active ? "Em operação" : "Fora de operação"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {newMachine && <MachineModal onClose={() => setNewMachine(false)} onSuccess={() => refetch()} />}
      {detailId && (
        <MachineDetail machineId={detailId} onClose={() => { setDetailId(null); refetch(); }} />
      )}
      {lancandoCusto && (
        <CustoModal machineId={lancandoCusto} onClose={() => setLancandoCusto(null)} onSuccess={() => refetch()} />
      )}
      {ocupacaoDe && (
        <OcupacaoModal
          machineId={ocupacaoDe.machine.id}
          machineNome={ocupacaoDe.machine.name}
          month={month}
          base={ocupacaoDe.ocupacao.base}
          diariasCalculadas={ocupacaoDe.ocupacao.diariasCalculadas}
          atual={{
            diarias: ocupacaoDe.ocupacao.totalDiarias,
            horas: 0,
            obra: ocupacaoDe.ocupacao.obra,
            manual: ocupacaoDe.ocupacao.manual,
          }}
          onClose={() => setOcupacaoDe(null)}
        />
      )}
    </div>
  );
}

export default function FrotaPage() {
  const [tab, setTab] = useState<"resumo" | "maquinas" | "locacao" | "custos" | "desempenho" | "operadores">("resumo");
  // A troca de aba monta uma tela inteira (cards, calendário, tabelas). Fora de
  // uma transição o React fazia isso tudo antes de pintar o clique, e o
  // navegador mediu 845 ms de tela travada. Na transição o destaque da aba
  // aparece na hora e o conteúdo vem em seguida.
  const [trocando, startTransition] = useTransition();

  // ?maquina=<id> (busca geral, anotação, Resumo): vai para a aba Máquinas e abre a
  // máquina. Lido a cada mudança do endereço, porque buscar outra máquina com
  // a Frota já aberta não recarrega a página.
  const maquinaDaUrl = useSearchParams().get("maquina");
  const roteador = useRouter();
  const [abrirMaquina, setAbrirMaquina] = useState<string | null>(null);
  useEffect(() => {
    if (!maquinaDaUrl) return;
    setTab("maquinas");
    setAbrirMaquina(maquinaDaUrl);
    roteador.replace("/frota");
  }, [maquinaDaUrl, roteador]);

  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4 sm:mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 uppercase tracking-wide">Frota</h1>
          <p className="text-gray-400 text-sm mt-0.5">Máquinas, manutenções, locações, custos, desempenho e operadores</p>
        </div>
      </div>

      <div className="flex gap-1 mb-6 border-b border-gray-200 overflow-x-auto">
        {[
          { id: "resumo", label: "Resumo" },
          { id: "maquinas", label: "Máquinas" },
          { id: "locacao", label: "Locação" },
          { id: "custos", label: "Custos" },
          { id: "desempenho", label: "Desempenho" },
          { id: "operadores", label: "Operadores" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => { setAbrirMaquina(null); startTransition(() => setTab(t.id as any)); }}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition whitespace-nowrap ${
              tab === t.id
                ? "border-[#1A1A1A] text-[#1A1A1A]"
                : "border-transparent text-gray-400 hover:text-gray-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={trocando ? "opacity-60 transition-opacity" : "transition-opacity"}>
      {tab === "resumo" && <ResumoFrota onNovaLocacao={() => startTransition(() => setTab("locacao"))} />}
      {tab === "maquinas" && <ManutencaoTab abrirMaquina={abrirMaquina} />}
      {tab === "locacao" && <LocacaoCalendar />}
      {tab === "custos" && <CustosTab />}
      {tab === "desempenho" && <DesempenhoAnual />}
      {tab === "operadores" && <OperadoresTab />}
      </div>
    </div>
  );
}
