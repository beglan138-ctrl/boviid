"use client";
import { useRef, useState } from "react";
import { EVENT_LABEL, type EventType } from "@/lib/rbac";

type Parsed = { animal: { id: number; label: string } | null; type: EventType | null; data: Record<string, unknown>; missing: string[]; source: string };

/** Ввод одной фразой или голосом (распознавание речи браузера): «отёл, тёлочка 36 кило». */
export function QuickInput({ animalId, label }: { animalId: number; label: string }) {
  const [text, setText] = useState("");
  const [p, setP] = useState<Parsed | null>(null);
  const [msg, setMsg] = useState("");
  const [rec, setRec] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);

  const parse = async (t: string) => {
    setMsg("");
    const r = await fetch("/api/ai/parse", { method: "POST", body: JSON.stringify({ text: `${label} ${t}` }) });
    setP(await r.json());
  };
  const voice = () => {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    type SR = { lang: string; onresult: (e: { results: { 0: { transcript: string } }[] }) => void; onend: () => void; start: () => void; stop: () => void };
    const C = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!C) return setMsg("Браузер не поддерживает голосовой ввод — используйте Chrome или Telegram-бота.");
    if (rec) return recRef.current?.stop();
    const r = new C(); r.lang = "ru-RU";
    r.onresult = (e) => { const t = e.results[0][0].transcript; setText(t); parse(t); };
    r.onend = () => setRec(false);
    recRef.current = r; setRec(true); r.start();
  };
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Быстрая запись одной фразой</h2>
      <div className="flex gap-2">
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="напр.: отёл, тёлочка 36 кило · удой 31,5 · мастит, мастиет форте" onKeyDown={(e) => e.key === "Enter" && parse(text)} />
        <button type="button" className={rec ? "btn bg-red-600" : "btn-ghost"} onClick={voice} title="Сказать голосом">{rec ? "■" : "🎙"}</button>
        <button type="button" className="btn" onClick={() => parse(text)}>Разобрать</button>
      </div>
      {p && (
        <div className="rounded-lg bg-black/5 p-3 text-sm space-y-2">
          {p.type ? <div><b>{EVENT_LABEL[p.type]}</b>: {Object.entries(p.data).map(([k, v]) => `${k}=${v}`).join(", ")}</div> : <div>Не понял, что за событие.</div>}
          {p.missing.length > 0 && <div className="text-amber-700">Не хватает: {p.missing.join(", ")}</div>}
          {p.type && !p.missing.length && (
            <button className="btn" onClick={async () => {
              const r = await fetch(`/api/animals/${animalId}/events`, { method: "POST", body: JSON.stringify({ type: p.type, data: p.data }) });
              const j = await r.json(); setMsg(r.ok ? `Записано: ${j.summary}` : j.error);
              if (r.ok) setTimeout(() => location.reload(), 700);
            }}>Подтвердить и записать</button>
          )}
        </div>
      )}
      {msg && <div className="text-sm">{msg}</div>}
      <p className="text-xs text-black/50">В коровнике то же самое работает в Telegram-боте, в том числе голосовыми сообщениями.</p>
    </div>
  );
}
