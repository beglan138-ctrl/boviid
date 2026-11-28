import { api } from "@/lib/api";
import { parseEventText } from "@/lib/parse";
/** POST {text} → черновик события для подтверждения пользователем. */
export const POST = api(async (req) => parseEventText(String(((await req.json()) as { text?: string }).text ?? "")));
