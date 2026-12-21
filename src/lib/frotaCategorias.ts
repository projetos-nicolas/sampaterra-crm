/**
 * Categorias dos lançamentos da frota.
 *
 * Manutenções e custos vivem na mesma tabela, separados por esta categoria:
 * troca de óleo é manutenção E custo ao mesmo tempo, e em duas tabelas o
 * usuário nunca saberia onde procurar.
 *
 * Fica em lib (e não no router) para que a tela e o servidor usem a mesma
 * lista sem puxar código de servidor para o pacote do navegador.
 */

import type { MaintenanceCategory } from "@prisma/client";

export const CATEGORIAS: MaintenanceCategory[] = [
  "manutencao",
  "troca_oleo",
  "troca_filtro",
  "lubrificacao",
  "mangueiras",
  "abastecimento",
  "lavagem",
  "outros",
];

export const CATEGORIA_LABEL: Record<MaintenanceCategory, string> = {
  manutencao: "Manutenção",
  troca_oleo: "Troca de óleo",
  troca_filtro: "Troca de filtro",
  lubrificacao: "Lubrificação",
  mangueiras: "Mangueiras",
  abastecimento: "Abastecimento",
  lavagem: "Lavagem",
  outros: "Outros",
};

export const CATEGORIA_COR: Record<MaintenanceCategory, string> = {
  manutencao:    "bg-amber-50 text-amber-700 border-amber-200",
  troca_oleo:    "bg-orange-50 text-orange-700 border-orange-200",
  troca_filtro:  "bg-lime-50 text-lime-700 border-lime-200",
  lubrificacao:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  mangueiras:    "bg-rose-50 text-rose-700 border-rose-200",
  abastecimento: "bg-sky-50 text-sky-700 border-sky-200",
  lavagem:       "bg-cyan-50 text-cyan-700 border-cyan-200",
  outros:        "bg-gray-50 text-gray-600 border-gray-200",
};

export const brl = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

/** Mês de referência de hoje, 'YYYY-MM'. */
export function mesAtual(hoje = new Date()): string {
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
}

/** '2026-12' -> 'dezembro de 2026'. */
export function mesPorExtenso(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

/** Os últimos N meses, do mais recente para o mais antigo. */
export function ultimosMeses(quantidade = 12, hoje = new Date()): string[] {
  const lista: string[] = [];
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  for (let i = 0; i < quantidade; i++) {
    lista.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    d.setMonth(d.getMonth() - 1);
  }
  return lista;
}

/**
 * Cor do badge de ocupação: verde saudável, roxo acima de 100%.
 *
 * Zero fica cinza, não vermelho: máquina que simplesmente não teve locação no
 * mês não é um alarme. Com 14 máquinas paradas em dezembro, a tela inteira
 * ficava vermelha e o vermelho deixava de significar alguma coisa.
 */
export function corDaOcupacao(percentual: number): string {
  if (percentual <= 0) return "bg-gray-50 text-gray-400 border-gray-200";
  if (percentual >= 100) return "bg-violet-100 text-violet-700 border-violet-200";
  if (percentual >= 70) return "bg-green-100 text-green-700 border-green-200";
  if (percentual >= 35) return "bg-amber-100 text-amber-700 border-amber-200";
  return "bg-red-50 text-red-600 border-red-200";
}

/** Link do Google Maps para um endereço escrito à mão. */
export function linkDoMapa(endereco: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`;
}
