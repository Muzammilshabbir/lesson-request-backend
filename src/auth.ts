import { NextFunction, Request, Response } from "express";

export type Role = "admin" | "instructor";

export function requireRole(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = req.header("x-role") as Role | undefined;
    if (!role || !allowed.includes(role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}
