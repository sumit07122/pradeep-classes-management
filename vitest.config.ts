import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/tests/securityHardening.test.ts",
      "src/tests/dashboardIsolationAndFinance.test.ts",
      "src/tests/historicalDateFiltering.test.ts",
      "src/tests/portalHub.test.ts",
      "src/tests/appHubComponents.test.ts",
      "src/tests/mobileShellNav.test.ts",
      "src/tests/sidebarAndPwaIntegration.test.ts",
      "src/tests/layoutAutoFitAndStorage.test.ts",
      "src/tests/pwa.test.ts",
      "src/tests/authRedirect.test.ts",
      "src/tests/segmentedLogin.test.ts",
      "src/tests/financePortalAccess.test.ts",
      "src/tests/registerRosterMapping.test.ts",
      "src/tests/userManagementUi.test.ts",
      "src/tests/coursesAndClassrooms.test.ts",
      "src/tests/customFeeConcessions.test.ts",
      "src/tests/multiTeacherAllocation.test.ts",
      "src/tests/teacherAttendance.test.ts",
      "src/tests/timetableWeeklySync.test.ts",
    ],
  },
});
