import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_STUDENT_PHOTO_BYTES,
  validateStudentPhotoFile,
} from "../utils/documentValidation";
import { isValidUuid, sanitizeOptionalUuid } from "../utils/financeHelpers";
import { canUseRolePreviewFallback } from "../utils/roleCapabilities";

test("validateStudentPhotoFile accepts JPG, PNG, and WebP photos up to 2 MB", () => {
  assert.equal(
    validateStudentPhotoFile({
      name: "student_passport.jpg",
      size: 420 * 1024,
      type: "image/jpeg",
    }).valid,
    true
  );

  assert.equal(
    validateStudentPhotoFile({
      name: "avatar.png",
      size: 1024 * 1024,
      type: "image/png",
    }).valid,
    true
  );

  assert.equal(
    validateStudentPhotoFile({
      name: "portrait.webp",
      size: MAX_STUDENT_PHOTO_BYTES,
      type: "image/webp",
    }).valid,
    true
  );
});

test("validateStudentPhotoFile rejects oversized, empty, or non-image files", () => {
  const oversized = validateStudentPhotoFile({
    name: "big_scan.jpg",
    size: MAX_STUDENT_PHOTO_BYTES + 1,
    type: "image/jpeg",
  });
  assert.equal(oversized.valid, false);
  assert.match(oversized.error || "", /2 MB/i);

  const wrongExt = validateStudentPhotoFile({
    name: "marksheet.pdf",
    size: 50000,
    type: "application/pdf",
  });
  assert.equal(wrongExt.valid, false);
  assert.match(wrongExt.error || "", /JPG, PNG, or WebP/i);

  const emptyFile = validateStudentPhotoFile({
    name: "empty.png",
    size: 0,
    type: "image/png",
  });
  assert.equal(emptyFile.valid, false);
});

test("sanitizeOptionalUuid strips synthetic starter package IDs like pkg-1 and preserves valid UUIDs", () => {
  assert.equal(sanitizeOptionalUuid("pkg-1"), null);
  assert.equal(sanitizeOptionalUuid("pkg-5"), null);
  assert.equal(sanitizeOptionalUuid(""), null);
  assert.equal(sanitizeOptionalUuid(null), null);
  assert.equal(isValidUuid("pkg-1"), false);

  const validUuid = "550e8400-e29b-41d4-a716-446655440000";
  assert.equal(isValidUuid(validUuid), true);
  assert.equal(sanitizeOptionalUuid(` ${validUuid} `), validUuid);
});

test("canUseRolePreviewFallback fails closed for real users and allows only Owner/Admin synthetic preview", () => {
  assert.equal(canUseRolePreviewFallback(null), false);
  assert.equal(canUseRolePreviewFallback(undefined), false);
  assert.equal(
    canUseRolePreviewFallback({
      isActive: false,
      adminRole: "admin",
      adminUserId: "u1",
      targetUserId: "u1",
    }),
    false
  );
  assert.equal(
    canUseRolePreviewFallback({
      isActive: true,
      adminRole: "student",
      adminUserId: "u1",
      targetUserId: "u1",
    }),
    false
  );
  assert.equal(
    canUseRolePreviewFallback({
      isActive: true,
      adminRole: "teacher",
      adminUserId: "u1",
      targetUserId: "u1",
    }),
    false
  );
  assert.equal(
    canUseRolePreviewFallback({
      isActive: true,
      adminRole: "admin",
      adminUserId: "u1",
      targetUserId: "u2",
    }),
    false
  );
  assert.equal(
    canUseRolePreviewFallback({
      isActive: true,
      adminRole: "admin",
      adminUserId: "u1",
      targetUserId: "u1",
    }),
    true
  );
  assert.equal(
    canUseRolePreviewFallback({
      isActive: true,
      adminRole: "admin",
      adminUserId: "u-admin",
      targetUserId: "u-admin",
    }),
    true
  );
});
