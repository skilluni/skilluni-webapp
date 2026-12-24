"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";
import type { DashboardTab } from "../../types/dashboard";
import type { DashboardCourse, DashboardStats } from "../../types/dashboard";
import type { Profile } from "../../components/providers/AuthProvider";
import DashboardSidebar from "./DashboardSidebar";
import OverviewTab from "./OverviewTab";
import CoursesTab from "./CoursesTab";
import ProfileTab from "./ProfileTab";

type DashboardShellProps = {
  profile: Profile;
  courses: DashboardCourse[];
  stats: DashboardStats;
  token: string;
  onSignOut: () => void;
  onProfileUpdate: () => Promise<void>;
  onUnenroll?: (courseId: string) => void | Promise<void>;
};

export default function DashboardShell({
  profile,
  courses,
  stats,
  token,
  onSignOut,
  onProfileUpdate,
  onUnenroll,
}: DashboardShellProps) {
  const tab = useSearchParams().get("tab");
  const activeTab = tab === "courses" || tab === "profile" ? tab : "overview";

  const handleTabChange = useCallback((tab: DashboardTab) => {
    // Update URL without full navigation
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState({}, "", url.toString());
  }, []);


  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-[calc(100vh-4rem)]">
      {/* Sidebar */}
      <DashboardSidebar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        userName={profile.name}
        username={profile.username}
        avatarId={profile.avatar_id}
        onSignOut={onSignOut}
      />

      {/* Main Content */}
      <main className="flex-1 px-5 py-8 md:px-10 md:py-10 overflow-y-auto">
        {activeTab === "overview" && (
          <OverviewTab
            userName={profile.name}
            avatarId={profile.avatar_id}
            stats={stats}
            courses={courses}
          />
        )}
        {activeTab === "courses" && (
          <CoursesTab courses={courses} onUnenroll={onUnenroll} />
        )}
        {activeTab === "profile" && (
          <ProfileTab
            key={profile.id}
            profile={profile}
            token={token}
            onProfileUpdate={onProfileUpdate}
            onSignOut={onSignOut}
          />
        )}
      </main>
    </div>
  );
}
