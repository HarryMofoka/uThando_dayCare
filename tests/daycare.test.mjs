import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { createDayCareServer } from "../server.mjs";

const require = createRequire(import.meta.url);
const domain = require("../fees.js");

test("calculateMonthlyFee returns accurate ZAR tiers", () => {
  assert.equal(domain.calculateMonthlyFee(2), 1000);
  assert.equal(domain.calculateMonthlyFee(3), 1000);
  assert.equal(domain.calculateMonthlyFee(4), 1200);
  assert.equal(domain.calculateMonthlyFee(5), 1200);
  assert.equal(domain.calculateMonthlyFee(6), 1500);
  assert.equal(domain.calculateMonthlyFee(""), 0);
});

test("validateEnrollment enforces required fields, SA phone numbers, and consent", () => {
  const invalid = domain.validateEnrollment({
    childName: "L",
    age: "4",
    gender: "",
    guardianName: "",
    parentContact: "12345",
    emergencyContact: "12345",
    startDate: "",
    agreed: false,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 5);

  const valid = domain.validateEnrollment({
    childName: "Lethabo Mokoena",
    age: "4",
    gender: "Female",
    guardianName: "Nomsa Mokoena",
    parentEmail: "nomsa@example.co.za",
    parentContact: "0821234567",
    emergencyContact: "+27739876543",
    allergies: "Peanuts",
    startDate: "2026-02-01",
    agreed: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.record.price, 1200);
  assert.equal(valid.record.status, "Pending");
});

test("app.js avoids raw innerHTML interpolation to prevent stored XSS", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "app.js"), "utf8");
  assert.equal(/\.innerHTML\s*=/.test(source), false, "app.js must not assign innerHTML");
  assert.match(source, /textContent/);
});

test("recordsToCsv neutralizes spreadsheet formula injection", () => {
  const csv = domain.recordsToCsv([
    {
      id: "ENR-1",
      name: "=cmd|' /C calc'!A0",
      age: 3,
      gender: "Male",
      guardianName: "Parent",
      parentEmail: "",
      contact: "0821234567",
      emergencyContact: "0829998888",
      allergies: "None",
      startDate: "2026-02-01",
      price: 1000,
      status: "Pending",
    },
  ]);
  assert.match(csv, /"'=cmd/);
});

test("HTTP server enforces staff auth and persists enrollment CRUD", async () => {
  const tmpFile = path.join(os.tmpdir(), `daycare-test-${Date.now()}.json`);
  const server = createDayCareServer({ dataFile: tmpFile });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Unauthenticated GET must be denied
    const unauth = await fetch(`${baseUrl}/api/enrollments`);
    assert.equal(unauth.status, 401);

    // Public POST registration succeeds
    const created = await fetch(`${baseUrl}/api/enrollments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        childName: "<script>alert(1)</script> Sipho",
        age: 5,
        gender: "Male",
        guardianName: "Thabo",
        parentContact: "0821234567",
        emergencyContact: "0831234567",
        startDate: "2026-03-01",
        agreed: true,
      }),
    });
    assert.equal(created.status, 201);
    const { record } = await created.json();
    assert.equal(record.price, 1200);

    // Staff login succeeds
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: process.env.ADMIN_PASSWORD || "thandanani2026" }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    assert.ok(token);

    // Authenticated GET, PATCH, DELETE work
    const listRes = await fetch(`${baseUrl}/api/enrollments`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.records.length, 1);

    const patchRes = await fetch(`${baseUrl}/api/enrollments/${record.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: "Approved" }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.record.status, "Approved");

    const delRes = await fetch(`${baseUrl}/api/enrollments/${record.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(delRes.status, 200);
  } finally {
    server.close();
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
