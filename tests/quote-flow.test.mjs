import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CERAMIC_PACKAGE_OPTIONS,
  getServiceQuotePresetKey,
  SERVICE_TIER_QUOTE_PRESETS,
} from "../src/lib/quote-presets.ts";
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
      ["3-Year Ceramic Protection", "ceramic-3"],
      ["System X 6-Year Ceramic Coating", "ceramic-6"],
      ["Correction + 6-Year Ceramic", "ceramic-correction"],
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
