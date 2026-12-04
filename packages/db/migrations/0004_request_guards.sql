-- INV-RULE-12: original request content is immutable once a line is created.
CREATE OR REPLACE FUNCTION bd_request_line_orig_immutable() RETURNS trigger AS $$
BEGIN
  IF (NEW.orig_text, NEW.orig_title, NEW.orig_author, NEW.orig_publisher, NEW.orig_edition, NEW.orig_isbn,
      NEW.orig_qty, NEW.orig_class, NEW.orig_notes, NEW.source_attachment_id, NEW.import_row_id, NEW.organisation_id, NEW.request_id)
     IS DISTINCT FROM
     (OLD.orig_text, OLD.orig_title, OLD.orig_author, OLD.orig_publisher, OLD.orig_edition, OLD.orig_isbn,
      OLD.orig_qty, OLD.orig_class, OLD.orig_notes, OLD.source_attachment_id, OLD.import_row_id, OLD.organisation_id, OLD.request_id) THEN
    RAISE EXCEPTION 'request_line original fields are immutable (INV-RULE-12)';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER request_line_orig_immutable BEFORE UPDATE ON request_line
  FOR EACH ROW EXECUTE FUNCTION bd_request_line_orig_immutable();
--> statement-breakpoint
-- Correction history and timelines are append-only.
CREATE TRIGGER request_line_change_append_only BEFORE UPDATE OR DELETE ON request_line_change
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION bd_forbid_change();
--> statement-breakpoint
CREATE TRIGGER request_event_append_only BEFORE UPDATE ON request_event
  FOR EACH ROW EXECUTE FUNCTION bd_forbid_change();
--> statement-breakpoint
-- Organisation-owned rows must agree with their parent request (INV-RULE-11).
CREATE OR REPLACE FUNCTION bd_request_child_org() RETURNS trigger AS $$
BEGIN
  IF NEW.organisation_id IS DISTINCT FROM (SELECT organisation_id FROM request WHERE id = NEW.request_id) THEN
    RAISE EXCEPTION 'organisation_id must match the parent request (INV-RULE-11)';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER request_line_org_check BEFORE INSERT ON request_line FOR EACH ROW EXECUTE FUNCTION bd_request_child_org();
--> statement-breakpoint
CREATE TRIGGER request_section_org_check BEFORE INSERT ON request_section FOR EACH ROW EXECUTE FUNCTION bd_request_child_org();
--> statement-breakpoint
CREATE TRIGGER request_event_org_check BEFORE INSERT ON request_event FOR EACH ROW EXECUTE FUNCTION bd_request_child_org();
