import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Cliente do navegador.
 *
 * Usado SÓ para Storage, e só com URL assinada pelo servidor (ver
 * src/lib/upload.ts). As tabelas do banco não são acessíveis por aqui: a API
 * REST do Supabase foi fechada, porque esta chave anônima viaja no pacote
 * JavaScript que qualquer visitante baixa. Quem fala com o banco é o Prisma,
 * no servidor.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// ============================================================
// Storage
// ============================================================

export const STORAGE_BUCKETS = {
  /** Fotos de máquinas, manutenções e preventivas. Público. */
  FROTA: "frota",
  /** Pranchas, ARTs/RRTs, memoriais. Privado — leitura por URL assinada. */
  DOCUMENTOS: "documentos-tecnicos",
  /** Arquivos que o cliente envia pelo portal. Privado. */
  ARQUIVOS_RECEBIDOS: "arquivos-recebidos",
} as const;

export type BucketNome = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

/** Buckets privados: precisam de URL assinada para leitura. */
export const BUCKETS_PRIVADOS: BucketNome[] = [
  STORAGE_BUCKETS.DOCUMENTOS,
  STORAGE_BUCKETS.ARQUIVOS_RECEBIDOS,
];

/**
 * URL direta de um arquivo em bucket público (hoje, só `frota`).
 * Para bucket privado use o componente LinkArquivo, que pede uma URL
 * assinada ao servidor.
 */
export function getPublicUrl(bucket: string, path: string): string {
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}
