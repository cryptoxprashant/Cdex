import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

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
    status: "running",
    message: "CDEX backend is online"
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy",
    timestamp: new Date().toISOString()
  });
});

app.get("/api/status", (req, res) => {
  res.json({
    project: "CDEX",
    paymentsEnabled: false,
    membershipSystem: "not yet activated"
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("CDEX API listening on port " + PORT);
});
