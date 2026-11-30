import test from "node:test";
import assert from "node:assert/strict";
import "./payment-settings-utils.js";

const {
  DEFAULT_CLOSED_MESSAGE,
  settingsArrayToMap,
  resolvePaymentAccounts,
  resolvePortalStatuses,
  buildLegacyAccountTitle,
} = globalThis.SYDFPaymentSettings;

test("settingsArrayToMap converts key/value rows and handles empty inputs", () => {
  assert.deepEqual(settingsArrayToMap(null), {});
  assert.deepEqual(
    settingsArrayToMap([
      { key: "jazzcash", value: "03419428905" },
      { key: "bank_title", value: null },
    ]),
    { jazzcash: "03419428905", bank_title: "" },
  );
});

test("resolvePaymentAccounts prioritizes per-method titles over legacy account_title", () => {
  const rows = [
    { key: "jazzcash", value: "03419428905" },
    { key: "jazzcash_title", value: "Israr Ali" },
    { key: "easypaisa", value: "03419428905" },
    { key: "easypaisa_title", value: "Israr Ali" },
    { key: "bank_name", value: "Soneri Bank" },
    { key: "bank_account", value: "PK32SONE0505130001154897" },
    { key: "bank_title", value: "MOIZ AZAM" },
    { key: "account_title", value: "Muhammad Atif" },
    { key: "membership_fee", value: "300" },
  ];

  const resolved = resolvePaymentAccounts(rows);
  assert.equal(resolved.jazzcash, "03419428905");
  assert.equal(resolved.jazzcashTitle, "Israr Ali");
  assert.equal(resolved.easypaisa, "03419428905");
  assert.equal(resolved.easypaisaTitle, "Israr Ali");
  assert.equal(resolved.bankDisplay, "Soneri Bank: PK32SONE0505130001154897");
  assert.equal(resolved.bankTitle, "MOIZ AZAM");
  assert.equal(resolved.membershipFee, 300);
});

test("resolvePaymentAccounts formats bank display cleanly when only account or name exists", () => {
  assert.equal(
    resolvePaymentAccounts({ bank_account: "PK12ABCD0001" }).bankDisplay,
    "PK12ABCD0001",
  );
  assert.equal(resolvePaymentAccounts({ bank_name: "Meezan Bank" }).bankDisplay, "Meezan Bank");
  assert.equal(resolvePaymentAccounts({}).bankDisplay, "");
  assert.equal(resolvePaymentAccounts({}).jazzcashTitle, "SYDF");
});

test("resolvePortalStatuses parses membership_open, registration_open, section_membership, and closed_message", () => {
  const closed = resolvePortalStatuses([
    { key: "membership_open", value: "false" },
    { key: "registration_open", value: "true" },
    { key: "section_membership", value: "false" },
    { key: "closed_message", value: "Admissions paused until next month." },
  ]);

  assert.equal(closed.membershipOpen, false);
  assert.equal(closed.registrationOpen, true);
  assert.equal(closed.sectionMembership, false);
  assert.equal(closed.closedMessage, "Admissions paused until next month.");

  const defaults = resolvePortalStatuses([]);
  assert.equal(defaults.membershipOpen, false);
  assert.equal(defaults.registrationOpen, false);
  assert.equal(defaults.sectionMembership, true);
  assert.equal(defaults.closedMessage, DEFAULT_CLOSED_MESSAGE);
});

test("buildLegacyAccountTitle avoids leaving stale legacy names", () => {
  assert.equal(
    buildLegacyAccountTitle({
      jazzcashTitle: "Israr Ali",
      easypaisaTitle: "Israr Ali",
      bankTitle: "MOIZ AZAM",
    }),
    "Israr Ali",
  );
  assert.equal(buildLegacyAccountTitle({ bankTitle: "MOIZ AZAM" }), "MOIZ AZAM");
  assert.equal(buildLegacyAccountTitle({}), "SYDF");
});
