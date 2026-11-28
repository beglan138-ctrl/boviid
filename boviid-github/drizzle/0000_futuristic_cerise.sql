CREATE TYPE "public"."herd_group" AS ENUM('CALVES', 'BULLS', 'HEIFERS', 'DRY', 'MILKING', 'QUARANTINE');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('ZOOTECH', 'VET', 'OPERATOR', 'MANAGER');--> statement-breakpoint
CREATE TYPE "public"."sex" AS ENUM('F', 'M');--> statement-breakpoint
CREATE TYPE "public"."animal_status" AS ENUM('IN_HERD', 'SOLD', 'CULLED', 'DIED');--> statement-breakpoint
CREATE TABLE "animals" (
	"id" serial PRIMARY KEY NOT NULL,
	"inzh" varchar(16),
	"inv_no" integer,
	"name" text,
	"sex" "sex" NOT NULL,
	"breed" text NOT NULL,
	"breed_raw" text,
	"birth_date" date,
	"origin" text,
	"foreign_id" text,
	"arrival_date" date,
	"dam_id" integer,
	"sire_id" integer,
	"group" "herd_group",
	"group_raw" text,
	"status" "animal_status" DEFAULT 'IN_HERD' NOT NULL,
	"note" text,
	"completeness" integer DEFAULT 0 NOT NULL,
	"milk_ban_until" date,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "animals_inzh_unique" UNIQUE("inzh")
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"source" varchar(16) DEFAULT 'web' NOT NULL,
	"at" timestamp DEFAULT now() NOT NULL,
	"entity" varchar(32) NOT NULL,
	"entity_id" integer NOT NULL,
	"animal_id" integer,
	"action" varchar(16) NOT NULL,
	"summary" text NOT NULL,
	"diff" jsonb
);
--> statement-breakpoint
CREATE TABLE "bulls" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" text NOT NULL,
	"breed" text,
	"supplier" text,
	"country" text,
	CONSTRAINT "bulls_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "calvings" (
	"id" serial PRIMARY KEY NOT NULL,
	"cow_id" integer NOT NULL,
	"date" date NOT NULL,
	"lactation_no" integer,
	"ease" text,
	"calf_sex" "sex",
	"calf_weight" real,
	"calf_id" integer,
	"calf_inv_no" integer,
	"twins" boolean DEFAULT false NOT NULL,
	"calf_died" boolean DEFAULT false NOT NULL,
	"retained_placenta" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_by" integer
);
--> statement-breakpoint
CREATE TABLE "data_issues" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer,
	"sheet" text NOT NULL,
	"row" integer,
	"kind" varchar(32) NOT NULL,
	"severity" varchar(8) DEFAULT 'warn' NOT NULL,
	"message" text NOT NULL,
	"assignee" "role",
	"resolved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "disposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"reason" text,
	"weight_kg" real,
	"act_no" text,
	CONSTRAINT "disposals_animal_id_unique" UNIQUE("animal_id")
);
--> statement-breakpoint
CREATE TABLE "inseminations" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer NOT NULL,
	"date" date NOT NULL,
	"bull_id" integer,
	"bull_raw" text,
	"sexed_semen" boolean DEFAULT false NOT NULL,
	"technician" text,
	"heat_method" text,
	"us_date" date,
	"us_result" varchar(16),
	"created_by" integer
);
--> statement-breakpoint
CREATE TABLE "inventory_tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"animal_id" integer NOT NULL,
	"from_date" date,
	"to_date" date
);
--> statement-breakpoint
CREATE TABLE "milk_tests" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer NOT NULL,
	"date" date NOT NULL,
	"milk_kg" real,
	"fat_pct" real,
	"prot_pct" real,
	"scc" integer,
	"dim" integer,
	"suspect" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movements" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer NOT NULL,
	"date" date NOT NULL,
	"from_raw" text,
	"to_raw" text NOT NULL,
	"to_group" "herd_group",
	"reason" text,
	"created_by" integer
);
--> statement-breakpoint
CREATE TABLE "treatments" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer NOT NULL,
	"date" date NOT NULL,
	"diagnosis" text NOT NULL,
	"diagnosis_raw" text,
	"drug" text,
	"dose" text,
	"route" text,
	"course_days" integer,
	"withdrawal_days" integer DEFAULT 0 NOT NULL,
	"vet" text,
	"created_by" integer
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"login" varchar(64) NOT NULL,
	"password_hash" text NOT NULL,
	"full_name" text NOT NULL,
	"role" "role" NOT NULL,
	"telegram_id" varchar(32),
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_login_unique" UNIQUE("login")
);
--> statement-breakpoint
CREATE TABLE "vet_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"animal_id" integer NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"drug" text,
	"batch" text,
	"result" varchar(16),
	"created_by" integer
);
--> statement-breakpoint
ALTER TABLE "animals" ADD CONSTRAINT "animals_dam_id_animals_id_fk" FOREIGN KEY ("dam_id") REFERENCES "public"."animals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "animals" ADD CONSTRAINT "animals_sire_id_bulls_id_fk" FOREIGN KEY ("sire_id") REFERENCES "public"."bulls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calvings" ADD CONSTRAINT "calvings_cow_id_animals_id_fk" FOREIGN KEY ("cow_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calvings" ADD CONSTRAINT "calvings_calf_id_animals_id_fk" FOREIGN KEY ("calf_id") REFERENCES "public"."animals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calvings" ADD CONSTRAINT "calvings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_issues" ADD CONSTRAINT "data_issues_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposals" ADD CONSTRAINT "disposals_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inseminations" ADD CONSTRAINT "inseminations_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inseminations" ADD CONSTRAINT "inseminations_bull_id_bulls_id_fk" FOREIGN KEY ("bull_id") REFERENCES "public"."bulls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inseminations" ADD CONSTRAINT "inseminations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_tags" ADD CONSTRAINT "inventory_tags_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milk_tests" ADD CONSTRAINT "milk_tests_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatments" ADD CONSTRAINT "treatments_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatments" ADD CONSTRAINT "treatments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vet_events" ADD CONSTRAINT "vet_events_animal_id_animals_id_fk" FOREIGN KEY ("animal_id") REFERENCES "public"."animals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vet_events" ADD CONSTRAINT "vet_events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "animals_status_group" ON "animals" USING btree ("status","group");--> statement-breakpoint
CREATE INDEX "animals_inv" ON "animals" USING btree ("inv_no");--> statement-breakpoint
CREATE INDEX "animals_dam" ON "animals" USING btree ("dam_id");--> statement-breakpoint
CREATE INDEX "audit_animal" ON "audit_log" USING btree ("animal_id","at");--> statement-breakpoint
CREATE INDEX "calv_cow_date" ON "calvings" USING btree ("cow_id","date");--> statement-breakpoint
CREATE INDEX "issues_kind" ON "data_issues" USING btree ("resolved","kind");--> statement-breakpoint
CREATE INDEX "ins_animal_date" ON "inseminations" USING btree ("animal_id","date");--> statement-breakpoint
CREATE INDEX "tags_number" ON "inventory_tags" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "milk_animal_date" ON "milk_tests" USING btree ("animal_id","date");--> statement-breakpoint
CREATE INDEX "mv_animal_date" ON "movements" USING btree ("animal_id","date");--> statement-breakpoint
CREATE INDEX "tr_animal_date" ON "treatments" USING btree ("animal_id","date");--> statement-breakpoint
CREATE INDEX "ve_animal_date" ON "vet_events" USING btree ("animal_id","date");--> statement-breakpoint
CREATE INDEX "ve_kind_result" ON "vet_events" USING btree ("kind","result");