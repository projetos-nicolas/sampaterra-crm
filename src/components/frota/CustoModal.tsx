"use client";

/**
 * Lançamento rápido de um gasto da máquina.
 *
 * Feito para ser preenchido em campo, no celular, em poucos segundos: só
 * máquina, categoria, data e valor são obrigatórios. O lançamento vai para a
 * mesma lista das manutenções (separado por categoria) e, tendo valor,
 * também entra no caixa do escritório.
 */

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { mensagemErro } from "@/lib/erros";
import { ErroInline, toastOk } from "@/components/Toast";
import { CATEGORIAS, CATEGORIA_LABEL } from "@/lib/frotaCategorias";
import type { MaintenanceCategory } from "@prisma/client";

function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function CustoModal({
  machineId: machineIdFixa,
  onClose,
  onSuccess,
}: {
  /** Quando vem da tela de uma máquina, o select já vem travado nela. */
  machineId?: string;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const utils = trpc.useUtils();
  const { data: machines } = trpc.frota.listMachines.useQuery({ includeInactive: false });

  const [erro, setErro] = useState("");
  const [machineId, setMachineId] = useState(machineIdFixa ?? "");
  const [category, setCategory] = useState<MaintenanceCategory>("manutencao");
  const [data, setData] = useState(hojeISO());
  const [valor, setValor] = useState("");
  const [obra, setObra] = useState("");
  const [descricao, setDescricao] = useState("");
  const [horimetro, setHorimetro] = useState("");

  const lancar = trpc.frota.lancarCusto.useMutation({
    onSuccess: () => {
      utils.frota.listCustos.invalidate();
      utils.frota.listMachines.invalidate();
      utils.frota.getMachine.invalidate();
      toastOk("Custo lançado.");
      onSuccess?.();
      onClose();
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  function salvar() {
    setErro("");
    if (!machineId) return setErro("Escolha a máquina.");
    const v = parseFloat(valor.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(v) || v < 0) return setErro("Informe um valor válido.");

    lancar.mutate({
      machineId,
      category,
      // Meio-dia evita o lançamento cair no dia anterior por fuso.
      date: new Date(`${data}T12:00:00`).toISOString(),
      cost: v,
      obra: obra.trim() || null,
      description: descricao.trim() || null,
      hourMeter: horimetro ? parseInt(horimetro, 10) : null,
    });
  }

  const inputCls =
    "w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-bold text-gray-900 text-lg">Lançar custo</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Entra no histórico da máquina e no caixa do escritório.
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">
            ×
          </button>
        </div>

        <div className="px-6 py-4 space-y-3">
          <ErroInline mensagem={erro} />

          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Máquina *</label>
            <select
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              disabled={!!machineIdFixa}
              className={inputCls + (machineIdFixa ? " opacity-60" : "")}
            >
              <option value="">Selecione...</option>
              {(machines ?? []).map((m: any) => (
                <option key={m.id} value={m.id}>
                  {[m.plateOrCode, m.name].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1.5">Categoria *</label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIAS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={
                    "px-2.5 py-1.5 rounded-lg text-xs font-medium border transition " +
                    (category === c
                      ? "bg-[#1A1A1A] text-white border-[#1A1A1A]"
                      : "bg-white text-gray-600 border-gray-200 hover:border-gray-300")
                  }
                >
                  {CATEGORIA_LABEL[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Data *</label>
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Valor (R$) *</label>
              <input
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="0,00"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Cliente / Obra</label>
              <input
                value={obra}
                onChange={(e) => setObra(e.target.value)}
                placeholder="Onde a máquina estava"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Horímetro</label>
              <input
                inputMode="numeric"
                value={horimetro}
                onChange={(e) => setHorimetro(e.target.value.replace(/\D/g, ""))}
                placeholder="horas"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Descrição</label>
            <textarea
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={2}
              placeholder={`Opcional — sem isto fica "${CATEGORIA_LABEL[category]}"`}
              className={inputCls + " resize-none"}
            />
          </div>
        </div>

        <div className="flex gap-2 px-6 py-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-lg hover:bg-gray-50 transition"
          >
            Cancelar
          </button>
          <button
            onClick={salvar}
            disabled={lancar.isPending}
            className="flex-1 py-2.5 bg-[#F5A623] hover:bg-[#F7BB52] text-white text-sm font-semibold rounded-lg transition disabled:opacity-60"
          >
            {lancar.isPending ? "Salvando..." : "Lançar custo"}
          </button>
        </div>
      </div>
    </div>
  );
}
