-- Runtime login credentials are provisioned outside Prisma migrations. Roles
-- created by older migrations may be NOLOGIN; deployment automation grants LOGIN
-- and passwords from a secret manager before the application starts.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'reputeai_app' AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'reputeai_app must not be a superuser or have BYPASSRLS';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'reputeai_identity' AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'reputeai_identity must not be a superuser or have BYPASSRLS';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION app_has_membership_role(
  target_organization_id uuid,
  allowed_roles "MembershipRole"[]
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM memberships
    WHERE organization_id = target_organization_id
      AND user_id = app_context_uuid('app.user_id')
      AND status = 'ACTIVE'
      AND role = ANY(allowed_roles)
  );
$$;
GRANT EXECUTE ON FUNCTION app_has_membership_role(uuid, "MembershipRole"[]) TO reputeai_app;

DROP POLICY tenant_isolation ON memberships;
CREATE POLICY memberships_tenant_select ON memberships
  FOR SELECT
  USING (
    organization_id = app_context_uuid('app.organization_id')
    AND app_has_active_membership(organization_id)
  );
CREATE POLICY memberships_tenant_update ON memberships
  FOR UPDATE
  USING (
    organization_id = app_context_uuid('app.organization_id')
    AND app_has_membership_role(organization_id, ARRAY['OWNER', 'ADMIN']::"MembershipRole"[])
  )
  WITH CHECK (
    organization_id = app_context_uuid('app.organization_id')
    AND app_has_membership_role(organization_id, ARRAY['OWNER', 'ADMIN']::"MembershipRole"[])
  );
CREATE POLICY memberships_tenant_delete ON memberships
  FOR DELETE
  USING (
    organization_id = app_context_uuid('app.organization_id')
    AND app_has_membership_role(organization_id, ARRAY['OWNER', 'ADMIN']::"MembershipRole"[])
  );

CREATE OR REPLACE FUNCTION enforce_last_active_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (OLD.role = 'OWNER' AND OLD.status = 'ACTIVE' AND
      (NEW.role <> 'OWNER' OR NEW.status <> 'ACTIVE')) THEN
    IF OLD.role = 'OWNER' AND OLD.status = 'ACTIVE' AND NOT EXISTS (
      SELECT 1
      FROM memberships
      WHERE organization_id = OLD.organization_id
        AND role = 'OWNER'
        AND status = 'ACTIVE'
        AND id <> OLD.id
    ) THEN
      RAISE EXCEPTION 'cannot remove or demote the last active owner' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER memberships_last_active_owner
  BEFORE UPDATE OF role, status OR DELETE ON memberships
  FOR EACH ROW EXECUTE FUNCTION enforce_last_active_owner();

-- A feedback item in RESPONDED state must retain at least one published response.
-- The workflow transition trigger enforces the forward direction; this closes the
-- reverse path through direct SQL or retries that change a response row later.
CREATE OR REPLACE FUNCTION enforce_responded_feedback_published_response() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'PUBLISHED' AND (
    TG_OP = 'DELETE' OR NEW.status <> 'PUBLISHED' OR
    NEW.organization_id <> OLD.organization_id OR NEW.feedback_item_id <> OLD.feedback_item_id
  ) AND EXISTS (
    SELECT 1
    FROM feedback_items
    WHERE organization_id = OLD.organization_id
      AND id = OLD.feedback_item_id
      AND status = 'RESPONDED'
  ) AND NOT EXISTS (
    SELECT 1
    FROM published_responses
    WHERE organization_id = OLD.organization_id
      AND feedback_item_id = OLD.feedback_item_id
      AND status = 'PUBLISHED'
      AND id <> OLD.id
  ) THEN
    RAISE EXCEPTION 'responded feedback requires a published response' USING ERRCODE = '23514';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER published_responses_preserve_feedback_consistency
  BEFORE UPDATE OF status, organization_id, feedback_item_id OR DELETE ON published_responses
  FOR EACH ROW EXECUTE FUNCTION enforce_responded_feedback_published_response();

-- This security-definer view intentionally exposes only team-facing identity
-- fields. reputeai_app receives no privileges on users or its private columns.
CREATE VIEW tenant_team_directory WITH (security_barrier = true) AS
SELECT
  membership.id AS membership_id,
  membership.organization_id,
  membership.user_id,
  membership.role,
  membership.status,
  membership.created_at,
  member.name,
  member.email
FROM memberships AS membership
JOIN users AS member ON member.id = membership.user_id
WHERE membership.organization_id = app_context_uuid('app.organization_id')
  AND app_has_active_membership(membership.organization_id);

REVOKE ALL ON tenant_team_directory FROM PUBLIC;
GRANT SELECT ON tenant_team_directory TO reputeai_app;
