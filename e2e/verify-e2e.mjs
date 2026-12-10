import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { chromium } from "playwright-core";

const FRONTEND_URL = process.env.E2E_FRONTEND_URL || "http://127.0.0.1:3000";
const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000";
const VERIFICATION_DIR = path.resolve(import.meta.dirname, "..", "docs", "verification");
const CHROMIUM_EXECUTABLE =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
  "D:\\Projects File\\Claude code\\09-Development-Tools\\playwright-browsers\\chromium-1255\\chrome-win64\\chrome.exe";

const POSES = ["front_bite", "upper_arch", "lower_arch", "left_buccal", "right_buccal"];

/** Generate a real, valid, Pillow-decodable PNG image buffer of solid RGB color. */
function createValidPngBuffer(width, height, [r, g, b]) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function queryPostgresSingle(sql) {
  const projectRoot = path.resolve(import.meta.dirname, "..");
  const out = execSync(
    `docker compose exec -T db psql -U oral_app -d oral_capture -tAc "${sql.replaceAll('"', '\\"')}"`,
    { cwd: projectRoot, encoding: "utf-8" }
  );
  return out.trim();
}

function countUploadVolumeFiles() {
  const projectRoot = path.resolve(import.meta.dirname, "..");
  const out = execSync(
    `docker compose exec -T backend python -c "from pathlib import Path; print(len([p for p in Path('/data/uploads').iterdir() if p.is_file()]))"`,
    { cwd: projectRoot, encoding: "utf-8" }
  );
  return Number.parseInt(out.trim(), 10);
}

