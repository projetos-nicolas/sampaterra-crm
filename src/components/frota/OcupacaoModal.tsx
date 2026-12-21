"use client";

/**
 * Correção manual da ocupação de um mês.
 *
 * O percentual normal já sai das locações registradas. Esta tela só existe
 * para o que o calendário não conta: meio período, sábado, turno extra. Por
 * isso ela abre com o número calculado preenchido — o usuário ajusta em cima,
 * em vez de montar tudo do zero.
 */

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { mensagemErro } from "@/lib/erros";
import { ErroInline, toastOk } from "@/components/Toast";
import { mesPorExtenso, corDaOcupacao } from "@/lib/frotaCategorias";

const HORAS_POR_DIARIA = 8;

export function OcupacaoModal({
  machineId,
  machineNome,
  month,
  base,
  diariasCalculadas,
  atual,
  onClose,
}: {
  machineId: string;
  machineNome: string;
  month: string;
  /** Dias úteis do mês — 100% é trabalhar todos eles. */
  base: number;
  /** Diárias que as locações cobrem — a base que o usuário ajusta. */
  diariasCalculadas: number;
  /** Correção já gravada, se houver. */
  atual: { diarias: number; horas: number; obra: string | null; manual: boolean } | null;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [erro, setErro] = useState("");

  const [diarias, setDiarias] = useState(
    String(atual?.manual ? atual.diarias : diariasCalculadas)
  );
  const [horas, setHoras] = useState(String(atual?.manual ? atual.horas : 0));
  const [obra, setObra] = useState(atual?.obra ?? "");

  const nDiarias = parseFloat(diarias.replace(",", ".")) || 0;
  const nHoras = parseFloat(horas.replace(",", ".")) || 0;
  const total = nDiarias + nHoras / HORAS_POR_DIARIA;
  const percentual = Math.round((total / (base > 0 ? base : 1)) * 1000) / 10;

  const salvar = trpc.frota.salvarOcupacao.useMutation({
    onSuccess: () => {
      utils.frota.ocupacaoDoMes.invalidate();
      toastOk("Ocupação atualizada.");
      onClose();
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  const limpar = trpc.frota.limparOcupacao.useMutation({
    onSuccess: () => {
      utils.frota.ocupacaoDoMes.invalidate();
      toastOk("Mês voltou ao cálculo automático.");
      onClose();
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  const inputCls =
    "w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md my-8">
        <div className="flex items-start justify-between px-6 py-4 border-b border-gray-100">
          <div className="min-w-0">
            <h2 className="font-bold text-gray-900 text-lg truncate">Ocupação do mês</h2>
            <p className="text-xs text-gray-400 mt-0.5 truncate">
              {machineNome} · {mesPorExtenso(month)}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none shrink-0">
            ×
          </button>
        </div>

        <div className="px-6 py-4 space-y-4">
          <ErroInline mensagem={erro} />

          <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2.5 text-xs text-gray-500 leading-relaxed">
            Este mês tem <strong className="text-gray-800">{base} dias úteis</strong> — trabalhar
            todos eles é 100%. Pelas locações registradas, esta máquina trabalhou{" "}
            <strong className="text-gray-800">{diariasCalculadas} diária(s)</strong>. Ajuste abaixo
            se houve meio período, sábado ou turno extra.
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Diárias</label>
              <input inputMode="decimal" value={diarias} onChange={(e) => setDiarias(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">
                Horas avulsas
              </label>
              <input inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} className={inputCls} />
              <p className="text-[10px] text-gray-400 mt-1">8 h = 1 diária</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Cliente / Obra</label>
            <input value={obra} onChange={(e) => setObra(e.target.value)} placeholder="Opcional" className={inputCls} />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-gray-200 px-4 py-3">
            <div className="text-xs text-gray-500">
              <div className="font-semibold text-gray-700">{total.toFixed(2).replace(".", ",")} diárias</div>
              <div>sobre {base} dias úteis do mês</div>
            </div>
            <span className={`text-lg font-extrabold px-3 py-1 rounded-lg border ${corDaOcupacao(percentual)}`}>
              {percentual.toLocaleString("pt-BR")}%
            </span>
          </div>

          {percentual > 100 && (
            <p className="text-xs text-violet-600">
              Acima de 100% — a máquina trabalhou mais que os {base} dias úteis do mês (sábado,
              turno extra). É proposital, não há teto.
            </p>
          )}
        </div>

        <div className="flex gap-2 px-6 py-4 border-t border-gray-100">
          {atual?.manual && (
            <button
              onClick={() => limpar.mutate({ machineId, month })}
              disabled={limpar.isPending}
              title="Apaga a correção e volta a usar o cálculo das locações"
              className="px-3 py-2.5 border border-gray-200 text-gray-500 text-sm font-semibold rounded-lg hover:bg-gray-50 transition disabled:opacity-60"
            >
              Usar o cálculo
            </button>
          )}
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-lg hover:bg-gray-50 transition"
          >
            Cancelar
          </button>
          <button
            onClick={() => {
              setErro("");
              salvar.mutate({ machineId, month, diarias: nDiarias, horas: nHoras, obra: obra.trim() || null });
            }}
            disabled={salvar.isPending}
            className="flex-1 py-2.5 bg-[#F5A623] hover:bg-[#F7BB52] text-white text-sm font-semibold rounded-lg transition disabled:opacity-60"
          >
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
