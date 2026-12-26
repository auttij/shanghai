CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (name = trim(name) AND name <> '')
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  game_number INTEGER NOT NULL UNIQUE,
  played_on TEXT, -- ISO date, NULL if unknown
  status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'finished', 'abandoned')),
  notes TEXT,
  first_dealer INTEGER REFERENCES players(id) -- NULL: the player in the first seat
);

CREATE TABLE IF NOT EXISTS game_players (
  game_id INTEGER NOT NULL REFERENCES games(id),
  player_id INTEGER NOT NULL REFERENCES players(id),
  position INTEGER NOT NULL,
  left_after_round INTEGER, -- NULL if the player stayed
  PRIMARY KEY (game_id, player_id),
  UNIQUE (game_id, position)
);

CREATE TABLE IF NOT EXISTS scores (
  game_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL,
  round INTEGER NOT NULL CHECK (round BETWEEN 1 AND 7),
  points INTEGER NOT NULL CHECK (points >= 0),
  placed INTEGER CHECK (placed IN (0, 1)), -- NULL if unknown: estimated from the points
  jokers INTEGER CHECK (jokers BETWEEN 0 AND 2), -- NULL if nobody counted them
  PRIMARY KEY (game_id, player_id, round),
  FOREIGN KEY (game_id, player_id) REFERENCES game_players(game_id, player_id)
);
