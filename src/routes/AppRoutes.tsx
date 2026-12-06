import React, { Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ProtectedRoute } from "./ProtectedRoute";
import { AppShell } from "../components/layout/AppShell";
import { LoadingSpinner } from "../components/common/LoadingSpinner";

// Eagerly loaded Public, Auth & Core ERP Modules for 0ms instant click navigation
import { PublicHome } from "../pages/PublicHome";
import { Login } from "../pages/Login";
import { Unauthorized } from "../pages/Unauthorized";
import { ConfigError } from "../pages/ConfigError";
import { NotFound } from "../pages/NotFound";
import { Dashboard } from "../pages/Dashboard";
import { Students } from "../pages/Students";
import { Enquiries } from "../pages/Enquiries";
import { Teachers } from "../pages/Teachers";
import { Batches } from "../pages/Batches";
import { Attendance } from "../pages/Attendance";
import { Fees } from "../pages/Fees";
import { Academics } from "../pages/Academics";
import { Timetable } from "../pages/Timetable";
import { HomeworkMaterials } from "../pages/HomeworkMaterials";
import { Announcements } from "../pages/Announcements";
import { Reports } from "../pages/Reports";
import { Settings } from "../pages/Settings";
import { Portal } from "../pages/Portal";
import { FinanceDashboard } from "../pages/FinanceDashboard";
import { Expenses } from "../pages/Expenses";
import { TeacherPayroll } from "../pages/TeacherPayroll";
import { ClassDiary } from "../pages/ClassDiary";
import { MenuPage } from "../pages/MenuPage";

const lazyPage = <T extends Record<string, any>>(
  loader: () => Promise<T>,
  exportName: keyof T
) =>
  React.lazy(() =>
    loader().then((mod) => ({ default: mod[exportName] as React.ComponentType<any> }))
  );

const DataMigration = lazyPage(() => import("../pages/DataMigration"), "DataMigration");

const RouteFallback: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
    <LoadingSpinner label="Loading module..." size="lg" />
  </div>
);

