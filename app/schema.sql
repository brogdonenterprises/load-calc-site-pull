-- One record per house and unit. Notes, checks, typed facts and measurements are one row each in "field".
CREATE TABLE IF NOT EXISTS house (
  id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, status TEXT NOT NULL, label TEXT NOT NULL, match TEXT,
  created INTEGER NOT NULL, opened INTEGER NOT NULL, warned INTEGER, hold INTEGER NOT NULL DEFAULT 0, imported INTEGER NOT NULL DEFAULT 0,
  street TEXT NOT NULL DEFAULT '', oldkey TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS house_street ON house (street);
CREATE TABLE IF NOT EXISTS field (house TEXT NOT NULL, path TEXT NOT NULL, v TEXT NOT NULL, ver INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (house, path));
CREATE TABLE IF NOT EXISTS pull (id INTEGER PRIMARY KEY AUTOINCREMENT, house TEXT NOT NULL, at INTEGER NOT NULL, facts TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pull_house ON pull (house, at);
CREATE TABLE IF NOT EXISTS search (id INTEGER PRIMARY KEY AUTOINCREMENT, house TEXT NOT NULL, at INTEGER NOT NULL, typed TEXT NOT NULL, norm TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS search_house ON search (house);
CREATE INDEX IF NOT EXISTS search_norm ON search (norm);
-- Gate codes sit apart so a backup can't pick them up.
CREATE TABLE IF NOT EXISTS gate (house TEXT PRIMARY KEY, v TEXT NOT NULL, ver INTEGER NOT NULL, erase_at INTEGER NOT NULL);
-- What was erased: the record number and nothing about the house. into_id: it wasn't erased, it was joined to that record.
CREATE TABLE IF NOT EXISTS gone (id TEXT PRIMARY KEY, at INTEGER NOT NULL, into_id TEXT);
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, event TEXT NOT NULL, house TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
