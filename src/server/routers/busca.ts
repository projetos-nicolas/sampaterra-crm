/**
 * Busca geral (Ctrl+K): uma caixa que acha cliente, lead, proposta, máquina
 * e anotação de qualquer tela.
 *
 * Cinco consultas em paralelo, poucas linhas cada — a paleta mostra os
 * primeiros resultados de cada tipo, não uma listagem completa.
 */

import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";

export type TipoResultado = "cliente" | "lead" | "proposta" | "maquina" | "anotacao";

export interface ResultadoBusca {
  tipo: TipoResultado;
  id: string;
  titulo: string;
  sub: string | null;
  href: string;
}

const POR_TIPO = 5;

export const buscaRouter = createTRPCRouter({
  global: protectedProcedure
    .input(z.object({ q: z.string().trim().min(1).max(100) }))
    .query(async ({ ctx, input }): Promise<ResultadoBusca[]> => {
      const q = input.q;
      const tem = { contains: q, mode: "insensitive" as const };
      // "EH 03" deve achar "EH03": tenta também sem espaços
      const compacto = q.replace(/\s+/g, "");
      const temCompacto = { contains: compacto, mode: "insensitive" as const };

      const [clientes, leads, propostas, maquinas, notas] = await Promise.all([
        ctx.prisma.client.findMany({
          where: { OR: [{ name: tem }, { company: tem }, { cpf_cnpj: { contains: compacto } }, { email: tem }] },
          select: { id: true, name: true, company: true, city: true },
          take: POR_TIPO,
        }),
        ctx.prisma.lead.findMany({
          where: { OR: [{ title: tem }, { client: { name: tem } }, { client: { company: tem } }] },
          select: { id: true, title: true, status: true, client: { select: { name: true, company: true } } },
          orderBy: { createdAt: "desc" },
          take: POR_TIPO,
        }),
        ctx.prisma.proposal.findMany({
          where: { OR: [{ code: tem }, { title: tem }, { client: { name: tem } }, { client: { company: tem } }] },
          select: { id: true, code: true, title: true, client: { select: { name: true, company: true } } },
          orderBy: { createdAt: "desc" },
          take: POR_TIPO,
        }),
        ctx.prisma.machine.findMany({
          where: {
            OR: [{ name: tem }, { name: temCompacto }, { plateOrCode: temCompacto }, { brand: tem }, { model: tem }, { category: tem }],
          },
          select: { id: true, name: true, brand: true, model: true, category: true },
          take: POR_TIPO,
        }),
        ctx.prisma.note.findMany({
          where: { content: tem },
          select: { id: true, content: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: POR_TIPO,
        }),
      ]);

      const empresa = (c?: { name: string; company: string | null } | null) =>
        c ? c.company || c.name : null;

      return [
        ...maquinas.map((m) => ({
          tipo: "maquina" as const,
          id: m.id,
          titulo: [m.name, [m.brand, m.model].map((x) => x?.trim()).filter(Boolean).join(" ")].filter(Boolean).join(" · "),
          sub: m.category,
          href: `/frota?maquina=${m.id}`,
        })),
        ...clientes.map((c) => ({
          tipo: "cliente" as const,
          id: c.id,
          titulo: c.name,
          sub: [c.company, c.city].filter(Boolean).join(" · ") || null,
          href: `/clientes?q=${encodeURIComponent(c.name)}`,
        })),
        ...leads.map((l) => ({
          tipo: "lead" as const,
          id: l.id,
          titulo: l.title,
          sub: empresa(l.client),
          href: `/pipeline?lead=${l.id}`,
        })),
        ...propostas.map((p) => ({
          tipo: "proposta" as const,
          id: p.id,
          titulo: `${p.code} · ${p.title}`,
          sub: empresa(p.client),
          href: `/propostas?q=${encodeURIComponent(p.code)}`,
        })),
        ...notas.map((n) => ({
          tipo: "anotacao" as const,
          id: n.id,
          titulo: n.content.length > 90 ? n.content.slice(0, 90) + "…" : n.content,
          sub: n.createdAt.toLocaleDateString("pt-BR"),
          href: `/anotacoes?nota=${n.id}`,
        })),
      ];
    }),
});
