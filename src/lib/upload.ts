"use client";

/**
 * Envio de arquivos para o Storage.
 *
 * O navegador não tem permissão de gravar no Storage (RLS sem políticas, de
 * propósito). O fluxo é: pedir ao servidor uma URL de upload assinada — ele
 * confere a sessão — e enviar o arquivo direto para o Supabase com ela.
 *
 * Mandar o arquivo direto, em vez de passar pela API, também evita o limite
 * de 4,5 MB de corpo das funções da Vercel, que foto de celular estoura.
 */

import { useCallback } from "react";
import { trpc } from "@/trpc/client";
import { supabase, type BucketNome } from "./supabase";

export function useEnviarArquivo() {
  const pedirUrl = trpc.storage.urlDeUpload.useMutation();

  /** Envia o arquivo e devolve o caminho final gravado no bucket. */
  return useCallback(
    async (bucket: BucketNome, caminho: string, file: File | Blob): Promise<string> => {
      const { path, token } = await pedirUrl.mutateAsync({ bucket, path: caminho });

      const { data, error } = await supabase.storage
        .from(bucket)
        .uploadToSignedUrl(path, token, file, {
          contentType: (file as File).type || undefined,
        });

      if (error) throw error;
      return data?.path ?? path;
    },
    [pedirUrl]
  );
}
