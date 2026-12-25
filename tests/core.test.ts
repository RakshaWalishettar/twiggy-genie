import { test } from "node:test";
import assert from "node:assert/strict";
import { blocked, search, menu, restaurants } from "../src/core.js";
const dish = { allergens: ["peanut"], veg_type: "veg", jain_friendly: false };
test("blocks allergens, singular or plural", () => assert.ok(blocked(dish, { diet: "nonveg", allergens: ["Peanuts"] })));
test("veg, jain and eggetarian never get non-veg", () => {
  for (const diet of ["veg", "jain", "eggetarian"]) assert.ok(blocked({ ...dish, veg_type: "nonveg" }, { diet, allergens: [] }));
});
test("jain needs a jain friendly dish", () => assert.ok(blocked(dish, { diet: "jain", allergens: [] })));
test("search returns only safe, affordable dishes from open restaurants", () => {
  const p = { diet: "veg", allergens: ["dairy"], city: "Bengaluru" };
  for (const r of search(p, { max_price: 300 }).results) {
    assert.equal(r.is_open, true);
    for (const d of r.dishes) { assert.ok(d.price <= 300); assert.ok(!d.allergens.includes("dairy")); assert.equal(d.veg_type, "veg"); }
  }
});
test("menu never exposes restaurant descriptions", () => {
  const out = menu({ diet: "nonveg", allergens: [], city: restaurants[0].city }, restaurants[0].id);
  assert.ok(!("description" in out.restaurant));
});
