import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Download,
  Pencil,
  Trash2,
  CheckCircle2,
  XCircle,
  Shield,
  Mail,
  Phone,
  X,
  Check,
  UserCheck,
  UserX,
  SlidersHorizontal,
  Eye,
} from 'lucide-react';
import { adminService } from '../../services/adminService';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { useDebounce } from '../../hooks/useDebounce';
import { isNonEmptyText, isValidEmail, isValidIndianPhone } from '../../utils/validators';
import { Pagination } from '../common/Pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

type UserRole = 'ADMIN' | 'WARDEN' | 'SECURITY' | 'STUDENT';

interface ManagedUser {
  id: string;
  email: string;
  role: UserRole;
  first_name: string;
  last_name: string;
  phone?: string;
  is_active: boolean;
  org_id?: string;
  created_at?: string;
  updated_at?: string;
  course?: string;
  semester?: string;
  batch?: string;
  enrollment_no?: string;
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  WARDEN: 'Warden',
  SECURITY: 'Security',
  STUDENT: 'Student',
};

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  ADMIN: 'bg-purple-50 text-purple-800 border-purple-200',
  WARDEN: 'bg-blue-50 text-blue-800 border-blue-200',
  SECURITY: 'bg-amber-50 text-amber-800 border-amber-200',
  STUDENT: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export const UserManagement: React.FC = () => {
  const { user: currentUser } = useAuth();
  const { showSuccess, showError, confirm } = useNotification();
  const isAdmin = currentUser?.role === 'ADMIN';

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters & Pagination
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 250);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Enroll User Modal
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [enrollFirstName, setEnrollFirstName] = useState('');
  const [enrollLastName, setEnrollLastName] = useState('');
  const [enrollEmail, setEnrollEmail] = useState('');
  const [enrollPhone, setEnrollPhone] = useState('');
  const [enrollRole, setEnrollRole] = useState<UserRole>(isAdmin ? 'WARDEN' : 'STUDENT');
  const [isEnrolling, setIsEnrolling] = useState(false);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('STUDENT');
  const [editActive, setEditActive] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Full Student Profile Fields (for STUDENT users)
  const [loadingStudentRecord, setLoadingStudentRecord] = useState(false);
  const [editStudentId, setEditStudentId] = useState<number | null>(null);
  const [editStudentName, setEditStudentName] = useState('');
  const [editEnrollmentNo, setEditEnrollmentNo] = useState('');
  const [editStudentEmail, setEditStudentEmail] = useState('');
  const [editGender, setEditGender] = useState<'M' | 'F'>('M');
  const [editFatherName, setEditFatherName] = useState('');
  const [editGuardianPhone, setEditGuardianPhone] = useState('');
  const [editEmergencyContact, setEditEmergencyContact] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editBatch, setEditBatch] = useState('');
  const [editAllotmentInfo, setEditAllotmentInfo] = useState('');

  // View User Details Modal
  const [viewingUser, setViewingUser] = useState<ManagedUser | null>(null);
  const [viewingStudentDetails, setViewingStudentDetails] = useState<any | null>(null);
  const [viewingRoleDetails, setViewingRoleDetails] = useState<any | null>(null);
  const [loadingViewDetails, setLoadingViewDetails] = useState(false);

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      const data = await adminService.getUsers();
      setUsers((data || []) as ManagedUser[]);
    } catch (err: any) {
      console.error('Failed to load users:', err);
      showError(err?.message || 'Failed to load user directory.');
    } finally {
      setIsLoading(false);
    }
  };

  // Wardens do not see/manage ADMIN accounts
  const scopedUsers = useMemo(() => {
    return isAdmin ? users : users.filter((u) => u.role !== 'ADMIN');
  }, [users, isAdmin]);

  const stats = useMemo(() => {
    const total = scopedUsers.length;
    const active = scopedUsers.filter((u) => u.is_active !== false).length;
    const inactive = total - active;
    const staffCount = scopedUsers.filter((u) => u.role !== 'STUDENT').length;
    return { total, active, inactive, staffCount };
  }, [scopedUsers]);

  const availableCourses = useMemo(() => {
    const set = new Set<string>();
    scopedUsers.forEach((u) => {
      if (u.role === 'STUDENT' && u.course) {
        set.add(u.course.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedUsers]);

  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    scopedUsers.forEach((u) => {
      if (u.role === 'STUDENT' && u.batch) {
        set.add(u.batch.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedUsers]);

  const filteredUsers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return scopedUsers.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (roleFilter === 'STUDENT' && courseFilter !== 'ALL') {
        if ((u.course || '').trim() !== courseFilter) return false;
      }
      if (roleFilter === 'STUDENT' && batchFilter !== 'ALL') {
        if ((u.batch || '').trim() !== batchFilter) return false;
      }
      const isAct = u.is_active !== false;
      if (statusFilter === 'ACTIVE' && !isAct) return false;
      if (statusFilter === 'INACTIVE' && isAct) return false;
      if (q) {
        const fullName = `${u.first_name || ''} ${u.last_name || ''}`.toLowerCase();
        const email = (u.email || '').toLowerCase();
        const phone = (u.phone || '').toLowerCase();
        const course = (u.course || '').toLowerCase();
        const batch = (u.batch || '').toLowerCase();
        const usn = (u.enrollment_no || '').toLowerCase();
        if (!fullName.includes(q) && !email.includes(q) && !phone.includes(q) && !course.includes(q) && !batch.includes(q) && !usn.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [scopedUsers, roleFilter, courseFilter, batchFilter, statusFilter, debouncedSearch]);

  useEffect(() => {
    setCurrentPage(1);
  }, [roleFilter, courseFilter, batchFilter, statusFilter, debouncedSearch]);

  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  const handleOpenEnroll = () => {
    setEnrollFirstName('');
    setEnrollLastName('');
    setEnrollEmail('');
    setEnrollPhone('');
    setEnrollRole(isAdmin ? 'WARDEN' : 'STUDENT');
    setShowEnrollModal(true);
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isNonEmptyText(enrollFirstName) || !isNonEmptyText(enrollEmail)) {
      showError('First name and email are required.');
      return;
    }
    if (!isValidEmail(enrollEmail)) {
      showError('Please enter a valid email address.');
      return;
    }
    if (enrollPhone.trim() && !isValidIndianPhone(enrollPhone)) {
      showError('Please enter a valid 10-digit phone number starting with 6-9.');
      return;
    }
    setIsEnrolling(true);
    try {
      await adminService.enrollUser({
        first_name: enrollFirstName,
        last_name: enrollLastName,
        email: enrollEmail,
        phone: enrollPhone,
        role: enrollRole,
      });
      showSuccess(`User "${enrollFirstName.trim()}" enrolled as ${ROLE_LABELS[enrollRole]}.`);
      setShowEnrollModal(false);
      await fetchUsers();
    } catch (err: any) {
      showError(err?.message || 'Failed to enroll user.');
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleOpenEdit = async (target: ManagedUser) => {
    setEditingUser(target);
    setEditFirstName(target.first_name || '');
    setEditLastName(target.last_name || '');
    setEditPhone(target.phone || '');
    setEditRole(target.role);
    setEditActive(target.is_active !== false);

    // Reset student fields
    setEditStudentId(null);
    setEditStudentName(`${target.first_name || ''} ${target.last_name || ''}`.trim());
    setEditEnrollmentNo('');
    setEditStudentEmail(target.email || '');
    setEditGender('M');
    setEditFatherName('');
    setEditGuardianPhone('');
    setEditEmergencyContact('');
    setEditCourse('');
    setEditSemester('');
    setEditBatch('');
    setEditAllotmentInfo('');

    if (target.role === 'STUDENT') {
      setLoadingStudentRecord(true);
      try {
        const stu = await adminService.getStudentRecordForProfile(target.id, target.email, target.phone);
        if (stu) {
          setEditStudentId(stu.id);
          setEditStudentName(stu.student_name || '');
          setEditEnrollmentNo(stu.enrollment_no || '');
          setEditStudentEmail(stu.email || target.email || '');
          setEditGender(stu.gender === 'F' ? 'F' : 'M');
          if (!target.phone && stu.phone) setEditPhone(stu.phone);
          setEditFatherName(stu.father_name || '');
          setEditGuardianPhone(stu.guardian_phone || '');
          setEditEmergencyContact(stu.emergency_contact || '');
          setEditCourse(stu.course || '');
          setEditSemester(stu.semester || '');
          setEditBatch(stu.batch || '');
          setEditAllotmentInfo(
            stu.room_allotted
              ? `${stu.hostel_name || 'Hostel'} · Room ${stu.room_no || 'N/A'} · Bed ${stu.bed_number || '1'}`
              : 'Unallotted'
          );
        }
      } finally {
        setLoadingStudentRecord(false);
      }
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!isNonEmptyText(editFirstName)) {
      showError('First name is required.');
      return;
    }
    if (editPhone.trim() && !isValidIndianPhone(editPhone)) {
      showError('Please enter a valid 10-digit phone number starting with 6-9.');
      return;
    }
    if (editingUser.role === 'STUDENT' && editStudentId) {
      if (editStudentEmail.trim() && !isValidEmail(editStudentEmail)) {
        showError('Please enter a valid student email address.');
        return;
      }
      if (editGuardianPhone.trim() && !isValidIndianPhone(editGuardianPhone)) {
        showError('Please enter a valid 10-digit guardian phone number starting with 6-9.');
        return;
      }
      if (editEmergencyContact.trim() && !isValidIndianPhone(editEmergencyContact)) {
        showError('Please enter a valid 10-digit emergency contact number starting with 6-9.');
        return;
      }
    }
    setIsSavingEdit(true);
    try {
      await adminService.updateUserProfile(editingUser.id, {
        first_name: editFirstName,
        last_name: editLastName,
        phone: editPhone,
        ...(isAdmin ? { role: editRole } : {}),
        is_active: editingUser.id === currentUser?.id ? true : editActive,
      });

      if (editingUser.role === 'STUDENT' && editStudentId) {
        await adminService.updateStudent(editStudentId, {
          student_name: (editStudentName || `${editFirstName} ${editLastName}`).trim(),
          enrollment_no: editEnrollmentNo.trim().toUpperCase(),
          email: editStudentEmail.trim() || editingUser.email,
          gender: editGender,
          phone: editPhone.trim(),
          father_name: editFatherName.trim(),
          guardian_phone: editGuardianPhone.trim(),
          emergency_contact: editEmergencyContact.trim(),
          course: editCourse.trim(),
          semester: editSemester.trim(),
          batch: editBatch.trim(),
        });
      }

      showSuccess('User updated successfully.');
      setEditingUser(null);
      await fetchUsers();
    } catch (err: any) {
      showError(err?.message || 'Failed to update user.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleOpenView = async (target: ManagedUser) => {
    setViewingUser(target);
    setViewingStudentDetails(null);
    setViewingRoleDetails(null);
    setLoadingViewDetails(true);
    try {
      if (target.role === 'STUDENT') {
        const stu = await adminService.getStudentRecordForProfile(target.id, target.email, target.phone);
        setViewingStudentDetails(stu);
      } else {
        const details = await adminService.getRoleDetailsForProfile(target);
        setViewingRoleDetails(details);
      }
    } finally {
      setLoadingViewDetails(false);
    }
  };

  const handleToggleActive = async (target: ManagedUser) => {
    if (target.id === currentUser?.id) {
      showError('You cannot deactivate your own account.');
      return;
    }
    const nextActive = target.is_active === false;
    const actionLabel = nextActive ? 'activate' : 'deactivate';
    const ok = await confirm({
      title: `${nextActive ? 'Activate' : 'Deactivate'} User`,
      message: `Are you sure you want to ${actionLabel} ${target.first_name || target.email}?`,
      confirmText: nextActive ? 'Activate' : 'Deactivate',
    });
    if (!ok) return;

    try {
      await adminService.updateUserProfile(target.id, { is_active: nextActive });
      showSuccess(`User ${nextActive ? 'activated' : 'deactivated'}.`);
      setViewingUser((prev) => (prev && prev.id === target.id ? { ...prev, is_active: nextActive } : prev));
      await fetchUsers();
    } catch (err: any) {
      showError(err?.message || `Failed to ${actionLabel} user.`);
    }
  };

  const handleDeleteUser = async (target: ManagedUser) => {
    if (target.id === currentUser?.id) {
      showError('You cannot delete your own account.');
      return;
    }
    const ok = await confirm({
      title: 'Delete User',
      message: `Permanently delete ${target.first_name || target.email} (${ROLE_LABELS[target.role]})? This cannot be undone.`,
      confirmText: 'Delete User',
    });
    if (!ok) return;

    try {
      await adminService.bulkUserAction([target.id], 'delete');
      showSuccess('User removed from directory.');
      await fetchUsers();
    } catch (err: any) {
      showError(err?.message || 'Failed to delete user.');
    }
  };

  const handleExportCSV = () => {
    if (filteredUsers.length === 0) {
      showError('No user records available to export.');
      return;
    }
    const headers = ['Sl. No', 'First Name', 'Last Name', 'Email', 'Role', 'USN', 'Course', 'Semester', 'Batch', 'Phone', 'Status', 'Created At'];
    const escapeCsv = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredUsers.map((u, idx) =>
      [
        escapeCsv(idx + 1),
        escapeCsv(u.first_name || ''),
        escapeCsv(u.last_name || ''),
        escapeCsv(u.email || ''),
        escapeCsv(ROLE_LABELS[u.role] || u.role),
        escapeCsv(u.enrollment_no || ''),
        escapeCsv(u.course || ''),
        escapeCsv(u.semester || ''),
        escapeCsv(u.batch || ''),
        escapeCsv(u.phone || ''),
        escapeCsv(u.is_active !== false ? 'Active' : 'Inactive'),
        escapeCsv(u.created_at ? new Date(u.created_at).toLocaleDateString() : ''),
      ].join(',')
    );
    const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `HMS_User_Directory_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const allowedRoleOptions: UserRole[] = isAdmin
    ? ['ADMIN', 'WARDEN', 'SECURITY', 'STUDENT']
    : ['WARDEN', 'SECURITY', 'STUDENT'];

  return (
    <div className="space-y-6 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">User Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Enroll accounts, manage roles & status, and export directory
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportCSV}
            className="px-4 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handleOpenEnroll}
            className="px-5 py-2.5 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] transition-all shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Enroll User</span>
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Users</span>
            <div className="text-2xl font-bold text-slate-900 mt-1">{isLoading ? '...' : stats.total}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0B1437] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active</span>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{isLoading ? '...' : stats.active}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Inactive</span>
            <div className="text-2xl font-bold text-rose-700 mt-1">{isLoading ? '...' : stats.inactive}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
            <UserX className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Staff Accounts</span>
            <div className="text-2xl font-bold text-slate-900 mt-1">{isLoading ? '...' : stats.staffCount}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
            <Shield className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, email, or phone..."
            className="w-full bg-slate-50 pl-10 pr-4 py-2 rounded-full text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilterModal(true)}
            className={`px-4 py-2 rounded-full text-xs font-semibold border transition-all flex items-center gap-2 cursor-pointer ${
              roleFilter !== 'ALL' || courseFilter !== 'ALL' || batchFilter !== 'ALL' || statusFilter !== 'ALL'
                ? 'bg-[#0B1437] text-white border-[#0B1437] shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter</span>
            {(() => {
              const activeCount =
                (roleFilter !== 'ALL' ? 1 : 0) +
                (roleFilter === 'STUDENT' && courseFilter !== 'ALL' ? 1 : 0) +
                (roleFilter === 'STUDENT' && batchFilter !== 'ALL' ? 1 : 0) +
                (statusFilter !== 'ALL' ? 1 : 0);
              return activeCount > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-bold">
                  {activeCount}
                </span>
              ) : null;
            })()}
          </button>
        </div>
      </div>

      {/* User Directory Table & Mobile Cards */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {/* Mobile View */}
        <div className="block md:hidden divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-10 text-center text-slate-400 text-xs">Loading user directory...</div>
          ) : paginatedUsers.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs">No users match your filters.</div>
          ) : (
            paginatedUsers.map((u) => {
              const fullName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email;
              const isAct = u.is_active !== false;
              const isSelf = u.id === currentUser?.id;
              return (
                <div key={u.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#0B1437] text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {fullName[0]?.toUpperCase() || 'U'}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm truncate">{fullName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{u.email}</div>
                        {u.role === 'STUDENT' && (u.course || u.semester || u.batch) && (
                          <div className="text-[11px] font-medium text-teal-800 truncate mt-0.5">
                            {[u.enrollment_no, u.course, u.semester ? `Sem ${u.semester}` : null, u.batch].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${ROLE_BADGE_STYLES[u.role] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{u.phone || 'No phone'}</span>
                    <span className={`inline-flex items-center gap-1 font-semibold ${isAct ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {isAct ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {isAct ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      onClick={() => handleOpenView(u)}
                      className="py-1.5 px-3 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 cursor-pointer flex items-center gap-1"
                      title="View User Details"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                    <button
                      onClick={() => handleOpenEdit(u)}
                      className="flex-1 py-1.5 px-3 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                    >
                      Edit
                    </button>
                    {!isSelf && (
                      <button
                        onClick={() => handleDeleteUser(u)}
                        className="p-1.5 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                        title="Delete User"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600 border-collapse">
            <thead className="bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">User</th>
                <th className="px-4 py-3.5">Role</th>
                <th className="px-4 py-3.5">Contact</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                    Loading user directory...
                  </td>
                </tr>
              ) : paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((u) => {
                  const fullName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email;
                  const isAct = u.is_active !== false;
                  const isSelf = u.id === currentUser?.id;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-[#0B1437] text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {fullName[0]?.toUpperCase() || 'U'}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-sm">
                              {fullName} {isSelf && <span className="text-[10px] text-slate-400 font-normal">(You)</span>}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" />
                              <span>{u.email}</span>
                            </div>
                            {u.role === 'STUDENT' && (u.course || u.semester || u.batch) && (
                              <div className="text-[11px] font-medium text-teal-800 mt-0.5">
                                {[u.enrollment_no, u.course, u.semester ? `Sem ${u.semester}` : null, u.batch].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${ROLE_BADGE_STYLES[u.role] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                          {ROLE_LABELS[u.role] || u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-mono text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {u.phone || 'N/A'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            isAct
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {isAct ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          {isAct ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleOpenView(u)}
                            className="p-2 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                            title="View User Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(u)}
                            className="p-2 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                            title="Edit User"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {!isSelf && (
                            <button
                              onClick={() => handleDeleteUser(u)}
                              className="p-2 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {filteredUsers.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={filteredUsers.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 25, 50]}
          itemName="users"
          variant="card"
        />
      )}

      {/* View User Details Modal */}
      {viewingUser && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className={`bg-white w-full ${viewingUser.role === 'STUDENT' ? 'max-w-xl' : 'max-w-md'} rounded-3xl p-6 border border-slate-200 shadow-2xl my-8 max-h-[90vh] flex flex-col`}>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#0B1437] text-white font-bold text-sm flex items-center justify-center shrink-0">
                  {(`${viewingUser.first_name || ''} ${viewingUser.last_name || ''}`.trim() || viewingUser.email)[0]?.toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-900 truncate">
                    {`${viewingUser.first_name || ''} ${viewingUser.last_name || ''}`.trim() || viewingUser.email}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">{viewingUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingUser(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-4 overflow-y-auto flex-1 pr-1 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Role</span>
                  <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ROLE_BADGE_STYLES[viewingUser.role] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                    {ROLE_LABELS[viewingUser.role] || viewingUser.role}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Account Status</span>
                  <span className={`inline-flex items-center gap-1 mt-1 font-bold ${viewingUser.is_active !== false ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {viewingUser.is_active !== false ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    {viewingUser.is_active !== false ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Phone</span>
                  <span className="font-mono font-semibold text-slate-800 block mt-1">
                    {viewingUser.phone || viewingStudentDetails?.phone || viewingRoleDetails?.warden?.phone || viewingRoleDetails?.security?.phone || 'N/A'}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Email</span>
                  <span className="font-medium text-slate-800 block mt-1 break-all">
                    {viewingUser.email}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Joined On</span>
                  <span className="font-semibold text-slate-800 block mt-1">
                    {viewingUser.created_at ? new Date(viewingUser.created_at).toLocaleDateString() : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Last Updated</span>
                  <span className="font-semibold text-slate-800 block mt-1">
                    {viewingUser.updated_at ? new Date(viewingUser.updated_at).toLocaleDateString() : 'N/A'}
                  </span>
                </div>
              </div>

              {viewingUser.role === 'WARDEN' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Warden Assignment & Staff Details
                  </h4>
                  {loadingViewDetails ? (
                    <div className="py-4 text-center text-slate-400">Loading warden details...</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Designation</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.warden?.designation || 'Hostel Warden'}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Experience</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.warden?.experience !== undefined && viewingRoleDetails?.warden?.experience !== null
                            ? `${viewingRoleDetails.warden.experience} yrs`
                            : 'N/A'}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Assigned Hostel(s)</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.assignedHostels?.length > 0
                            ? viewingRoleDetails.assignedHostels.join(', ')
                            : 'Not Assigned'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {viewingUser.role === 'SECURITY' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Security Personnel Details
                  </h4>
                  {loadingViewDetails ? (
                    <div className="py-4 text-center text-slate-400">Loading security details...</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Designation</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.security?.designation || 'Security Guard'}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Shift</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.security?.shift || 'General'}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Gate / Post</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.security?.gate_assigned || 'Main Gate'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {viewingUser.role === 'ADMIN' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Administrator Organization Details
                  </h4>
                  {loadingViewDetails ? (
                    <div className="py-4 text-center text-slate-400">Loading organization details...</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Organization</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">
                          {viewingRoleDetails?.organization?.name || 'Hostel Organization'}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Access Scope</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">Full Organization Admin</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {viewingUser.role === 'STUDENT' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Student Institutional Details
                    </h4>
                    {viewingStudentDetails && (
                      <span className="w-fit whitespace-nowrap shrink-0 text-[11px] font-semibold px-3 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                        {viewingStudentDetails.room_allotted
                          ? `${viewingStudentDetails.hostel_name || 'Hostel'} · Room ${viewingStudentDetails.room_no || 'N/A'} · Bed ${viewingStudentDetails.bed_number || '1'}`
                          : 'Unallotted'}
                      </span>
                    )}
                  </div>

                  {loadingViewDetails ? (
                    <div className="py-4 text-center text-slate-400">Loading student details...</div>
                  ) : !viewingStudentDetails ? (
                    <div className="py-2 text-amber-700">No linked student directory record found.</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Full Name</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.student_name || 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">USN / Enrollment</span>
                        <span className="font-mono font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.enrollment_no || 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Gender</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.gender === 'F' ? 'Female' : 'Male'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Course / Branch</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.course || 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Semester</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.semester ? `Sem ${viewingStudentDetails.semester}` : 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Batch</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.batch || 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Father / Guardian</span>
                        <span className="font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.father_name || 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Guardian Phone</span>
                        <span className="font-mono font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.guardian_phone || 'N/A'}</span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/70">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Emergency Contact</span>
                        <span className="font-mono font-semibold text-slate-900 block mt-0.5">{viewingStudentDetails.emergency_contact || 'N/A'}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2.5 pt-4 border-t border-slate-100 shrink-0">
              {viewingUser.id !== currentUser?.id ? (
                <button
                  type="button"
                  onClick={() => handleToggleActive(viewingUser)}
                  className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
                    viewingUser.is_active !== false
                      ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                >
                  {viewingUser.is_active !== false ? 'Deactivate Account' : 'Activate Account'}
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setViewingUser(null)}
                className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter Modal Popup */}
      {showFilterModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 border border-slate-200 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#0B1437]" />
                <h3 className="text-base font-bold text-slate-900">Filter Users</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFilterModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Role</label>
                <Select
                  value={roleFilter}
                  onValueChange={(val) => {
                    const nextRole = val as 'ALL' | UserRole;
                    setRoleFilter(nextRole);
                    if (nextRole !== 'STUDENT') {
                      setCourseFilter('ALL');
                      setBatchFilter('ALL');
                    }
                  }}
                >
                  <SelectTrigger className="w-full bg-slate-50 rounded-xl border-slate-200 text-xs font-semibold">
                    <SelectValue placeholder="All Roles" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Roles</SelectItem>
                    {allowedRoleOptions.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {roleFilter === 'STUDENT' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Course</label>
                    <Select value={courseFilter} onValueChange={setCourseFilter}>
                      <SelectTrigger className="w-full bg-slate-50 rounded-xl border-slate-200 text-xs font-semibold">
                        <SelectValue placeholder="All Courses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Courses</SelectItem>
                        {availableCourses.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Batch</label>
                    <Select value={batchFilter} onValueChange={setBatchFilter}>
                      <SelectTrigger className="w-full bg-slate-50 rounded-xl border-slate-200 text-xs font-semibold">
                        <SelectValue placeholder="All Batches" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Batches</SelectItem>
                        {availableBatches.map((b) => (
                          <SelectItem key={b} value={b}>
                            {b}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status</label>
                <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val as 'ALL' | 'ACTIVE' | 'INACTIVE')}>
                  <SelectTrigger className="w-full bg-slate-50 rounded-xl border-slate-200 text-xs font-semibold">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Status</SelectItem>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="INACTIVE">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setRoleFilter('ALL');
                  setCourseFilter('ALL');
                  setBatchFilter('ALL');
                  setStatusFilter('ALL');
                }}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setShowFilterModal(false)}
                className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] cursor-pointer"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Enroll User Modal */}
      {showEnrollModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Enroll New User</h3>
                <p className="text-xs text-slate-500">Creates login credentials and emails temporary password</p>
              </div>
              <button
                onClick={() => setShowEnrollModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEnrollSubmit} className="pt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    First Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={enrollFirstName}
                    onChange={(e) => setEnrollFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    value={enrollLastName}
                    onChange={(e) => setEnrollLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Institutional Email <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={enrollEmail}
                  onChange={(e) => setEnrollEmail(e.target.value)}
                  placeholder="user@amc.edu"
                  className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Role <span className="text-rose-500">*</span>
                  </label>
                  <Select value={enrollRole} onValueChange={(v) => setEnrollRole(v as UserRole)}>
                    <SelectTrigger className="w-full bg-slate-50 rounded-xl border-slate-200 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allowedRoleOptions.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={enrollPhone}
                    onChange={(e) => setEnrollPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit number"
                    className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isEnrolling}
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isEnrolling ? 'Enrolling...' : 'Enroll User'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className={`bg-white w-full ${editingUser.role === 'STUDENT' ? 'max-w-2xl' : 'max-w-md'} rounded-3xl p-6 border border-slate-200 shadow-2xl my-8 max-h-[90vh] flex flex-col`}>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Edit User Profile</h3>
                <p className="text-xs text-slate-500">{editingUser.email}</p>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="pt-4 space-y-4 overflow-y-auto flex-1 pr-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    First Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editFirstName}
                    onChange={(e) => setEditFirstName(e.target.value)}
                    className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    value={editLastName}
                    onChange={(e) => setEditLastName(e.target.value)}
                    className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full bg-slate-50 px-3.5 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                  <Select
                    value={editRole}
                    onValueChange={(v) => setEditRole(v as UserRole)}
                    disabled={!isAdmin || editingUser.id === currentUser?.id}
                  >
                    <SelectTrigger className="w-full bg-slate-50 rounded-xl border-slate-200 text-xs disabled:opacity-60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allowedRoleOptions.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {editingUser.role === 'STUDENT' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Student Institutional Profile (Admin Editable)
                    </h4>
                    {editAllotmentInfo && (
                      <span className="w-fit whitespace-nowrap shrink-0 text-[11px] font-semibold px-3 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                        {editAllotmentInfo}
                      </span>
                    )}
                  </div>

                  {loadingStudentRecord ? (
                    <div className="py-4 text-center text-xs text-slate-400">Loading student profile details...</div>
                  ) : !editStudentId ? (
                    <div className="py-2 text-xs text-amber-700">
                      No linked student directory record found for this account yet.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Student Full Name</label>
                          <input
                            type="text"
                            value={editStudentName}
                            onChange={(e) => setEditStudentName(e.target.value)}
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">USN / Enrollment No</label>
                          <input
                            type="text"
                            value={editEnrollmentNo}
                            onChange={(e) => setEditEnrollmentNo(e.target.value)}
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs font-mono border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gender</label>
                          <Select value={editGender} onValueChange={(v) => setEditGender(v as 'M' | 'F')}>
                            <SelectTrigger className="w-full bg-white rounded-xl border-slate-200 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="M">Male</SelectItem>
                              <SelectItem value="F">Female</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Course / Branch</label>
                          <input
                            type="text"
                            value={editCourse}
                            onChange={(e) => setEditCourse(e.target.value)}
                            placeholder="e.g. B.E CSE"
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Semester</label>
                          <input
                            type="text"
                            value={editSemester}
                            onChange={(e) => setEditSemester(e.target.value)}
                            placeholder="e.g. 6"
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Batch</label>
                          <input
                            type="text"
                            value={editBatch}
                            onChange={(e) => setEditBatch(e.target.value)}
                            placeholder="e.g. 2022-2026"
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Father / Guardian Name</label>
                          <input
                            type="text"
                            value={editFatherName}
                            onChange={(e) => setEditFatherName(e.target.value)}
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Guardian Phone</label>
                          <input
                            type="tel"
                            maxLength={10}
                            value={editGuardianPhone}
                            onChange={(e) => setEditGuardianPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs font-mono border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Emergency Contact</label>
                          <input
                            type="tel"
                            maxLength={10}
                            value={editEmergencyContact}
                            onChange={(e) => setEditEmergencyContact(e.target.value.replace(/\D/g, '').slice(0, 10))}
                            className="w-full bg-white px-3 py-2 rounded-xl text-xs font-mono border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {editingUser.id !== currentUser?.id && (
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0B1437]"
                  />
                  <span>Account Active</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingEdit ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
