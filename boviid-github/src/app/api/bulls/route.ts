import { api } from "@/lib/api";
import { db, schema as s } from "@/db";
export const GET = api(async () => db.select().from(s.bulls));
