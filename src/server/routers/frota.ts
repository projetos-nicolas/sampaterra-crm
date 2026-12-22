import { z } from "zod";
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../trpc";
import { MachineStatus, OperatorRole, MaintenanceCategory } from "@prisma/client";
import {
  attachDerivedStatus,
  findConflicts,
  daysBetween,
} from "../utils/machineAvailability";
import { CATEGORIA_LABEL } from "@/lib/frotaCategorias";
import {
  mesValido,
  limitesDoMes,
  diariasDeLocacoes,
  calcularOcupacao,
  diasUteisDoMes,
  mesesDoAno,
  receitaDoMes,
  receitaAjustada,
  mesAtual,
} from "../utils/ocupacao";

// ── schemas ───────────────────────────────────────────────────────────────────

const machineUpsertSchema = z.object({
  name: z.string().min(1),
  category: z.string().optional(),
  plateOrCode: z.string().optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
  year: z.number().int().optional(),
  photoPath: z.string().optional(),
  // Onde a maquina esta quando NAO esta locada. Locada, o card usa o
  // endereco da locacao ativa.
  currentLocation: z.string().optional().nullable(),
  hourMeter: z.number().int().min(0).optional().nullable(),
  notes: z.string().optional(),
  // `status` NAO entra mais aqui: e derivado das locacoes/manutencoes.
  // Para tirar de operacao use setMachineActive.
});

const maintenanceUpsertSchema = z.object({
  machineId: z.string().uuid(),
  date: z.string().datetime().optional(),
  endDate: z.string().datetime().optional().nullable(),
  immobilizes: z.boolean().optional(),
  performedBy: z.string().min(1),
  operador: z.string().optional(),
  operatorId: z.string().uuid().optional().nullable(),
  description: z.string().min(1),
  cost: z.number().min(0).optional(),
  category: z.nativeEnum(MaintenanceCategory).optional(),
  obra: z.string().optional().nullable(),
  hourMeter: z.number().int().min(0).optional().nullable(),
  photos: z.array(z.string()).optional(),
});

