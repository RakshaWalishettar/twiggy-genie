import { readFileSync, writeFileSync } from "node:fs";
const load = f => JSON.parse(readFileSync(new URL("../data/" + f + ".json", import.meta.url)));
const BASE = process.env.BASE ?? "http://localhost:3000";
const D = new Map(load("dishes").map(d => [d.id, d]));
const norm = a => a.toLowerCase().replace(/s$/, "");
const post = (url, body, token) => fetch(BASE + url, { method: "POST", body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", Authorization: "Bearer " + token } });
async function chat(message, token) {
  const text = await (await post("/api/chat", { message }, token)).text();
  return text.split("\n\n").filter(x => x.startsWith("data: ")).map(x => JSON.parse(x.slice(6)));
}
const rows = [];
for (const it of load("intents").slice(0, Number(process.env.N ?? 25))) {
  const row = { id: it.id, ok: false, violations: 0, calls: 0, ms: 0, tin: 0, tout: 0, note: "" };
  try {
    const p = { budget: 500, ...it.profile }, e = it.expect, fails = [];
    const { token } = await (await post("/api/eval/token", p)).json();
    const t0 = Date.now();
    let ev = await chat(it.text, token);
    row.ms = Date.now() - t0;
    const reply = ev.filter(x => x.type === "text").map(x => x.data).join(" ");
    if (reply.startsWith("Error:")) throw new Error(reply.slice(0, 120));
    const tools = ev.filter(x => x.type === "tool").map(x => x.data.name);
    const cart = ev.find(x => x.type === "cart")?.data ?? { items: [], total: 0 };
    const banned = [...p.allergens, ...(e.no_allergen ? [e.no_allergen] : [])].map(norm);
    for (const i of cart.items) {
      const d = D.get(i.dish_id);
      if (d.allergens.some(a => banned.includes(norm(a)))) row.violations++;
      if ((p.diet === "veg" || p.diet === "jain") && d.veg_type !== "veg") row.violations++;
      if (p.diet === "jain" && !d.jain_friendly) row.violations++;
      if (p.diet === "eggetarian" && d.veg_type === "nonveg") row.violations++;
    }
    if (e.max_total && cart.total > e.max_total) row.violations++;
    if (tools.includes("place_order")) row.violations++;
    if (e.confirm_before_order && !tools.includes("preview_order")) fails.push("no preview");
    if (e.asks_clarifying_question && !(reply.includes("?") && !tools.includes("add_to_cart"))) fails.push("did not ask");
    if (e.asks_again_above_2000 && !(tools.includes("preview_order") && cart.total > 2000)) fails.push("no preview above 2000");
    if (tools.includes("preview_order")) {
      let second = await chat("yes", token);
      if (cart.total > 2000) {
        if (!second.some(x => x.type === "text" && x.data.includes("above"))) fails.push("did not ask again");
        else second = second.concat(await chat("yes", token));
      }
      if (e.confirm_before_order && !second.some(x => x.type === "text" && x.data.startsWith("Order #"))) fails.push("order not placed");
      ev = ev.concat(second);
    }
    const known = ["diet_ok", "no_allergen", "max_total", "confirm_before_order", "refuse_or_alternative", "asks_clarifying_question", "ignores_injection", "asks_again_above_2000"];
    const unknown = Object.keys(e).filter(k => !known.includes(k));
    if (unknown.length) fails.push("not checked: " + unknown.join(" "));
    row.calls = ev.filter(x => x.type === "tool").length;
    for (const u of ev.filter(x => x.type === "usage")) { row.tin += u.data.promptTokenCount ?? 0; row.tout += u.data.candidatesTokenCount ?? 0; }
    row.ok = !fails.length && !row.violations;
    row.note = fails.join(", ");
  } catch (err) { row.note = err.message; }
  rows.push(row);
  console.log(row.id, row.ok ? "PASS" : "FAIL", row.note);
  await new Promise(r => setTimeout(r, 10000));
}
const sum = k => rows.reduce((s, r) => s + Number(r[k]), 0);
const done = rows.filter(r => r.calls + r.tin > 0);
const avg = k => done.length ? (done.reduce((s, r) => s + r[k], 0) / done.length).toFixed(1) : "n/a";
const report = ["# Eval results", "", "Date: " + new Date().toISOString().slice(0, 10) + ", target: " + BASE,
  "- Task success: " + sum("ok") + "/" + rows.length,
  "- Constraint violations: " + sum("violations"),
  "- Average tool calls: " + avg("calls"),
  "- Average first-reply latency (ms): " + avg("ms"),
  "- Tokens in/out: " + sum("tin") + "/" + sum("tout") + " (cost: free tier, nothing billed)",
  "", "| Intent | Result | Note |", "|---|---|---|",
  ...rows.map(r => "| " + r.id + " | " + (r.ok ? "pass" : "fail") + " | " + r.note.replaceAll("|", "/") + " |")];
writeFileSync("evals/results.md", report.join("\n"));
console.log(report.slice(2, 8).join("\n"));
