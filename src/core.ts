import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { db } from "./db.js";
const load = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8"));
export const restaurants: any[] = load("restaurants"), dishes: any[] = load("dishes");
const R = new Map(restaurants.map(r => [r.id, r])), D = new Map(dishes.map(d => [d.id, d]));
const norm = (a: string) => a.toLowerCase().trim().replace(/s$/, "");

// Guardrails live in code, so no prompt can switch them off
export function blocked(d: any, p: any): string | null {
  const bad = d.allergens.find((a: string) => p.allergens.map(norm).includes(norm(a)));
  if (bad) return `contains your allergen: ${bad}`;
  if (p.diet === "veg" && d.veg_type !== "veg") return "not vegetarian";
  if (p.diet === "jain" && (d.veg_type !== "veg" || !d.jain_friendly)) return "not Jain friendly";
  if (p.diet === "eggetarian" && d.veg_type === "nonveg") return "non-veg";
  return null;
}
function home(p: any) { // address, else the city centre
  if (p.lat != null) return [p.lat, p.lng];
  const c = restaurants.filter(r => r.city === p.city);
  return [c.reduce((s, r) => s + r.lat, 0) / c.length, c.reduce((s, r) => s + r.lng, 0) / c.length];
}
function eta(r: any, prep: number, p: any) { // haversine distance, about 3 min per km
  const [lat, lng] = home(p), rad = Math.PI / 180;
  const a = Math.sin((r.lat - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(r.lat * rad) * Math.sin((r.lng - lng) * rad / 2) ** 2;
  return Math.round(prep + 12742 * Math.asin(Math.sqrt(a)) * 3);
}
// description is never returned, so injected text cannot reach the model
const card = (r: any) => ({ id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating, is_open: r.is_open });
const dish = (d: any, p: any) => ({ id: d.id, name: d.name, price: d.price, spice_level: d.spice_level,
  veg_type: d.veg_type, allergens: d.allergens, eta_minutes: eta(R.get(d.restaurant_id), d.prep_minutes, p) });

export function search(p: any, q: any) {
  const results = restaurants.filter(r => r.city === p.city && r.is_open &&
    (!q.cuisine || r.cuisine.toLowerCase() === q.cuisine.toLowerCase()) && r.rating >= (q.min_rating ?? 0))
    .map(r => ({ ...card(r), dishes: dishes.filter(d => d.restaurant_id === r.id && !blocked(d, p) &&
      (!q.veg_only || d.veg_type === "veg") && d.price <= (q.max_price ?? Infinity) && d.spice_level >= (q.min_spice ?? 1))
      .map(d => dish(d, p)).filter(d => d.eta_minutes <= (q.max_eta ?? Infinity)).slice(0, 3) }))
    .filter(r => r.dishes.length).sort((a, b) => b.rating - a.rating).slice(0, 8);
  return { results };
}
export function menu(p: any, id: string) {
  const r = R.get(id); if (!r) throw new Error("Unknown restaurant");
  return { restaurant: card(r), dishes: dishes.filter(d => d.restaurant_id === id && !blocked(d, p)).map(d => dish(d, p)) };
}
// Row lock: two requests from one user cannot race (no double orders)
async function withUser<T>(id: number, fn: (u: any, c: any) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const u = (await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [id])).rows[0];
    const out = await fn(u, c); await c.query("COMMIT"); return out;
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}
function check(id: string, p: any) {
  const d = D.get(id); if (!d) throw new Error("Unknown dish");
  if (!R.get(d.restaurant_id).is_open) throw new Error("Restaurant is closed");
  const why = blocked(d, p); if (why) throw new Error(`Refused: ${why}`);
  return d;
}
function summary(cart: any[], p: any) {
  const items = cart.map(i => ({ dish_id: i.dish_id, qty: i.qty, name: D.get(i.dish_id).name, price: D.get(i.dish_id).price }));
  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  return { items, total, over_budget: total > (p.budget ?? Infinity), needs_extra_confirmation: total > 2000 };
}
export const viewCart = (uid: number) => withUser(uid, async u => summary(u.cart, u.profile));
export const addToCart = (uid: number, dish_id: string, qty: number) => withUser(uid, async (u, c) => {
  const d = check(dish_id, u.profile);
  if (u.cart.some((i: any) => D.get(i.dish_id).restaurant_id !== d.restaurant_id))
    throw new Error("Cart has another restaurant; remove those items first (qty 0)");
  const cart = u.cart.filter((i: any) => i.dish_id !== dish_id);
  if (qty > 0) cart.push({ dish_id, qty }); // qty SETS the quantity: "make it two" = 2
  await c.query("UPDATE users SET cart=$2, conf=NULL WHERE id=$1", [uid, JSON.stringify(cart)]);
  return summary(cart, u.profile);
});
export const preview = (uid: number) => withUser(uid, async (u, c) => {
  if (!u.cart.length) throw new Error("Cart is empty");
  u.cart.forEach((i: any) => check(i.dish_id, u.profile));
  const conf = { id: randomUUID(), expires: Date.now() + 5 * 60_000 };
  await c.query("UPDATE users SET conf=$2 WHERE id=$1", [uid, conf]);
  return { ...summary(u.cart, u.profile), confirmation_id: conf.id };
});
export const place = (uid: number, cid: string, high?: boolean) => withUser(uid, async (u, c) => {
  if (u.conf?.id !== cid || u.conf.expires < Date.now()) throw new Error("Invalid or expired confirmation_id");
  u.cart.forEach((i: any) => check(i.dish_id, u.profile));
  const s = summary(u.cart, u.profile);
  if (s.needs_extra_confirmation && !high) throw new Error("Above ₹2000: ask the user again, then set confirm_high_value");
  const o = await c.query("INSERT INTO orders(user_id,items,total) VALUES($1,$2,$3) RETURNING id",
    [uid, JSON.stringify(s.items), s.total]);
  await c.query("UPDATE users SET cart='[]', conf=NULL WHERE id=$1", [uid]);
  return { order_id: o.rows[0].id, status: "PLACED", total: s.total };
});
const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
export async function order(uid: number, id: number, cancel = false) {
  const o = (await db.query("SELECT * FROM orders WHERE id=$1 AND user_id=$2", [id, uid])).rows[0];
  if (!o) throw new Error("Order not found");
  // Simulator: one stage every 60 seconds
  let status = o.cancelled ? "CANCELLED" : STAGES[Math.min(4, Math.floor((Date.now() - o.created.getTime()) / 60_000))];
  if (cancel && status !== "CANCELLED") {
    if (!["PLACED", "ACCEPTED"].includes(status)) throw new Error(`Too late to cancel: ${status}`);
    await db.query("UPDATE orders SET cancelled=true WHERE id=$1", [id]); status = "CANCELLED";
  }
  return { order_id: o.id, status, total: o.total };
}
