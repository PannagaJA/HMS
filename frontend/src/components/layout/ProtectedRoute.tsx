import React, { useState } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Menu, Bell, User as UserIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { Role } from '../../types';
import { Sidebar } from '../common/Sidebar';
import { announcementService } from '../../services/announcementService';
import { supabase } from '../../lib/supabase';
import { apiClient } from '../../api/apiClient';

interface ProtectedRouteProps {
  allowedRoles?: Role[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles }) => {
  const { user, isLoading } = useAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const navigate = useNavigate();

  const isStudent = user?.role === 'STUDENT';
  const { data: studentData } = useQuery<{ profile?: { student_name?: string } }>({
    queryKey: ['studentProfile'],
    queryFn: async () => {
      const res = await apiClient.get<{ profile?: { student_name?: string } }>('/student/students/my_profile/');
      return res.data;
    },
    enabled: isStudent,
    staleTime: 1000 * 60 * 5,
  });

  React.useEffect(() => {
    if (!user) return;

    // Initial and dynamic fetch
    const refreshCount = () => {
      if (user?.role && user?.id) {
        announcementService.getUnreadCount(user.role, user.id).then(setUnreadCount);
      }
    };

    refreshCount();

    // Request Notification permissions for the OS-level ping
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    // Subscribe to announcements and read status changes
    const channel = supabase
      .channel('public:announcements:badge-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, (payload) => {
        refreshCount();
        if (payload.eventType === 'INSERT') {
          const newAnnouncement = payload.new as any;
          const userRole = (user.role || '').toUpperCase();
          const targetRoles = (newAnnouncement?.target_roles || []).map((r: string) => r.toUpperCase());
          const createdByRole = (newAnnouncement?.created_by_role || '').toUpperCase();
          if ((targetRoles.includes(userRole) || targetRoles.includes('ALL')) && createdByRole !== userRole) {
            // Play chime sound
            const audio = new Audio('/notification.wav');
            audio.play().catch(e => console.log('Audio autoplay blocked:', e));

            // OS Notification
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('New Announcement', {
                body: newAnnouncement.title,
                icon: '/amc-favicon.png'
              });
            }
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements_read' }, () => {
        refreshCount();
      })
      .subscribe();

    // Listen for custom read event
    const handleRead = () => {
      refreshCount();
    };
    window.addEventListener('announcementRead', handleRead);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('announcementRead', handleRead);
    };
  }, [user?.id, user?.role]);

  if (isLoading) {
    return (
      <div className="h-screen w-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-4 border-[#0B1437] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user || user.is_active === false) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (user.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
    if (user.role === 'WARDEN') return <Navigate to="/warden/dashboard" replace />;
    if (user.role === 'SECURITY') return <Navigate to="/security/scanner" replace />;
    return <Navigate to="/student/dashboard" replace />;
  }

  const isUsn = (val?: string) => /^[0-9]{1,2}[A-Za-z]{2,5}[0-9]{2}[A-Za-z]{2}[0-9]{2,4}$/i.test(val || '');

  const formatRoleDefault = (role?: string) => {
    if (!role) return 'Hostel Member';
    switch (role.toUpperCase()) {
      case 'ADMIN': return 'Admin';
      case 'WARDEN': return 'Hostel Warden';
      case 'SECURITY': return 'Security';
      case 'STUDENT': return 'Resident Student';
      default: return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
    }
  };

  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim();

  const headerDisplayName = isStudent
    ? (studentData?.profile?.student_name || (fullName && !isUsn(user.first_name) ? fullName : 'Resident Student'))
    : (fullName || user.username || (user.email ? user.email.split('@')[0] : '') || formatRoleDefault(user.role));

  const avatarInitial = (headerDisplayName && headerDisplayName !== 'Resident Student' && headerDisplayName !== 'Hostel Member')
    ? headerDisplayName.charAt(0).toUpperCase()
    : (user.first_name ? user.first_name.charAt(0).toUpperCase() : (isStudent ? 'S' : user.role ? user.role.charAt(0).toUpperCase() : 'U'));

  return (
    <div className="flex h-screen h-[100dvh] w-screen overflow-hidden bg-[#f0f4f8]">
      {/* Left Sidebar */}
      <Sidebar isOpen={mobileSidebarOpen} onClose={() => setMobileSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen h-[100dvh] overflow-hidden">
        {/* Unified Top App Bar */}
        <div className="sticky top-0 h-16 px-4 sm:px-6 lg:px-8 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between shrink-0 z-40">

          {/* Left Side: Mobile Menu & Logo */}
          <div className="flex items-center gap-3 lg:hidden">
            <button
              onClick={() => setMobileSidebarOpen(true)}
              className="p-2 -ml-2 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 transition-colors cursor-pointer active:scale-95 shadow-2xs"
              aria-label="Open Navigation Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          {/* Left Side: Welcome Text */}
          {user && (
            <div className="flex flex-col items-start ml-2 lg:ml-2 mt-0.5 min-w-0">
              <span className="text-[8px] sm:text-[9px] text-slate-400 font-bold uppercase tracking-widest leading-none mb-1">
                Welcome Back
              </span>
              <span className="text-[12px] sm:text-[14px] font-semibold text-slate-800 leading-none truncate max-w-[120px] sm:max-w-none">
                {headerDisplayName}
              </span>
            </div>
          )}

          {/* Spacer */}
          <div className="flex-1"></div>

          {/* Right Side: Role Badge, Notifications, Profile */}
          <div className="flex items-center gap-3 sm:gap-4 ml-auto">
            {/* Role Badge */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-blue-900 text-[10px] font-bold border border-blue-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
              <span>{user?.role || 'PORTAL'}</span>
            </div>

            <div className="w-px h-6 bg-slate-200 hidden sm:block"></div>

            {/* Notification Bell */}
            <button
              onClick={() => navigate(`/${user?.role?.toLowerCase() || 'student'}/announcements`)}
              className="relative p-2 rounded-full hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-0 right-0 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* User Profile */}
            <button
              onClick={() => navigate(`/${user?.role?.toLowerCase() || 'student'}/profile`)}
              className="flex items-center gap-2 p-1 rounded-full hover:bg-slate-100 transition-colors cursor-pointer border border-transparent hover:border-slate-200"
              aria-label="User Profile"
            >
              <div className="w-8 h-8 rounded-full bg-[#0B1437] text-white flex items-center justify-center font-bold text-sm shadow-sm">
                {avatarInitial}
              </div>
            </button>
          </div>
        </div>

        {/* Dynamic Page Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-16 sm:pb-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
