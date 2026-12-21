/**
 * Taxa de ocupação mensal da frota.
 *
 * Regra do negócio: 100% = 22 diárias no mês, 1 diária = 8 horas. Não há
 * teto — máquina que trabalhou 26 diárias aparece como 118%, porque sábado e
 * turno extra são justamente o que interessa enxergar.
 *
 * O número normal sai das locações já registradas: não faz sentido redigitar
 * o que o sistema já sabe. A tabela `machine_occupancy` só guarda a correção
 * manual, para o que o calendário não conta (meio período, sábado, turno
 * extra). Quando existe correção para o mês, ela substitui o cálculo.
 */

export const DIARIAS_BASE_MES = 22;
export const HORAS_POR_DIARIA = 8;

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
  /** Percentual sobre as 22 diárias do mês. Pode passar de 100. */
  percentual: number;
  /** true quando o valor veio de uma correção manual, não do calendário. */
  manual: boolean;
}

export function calcularOcupacao(
  diarias: number,
  horas: number,
  manual: boolean
): Ocupacao {
  const totalDiarias = diarias + horas / HORAS_POR_DIARIA;
  return {
    totalDiarias: Math.round(totalDiarias * 100) / 100,
    percentual: Math.round((totalDiarias / DIARIAS_BASE_MES) * 1000) / 10,
    manual,
  };
}