async function run() {
  fs.mkdirSync(VERIFICATION_DIR, { recursive: true });
  const runId = Date.now();
  const patientEmail = `patient.e2e.${runId}@example.com`;
  const intruderEmail = `intruder.e2e.${runId}@example.com`;
  const password = "ClinicUser2026!";

  const initialUploadCount = countUploadVolumeFiles();
  const results = {
    runId,
    patientEmail,
    steps: {},
    screenshots: [],
  };

  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(CHROMIUM_EXECUTABLE) ? CHROMIUM_EXECUTABLE : undefined,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--no-sandbox",
    ],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      permissions: ["camera"],
    });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // Step 1: Register patient in UI
    console.log("Step 1: Registering patient in UI...");
    await page.goto(`${FRONTEND_URL}/capture`, { waitUntil: "networkidle" });
    await page.getByTestId("auth-full-name").fill("Sara E2E Patient");
    await page.getByTestId("auth-email").fill(patientEmail);
    await page.getByTestId("auth-password").fill(password);
    await page.getByTestId("auth-submit-btn").click();

    await page.getByTestId("user-full-name").waitFor({ state: "visible", timeout: 15000 });
    await page.getByTestId("consent-gate-card").waitFor({ state: "visible", timeout: 15000 });
    await page.getByTestId("consent-checkbox").check();
    await page.getByTestId("consent-continue-btn").click();
    await page.getByTestId("capture-shutter-btn").waitFor({ state: "visible", timeout: 15000 });

    // Wait for fake webcam stream to be active
    await page.waitForFunction(
      () => {
        const video = document.querySelector('[data-testid="camera-video"]');
        return video instanceof HTMLVideoElement && video.readyState >= 2 && video.videoWidth > 0;
      },
      { timeout: 15000 }
    );

    const jwtToken = await page.evaluate(() => window.localStorage.getItem("oral_capture_jwt"));
    assert.ok(jwtToken && jwtToken.length > 20, "JWT token should be stored after registration");

    const dbUserCount = queryPostgresSingle(
      `SELECT count(*) FROM users WHERE email = '${patientEmail}'`
    );
    assert.equal(dbUserCount, "1", "Registered patient must exist in PostgreSQL users table");

    const shot1 = path.join(VERIFICATION_DIR, "01-guided-capture.png");
    await page.screenshot({ path: shot1, fullPage: true });
    results.screenshots.push(shot1);
    results.steps.step1_register_and_camera = "PASSED";

    // Step 2: Capture 2 poses via live fake webcam + 3 poses via file upload fallback
    console.log("Step 2: Capturing 2 poses via live webcam and 3 poses via file upload...");
    for (const poseKey of ["front_bite", "upper_arch"]) {
      await page.getByTestId(`step-btn-${poseKey}`).click();
      await page.getByTestId("capture-shutter-btn").click();
      await page.getByTestId("staged-preview-img").waitFor({ state: "visible", timeout: 10000 });
      await page.getByTestId("quality-check-banner").waitFor({ state: "visible", timeout: 10000 });
      await page.getByTestId("confirm-upload-btn").click();
      await page.getByTestId(`review-img-${poseKey}`).waitFor({ state: "visible", timeout: 15000 });
    }
    results.steps.step8_quality_advisory_banner = "PASSED";

    const uploadColors = {
      lower_arch: [24, 148, 136],
      left_buccal: [52, 118, 196],
      right_buccal: [112, 92, 180],
    };

    for (const [poseKey, rgb] of Object.entries(uploadColors)) {
      await page.getByTestId(`step-btn-${poseKey}`).click();
      const pngBuffer = createValidPngBuffer(480, 320, rgb);
      await page.getByTestId("file-upload-input").setInputFiles({
        name: `${poseKey}-upload.png`,
        mimeType: "image/png",
        buffer: pngBuffer,
      });
      await page.getByTestId("staged-preview-img").waitFor({ state: "visible", timeout: 10000 });
      await page.getByTestId("quality-check-banner").waitFor({ state: "visible", timeout: 10000 });
      await page.getByTestId("confirm-upload-btn").click();
      await page.getByTestId(`review-img-${poseKey}`).waitFor({ state: "visible", timeout: 15000 });
    }
    results.steps.step8_quality_advisory_banner = "PASSED";

    const sessionsAfter5 = await (
      await fetch(`${API_URL}/api/v1/sessions/me`, {
        headers: { Authorization: `Bearer ${jwtToken}` },
      })
    ).json();
    assert.equal(sessionsAfter5.length, 1);
    const sessionId = sessionsAfter5[0].id;
    assert.equal(sessionsAfter5[0].photos.length, 5, "All 5 poses should be persisted");
    results.steps.step2_webcam_and_upload_5_poses = "PASSED";

    // Step 3: Retake 1 pose (front_bite) and verify zero duplicate DB row & zero orphan file
    console.log("Step 3: Retaking front_bite pose and verifying clean replacement...");
    const filesBeforeRetake = countUploadVolumeFiles();
    await page.getByTestId("retake-pose-front_bite").click();
    await page.getByTestId("capture-shutter-btn").click();
    await page.getByTestId("staged-preview-img").waitFor({ state: "visible", timeout: 10000 });
    await page.getByTestId("confirm-upload-btn").click();
    await page.getByTestId("workspace-status").waitFor({ state: "visible", timeout: 15000 });

    const dbPhotoCount = queryPostgresSingle(
      `SELECT count(*) FROM oral_photos WHERE session_id = '${sessionId}'`
    );
    assert.equal(dbPhotoCount, "5", "PostgreSQL must still have exactly 5 oral_photos rows");

    const filesAfterRetake = countUploadVolumeFiles();
    assert.equal(
      filesAfterRetake,
      filesBeforeRetake,
      `Upload volume file count must not grow on retake (before=${filesBeforeRetake}, after=${filesAfterRetake})`
    );
    assert.equal(
      filesAfterRetake - initialUploadCount,
      5,
      "Exactly 5 new files should exist on the upload volume for this session"
    );
    results.steps.step3_retake_no_orphans = "PASSED";

    // Step 4: Full page reload -> verify all 5 photos reload cleanly from FastAPI + PostgreSQL
    console.log("Step 4: Reloading /capture to verify full PostgreSQL persistence...");
    await page.reload({ waitUntil: "networkidle" });
    for (const poseKey of POSES) {
      const img = page.getByTestId(`review-img-${poseKey}`);
      await img.waitFor({ state: "visible", timeout: 15000 });
      const loadedWidth = await img.evaluate((el) =>
        el instanceof HTMLImageElement ? el.naturalWidth : 0
      );
      assert.ok(loadedWidth > 0, `Reloaded image for ${poseKey} must render with naturalWidth > 0`);
    }
    results.steps.step4_reload_persistence = "PASSED";

    // Step 5: Submit session -> verify submitted badge & PostgreSQL status='submitted'
    console.log("Step 5: Submitting session and checking PostgreSQL status...");
    await page.getByTestId("submit-session-btn").click();
    await page.getByTestId("session-submitted-badge").waitFor({ state: "visible", timeout: 15000 });

    const dbSessionStatus = queryPostgresSingle(
      `SELECT status FROM photo_sessions WHERE id = '${sessionId}'`
    );
    assert.equal(dbSessionStatus, "submitted", "PostgreSQL photo_sessions.status must be submitted");

    const shot2 = path.join(VERIFICATION_DIR, "02-review-submitted.png");
    await page.screenshot({ path: shot2, fullPage: true });
    results.screenshots.push(shot2);
    results.steps.step5_submit_session = "PASSED";

    // Step 6: IDOR Security verification via API
    console.log("Step 6: Verifying IDOR protection with User B...");
    const regB = await fetch(`${API_URL}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: intruderEmail,
        full_name: "Bob Intruder",
        password,
      }),
    });
    assert.equal(regB.status, 201);

    const loginB = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: intruderEmail, password }).toString(),
    });
    assert.equal(loginB.status, 200);
    const tokenB = (await loginB.json()).access_token;

    const firstPhotoId = sessionsAfter5[0].photos[0].id;
    const unauthPhotoRes = await fetch(`${API_URL}/api/v1/photos/${firstPhotoId}/file`);
    assert.equal(unauthPhotoRes.status, 401, "Unauthenticated photo download must return 401");

    const idorSessionRes = await fetch(`${API_URL}/api/v1/sessions/${sessionId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(idorSessionRes.status, 403, "User B reading User A session must return 403");

    const idorPhotoRes = await fetch(`${API_URL}/api/v1/photos/${firstPhotoId}/file`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(idorPhotoRes.status, 403, "User B downloading User A photo must return 403");

    const idorDeleteRes = await fetch(`${API_URL}/api/v1/photos/${firstPhotoId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(idorDeleteRes.status, 403, "User B deleting User A photo must return 403");
    results.steps.step6_idor_security = "PASSED";

    // Step 7: FastAPI Swagger screenshot
    console.log("Step 7: Capturing FastAPI Swagger /docs screenshot...");
    await page.goto(`${API_URL}/docs`, { waitUntil: "networkidle" });
    await page.locator(".opblock").first().waitFor({ state: "visible", timeout: 15000 });
    const shot3 = path.join(VERIFICATION_DIR, "03-fastapi-swagger.png");
    await page.screenshot({ path: shot3, fullPage: true });
    results.screenshots.push(shot3);
    results.steps.step7_swagger_screenshot = "PASSED";

    // Step 9: Mobile viewport (390x844) + camera permission denied recovery + spoofed upload UI error
    console.log("Step 9: Testing mobile viewport, camera-denied fallback, and spoofed-file UI error...");
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: () =>
            Promise.reject(new DOMException("Permission denied", "NotAllowedError")),
        },
      });
    });

    const mobileEmail = `mobile.e2e.${runId}@example.com`;
    await mobilePage.goto(`${FRONTEND_URL}/capture`, { waitUntil: "networkidle" });
    await mobilePage.getByTestId("auth-full-name").fill("Mobile Patient");
    await mobilePage.getByTestId("auth-email").fill(mobileEmail);
    await mobilePage.getByTestId("auth-password").fill(password);
    await mobilePage.getByTestId("auth-submit-btn").click();
    await mobilePage.getByTestId("consent-gate-card").waitFor({ state: "visible", timeout: 15000 });
    await mobilePage.getByTestId("consent-checkbox").check();
    await mobilePage.getByTestId("consent-continue-btn").click();

    await mobilePage.getByText("Camera permission was denied", { exact: false }).waitFor({
      state: "visible",
      timeout: 15000,
    });

    const hasHorizontalOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    assert.equal(hasHorizontalOverflow, false, "Mobile /capture must have zero horizontal overflow");

    // Upload a spoofed .jpg text file -> expect clear backend validation error in UI
    // AND verify the staged controls remain visible (not silently wiped on upload failure).
    await mobilePage.getByTestId("file-upload-input").setInputFiles({
      name: "fake-image.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("not a real jpeg image payload"),
    });
    await mobilePage.getByTestId("confirm-upload-btn").click();
    await mobilePage.getByTestId("workspace-error").waitFor({ state: "visible", timeout: 15000 });
    await mobilePage.getByTestId("retake-staged-btn").waitFor({ state: "visible", timeout: 5000 });
    results.steps.step10_staged_preserved_on_error = "PASSED";

    const shot4 = path.join(VERIFICATION_DIR, "04-mobile-fallback.png");
    await mobilePage.screenshot({ path: shot4, fullPage: true });
    results.screenshots.push(shot4);
    await mobileContext.close();
    results.steps.step9_mobile_denied_and_spoof_ui = "PASSED";

    assert.equal(consoleErrors.length, 0, `Unexpected page errors: ${consoleErrors.join("; ")}`);
    results.status = "ALL_PASSED";
    results.sessionId = sessionId;
    results.consoleErrors = consoleErrors;

    fs.writeFileSync(
      path.join(VERIFICATION_DIR, "e2e-results.json"),
      JSON.stringify(results, null, 2)
    );
    console.log("E2E VERIFICATION COMPLETE:", JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("E2E VERIFICATION FAILED:", err);
  process.exit(1);
});
