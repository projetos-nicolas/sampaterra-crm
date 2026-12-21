/**
 * Anotações do CRM — escritas ou ditadas.
 *
 * Uma anotação pode ficar solta ou ligada a um cliente, lead, máquina ou
 * projeto. O ditado acontece no navegador (Web Speech, sem custo); aqui só
 * chega o texto, com a marca de que veio de voz.
 */

import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { TRPCError } from "@trpc/server";

const vinculoSchema = z.object({
  clientId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  machineId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
});

const incluir = {
  client: { select: { id: true, name: true, company: true } },
  lead: { select: { id: true, title: true } },
  machine: { select: { id: true, name: true, brand: true, model: true } },
  project: { select: { id: true, name: true, code: true } },
} as const;

export const anotacoesRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          q: z.string().optional(),
          vinculo: z.enum(["todos", "cliente", "lead", "maquina", "projeto", "solta"]).default("todos"),
          clientId: z.string().uuid().optional(),
          leadId: z.string().uuid().optional(),
          machineId: z.string().uuid().optional(),
          projectId: z.string().uuid().optional(),
          limit: z.number().int().min(1).max(500).default(200),
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      const i = input ?? { vinculo: "todos" as const, limit: 200 };
      const q = i.q?.trim();

      const porVinculo =
        i.vinculo === "cliente" ? { clientId: { not: null } } :
        i.vinculo === "lead" ? { leadId: { not: null } } :
        i.vinculo === "maquina" ? { machineId: { not: null } } :
        i.vinculo === "projeto" ? { projectId: { not: null } } :
        i.vinculo === "solta" ? { clientId: null, leadId: null, machineId: null, projectId: null } :
        {};

      return ctx.prisma.note.findMany({
        where: {
          ...porVinculo,
          ...(i.clientId ? { clientId: i.clientId } : {}),
          ...(i.leadId ? { leadId: i.leadId } : {}),
          ...(i.machineId ? { machineId: i.machineId } : {}),
          ...(i.projectId ? { projectId: i.projectId } : {}),
          ...(q ? { content: { contains: q, mode: "insensitive" as const } } : {}),
        },
        include: incluir,
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        take: i.limit,
      });
    }),

  create: protectedProcedure
    .input(
      vinculoSchema.extend({
        content: z.string().trim().min(1, "A anotação está vazia.").max(10000),
        source: z.enum(["texto", "voz"]).default("texto"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const u = ctx.session.user as { id?: string; name?: string | null; email?: string | null };
      return ctx.prisma.note.create({
        data: {
          content: input.content,
          source: input.source,
          authorId: u.id ?? null,
          authorName: u.name ?? u.email ?? null,
          clientId: input.clientId ?? null,
          leadId: input.leadId ?? null,
          machineId: input.machineId ?? null,
          projectId: input.projectId ?? null,
        },
        include: incluir,
      });
    }),

  update: protectedProcedure
    .input(
      vinculoSchema.extend({
        id: z.string().uuid(),
        content: z.string().trim().min(1).max(10000).optional(),
        pinned: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...dados } = input;
      const existe = await ctx.prisma.note.findUnique({ where: { id }, select: { id: true } });
      if (!existe) throw new TRPCError({ code: "NOT_FOUND", message: "Anotação não encontrada." });
      return ctx.prisma.note.update({ where: { id }, data: dados, include: incluir });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.prisma.note.delete({ where: { id: input.id } });
      return { ok: true };
    }),

  /** Listas curtas para os seletores de vínculo. */
  opcoesVinculo: protectedProcedure.query(async ({ ctx }) => {
    const [clientes, leads, maquinas, projetos] = await Promise.all([
      ctx.prisma.client.findMany({ select: { id: true, name: true, company: true }, orderBy: { name: "asc" } }),
      ctx.prisma.lead.findMany({
        where: { status: { notIn: ["perdido", "proposta_declinada"] } },
        select: { id: true, title: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      ctx.prisma.machine.findMany({
        where: { active: true },
        select: { id: true, name: true, plateOrCode: true, brand: true, model: true },
        orderBy: { name: "asc" },
      }),
      ctx.prisma.project.findMany({ select: { id: true, name: true, code: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    ]);
    return { clientes, leads, maquinas, projetos };
  }),
});
