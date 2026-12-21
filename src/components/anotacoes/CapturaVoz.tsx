"use client";

/**
 * Caixa de captura: escreva ou fale.
 *
 * Fala → texto pelo ditado do navegador (sem custo). Enquanto o texto vai
 * entrando, o interpretador local (src/lib/comandoVoz.ts) tenta reconhecer
 * um lançamento de custo; se reconhecer, aparece um cartão já preenchido e
 * editável para confirmar. Nada é gravado sem o clique do usuário — o
 * interpretador é por regras e pode errar, então a confirmação é a rede de
 * segurança. O que não for lançamento é salvo como anotação.
 *
 * Usada na página Anotações e no botão de microfone do topo (`compacto`).
 */

import { useMemo, useRef, useState } from "react";
import { trpc } from "@/trpc/client";
import { useDitado } from "@/lib/useDitado";
import { interpretar, type ComandoCusto } from "@/lib/comandoVoz";
import { CATEGORIAS, CATEGORIA_LABEL, brl } from "@/lib/frotaCategorias";
import { mensagemErro } from "@/lib/erros";
import { toastOk, ErroInline } from "@/components/Toast";
import type { MaintenanceCategory } from "@prisma/client";

type TipoVinculo = "nenhum" | "cliente" | "lead" | "maquina" | "projeto";

export interface Vinculo {
  tipo: TipoVinculo;
  id: string;
}

export function MicIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0014 0M12 18v4M8 22h8" strokeLinecap="round" />
    </svg>
  );
}

