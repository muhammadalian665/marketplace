-- IBM-SDD-001 sections 4.3 and 4.4: constraints and indexes Prisma cannot express.

-- 4.3 Key constraints ---------------------------------------------------------

-- At most one SELECTED candidacy per project (D-80, ADR-017).
CREATE UNIQUE INDEX "candidacies_one_selected_per_project"
  ON "candidacies" ("project_id") WHERE "status" = 'SELECTED';

-- One pending invitation per candidacy.
CREATE UNIQUE INDEX "invitations_one_pending_per_candidacy"
  ON "invitations" ("candidacy_id") WHERE "status" = 'PENDING';

-- One active selection per project.
CREATE UNIQUE INDEX "selections_one_active_per_project"
  ON "selections" ("project_id") WHERE "cancelled_at" IS NULL;

ALTER TABLE "projects"
  ADD CONSTRAINT "projects_budget_range" CHECK ("budget_min_minor" >= 0 AND "budget_min_minor" <= "budget_max_minor"),
  ADD CONSTRAINT "projects_page_count" CHECK ("page_count" BETWEEN 8 AND 200),
  ADD CONSTRAINT "projects_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "projects_close_reason" CHECK (("status" = 'CLOSED') = ("close_reason" IS NOT NULL));

ALTER TABLE "illustrator_profiles"
  ADD CONSTRAINT "illustrator_profiles_price_range" CHECK (
    "price_min_32_minor" IS NULL OR "price_max_32_minor" IS NULL
    OR ("price_min_32_minor" >= 0 AND "price_min_32_minor" <= "price_max_32_minor")),
  ADD CONSTRAINT "illustrator_profiles_books" CHECK ("books_illustrated" IS NULL OR "books_illustrated" >= 0);

-- closed_from_status is only meaningful on CLOSED_BY_SELECTION (D-29).
ALTER TABLE "candidacies"
  ADD CONSTRAINT "candidacies_closed_from" CHECK (
    "closed_from_status" IS NULL
    OR ("status" = 'CLOSED_BY_SELECTION' AND "closed_from_status" IN ('CONSIDERING', 'AWAITING_RESPONSE')));

ALTER TABLE "selections"
  ADD CONSTRAINT "selections_cancel_pair" CHECK (("cancelled_at" IS NULL) = ("cancelled_by" IS NULL));

ALTER TABLE "media_assets"
  ADD CONSTRAINT "media_assets_bytes" CHECK ("declared_bytes" > 0 AND "declared_bytes" <= 8388608),
  ADD CONSTRAINT "media_assets_dimensions" CHECK (("width" IS NULL OR "width" <= 6000) AND ("height" IS NULL OR "height" <= 6000));

-- At most 20 portfolio items per illustrator (D-34).
CREATE FUNCTION "portfolio_items_limit"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "illustrator_profiles" WHERE "user_id" = NEW."illustrator_id" FOR UPDATE;
  IF (SELECT count(*) FROM "portfolio_items" WHERE "illustrator_id" = NEW."illustrator_id") >= 20 THEN
    RAISE EXCEPTION 'portfolio limit of 20 images reached' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "portfolio_items_limit" BEFORE INSERT ON "portfolio_items"
  FOR EACH ROW EXECUTE FUNCTION "portfolio_items_limit"();

-- At most 3 attachments per message (D-37).
CREATE FUNCTION "message_attachments_limit"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "messages" WHERE "id" = NEW."message_id" FOR UPDATE;
  IF (SELECT count(*) FROM "message_attachments" WHERE "message_id" = NEW."message_id") >= 3 THEN
    RAISE EXCEPTION 'attachment limit of 3 per message reached' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "message_attachments_limit" BEFORE INSERT ON "message_attachments"
  FOR EACH ROW EXECUTE FUNCTION "message_attachments_limit"();

-- Rate-limit counters are throwaway state (ADR-010).
ALTER TABLE "rate_limit_counters" SET UNLOGGED;

-- Full-text search (ADR-008) --------------------------------------------------

ALTER TABLE "projects" ADD COLUMN "search" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('english', coalesce("public_summary", '')), 'B') ||
  setweight(to_tsvector('english', coalesce("brief", '')), 'C')
) STORED;

ALTER TABLE "illustrator_profiles" ADD COLUMN "search" tsvector GENERATED ALWAYS AS (
  to_tsvector('english', coalesce("bio", ''))
) STORED;

-- 4.4 Indexing strategy -------------------------------------------------------

CREATE INDEX "projects_discovery" ON "projects" ("status", "visibility", "moderation_status", "deadline")
  WHERE "status" = 'OPEN';
CREATE INDEX "projects_search" ON "projects" USING GIN ("search");
CREATE INDEX "illustrator_profiles_search" ON "illustrator_profiles" USING GIN ("search");
CREATE INDEX "illustrator_profiles_discovery" ON "illustrator_profiles" ("review_status", "visibility", "availability")
  WHERE "review_status" = 'APPROVED';
CREATE INDEX "users_display_name_trgm" ON "users" USING GIN ("display_name" gin_trgm_ops);
CREATE INDEX "invitations_expiry" ON "invitations" ("expires_at") WHERE "status" = 'PENDING';
CREATE INDEX "outbox_events_unpublished" ON "outbox_events" ("occurred_at") WHERE "published_at" IS NULL;

-- Grants: the app role cannot change schema, and audit_log is append-only ----

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT USAGE ON SCHEMA public TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app;
    REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log" FROM app;
  END IF;
END $$;
