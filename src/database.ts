import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const configuredPath = process.env.DATABASE_PATH ?? "./data/lessons.sqlite";
const databasePath = path.resolve(configuredPath);
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS lesson_requests (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    postcode TEXT NOT NULL,
    transmission TEXT NOT NULL CHECK (transmission IN ('automatic', 'manual')),
    hours INTEGER NOT NULL CHECK (hours IN (1, 2, 3)),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted')),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE REFERENCES lesson_requests(id),
    instructor_id TEXT NOT NULL,
    accepted_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS push_notifications (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES lesson_requests(id),
    recipient_id TEXT NOT NULL,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    created_at TEXT NOT NULL,
    UNIQUE (request_id, type)
  );
`);
