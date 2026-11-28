import { ImportForm } from "./form";
export default function ImportPage() {
  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold">Перенос данных из Excel</h1>
      <div className="card text-sm space-y-2">
        <p>Загрузите книгу Excel с девятью листами фермы: Реестр, Осеменения, Отёлы, Контрольные дойки, Ветжурнал, Ветмероприятия, Перемещения, Выбытие, Быки.</p>
        <p>Импорт сам приведёт ИНЖ, даты, породы, быков и группы к единому виду, свяжет журналы с животными с учётом переиспользованных инвентарных номеров и составит отчёт о качестве данных. Повторная загрузка заменяет данные целиком.</p>
      </div>
      <ImportForm />
    </div>
  );
}
