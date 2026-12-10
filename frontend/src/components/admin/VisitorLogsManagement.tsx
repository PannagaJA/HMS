import React, { useEffect, useState } from 'react';
import { Search, LogOut, Download, Building2, ChevronLeft, ChevronRight } from 'lucide-react';
import type { VisitorLog, Hostel } from '../../types';
import { apiClient } from '../../api/apiClient';
import { adminService } from '../../services/adminService';
import { useNotification } from '../../context/NotificationContext';
import { useDebounce } from '../../hooks/useDebounce';
import { supabase } from '../../lib/supabase';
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

export const VisitorLogsManagement: React.FC = () => {
  const { showSuccess, showError, confirm } = useNotification();
  const [logs, setLogs] = useState<VisitorLog[]>([]);
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [selectedHostelId, setSelectedHostelId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'CHECKED_IN' | 'CHECKED_OUT'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Form State
  const [checkInTab, setCheckInTab] = useState<'STUDENT' | 'ENQUIRY'>('STUDENT');
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentRoom, setStudentRoom] = useState('');
  const [enrollmentNo, setEnrollmentNo] = useState('');
  const [relation, setRelation] = useState('Parent');
  const [purpose, setPurpose] = useState('');
  const [modalHostelId, setModalHostelId] = useState('');

  useEffect(() => {
    fetchHostels();
    fetchLogs();

    const channel = supabase
      .channel('admin_visitor_logs_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visitor_logs' }, () => {
        fetchLogs();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchHostels = async () => {
    try {
      const hostelList = await adminService.getHostelsList();
      setHostels(hostelList);
      if (hostelList.length > 0 && !modalHostelId) {
        setModalHostelId(String(hostelList[0].id));
      }
    } catch (err) {
      console.error('Failed to load hostels:', err);
    }
  };

  const fetchLogs = async () => {
    try {
      const logsRes = await apiClient.get<VisitorLog[]>('/hms/visitor-logs/');
      setLogs(logsRes.data || []);
    } catch (err) {
      console.error('Failed to load visitor logs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEnquiry = checkInTab === 'ENQUIRY';
    const effectiveHostelId = modalHostelId || (hostels.length > 0 ? String(hostels[0].id) : undefined);
    if (!isEnquiry && !effectiveHostelId) {
      showError('Please select a hostel block.');
      return;
    }
    if (!isNonEmptyText(visitorName)) {
      showError('Please enter the visitor name.');
      return;
    }
    if (visitorPhone.trim() && !isValidIndianPhone(visitorPhone)) {
      showError('Please enter a valid 10-digit mobile number starting with 6-9.');
      return;
    }
    if (!isEnquiry && !isNonEmptyText(studentName)) {
      showError('Please enter the resident student name.');
      return;
    }
    try {
      await apiClient.post('/hms/visitor-logs/', {
        hostel: effectiveHostelId ? Number(effectiveHostelId) : null,
        hostel_id: effectiveHostelId ? Number(effectiveHostelId) : null,
        visitor_name: visitorName,
        visitor_phone: visitorPhone,
        student_name: isEnquiry ? 'General / Campus Enquiry' : studentName,
        student_room: isEnquiry ? 'Reception / Office' : studentRoom,
        enrollment_no: isEnquiry ? 'N/A' : enrollmentNo,
        relation: isEnquiry ? 'Enquiry' : relation,
        purpose: purpose || (isEnquiry ? 'General Enquiry' : 'Visit'),
        status: 'CHECKED_IN',
      });
      showSuccess(`Visitor ${visitorName} checked in successfully.`);
      setShowAddModal(false);
      setVisitorName('');
      setVisitorPhone('');
      setStudentName('');
      setStudentRoom('');
      setEnrollmentNo('');
      setPurpose('');
      fetchLogs();
    } catch (err) {
      showError('Failed to register visitor check-in');
    }
  };

  const handleCheckOut = async (id: number) => {
    const isConfirmed = await confirm({
      title: 'Checkout Visitor',
      message: 'Are you sure you want to mark this visitor as checked out?',
      confirmText: 'Check Out'
    });
    if (!isConfirmed) return;

    try {
      await apiClient.post(`/hms/visitor-logs/${id}/checkout/`);
      showSuccess('Visitor checked out successfully.');
      fetchLogs();
    } catch (err) {
      showError('Failed to check out visitor');
    }
  };

  const handleExportPDF = () => {
    window.print();
  };

  const isEnquiryLog = (l: VisitorLog) => {
    return (
      l.relation === 'Enquiry' ||
      (l.student_name || '').toLowerCase().includes('enquiry') ||
      (l.purpose || '').toLowerCase().includes('enquiry') ||
      (l.student_room || '').toLowerCase().includes('reception') ||
      (l.student_room || '').toLowerCase().includes('office')
    );
  };

  // 1. Filter by Hostel / Enquiry
  const hostelFilteredLogs = logs.filter((l) => {
    if (!selectedHostelId) return false;
    if (selectedHostelId === 'ALL') return true;

    if (selectedHostelId === 'ENQUIRY') {
      return isEnquiryLog(l);
    }

    // Specific hostel block selected: only show students/visitors for this hostel, not campus-level enquiries
    if (isEnquiryLog(l)) {
      return false;
    }

    const selectedHostelObj = hostels.find((h) => String(h.id) === selectedHostelId);
    return (
      String(l.hostel) === selectedHostelId ||
      String(l.hostel_id) === selectedHostelId ||
      (Boolean(selectedHostelObj) && Boolean(l.hostel_name) && l.hostel_name!.toLowerCase().includes(selectedHostelObj!.name.toLowerCase()))
    );
  });

  // 2. Filter by Search & Status
  const debouncedSearchTerm = useDebounce(searchTerm, 300);

  const filteredLogs = hostelFilteredLogs.filter((l) => {
    const matchesSearch =
      l.visitor_name.toLowerCase().includes(debouncedSearchTerm.toLowerCase()) ||
      l.student_name.toLowerCase().includes(debouncedSearchTerm.toLowerCase()) ||
      (l.enrollment_no ? l.enrollment_no.toLowerCase().includes(debouncedSearchTerm.toLowerCase()) : false) ||
      (l.purpose ? l.purpose.toLowerCase().includes(debouncedSearchTerm.toLowerCase()) : false);

    if (filterStatus === 'ALL') return matchesSearch;
    return matchesSearch && l.status === filterStatus;
  });

  const totalItems = filteredLogs.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedLogs = filteredLogs.slice(startIndex, startIndex + pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Campus Visitor & Guest Register</h1>
          <p className="text-sm text-slate-500 mt-0.5">Track external guests, family members, guardian visits, and campus enquiries</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportPDF}
            className="px-4 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-all shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Log</span>
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="px-5 py-2.5 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] transition-all shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <span>+ Check In Visitor</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar with Hostel Block / Enquiry Selector & Status Tabs */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Hostel / Enquiry Selector Dropdown */}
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
                <SelectValue placeholder="-- Select Hostel or Enquiry --" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ENQUIRY">General / Campus Enquiries</SelectItem>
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
        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            disabled={!selectedHostelId}
            placeholder="Search visitor, student, or purpose..."
            className="w-full bg-slate-50 pl-10 pr-4 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 disabled:opacity-50"
          />
        </div>

        {/* Status Filter Pill Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {(['ALL', 'CHECKED_IN', 'CHECKED_OUT'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setFilterStatus(tab);
                setCurrentPage(1);
              }}
              disabled={!selectedHostelId}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                filterStatus === tab && selectedHostelId
                  ? 'bg-[#0B1437] text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab === 'ALL' ? 'All Visitors' : tab === 'CHECKED_IN' ? 'Currently Inside' : 'Departed'}
            </button>
          ))}
        </div>
      </div>

      {!selectedHostelId ? (
        <div className="bg-white p-12 rounded-3xl border border-dashed border-slate-200 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-900 flex items-center justify-center mx-auto border border-teal-200">
            <Building2 className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">Select a Hostel Block or Scope</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Choose a specific hostel block, all visitors, or select "General / Campus Enquiries" to view and track logs.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card View (< 768px) */}
          <div className="grid grid-cols-1 gap-4 md:hidden">
            {isLoading ? (
              <div className="bg-white p-10 rounded-3xl border border-slate-200 text-center text-slate-400 text-sm">
                Loading visitor logs...
              </div>
            ) : paginatedLogs.length === 0 ? (
              <div className="bg-white p-10 rounded-3xl border border-slate-200 text-center text-slate-400 text-sm">
                {selectedHostelId === 'ENQUIRY'
                  ? 'No general campus enquiry records found.'
                  : 'No visitor records found for this selection.'}
              </div>
            ) : (
              paginatedLogs.map((log) => (
                <div key={log.id} className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-base">{log.visitor_name}</h4>
                      <p className="text-xs text-slate-400">{log.visitor_phone || log.mobile_number || 'N/A'}</p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                      log.status === 'CHECKED_IN'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}>
                      {log.status === 'CHECKED_IN' ? 'INSIDE' : 'DEPARTED'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                      <span className="block text-[10px] font-semibold text-slate-400 uppercase">Visiting Student</span>
                      <strong className="text-slate-800 block truncate mt-0.5">{log.student_name}</strong>
                      <span className="text-[10px] text-slate-500 block truncate">
                        {log.student_room || log.room_no ? formatFloorRoom(log.floor, log.student_room || log.room_no) : log.enrollment_no || ''}
                      </span>
                      {(log.course || log.semester || log.batch) && (
                        <span className="text-[10px] font-medium text-teal-800 block truncate mt-0.5">
                          {[log.course, log.semester ? `Sem ${log.semester}` : null, log.batch].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                      <span className="block text-[10px] font-semibold text-slate-400 uppercase">Relation & Time</span>
                      <strong className="text-slate-800 block truncate mt-0.5">{log.relation || 'Guest'}</strong>
                      <span className="text-[10px] font-mono text-slate-500 block truncate">
                        {log.entry_time || log.check_in_time ? new Date(log.entry_time || log.check_in_time || '').toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 italic bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    "{log.purpose}"
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                    {log.status === 'CHECKED_IN' ? (
                      <button
                        onClick={() => handleCheckOut(log.id)}
                        className="w-full py-2 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Mark Exit</span>
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">
                        Out at {log.exit_time || log.check_out_time ? new Date(log.exit_time || log.check_out_time || '').toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'Logged'}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table View (>= 768px) */}
          <div className="hidden md:block bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-3.5 pl-6">Visitor</th>
                    <th className="py-3.5 px-4">Relation</th>
                    <th className="py-3.5 px-4">Visiting Student</th>
                    <th className="py-3.5 px-4">Purpose</th>
                    <th className="py-3.5 px-4">Check-In Time</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 pr-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Loading visitor logs...
                      </td>
                    </tr>
                  ) : paginatedLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        {selectedHostelId === 'ENQUIRY'
                          ? 'No general campus enquiry records found.'
                          : 'No visitor records found for this selection.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 pl-6 font-semibold text-slate-800">
                          <div>{log.visitor_name}</div>
                          <div className="text-[11px] font-mono text-slate-400">{log.visitor_phone || log.mobile_number || 'N/A'}</div>
                        </td>
                        <td className="py-4 px-4 text-xs font-semibold text-slate-600">
                          {log.relation}
                        </td>
                        <td className="py-4 px-4 text-xs">
                          <span className="font-bold text-slate-800">{log.student_name}</span>
                          <div className="text-slate-400">{log.student_room || log.room_no ? formatFloorRoom(log.floor, log.student_room || log.room_no) : log.enrollment_no || ''}</div>
                          {(log.course || log.semester || log.batch) && (
                            <div className="text-[10px] font-medium text-teal-800 mt-0.5">
                              {[log.course, log.semester ? `Sem ${log.semester}` : null, log.batch].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4 text-xs text-slate-600">
                          {log.purpose}
                        </td>
                        <td className="py-4 px-4 text-xs font-mono text-slate-500">
                          {log.entry_time || log.check_in_time ? new Date(log.entry_time || log.check_in_time || '').toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'N/A'}
                        </td>
                        <td className="py-4 px-4">
                          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            log.status === 'CHECKED_IN'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}>
                            {log.status === 'CHECKED_IN' ? 'CURRENTLY INSIDE' : 'CHECKED OUT'}
                          </span>
                        </td>
                        <td className="py-4 pr-6 text-right">
                          {log.status === 'CHECKED_IN' ? (
                            <button
                              onClick={() => handleCheckOut(log.id)}
                              className="px-3.5 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>Mark Exit</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Out at {log.exit_time || log.check_out_time ? new Date(log.exit_time || log.check_out_time || '').toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'Logged'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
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
        </>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 border border-slate-200 shadow-xl animate-in fade-in zoom-in duration-150">
            <h3 className="text-lg font-bold text-slate-900 mb-1">Check In Visitor</h3>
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

            <form onSubmit={handleCheckIn} className="space-y-3.5">
              {/* Select Hostel Dropdown (Only for Student Visit) */}
              {checkInTab === 'STUDENT' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Select Hostel *</label>
                  <Select
                    value={modalHostelId}
                    onValueChange={(val) => setModalHostelId(val)}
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

              {/* General Enquiry View: only Visitor Name, Contact Phone, Purpose */}
              {checkInTab === 'ENQUIRY' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Visitor Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Ramesh Kumar"
                        value={visitorName}
                        onChange={(e) => setVisitorName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone *</label>
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        placeholder="9876543210"
                        value={visitorPhone}
                        onChange={(e) => setVisitorPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose of Visit *</label>
                    <textarea
                      required
                      rows={3}
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      placeholder="e.g. Admission enquiry, campus tour, official visit, maintenance..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                    />
                  </div>
                </>
              ) : (
                /* Student Resident Visit View */
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Visitor Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Ramesh Kumar"
                        value={visitorName}
                        onChange={(e) => setVisitorName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone *</label>
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        placeholder="9876543210"
                        value={visitorPhone}
                        onChange={(e) => setVisitorPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Student Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Rahul Kumar"
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Room No</label>
                      <input
                        type="text"
                        placeholder="e.g. 101"
                        value={studentRoom}
                        onChange={(e) => setStudentRoom(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Relation</label>
                      <Select
                        value={relation}
                        onValueChange={(val) => setRelation(val)}
                      >
                        <SelectTrigger className="w-full bg-slate-50 border-slate-200 font-semibold text-slate-800 text-xs">
                          <SelectValue placeholder="Select Relation" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Parent">Parent</SelectItem>
                          <SelectItem value="Father">Father</SelectItem>
                          <SelectItem value="Mother">Mother</SelectItem>
                          <SelectItem value="Guardian">Guardian</SelectItem>
                          <SelectItem value="Sibling">Sibling</SelectItem>
                          <SelectItem value="Relative">Relative</SelectItem>
                          <SelectItem value="Friend">Friend</SelectItem>
                          <SelectItem value="Delivery / Service">Delivery / Service</SelectItem>
                          <SelectItem value="Other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose of Visit</label>
                      <input
                        type="text"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        placeholder="e.g. Document delivery"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer"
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
