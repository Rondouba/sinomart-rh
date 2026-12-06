-- TRUNCATE contourne les déclencheurs ligne à ligne : il est bloqué à part.
DROP TRIGGER IF EXISTS audit_logs_no_truncate ON audit_logs;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();
--> statement-breakpoint
-- Un employé a au plus un compte d'accès.
CREATE UNIQUE INDEX IF NOT EXISTS "users_employee_uq" ON "users" ("employee_id") WHERE "employee_id" is not null;
--> statement-breakpoint
-- Index des requêtes fréquentes (annulation d'une demande, listes triées, cloche de notifications).
CREATE INDEX IF NOT EXISTS "absences_request_idx" ON "absences" ("request_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "requests_status_start_idx" ON "requests" ("status", "start_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "requests_created_idx" ON "requests" ("created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_user_created_idx" ON "notifications" ("user_id", "created_at");
