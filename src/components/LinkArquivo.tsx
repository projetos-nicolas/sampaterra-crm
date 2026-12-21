"use client";

/**
 * Link para um arquivo em bucket privado.
 *
 * Documentos técnicos e arquivos recebidos do cliente ficam em buckets
 * fechados, então não existe URL pública para eles. Este componente pede ao
 * servidor — que confere a sessão — um link temporário e abre o arquivo.
 *
 * A aba é aberta ANTES de pedir o link: se fosse aberta depois do await, o
 * bloqueador de pop-up do navegador barraria, por não ser mais uma ação
 * direta do clique.
 */

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { toastErro } from "./Toast";
import { mensagemErro } from "@/lib/erros";
import type { BucketNome } from "@/lib/supabase";

export function LinkArquivo({
  bucket,
  path,
  className,
  title,
  children,
}: {
  bucket: BucketNome;
  path: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  const utils = trpc.useUtils();
  const [abrindo, setAbrindo] = useState(false);

  async function abrir(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (abrindo) return;
    setAbrindo(true);

    const aba = window.open("", "_blank", "noopener,noreferrer");
    try {
      const url = await utils.storage.urlDeDownload.fetch({ bucket, path });
      if (aba) aba.location.href = url;
      else window.location.href = url;
    } catch (err) {
      aba?.close();
      toastErro(mensagemErro(err));
    } finally {
      setAbrindo(false);
    }
  }

  return (
    <a href="#" onClick={abrir} title={title} className={className} aria-busy={abrindo}>
      {abrindo ? "Abrindo..." : children}
    </a>
  );
}
