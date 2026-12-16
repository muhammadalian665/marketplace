import { createPrismaClient } from "@ibm/db";
import { loadConfig } from "@ibm/platform";
import { createApp } from "./app.js";

const config = loadConfig();
const db = createPrismaClient();
const app = await createApp({ config, db });
await app.listen({ port: Number(process.env.PORT ?? 4000), host: "0.0.0.0" });
