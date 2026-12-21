/**
 * Envio e download de arquivos no Storage do Supabase.
 *
 * Por que isto existe: o navegador fala com o Supabase usando a chave
 * anônima, e `storage.objects` tem RLS ligado sem nenhuma política — ou seja,
 * todo upload feito direto do navegador era recusado pelo banco. Era por isso
 * que as fotos das máquinas nunca subiam: o bucket estava literalmente vazio.
 *
 * Abrir uma política para o papel `anon` resolveria, mas deixaria qualquer
 * pessoa na internet gravar no bucket — o CRM autentica por NextAuth, então
 * no navegador todo mundo é anônimo para o Supabase.
 *
 * A saída é esta: o servidor confere a sessão e devolve uma URL de upload
 * assinada, válida por poucos minutos e só para aquele caminho. O arquivo vai
 * do navegador direto para o Supabase — sem passar pela função da Vercel, que
 * tem limite de 4,5 MB de corpo e barraria foto de celular.
 */

import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { TRPCError } from "@trpc/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

/** Buckets que o app pode usar. Qualquer outro nome é recusado. */
export const BUCKETS = ["frota", "documentos-tecnicos", "arquivos-recebidos"] as const;
export type BucketNome = (typeof BUCKETS)[number];

/**
 * Normaliza o caminho antes de mandar para o Storage.
 *
 * Impede que um caminho vindo da tela escape para outra pasta (`..`) ou
 * comece com barra, e corta caracteres que costumam quebrar URL.
 */
function caminhoSeguro(bruto: string): string {
  const limpo = bruto
    .split("/")
    .map((parte) => parte.trim().replace(/[^\w.\-]+/g, "_"))
    .filter((parte) => parte.length > 0 && parte !== "." && parte !== "..")
    .join("/");

  if (!limpo) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Nome de arquivo inválido." });
  }
  return limpo;
}

export const storageRouter = createTRPCRouter({
  /**
   * Autoriza um envio. Devolve o caminho final e o token que o navegador usa
   * em `uploadToSignedUrl`.
   */
  urlDeUpload: protectedProcedure
    .input(
      z.object({
        bucket: z.enum(BUCKETS),
        path: z.string().min(1).max(400),
      })
    )
    .mutation(async ({ input }) => {
      const path = caminhoSeguro(input.path);

      const { data, error } = await supabaseAdmin.storage
        .from(input.bucket)
        .createSignedUploadUrl(path);

      if (error || !data) {
        console.error("[storage] falha ao assinar upload:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não consegui preparar o envio do arquivo. Tente de novo.",
        });
      }

      return { path: data.path, token: data.token };
    }),

  /**
   * Link temporário de leitura para os buckets privados (documentos técnicos
   * e arquivos recebidos do cliente). O bucket `frota` é público e dispensa
   * isto — as fotos das máquinas são servidas por URL direta.
   */
  urlDeDownload: protectedProcedure
    .input(
      z.object({
        bucket: z.enum(BUCKETS),
        path: z.string().min(1).max(400),
        /** Validade em segundos. Padrão 10 minutos. */
        validadeSegundos: z.number().int().min(30).max(3600).default(600),
      })
    )
    .query(async ({ input }) => {
      const { data, error } = await supabaseAdmin.storage
        .from(input.bucket)
        .createSignedUrl(input.path, input.validadeSegundos);

      if (error || !data) {
        console.error("[storage] falha ao assinar download:", error);
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Não consegui abrir este arquivo. Ele pode ter sido removido.",
        });
      }

      return data.signedUrl;
    }),

  /** Apaga um arquivo. Só o servidor pode: o navegador não tem permissão. */
  remover: protectedProcedure
    .input(z.object({ bucket: z.enum(BUCKETS), path: z.string().min(1).max(400) }))
    .mutation(async ({ input }) => {
      const { error } = await supabaseAdmin.storage.from(input.bucket).remove([input.path]);
      if (error) {
        console.error("[storage] falha ao remover:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não consegui remover o arquivo.",
        });
      }
      return { ok: true };
    }),
});
