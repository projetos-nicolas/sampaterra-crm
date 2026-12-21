/**
 * Taxa de ocupação mensal da frota.
 *
 * Regra do negócio: 100% = todos os dias úteis do mês (segunda a sexta), 1
 * diária = 8 horas. A base varia de mês para mês — dezembro/2026 tem 23 dias
 * úteis, fevereiro/2027 tem 20 — para que mês cheio bata 100% redondo.
 *
 * Não há teto: trabalho de sábado ou turno extra passa de 100%, que é
 * justamente o que interessa enxergar.
 *
 * O número normal sai das locações já registradas: não faz sentido redigitar
 * o que o sistema já sabe. A tabela `machine_occupancy` só guarda a correção
 * manual, para o que o calendário não conta (meio período, sábado, turno
 * extra). Quando existe correção para o mês, ela substitui o cálculo.
 */

export const HORAS_POR_DIARIA = 8;

/**
 * Dias úteis do mês — a base de 100%.
 *
 * Era 22 fixo, uma convenção comercial. Com o número real do mês, máquina
 * locada o mês inteiro bate 100% exato em vez de 104,5% em dezembro e 90,9%
 * em fevereiro.
 */
export function diasUteisDoMes(mes: string): number {
  const [ano, m] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  let uteis = 0;
  for (let dia = 1; dia <= ultimoDia; dia++) {
    const diaDaSemana = new Date(Date.UTC(ano, m - 1, dia)).getUTCDay();
    if (diaDaSemana !== 0 && diaDaSemana !== 6) uteis++;
  }
  return uteis;
}

/** Aceita apenas 'YYYY-MM'. */
export function mesValido(mes: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
}

/** Mês de referência de hoje, no formato 'YYYY-MM'. */
export function mesAtual(hoje = new Date()): string {
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
}

/** Primeiro e último instante do mês, em UTC. */
export function limitesDoMes(mes: string): { inicio: Date; fim: Date } {
  const [ano, m] = mes.split("-").map(Number);
  return {
    inicio: new Date(Date.UTC(ano, m - 1, 1, 0, 0, 0)),
    fim: new Date(Date.UTC(ano, m, 0, 23, 59, 59)),
  };
}

interface PeriodoLocacao {
  startDate: Date;
  endDate: Date;
}

/**
 * Diárias que as locações cobrem dentro do mês.
 *
 * Conta dias úteis (segunda a sexta), que é o que fecha com a base de 22
 * diárias. Trabalho de sábado não aparece aqui — entra pela correção manual,
 * e é exatamente assim que o percentual passa de 100%.
 *
 * Usa um conjunto de datas para que duas locações que se sobreponham não
 * contem o mesmo dia duas vezes.
 */
export function diariasDeLocacoes(rentals: PeriodoLocacao[], mes: string): number {
  const { inicio, fim } = limitesDoMes(mes);
  const dias = new Set<string>();

  for (const r of rentals) {
    const de = r.startDate > inicio ? r.startDate : inicio;
    const ate = r.endDate < fim ? r.endDate : fim;
    if (de > ate) continue;

    const cursor = new Date(
      Date.UTC(de.getUTCFullYear(), de.getUTCMonth(), de.getUTCDate())
    );
    while (cursor <= ate) {
      const diaDaSemana = cursor.getUTCDay();
      if (diaDaSemana !== 0 && diaDaSemana !== 6) {
        dias.add(cursor.toISOString().slice(0, 10));
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  return dias.size;
}

export interface Ocupacao {
  /** Diárias somadas, já convertendo horas (8h = 1 diária). */
  totalDiarias: number;
  /** Percentual sobre os dias úteis do mês. Pode passar de 100. */
  percentual: number;
  /** Dias úteis do mês — o denominador, para a tela mostrar "x de y". */
  base: number;
  /** true quando o valor veio de uma correção manual, não do calendário. */
  manual: boolean;
}

export function calcularOcupacao(
  diarias: number,
  horas: number,
  manual: boolean,
  base: number
): Ocupacao {
  const totalDiarias = diarias + horas / HORAS_POR_DIARIA;
  const denominador = base > 0 ? base : 1;
  return {
    totalDiarias: Math.round(totalDiarias * 100) / 100,
    percentual: Math.round((totalDiarias / denominador) * 1000) / 10,
    base,
    manual,
  };
}

// ── Desempenho anual ────────────────────────────────────────────────────────

/** Os doze meses de um ano, em 'YYYY-MM'. */
export function mesesDoAno(ano: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
}

export interface LocacaoComValor {
  startDate: Date;
  endDate: Date;
  /** Valor da diária. Null quando a locação foi registrada sem preço. */
  dailyRate: number | null;
}

/**
 * Receita de um mês: para cada locação, os dias úteis que ela cobre dentro
 * do mês multiplicados pela diária dela.
 *
 * Locação sem diária preenchida entra como zero — e é por isso que a tela
 * avisa quantas locações estão sem preço, em vez de fingir que o lucro está
 * completo.
 */
export function receitaDoMes(
  rentals: LocacaoComValor[],
  mes: string
): { receita: number; diariasFaturadas: number; semPreco: number } {
  let receita = 0;
  let diariasFaturadas = 0;
  let semPreco = 0;

  for (const r of rentals) {
    const dias = diariasDeLocacoes([r], mes);
    if (dias === 0) continue;
    if (r.dailyRate == null) {
      semPreco++;
      continue;
    }
    receita += dias * r.dailyRate;
    diariasFaturadas += dias;
  }

  return { receita: Math.round(receita * 100) / 100, diariasFaturadas, semPreco };
}

/**
 * Ajusta a receita quando o usuário corrigiu as diárias do mês à mão.
 *
 * A correção existe justamente para o que o calendário não conta (meio
 * período, sábado). Mantemos o preço médio por diária daquele mês e
 * aplicamos às diárias corrigidas — é a leitura mais fiel sem pedir ao
 * usuário que redigite valor.
 */
export function receitaAjustada(
  receitaCalculada: number,
  diariasCalculadas: number,
  diariasReais: number
): number {
  if (diariasCalculadas <= 0 || receitaCalculada <= 0) return receitaCalculada;
  const precoMedio = receitaCalculada / diariasCalculadas;
  return Math.round(precoMedio * diariasReais * 100) / 100;
}
