// Starts a PostgreSQL database on this computer for testing (port 5433). Stop it with Ctrl+C.
// Online, the app uses a Neon PostgreSQL database instead (see SETUP.md).
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../.localdb", import.meta.url));
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "replxst", password: "replxst-local", port: 5433, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });
if (!existsSync(dir)) await pg.initialise();
await pg.start();
try { await pg.createDatabase("replxst"); } catch { /* already exists */ }
console.log("Local database running: postgresql://replxst:replxst-local@localhost:5433/replxst");
const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
