import bcrypt from "bcryptjs";
import { db, schema as s, pool } from "../src/db";

/** Пользователи для пилота и демо. Пароли демо-учёток — в README. */
const USERS = [
  { login: "demo_zootech", fullName: "Ахметов Б. (зоотехник)", role: "ZOOTECH" as const, password: "zoo2026" },
  { login: "demo_vet", fullName: "Нурланова Д. (ветврач)", role: "VET" as const, password: "vet2026" },
  { login: "demo_operator", fullName: "Иванова Т. (оператор)", role: "OPERATOR" as const, password: "op2026" },
  { login: "demo_manager", fullName: "Руководитель комплекса", role: "MANAGER" as const, password: "boss2026" },
];

(async () => {
  for (const u of USERS) {
    await db.insert(s.users).values({ login: u.login, fullName: u.fullName, role: u.role, passwordHash: await bcrypt.hash(u.password, 10) })
      .onConflictDoUpdate({ target: s.users.login, set: { fullName: u.fullName, role: u.role } });
  }
  console.log("Пользователи созданы:", USERS.map((u) => `${u.login} / ${u.password}`).join(", "));
  await pool.end();
})();
