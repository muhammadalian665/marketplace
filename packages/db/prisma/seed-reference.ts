/**
 * Starting reference data (styles, genres, age groups). The documents do not fix these
 * lists; administrators manage them afterwards (FR-ADMIN-02). Idempotent: upserts by slug
 * and never deletes, so it is safe to run on every deploy.
 */
import { createPrismaClient } from "../src/index.js";
import { uuidv7 } from "@ibm/shared";

const STYLES = [
  "Watercolour", "Gouache", "Pencil and ink", "Digital painting", "Vector and flat", "Collage", "Cartoon",
  "Realistic", "Pastel and crayon", "Mixed media", "Linocut and print", "Acrylic",
];
const GENRES = [
  "Picture book fiction", "Bedtime stories", "Fairy tales and folklore", "Animal stories", "Adventure",
  "Educational and non-fiction", "Concept books", "Poetry and rhyme", "Faith and values", "Humour", "Activity books",
];
const AGE_GROUPS = [
  ["0-2", "Babies and toddlers (0-2)"], ["3-5", "Preschool (3-5)"], ["6-8", "Early readers (6-8)"], ["9-12", "Middle grade (9-12)"],
] as const;

const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const db = createPrismaClient(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL);
try {
  for (const [i, name] of STYLES.entries())
    await db.style.upsert({ where: { slug: slug(name) }, create: { id: uuidv7(), slug: slug(name), name, sortOrder: i }, update: {} });
  for (const [i, name] of GENRES.entries())
    await db.genre.upsert({ where: { slug: slug(name) }, create: { id: uuidv7(), slug: slug(name), name, sortOrder: i }, update: {} });
  for (const [i, [s, name]] of AGE_GROUPS.entries())
    await db.ageGroup.upsert({ where: { slug: s }, create: { id: uuidv7(), slug: s, name, sortOrder: i }, update: {} });
  console.log(`Reference data ready: ${STYLES.length} styles, ${GENRES.length} genres, ${AGE_GROUPS.length} age groups.`);
} finally {
  await db.$disconnect();
}
