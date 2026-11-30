import test from "node:test";
import assert from "node:assert/strict";
import "./competition-utils.js";

const {
  ALLOWED_METHODS,
  ALLOWED_GENDERS,
  extractPaymentNumbersFromDescription,
  formatFeeLabel,
  normalizeGender,
  inferGenderFromRegistration,
  generateSerialRollNumber,
  validateCompetitionPayment,
  buildRegistrationPayload,
  parseRegistrationPayment,
  buildVerificationUpdate,
  isMissingColumnError,
  canAccessDownloads,
  buildApplicantsPdfRows,
} = globalThis.SYDFCompetition;

test("formatFeeLabel renders Free or formatted Rs.", () => {
  assert.equal(formatFeeLabel(0), "Free");
  assert.equal(formatFeeLabel("0"), "Free");
  assert.equal(formatFeeLabel(300), "Rs. 300");
});

test("validateCompetitionPayment enforces Trx ID for digital methods and allows optional for Cash", () => {
  const freeRes = validateCompetitionPayment({
    regFee: 0,
    paymentMethod: "",
    transactionId: "",
  });
  assert.equal(freeRes.valid, true);
  assert.equal(freeRes.method, "Free");

  const missingMethod = validateCompetitionPayment({
    regFee: 200,
    paymentMethod: "",
    transactionId: "TID12345",
  });
  assert.equal(missingMethod.valid, false);

  const shortTrx = validateCompetitionPayment({
    regFee: 200,
    paymentMethod: "JazzCash",
    transactionId: "12",
  });
  assert.equal(shortTrx.valid, false);

  const validDigital = validateCompetitionPayment({
    regFee: 200,
    paymentMethod: "EasyPaisa",
    transactionId: "EP99887766",
  });
  assert.equal(validDigital.valid, true);
  assert.equal(validDigital.method, "EasyPaisa");
  assert.equal(validDigital.transactionId, "EP99887766");

  const cashDefault = validateCompetitionPayment({
    regFee: 200,
    paymentMethod: "Cash",
    transactionId: "",
  });
  assert.equal(cashDefault.valid, true);
  assert.equal(cashDefault.method, "Cash");
  assert.equal(cashDefault.transactionId, "CASH");

  const cashWithNote = validateCompetitionPayment({
    regFee: 200,
    paymentMethod: "Cash",
    transactionId: "RCP-104",
  });
  assert.equal(cashWithNote.valid, true);
  assert.equal(cashWithNote.transactionId, "RCP-104");
});

test("buildRegistrationPayload creates Pending paid records and Approved free records with fallback", () => {
  const { fullPayload, fallbackPayload } = buildRegistrationPayload({
    comp: { id: 7, reg_fee: 300 },
    formValues: {
      fullName: "Ahmad Khan",
      fatherName: "Zaman Khan",
      gender: "Male",
      schoolName: "GHS Mingora",
      classGrade: "10th",
      contact: "03001234567",
      city: "Swat",
    },
    rollNo: "SYDF-SCH-M-4201",
    payment: { method: "JazzCash", transactionId: "TID778899" },
  });

  assert.equal(fullPayload.gender, "Male");
  assert.equal(fullPayload.status, "Pending");
  assert.equal(fullPayload.payment_status, "Pending");
  assert.equal(fullPayload.payment_method, "JazzCash");
  assert.equal(fullPayload.transaction_id, "TID778899");
  assert.equal(fallbackPayload.status, "Pending | JazzCash | Trx: TID778899");
  assert.equal("gender" in fallbackPayload, false);
});

test("parseRegistrationPayment and buildVerificationUpdate handle native columns and fallback encoding", () => {
  const nativeRow = {
    status: "Pending",
    payment_method: "Bank Transfer",
    transaction_id: "HBL-5511",
    payment_status: "Pending",
  };
  assert.deepEqual(parseRegistrationPayment(nativeRow), {
    status: "Pending",
    paymentStatus: "Pending",
    method: "Bank Transfer",
    transactionId: "HBL-5511",
    encodedInStatus: false,
  });

  const encodedRow = {
    status: "Pending | Cash | Trx: CASH",
  };
  assert.deepEqual(parseRegistrationPayment(encodedRow), {
    status: "Pending",
    paymentStatus: "Pending",
    method: "Cash",
    transactionId: "CASH",
    encodedInStatus: true,
  });

  const upd = buildVerificationUpdate(encodedRow, "Approved");
  assert.deepEqual(upd.fullUpdate, { status: "Approved", payment_status: "Verified" });
  assert.deepEqual(upd.fallbackUpdate, { status: "Approved | Cash | Trx: CASH" });

  assert.equal(
    isMissingColumnError({ code: "PGRST204", message: "Could not find the 'transaction_id' column" }),
    true,
  );
});

test("Bank Transfer is excluded and JazzCash/EasyPaisa numbers extract from description", () => {
  assert.deepEqual(ALLOWED_METHODS, ["JazzCash", "EasyPaisa", "Cash"]);

  const bankRejected = validateCompetitionPayment({
    regFee: 250,
    paymentMethod: "Bank Transfer",
    transactionId: "FT123456",
  });
  assert.equal(bankRejected.valid, false);

  const extracted = extractPaymentNumbersFromDescription(
    "Eligibility: Metric, FSc, BS, Madrasa\nExpected Test Date But Could Change: 30 December 2026\nJazzcash: 03441667794\nEasypaisa: 03449746411",
  );
  assert.deepEqual(extracted, {
    jazzcash: "03441667794",
    easypaisa: "03449746411",
  });

  const customExtracted = extractPaymentNumbersFromDescription(
    "JazzCash No: 0300-1122334 | EasyPaisa: 0345-5566778",
  );
  assert.deepEqual(customExtracted, {
    jazzcash: "03001122334",
    easypaisa: "03455566778",
  });
});

