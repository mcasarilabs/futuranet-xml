-- Baseline: extensions required by later migrations.
-- gen_random_uuid() is built into PostgreSQL 13+, pgcrypto kept for digest() helpers.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
