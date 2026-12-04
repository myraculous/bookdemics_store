-- Search (ADR-006): trigram + full-text over titles, exact ISBN via edition.isbn13 unique index.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION bd_title_search_text() RETURNS trigger AS $$
BEGIN
  NEW.search_text := lower(
    coalesce(NEW.name, '') || ' ' || coalesce(NEW.subtitle, '') || ' ' ||
    coalesce(array_to_string(NEW.authors, ' '), '') || ' ' || coalesce(NEW.series, '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER title_search_text BEFORE INSERT OR UPDATE OF name, subtitle, authors, series ON "title"
  FOR EACH ROW EXECUTE FUNCTION bd_title_search_text();
--> statement-breakpoint
CREATE INDEX title_search_trgm_idx ON "title" USING gin (search_text gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX title_search_fts_idx ON "title" USING gin (to_tsvector('simple', coalesce(search_text, '')));
--> statement-breakpoint
-- Ledger rows are immutable (ADR-007, SEC-005).
CREATE OR REPLACE FUNCTION bd_forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER stock_movement_append_only BEFORE UPDATE OR DELETE ON "stock_movement"
  FOR EACH ROW EXECUTE FUNCTION bd_forbid_change();
--> statement-breakpoint
CREATE TRIGGER order_status_history_append_only BEFORE UPDATE OR DELETE ON "order_status_history"
  FOR EACH ROW EXECUTE FUNCTION bd_forbid_change();
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION bd_forbid_change();
--> statement-breakpoint
CREATE TRIGGER payment_append_only BEFORE UPDATE OR DELETE ON "payment"
  FOR EACH ROW EXECUTE FUNCTION bd_forbid_change();
