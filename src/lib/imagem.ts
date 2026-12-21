/**
 * Redução de imagem antes do upload.
 *
 * Foto de celular hoje sai com 4000 px e 6 MB. No CRM ela aparece em
 * miniatura ou numa coluna de tela, então guardar o original só gasta espaço
 * do plano e deixa a página lenta. Aqui ela é reduzida no próprio navegador.
 *
 * Se algo falhar (formato que o canvas não abre, HEIC em navegador antigo),
 * devolve o arquivo original em vez de impedir o envio.
 */

const LADO_MAXIMO = 1600;
const QUALIDADE = 0.82;

export async function reduzirImagem(
  file: File,
  ladoMaximo = LADO_MAXIMO,
  qualidade = QUALIDADE
): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  // SVG e GIF não ganham nada e perderiam animação/vetor.
  if (file.type === "image/svg+xml" || file.type === "image/gif") return file;

  try {
    const bitmap = await createImageBitmap(file);
    const maior = Math.max(bitmap.width, bitmap.height);

    // Já é pequena o bastante e não é pesada: deixa como está.
    if (maior <= ladoMaximo && file.size <= 1_200_000) {
      bitmap.close?.();
      return file;
    }

    const escala = Math.min(1, ladoMaximo / maior);
    const largura = Math.round(bitmap.width * escala);
    const altura = Math.round(bitmap.height * escala);

    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, largura, altura);
    bitmap.close?.();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", qualidade)
    );
    if (!blob || blob.size >= file.size) return file;

    const nome = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nome, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}
