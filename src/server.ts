import express from "express";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { db, init } from "./db.js";
import * as core from "./core.js";
import { genie } from "./agent.js";
import { otp } from "./otp.js";

const Profile = z.object({ diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]), allergens: z.array(z.string()),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]), budget: z.number().default(500),
  address: z.string().optional(), lat: z.number().optional(), lng: z.number().optional() });
const token = () => randomBytes(32).toString("hex");
const app = express(); app.use(express.json()); app.use(express.static("public"));
const route = (path: string, fn: (b: any) => Promise<object>) => app.post(path, async (req, res) => {
  try { res.json(await fn(req.body)); } catch { res.status(400).json({ error: "Invalid request" }); }
});
const create = async (profile: any, email: string | null = null, hash: string | null = null) => {
  const t = token();
  await db.query("INSERT INTO users(email,password,token,profile) VALUES($1,$2,$3,$4)", [email, hash, t, Profile.parse(profile)]);
  return { token: t };
};
const Login = z.object({ email: z.string().email(), password: z.string().min(8) });
route("/api/eval/token", b => create(b));
route("/api/signup", async b => { const l = Login.parse(b); return create(b.profile, l.email, await bcrypt.hash(l.password, 10)); });
route("/api/login", async b => {
  const l = Login.parse(b), u = (await db.query("SELECT * FROM users WHERE email=$1", [l.email])).rows[0];
  if (!u || !await bcrypt.compare(l.password, u.password)) throw new Error();
  return { token: u.token };
});

const n = z.number(), s = z.string(), b = z.boolean();
const Dish = z.object({ id: s, name: s, price: n, spice_level: n, veg_type: s, allergens: z.array(s), eta_minutes: n });
const Rest = z.object({ id: s, name: s, cuisine: s, rating: n, is_open: b });
const Cart = { items: z.array(z.object({ dish_id: s, qty: n, name: s, price: n })), total: n, over_budget: b, needs_extra_confirmation: b };
const Order = { order_id: n, status: s, total: n };

function mcp(u: any) {
  const m = new McpServer({ name: "twiggy", version: "1.0.0" });
  const tool = (name: string, description: string, inputSchema: any, outputSchema: any, fn: (a: any) => any) =>
    m.registerTool(name, { description, inputSchema, outputSchema }, async (a: any) => {
      try { const out = await fn(a); return { content: [{ type: "text" as const, text: JSON.stringify(out) }], structuredContent: out }; }
      catch (e: any) { return { content: [{ type: "text" as const, text: e.message }], isError: true }; }
    });
  tool("search_restaurants", "Find open restaurants and safe dishes in the user's city",
    { cuisine: s.optional(), veg_only: b.optional(), max_price: n.optional(), min_rating: n.optional(), max_eta: n.optional(), min_spice: n.optional() },
    { results: z.array(Rest.extend({ dishes: z.array(Dish) })) }, a => core.search(u.profile, a));
  tool("get_menu", "Menu filtered to the user's diet and allergens", { restaurant_id: s },
    { restaurant: Rest, dishes: z.array(Dish) }, a => core.menu(u.profile, a.restaurant_id));
  tool("add_to_cart", "Set a dish's quantity (0 removes it)", { dish_id: s, qty: n.int().min(0).max(20).default(1) },
    Cart, a => core.addToCart(u.id, a.dish_id, a.qty));
  tool("view_cart", "Show the cart", {}, Cart, () => core.viewCart(u.id));
  tool("preview_order", "Show this to the user and wait for yes before place_order", {},
    { ...Cart, confirmation_id: s }, () => core.preview(u.id));
  tool("place_order", "Place the order, only after the user says yes", { confirmation_id: s, confirm_high_value: b.optional() },
    Order, a => core.place(u.id, a.confirmation_id, a.confirm_high_value));
  tool("track_order", "Order status", { order_id: n.int() }, Order, a => core.order(u.id, a.order_id));
  tool("cancel_order", "Cancel before preparation starts", { order_id: n.int() }, Order, a => core.order(u.id, a.order_id, true));
  return m;
}
app.all("/mcp", async (req, res) => {
  try {
    const t = req.headers.authorization?.replace(/^Bearer /, "");
    const u = (await db.query("SELECT id, profile FROM users WHERE token=$1", [t ?? ""])).rows[0];
    if (!u) return void res.status(401).json({ error: "Bad token" });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined }); // stateless
    await mcp(u).connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) { console.error(e); if (!res.headersSent) res.status(500).end(); }
});
genie(app, mcp);
await otp(app);
await init();
app.listen(process.env.PORT ?? 3000, () => console.log("Twiggy running"));
