import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CERAMIC_PACKAGE_OPTIONS,
  getServiceQuotePresetKey,
  SERVICE_TIER_QUOTE_PRESETS,
} from "../src/lib/quote-presets.ts";
import {
  calculateEstimate,
  getFullDetailPriceRows,
  getFullDetailPriceSummary,
  getFullDetailStartingPrices,
  getCeramicPackageStartingPrice,
  serviceLabel,
} from "../src/lib/pricing.ts";
import { CHRISTMAS_CERAMIC_PROMOTION } from "../src/lib/christmas-ceramic-promotion.ts";
import { QuoteUploadSession } from "../src/lib/quote-upload-session.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("maps each service tier to a supported quote preset", () => {
  assert.deepEqual(SERVICE_TIER_QUOTE_PRESETS, {
    interior: "interior",
    exterior: "exterior",
    packages: "full",
    ceramic: null,
    "paint-protection": "combo",
    "paint-correction": "paint-correction",
  });

  for (const [tierId, presetKey] of Object.entries(
    SERVICE_TIER_QUOTE_PRESETS,
  )) {
    if (tierId === "ceramic") {
      assert.equal(getServiceQuotePresetKey(tierId), undefined);
    } else {
      assert.equal(getServiceQuotePresetKey(tierId), presetKey);
    }
  }
});

test("maps each ceramic package to its own quote key", () => {
  assert.deepEqual(
    CERAMIC_PACKAGE_OPTIONS.map(({ label, key }) => [label, key]),
    [
      ["Prestige Protection", "ceramic-prestige-protection"],
      ["Prestige Premium", "ceramic-prestige-premium"],
      ["Prestige Elite", "ceramic-prestige-elite"],
    ],
  );

  for (const option of CERAMIC_PACKAGE_OPTIONS) {
    assert.equal(
      getServiceQuotePresetKey("ceramic", option.key),
      option.key,
    );
  }
  assert.equal(getServiceQuotePresetKey("ceramic", "unknown"), undefined);
});

test("ceramic package starting prices remain custom quotes", () => {
  const startingPrices = [1000, 1200, 1450];

  CERAMIC_PACKAGE_OPTIONS.forEach((option, index) => {
    assert.equal(
      getCeramicPackageStartingPrice(option.key),
      startingPrices[index],
    );

    const estimate = calculateEstimate({
      vehicleSize: "car",
      services: [option.key],
      conditions: [],
    });

    assert.equal(estimate.requiresCustomQuote, true);
    assert.equal(estimate.low, 0);
    assert.equal(estimate.high, 0);
    assert.equal(estimate.serviceLabel, option.label);
  });
});

