import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseInput, RATE_LIMITS, RATE_LIMITER, type RateLimiter } from "@ibm/platform";
import { moneyFromJson, moneyToJson, SUPPORTED_CURRENCIES, ValidationError } from "@ibm/shared";
import { CurrentPrincipal, OptionalPrincipal, OptionalSessionGuard, SessionGuard, type Principal } from "../../identity/index.js";
import type { ProjectDetails, ProjectRecord } from "../application/ports.js";
import { Projects } from "../application/projects.js";
import { DEFAULT_PAGE, ProjectDiscovery, type ProjectView } from "../application/discovery.js";

export const PROJECTS = Symbol.for("ibm.projects.Projects");
export const PROJECT_DISCOVERY = Symbol.for("ibm.projects.ProjectDiscovery");

const money = z.object({ amountMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), currency: z.enum(SUPPORTED_CURRENCIES) }).strict();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date such as 2027-03-31.").refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Use a real date.");

const details = {
  title: z.string().trim().min(3).max(120),
  publicSummary: z.string().trim().min(10).max(500),
  brief: z.string().trim().min(20).max(10000),
  ageGroupId: z.string().uuid(),
  genreId: z.string().uuid(),
  styleIds: z.array(z.string().uuid()).max(10),
  pageCount: z.number().int(),
  budgetMin: money,
  budgetMax: money,
  deadline: isoDate,
  visibility: z.enum(["PUBLIC", "PRIVATE"]),
};

const createSchema = z.object(details).strict();
const patchSchema = z.object(details).partial().strict();

interface Reply {
  header(name: string, value: string): Reply;
}

function fromJson<T extends { budgetMin?: z.infer<typeof money>; budgetMax?: z.infer<typeof money> }>(b: T) {
  const { budgetMin, budgetMax, ...rest } = b;
  return {
    ...rest,
    ...(budgetMin ? { budgetMin: moneyFromJson(budgetMin)! } : {}),
    ...(budgetMax ? { budgetMax: moneyFromJson(budgetMax)! } : {}),
  };
}

export function projectToJson(p: ProjectRecord) {
  return {
    id: p.id,
    authorId: p.authorId,
    title: p.title,
    publicSummary: p.publicSummary,
    brief: p.brief,
    ageGroupId: p.ageGroupId,
    genreId: p.genreId,
    styleIds: p.styleIds,
    pageCount: p.pageCount,
    budgetMin: moneyToJson(p.budgetMin),
    budgetMax: moneyToJson(p.budgetMax),
    deadline: p.deadline,
    visibility: p.visibility,
    status: p.status,
    moderationStatus: p.moderationStatus,
    closeReason: p.closeReason,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    version: p.version,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

const listQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).optional(),
    cursor: z.string().max(200).optional(),
    styleId: z.string().uuid().optional(),
    genreId: z.string().uuid().optional(),
    ageGroupId: z.string().uuid().optional(),
    q: z.string().trim().min(1).max(100).optional(),
    budgetUpTo: z.coerce.number().int().min(0).optional(),
    currency: z.string().length(3).optional(),
    seed: z.string().max(64).optional(),
  })
  .strict();

/** What a caller sees of a project (FR-PROJ-04): the teaser omits the full brief and private state. */
export function viewToJson(v: ProjectView) {
  const p = v.project;
  const teaser = {
    id: p.id,
    access: v.access,
    authorName: v.authorName,
    title: p.title,
    publicSummary: p.publicSummary,
    ageGroupId: p.ageGroupId,
    genreId: p.genreId,
    styleIds: p.styleIds,
    pageCount: p.pageCount,
    budgetMin: moneyToJson(p.budgetMin),
    budgetMax: moneyToJson(p.budgetMax),
    deadline: p.deadline,
    status: p.status,
    publishedAt: p.publishedAt?.toISOString() ?? null,
  };
  if (v.access === "teaser") return teaser;
  if (v.access === "full") return { ...teaser, brief: p.brief };
  return { ...projectToJson(p), access: v.access, authorName: v.authorName };
}