test("canAccessDownloads gates slip and book behind admin payment verification", () => {
  assert.equal(canAccessDownloads(null), false);
  assert.equal(canAccessDownloads({ status: "Pending", payment_status: "Pending" }), false);
  assert.equal(canAccessDownloads({ status: "Pending | JazzCash | Trx: TID123" }), false);
  assert.equal(canAccessDownloads({ status: "Rejected" }), false);
  assert.equal(canAccessDownloads({ status: "Approved", payment_status: "Verified" }), true);
  assert.equal(canAccessDownloads({ status: "Approved | Cash | Trx: CASH" }), true);
});

test("buildApplicantsPdfRows formats applicant details cleanly for PDF export", () => {
  const rows = buildApplicantsPdfRows(
    [
      {
        competition_id: 7,
        roll_no: "SYDF-PUB-1001",
        full_name: "Bilal Ahmad",
        father_name: "Tariq Ahmad",
        city: "Mingora",
        contact: "03001112223",
        status: "Pending | JazzCash | Trx: TID998877",
      },
      {
        competition_id: 7,
        roll_no: "SYDF-SCH-1002",
        full_name: "Sanaullah",
        father_name: "Fazal Rahman",
        school_name: "GHS Swat",
        class_grade: "10th",
        city: "Saidu Sharif",
        contact: "03441234567",
        payment_method: "Cash",
        transaction_id: "CASH",
        status: "Approved",
      },
    ],
    { "7": "Youth Quiz 2026" },
  );

  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    index: "1",
    rollNo: "SYDF-PUB-1001",
    fullName: "Bilal Ahmad",
    fatherName: "Tariq Ahmad",
    gender: "-",
    institutionCity: "Mingora",
    classGrade: "-",
    contact: "03001112223",
    cnic: "-",
    method: "JazzCash",
    transactionId: "TID998877",
    status: "Pending",
    competitionTitle: "Youth Quiz 2026",
  });
  assert.equal(rows[1].institutionCity, "GHS Swat / Saidu Sharif");
  assert.equal(rows[1].status, "Verified");
});

test("generateSerialRollNumber creates 4-digit non-1/2/3 serial numbers separated by gender", () => {
  assert.deepEqual(ALLOWED_GENDERS, ["Male", "Female"]);
  assert.equal(normalizeGender("male"), "Male");
  assert.equal(normalizeGender("FEMALE"), "Female");
  assert.equal(normalizeGender("other"), "");

  assert.throws(() => generateSerialRollNumber({ category: "Public", gender: "" }));

  // First Male starts with fixed 2-digit prefix 42xx (e.g. 4211..4249), ignores legacy random roll numbers
  const firstMale = generateSerialRollNumber({
    category: "Public",
    gender: "Male",
    existingRollNos: ["SYDF-PUB-9999", "SYDF-PUB-1234", "SYDF-PUB-M-4150"],
    randomFn: () => 0.57,
  });
  assert.match(firstMale, /^SYDF-PUB-M-42\d{2}$/);
  assert.equal(["1", "2", "3"].includes(firstMale.split("-").pop()[0]), false);

  // Subsequent Males increment strictly by +1 (e.g. 4233 -> 4234 -> 4235)
  const secondMale = generateSerialRollNumber({
    category: "Public",
    gender: "Male",
    existingRollNos: ["SYDF-PUB-9999", "SYDF-PUB-M-4233"],
    randomFn: () => 0.9,
  });
  assert.equal(secondMale, "SYDF-PUB-M-4234");

  const thirdMale = generateSerialRollNumber({
    category: "Public",
    gender: "Male",
    existingRollNos: ["SYDF-PUB-M-4233", "SYDF-PUB-M-4234"],
    randomFn: () => 0.1,
  });
  assert.equal(thirdMale, "SYDF-PUB-M-4235");

  // Female has its own fixed 2-digit prefix 72xx with independent +1 serial progression
  const firstFemale = generateSerialRollNumber({
    category: "Public",
    gender: "Female",
    existingRollNos: [firstMale, secondMale, thirdMale],
    randomFn: () => 0.5,
  });
  assert.match(firstFemale, /^SYDF-PUB-F-72\d{2}$/);
  assert.equal(["1", "2", "3"].includes(firstFemale.split("-").pop()[0]), false);

  const secondFemale = generateSerialRollNumber({
    category: "Public",
    gender: "Female",
    existingRollNos: [firstMale, secondMale, "SYDF-PUB-F-7233"],
    randomFn: () => 0.1,
  });
  assert.equal(secondFemale, "SYDF-PUB-F-7234");

  // inferGenderFromRegistration handles both explicit column and roll_no fallback
  assert.equal(inferGenderFromRegistration({ roll_no: firstMale }), "Male");
  assert.equal(inferGenderFromRegistration({ roll_no: firstFemale }), "Female");
  assert.equal(inferGenderFromRegistration({ gender: "Female", roll_no: "SYDF-PUB-1000" }), "Female");
});

