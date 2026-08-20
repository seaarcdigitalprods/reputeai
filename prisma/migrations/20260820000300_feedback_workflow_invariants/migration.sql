-- Keep the database transition trigger aligned with the application state machine.
CREATE OR REPLACE FUNCTION "enforce_review_status_transition"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status AND NOT (
    (OLD.status = 'NEW' AND NEW.status IN ('ASSIGNED', 'DRAFTING', 'ESCALATED', 'RESOLVED')) OR
    (OLD.status = 'ASSIGNED' AND NEW.status IN ('DRAFTING', 'ESCALATED', 'RESOLVED')) OR
    (OLD.status = 'DRAFTING' AND NEW.status IN ('AWAITING_APPROVAL', 'RESPONDED', 'ESCALATED')) OR
    (OLD.status = 'AWAITING_APPROVAL' AND NEW.status IN ('DRAFTING', 'RESPONDED', 'ESCALATED')) OR
    (OLD.status = 'RESPONDED' AND NEW.status IN ('RESOLVED', 'ESCALATED')) OR
    (OLD.status = 'ESCALATED' AND NEW.status IN ('ASSIGNED', 'DRAFTING', 'RESOLVED'))
  ) THEN
    RAISE EXCEPTION 'invalid review status transition: % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'RESPONDED' AND NOT EXISTS (
    SELECT 1 FROM "published_responses"
    WHERE "organization_id" = NEW.organization_id
      AND "feedback_item_id" = NEW.id
      AND "status" = 'PUBLISHED'
  ) THEN
    RAISE EXCEPTION 'responded feedback requires a published response' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