function parseIfMatch(h: string | undefined): number | null {
  if (!h) return null;
  const m = /^(?:W\/)?"?(\d+)"?$/.exec(h.trim());
  if (!m) throw new ValidationError([{ field: "If-Match", message: "Send the ETag you received." }]);
  return Number(m[1]);
}

/** Projects API (SDD 5.1): create, read, edit drafts and publish (FR-PROJ-01, FR-PROJ-02). */
@Controller()
export class ProjectsController {
  constructor(
    @Inject(PROJECTS) private readonly projects: Projects,
    @Inject(PROJECT_DISCOVERY) private readonly discovery: ProjectDiscovery,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
  ) {}

  /** Public open projects, newest first; a teaser for everyone (FR-PROJ-04, SDD 11.1). */
  @Get("projects")
  @UseGuards(OptionalSessionGuard)
  async list(@Query() query: unknown) {
    const q = parseInput(listQuery, query);
    const r = await this.discovery.list({ styleId: q.styleId, genreId: q.genreId, ageGroupId: q.ageGroupId, q: q.q, budgetMaxAtMost: q.budgetUpTo, currency: q.currency, seed: q.seed }, q.limit ?? DEFAULT_PAGE, q.cursor);
    return { items: r.items.map(viewToJson), nextCursor: r.nextCursor, fx: r.fx };
  }

  @Post("projects")
  @UseGuards(SessionGuard)
  @HttpCode(201)
  async create(@CurrentPrincipal() p: Principal, @Body() body: unknown, @Res({ passthrough: true }) reply: Reply) {
    const input = parseInput(createSchema, body);
    await this.limiter.enforce(`project:author:${p.userId}`, RATE_LIMITS.projectCreation);
    const created = await this.projects.create(p, fromJson(input) as ProjectDetails);
    reply.header("etag", `"${created.version}"`);
    reply.header("location", `/api/v1/projects/${created.id}`);
    return projectToJson(created);
  }

  @Get("me/projects")
  @UseGuards(SessionGuard)
  async mine(@CurrentPrincipal() p: Principal) {
    return { items: (await this.projects.listMine(p)).map(projectToJson) };
  }

  /** Owner: everything; approved illustrator: full brief; anyone else: teaser; else 404 (FR-PROJ-04). */
  @Get("projects/:id")
  @UseGuards(OptionalSessionGuard)
  async get(@OptionalPrincipal() p: Principal | null, @Param("id", ParseUUIDPipe) id: string, @Res({ passthrough: true }) reply: Reply) {
    const view = await this.discovery.view(p, id);
    if (view.access === "owner") reply.header("etag", `"${view.project.version}"`);
    return viewToJson(view);
  }

  /** FR-PROJ-03: the owner's view of a published project's edit history. */
  @Get("projects/:id/versions")
  @UseGuards(SessionGuard)
  async versions(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string) {
    return { items: (await this.projects.history(p, id)).map((v) => ({ versionNumber: v.versionNumber, changedFields: v.changedFields, isMaterial: v.isMaterial, createdAt: v.createdAt.toISOString() })) };
  }

  @Patch("projects/:id")
  @UseGuards(SessionGuard)
  async edit(
    @CurrentPrincipal() p: Principal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Headers("if-match") ifMatch: string | undefined,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    const changes = fromJson(parseInput(patchSchema, body)) as Partial<ProjectDetails>;
    const project = await this.projects.editDraft(p, id, changes, parseIfMatch(ifMatch));
    reply.header("etag", `"${project.version}"`);
    return projectToJson(project);
  }

  @Post("projects/:id/publication")
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async publish(@CurrentPrincipal() p: Principal, @Param("id", ParseUUIDPipe) id: string, @Res({ passthrough: true }) reply: Reply) {
    const project = await this.projects.publish(p, id);
    reply.header("etag", `"${project.version}"`);
    return projectToJson(project);
  }
}
