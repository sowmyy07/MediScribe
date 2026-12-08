-- Fuzzy (trigram) and sound-alike (metaphone) matching for drug and test names.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;