test("Full Detail prices switch at midnight in America/Moncton only", () => {
  const immediatelyBefore = new Date("2027-01-01T03:59:59.999Z");
  const effectiveInstant = new Date("2027-01-01T04:00:00.000Z");
  const beforeRows = getFullDetailPriceRows(immediatelyBefore);
  const afterRows = getFullDetailPriceRows(effectiveInstant);

  assert.equal(beforeRows.length, 8);
  assert.deepEqual(
    beforeRows.map(({ price }) => price),
    [200, 225, 275, 300, 350, 300, 300, 350],
  );
  assert.deepEqual(
    afterRows.map(({ price }) => price),
    [200, 225, 250, 300, 350, 250, 300, 350],
  );

  assert.equal(
    getFullDetailStartingPrices(immediatelyBefore)["midsize-suv"],
    275,
  );
  assert.equal(
    getFullDetailStartingPrices(effectiveInstant)["midsize-suv"],
    250,
  );
  assert.match(
    getFullDetailPriceSummary(immediatelyBefore),
    /Regular \/ Mid-Size SUVs from \$275 CAD/,
  );
  assert.match(
    getFullDetailPriceSummary(effectiveInstant),
    /Regular \/ Mid-Size SUVs from \$250 CAD/,
  );
  assert.match(
    getFullDetailPriceSummary(effectiveInstant),
    /Small \/ Mid-Size Pickup Trucks from \$250 CAD/,
  );

  assert.equal(
    calculateEstimate(
      {
        vehicleSize: "small-mid-pickup",
        services: ["full"],
        conditions: [],
      },
      immediatelyBefore,
    ).low,
    300,
  );
  assert.equal(
    calculateEstimate(
      {
        vehicleSize: "small-mid-pickup",
        services: ["full"],
        conditions: [],
      },
      effectiveInstant,
    ).low,
    250,
  );
  assert.equal(
    calculateEstimate(
      {
        vehicleSize: "full-size-pickup",
        services: ["full"],
        conditions: [],
      },
      effectiveInstant,
    ).low,
    300,
  );

  for (const service of ["interior", "exterior", "maintenance"]) {
    assert.equal(
      calculateEstimate(
        {
          vehicleSize: "midsize-suv",
          services: [service],
          conditions: [],
        },
        immediatelyBefore,
      ).low,
      275,
    );
    assert.equal(
      calculateEstimate(
        {
          vehicleSize: "midsize-suv",
          services: [service],
          conditions: [],
        },
        effectiveInstant,
      ).low,
      275,
    );
  }

  for (const date of [immediatelyBefore, effectiveInstant]) {
    assert.equal(
      calculateEstimate(
        {
          vehicleSize: "midsize-suv",
          services: ["combo"],
          conditions: [],
        },
        date,
      ).low,
      550,
    );
    assert.equal(
      calculateEstimate(
        {
          vehicleSize: "midsize-suv",
          services: ["paint-enhancement"],
          conditions: [],
        },
        date,
      ).low,
      300,
    );
  }
});

test("legacy ceramic quote keys remain supported but are not package options", () => {
  const legacyPackages = [
    ["ceramic-3", "3-Year Ceramic Protection"],
    ["ceramic-6", "System X 6-Year Ceramic Coating"],
    ["ceramic-correction", "Correction + 6-Year Ceramic"],
  ];

  for (const [key, label] of legacyPackages) {
    assert.equal(getServiceQuotePresetKey("ceramic", key), key);
    assert.equal(serviceLabel(key), label);
    assert.equal(
      calculateEstimate({
        vehicleSize: "car",
        services: [key],
        conditions: [],
      }).requiresCustomQuote,
      true,
    );
  }

  assert.equal(
    CERAMIC_PACKAGE_OPTIONS.some((option) => option.key === "ceramic-correction"),
    false,
  );
});

test("Christmas introductory prices use the permanent package quote keys", () => {
  const permanentStartingPrices = [1000, 1200, 1450];
  const promotionalStartingPrices = [950, 1100, 1250];

  CERAMIC_PACKAGE_OPTIONS.forEach((option, index) => {
    assert.equal(
      getServiceQuotePresetKey("ceramic", option.key),
      option.key,
    );
    assert.equal(
      getCeramicPackageStartingPrice(option.key),
      permanentStartingPrices[index],
    );
    assert.equal(
      CHRISTMAS_CERAMIC_PROMOTION.startingPrices[option.key],
      promotionalStartingPrices[index],
    );
    assert.notEqual(
      CHRISTMAS_CERAMIC_PROMOTION.startingPrices[option.key],
      getCeramicPackageStartingPrice(option.key),
    );
  });

  assert.equal(CHRISTMAS_CERAMIC_PROMOTION.bookingDeadline, "December 31, 2026");
  assert.equal(
    CHRISTMAS_CERAMIC_PROMOTION.installationWindow,
    "January or February 2027",
  );
  assert.equal(CHRISTMAS_CERAMIC_PROMOTION.depositAmount, 150);
});