export function CapturaVoz({
  compacto = false,
  vinculoInicial,
  onSaved,
}: {
  compacto?: boolean;
  vinculoInicial?: Vinculo;
  onSaved?: () => void;
}) {
  const utils = trpc.useUtils();
  const { data: opcoes } = trpc.anotacoes.opcoesVinculo.useQuery();

  const [texto, setTexto] = useState("");
  const [usouVoz, setUsouVoz] = useState(false);
  const [vinculo, setVinculo] = useState<Vinculo>(vinculoInicial ?? { tipo: "nenhum", id: "" });
  const [vinculoManual, setVinculoManual] = useState(!!vinculoInicial);
  const [erro, setErro] = useState("");
  // Ajustes feitos à mão no cartão de lançamento sobrepõem o que foi interpretado
  const [ajustes, setAjustes] = useState<Partial<ComandoCusto>>({});
  const [ignorarComando, setIgnorarComando] = useState(false);
  const caixaRef = useRef<HTMLTextAreaElement>(null);

  const ditado = useDitado({
    onFinal: (t) => {
      setUsouVoz(true);
      setTexto((atual) => (atual ? atual.replace(/\s*$/, " ") : "") + t);
    },
  });

  const maquinas: any[] = opcoes?.maquinas ?? [];
  const comando = useMemo(() => (texto.trim() ? interpretar(texto, maquinas) : null), [texto, maquinas]);
  const custo: ComandoCusto | null =
    comando?.tipo === "custo" && !ignorarComando ? { ...comando, ...ajustes } : null;

  // Máquina citada numa anotação vira sugestão de vínculo, sem atropelar a escolha do usuário
  const vinculoEfetivo: Vinculo =
    !vinculoManual && comando?.machineId && vinculo.tipo === "nenhum"
      ? { tipo: "maquina", id: comando.machineId }
      : vinculo;

  function limpar() {
    setTexto("");
    setUsouVoz(false);
    setAjustes({});
    setIgnorarComando(false);
    setErro("");
    if (!vinculoInicial) {
      setVinculo({ tipo: "nenhum", id: "" });
      setVinculoManual(false);
    }
  }

  const salvarNota = trpc.anotacoes.create.useMutation({
    onSuccess: () => {
      utils.anotacoes.list.invalidate();
      toastOk("Anotação salva.");
      limpar();
      onSaved?.();
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  const lancar = trpc.frota.lancarCusto.useMutation({
    onSuccess: () => {
      utils.frota.listCustos.invalidate();
      utils.frota.listMachines.invalidate();
      utils.frota.desempenhoAnual.invalidate();
      toastOk("Custo lançado.");
      limpar();
      onSaved?.();
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  function salvarComoNota() {
    if (!texto.trim()) return;
    if (ditado.ouvindo) ditado.parar();
    setErro("");
    const v = vinculoEfetivo;
    salvarNota.mutate({
      content: texto.trim(),
      source: usouVoz ? "voz" : "texto",
      clientId: v.tipo === "cliente" && v.id ? v.id : null,
      leadId: v.tipo === "lead" && v.id ? v.id : null,
      machineId: v.tipo === "maquina" && v.id ? v.id : null,
      projectId: v.tipo === "projeto" && v.id ? v.id : null,
    });
  }

  function confirmarCusto() {
    if (!custo) return;
    if (ditado.ouvindo) ditado.parar();
    setErro("");
    if (!custo.machineId) return setErro("Escolha a máquina do lançamento.");
    if (!custo.valor || custo.valor <= 0) return setErro("Informe o valor.");
    lancar.mutate({
      machineId: custo.machineId,
      category: custo.category,
      date: new Date(`${custo.data}T12:00:00`).toISOString(),
      cost: custo.valor,
      obra: custo.obra,
      description: custo.descricao,
    });
  }

  const rotuloMaquina = (m: any) =>
    [m.name, [m.brand, m.model].map((x: string) => x?.trim()).filter(Boolean).join(" ")].filter(Boolean).join(" · ");

  const opcoesDoTipo = (tipo: TipoVinculo): { id: string; label: string }[] => {
    if (!opcoes) return [];
    if (tipo === "cliente") return opcoes.clientes.map((c: any) => ({ id: c.id, label: c.company ? `${c.name} · ${c.company}` : c.name }));
    if (tipo === "lead") return opcoes.leads.map((l: any) => ({ id: l.id, label: l.title }));
    if (tipo === "maquina") return opcoes.maquinas.map((m: any) => ({ id: m.id, label: rotuloMaquina(m) }));
    if (tipo === "projeto") return opcoes.projetos.map((p: any) => ({ id: p.id, label: `${p.code} · ${p.name}` }));
    return [];
  };

  const nomeMaquina = (id: string) => {
    const m = maquinas.find((x: any) => x.id === id);
    return m ? rotuloMaquina(m) : "";
  };

  const inputCls =
    "w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]";
  const ocupado = salvarNota.isPending || lancar.isPending;

  return (
    <div className={compacto ? "" : "rounded-xl border border-gray-200 bg-white p-4"}>
      <ErroInline mensagem={erro || ditado.erro} />

      {/* Texto + microfone */}
      <div className={`relative rounded-xl border transition ${ditado.ouvindo ? "border-red-300 ring-2 ring-red-100" : "border-gray-200"}`}>
        <textarea
          ref={caixaRef}
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setIgnorarComando(false); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && texto.trim()) {
              e.preventDefault();
              if (custo) confirmarCusto();
              else salvarComoNota();
            }
          }}
          rows={compacto ? 3 : 4}
          placeholder={
            ditado.suportado
              ? 'Escreva, ou toque no microfone e fale. Ex.: "lança 350 de diesel na EH03, obra Brás"'
              : "Escreva sua anotação..."
          }
          className="w-full resize-none rounded-xl bg-transparent px-3.5 py-3 pr-16 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none"
        />

        {ditado.suportado && (
          <button
            type="button"
            onClick={ditado.ouvindo ? ditado.parar : ditado.iniciar}
            title={ditado.ouvindo ? "Parar de ouvir" : "Falar"}
            aria-pressed={ditado.ouvindo}
            className={
              "absolute right-2.5 top-2.5 w-11 h-11 rounded-full flex items-center justify-center transition shadow-sm " +
              (ditado.ouvindo ? "bg-red-500 text-white animate-pulse" : "bg-[#1A1A1A] text-white hover:bg-[#2C2C2C]")
            }
          >
            {ditado.ouvindo ? <span className="w-3.5 h-3.5 rounded-sm bg-white" /> : <MicIcon />}
          </button>
        )}

        {/* O que está sendo ouvido agora, antes de virar texto definitivo */}
        {ditado.ouvindo && (
          <div className="px-3.5 pb-2.5 -mt-1 text-xs text-red-500 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            {ditado.parcial ? <span className="italic text-gray-500">{ditado.parcial}</span> : "Ouvindo... fale normalmente"}
          </div>
        )}
      </div>

      {!ditado.suportado && (
        <p className="mt-1.5 text-[11px] text-gray-400">
          Este navegador não faz ditado. No computador use o Chrome ou o Edge; no celular, o microfone do teclado também funciona nesta caixa.
        </p>
      )}

      {/* Cartão de lançamento reconhecido */}
      {custo && (
        <div className="mt-3 rounded-xl border border-[#F5A623]/50 bg-[#F5A623]/5 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#1A1A1A]">Parece um lançamento de custo</p>
            <button onClick={() => setIgnorarComando(true)} className="text-[11px] text-gray-400 hover:text-gray-600 underline">
              Não é
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="col-span-2">
              <span className="block text-[10px] font-semibold text-gray-500 mb-0.5">Máquina</span>
              <select
                value={custo.machineId ?? ""}
                onChange={(e) => setAjustes((a) => ({ ...a, machineId: e.target.value || null }))}
                className={inputCls + (custo.machineId ? "" : " border-amber-400")}
              >
                <option value="">
                  {custo.candidatas.length ? `Qual delas? (${custo.candidatas.length} possíveis)` : "Escolha a máquina..."}
                </option>
                {(custo.candidatas.length ? custo.candidatas : maquinas.map((m: any) => m.id)).map((id: string) => (
                  <option key={id} value={id}>{nomeMaquina(id)}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="block text-[10px] font-semibold text-gray-500 mb-0.5">Valor (R$)</span>
              <input
                inputMode="decimal"
                value={custo.valor ?? ""}
                onChange={(e) => setAjustes((a) => ({ ...a, valor: parseFloat(e.target.value.replace(",", ".")) || null }))}
                className={inputCls}
              />
            </label>
            <label>
              <span className="block text-[10px] font-semibold text-gray-500 mb-0.5">Data</span>
              <input
                type="date"
                value={custo.data}
                onChange={(e) => setAjustes((a) => ({ ...a, data: e.target.value }))}
                className={inputCls}
              />
            </label>
            <label className="col-span-2 sm:col-span-4">
              <span className="block text-[10px] font-semibold text-gray-500 mb-0.5">Obra</span>
              <input
                value={custo.obra ?? ""}
                onChange={(e) => setAjustes((a) => ({ ...a, obra: e.target.value || null }))}
                placeholder="Opcional"
                className={inputCls}
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {CATEGORIAS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setAjustes((a) => ({ ...a, category: c as MaintenanceCategory }))}
                className={
                  "px-2 py-1 rounded-md text-[11px] font-medium border transition " +
                  (custo.category === c
                    ? "bg-[#1A1A1A] text-white border-[#1A1A1A]"
                    : "bg-white text-gray-600 border-gray-200 hover:border-gray-300")
                }
              >
                {CATEGORIA_LABEL[c]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button
              onClick={confirmarCusto}
              disabled={ocupado}
              className="px-4 py-2 bg-[#F5A623] hover:bg-[#F7BB52] text-white text-sm font-semibold rounded-lg transition disabled:opacity-60"
            >
              {lancar.isPending ? "Lançando..." : `Lançar ${custo.valor ? brl(custo.valor) : "custo"}`}
            </button>
            <button
              onClick={salvarComoNota}
              disabled={ocupado}
              className="px-3 py-2 border border-gray-200 text-gray-600 text-sm font-semibold rounded-lg hover:bg-gray-50 transition disabled:opacity-60"
            >
              Salvar só como anotação
            </button>
          </div>
        </div>
      )}

      {/* Vínculo + salvar (quando não é lançamento) */}
      {!custo && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            value={vinculoEfetivo.tipo}
            onChange={(e) => { setVinculoManual(true); setVinculo({ tipo: e.target.value as TipoVinculo, id: "" }); }}
            className="px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
            aria-label="Ligar a"
          >
            <option value="nenhum">Sem vínculo</option>
            <option value="cliente">Cliente</option>
            <option value="lead">Lead</option>
            <option value="maquina">Máquina</option>
            <option value="projeto">Projeto</option>
          </select>

          {vinculoEfetivo.tipo !== "nenhum" && (
            <select
              value={vinculoEfetivo.id}
              onChange={(e) => { setVinculoManual(true); setVinculo({ tipo: vinculoEfetivo.tipo, id: e.target.value }); }}
              className="flex-1 min-w-[160px] px-2.5 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]"
            >
              <option value="">Escolha...</option>
              {opcoesDoTipo(vinculoEfetivo.tipo).map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          )}

          <div className="flex-1" />

          {texto && (
            <button onClick={limpar} className="text-xs text-gray-400 hover:text-gray-600 px-1">
              Limpar
            </button>
          )}
          <button
            onClick={salvarComoNota}
            disabled={!texto.trim() || ocupado}
            className="px-4 py-2 bg-[#F5A623] hover:bg-[#F7BB52] text-white text-sm font-semibold rounded-lg transition disabled:opacity-40"
          >
            {salvarNota.isPending ? "Salvando..." : "Salvar anotação"}
          </button>
        </div>
      )}

      {!compacto && (
        <p className="mt-2 text-[11px] text-gray-400">
          Ctrl+Enter salva. Para lançar custo falando: “lança [valor] de [diesel, óleo, filtro, lavagem...] na [EH03], obra [nome]”.
        </p>
      )}
    </div>
  );
}
