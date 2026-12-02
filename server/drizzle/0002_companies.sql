CREATE TABLE "certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"holder_type" text NOT NULL,
	"cnpj_base" char(8),
	"cpf" char(11),
	"common_name" text NOT NULL,
	"serial_number" text NOT NULL,
	"fingerprint_sha256" char(64) NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone NOT NULL,
	"pfx_encrypted" "bytea" NOT NULL,
	"password_encrypted" "bytea" NOT NULL,
	"key_version" smallint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"cnpj" char(14) NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text,
	"registration_status" text,
	"registration_status_date" date,
	"opened_at" date,
	"legal_nature" text,
	"company_size" text,
	"simples_optant" boolean,
	"mei_optant" boolean,
	"share_capital" numeric(18, 2),
	"is_head_office" boolean,
	"main_cnae" text,
	"address_line" text,
	"city" text,
	"uf" char(2) NOT NULL,
	"zip_code" text,
	"phone" text,
	"email" text,
	"state_registration" text,
	"environment" smallint NOT NULL,
	"certificate_id" uuid,
	"initial_ult_nsu" bigint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	CONSTRAINT "companies_environment_chk" CHECK (environment in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "company_registry_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_certificate_id_certificates_id_fk" FOREIGN KEY ("certificate_id") REFERENCES "public"."certificates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_registry_snapshots" ADD CONSTRAINT "company_registry_snapshots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_registry_snapshots" ADD CONSTRAINT "company_registry_snapshots_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "certificates_tenant_fingerprint_uq" ON "certificates" USING btree ("tenant_id","fingerprint_sha256");--> statement-breakpoint
CREATE UNIQUE INDEX "companies_cnpj_environment_uq" ON "companies" USING btree ("cnpj","environment");--> statement-breakpoint
CREATE INDEX "companies_tenant_idx" ON "companies" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "company_registry_snapshots_company_fetched_idx" ON "company_registry_snapshots" USING btree ("company_id","fetched_at");