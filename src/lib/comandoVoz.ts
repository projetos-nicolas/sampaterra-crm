/**
 * Interpretação de comandos falados, sem API e sem custo.
 *
 * O ditado do navegador transforma a fala em texto; este módulo lê o texto e
 * tenta montar um lançamento: "lança 350 de diesel na EH03, obra Brás" vira
 * um custo de R$ 350, categoria abastecimento, máquina EH03, obra Brás.
 *
 * É baseado em regras, não em IA — por escolha do usuário, para não ter
 * custo por uso. Consequência: entende bem frases no formato
 * [verbo] [valor] [o quê] [máquina] [obra], e não entende linguagem
 * totalmente livre. Por isso NADA é gravado direto: a tela mostra o
 * lançamento montado, editável, e o usuário confirma. O que não for
 * reconhecido como lançamento vira anotação.
 */

import type { MaintenanceCategory } from "@prisma/client";

export interface MaquinaRef {
  id: string;
  name: string;
  plateOrCode?: string | null;
  brand?: string | null;
  model?: string | null;
}

export interface ComandoCusto {
  tipo: "custo";
  valor: number | null;
  category: MaintenanceCategory;
  /** Máquina reconhecida com segurança. Null quando nenhuma ou várias. */
  machineId: string | null;
  /** Candidatas quando a fala bate em mais de uma (ex.: "Sany 75"). */
  candidatas: string[];
  obra: string | null;
  /** 'YYYY-MM-DD' — hoje, ontem, anteontem ou "dia 15". */
  data: string;
  descricao: string;
}

export interface ComandoAnotacao {
  tipo: "anotacao";
  /** Máquina citada na anotação, para sugerir o vínculo. */
  machineId: string | null;
  candidatas: string[];
  texto: string;
}

export type Comando = ComandoCusto | ComandoAnotacao;

// ── Normalização ────────────────────────────────────────────────────────────

