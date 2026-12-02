CREATE TABLE "xm_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"nsu" bigint,
	"schema" text NOT NULL,
	"doc_type" text NOT NULL,
	"ch_nfe" char(44),
	"cnpj_emit" text,
	"cpf_emit" text,
	"emit_name" text,
	"emit_ie" text,
	"cnpj_dest" text,
	"dh_emi" timestamp with time zone,
	"tp_nf" smallint,
	"n_nf" text,
	"serie" text,
	"v_nf" numeric(15, 2),
	"c_sit_nfe" smallint,
	"n_prot" text,
	"dh_recbto" timestamp with time zone,
	"tp_evento" text,
	"n_seq_evento" smallint,
	"x_evento" text,
	"storage_key" text NOT NULL,
	"sha256" char(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"decode_failed" boolean DEFAULT false NOT NULL,
	"source" text NOT NULL,
	"superseded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "xm_manifestations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"document_id" uuid,
	"ch_nfe" char(44) NOT NULL,
	"tp_evento" text DEFAULT '210210' NOT NULL,
	"n_seq_evento" smallint DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"c_stat" text,
	"x_motivo" text,
	"protocol" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"signed_xml_storage_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "xm_recovery_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"nsu" bigint NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"last_c_stat" text,
	"last_x_motivo" text,
	"document_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "xm_sefaz_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"service" text NOT NULL,
	"query_type" text NOT NULL,
	"origin" text NOT NULL,
	"request_nsu" bigint,
	"ch_nfe" char(44),
	"status" text NOT NULL,
	"c_stat" text,
	"x_motivo" text,
	"ult_nsu" bigint,
	"max_nsu" bigint,
	"doc_count" integer,
	"latency_ms" integer,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "xm_sync_state" (
	"company_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"status" text NOT NULL,
	"local_ult_nsu" bigint DEFAULT 0 NOT NULL,
	"max_nsu" bigint,
	"dist_not_before" timestamp with time zone,
	"locked_until" timestamp with time zone,
	"backoff_until" timestamp with time zone,
	"backoff_attempts" integer DEFAULT 0 NOT NULL,
	"recovery_target_nsu" bigint,
	"lease_owner" text,
	"lease_until" timestamp with time zone,
	"last_cstat" text,
	"last_xmotivo" text,
	"last_success_at" timestamp with time zone,
	"pause_reason" text,
	"resume_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "xm_documents" ADD CONSTRAINT "xm_documents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_documents" ADD CONSTRAINT "xm_documents_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_documents" ADD CONSTRAINT "xm_documents_superseded_by_xm_documents_id_fk" FOREIGN KEY ("superseded_by") REFERENCES "public"."xm_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_manifestations" ADD CONSTRAINT "xm_manifestations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_manifestations" ADD CONSTRAINT "xm_manifestations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_manifestations" ADD CONSTRAINT "xm_manifestations_document_id_xm_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."xm_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_recovery_queue" ADD CONSTRAINT "xm_recovery_queue_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_recovery_queue" ADD CONSTRAINT "xm_recovery_queue_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_recovery_queue" ADD CONSTRAINT "xm_recovery_queue_document_id_xm_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."xm_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_sefaz_requests" ADD CONSTRAINT "xm_sefaz_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_sefaz_requests" ADD CONSTRAINT "xm_sefaz_requests_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_sync_state" ADD CONSTRAINT "xm_sync_state_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xm_sync_state" ADD CONSTRAINT "xm_sync_state_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "xm_documents_company_nsu_uq" ON "xm_documents" USING btree ("company_id","nsu") WHERE nsu is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "xm_documents_company_sha256_uq" ON "xm_documents" USING btree ("company_id","sha256");--> statement-breakpoint
CREATE INDEX "xm_documents_company_ch_nfe_idx" ON "xm_documents" USING btree ("company_id","ch_nfe");--> statement-breakpoint
CREATE INDEX "xm_documents_company_dh_emi_idx" ON "xm_documents" USING btree ("company_id","dh_emi");--> statement-breakpoint
CREATE INDEX "xm_documents_company_cnpj_emit_idx" ON "xm_documents" USING btree ("company_id","cnpj_emit");--> statement-breakpoint
CREATE INDEX "xm_documents_company_doc_type_idx" ON "xm_documents" USING btree ("company_id","doc_type");--> statement-breakpoint
CREATE INDEX "xm_documents_company_c_sit_nfe_idx" ON "xm_documents" USING btree ("company_id","c_sit_nfe");--> statement-breakpoint
CREATE INDEX "xm_documents_tenant_created_idx" ON "xm_documents" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "xm_manifestations_company_ch_tp_uq" ON "xm_manifestations" USING btree ("company_id","ch_nfe","tp_evento");--> statement-breakpoint
CREATE INDEX "xm_manifestations_status_next_idx" ON "xm_manifestations" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "xm_recovery_queue_company_nsu_uq" ON "xm_recovery_queue" USING btree ("company_id","nsu");--> statement-breakpoint
CREATE INDEX "xm_recovery_queue_company_status_nsu_idx" ON "xm_recovery_queue" USING btree ("company_id","status","nsu");--> statement-breakpoint
CREATE INDEX "xm_sefaz_requests_company_type_started_idx" ON "xm_sefaz_requests" USING btree ("company_id","query_type","started_at");--> statement-breakpoint
CREATE INDEX "xm_sefaz_requests_tenant_started_idx" ON "xm_sefaz_requests" USING btree ("tenant_id","started_at");--> statement-breakpoint
CREATE INDEX "xm_sync_state_status_idx" ON "xm_sync_state" USING btree ("status");--> statement-breakpoint
CREATE INDEX "xm_sync_state_tenant_idx" ON "xm_sync_state" USING btree ("tenant_id");