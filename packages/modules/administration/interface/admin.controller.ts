import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "@ibm/platform";
import { AdminGuard, CurrentPrincipal, SessionGuard, type Principal } from "../../identity/index.js";
import { AdminTools } from "../application/admin-tools.js";
import { Dashboard } from "../application/metrics.js";

export const DASHBOARD = Symbol.for("ibm.administration.Dashboard");
export const ADMIN_TOOLS = Symbol.for("ibm.administration.AdminTools");

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const metricsQuery = z.object({ from: day.optional(), to: day.optional() }).strict();
const usersQuery = z.object({ q: z.string().max(100).optional(), role: z.enum(["AUTHOR", "ILLUSTRATOR", "ADMINISTRATOR"]).optional() }).strict();
const kind = z.enum(["styles", "genres", "age-groups"]);
const addSchema = z.object({ name: z.string().trim().min(1).max(120), sortOrder: z.number().int().min(0).max(10_000).optional() }).strict();
const updateSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), active: z.boolean().optional(), sortOrder: z.number().int().min(0).max(10_000).optional() }).strict();

/** /admin/metrics, /admin/users, /admin/reference/*: administrators with MFA (SDD 5.1). */
@Controller("admin")
@UseGuards(SessionGuard, AdminGuard)
export class AdminController {
  constructor(@Inject(DASHBOARD) private readonly dashboard: Dashboard, @Inject(ADMIN_TOOLS) private readonly tools: AdminTools) {}

  /** Defaults to the last 30 days. */
  @Get("metrics")
  metrics(@Query() query: unknown) {
    const q = parseInput(metricsQuery, query);
    const to = q.to ?? new Date().toISOString().slice(0, 10);
    const from = q.from ?? new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
    return this.dashboard.metrics(from, to);
  }

  @Get("users")
  async users(@Query() query: unknown) {
    const q = parseInput(usersQuery, query);
    return { items: (await this.tools.searchUsers(q.q ?? null, q.role ?? null)).map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })) };
  }

  @Get("reference/:kind")
  async reference(@Param("kind") k: string) {
    return { items: await this.tools.listReference(parseInput(kind, k)) };
  }

  @Post("reference/:kind")
  @HttpCode(201)
  add(@CurrentPrincipal() p: Principal, @Param("kind") k: string, @Body() body: unknown) {
    const b = parseInput(addSchema, body);
    return this.tools.addReference(p.userId, parseInput(kind, k), b.name, b.sortOrder);
  }

  @Patch("reference/:kind/:id")
  @HttpCode(204)
  async update(@CurrentPrincipal() p: Principal, @Param("kind") k: string, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.tools.updateReference(p.userId, parseInput(kind, k), id, parseInput(updateSchema, body));
  }
}
