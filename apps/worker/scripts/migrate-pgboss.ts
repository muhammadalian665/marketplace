/**
 * Installs or upgrades the pg-boss schema with the migration role (SAD section 15:
 * the application role cannot change schema), then grants the app role access.
 * Run in the deployment pipeline after Prisma migrations.
 */
import PgBoss from "pg-boss";
import pg from "pg";
import { ensureQueues } from "../src/jobs.js";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error("MIGRATION_DATABASE_URL is required");
const appRole = process.env.APP_DB_ROLE ?? "app";

const boss = new PgBoss({ connectionString: url, schema: "pgboss", migrate: true, supervise: false, schedule: false });
boss.on("error", (e) => console.error(e.message));
await boss.start();
await ensureQueues(boss);
await boss.stop({ graceful: false, wait: true });

const client = new pg.Client({ connectionString: url });
await client.connect();
const role = client.escapeIdentifier(appRole);
await client.query(`GRANT USAGE ON SCHEMA pgboss TO ${role}`);
await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO ${role}`);
await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA pgboss TO ${role}`);
await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO ${role}`);
await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA pgboss GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`);
await client.end();
console.log("pg-boss schema ready");
