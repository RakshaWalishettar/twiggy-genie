import { createHash, randomBytes, randomInt } from "node:crypto";
import { z } from "zod";
import { db } from "./db.js";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const Email = z.string().trim().toLowerCase().email();
const Profile = z.object({ diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]),
  allergens: z.array(z.string()), budget: z.number().positive(), address: z.string().optional() });

export async function otp(app: any) {
  await db.query(`CREATE TABLE IF NOT EXISTS otps(email text PRIMARY KEY, hash text NOT NULL,
    expires timestamptz NOT NULL, tries int NOT NULL DEFAULT 0)`);
  const route = (path: string, fn: (req: any) => Promise<object>) => app.post(path, async (req: any, res: any) => {
    try { res.json(await fn(req)); } catch (e: any) { console.error(e.message); res.status(400).json({ error: e.message }); }
  });

  route("/api/otp/send", async req => {
    const email = Email.parse(req.body.email);
    const demo = email === process.env.DEMO_EMAIL;
    const code = demo ? process.env.DEMO_OTP! : String(randomInt(100000, 1000000));
    // one code per minute, valid for 5 minutes
    const saved = await db.query(`INSERT INTO otps(email,hash,expires) VALUES($1,$2,now()+interval '5 minutes')
      ON CONFLICT(email) DO UPDATE SET hash=$2, expires=now()+interval '5 minutes', tries=0
      WHERE otps.expires < now()+interval '4 minutes' RETURNING email`, [email, hash(code)]);
    if (!saved.rowCount) throw new Error("Please wait a minute before asking for another code");
    if (demo) return { ok: true };
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY ?? "" },
      body: JSON.stringify({ sender: { name: "Twiggy Genie", email: process.env.MAIL_FROM }, to: [{ email }],
        subject: "Your Twiggy Genie code", textContent: `Your code is ${code}. It expires in 5 minutes.` }) });
    if (!r.ok) { console.error(await r.text()); throw new Error("Could not send the email"); }
    return { ok: true };
  });

  route("/api/otp/verify", async req => {
    const email = Email.parse(req.body.email);
    const row = (await db.query(`UPDATE otps SET tries=tries+1 WHERE email=$1 AND expires>now() AND tries<5
      RETURNING hash`, [email])).rows[0];
    if (!row || row.hash !== hash(String(req.body.code))) throw new Error("Wrong or expired code");
    await db.query("DELETE FROM otps WHERE email=$1", [email]);
    const fresh = { diet: "veg", city: "Bengaluru", allergens: [], budget: 500 };
    return (await db.query(`INSERT INTO users(email,token,profile) VALUES($1,$2,$3)
      ON CONFLICT(email) DO UPDATE SET email=$1 RETURNING token, profile`,
      [email, randomBytes(32).toString("hex"), fresh])).rows[0];
  });

    route("/api/profile", async req => {
    const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
    const r = await db.query("UPDATE users SET profile=$2, cart='[]', conf=NULL WHERE token=$1",
      [token, Profile.parse(req.body)]);
    if (!r.rowCount) throw new Error("Please log in again");
    return { ok: true };
  });
}