import { Router } from "express";
import { ok } from "../utils/response.js";

export const healthRouter: Router = Router();

healthRouter.get("/", (_req, res) => {
  res.json(ok({ status: "ok", uptime: process.uptime() }, "alive"));
});
