import { describe, it, expect } from "vitest";
import { parseDate, normInzh, normBreed, normGroup, normSubgroup, normSex, normVetResult, parseNum, matchBull, normDiagnosis } from "./normalize";

describe("parseDate", () => {
  it("понимает все форматы фермы", () => {
    expect(parseDate("2022-06-07 00:00:00")).toBe("2022-06-07");
    expect(parseDate("08.06.2022")).toBe("2022-06-08");
    expect(parseDate("08.05.20")).toBe("2020-05-08");
    expect(parseDate("14/07/2026")).toBe("2026-07-14");
    expect(parseDate(new Date(2023, 0, 5))).toBe("2023-01-05");
    expect(parseDate("31.02.2024")).toBeNull();
    expect(parseDate("")).toBeNull();
  });
});

describe("normInzh", () => {
  it("приводит к KZT + 9 цифр", () => {
    expect(normInzh("KZT146509510")).toBe("KZT146509510");
    expect(normInzh("kzt143738613")).toBe("KZT143738613");
    expect(normInzh("KZ T1 98581599")).toBe("KZT198581599");
    expect(normInzh("T126346630")).toBe("KZT126346630");
    expect(normInzh("12345")).toBeNull();
    expect(normInzh(null)).toBeNull();
  });
});

describe("справочники", () => {
  it("породы", () => {
    expect(normBreed("голшт.")).toBe("Голштинская");
    expect(normBreed("Голштино-фризская")).toBe("Голштинская");
    expect(normBreed("ч/п")).toBe("Чёрно-пёстрая");
    expect(normBreed("Ангус x голшт.")).toBe("Помесь (ангус × голштин)");
  });
  it("группы", () => {
    expect(normGroup("дойн.1")).toBe("MILKING");
    expect(normGroup("Телки случного возраста")).toBe("HEIFERS");
    expect(normGroup("Телята до 3 мес")).toBe("CALVES");
    expect(normGroup("Профилакторий")).toBe("DRY");
    expect(normGroup("Сухостойные")).toBe("DRY");
    expect(normGroup("Карантин")).toBe("QUARANTINE");
    expect(normSubgroup("Дойная гр. 2")).toBe("Дойное 2");
    expect(normSubgroup("дойн.1")).toBe("Дойное 1");
  });
  it("пол, результаты, числа, диагнозы", () => {
    expect(normSex("т")).toBe("F");
    expect(normSex("бычок")).toBe("M");
    expect(normVetResult("пол.")).toBe("POS");
    expect(normVetResult("отрицательно")).toBe("NEG");
    expect(normVetResult("-")).toBe("NEG");
    expect(parseNum("23,3")).toBe(23.3);
    expect(normDiagnosis("мастит кл.")).toBe("Мастит");
  });
  it("быки в любом написании", () => {
    const bulls = [{ id: 1, code: "276HO00961", name: "Gerold" }, { id: 2, code: "KZ-HO-0502", name: "Қыран" }];
    expect(matchBull("Gerold (276HO00961)", bulls)).toBe(1);
    expect(matchBull("276HO00961", bulls)).toBe(1);
    expect(matchBull("Gerold", bulls)).toBe(1);
    expect(matchBull("ҚЫРАН", bulls)).toBe(2);
    expect(matchBull("Қыран KZ-HO-0502", bulls)).toBe(2);
    expect(matchBull("Неизвестный", bulls)).toBeNull();
  });
});
