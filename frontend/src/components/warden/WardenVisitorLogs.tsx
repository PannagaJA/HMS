import React, { useEffect, useState } from 'react';
import {
  Search,
  Plus,
  Building2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { apiClient } from '../../api/apiClient';
import type { VisitorLog, HostelStudent, Hostel } from '../../types';
import { useNotification } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import { wardenService } from '../../services/wardenService';
import { adminService } from '../../services/adminService';
import { useDebounce } from '../../hooks/useDebounce';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Pagination } from '../common/Pagination';
import { formatFloorRoom } from '../../utils/formatters';
import { isNonEmptyText, isValidIndianPhone } from '../../utils/validators';

export const WardenVisitorLogs: React.FC = () => {
  const { user } = useAuth();
  const { showSuccess, showError, confirm } = useNotification();
  const [logs, setLogs] = useState<VisitorLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<HostelStudent[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [selectedHostelId, setSelectedHostelId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [checkInTab, setCheckInTab] = useState<'STUDENT' | 'ENQUIRY'>('STUDENT');
  const [modalHostelId, setModalHostelId] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [formData, setFormData] = useState({
    student: '',
    visitor_name: '',
    mobile_number: '',
    purpose: '',
  });

  useEffect(() => {
    fetchVisitorLogs();
    fetchHostels();

    const channel = supabase
      .channel('warden_visitor_logs_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visitor_logs' }, () => {
        fetchVisitorLogs();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const fetchHostels = async () => {
    try {
      let hostList: Hostel[] = [];
      if (user?.role === 'WARDEN') {
        hostList = await wardenService.getAssignedHostels(user.id);
      } else {
        hostList = await adminService.getHostels();
      }
      setHostels(hostList);
      setSelectedHostelId('');
      if (hostList.length > 0 && !modalHostelId) {
        setModalHostelId(String(hostList[0].id));
      }
    } catch (err) {
      console.error('Failed to load hostels', err);
    }
  };

  const fetchVisitorLogs = async () => {
    try {
      const res = await apiClient.get<VisitorLog[]>('/warden/visitor-logs/');
      setLogs(res.data);
    } catch (err) {
      console.error('Failed to load visitor logs', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStudents = async (hostelId?: string) => {
    try {
      setIsLoadingStudents(true);
      const url = hostelId && hostelId !== 'ALL'
        ? `/warden/visitor-students/?hostel_id=${hostelId}`
        : '/warden/visitor-students/';
      const res = await apiClient.get<any[]>(url);
      setStudents(res.data || []);
    } catch (err) {
      console.error('Failed to load students', err);
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const handleOpenAddModal = () => {
    const initialHostel = (selectedHostelId && selectedHostelId !== 'ALL')
      ? selectedHostelId
      : (hostels.length > 0 ? String(hostels[0].id) : '');
    setModalHostelId(initialHostel);
    setFormData({ student: '', visitor_name: '', mobile_number: '', purpose: '' });
    setShowAddModal(true);
    fetchStudents(initialHostel);
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEnquiry = checkInTab === 'ENQUIRY';
    if (!isEnquiry && !formData.student) {
      showError('Please select a resident student.');
      return;
    }
    if (!isNonEmptyText(formData.visitor_name)) {
      showError('Please enter the visitor name.');
      return;
    }
    if (!isValidIndianPhone(formData.mobile_number)) {
      showError('Please enter a valid 10-digit mobile number starting with 6-9.');
      return;
    }
    if (!isNonEmptyText(formData.purpose)) {
      showError('Please enter the purpose of visit.');
      return;
    }
    try {
      const st = students.find((s: any) => String(s.id) === String(formData.student));
      const studentId = isEnquiry ? undefined : Number(formData.student);
      const targetHostelId = modalHostelId ? Number(modalHostelId) : ((st as any)?.hostel_id || (st as any)?.hostel || (st as any)?.room_detail?.hostel_id || 1);

      await apiClient.post('/hms/visitor-logs/', {
        student_id: studentId,
        student_name: isEnquiry ? 'General / Campus Enquiry' : st?.student_name,
        enrollment_no: isEnquiry ? 'N/A' : st?.enrollment_no,
        student_room: isEnquiry ? 'Reception / Office' : ((st as any)?.room_no || (st as any)?.room_number),
        room_id: (st as any)?.room_id || undefined,
        hostel: targetHostelId,
        hostel_id: targetHostelId,
        visitor_name: formData.visitor_name,
        visitor_phone: formData.mobile_number,
        mobile_number: formData.mobile_number,
        relation: isEnquiry ? 'Enquiry' : 'Parent',
        purpose: formData.purpose || (isEnquiry ? 'General Enquiry' : 'Visit'),
        status: 'CHECKED_IN'
      });

      showSuccess(`Visitor ${formData.visitor_name} check-in registered.`);
      setShowAddModal(false);
      setFormData({ student: '', visitor_name: '', mobile_number: '', purpose: '' });
      fetchVisitorLogs();
    } catch (err: any) {
      showError(err.message || err.response?.data?.error || 'Failed to register visitor');
    }
  };

  const handleCheckout = async (id: number) => {
    const isConfirmed = await confirm({
      title: 'Checkout Visitor',
      message: 'Mark this visitor as checked out of the hostel premises?',
      confirmText: 'Check Out'
    });
    if (!isConfirmed) return;

    try {
      const { error } = await supabase
        .from('visitor_logs')
        .update({ check_out_time: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;

      showSuccess('Visitor checked out successfully.');
      fetchVisitorLogs();
    } catch (err: any) {
      showError(err.message || err.response?.data?.error || 'Failed to checkout visitor');
    }
  };

  const debouncedSearch = useDebounce(search, 300);

  const isEnquiryLog = (log: any) => {
    return (
      log.relation === 'Enquiry' ||
      (log.student_name || '').toLowerCase().includes('enquiry') ||
      (log.purpose || '').toLowerCase().includes('enquiry') ||
      (log.student_room || '').toLowerCase().includes('reception') ||
      (log.student_room || '').toLowerCase().includes('office')
    );
  };

  const filteredLogs = logs.filter((log: any) => {
    // 1. Filter by Hostel Block / Enquiry
    let matchesHostel = true;
    if (selectedHostelId === 'ENQUIRY') {
      matchesHostel = isEnquiryLog(log);
    } else if (selectedHostelId && selectedHostelId !== 'ALL') {
      if (isEnquiryLog(log)) {
        matchesHostel = false;
      } else {
        const selectedHostelObj = hostels.find((h) => String(h.id) === selectedHostelId);
        const selectedName = selectedHostelObj?.name ? selectedHostelObj.name.toLowerCase().trim() : '';
        const logHostelName = (log.hostel_name || (log.hostel && typeof log.hostel === 'object' ? log.hostel.name : '') || '').toLowerCase().trim();
        const logHostelId = String(log.hostel_id || log.hostel || (log.hostel && typeof log.hostel === 'object' ? log.hostel.id : '') || '');

        matchesHostel =
          hostels.length <= 1 ||
          logHostelId === selectedHostelId ||
          String(log.hostel) === selectedHostelId ||
          String(log.hostel_id) === selectedHostelId ||
          (Boolean(selectedName) && Boolean(logHostelName) && (
            logHostelName.includes(selectedName) || 
            selectedName.includes(logHostelName) ||
            (selectedName.includes('boys') && (logHostelName.includes('boys') || logHostelName.includes('aryabhata'))) ||
            (selectedName.includes('girls') && logHostelName.includes('girls'))
          ));
      }
    }

    // 2. Filter by Search term
    if (!debouncedSearch) return matchesHostel;
    const q = debouncedSearch.toLowerCase();
    const mob = log.mobile_number || log.visitor_phone || '';
    const matchesSearch =
      log.visitor_name.toLowerCase().includes(q) ||
      (log.student_name && log.student_name.toLowerCase().includes(q)) ||
      mob.includes(q) ||
      log.purpose.toLowerCase().includes(q);

    return matchesHostel && matchesSearch;
  });

  const totalItems = filteredLogs.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedLogs = filteredLogs.slice(startIndex, startIndex + pageSize);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Visitor Register & Logs</h1>
          <p className="text-xs text-slate-500 mt-0.5">Track external guests visiting residents and campus enquiries</p>
        </div>
        <button
          onClick={handleOpenAddModal}
          className="w-full sm:w-auto px-4 py-2.5 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Register New Visitor
        </button>
      </div>

      {/* Filter Toolbar with Hostel Block Selector */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 flex-1 max-w-md">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Select Hostel / Scope:</span>
          </span>
          <div className="flex-1 min-w-[220px]">
            <Select
              value={selectedHostelId}
              onValueChange={(val) => {
                setSelectedHostelId(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-full bg-slate-50 border-slate-200 font-semibold text-slate-800">
                <SelectValue placeholder="-- Select Hostel Block or Enquiry --" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ENQUIRY">🏢 General / Campus Enquiries</SelectItem>
                {hostels.map((h) => (
                  <SelectItem key={h.id} value={String(h.id)}>
                    {h.name} ({h.gender === 'M' ? 'Boys' : h.gender === 'F' ? 'Girls' : 'Co-ed'})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by visitor name, resident student, mobile number, or purpose..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full bg-slate-50 pl-10 pr-4 py-2 rounded-2xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
          />
        </div>
      </div>

      {/* Mobile View: Cards Grid (< md) */}
      <div className="block md:hidden space-y-3">
        {loading ? (
          <div className="bg-white p-8 rounded-3xl border border-slate-200 text-center text-slate-400 text-xs">
            Loading visitor logs...
          </div>
        ) : paginatedLogs.length === 0 ? (
          <div className="bg-white p-8 rounded-3xl border border-slate-200 text-center text-slate-400 text-xs">
            No visitor logs recorded yet.
          </div>
        ) : (
          paginatedLogs.map((log: any) => {
            const checkInTime = log.check_in_time || log.entry_time || '';
            const checkOutTime = log.check_out_time || log.exit_time || null;
            const isInside = !checkOutTime;

            return (
              <div key={log.id} className="bg-white p-4 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{log.visitor_name}</h4>
                    <p className="text-xs text-slate-400 mt-0.5">{log.mobile_number || log.visitor_phone || 'N/A'}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold text-[10px] shrink-0 ${
                      isInside
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isInside ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                    {isInside ? 'INSIDE' : 'CHECKED OUT'}
                  </span>
                </div>

                <div className="text-xs space-y-1.5 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-slate-400 font-medium">Resident:</span>
                    <div className="text-right">
                      <span className="font-bold text-slate-800 block">{log.student_name}</span>
                      {(log.room_no || log.student_room) && (
                        <span className="text-[10px] text-slate-400 block font-normal">
                          {formatFloorRoom(log.floor, log.room_no || log.student_room)}
                        </span>
                      )}
                      {(log.course || log.semester || log.batch) && (
                        <span className="text-[10px] font-medium text-teal-800 block font-normal mt-0.5">
                          {[log.course, log.semester ? `Sem ${log.semester}` : null, log.batch].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-slate-400 font-medium">Purpose:</span>
                    <span className="italic text-slate-700">"{log.purpose}"</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-slate-400 font-medium">Check-In:</span>
                    <span>{checkInTime ? new Date(checkInTime).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short', hour12: true }) : 'N/A'}</span>
                  </div>
                </div>

                <div className="pt-1 flex items-center justify-end">
                  {isInside ? (
                    <button
                      onClick={() => handleCheckout(log.id)}
                      className="w-full py-2 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 transition-colors cursor-pointer"
                    >
                      Mark Exit
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-medium">
                      Left at {checkOutTime ? new Date(checkOutTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'N/A'}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop View: Visitors Table (>= md) */}
      <div className="hidden md:block bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Visitor</th>
                <th className="px-5 py-3.5">Resident Student</th>
                <th className="px-5 py-3.5">Purpose</th>
                <th className="px-5 py-3.5">Check-In</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    Loading visitor logs...
                  </td>
                </tr>
              ) : paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    No visitor logs recorded yet.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log) => {
                  const checkInTime = log.check_in_time || log.entry_time || '';
                  const checkOutTime = log.check_out_time || log.exit_time || null;
                  const isInside = !checkOutTime;

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-900">{log.visitor_name}</div>
                        <div className="text-[10px] text-slate-400">{log.mobile_number || log.visitor_phone}</div>
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-800">
                        <div>{log.student_name}</div>
                        {(log.room_no || log.student_room) && (
                          <div className="text-[10px] text-slate-400 font-normal">
                            {formatFloorRoom(log.floor, log.room_no || log.student_room)}
                          </div>
                        )}
                        {(log.course || log.semester || log.batch) && (
                          <div className="text-[10px] font-medium text-teal-800 font-normal mt-0.5">
                            {[log.course, log.semester ? `Sem ${log.semester}` : null, log.batch].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 italic">
                        "{log.purpose}"
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {checkInTime ? new Date(checkInTime).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short', hour12: true }) : 'N/A'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold text-[10px] ${
                            isInside
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${isInside ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                          {isInside ? 'INSIDE' : 'CHECKED OUT'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {isInside ? (
                          <button
                            onClick={() => handleCheckout(log.id)}
                            className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 transition-colors cursor-pointer"
                          >
                            Mark Exit
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-medium">
                            Left at {checkOutTime ? new Date(checkOutTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'N/A'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination Controls */}
      {filteredLogs.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 25, 50]}
          itemName="visitor logs"
          variant="card"
        />
      )}

      {/* Add Visitor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 border border-slate-200 shadow-2xl animate-in fade-in zoom-in duration-150">
            <h3 className="text-base font-bold text-slate-900 mb-1">Check In Visitor</h3>
            <p className="text-xs text-slate-500 mb-3">
              {checkInTab === 'STUDENT' ? 'Record visitor details and destination student.' : 'Record visitor details for campus and general enquiries.'}
            </p>

            {/* Category Tabs: Student Visit vs General Enquiry */}
            <div className="flex rounded-2xl bg-slate-100 p-1 mb-4">
              <button
                type="button"
                onClick={() => setCheckInTab('STUDENT')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  checkInTab === 'STUDENT'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Student Visit
              </button>
              <button
                type="button"
                onClick={() => setCheckInTab('ENQUIRY')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  checkInTab === 'ENQUIRY'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                General Enquiry
              </button>
            </div>

            <form onSubmit={handleCreateLog} className="space-y-3.5">
              {/* Select Hostel Dropdown (Only for Student Visit) */}
              {checkInTab === 'STUDENT' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Select Hostel *</label>
                  <Select
                    value={modalHostelId}
                    onValueChange={(val) => {
                      setModalHostelId(val);
                      setFormData((prev) => ({ ...prev, student: '' }));
                      fetchStudents(val);
                    }}
                  >
                    <SelectTrigger className="w-full bg-slate-50 border-slate-200 font-semibold text-slate-800 text-xs">
                      <SelectValue placeholder="-- Select Hostel Block --" />
                    </SelectTrigger>
                    <SelectContent>
                      {hostels.map((h) => (
                        <SelectItem key={h.id} value={String(h.id)}>
                          {h.name} ({h.gender === 'M' ? 'Boys' : h.gender === 'F' ? 'Girls' : 'Co-ed'})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Student Visit: select student (filtered strictly by modalHostelId) */}
              {checkInTab === 'STUDENT' && (() => {
                const filteredStudents = modalHostelId && modalHostelId !== 'ALL'
                  ? students.filter((st: any) => String(st.hostel_id) === String(modalHostelId))
                  : students;

                return (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Visiting Student *</label>
                    <Select 
                      value={formData.student} 
                      onValueChange={(val) => setFormData({ ...formData, student: val })}
                      disabled={isLoadingStudents}
                    >
                      <SelectTrigger className="w-full bg-slate-50 border-slate-200 text-xs">
                        <SelectValue placeholder={isLoadingStudents ? "Loading resident students..." : "Select Resident Student"} />
                      </SelectTrigger>
                      <SelectContent>
                        {isLoadingStudents ? (
                          <div className="p-4 text-xs text-slate-500 text-center">Loading students...</div>
                        ) : filteredStudents.length === 0 ? (
                          <div className="p-4 text-xs text-slate-500 text-center">No resident students found in this hostel block</div>
                        ) : (
                          filteredStudents.map((st: any) => (
                            <SelectItem key={st.id} value={String(st.id)}>
                              {st.student_name} ({st.enrollment_no}) - {formatFloorRoom(st.floor, st.room_no)}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Visitor Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Ramesh Kumar"
                    value={formData.visitor_name}
                    onChange={(e) => setFormData({ ...formData, visitor_name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone *</label>
                  <input
                    required
                    type="tel"
                    maxLength={10}
                    pattern="^[6-9][0-9]{9}$"
                    title="Enter a valid 10-digit Indian mobile number starting with 6-9"
                    placeholder="9876543210"
                    value={formData.mobile_number}
                    onChange={(e) => setFormData({ ...formData, mobile_number: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose of Visit *</label>
                <textarea
                  required
                  rows={2}
                  placeholder="e.g. Parents visiting, delivering documents, admission enquiry..."
                  value={formData.purpose}
                  onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-xs cursor-pointer"
                >
                  Register Check-In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