/** Minúsculo e sem acento. */
export function semAcento(t: string): string {
  return (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Só letras e dígitos — "EH-03" e "eh 03" viram "eh03". */
function compacto(t: string): string {
  return semAcento(t).replace(/[^a-z0-9]/g, "");
}

// ── Números falados ─────────────────────────────────────────────────────────

const UNIDADES: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40,
  cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300,
  trezentas: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600,
  setecentos: 700, oitocentos: 800, novecentos: 900,
};

/**
 * "trezentos e cinquenta" → 350, "dois mil e quinhentos" → 2500.
 * Devolve null se a sequência não for um número por extenso.
 */
function numeroPorExtenso(palavras: string[]): number | null {
  let total = 0;
  let parcial = 0;
  let achou = false;
  for (const p of palavras) {
    if (p === "e") continue;
    if (p === "mil") {
      total += (parcial || 1) * 1000;
      parcial = 0;
      achou = true;
      continue;
    }
    if (p in UNIDADES) {
      parcial += UNIDADES[p];
      achou = true;
      continue;
    }
    return null;
  }
  return achou ? total + parcial : null;
}

/** Converte "1.200,50" / "1200.50" / "350" em número. */
function numeroEscrito(t: string): number | null {
  let s = t.trim();
  if (!s) return null;
  // Padrão brasileiro com milhar e decimal: 1.200,50
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  // Decimal com vírgula: 350,50
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  // Milhar com vírgula à americana raramente sai do ditado em pt-BR; ignorar
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Acha o valor em dinheiro na frase.
 *
 * Aceita "R$ 350", "350 reais", "350,50", "1.200", "2 mil", "2 mil e 500",
 * "trezentos e cinquenta reais". Prefere número seguido de "reais/real/conto"
 * ou precedido de "R$"; sem isso, pega o maior número que não seja o código
 * de uma máquina nem um dia do mês.
 */
export function extrairValor(texto: string, ignorar: string[] = []): number | null {
  const t = semAcento(texto);

  // "R$ 350,50" ou "350,50 reais" / "350 conto"
  const comMoeda =
    t.match(/r\$\s*([\d.,]+)/) ??
    t.match(/([\d.,]+)\s*(?:mil\s*)?(?:reais|real|conto|contos|pila)\b/);
  if (comMoeda) {
    let n = numeroEscrito(comMoeda[1]);
    if (n != null && /\bmil\b/.test(t.slice(comMoeda.index ?? 0, (comMoeda.index ?? 0) + comMoeda[0].length + 1))) n *= 1000;
    if (n != null) return n;
  }

  // "2 mil e 500" / "2 mil"
  const milDigitos = t.match(/(\d+)\s*mil(?:\s*e\s*(\d+))?/);
  if (milDigitos) return Number(milDigitos[1]) * 1000 + (milDigitos[2] ? Number(milDigitos[2]) : 0);

  // Por extenso: maior sequência de palavras-número
  const palavras = t.replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  let melhor: number | null = null;
  for (let i = 0; i < palavras.length; i++) {
    for (let j = palavras.length; j > i; j--) {
      const trecho = palavras.slice(i, j);
      if (trecho[0] === "e" || trecho[trecho.length - 1] === "e") continue;
      const n = numeroPorExtenso(trecho);
      if (n != null && n > 0) {
        if (melhor == null || n > melhor) melhor = n;
        break;
      }
    }
  }
  if (melhor != null && melhor >= 10) return melhor;

  // Último recurso: maior número solto que não é código de máquina nem "dia N"
  const semDia = t.replace(/\bdia\s+\d{1,2}\b/g, " ");
  const numeros = Array.from(semDia.matchAll(/(?<![a-z\d])([\d][\d.,]*)(?![a-z\d])/g))
    .map((m) => numeroEscrito(m[1]))
    .filter((n): n is number => n != null && !ignorar.includes(String(n)));
  // "em 2026 gastei 300": um ano não é valor. Só descarta se sobrar outro número.
  const ehAno = (n: number) => Number.isInteger(n) && n >= 1990 && n <= 2100;
  const semAno = numeros.filter((n) => !ehAno(n));
  const candidatos = semAno.length ? semAno : numeros;
  if (candidatos.length) return Math.max(...candidatos);

  return null;
}

// ── Categoria ───────────────────────────────────────────────────────────────

/** Ordem importa: "óleo diesel" é abastecimento antes de ser troca de óleo. */
const CATEGORIA_POR_PALAVRA: [RegExp, MaintenanceCategory][] = [
  [/\b(diesel|combustivel|abasteci\w*|abastecimento|gasolina|arla)\b/, "abastecimento"],
  [/\bfiltro\w*\b/, "troca_filtro"],
  [/\boleo\b/, "troca_oleo"],
  [/\b(graxa|engraxa\w*|lubrifica\w*)\b/, "lubrificacao"],
  [/\bmangueira\w*\b/, "mangueiras"],
  [/\b(lavagem|lavar|lavei|lavou|lava jato|lavacao)\b/, "lavagem"],
  [/\b(manutencao|conserto|consert\w*|mecanico|peca|pecas|oficina|reparo|solda\w*|pneu\w*)\b/, "manutencao"],
];

export function extrairCategoria(texto: string): MaintenanceCategory | null {
  const t = semAcento(texto);
  for (const [re, cat] of CATEGORIA_POR_PALAVRA) if (re.test(t)) return cat;
  return null;
}

// ── Máquina ─────────────────────────────────────────────────────────────────

/** "EH03" → { letras: "eh", numero: 3 }; "Caminhão prancha" → null. */
function codigoLetraNumero(nome: string): { letras: string; numero: number } | null {
  const m = compacto(nome).match(/^([a-z]{1,4})0*(\d{1,4})$/);
  return m ? { letras: m[1], numero: Number(m[2]) } : null;
}

/**
 * Máquinas citadas na frase.
 *
 * Primeiro pelo código ("EH03", "eh 03", "EH3", "e agá 03"); se nenhum código
 * aparece, pelo nome por extenso ("caminhão prancha") e por último pela marca
 * + modelo ("Sany 75") — que pode bater em várias e então vira lista de
 * candidatas para o usuário escolher.
 */
export function encontrarMaquinas(texto: string, maquinas: MaquinaRef[]): string[] {
  const t = semAcento(texto)
    .replace(/\be\s*aga\b/g, "eh")   // "e agá" → "eh"
    .replace(/\baga\b/g, "h");

  // 1. Código: letras + número, com espaço/hífen/zeros opcionais
  const porCodigo = maquinas.filter((m) => {
    const c = codigoLetraNumero(m.name);
    if (!c) return false;
    const letras = c.letras.split("").join("\\s*");
    const re = new RegExp(`(?<![a-z])${letras}\\s*[-.]?\\s*0*${c.numero}(?!\\d)`);
    return re.test(t);
  });
  if (porCodigo.length) return porCodigo.map((m) => m.id);

  // 2. Placa
  const tc = compacto(t);
  const porPlaca = maquinas.filter((m) => {
    const p = compacto(m.plateOrCode ?? "");
    return p.length >= 4 && tc.includes(p);
  });
  if (porPlaca.length) return porPlaca.map((m) => m.id);

  // 3. Nome por extenso (só nomes que não são código)
  const porNome = maquinas.filter((m) => {
    if (codigoLetraNumero(m.name)) return false;
    const n = compacto(m.name);
    return n.length >= 5 && tc.includes(n);
  });
  if (porNome.length) return porNome.map((m) => m.id);

  // 4. Marca + modelo
  const porModelo = maquinas.filter((m) => {
    const mm = compacto([m.brand, m.model].filter(Boolean).join(" "));
    return mm.length >= 4 && tc.includes(mm);
  });
  return porModelo.map((m) => m.id);
}

// ── Obra e data ─────────────────────────────────────────────────────────────

/** Texto depois de "obra" até a próxima vírgula/ponto ou fim. */
export function extrairObra(texto: string): string | null {
  const m = texto.match(/\bobra\s+(?:d[aoe]s?\s+|n[ao]s?\s+)?([^,.;]+)/i);
  if (!m) return null;
  const obra = m[1]
    .replace(/\b(hoje|ontem|anteontem|dia\s+\d{1,2})\b.*$/i, "")
    .trim();
  return obra ? obra.charAt(0).toUpperCase() + obra.slice(1) : null;
}

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function extrairData(texto: string, hoje = new Date()): string {
  const t = semAcento(texto);
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  if (/\banteontem\b/.test(t)) d.setDate(d.getDate() - 2);
  else if (/\bontem\b/.test(t)) d.setDate(d.getDate() - 1);
  else {
    const dia = t.match(/\bdia\s+(\d{1,2})\b/);
    if (dia) {
      const n = Number(dia[1]);
      if (n >= 1 && n <= 31) {
        d.setDate(n);
        // "dia 28" falado no dia 3 é do mês passado
        if (d > hoje) d.setMonth(d.getMonth() - 1);
      }
    }
  }
  return isoLocal(d);
}

// ── Interpretação ───────────────────────────────────────────────────────────

const VERBO_DE_GASTO =
  /\b(lanc\w*|gastei|gasto|gastou|paguei|pago|pagou|custo|custou|comprei|comprou|abasteci|abasteceu|despesa)\b/;

export function interpretar(texto: string, maquinas: MaquinaRef[], hoje = new Date()): Comando {
  const limpo = (texto ?? "").replace(/\s+/g, " ").trim();
  const t = semAcento(limpo);

  const ids = encontrarMaquinas(limpo, maquinas);
  const machineId = ids.length === 1 ? ids[0] : null;
  const candidatas = ids.length > 1 ? ids : [];

  // Números que fazem parte do código da máquina não são dinheiro ("EH03")
  const ignorar = maquinas
    .filter((m) => ids.includes(m.id))
    .map((m) => codigoLetraNumero(m.name)?.numero)
    .filter((n): n is number => n != null)
    .map(String);

  const categoria = extrairCategoria(limpo);
  const valor = extrairValor(limpo, ignorar);
  const temVerbo = VERBO_DE_GASTO.test(t);

  // É lançamento quando tem valor e algum sinal de gasto (verbo ou categoria)
  if (valor != null && valor > 0 && (temVerbo || categoria)) {
    return {
      tipo: "custo",
      valor: Math.round(valor * 100) / 100,
      category: categoria ?? "outros",
      machineId,
      candidatas,
      obra: extrairObra(limpo),
      data: extrairData(limpo, hoje),
      descricao: limpo.charAt(0).toUpperCase() + limpo.slice(1),
    };
  }

  return { tipo: "anotacao", machineId, candidatas, texto: limpo };
}
