import "dotenv/config";
import express, { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "./database";
import { requireRole } from "./auth";

const app = express();
app.use(express.json());

const createRequestSchema = z.object({
  postcode: z.string().trim().min(2).max(20),
  transmission: z.enum(["automatic", "manual"]),
  hours: z.union([z.literal(1), z.literal(2), z.literal(3)])
});

const insertRequest = db.prepare(`
  INSERT INTO lesson_requests (id, learner_id, postcode, transmission, hours, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/lesson-requests", (req: Request, res: Response) => {
  const parsed = createRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid lesson request", details: parsed.error.flatten() });
    return;
  }
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const learnerId = req.header("x-learner-id")?.trim();
  if (!learnerId) {
    res.status(401).json({ error: "x-learner-id is required" });
    return;
  }
  const { postcode, transmission, hours } = parsed.data;
  insertRequest.run(id, learnerId, postcode.toUpperCase(), transmission, hours, createdAt);
  res.status(201).json({ requestId: id, status: "open", createdAt });
});

const acceptRequest = db.transaction((requestId: string, instructorId: string) => {
  const request = db.prepare("SELECT id, status FROM lesson_requests WHERE id = ?").get(requestId) as
    | { id: string; status: "open" | "accepted" }
    | undefined;
  if (!request) return { kind: "missing" as const };

  const existing = db.prepare("SELECT id, request_id, instructor_id, accepted_at FROM assignments WHERE request_id = ?")
    .get(requestId) as { id: string; request_id: string; instructor_id: string; accepted_at: string } | undefined;
  if (existing) {
    if (existing.instructor_id !== instructorId) return { kind: "claimed" as const };
    return { kind: "accepted" as const, assignment: existing, alreadyAccepted: true };
  }

  const acceptedAt = new Date().toISOString();
  const assignment = { id: randomUUID(), request_id: requestId, instructor_id: instructorId, accepted_at: acceptedAt };
  db.prepare("INSERT INTO assignments (id, request_id, instructor_id, accepted_at) VALUES (?, ?, ?, ?)")
    .run(assignment.id, requestId, instructorId, acceptedAt);
  db.prepare("UPDATE lesson_requests SET status = 'accepted' WHERE id = ? AND status = 'open'").run(requestId);
  db.prepare(`
    INSERT OR IGNORE INTO push_notifications (id, request_id, recipient_id, type, payload, created_at)
    SELECT ?, id, learner_id, 'lesson_request_accepted', ?, ? FROM lesson_requests WHERE id = ?
  `).run(randomUUID(), JSON.stringify({ requestId, instructorId, acceptedAt }), acceptedAt, requestId);
  return { kind: "accepted" as const, assignment, alreadyAccepted: false };
});

app.post("/api/lesson-requests/:requestId/accept",
  (req: Request, res: Response) => {
    const instructorId = req.header("x-instructor-id")?.trim();
    if (!instructorId) {
      res.status(401).json({ error: "x-instructor-id is required" });
      return;
    }
    const result = acceptRequest.immediate(req.params.requestId, instructorId);
    if (result.kind === "missing") {
      res.status(404).json({ error: "Lesson request not found" });
      return;
    }
    if (result.kind === "claimed") {
      res.status(409).json({ error: "Lesson request has already been accepted by another instructor" });
      return;
    }
    res.status(result.alreadyAccepted ? 200 : 201).json({
      assignmentId: result.assignment.id,
      requestId: result.assignment.request_id,
      instructorId: result.assignment.instructor_id,
      acceptedAt: result.assignment.accepted_at,
      alreadyAccepted: result.alreadyAccepted
    });
  }
);

app.get("/api/admin/lesson-requests/:requestId", requireRole("admin"), (req, res) => {
  const request = db.prepare(`
    SELECT r.id AS requestId, r.learner_id AS learnerId, r.postcode, r.transmission, r.hours,
      r.status, r.created_at AS createdAt, a.instructor_id AS instructorId,
      a.accepted_at AS acceptedAt
    FROM lesson_requests r LEFT JOIN assignments a ON a.request_id = r.id
    WHERE r.id = ?
  `).get(req.params.requestId);
  if (!request) {
    res.status(404).json({ error: "Lesson request not found" });
    return;
  }
  res.json(request);
});

app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Lesson request API listening on port ${port}`));





