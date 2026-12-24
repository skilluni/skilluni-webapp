import type { DashboardTab } from "../types/dashboard";

// ─── Tab Definitions ─────────────────────────────────────────────────────────

export const DASHBOARD_TABS: { id: DashboardTab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview",   icon: "grid" },
  { id: "courses",  label: "My Courses", icon: "book" },
  { id: "profile",  label: "Profile",    icon: "user" },
];

// ─── Overview Labels ─────────────────────────────────────────────────────────

export const OVERVIEW = {
  greeting: "Welcome back",
  subtitle: "Here's your learning progress at a glance.",
  stats: {
    enrolled: "Courses Enrolled",
    completed: "Lessons Completed",
    total: "Total Lessons",
  },
  continueCard: {
    title: "Continue Learning",
    resumeLabel: "Resume",
    emptyTitle: "No courses yet",
    emptyDescription: "Browse our course catalog and start learning today.",
    exploreCta: "Explore Courses",
  },
};

// ─── Courses Tab Labels ──────────────────────────────────────────────────────

export const COURSES_TAB = {
  title: "My Courses",
  subtitle: "All your enrolled courses and progress.",
  continueCta: "Continue",
  viewCta: "View Course",
  progressLabel: "complete",
  lessonsLabel: "lessons",
  emptyTitle: "No courses enrolled",
  emptyDescription: "Start your learning journey by enrolling in a course.",
  exploreCta: "Browse Courses",
};

// ─── Profile Tab Labels ─────────────────────────────────────────────────────

export const PROFILE = {
  title: "Profile",
  subtitle: "Manage your account and personalise your avatar.",
  avatarSection: "Choose Avatar",
  accountSection: "Account Information",
  securitySection: "Security & Change Password",
  securitySubtitle: "Update your password to keep your account secure.",
  fields: {
    email: "Email",
    username: "Username",
    name: "Display Name",
    institution: "Institution Type",
    boardOfStudy: "Board of Study",
    class: "Class",
    schoolName: "School Name",
    universityName: "University Name",
    course: "Course / Programme",
    currentPassword: "Current Password",
    newPassword: "New Password",
    confirmPassword: "Confirm New Password",
  },
  readOnlyHint: "Cannot be changed",
  saveLabel: "Save Changes",
  savingLabel: "Saving…",
  savedLabel: "Saved!",
  updatePasswordLabel: "Update Password",
  updatingPasswordLabel: "Updating Password…",
  passwordUpdatedLabel: "Password Changed!",
};