test("ignores an old upload failure after the dialog is reopened", async () => {
  let displayedCount = 0;
  const sessions = new QuoteUploadSession((count) => {
    displayedCount = count;
  });
  const oldSession = sessions.startSession();
  assert.equal(sessions.beginUploads(oldSession, 1), 1);

  const upload = deferred();
  let newSessionError = "existing error";
  const completion = sessions.runUpload(
    oldSession,
    () => upload.promise,
    () => assert.fail("stale upload must not add a photo"),
    (error) => {
      newSessionError = error.message;
    },
  );

  sessions.closeSession(oldSession);
  const newSession = sessions.startSession();
  newSessionError = null;
  assert.equal(displayedCount, 0);

  upload.reject(new Error("old upload failed"));
  await completion;

  assert.equal(newSessionError, null);
  assert.equal(sessions.getUploadingCount(newSession), 0);
});

test("old success cannot add a photo or decrement a new active upload", async () => {
  let displayedCount = 0;
  const sessions = new QuoteUploadSession((count) => {
    displayedCount = count;
  });
  const photos = [];

  const oldSession = sessions.startSession();
  sessions.beginUploads(oldSession, 1);
  const oldUpload = deferred();
  const oldCompletion = sessions.runUpload(
    oldSession,
    () => oldUpload.promise,
    (path) => photos.push(path),
    () => assert.fail("stale upload must not show an error"),
  );

  sessions.closeSession(oldSession);
  const newSession = sessions.startSession();
  sessions.beginUploads(newSession, 1);
  const newUpload = deferred();
  const newCompletion = sessions.runUpload(
    newSession,
    () => newUpload.promise,
    (path) => photos.push(path),
    (error) => assert.fail(`active upload failed: ${error}`),
  );

  oldUpload.resolve("pending/old-photo.jpg");
  await oldCompletion;
  assert.deepEqual(photos, []);
  assert.equal(displayedCount, 1);
  assert.equal(sessions.getUploadingCount(newSession), 1);

  newUpload.resolve("pending/new-photo.jpg");
  await newCompletion;
  assert.deepEqual(photos, ["pending/new-photo.jpg"]);
  assert.equal(displayedCount, 0);
});

test("active-session uploads add photos and update the displayed count", async () => {
  let displayedCount = 0;
  const sessions = new QuoteUploadSession((count) => {
    displayedCount = count;
  });
  const sessionId = sessions.startSession();
  assert.equal(sessions.beginUploads(sessionId, 2), 2);
  assert.equal(displayedCount, 2);

  const photos = [];
  await sessions.runUpload(
    sessionId,
    async () => "pending/first-photo.jpg",
    (path) => photos.push(path),
    (error) => assert.fail(`active upload failed: ${error}`),
  );
  assert.equal(displayedCount, 1);

  await sessions.runUpload(
    sessionId,
    async () => "pending/second-photo.jpg",
    (path) => photos.push(path),
    (error) => assert.fail(`active upload failed: ${error}`),
  );

  assert.deepEqual(photos, [
    "pending/first-photo.jpg",
    "pending/second-photo.jpg",
  ]);
  assert.equal(displayedCount, 0);
});

test("reopening resets the count and an old completion cannot decrement it", async () => {
  let displayedCount = 0;
  const sessions = new QuoteUploadSession((count) => {
    displayedCount = count;
  });
  const oldSession = sessions.startSession();
  sessions.beginUploads(oldSession, 2);
  const oldUpload = deferred();
  const oldCompletion = sessions.runUpload(
    oldSession,
    () => oldUpload.promise,
    () => assert.fail("stale upload must not add a photo"),
    () => assert.fail("stale upload must not show an error"),
  );

  sessions.closeSession(oldSession);
  const newSession = sessions.startSession();
  assert.equal(displayedCount, 0);
  assert.equal(sessions.getUploadingCount(newSession), 0);

  sessions.beginUploads(newSession, 1);
  oldUpload.resolve("pending/late-photo.jpg");
  await oldCompletion;

  assert.equal(displayedCount, 1);
  assert.equal(sessions.getUploadingCount(newSession), 1);
});
