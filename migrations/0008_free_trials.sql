-- One free clip a month without an account, counted per network (salted hash, never the raw address).
CREATE TABLE IF NOT EXISTS free_trials (
  ip_hash TEXT NOT NULL,
  period TEXT NOT NULL,
  PRIMARY KEY (ip_hash, period)
);
