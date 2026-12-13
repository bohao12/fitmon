-- FitMon multiplayer: who leads each area. Apply with: npm run db:init (remote) or db:local.
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,            -- SHA-256 of the player's secret token (the phone keeps the token)
  name TEXT NOT NULL,
  pet TEXT NOT NULL DEFAULT 'mochi',
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL,
  imported INTEGER NOT NULL DEFAULT 0  -- areas won before going online were uploaded once
);

-- One row per area that a real player leads. Areas without a row still have their generated leader.
CREATE TABLE IF NOT EXISTS areas (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  name TEXT NOT NULL,
  pet TEXT NOT NULL,
  effort TEXT NOT NULL,           -- JSON: the best 10 minutes of effort that set the record
  score REAL NOT NULL,
  at INTEGER NOT NULL,            -- when that workout started
  since INTEGER NOT NULL,         -- when the area was taken
  region TEXT,
  country TEXT,
  title TEXT
);
CREATE INDEX IF NOT EXISTS areas_player ON areas(player);

-- Every take, so a player who lost an area can be told who took it.
CREATE TABLE IF NOT EXISTS takes (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  area TEXT NOT NULL,
  loser TEXT,
  winner TEXT NOT NULL,
  winner_name TEXT NOT NULL,
  score REAL NOT NULL,
  at INTEGER NOT NULL,
  title TEXT
);
CREATE INDEX IF NOT EXISTS takes_loser ON takes(loser, n);

-- A workout can take one area only.
CREATE TABLE IF NOT EXISTS used (
  workout TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  area TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- Simple rate limits: key -> count until a time.
CREATE TABLE IF NOT EXISTS hits (
  key TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  until INTEGER NOT NULL
);
