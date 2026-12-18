
import express from "express";
import { pool, initializeDatabase } from "./db.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json());

app.get("/", (req, res) => {
  res.json({ name: "CDEX API", status: "running" });
});

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({
      status: "healthy",
      database: "connected"
    });
  } catch (error) {
    res.status(500).json({
      status: "unhealthy",
      database: "disconnected",
      error: error.message
    });
  }
});

app.listen(PORT, "0.0.0.0", async () => {
  console.log("CDEX API listening on port " + PORT);

  try {
    await initializeDatabase();
    console.log("CDEX database is ready");
  } catch (error) {
    console.error("Database startup error:", error.message);
  }
});
