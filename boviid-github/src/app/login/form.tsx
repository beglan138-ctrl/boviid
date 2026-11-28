"use client";
import { useState } from "react";
export function LoginForm({ next }: { next: string }) {
  const [err, setErr] = useState("");
  return (
    <form className="card space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const r = await fetch("/api/auth/login", { method: "POST", body: JSON.stringify({ login: f.get("login"), password: f.get("password") }) });
      if (r.ok) location.href = next; else setErr((await r.json()).error);
    }}>
      <div className="font-medium">Вход сотрудника</div>
      <input name="login" className="input" placeholder="Логин" required />
      <input name="password" type="password" className="input" placeholder="Пароль" required />
      {err && <div className="text-sm text-red-600">{err}</div>}
      <button className="btn w-full justify-center">Войти</button>
    </form>
  );
}
