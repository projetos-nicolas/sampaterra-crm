/**
 * Dados bancários padrão das propostas.
 *
 * Vivem aqui, num arquivo sem dependência nenhuma, e não em PropostaPDF.tsx.
 * Antes, três arquivos importavam este objeto de PropostaPDF.tsx — e com ele
 * vinha a biblioteca @react-pdf/renderer inteira. No servidor ela não carrega
 * por `require` (é ESM), então a página de Propostas quebrava na renderização
 * do servidor com ERR_REQUIRE_ESM e abria sem a sessão do usuário.
 *
 * Regra: nada que rode no servidor pode importar PropostaPDF.tsx de forma
 * estática. O PDF só é montado no navegador, por import dinâmico.
 */

export interface BankInfo {
  banco: string;
  empresa: string;
  cnpj: string;
  agencia: string;
  conta: string;
}

export const DEFAULT_BANK_INFO: BankInfo = {
  banco: "INTER - 077",
  empresa: "SAMPA TERRA TERRAPLANAGEM E DEMOLICAO LTDA",
  cnpj: "45.134.708/0001-73",
  agencia: "0001",
  conta: "8402098-9",
};
