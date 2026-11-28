/** Человеческие названия типов замечаний. */
export const KIND_LABEL: Record<string, string> = {
  POSITIVE_TEST: "Положительный анализ", STATUS_CONFLICT: "Статус противоречит акту", DUP_INZH: "Дубль ИНЖ", MISSING_INZH: "Нет ИНЖ", BAD_INZH: "ИНЖ не распознан",
  FIXED_INZH: "ИНЖ приведён к формату", CALF_NOT_IN_REGISTRY: "Телёнок не в реестре", DUP_DISPOSAL: "Два акта выбытия", DAM_BY_INZH: "Мать записана по ИНЖ",
  UNKNOWN_DAM: "Мать не найдена", UNKNOWN_BULL: "Бык не в справочнике", NO_US: "Нет результата УЗИ", BAD_LACTATION: "Лактация = 0", MILK_OUTLIER: "Подозрительный удой",
  AMBIGUOUS_NAME: "Кличка вместо номера", BY_NAME: "Сопоставлено по кличке", NAME_MISMATCH: "Кличка не совпала", UNKNOWN_ANIMAL: "Животное не найдено",
  MISSING_TEST: "Нет контрольной дойки", LACTATION_ORDER: "Номер лактации не по порядку", BAD_DATE: "Дата не распознана", NO_GROUP: "Нет группы", NO_PEDIGREE: "Нет родословной", DUP_ROW: "Повтор строки",
};

