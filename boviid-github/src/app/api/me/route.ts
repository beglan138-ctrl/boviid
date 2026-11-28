import { api } from "@/lib/api";
import { writableEvents, ROLE_LABEL } from "@/lib/rbac";
export const GET = api(async (_r, _c, s) => ({ ...s, roleLabel: ROLE_LABEL[s.role], canWrite: writableEvents(s.role) }));
