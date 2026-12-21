/**
 * Carregamento entre telas.
 *
 * Duas funções: mostra que o clique pegou enquanto a próxima tela chega (antes
 * a navegação parecia travada), e serve de limite de Suspense para as páginas
 * que leem o endereço com `useSearchParams` (busca geral → ?maquina=, ?q=).
 */
export default function Carregando() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Carregando">
      <div className="h-7 w-48 rounded-md bg-gray-200/70" />
      <div className="h-4 w-72 rounded-md bg-gray-100" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
        <div className="h-28 rounded-xl bg-gray-100" />
        <div className="h-28 rounded-xl bg-gray-100" />
        <div className="h-28 rounded-xl bg-gray-100" />
      </div>
    </div>
  );
}
