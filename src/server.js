import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { pool, initializeDatabase } from "./db.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(helmet());

app.use(cors({
origin: process.env.ALLOWED_ORIGIN
? process.env.ALLOWED_ORIGIN.split(",")
: false
}));

app.use(express.json({ limit: "20kb" }));

app.use(rateLimit({
windowMs: 15 * 60 * 1000,
limit: 100
}));

app.get("/", (req, res) => {
res.json({
name: "CDEX API",
status: "running"
});
});

app.get("/health", async (req, res) => {
try {
if (!pool) throw new Error("Database not configured");
await pool.query("SELECT 1");

res.status(200).json({
  status: "healthy",
  database: "connected",
  timestamp: new Date().toISOString()
});
} catch (error) {
res.status(503).json({
status: "degraded",
database: "not connected"
});
}
});

app.get("/api/status", (req, res) => {
res.json({
project: "CDEX",
paymentsEnabled: false,
databaseConfigured: Boolean(pool)
});
});

async function startServer() {
try {
await initializeDatabase();
console.log("CDEX database is ready");
} catch (error) {
console.error("Database initialization failed:", error.message);
}

app.listen(PORT, "0.0.0.0", () => {
console.log("CDEX API listening on port " + PORT);
});
}

startServer();
