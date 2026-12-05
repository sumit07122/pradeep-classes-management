import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { getMobileNavItemsForRole, MobileBottomNav } from "../components/layout/MobileBottomNav";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

// 1. Student RBAC bottom nav
const studentNav = getMobileNavItemsForRole("student");
const studentPaths = studentNav.map((n) => n.path);
assert(studentPaths.includes("/portal"), "Student nav must include /portal");
assert(studentPaths.includes("/diary"), "Student nav must include /diary");
assert(studentPaths.includes("/timetable"), "Student nav must include /timetable");
assert(!studentPaths.includes("/fees") && !studentPaths.includes("/finance"), "Student nav must not expose finance/fees admin routes");

// 2. Owner/Admin RBAC bottom nav (strictly no accountant-only routes)
for (const role of ["owner", "admin"] as const) {
  const paths = getMobileNavItemsForRole(role).map((n) => n.path);
  assert(paths.includes("/dashboard"), `${role} nav must include /dashboard`);
  assert(paths.includes("/attendance"), `${role} nav must include /attendance`);
  assert(paths.includes("/students"), `${role} nav must include /students`);
  assert(!paths.includes("/fees") && !paths.includes("/finance"), `${role} nav must preserve strict accountant-only RBAC`);
}

// 3. Teacher RBAC bottom nav
const teacherPaths = getMobileNavItemsForRole("teacher").map((n) => n.path);
assert(teacherPaths.includes("/dashboard"), "Teacher nav must include /dashboard");
assert(teacherPaths.includes("/attendance"), "Teacher nav must include /attendance");
assert(teacherPaths.includes("/diary"), "Teacher nav must include /diary");
assert(!teacherPaths.includes("/fees") && !teacherPaths.includes("/finance"), "Teacher nav must not include finance routes");

// 4. Accountant RBAC bottom nav
const accPaths = getMobileNavItemsForRole("accountant").map((n) => n.path);
assert(accPaths.includes("/finance"), "Accountant nav must include /finance");
assert(accPaths.includes("/fees"), "Accountant nav must include /fees");
assert(accPaths.includes("/finance/expenses"), "Accountant nav must include /finance/expenses");

// 5. Render MobileBottomNav linking to /menu
const navHtml = renderToStaticMarkup(
  React.createElement(
    MemoryRouter,
    { initialEntries: ["/portal"] },
    React.createElement(MobileBottomNav, {
      userRole: "student",
    })
  )
);
assert(navHtml.includes("Home") && navHtml.includes("Menu") && navHtml.includes('href="/menu"'), "MobileBottomNav must render Home and /menu link");

console.log("All mobile shell navigation tests passed");
