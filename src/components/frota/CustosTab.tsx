"use client";

/**
 * Custos da frota: lançamento rápido, filtro por máquina/mês/categoria e
 * total gasto no período.
 *
 * Lê da mesma tabela das manutenções, filtrando por categoria e por ter
 * valor — ver a nota em src/lib/frotaCategorias.ts.
 */

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { CustoModal } from "./CustoModal";
import {
  CATEGORIAS,
  CATEGORIA_LABEL,
  CATEGORIA_COR,
  brl,
  mesAtual,
  mesPorExtenso,
  ultimosMeses,
} from "@/lib/frotaCategorias";
import type { MaintenanceCategory } from "@prisma/client";

export function CustosTab() {
  const [lancando, setLancando] = useState(false);
  const [machineId, setMachineId] = useState<string>("");
  const [month, setMonth] = useState<string>(mesAtual());
  const [category, setCategory] = useState<MaintenanceCategory | "">("");

  const { data: machines } = trpc.frota.listMachines.useQuery({ includeInactive: true });
  const { data, isLoading } = trpc.frota.listCustos.useQuery({
    machineId: machineId || undefined,
    month: month || undefined,
    category: category || undefined,
    somenteComCusto: true,
  });

  const selectCls =
    "px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]";

  return (
    <div>
      {/* Filtros + ação */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={machineId} onChange={(e) => setMachineId(e.target.value)} className={selectCls}>
          <option value="">Todas as máquinas</option>
          {(machines ?? []).map((m: any) => (
            <option key={m.id} value={m.id}>
              {[m.plateOrCode, m.name].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>

        <select value={month} onChange={(e) => setMonth(e.target.value)} className={selectCls}>
          <option value="">Todos os meses</option>
          {ultimosMeses(18).map((m) => (
            <option key={m} value={m}>
              {mesPorExtenso(m)}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as MaintenanceCategory | "")}
          className={selectCls}
        >
          <option value="">Todas as categorias</option>
          {CATEGORIAS.map((c) => (
            <option key={c} value={c}>
              {CATEGORIA_LABEL[c]}
            </option>
          ))}
        </select>

        <div className="flex-1" />

        <button
          onClick={() => setLancando(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-[#F5A623] text-white text-sm font-semibold rounded-lg hover:bg-[#F7BB52] transition whitespace-nowrap"
        >
          + Lançar Custo
        </button>
      </div>

      {/* Total do período filtrado */}
      <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 mb-4">
        <div className="text-xs text-gray-500">
          {data?.quantidade ?? 0} lançamento(s)
          {month ? ` em ${mesPorExtenso(month)}` : " no total"}
        </div>
        <div className="text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Total gasto</div>
          <div className="text-xl font-extrabold text-gray-900">{brl(data?.total ?? 0)}</div>
        </div>
      </div>

      {isLoading ? (
        <p className="py-12 text-center text-sm text-gray-400">Carregando...</p>
      ) : !data || data.itens.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-200">
          Nenhum custo lançado com esses filtros. Use "+ Lançar Custo" para registrar um gasto.
        </div>
      ) : (
        <div className="space-y-2">
          {data.itens.map((i: any) => (
            <div
              key={i.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 hover:border-gray-300 transition"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${CATEGORIA_COR[i.category as MaintenanceCategory]}`}
                  >
                    {CATEGORIA_LABEL[i.category as MaintenanceCategory]}
                  </span>
                  <span className="text-sm font-semibold text-gray-900 truncate">
                    {[i.machine.plateOrCode, i.machine.name].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <p className="text-sm text-gray-600 mt-1 truncate">{i.description}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {new Date(i.date).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                  {i.obra ? ` · ${i.obra}` : ""}
                  {i.hourMeter != null ? ` · ${i.hourMeter} h` : ""}
                </p>
              </div>
              <div className="text-sm font-bold text-gray-900 shrink-0">{brl(Number(i.cost ?? 0))}</div>
            </div>
          ))}
        </div>
      )}

      {lancando && <CustoModal onClose={() => setLancando(false)} />}
    </div>
  );
}
