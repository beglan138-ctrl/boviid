import { api } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { importWorkbook } from "@/lib/importer";
import { canImport } from "@/lib/rbac";
export const maxDuration = 300;
/** POST multipart/form-data с полем file (.xlsx). */
export const POST = api(async (req, _c, s) => {
  if (!canImport(s.role)) throw new HttpError(403, "Импорт доступен зоотехнику и руководителю");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Прикрепите файл .xlsx");
  return importWorkbook(await file.arrayBuffer(), { userId: s.uid });
});