/** Um operador (ou ajudante) alocado na locação, com período próprio. */
const rentalOperatorSchema = z.object({
  operatorId: z.string().uuid(),
  role: z.nativeEnum(OperatorRole).default("operador"),
  startDate: z.string().datetime(),
  endDate: z.string().datetime().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const rentalUpsertSchema = z.object({
  machineId: z.string().uuid(),
  proposalId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  clientId: z.string().uuid().optional(),
  title: z.string().min(1),
  operador: z.string().optional(),
  location: z.string().optional(),
  dailyRate: z.number().min(0).optional().nullable(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  notes: z.string().optional(),
  operators: z.array(rentalOperatorSchema).optional(),
});

const preventiveUpsertSchema = z.object({
  machineId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().optional(),
  requestedBy: z.string().optional(),
  photoPath: z.string().optional().nullable(),
  dueDate: z.string().datetime().optional().nullable(),
  intervalDays: z.number().int().positive().optional().nullable(),
  category: z.nativeEnum(MaintenanceCategory).optional(),
  dueHourMeter: z.number().int().min(0).optional().nullable(),
  done: z.boolean().optional(),
});

export const frotaRouter = createTRPCRouter({
  // ── MÁQUINAS ──────────────────────────────────────────────────────────────

  listMachines: protectedProcedure
    .input(z.object({ includeInactive: z.boolean().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const now = new Date();
      const machines = await ctx.prisma.machine.findMany({
        where: input?.includeInactive ? {} : { active: true },
        include: {
          _count: { select: { maintenances: true, rentals: true } },
          // Última manutenção registrada (para o rodapé do card)
          maintenances: { orderBy: { date: "desc" }, take: 5 },
          // Locações que cobrem hoje — usadas para derivar o status
          rentals: {
            where: { startDate: { lte: now }, endDate: { gte: now } },
            include: {
              client: { select: { id: true, name: true, company: true } },
              operators: {
                include: { operator: { select: { id: true, name: true, role: true } } },
                orderBy: { startDate: "asc" },
              },
            },
            orderBy: { startDate: "asc" },
          },
        },
        orderBy: { name: "asc" },
      });

      // O status NÃO vem do banco: é calculado a partir do que ocupa a máquina
      // hoje. Registrar locação ou manutenção já reflete aqui automaticamente.
      return machines.map((m) => {
        const withStatus = attachDerivedStatus(m, now);
        const manutencaoAtiva = m.maintenances.find(
          (mt) =>
            mt.immobilizes &&
            mt.date.getTime() <= now.getTime() &&
            (mt.endDate == null || mt.endDate.getTime() >= now.getTime())
        );
        return {
          ...withStatus,
          // A manutenção que está imobilizando a máquina agora, se houver
          manutencaoAtiva: manutencaoAtiva ?? null,
          ultimaManutencao: m.maintenances[0] ?? null,
        };
      });
    }),

  getMachine: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const now = new Date();
      const machine = await ctx.prisma.machine.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          maintenances: {
            orderBy: { date: "desc" },
            include: { operator: { select: { id: true, name: true } } },
          },
          rentals: {
            orderBy: { startDate: "desc" },
            include: {
              client: { select: { id: true, name: true, company: true } },
              proposal: { select: { id: true, code: true } },
              operators: {
                include: { operator: { select: { id: true, name: true, role: true, active: true } } },
                orderBy: { startDate: "asc" },
              },
            },
          },
        },
      });

      const withStatus = attachDerivedStatus(machine, now);

      // Cada locação já vem com os dias calculados por pessoa
      const rentals = machine.rentals.map((r) => ({
        ...r,
        operators: r.operators.map((ro) => ({
          ...ro,
          dias: daysBetween(ro.startDate, ro.endDate),
        })),
      }));

      return { ...withStatus, rentals };
    }),

  createMachine: protectedProcedure
    .input(machineUpsertSchema)
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machine.create({ data: input });
    }),

  updateMachine: protectedProcedure
    .input(z.object({ id: z.string().uuid(), data: machineUpsertSchema.partial() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machine.update({
        where: { id: input.id },
        data: input.data,
      });
    }),

  setMachineActive: protectedProcedure
    .input(z.object({ id: z.string().uuid(), active: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machine.update({
        where: { id: input.id },
        data: { active: input.active },
      });
    }),

  deleteMachine: adminProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machine.delete({ where: { id: input.id } });
    }),

  // ── MANUTENÇÕES ───────────────────────────────────────────────────────────

  createMaintenance: protectedProcedure
    .input(maintenanceUpsertSchema)
    .mutation(async ({ ctx, input }) => {
      const maintenanceDate = input.date ? new Date(input.date) : new Date();

      const maintenanceEnd = input.endDate ? new Date(input.endDate) : null;

      const maintenance = await ctx.prisma.machineMaintenance.create({
        data: {
          machineId: input.machineId,
          date: maintenanceDate,
          endDate: maintenanceEnd,
          immobilizes: input.immobilizes ?? false,
          performedBy: input.performedBy,
          operador: input.operador,
          operatorId: input.operatorId ?? null,
          description: input.description,
          cost: input.cost,
          category: input.category ?? "manutencao",
          obra: input.obra ?? null,
          hourMeter: input.hourMeter ?? null,
          photos: input.photos ?? [],
        },
        include: { machine: { select: { name: true } } },
      });

      // Mantem o horimetro da maquina em dia a partir do ultimo lancamento.
      if (input.hourMeter != null) {
        await ctx.prisma.machine.update({
          where: { id: input.machineId },
          data: { hourMeter: input.hourMeter },
        });
      }

      // Se houver custo, cria automaticamente um gasto mensal do escritório
      if (input.cost != null && input.cost > 0) {
        const machineName = (maintenance as any).machine?.name ?? "Máquina";
        await ctx.prisma.officeExpense.create({
          data: {
            description: `Manutenção — ${machineName} — ${input.description}`,
            category: "manutencao",
            value: input.cost,
            referenceDate: maintenanceDate,
          },
        });
      }

      // Se a manutencao imobiliza a maquina, avisa sobre locacoes que caem no
      // mesmo periodo — nao bloqueia, so devolve o alerta para a tela mostrar.
      const conflitos = (input.immobilizes ?? false)
        ? await findConflicts(ctx.prisma as any, {
            machineId: input.machineId,
            startDate: maintenanceDate,
            endDate: maintenanceEnd,
            ignoreMaintenanceId: maintenance.id,
          })
        : [];

      return { ...maintenance, conflitos: conflitos.filter((c) => c.kind === "locacao") };
    }),

  updateMaintenance: protectedProcedure
    .input(z.object({ id: z.string().uuid(), data: maintenanceUpsertSchema.omit({ machineId: true }).partial() }))
    .mutation(async ({ ctx, input }) => {
      const { date, endDate, ...rest } = input.data;
      return ctx.prisma.machineMaintenance.update({
        where: { id: input.id },
        data: {
          ...rest,
          ...(date && { date: new Date(date) }),
          ...(endDate !== undefined && { endDate: endDate ? new Date(endDate) : null }),
        },
      });
    }),

  deleteMaintenance: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machineMaintenance.delete({ where: { id: input.id } });
    }),

  // ── LOCAÇÕES ──────────────────────────────────────────────────────────────

  listRentals: protectedProcedure
    .input(
      z.object({
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const rentals = await ctx.prisma.machineRental.findMany({
        where: {
          ...(input?.from && input?.to
            ? {
                startDate: { lte: new Date(input.to) },
                endDate: { gte: new Date(input.from) },
              }
            : {}),
        },
        include: {
          machine: { select: { id: true, name: true, category: true } },
          client: { select: { id: true, name: true, company: true } },
          proposal: { select: { id: true, code: true } },
          operators: {
            include: { operator: { select: { id: true, name: true, role: true, active: true } } },
            orderBy: { startDate: "asc" },
          },
        },
        orderBy: { startDate: "asc" },
      });

      // Marca as locacoes que colidem com outra locacao da MESMA maquina, para
      // a tela poder destacar o conflito mesmo depois de salvo.
      const porMaquina = new Map<string, typeof rentals>();
      for (const r of rentals) {
        const arr = porMaquina.get(r.machineId) ?? [];
        arr.push(r);
        porMaquina.set(r.machineId, arr);
      }

      return rentals.map((r) => {
        const irmas = porMaquina.get(r.machineId) ?? [];
        const colide = irmas.filter(
          (o) =>
            o.id !== r.id &&
            o.startDate.getTime() <= r.endDate.getTime() &&
            o.endDate.getTime() >= r.startDate.getTime()
        );
        return {
          ...r,
          operators: r.operators.map((ro) => ({
            ...ro,
            dias: daysBetween(ro.startDate, ro.endDate),
          })),
          conflitaCom: colide.map((o) => ({
            id: o.id,
            title: o.title,
            startDate: o.startDate,
            endDate: o.endDate,
          })),
        };
      });
    }),

  /**
   * Checagem sob demanda usada pelo modal de locacao: dado maquina + periodo,
   * devolve tudo que ja ocupa esse equipamento. Roda enquanto o usuario
   * preenche as datas, antes de salvar.
   */
  checkAvailability: protectedProcedure
    .input(
      z.object({
        machineId: z.string().uuid(),
        startDate: z.string().datetime(),
        endDate: z.string().datetime().optional().nullable(),
        ignoreRentalId: z.string().uuid().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const conflitos = await findConflicts(ctx.prisma as any, {
        machineId: input.machineId,
        startDate: new Date(input.startDate),
        endDate: input.endDate ? new Date(input.endDate) : null,
        ignoreRentalId: input.ignoreRentalId,
      });
      return {
        livre: conflitos.length === 0,
        conflitos,
        temManutencao: conflitos.some((c) => c.kind === "manutencao"),
        temLocacao: conflitos.some((c) => c.kind === "locacao"),
      };
    }),

  createRental: protectedProcedure
    .input(rentalUpsertSchema)
    .mutation(async ({ ctx, input }) => {
      const start = new Date(input.startDate);
      const end = new Date(input.endDate);

      // Avisa (nao bloqueia): a decisao final e do usuario, mas ele precisa
      // ver com o que esta colidindo antes de confirmar.
      const conflitos = await findConflicts(ctx.prisma as any, {
        machineId: input.machineId,
        startDate: start,
        endDate: end,
      });

      const rental = await ctx.prisma.machineRental.create({
        data: {
          machineId: input.machineId,
          proposalId: input.proposalId,
          leadId: input.leadId,
          clientId: input.clientId,
          title: input.title,
          operador: input.operador,
          location: input.location,
          dailyRate: input.dailyRate ?? null,
          startDate: start,
          endDate: end,
          notes: input.notes,
          ...(input.operators?.length
            ? {
                operators: {
                  create: input.operators.map((o) => ({
                    operatorId: o.operatorId,
                    role: o.role,
                    startDate: new Date(o.startDate),
                    endDate: o.endDate ? new Date(o.endDate) : null,
                    notes: o.notes ?? null,
                  })),
                },
              }
            : {}),
        },
        include: {
          operators: { include: { operator: { select: { id: true, name: true } } } },
        },
      });

      return { ...rental, conflitos };
    }),

  updateRental: protectedProcedure
    .input(z.object({ id: z.string().uuid(), data: rentalUpsertSchema.partial() }))
    .mutation(async ({ ctx, input }) => {
      const { startDate, endDate, operators, ...rest } = input.data;

      const atual = await ctx.prisma.machineRental.findUniqueOrThrow({
        where: { id: input.id },
        select: { machineId: true, startDate: true, endDate: true },
      });

      const novoInicio = startDate ? new Date(startDate) : atual.startDate;
      const novoFim = endDate ? new Date(endDate) : atual.endDate;

      const conflitos = await findConflicts(ctx.prisma as any, {
        machineId: rest.machineId ?? atual.machineId,
        startDate: novoInicio,
        endDate: novoFim,
        ignoreRentalId: input.id,
      });

      // A lista de operadores e substituida por inteiro quando enviada:
      // o modal manda sempre o estado completo da alocacao.
      const rental = await ctx.prisma.$transaction(async (tx) => {
        if (operators !== undefined) {
          await tx.rentalOperator.deleteMany({ where: { rentalId: input.id } });
        }
        return tx.machineRental.update({
          where: { id: input.id },
          data: {
            ...rest,
            ...(startDate && { startDate: novoInicio }),
            ...(endDate && { endDate: novoFim }),
            ...(operators?.length
              ? {
                  operators: {
                    create: operators.map((o) => ({
                      operatorId: o.operatorId,
                      role: o.role,
                      startDate: new Date(o.startDate),
                      endDate: o.endDate ? new Date(o.endDate) : null,
                      notes: o.notes ?? null,
                    })),
                  },
                }
              : {}),
          },
          include: {
            operators: { include: { operator: { select: { id: true, name: true } } } },
          },
        });
      });

      return { ...rental, conflitos };
    }),

  deleteRental: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machineRental.delete({ where: { id: input.id } });
    }),

  // Propostas fechadas (aprovadas) para vincular a uma locação
  getClosedProposalsForSelect: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.proposal.findMany({
      where: { status: "aprovada" },
      select: {
        id: true,
        code: true,
        title: true,
        leadId: true,
        clientId: true,
        client: { select: { id: true, name: true, company: true } },
      },
      orderBy: { approvedAt: "desc" },
    });
  }),

  // ── MANUTENÇÕES PREVENTIVAS ───────────────────────────────────────────────

  listPreventiveMaintenances: protectedProcedure
    .input(z.object({ machineId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      return ctx.prisma.machinePreventiveMaintenance.findMany({
        where: { machineId: input.machineId },
        orderBy: [{ done: "asc" }, { dueDate: "asc" }],
      });
    }),

  createPreventiveMaintenance: protectedProcedure
    .input(preventiveUpsertSchema)
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machinePreventiveMaintenance.create({
        data: {
          machineId: input.machineId,
          title: input.title,
          description: input.description,
          requestedBy: input.requestedBy,
          photoPath: input.photoPath ?? null,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          intervalDays: input.intervalDays ?? null,
          done: input.done ?? false,
        },
      });
    }),

  updatePreventiveMaintenance: protectedProcedure
    .input(z.object({
      id: z.string().uuid(),
      data: preventiveUpsertSchema.omit({ machineId: true }).partial(),
    }))
    .mutation(async ({ ctx, input }) => {
      const { dueDate, done, ...rest } = input.data;
      return ctx.prisma.machinePreventiveMaintenance.update({
        where: { id: input.id },
        data: {
          ...rest,
          ...(dueDate !== undefined && { dueDate: dueDate ? new Date(dueDate) : null }),
          ...(done !== undefined && {
            done,
            doneAt: done ? new Date() : null,
          }),
        },
      });
    }),

  deletePreventiveMaintenance: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.machinePreventiveMaintenance.delete({ where: { id: input.id } });
    }),

  // ── OCUPAÇÃO MENSAL ───────────────────────────────────────────────────────

  /**
   * Ocupação de todas as máquinas num mês.
   *
   * O percentual sai das locações registradas; a tabela machine_occupancy só
   * entra quando houve correção manual daquele mês (meio período, sábado,
   * turno extra). Ver src/server/utils/ocupacao.ts.
   */
  ocupacaoDoMes: protectedProcedure
    .input(z.object({ month: z.string().refine(mesValido, "Mês inválido (use AAAA-MM).") }))
    .query(async ({ ctx, input }) => {
      const { inicio, fim } = limitesDoMes(input.month);
      // 100% = todos os dias úteis deste mês, para mês cheio bater redondo
      const base = diasUteisDoMes(input.month);

      const [machines, correcoes] = await Promise.all([
        ctx.prisma.machine.findMany({
          where: { active: true },
          select: {
            id: true,
            rentals: {
              where: { startDate: { lte: fim }, endDate: { gte: inicio } },
              select: { startDate: true, endDate: true, title: true },
              orderBy: { startDate: "asc" },
            },
          },
        }),
        ctx.prisma.machineOccupancy.findMany({ where: { month: input.month } }),
      ]);

      const porMaquina = new Map(correcoes.map((c) => [c.machineId, c]));

      return machines.map((m) => {
        const correcao = porMaquina.get(m.id);
        const ocupacao = correcao
          ? calcularOcupacao(Number(correcao.diarias), Number(correcao.horas), true, base)
          : calcularOcupacao(diariasDeLocacoes(m.rentals, input.month), 0, false, base);

        return {
          machineId: m.id,
          ...ocupacao,
          // Diárias que o calendário mostra, para a tela comparar com a correção
          diariasCalculadas: diariasDeLocacoes(m.rentals, input.month),
          obra: correcao?.obra ?? m.rentals[0]?.title ?? null,
          notes: correcao?.notes ?? null,
        };
      });
    }),

  /** Grava (ou atualiza) a correção manual de um mês. */
  salvarOcupacao: protectedProcedure
    .input(
      z.object({
        machineId: z.string().uuid(),
        month: z.string().refine(mesValido, "Mês inválido (use AAAA-MM)."),
        diarias: z.number().min(0).max(366),
        horas: z.number().min(0).max(1000),
        obra: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { machineId, month, ...dados } = input;
      return ctx.prisma.machineOccupancy.upsert({
        where: { machineId_month: { machineId, month } },
        create: { machineId, month, ...dados },
        update: dados,
      });
    }),

  /** Apaga a correção e devolve o mês ao cálculo automático. */
  limparOcupacao: protectedProcedure
    .input(
      z.object({
        machineId: z.string().uuid(),
        month: z.string().refine(mesValido, "Mês inválido (use AAAA-MM)."),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.prisma.machineOccupancy.deleteMany({
        where: { machineId: input.machineId, month: input.month },
      });
      return { ok: true };
    }),

  // ── CUSTOS ────────────────────────────────────────────────────────────────

  /**
   * Lançamento rápido de um gasto da máquina numa obra.
   *
   * Grava na mesma tabela das manutenções, separado por categoria: troca de
   * óleo é manutenção e custo ao mesmo tempo, e em duas tabelas o usuário
   * nunca saberia onde procurar. `immobilizes` fica false — lançar um
   * abastecimento não pode tirar a máquina de operação.
   */
  lancarCusto: protectedProcedure
    .input(
      z.object({
        machineId: z.string().uuid(),
        category: z.nativeEnum(MaintenanceCategory),
        date: z.string().datetime(),
        cost: z.number().min(0),
        obra: z.string().optional().nullable(),
        description: z.string().optional().nullable(),
        hourMeter: z.number().int().min(0).optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const quando = new Date(input.date);
      const quem = ctx.session.user.name ?? ctx.session.user.email ?? "—";

      const lancamento = await ctx.prisma.machineMaintenance.create({
        data: {
          machineId: input.machineId,
          date: quando,
          endDate: null,
          immobilizes: false,
          performedBy: quem,
          description: input.description?.trim() || CATEGORIA_LABEL[input.category],
          category: input.category,
          obra: input.obra?.trim() || null,
          cost: input.cost,
          hourMeter: input.hourMeter ?? null,
          photos: [],
        },
        include: { machine: { select: { name: true } } },
      });

      if (input.hourMeter != null) {
        await ctx.prisma.machine.update({
          where: { id: input.machineId },
          data: { hourMeter: input.hourMeter },
        });
      }

      // Espelha no caixa do escritório, igual ao que createMaintenance faz.
      if (input.cost > 0) {
        await ctx.prisma.officeExpense.create({
          data: {
            description: `${CATEGORIA_LABEL[input.category]} — ${lancamento.machine.name}` +
              (input.obra ? ` — ${input.obra}` : ""),
            category: "manutencao",
            value: input.cost,
            referenceDate: quando,
          },
        });
      }

      return lancamento;
    }),

  /** Lançamentos filtrados, com a soma do período. */
  listCustos: protectedProcedure
    .input(
      z.object({
        machineId: z.string().uuid().optional(),
        month: z.string().refine(mesValido, "Mês inválido (use AAAA-MM).").optional(),
        category: z.nativeEnum(MaintenanceCategory).optional(),
        /** true = só o que tem valor lançado. */
        somenteComCusto: z.boolean().default(true),
      })
    )
    .query(async ({ ctx, input }) => {
      const periodo = input.month ? limitesDoMes(input.month) : null;

      const itens = await ctx.prisma.machineMaintenance.findMany({
        where: {
          ...(input.machineId ? { machineId: input.machineId } : {}),
          ...(input.category ? { category: input.category } : {}),
          ...(input.somenteComCusto ? { cost: { gt: 0 } } : {}),
          ...(periodo ? { date: { gte: periodo.inicio, lte: periodo.fim } } : {}),
        },
        include: { machine: { select: { id: true, name: true, plateOrCode: true } } },
        orderBy: { date: "desc" },
      });

      const total = itens.reduce((soma, i) => soma + Number(i.cost ?? 0), 0);
      return { itens, total, quantidade: itens.length };
    }),

  // ── DESEMPENHO ANUAL ──────────────────────────────────────────────────────

  /**
   * Resumo de um ano inteiro: quanto a máquina rodou, faturou e custou,
   * mês a mês.
   *
   * Receita = dias trabalhados × diária da locação. Custo = tudo que foi
   * lançado em machine_maintenances com valor. Locação registrada sem diária
   * entra como receita zero e é contada em `locacoesSemPreco`, para a tela
   * avisar em vez de mostrar um lucro que não é verdade.
   */
  desempenhoAnual: protectedProcedure
    .input(
      z.object({
        year: z.number().int().min(2000).max(2100),
        /** Sem isto, devolve todas as máquinas ativas. */
        machineId: z.string().uuid().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const inicioAno = new Date(Date.UTC(input.year, 0, 1, 0, 0, 0));
      const fimAno = new Date(Date.UTC(input.year, 11, 31, 23, 59, 59));
      const meses = mesesDoAno(input.year);

      const machines = await ctx.prisma.machine.findMany({
        where: input.machineId ? { id: input.machineId } : { active: true },
        select: {
          id: true,
          name: true,
          brand: true,
          model: true,
          plateOrCode: true,
          category: true,
          photoPath: true,
          rentals: {
            where: { startDate: { lte: fimAno }, endDate: { gte: inicioAno } },
            select: { startDate: true, endDate: true, dailyRate: true, title: true },
          },
          maintenances: {
            where: { date: { gte: inicioAno, lte: fimAno } },
            select: { date: true, cost: true, category: true, description: true },
          },
          occupancies: { where: { month: { startsWith: `${input.year}-` } } },
        },
        orderBy: { name: "asc" },
      });

      return machines.map((m) => {
        const correcoes = new Map(m.occupancies.map((o) => [o.month, o]));

        const linhas = meses.map((mes) => {
          const base = diasUteisDoMes(mes);
          const diariasCalculadas = diariasDeLocacoes(m.rentals, mes);
          const correcao = correcoes.get(mes);

          const diarias = correcao
            ? Number(correcao.diarias) + Number(correcao.horas) / 8
            : diariasCalculadas;

          const bruta = receitaDoMes(
            m.rentals.map((r) => ({
              startDate: r.startDate,
              endDate: r.endDate,
              dailyRate: r.dailyRate == null ? null : Number(r.dailyRate),
            })),
            mes
          );

          const receita = correcao
            ? receitaAjustada(bruta.receita, diariasCalculadas, diarias)
            : bruta.receita;

          const custo = m.maintenances
            .filter((mt) => mt.date.toISOString().slice(0, 7) === mes)
            .reduce((soma, mt) => soma + Number(mt.cost ?? 0), 0);

          return {
            month: mes,
            base,
            diarias: Math.round(diarias * 100) / 100,
            percentual: Math.round((diarias / (base || 1)) * 1000) / 10,
            manual: !!correcao,
            receita: Math.round(receita * 100) / 100,
            custo: Math.round(custo * 100) / 100,
            resultado: Math.round((receita - custo) * 100) / 100,
          };
        });

        const soma = (campo: "diarias" | "receita" | "custo" | "resultado") =>
          Math.round(linhas.reduce((t, l) => t + l[campo], 0) * 100) / 100;

        const diariasAno = soma("diarias");
        const baseAno = meses.reduce((t, mes) => t + diasUteisDoMes(mes), 0);
        const custoAno = soma("custo");

        return {
          machineId: m.id,
          nome: [m.name, [m.brand, m.model].map((x) => x?.trim()).filter(Boolean).join(" ")]
            .filter(Boolean)
            .join(" · "),
          codigo: m.name,
          placa: m.plateOrCode,
          categoria: m.category,
          photoPath: m.photoPath,
          meses: linhas,
          totais: {
            diarias: diariasAno,
            receita: soma("receita"),
            custo: custoAno,
            resultado: soma("resultado"),
            /** Quanto custou cada diária trabalhada — eficiência, não lucro. */
            custoPorDiaria: diariasAno > 0 ? Math.round((custoAno / diariasAno) * 100) / 100 : null,
            ocupacaoMedia: Math.round((diariasAno / (baseAno || 1)) * 1000) / 10,
            diasUteisDoAno: baseAno,
          },
          /** Locações do ano sem diária preenchida — a receita está incompleta. */
          locacoesSemPreco: m.rentals.filter((r) => r.dailyRate == null).length,
          totalLocacoes: m.rentals.length,
        };
      });
    }),

  // ── RESUMO E LINHA DO TEMPO ───────────────────────────────────────────────

  /**
   * Manutenções que tiram a máquina de operação dentro de um período — as
   * faixas listradas da linha do tempo de Locação.
   */
  manutencoesNoPeriodo: protectedProcedure
    .input(z.object({ from: z.string().datetime(), to: z.string().datetime() }))
    .query(async ({ ctx, input }) => {
      const de = new Date(input.from);
      const ate = new Date(input.to);
      return ctx.prisma.machineMaintenance.findMany({
        where: {
          immobilizes: true,
          date: { lte: ate },
          OR: [{ endDate: null }, { endDate: { gte: de } }],
        },
        select: { id: true, machineId: true, date: true, endDate: true, description: true, category: true },
        orderBy: { date: "asc" },
      });
    }),

  /**
   * Resumo da frota: o que está acontecendo agora e o que pede atenção.
   *
   * Tudo calculado a partir de locações, manutenções e preventivas já
   * registradas — nada aqui precisa ser preenchido à parte.
   */
  resumo: protectedProcedure.query(async ({ ctx }) => {
    const agora = new Date();
    const DIA = 86_400_000;
    const emDias = (d: Date) => Math.ceil((d.getTime() - agora.getTime()) / DIA);
    const mes = mesAtual(agora);
    const { inicio: inicioMes, fim: fimMes } = limitesDoMes(mes);
    const inicioAno = new Date(Date.UTC(agora.getFullYear(), 0, 1));
    const fimAno = new Date(Date.UTC(agora.getFullYear(), 11, 31, 23, 59, 59));

    const [maquinas, custosAno, preventivas, correcoesMes] = await Promise.all([
      ctx.prisma.machine.findMany({
        select: {
          id: true, name: true, brand: true, model: true, category: true, photoPath: true,
          currentLocation: true, active: true, hourMeter: true,
          rentals: {
            select: {
              id: true, title: true, location: true, startDate: true, endDate: true, dailyRate: true,
              client: { select: { name: true, company: true } },
            },
            orderBy: { startDate: "asc" },
          },
          maintenances: {
            where: { immobilizes: true, OR: [{ endDate: null }, { endDate: { gte: new Date(agora.getTime() - 30 * DIA) } }] },
            select: { id: true, description: true, date: true, endDate: true },
            orderBy: { date: "desc" },
          },
        },
        orderBy: { name: "asc" },
      }),
      ctx.prisma.machineMaintenance.groupBy({
        by: ["category"],
        where: { date: { gte: inicioAno, lte: fimAno }, cost: { gt: 0 } },
        _sum: { cost: true },
      }),
      ctx.prisma.machinePreventiveMaintenance.findMany({
        where: { done: false },
        select: { id: true, machineId: true, title: true, dueDate: true, dueHourMeter: true },
      }),
      ctx.prisma.machineOccupancy.findMany({ where: { month: mes } }),
    ]);

    const rotulo = (m: { name: string; brand: string | null; model: string | null }) =>
      [m.name, [m.brand, m.model].map((x) => x?.trim()).filter(Boolean).join(" ")].filter(Boolean).join(" · ");
    const cliente = (c: { name: string; company: string | null } | null) => (c ? c.company || c.name : null);
    const base = (m: (typeof maquinas)[number]) => ({
      id: m.id, nome: rotulo(m), codigo: m.name, categoria: m.category, photoPath: m.photoPath,
    });

    const trabalhando: any[] = [];
    const disponiveis: any[] = [];
    const alertas: { nivel: "urgente" | "aviso" | "info"; texto: string; machineId?: string }[] = [];
    let locadas = 0, manutencao = 0, inativas = 0;

    for (const m of maquinas) {
      if (!m.active) { inativas++; continue; }

      const loc = m.rentals.find((r) => r.startDate <= agora && r.endDate >= agora);
      const man = m.maintenances.find((mt) => mt.date <= agora && (mt.endDate == null || mt.endDate >= agora));
      const proxima = m.rentals.find((r) => r.startDate > agora) ?? null;
      const ultimaFim = m.rentals.filter((r) => r.endDate < agora).map((r) => r.endDate).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

      if (man) {
        manutencao++;
        trabalhando.push({
          maquina: base(m), tipo: "manutencao", titulo: man.description, local: "Oficina",
          cliente: null, inicio: man.date, fim: man.endDate,
          proxima: proxima ? { titulo: proxima.title, inicio: proxima.startDate } : null,
        });
        if (man.endDate) {
          const n = emDias(man.endDate);
          if (n <= 7) alertas.push({ nivel: "info", machineId: m.id,
            texto: `${m.name} volta da manutenção ${n <= 0 ? "hoje" : `em ${n} dia(s)`} (${man.endDate.toLocaleDateString("pt-BR", { timeZone: "UTC" })}).` });
        } else {
          alertas.push({ nivel: "aviso", machineId: m.id, texto: `${m.name} está em manutenção sem previsão de término.` });
        }
      } else if (loc) {
        locadas++;
        trabalhando.push({
          maquina: base(m), tipo: "locacao", titulo: loc.title, local: loc.location, cliente: cliente(loc.client),
          inicio: loc.startDate, fim: loc.endDate,
          proxima: proxima ? { titulo: proxima.title, inicio: proxima.startDate } : null,
        });
        const n = emDias(loc.endDate);
        if (n <= 10) alertas.push({ nivel: proxima ? "info" : "aviso", machineId: m.id,
          texto: `${m.name} termina a locação em ${loc.title} ${n <= 0 ? "hoje" : `em ${n} dia(s)`}` +
            (proxima ? ` — próxima: ${proxima.title}.` : " — ainda sem próximo cliente.") });
      } else {
        disponiveis.push({
          maquina: base(m), ondeEsta: m.currentLocation, ultimaLocacao: ultimaFim,
          proxima: proxima ? { titulo: proxima.title, inicio: proxima.startDate } : null,
        });
      }
    }

    // Preventivas: vencidas por data ou por horímetro, e as que vencem em 7 dias
    const porId = new Map(maquinas.map((m) => [m.id, m]));
    for (const p of preventivas) {
      const m = porId.get(p.machineId);
      if (!m || !m.active) continue;
      const porHora = p.dueHourMeter != null && m.hourMeter != null && m.hourMeter >= p.dueHourMeter;
      if (p.dueDate && p.dueDate < agora) {
        alertas.push({ nivel: "urgente", machineId: m.id, texto: `Preventiva vencida na ${m.name}: ${p.title}.` });
      } else if (porHora) {
        alertas.push({ nivel: "urgente", machineId: m.id, texto: `Preventiva por horímetro na ${m.name}: ${p.title} (${m.hourMeter} h).` });
      } else if (p.dueDate && emDias(p.dueDate) <= 7) {
        alertas.push({ nivel: "aviso", machineId: m.id,
          texto: `Preventiva da ${m.name} vence em ${emDias(p.dueDate)} dia(s): ${p.title}.` });
      }
    }

    const semPreco = maquinas.reduce(
      (t, m) => t + m.rentals.filter((r) => r.dailyRate == null && r.endDate >= inicioAno && r.startDate <= fimAno).length, 0);
    if (semPreco > 0) alertas.push({ nivel: "aviso",
      texto: `${semPreco} locação(ões) de ${agora.getFullYear()} sem valor da diária — a receita do Desempenho fica incompleta.` });

    const paradas = disponiveis.filter((d) => !d.ultimaLocacao || emDias(d.ultimaLocacao) < -30).length;
    if (paradas > 0) alertas.push({ nivel: "info",
      texto: `${paradas} máquina(s) sem locação há mais de 30 dias.` });

    const ordemNivel = { urgente: 0, aviso: 1, info: 2 } as const;
    alertas.sort((a, b) => ordemNivel[a.nivel] - ordemNivel[b.nivel]);

    // O mês corrente em números (mesma regra do Desempenho)
    const correcao = new Map(correcoesMes.map((c) => [c.machineId, c]));
    const baseMes = diasUteisDoMes(mes);
    let diarias = 0, receita = 0;
    for (const m of maquinas.filter((x) => x.active)) {
      const doMes = m.rentals.filter((r) => r.startDate <= fimMes && r.endDate >= inicioMes);
      const calc = diariasDeLocacoes(doMes, mes);
      const bruta = receitaDoMes(doMes.map((r) => ({ startDate: r.startDate, endDate: r.endDate,
        dailyRate: r.dailyRate == null ? null : Number(r.dailyRate) })), mes).receita;
      const c = correcao.get(m.id);
      const real = c ? Number(c.diarias) + Number(c.horas) / 8 : calc;
      diarias += real;
      receita += c ? receitaAjustada(bruta, calc, real) : bruta;
    }
    const ativas = maquinas.filter((m) => m.active).length;
    const custoMes = await ctx.prisma.machineMaintenance.aggregate({
      where: { date: { gte: inicioMes, lte: fimMes }, cost: { gt: 0 } },
      _sum: { cost: true },
    });

    const custosPorCategoria = custosAno
      .map((c) => ({ category: c.category, total: Number(c._sum.cost ?? 0) }))
      .sort((a, b) => b.total - a.total);

    return {
      contagem: { locadas, disponiveis: disponiveis.length, manutencao, inativas, total: maquinas.length },
      trabalhando: trabalhando.sort((a, b) => (a.fim ? new Date(a.fim).getTime() : Infinity) - (b.fim ? new Date(b.fim).getTime() : Infinity)),
      disponiveis,
      alertas,
      mes: {
        month: mes,
        diarias: Math.round(diarias * 100) / 100,
        base: baseMes * (ativas || 1),
        ocupacao: Math.round((diarias / ((baseMes * ativas) || 1)) * 1000) / 10,
        receita: Math.round(receita * 100) / 100,
        custo: Number(custoMes._sum.cost ?? 0),
      },
      custosPorCategoria,
    };
  }),
});
