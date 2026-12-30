-- FitMon multiplayer: who leads each area. Apply with: npm run db:init (remote) or npm run db:local.
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,            -- secret-ish: only the player's phone knows it (with the token)
  pub TEXT NOT NULL UNIQUE,       -- what other players see
  token TEXT NOT NULL,            -- SHA-256 of the player's secret token
  name TEXT NOT NULL,             -- a code from phone/names.js; the first players still have typed names
  pet TEXT NOT NULL DEFAULT 'mochi',
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL           -- updated at most hourly
);

-- One row per area a real player leads. Areas without a row still have their generated leader.
-- The leader's name and pet come from players (joined), so a rename never rewrites areas.
CREATE TABLE IF NOT EXISTS areas (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  effort TEXT NOT NULL,           -- JSON: the best 10 minutes of effort that set the record
  score REAL NOT NULL,
  at INTEGER NOT NULL,            -- when that workout started
  since INTEGER NOT NULL,         -- when the area was taken
  rev INTEGER NOT NULL,           -- +1 on every take; a take only succeeds on the version it checked
  region TEXT,                    -- of a station outside the built-in list: as its leader sent it
  country TEXT,
  title TEXT
);
CREATE INDEX IF NOT EXISTS areas_player ON areas(player);

-- Takes from a real player, so they can be told who took their area.
CREATE TABLE IF NOT EXISTS takes (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  area TEXT NOT NULL,
  loser TEXT NOT NULL,
  winner_name TEXT NOT NULL,      -- '' once that player is gone
  score REAL NOT NULL,
  at INTEGER NOT NULL,
  title TEXT,
  winner TEXT                     -- the winner's id, so their name can be taken out when they leave
);
CREATE INDEX IF NOT EXISTS takes_winner ON takes(winner);
CREATE INDEX IF NOT EXISTS takes_loser ON takes(loser, n);
CREATE INDEX IF NOT EXISTS takes_at ON takes(at);

-- Lists that cost many reads, worked out once and shared by every request (the top list).
CREATE TABLE IF NOT EXISTS shared (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  value TEXT NOT NULL             -- JSON
);

-- A workout can take one area only. Rows older than any claimable workout are removed daily.
CREATE TABLE IF NOT EXISTS used (
  workout TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  area TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS used_at ON used(at);
CREATE INDEX IF NOT EXISTS used_player ON used(player, at); -- how many areas a player took today