export const AppRoutes: React.FC = () => {
  const { isAuthenticated, role, user, signOut } = useAuth();

  const workspacePath =
    role === "student"
      ? "/portal"
      : role === "accountant"
      ? "/finance"
      : "/dashboard";

  const wrapWithShell = (title: string, component: React.ReactNode) => (
    <AppShell
      pageTitle={title}
      userRole={role}
      userName={user?.full_name || "Institute User"}
      onSignOut={signOut}
    >
      <Suspense fallback={<RouteFallback />}>{component}</Suspense>
    </AppShell>
  );

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-[#0b1220] text-slate-800 dark:text-slate-100">
          <LoadingSpinner label="Loading Pradeep Classes..." size="lg" />
        </div>
      }
    >
      <Routes>
        {/* Public SEO Website Routes */}
        <Route
          path="/"
          element={
            isAuthenticated ? (
              <Navigate to={workspacePath} replace />
            ) : (
              <PublicHome initialSection="home" />
            )
          }
        />
        <Route path="/home" element={<PublicHome initialSection="home" />} />
        <Route path="/courses" element={<PublicHome initialSection="courses" />} />
        <Route path="/contact" element={<PublicHome initialSection="contact" />} />

        {/* Auth & Utility Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="/config-error" element={<ConfigError />} />

        {/* Overview / Dashboard */}
        <Route
          path="/dashboard"
          element={
            role === "student" ? (
              <Navigate to="/portal" replace />
            ) : role === "accountant" ? (
              <Navigate to="/finance" replace />
            ) : (
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
                {wrapWithShell("Overview", <Dashboard />)}
              </ProtectedRoute>
            )
          }
        />

        {/* Students Directory */}
        <Route
          path="/students"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin"]}>
              {wrapWithShell("Students", <Students />)}
            </ProtectedRoute>
          }
        />

        {/* Public Admission Enquiries CRM */}
        <Route
          path="/enquiries"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin"]}>
              {wrapWithShell("Admission Enquiries", <Enquiries />)}
            </ProtectedRoute>
          }
        />

        {/* Teachers Directory */}
        <Route
          path="/teachers"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin"]}>
              {wrapWithShell("Teachers", <Teachers />)}
            </ProtectedRoute>
          }
        />

        {/* Batches Management */}
        <Route
          path="/batches"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
              {wrapWithShell("Batches", <Batches />)}
            </ProtectedRoute>
          }
        />

        {/* Attendance Roll Call */}
        <Route
          path="/attendance"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
              {wrapWithShell("Attendance", <Attendance />)}
            </ProtectedRoute>
          }
        />

        {/* Fee Records & Payment Ledger */}
        <Route
          path="/fees"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Fee Management", <Fees />)}
            </ProtectedRoute>
          }
        />

        {/* Dedicated Finance Sub-Pages */}
        <Route
          path="/finance"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Finance Overview & P&L", <FinanceDashboard initialView="overview" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/cash-profit"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Cash & Profit Desk", <FinanceDashboard initialView="cash_profit" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/sales-leads"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Sales & Leads CRM", <FinanceDashboard initialView="sales_leads" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/stock-ops"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Stock & Campus Operations", <FinanceDashboard initialView="stock_ops" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/expenses"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Expense Ledger", <Expenses />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/payroll"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Teacher Payroll", <TeacherPayroll />)}
            </ProtectedRoute>
          }
        />

        {/* Academics & Exams */}
        <Route
          path="/academics"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
              {wrapWithShell("Exams & Marks", <Academics />)}
            </ProtectedRoute>
          }
        />

        {/* Class Diary & Lesson Tracking */}
        <Route
          path="/diary"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Class Diary & Syllabus", <ClassDiary />)}
            </ProtectedRoute>
          }
        />

        {/* Timetable */}
        <Route
          path="/timetable"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Timetable", <Timetable />)}
            </ProtectedRoute>
          }
        />

        {/* Dedicated Study Materials, Homework & Doubts Pages */}
        <Route
          path="/materials"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Study Materials & Notes", <HomeworkMaterials initialTab="materials" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/materials/homework"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Homework & Assignments", <HomeworkMaterials initialTab="homework" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/materials/doubts"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Student Doubt Desk", <HomeworkMaterials initialTab="doubts" />)}
            </ProtectedRoute>
          }
        />

        {/* Announcements & WhatsApp Queue */}
        <Route
          path="/announcements"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Announcements", <Announcements />)}
            </ProtectedRoute>
          }
        />

        {/* Centralized Export & Reports Hub */}
        <Route
          path="/reports"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
              {wrapWithShell("Export & Reports Hub", <Reports />)}
            </ProtectedRoute>
          }
        />

        {/* Data Migration Center (Owner Only) */}
        <Route
          path="/migration"
          element={
            <ProtectedRoute allowedRoles={["owner"]}>
              {wrapWithShell("Data Migration Center", <DataMigration />)}
            </ProtectedRoute>
          }
        />

        {/* Dedicated Settings & Administration Pages */}
        <Route
          path="/settings"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant", "teacher", "student"]}>
              {wrapWithShell("My Profile & Security", <Settings initialTab="my-profile" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/users"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin"]}>
              {wrapWithShell("User Accounts & Logins", <Settings initialTab="users" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/whatsapp"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin"]}>
              {wrapWithShell("WhatsApp Cloud API", <Settings initialTab="whatsapp" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/activity"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin"]}>
              {wrapWithShell("Owner Activity & Audit Log", <Settings initialTab="activity" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/backup"
          element={
            <ProtectedRoute allowedRoles={["owner"]}>
              {wrapWithShell("Backup & Crisis Recovery", <Settings initialTab="backup" />)}
            </ProtectedRoute>
          }
        />

        {/* All Modules Menu Page (Accessible by all authenticated roles) */}
        <Route
          path="/menu"
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant", "teacher", "student"]}>
              {wrapWithShell("All Modules", <MenuPage />)}
            </ProtectedRoute>
          }
        />

        {/* Dedicated Student Academic Portal Pages */}
        <Route
          path="/portal"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Portal", <Portal initialTab="overview" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/homework"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Homework", <Portal initialTab="homework" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/attendance"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Attendance", <Portal initialTab="attendance" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/exams"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Exams & Results", <Portal initialTab="exams" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/fees"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Fees & Receipts", <Portal initialTab="fees" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/materials"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Study Materials", <Portal initialTab="materials" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/timetable"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Timetable", <Portal initialTab="timetable" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/doubts"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Doubt Desk", <Portal initialTab="doubts" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/badges"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Streaks & Merit Badges", <Portal initialTab="gamification" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/certificates"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Official Certificates", <Portal initialTab="certificates" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/documents"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Documents Vault", <Portal initialTab="documents" />)}
            </ProtectedRoute>
          }
        />

        {/* Friendly 404 Not Found Page */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};
