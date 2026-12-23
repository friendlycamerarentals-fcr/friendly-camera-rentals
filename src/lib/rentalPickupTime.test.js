import test from "node:test";
import assert from "node:assert/strict";
import { validateRentalPickupTime } from "./rentalPickupTime.js";

test("validates pickup times in 24-hour HH:mm format", () => {
  assert.deepEqual(validateRentalPickupTime("18:00"), {
    ok: true,
    value: "18:00",
  });
  assert.deepEqual(validateRentalPickupTime(" 09:05 "), {
    ok: true,
    value: "09:05",
  });
  assert.equal(validateRentalPickupTime("").ok, false);
  assert.equal(validateRentalPickupTime("24:00").ok, false);
  assert.equal(validateRentalPickupTime("18:60").ok, false);
  assert.equal(validateRentalPickupTime("6:00").ok, false);
  assert.equal(validateRentalPickupTime("18:00 PM").ok, false);
});
