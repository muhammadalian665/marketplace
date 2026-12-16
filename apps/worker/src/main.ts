import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { createPrismaClient } from "@ibm/db";
import { loadConfig } from "@ibm/platform";
import { WorkerModule } from "./worker.module.js";

const config = loadConfig();
const db = createPrismaClient();
// Module handlers (notifications, discovery counters, audit) are registered here as they are built.
const app = await NestFactory.createApplicationContext(WorkerModule.register({ config, db, outboxHandlers: [] }));
app.enableShutdownHooks();
