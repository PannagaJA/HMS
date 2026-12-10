import React, { useEffect, useState, useRef } from 'react';
import { Search, Download, UserPlus, UploadCloud, FileText, CheckCircle2, AlertTriangle, X, Check, Building2, Pencil, Mail, Phone, Loader2, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import type { HostelStudent, Hostel, HostelRoom } from '../../types';
import { apiClient } from '../../api/apiClient';
import { useNotification } from '../../context/NotificationContext';
import { useDebounce } from '../../hooks/useDebounce';
import { useAuth } from '../../context/AuthContext';
import { wardenService } from '../../services/wardenService';
import { adminService } from '../../services/adminService';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Pagination } from '../common/Pagination';

interface ParsedStudentRow {
  student_name: string;
  enrollment_no: string;
  email?: string;
  gender: 'M' | 'F';
  phone?: string;
  father_name?: string;
  guardian_phone?: string;
  emergency_contact?: string;
  course?: string;
  semester?: string;
  batch?: string;
  isValid: boolean;
  isExisting?: boolean;
  errorReason?: string;
}

export const StudentManagement: React.FC = () => {
  const { user } = useAuth();
  const { showSuccess, showError, confirm } = useNotification();
  const [students, setStudents] = useState<HostelStudent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [rooms, setRooms] = useState<HostelRoom[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedHostelFilter, setSelectedHostelFilter] = useState<string>('ALL');
  const [filterAllotted, setFilterAllotted] = useState<'ALL' | 'ALLOTTED' | 'UNALLOTTED'>('ALL');
  
  // Pagination State (50 items per page by default)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  
  // Bulk Checkbox Selection & Delete Mode State
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  
  // Allocate Modal State
  const [showAllocateModal, setShowAllocateModal] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<HostelStudent | null>(null);
  const [selectedHostelId, setSelectedHostelId] = useState<string>('');
  const [allocateFloor, setAllocateFloor] = useState<string>('');
  const [allocateHostelAllRooms, setAllocateHostelAllRooms] = useState<HostelRoom[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [bedNo, setBedNo] = useState('');

  // Edit Student Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<number | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsn, setEditUsn] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editGender, setEditGender] = useState<'M' | 'F'>('M');
  const [editPhone, setEditPhone] = useState('');
  const [editFatherName, setEditFatherName] = useState('');
  const [editGuardianPhone, setEditGuardianPhone] = useState('');
  const [editEmergencyContact, setEditEmergencyContact] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editBatch, setEditBatch] = useState('');

  // Single Student Admission Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmittingSingle, setIsSubmittingSingle] = useState(false);
  const [addName, setAddName] = useState('');
  const [addUsn, setAddUsn] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addGender, setAddGender] = useState<'M' | 'F'>('M');
  const [addPhone, setAddPhone] = useState('');
  const [addFatherName, setAddFatherName] = useState('');
  const [addGuardianPhone, setAddGuardianPhone] = useState('');
  const [addEmergencyContact, setAddEmergencyContact] = useState('');
  const [addCourse, setAddCourse] = useState('');
  const [addSemester, setAddSemester] = useState('');
  const [addBatch, setAddBatch] = useState('');
  const [addAllotDirectly, setAddAllotDirectly] = useState(false);
  const [addHostelId, setAddHostelId] = useState('');
  const [addFloor, setAddFloor] = useState('');
  const [addHostelAllRooms, setAddHostelAllRooms] = useState<HostelRoom[]>([]);
  const [addRoomId, setAddRoomId] = useState('');
  const [addBedNo, setAddBedNo] = useState('');

  // Bulk Import Modal State
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkHostelId, setBulkHostelId] = useState<string>('');
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedStudentRow[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchData();
  }, [user]);

  const fetchData = async () => {
    try {
      let hList: Hostel[] = [];
      let sList: HostelStudent[] = [];

      if (user?.role === 'WARDEN') {
        const [hListRes, sRes] = await Promise.all([
          wardenService.getAssignedHostels(user?.id),
          apiClient.get<any>('/warden/residents/structured/')
        ]);
        hList = hListRes || [];
        const rawList = sRes.data?.all || sRes.data || [];
        const assignedIds = hList.map(h => String(h.id));
        sList = rawList.filter((st: any) => {
          const stHostelId = String(st.hostel || st.hostel_id || (st.room_detail as any)?.hostel_id || '');
          return !stHostelId || assignedIds.length === 0 || assignedIds.includes(stHostelId);
        });
      } else {
        const [sRes, hRes] = await Promise.all([
          apiClient.get<any>('/hms/students/structured/'),
          apiClient.get<Hostel[]>('/hms/hostels/'),
        ]);
        sList = sRes.data?.all || sRes.data || [];
        hList = hRes.data || [];
      }

      setStudents(sList);
      setHostels(hList);
    } catch (err) {
      console.error('Failed to fetch data', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenAllocate = async (student: HostelStudent) => {
    setSelectedStudent(student);
    const initialHostel = student.hostel ? String(student.hostel) : (selectedHostelFilter && selectedHostelFilter !== 'ALL' ? selectedHostelFilter : '');
    setSelectedHostelId(initialHostel);
    setAllocateFloor('');
    setSelectedRoomId('');
    setBedNo('');
    if (initialHostel) {
      handleHostelChange(initialHostel);
    } else {
      setAllocateHostelAllRooms([]);
    }
    setShowAllocateModal(true);
  };

  const handleOpenEdit = (student: HostelStudent) => {
    setEditingStudentId(student.id);
    setEditName(student.student_name || '');
    setEditUsn(student.enrollment_no || '');
    setEditEmail(student.email || '');
    setEditGender(student.gender || 'M');
    setEditPhone(student.phone || '');
    setEditFatherName(student.father_name || '');
    setEditGuardianPhone(student.guardian_phone || '');
    setEditEmergencyContact(student.emergency_contact || '');
    setEditCourse(student.course || '');
    setEditSemester(student.semester || '');
    setEditBatch(student.batch || '');
    setShowEditModal(true);
  };

  const handleEditStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudentId) return;

    if (!editName.trim() || !editUsn.trim()) {
      showError('Please provide both student name and USN.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (editEmail.trim() && !emailRegex.test(editEmail.trim())) {
      showError('Please enter a valid Email address.');
      return;
    }

    const phoneRegex = /^[6-9]\d{9}$/;
    if (editPhone.trim() && !phoneRegex.test(editPhone.trim())) {
      showError('Please enter a valid 10-digit Student Mobile Number starting with 6-9.');
      return;
    }

    if (editGuardianPhone.trim() && !phoneRegex.test(editGuardianPhone.trim())) {
      showError('Please enter a valid 10-digit Guardian Contact Phone starting with 6-9.');
      return;
    }

    if (editEmergencyContact.trim() && !phoneRegex.test(editEmergencyContact.trim())) {
      showError('Please enter a valid 10-digit Emergency Contact number starting with 6-9.');
      return;
    }

    try {
      setIsSubmittingEdit(true);
      await apiClient.patch(`/hms/students/${editingStudentId}/`, {
        student_name: editName.trim(),
        enrollment_no: editUsn.trim().toUpperCase(),
        email: editEmail.trim() || undefined,
        gender: editGender,
        phone: editPhone.trim(),
        father_name: editFatherName.trim(),
        guardian_phone: editGuardianPhone.trim(),
        emergency_contact: editEmergencyContact.trim(),
        course: editCourse.trim(),
        semester: editSemester.trim(),
        batch: editBatch.trim(),
      });

      showSuccess(`Resident record for "${editName}" updated successfully.`);
      setShowEditModal(false);
      fetchData();
    } catch (err: any) {
      console.error('Failed to update student:', err);
      showError(err.message || 'Failed to update student details.');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleHostelChange = async (hostelId: string) => {
    setSelectedHostelId(hostelId);
    setAllocateFloor('');
    setSelectedRoomId('');
    setBedNo('');
    if (hostelId) {
      try {
        const res = await apiClient.get<HostelRoom[]>(`/hms/hostels/${hostelId}/rooms/`);
        setAllocateHostelAllRooms(res.data || []);
      } catch (err) {
        console.error('Failed to fetch rooms', err);
        setAllocateHostelAllRooms([]);
      }
    } else {
      setAllocateHostelAllRooms([]);
    }
  };

  const handleAllocateFloorChange = (floor: string) => {
    setAllocateFloor(floor);
    setSelectedRoomId('');
    setBedNo('');
  };

  const handleAllocateRoomChange = (roomId: string) => {
    setSelectedRoomId(roomId);
    const rm = allocateHostelAllRooms.find((r) => String(r.id) === String(roomId));
    const occupied = new Set((rm?.occupants || []).map((o: any) => String(o.bed_number)));
    const vacantBeds = rm
      ? Array.from({ length: rm.capacity || 1 }, (_, i) => String(i + 1)).filter(
          (b) => !occupied.has(b)
        )
      : [];
    setBedNo(vacantBeds[0] || '');
  };

  const handleAddHostelChange = async (hostelId: string) => {
    setAddHostelId(hostelId);
    setAddFloor('');
    setAddRoomId('');
    setAddBedNo('');
    if (hostelId) {
      try {
        const res = await apiClient.get<HostelRoom[]>(`/hms/hostels/${hostelId}/rooms/`);
        setAddHostelAllRooms(res.data || []);
      } catch (err) {
        console.error('Failed to fetch available rooms', err);
        setAddHostelAllRooms([]);
      }
    } else {
      setAddHostelAllRooms([]);
    }
  };

  const handleAddFloorChange = (floor: string) => {
    setAddFloor(floor);
    setAddRoomId('');
    setAddBedNo('');
  };

  const handleAddRoomChange = (roomId: string) => {
    setAddRoomId(roomId);
    const rm = addHostelAllRooms.find((r) => String(r.id) === String(roomId));
    const occupied = new Set((rm?.occupants || []).map((o: any) => String(o.bed_number)));
    const vacantBeds = rm
      ? Array.from({ length: rm.capacity || 1 }, (_, i) => String(i + 1)).filter(
          (b) => !occupied.has(b)
        )
      : [];
    setAddBedNo(vacantBeds[0] || '');
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;
    if (!selectedHostelId) {
      showError('Please select a Hostel Block.');
      return;
    }
    if (!allocateFloor) {
      showError('Please select a Floor.');
      return;
    }
    if (!selectedRoomId) {
      showError('Please select an Available Room.');
      return;
    }
    if (!bedNo) {
      showError('Please select a Bed Slot.');
      return;
    }

    try {
      await apiClient.post('/hms/students/allocate_room/', {
        student_id: selectedStudent.id,
        room_id: Number(selectedRoomId),
        bed_number: bedNo,
      });
      showSuccess(`Room allocated successfully to ${selectedStudent.student_name}.`);
      setShowAllocateModal(false);
      fetchData();
    } catch (err: any) {
      showError(err.response?.data?.error || 'Failed to allocate room');
    }
  };

  const handleVacate = async (studentId: number) => {
    const isConfirmed = await confirm({
      title: 'Vacate Resident',
      message: 'Are you sure you want to vacate this student from their assigned room? This will release their physical bed slot.',
      confirmText: 'Vacate Room',
      isDestructive: true
    });
    if (!isConfirmed) return;

    try {
      await apiClient.post(`/hms/students/${studentId}/vacate_room/`);
      showSuccess('Student room vacated successfully.');
      fetchData();
    } catch (err) {
      showError('Failed to vacate student');
    }
  };

  const handleToggleSelectStudent = (id: number) => {
    setSelectedStudentIds(prev => 
      prev.includes(id) ? prev.filter(sId => sId !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    const pageIds = paginatedStudents.map(s => s.id);
    const allSelected = pageIds.length > 0 && pageIds.every(id => selectedStudentIds.includes(id));
    if (allSelected) {
      setSelectedStudentIds(prev => prev.filter(id => !pageIds.includes(id)));
    } else {
      setSelectedStudentIds(prev => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleDeleteSingleStudent = async (student: HostelStudent) => {
    const isConfirmed = await confirm({
      title: 'Delete Student Record',
      message: `Are you sure you want to permanently delete "${student.student_name}" (${student.enrollment_no})? This will also vacate their allocated room bed if any.`,
      confirmText: 'Delete Student',
      isDestructive: true
    });
    if (!isConfirmed) return;

    try {
      await adminService.deleteStudent(student.id);
      showSuccess(`Student resident "${student.student_name}" deleted successfully.`);
      setSelectedStudentIds(prev => prev.filter(id => id !== student.id));
      fetchData();
    } catch (err: any) {
      console.error('Failed to delete student:', err);
      showError(err.message || 'Failed to delete student record.');
    }
  };

  const handleDeleteSelectedStudents = async () => {
    if (selectedStudentIds.length === 0) return;
    const count = selectedStudentIds.length;
    const isConfirmed = await confirm({
      title: `Delete ${count} Selected Student${count > 1 ? 's' : ''}`,
      message: `Are you sure you want to permanently delete the ${count} selected student record${count > 1 ? 's' : ''}? Any active room allocations will also be released.`,
      confirmText: `Delete (${count})`,
      isDestructive: true
    });
    if (!isConfirmed) return;

    try {
      await adminService.bulkDeleteStudents(selectedStudentIds);
      showSuccess(`Successfully deleted ${count} student record${count > 1 ? 's' : ''}.`);
      setSelectedStudentIds([]);
      fetchData();
    } catch (err: any) {
      console.error('Failed to bulk delete students:', err);
      showError(err.message || 'Failed to delete selected students.');
    }
  };

  const handleExportExcel = () => {
    const listToExport = filteredStudents.length > 0 ? filteredStudents : students;
    if (listToExport.length === 0) {
      showError('No resident records available to export.');
      return;
    }

    const headers = [
      'Sl. No',
      'Student Name',
      'USN / Enrollment No',
      'Course',
      'Semester',
      'Batch',
      'Gender',
      'Email',
      'Phone Number',
      'Guardian Name',
      'Guardian Phone',
      'Emergency Contact',
      'Hostel Block',
      'Floor',
      'Room Number',
      'Bed Slot',
      'Allotment Status',
    ];

    const escapeCsvValue = (val: any): string => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = listToExport.map((s, index) => {
      const floorStr = getFloorDisplay(s) || (s.room_allotted ? 'N/A' : 'Unallotted');
      const hostelName = s.hostel_name || (s.hostel && typeof s.hostel === 'object' ? s.hostel.name : '') || (s.room_allotted ? 'Assigned' : 'Unassigned');
      const roomNumber = s.room_no || s.room_number || (s.room_detail as any)?.no || (s.room_allotted ? 'Assigned' : 'Unassigned');
      const bedNumber = s.bed_number ? String(s.bed_number) : (s.room_allotted ? '1' : 'Unassigned');
      const statusStr = s.room_allotted ? 'Allotted' : 'Unallotted';
      const genderStr = s.gender === 'F' ? 'Female' : s.gender === 'M' ? 'Male' : (s.gender || '');

      return [
        escapeCsvValue(index + 1),
        escapeCsvValue(s.student_name || ''),
        escapeCsvValue(s.enrollment_no || ''),
        escapeCsvValue(s.course || ''),
        escapeCsvValue(s.semester || ''),
        escapeCsvValue(s.batch || ''),
        escapeCsvValue(genderStr),
        escapeCsvValue(s.email || ''),
        escapeCsvValue(s.phone || ''),
        escapeCsvValue(s.father_name || ''),
        escapeCsvValue(s.guardian_phone || ''),
        escapeCsvValue(s.emergency_contact || ''),
        escapeCsvValue(hostelName),
        escapeCsvValue(floorStr),
        escapeCsvValue(roomNumber),
        escapeCsvValue(bedNumber),
        escapeCsvValue(statusStr),
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(h => `"${h}"`).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStr = new Date().toISOString().split('T')[0];
    const hostelLabel = selectedHostelFilter && selectedHostelFilter !== 'ALL' 
      ? (hostels.find(h => String(h.id) === selectedHostelFilter)?.name || 'Hostel').replace(/\s+/g, '_')
      : 'All_Hostels';
    
    link.href = url;
    link.setAttribute('download', `AMC_Resident_Directory_${hostelLabel}_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showSuccess(`Successfully exported ${listToExport.length} resident records to Excel (CSV).`);
  };

  const handleOpenAddStudent = () => {
    setAddName('');
    setAddUsn('');
    setAddEmail('');
    setAddGender('M');
    setAddPhone('');
    setAddFatherName('');
    setAddGuardianPhone('');
    setAddEmergencyContact('');
    setAddAllotDirectly(false);
    setAddHostelId('');
    setAddFloor('');
    setAddHostelAllRooms([]);
    setAddRoomId('');
    setAddBedNo('');
    setShowAddModal(true);
  };

  const handleSingleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim() || !addUsn.trim()) {
      showError('Please provide both Student Name and USN / Enrollment number.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!addEmail.trim() || !emailRegex.test(addEmail.trim())) {
      showError('Please enter a valid Student Email address.');
      return;
    }

    const phoneRegex = /^[6-9]\d{9}$/;
    if (!addPhone.trim() || !phoneRegex.test(addPhone.trim())) {
      showError('Please enter a valid 10-digit Student Mobile Number starting with 6-9.');
      return;
    }

    if (!addGuardianPhone.trim() || !phoneRegex.test(addGuardianPhone.trim())) {
      showError('Please enter a valid 10-digit Guardian Contact Phone starting with 6-9.');
      return;
    }

    if (!addEmergencyContact.trim() || !phoneRegex.test(addEmergencyContact.trim())) {
      showError('Please enter a valid 10-digit Emergency Contact Number starting with 6-9.');
      return;
    }

    if (addAllotDirectly) {
      if (!addHostelId) {
        showError('Please select a Hostel Block for allocation.');
        return;
      }
      if (!addFloor) {
        showError('Please select a Floor.');
        return;
      }
      if (!addRoomId) {
        showError('Please select an Available Room.');
        return;
      }
      if (!addBedNo) {
        showError('Please select a Bed Slot.');
        return;
      }
    }

    setIsSubmittingSingle(true);
    try {
      await apiClient.post('/hms/students/create/', {
        student_name: addName.trim(),
        enrollment_no: addUsn.trim().toUpperCase(),
        email: addEmail.trim(),
        gender: addGender,
        phone: addPhone.trim(),
        father_name: addFatherName.trim(),
        guardian_phone: addGuardianPhone.trim(),
        emergency_contact: addEmergencyContact.trim(),
        course: addCourse.trim() || undefined,
        semester: addSemester.trim() || undefined,
        batch: addBatch.trim() || undefined,
        hostel_id: addAllotDirectly && addHostelId ? Number(addHostelId) : (selectedHostelFilter && selectedHostelFilter !== 'ALL' ? Number(selectedHostelFilter) : undefined),
        room_id: addAllotDirectly && addRoomId ? Number(addRoomId) : undefined,
        bed_number: addAllotDirectly && addRoomId ? addBedNo : undefined
      });

      showSuccess(`Student resident "${addName}" registered successfully.`);
      setShowAddModal(false);
      fetchData();
    } catch (err: any) {
      console.error('Failed to add student:', err);
      showError(err.message || 'Failed to register student resident.');
    } finally {
      setIsSubmittingSingle(false);
    }
  };

  const processCSVFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv') && !file.type.includes('text')) {
      showError('Please upload a valid .csv spreadsheet file.');
      return;
    }

    setBulkFile(file);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text || !text.trim()) {
        showError('The uploaded CSV file is empty.');
        setParsedRows([]);
        return;
      }
      parseCSV(text);
    };
    reader.onerror = () => {
      showError('Failed to read the selected CSV file.');
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processCSVFile(file);
  };

  // Robust CSV parser handling quoted fields, commas inside quotes, and spaces
  const parseCSVLine = (line: string): string[] => {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++; // Skip escaped quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim());
    return values;
  };

  const parseCSV = (csvContent: string) => {
    const lines = csvContent.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length <= 1) {
      showError('CSV file must contain a header line and at least one student data row.');
      setParsedRows([]);
      return;
    }

    const rawHeaders = parseCSVLine(lines[0]);
    // Normalize headers: strip quotes, underscores, spaces, lowercase
    const normalizedHeaders = rawHeaders.map(h => 
      h.toLowerCase().replace(/['"\s_]+/g, '')
    );

    const existingUSNSet = new Set(students.map(s => (s.enrollment_no || '').trim().toUpperCase()));
    const seenBatchUSNs = new Set<string>();
    const rows: ParsedStudentRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const currentLine = lines[i];
      if (!currentLine.trim()) continue;

      const values = parseCSVLine(currentLine);
      const rowObj: Record<string, string> = {};

      normalizedHeaders.forEach((nh, idx) => {
        if (nh) {
          rowObj[nh] = (values[idx] || '').trim();
        }
      });

      // Flexible column resolving
      const studentName = 
        rowObj['studentname'] || 
        rowObj['name'] || 
        rowObj['fullname'] || 
        values[0] || '';

      const rawEnrollment = 
        rowObj['enrollmentno'] || 
        rowObj['usn'] || 
        rowObj['rollno'] || 
        rowObj['registrationno'] || 
        rowObj['id'] || 
        values[1] || '';
      
      const enrollmentNo = rawEnrollment.trim().toUpperCase();

      const rawGender = (
        rowObj['gender'] || 
        rowObj['sex'] || 
        values[2] || 
        'M'
      ).trim().toUpperCase();
      const gender: 'M' | 'F' = (rawGender.startsWith('F') || rawGender === 'FEMALE') ? 'F' : 'M';

      const rawPhone = rowObj['phone'] || rowObj['mobile'] || rowObj['phonenumber'] || values[3] || '';
      const phone = rawPhone.replace(/[^\d]/g, '');

      const fatherName = rowObj['fathername'] || rowObj['father'] || rowObj['guardianname'] || values[4] || '';

      const rawGuardianPhone = rowObj['guardianphone'] || rowObj['fatherphone'] || rowObj['parentphone'] || values[5] || '';
      const guardianPhone = rawGuardianPhone.replace(/[^\d]/g, '');

      const rawEmergency = rowObj['emergencycontact'] || rowObj['emergencyphone'] || rowObj['emergency'] || values[6] || '';
      const emergencyContact = rawEmergency.replace(/[^\d]/g, '');

      const email = 
        rowObj['email'] || 
        rowObj['emailid'] || 
        rowObj['studentemail'] || 
        rowObj['emailaddress'] || 
        rowObj['mail'] || 
        rowObj['e-mail'] || 
        (values[2] && values[2].includes('@') ? values[2] : undefined);

      const course = (
        rowObj['course'] ||
        rowObj['coursename'] ||
        rowObj['branch'] ||
        rowObj['program'] ||
        rowObj['department'] ||
        rowObj['dept'] ||
        values[8] ||
        ''
      ).trim();

      const semester = (
        rowObj['sem'] ||
        rowObj['semester'] ||
        rowObj['currentsem'] ||
        values[9] ||
        ''
      ).trim();

      const batch = (
        rowObj['batch'] ||
        rowObj['academicyear'] ||
        rowObj['admissionbatch'] ||
        rowObj['year'] ||
        values[10] ||
        ''
      ).trim();

      let isValid = true;
      let errorReason: string | undefined = undefined;

      if (!studentName) {
        isValid = false;
        errorReason = 'Missing Student Name';
      } else if (!enrollmentNo) {
        isValid = false;
        errorReason = 'Missing USN / Enrollment No';
      } else if (seenBatchUSNs.has(enrollmentNo)) {
        isValid = false;
        errorReason = 'Duplicate USN in CSV batch';
      } else if (!course) {
        isValid = false;
        errorReason = 'Missing Course';
      } else if (!semester) {
        isValid = false;
        errorReason = 'Missing Sem';
      } else if (!batch) {
        isValid = false;
        errorReason = 'Missing Batch';
      }

      const isExisting = existingUSNSet.has(enrollmentNo);

      if (enrollmentNo) {
        seenBatchUSNs.add(enrollmentNo);
      }

      rows.push({
        student_name: studentName,
        enrollment_no: enrollmentNo,
        email,
        gender,
        phone: phone || undefined,
        father_name: fatherName || undefined,
        guardian_phone: guardianPhone || undefined,
        emergency_contact: emergencyContact || undefined,
        course: course || undefined,
        semester: semester || undefined,
        batch: batch || undefined,
        isValid,
        isExisting,
        errorReason
      });
    }

    setParsedRows(rows);
    const validCount = rows.filter(r => r.isValid).length;
    if (validCount === 0) {
      showError('None of the rows in the CSV file were valid. Please verify the columns.');
    }
  };

  const handleDownloadSampleCSV = () => {
    const sampleHeaders = 'student_name,enrollment_no,email,gender,phone,father_name,guardian_phone,emergency_contact,course,sem,batch\n';
    const sampleRows = [
      'Aditya Gowda,1AM22EC007,1am22ec007@amc.edu,M,9123456798,Ramesh Gowda,9123456799,9123456790,B.E ECE,6,2022-2026',
      'AMC Girl 1,1AM22CV001,amcgirl1@amc.edu,F,7889839939,Reddy,7889839930,7889839931,B.E Civil,6,2022-2026',
      'AMC Girl 2,1AM22CV002,1am22cv002@amc.edu,F,7676728829,REDDY2,7676728820,7676728821,B.E Civil,6,2022-2026',
      'AMC student 1,1AM26CS001,1am26cs00333@amc.edu,M,9392929200,mahesh,9392929201,9392929202,B.E CSE,2,2025-2029',
      'AMC student 2,1AM22CS002,1am22cs002@amc.edu,M,9288290200,Ramesh,9288290201,9288290202,B.E CSE,6,2022-2026'
    ].join('\n') + '\n';

    const blob = new Blob([sampleHeaders + sampleRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'amc_hms_student_bulk_import_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCommitBulkImport = async () => {
    if (!bulkHostelId) {
      showError('Please select a target hostel block before importing.');
      return;
    }

    const validRows = parsedRows.filter(r => r.isValid);
    if (validRows.length === 0) {
      showError('No valid student rows found in the uploaded file to import.');
      return;
    }

    setIsImporting(true);
    try {
      await apiClient.post('/hms/students/bulk/', {
        hostel_id: Number(bulkHostelId),
        students: validRows.map(r => ({
          student_name: r.student_name,
          enrollment_no: r.enrollment_no,
          email: r.email || `${r.enrollment_no.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.hms.edu`,
          gender: r.gender,
          phone: r.phone,
          father_name: r.father_name,
          guardian_phone: r.guardian_phone,
          emergency_contact: r.emergency_contact,
          course: r.course,
          semester: r.semester,
          batch: r.batch,
          hostel_id: Number(bulkHostelId),
        }))
      });

      const newCount = validRows.filter(r => !r.isExisting).length;
      const updatedCount = validRows.filter(r => r.isExisting).length;
      if (newCount > 0 && updatedCount > 0) {
        showSuccess(`Imported ${newCount} new students and updated ${updatedCount} existing resident profiles with latest details.`);
      } else if (updatedCount > 0) {
        showSuccess(`Updated ${updatedCount} existing resident profiles with latest fields (no duplicate students created).`);
      } else {
        showSuccess(`Successfully imported ${newCount} new students into the Resident Directory.`);
      }

      setShowBulkModal(false);
      setBulkFile(null);
      setParsedRows([]);
      fetchData();
    } catch (err: any) {
      console.error('Bulk import failed:', err);
      showError(err.message || 'Failed to import student records.');
    } finally {
      setIsImporting(false);
    }
  };

  const debouncedSearchTerm = useDebounce(searchTerm, 300);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedHostelFilter, filterAllotted]);

  const baseMatchingStudents = !selectedHostelFilter ? [] : students.filter((s) => {
    if (selectedHostelFilter && selectedHostelFilter !== 'ALL') {
      const stHostelId = String(s.hostel || (s.room_detail as any)?.hostel_id || (s.allocations as any)?.[0]?.bed?.room?.hostel_id || '');
      if (stHostelId) {
        if (stHostelId !== selectedHostelFilter) return false;
      } else {
        const currentHostel = hostels.find(h => String(h.id) === selectedHostelFilter);
        if (currentHostel && currentHostel.gender && currentHostel.gender !== 'C' && s.gender) {
          if (s.gender !== currentHostel.gender) return false;
        }
      }
    }
    const q = debouncedSearchTerm.toLowerCase();
    const matchesSearch = s.student_name.toLowerCase().includes(q) ||
                          s.enrollment_no.toLowerCase().includes(q) ||
                          (s.course || '').toLowerCase().includes(q) ||
                          (s.batch || '').toLowerCase().includes(q);
    return matchesSearch;
  });

  const totalMatchingAll = baseMatchingStudents.length;
  const totalMatchingAllotted = baseMatchingStudents.filter(s => s.room_allotted).length;
  const totalMatchingUnallotted = baseMatchingStudents.filter(s => !s.room_allotted).length;

  const filteredStudents = baseMatchingStudents.filter((s) => {
    if (filterAllotted === 'ALLOTTED') return s.room_allotted;
    if (filterAllotted === 'UNALLOTTED') return !s.room_allotted;
    return true;
  });

  // Pagination calculation (50 records per page)
  const totalStudents = filteredStudents.length;
  const totalPages = Math.max(1, Math.ceil(totalStudents / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalStudents);
  const paginatedStudents = filteredStudents.slice(startIndex, startIndex + pageSize);

  const getFloorDisplay = (student: any) => {
    const f = student.floor ?? student.room_detail?.floor ?? student.room?.floor;
    if (f !== undefined && f !== null && f !== '') {
      const num = Number(f);
      return num === 0 ? 'Ground Floor' : `Floor ${num}`;
    }
    const rNo = String(student.room_no || student.room_number || '').trim();
    if (rNo.toUpperCase().startsWith('G')) return 'Ground Floor';
    if (/^\d{3,4}$/.test(rNo)) {
      const inferred = Math.floor(Number(rNo) / 100);
      if (inferred === 0) return 'Ground Floor';
      return `Floor ${inferred}`;
    }
    return null;
  };

  // Computed helpers for Add Student modal allocation hierarchy
  const addHostelObj = hostels.find((h) => String(h.id) === String(addHostelId));
  const addConfiguredMaxFloor = Number(addHostelObj?.floor_count ?? 3);
  const addRoomFloors = addHostelAllRooms.map((r) => Number(r.floor)).filter((f) => !isNaN(f));
  const addAvailableFloors = Array.from(
    new Set([
      ...Array.from({ length: Math.max(1, addConfiguredMaxFloor) + 1 }, (_, i) => i),
      ...addRoomFloors
    ])
  ).sort((a, b) => Number(a) - Number(b));

  const addFloorRooms = addHostelAllRooms.filter(
    (r) => String(r.floor) === String(addFloor) && (r.occupied_count || 0) < (r.capacity || 1)
  );

  const addSelectedRoom = addHostelAllRooms.find((r) => String(r.id) === String(addRoomId));
  const addOccupiedBeds = new Set((addSelectedRoom?.occupants || []).map((o: any) => String(o.bed_number)));
  const addVacantBeds = addSelectedRoom
    ? Array.from({ length: addSelectedRoom.capacity || 1 }, (_, i) => String(i + 1)).filter(
        (b) => !addOccupiedBeds.has(b)
      )
    : [];

  // Computed helpers for Standalone Allocate modal allocation hierarchy
  const allocateHostelObj = hostels.find((h) => String(h.id) === String(selectedHostelId));
  const allocateConfiguredMaxFloor = Number(allocateHostelObj?.floor_count ?? 3);
  const allocateRoomFloors = allocateHostelAllRooms.map((r) => Number(r.floor)).filter((f) => !isNaN(f));
  const allocateAvailableFloors = Array.from(
    new Set([
      ...Array.from({ length: Math.max(1, allocateConfiguredMaxFloor) + 1 }, (_, i) => i),
      ...allocateRoomFloors
    ])
  ).sort((a, b) => Number(a) - Number(b));

  const allocateFloorRooms = allocateHostelAllRooms.filter(
    (r) => String(r.floor) === String(allocateFloor) && (r.occupied_count || 0) < (r.capacity || 1)
  );

  const allocateSelectedRoom = allocateHostelAllRooms.find((r) => String(r.id) === String(selectedRoomId));
  const allocateOccupiedBeds = new Set((allocateSelectedRoom?.occupants || []).map((o: any) => String(o.bed_number)));
  const allocateVacantBeds = allocateSelectedRoom
    ? Array.from({ length: allocateSelectedRoom.capacity || 1 }, (_, i) => String(i + 1)).filter(
        (b) => !allocateOccupiedBeds.has(b)
      )
    : [];

  return (
    <div className="space-y-6 pb-12 sm:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Hostel Resident Directory</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage student enrollments, room allotments, and resident records</p>
        </div>
        
        <div className="grid grid-cols-2 sm:flex sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
          <button
            onClick={handleOpenAddStudent}
            className="w-full sm:w-auto px-3.5 py-2.5 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] transition-all shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shrink-0"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span className="truncate">Add Student</span>
          </button>

          <button
            onClick={async () => {
              setBulkFile(null);
              setParsedRows([]);
              setBulkHostelId(selectedHostelFilter && selectedHostelFilter !== 'ALL' ? selectedHostelFilter : '');
              setShowBulkModal(true);
              try {
                const latestHostels = user?.role === 'WARDEN'
                  ? await wardenService.getAssignedHostels(user?.id)
                  : await adminService.getHostelsList();
                if (latestHostels && latestHostels.length > 0) {
                  setHostels(latestHostels);
                }
              } catch (e) {
                console.warn('Failed to refresh hostels for bulk import:', e);
              }
            }}
            className="w-full sm:w-auto px-3.5 py-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0B1437] text-xs font-semibold hover:bg-emerald-100 transition-all shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shrink-0"
          >
            <UploadCloud className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="truncate">Bulk Import CSV</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="w-full sm:w-auto px-3.5 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-all shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shrink-0"
            title="Export Resident Directory to Excel / CSV"
          >
            <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <span className="truncate">Export to Excel (CSV)</span>
          </button>

          {isDeleteMode ? (
            <button
              onClick={() => {
                setIsDeleteMode(false);
                setSelectedStudentIds([]);
              }}
              className="w-full sm:w-auto px-3.5 py-2.5 rounded-full bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900 transition-all shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shrink-0"
              title="Exit delete mode and clear selections"
            >
              <X className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="truncate">Cancel Delete</span>
            </button>
          ) : (
            <button
              onClick={() => setIsDeleteMode(true)}
              className="w-full sm:w-auto px-3.5 py-2.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-100 hover:text-rose-800 transition-all shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shrink-0"
              title="Enable checkboxes to select and delete students"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span className="truncate">Delete</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-slate-200/80 shadow-sm">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by student name or USN..."
              className="w-full bg-slate-50 pl-10 pr-4 py-2.5 rounded-2xl text-sm border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0D3833]/20"
            />
          </div>

          <div className="w-full sm:w-56 shrink-0">
            <Select value={selectedHostelFilter} onValueChange={setSelectedHostelFilter}>
              <SelectTrigger className="h-10 rounded-2xl bg-slate-50 text-xs font-semibold border border-slate-200 px-3.5">
                <div className="flex items-center gap-1.5 truncate">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <SelectValue placeholder="Select Hostel" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Hostel Blocks</SelectItem>
                {hostels.map((h) => (
                  <SelectItem key={h.id} value={String(h.id)}>
                    {h.name} ({h.gender})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Mobile View: Dropdown for Allotment Filter */}
        <div className="w-full md:hidden">
          <Select value={filterAllotted} onValueChange={(val: any) => setFilterAllotted(val)}>
            <SelectTrigger className="w-full h-10 rounded-2xl bg-slate-50 text-xs font-semibold border border-slate-200 px-3.5">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Residents ({totalMatchingAll})</SelectItem>
              <SelectItem value="ALLOTTED">Allotted ({totalMatchingAllotted})</SelectItem>
              <SelectItem value="UNALLOTTED">Unallotted ({totalMatchingUnallotted})</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Desktop View: Pill Tabs */}
        <div className="hidden md:flex items-center gap-1.5 w-auto">
          {(['ALL', 'ALLOTTED', 'UNALLOTTED'] as const).map((tab) => {
            const count = tab === 'ALL' ? totalMatchingAll : tab === 'ALLOTTED' ? totalMatchingAllotted : totalMatchingUnallotted;
            return (
              <button
                key={tab}
                onClick={() => setFilterAllotted(tab)}
                className={`text-center px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filterAllotted === tab
                    ? 'bg-[#0B1437] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab === 'ALL' ? `All Residents (${count})` : tab === 'ALLOTTED' ? `Allotted (${count})` : `Unallotted (${count})`}
              </button>
            );
          })}
        </div>
      </div>

      {isDeleteMode && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 px-4 bg-rose-50/80 border border-rose-200 rounded-2xl animate-in fade-in slide-in-from-top-2 duration-150 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
              {selectedStudentIds.length}
            </span>
            <span className="text-xs font-bold text-rose-950">
              {selectedStudentIds.length === 0
                ? 'Delete Mode Active: Tick the checkboxes to select students to delete'
                : `${selectedStudentIds.length} student record${selectedStudentIds.length > 1 ? 's' : ''} selected`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {selectedStudentIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedStudentIds([])}
                  className="flex-1 sm:flex-initial px-4 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-all cursor-pointer"
                >
                  Deselect All
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelectedStudents}
                  className="flex-1 sm:flex-initial px-4 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({selectedStudentIds.length})</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setIsDeleteMode(false);
                setSelectedStudentIds([]);
              }}
              className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold transition-all cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!selectedHostelFilter ? (
        <div className="bg-white p-14 rounded-3xl border border-slate-200/80 shadow-sm text-center space-y-4 animate-in fade-in">
          <div className="w-16 h-16 rounded-3xl bg-blue-100 text-[#0B1437] flex items-center justify-center mx-auto shadow-inner">
            <Building2 className="w-8 h-8 text-[#0B1437]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Select a Hostel Block</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Please choose a hostel block (or "All Hostel Blocks") from the dropdown above to view the resident student directory and allotments.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-sm">
          {/* Mobile View: Cards */}
          <div className="block md:hidden divide-y divide-slate-100">
            {isLoading ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                Loading resident students...
              </div>
            ) : paginatedStudents.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                No resident students match your criteria.
              </div>
            ) : (
            paginatedStudents.map((s) => (
              <div key={s.id} className={`p-4 space-y-3 transition-colors ${selectedStudentIds.includes(s.id) ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}`}>
                {/* Header: Student Name, Avatar, Checkbox, Status Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {isDeleteMode && (
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded border-slate-300 text-[#0B1437] focus:ring-[#0B1437] cursor-pointer shrink-0"
                        checked={selectedStudentIds.includes(s.id)}
                        onChange={() => handleToggleSelectStudent(s.id)}
                        title={`Select ${s.student_name}`}
                      />
                    )}
                    <div className="w-10 h-10 rounded-full bg-blue-100 text-teal-950 font-bold flex items-center justify-center text-sm shrink-0 border border-teal-200">
                      {s.student_name?.[0] || 'S'}
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm leading-snug">{s.student_name}</h4>
                      {(s.course || s.semester || s.batch) && (
                        <p className="text-[11px] font-semibold text-teal-800 mt-0.5">
                          {[s.course, s.semester ? `Sem ${s.semester}` : null, s.batch].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {s.father_name && (
                        <p className="text-xs text-slate-400">Guardian: {s.father_name}</p>
                      )}
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    s.room_allotted ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${s.room_allotted ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                    {s.room_allotted ? 'Allotted' : 'Pending'}
                  </span>
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">USN / Enrollment</span>
                    <span className="font-mono text-slate-700 font-semibold truncate block mt-0.5">{s.enrollment_no}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Gender</span>
                    <span className="mt-0.5 inline-block">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        s.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {s.gender === 'F' ? 'Female' : 'Male'}
                      </span>
                    </span>
                  </div>
                  <div className="col-span-2 pt-1.5 border-t border-slate-200/60">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Contact & Email</span>
                    <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium mt-0.5">
                      <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{s.phone || 'N/A'}</span>
                    </div>
                    {s.email && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{s.email}</span>
                      </div>
                    )}
                  </div>
                  <div className="col-span-2 pt-1.5 border-t border-slate-200/60">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Room & Bed Slot</span>
                    {s.room_allotted ? (
                      <div className="mt-0.5">
                        <span className="font-semibold text-slate-900 block">{s.hostel_name || 'Block'}</span>
                        <span className="text-xs text-slate-500">
                          {getFloorDisplay(s) ? `${getFloorDisplay(s)} · ` : ''}Room {s.room_no} · Bed {s.bed_number || '1'}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-amber-700 font-medium bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 inline-block mt-0.5">
                        Unassigned Bed
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Action */}
                <div className="pt-1 flex items-center gap-2">
                  <button
                    onClick={() => handleOpenEdit(s)}
                    className="flex-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 py-2 rounded-full transition-colors cursor-pointer shadow-2xs flex items-center justify-center gap-1.5 border border-slate-200"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-500" />
                    <span>Edit</span>
                  </button>
                  {s.room_allotted ? (
                    <button
                      onClick={() => handleVacate(s.id)}
                      className="flex-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 py-2 rounded-full transition-colors border border-rose-200 cursor-pointer shadow-2xs"
                    >
                      Vacate Bed
                    </button>
                  ) : (
                    <button
                      onClick={() => handleOpenAllocate(s)}
                      className="flex-1 text-xs font-semibold text-teal-900 bg-blue-100 hover:bg-teal-200 py-2 rounded-full transition-colors cursor-pointer shadow-2xs"
                    >
                      Allocate Room
                    </button>
                  )}
                  <button
                    onClick={() => handleDeleteSingleStudent(s)}
                    className="p-2 rounded-full text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors shadow-2xs cursor-pointer"
                    title={`Delete ${s.student_name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600 border-collapse">
            <thead className="bg-blue-50/60 text-xs font-bold uppercase text-slate-700 tracking-wider border-b border-slate-200">
              <tr>
                {isDeleteMode && (
                  <th className="w-12 px-3 py-3.5 text-center align-middle">
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 text-[#0B1437] focus:ring-[#0B1437] cursor-pointer"
                      checked={paginatedStudents.length > 0 && paginatedStudents.every(s => selectedStudentIds.includes(s.id))}
                      onChange={handleToggleSelectAll}
                      title="Select / Deselect all on this page"
                    />
                  </th>
                )}
                <th className="px-5 py-3.5 text-left align-middle min-w-[180px]">Student Details</th>
                <th className="px-5 py-3.5 text-left align-middle min-w-[140px] whitespace-nowrap">USN / Enrollment</th>
                <th className="px-5 py-3.5 text-left align-middle min-w-[90px] whitespace-nowrap">Gender</th>
                <th className="px-5 py-3.5 text-left align-middle min-w-[210px] whitespace-nowrap">Contact & Email</th>
                <th className="px-5 py-3.5 text-left align-middle min-w-[170px] whitespace-nowrap">Room & Bed Slot</th>
                <th className="px-5 py-3.5 text-left align-middle min-w-[120px] whitespace-nowrap">Status</th>
                <th className="px-5 py-3.5 text-right align-middle min-w-[220px] whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={isDeleteMode ? 8 : 7} className="text-center py-12 text-slate-400">
                    Loading resident students...
                  </td>
                </tr>
              ) : paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan={isDeleteMode ? 8 : 7} className="text-center py-12 text-slate-400">
                    No resident students match your criteria.
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((s) => (
                  <tr key={s.id} className={`transition-colors ${selectedStudentIds.includes(s.id) ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/80'}`}>
                    {isDeleteMode && (
                      <td className="w-12 px-3 py-3.5 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-slate-300 text-[#0B1437] focus:ring-[#0B1437] cursor-pointer"
                          checked={selectedStudentIds.includes(s.id)}
                          onChange={() => handleToggleSelectStudent(s.id)}
                          title={`Select ${s.student_name}`}
                        />
                      </td>
                    )}
                    <td className="px-5 py-3.5 align-middle">
                      <div className="font-bold text-slate-900 text-sm">{s.student_name}</div>
                      {(s.course || s.semester || s.batch) && (
                        <div className="text-[11px] font-semibold text-teal-800 mt-0.5">
                          {[s.course, s.semester ? `Sem ${s.semester}` : null, s.batch].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      {s.father_name && <div className="text-xs text-slate-400 mt-0.5">Guardian: {s.father_name}</div>}
                    </td>
                    <td className="px-5 py-3.5 align-middle font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {s.enrollment_no}
                    </td>
                    <td className="px-5 py-3.5 align-middle whitespace-nowrap">
                      <span className={`inline-flex items-center justify-center min-w-[64px] px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        s.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {s.gender === 'F' ? 'Female' : 'Male'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 align-middle">
                      <div className="font-medium text-slate-900 text-xs flex items-center gap-1.5 whitespace-nowrap">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{s.phone || 'N/A'}</span>
                      </div>
                      {s.email && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-1 whitespace-nowrap">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[190px]" title={s.email}>{s.email}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-middle whitespace-nowrap">
                      {s.room_allotted ? (
                        <div>
                          <span className="font-semibold text-slate-900 text-xs block">{s.hostel_name || 'Block'}</span>
                          <span className="text-xs text-slate-500 block">
                            {getFloorDisplay(s) ? `${getFloorDisplay(s)} · ` : ''}Room {s.room_no} · Bed {s.bed_number || '1'}
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center text-xs font-medium text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200 whitespace-nowrap">
                          Unassigned Bed
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-middle whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                        s.room_allotted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${s.room_allotted ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        {s.room_allotted ? 'Allotted' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right align-middle whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleOpenEdit(s)}
                          className="text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 hover:text-[#0B1437] px-3 py-1.5 rounded-full transition-colors cursor-pointer shadow-2xs inline-flex items-center gap-1.5 border border-slate-200"
                          title="Edit Student Details"
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-500" />
                          <span>Edit</span>
                        </button>
                        {s.room_allotted ? (
                          <button
                            onClick={() => handleVacate(s.id)}
                            className="text-xs font-semibold text-rose-700 bg-rose-50 px-3.5 py-1.5 rounded-full hover:bg-rose-100 transition-colors shadow-2xs cursor-pointer border border-rose-200 whitespace-nowrap inline-flex items-center"
                          >
                            Vacate Bed
                          </button>
                        ) : (
                          <button
                            onClick={() => handleOpenAllocate(s)}
                            className="text-xs font-semibold text-teal-900 bg-blue-100 px-4 py-1.5 rounded-full hover:bg-teal-200 transition-colors shadow-2xs cursor-pointer whitespace-nowrap inline-flex items-center"
                          >
                            Allocate Room
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteSingleStudent(s)}
                          className="w-8 h-8 rounded-full text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors shadow-2xs cursor-pointer inline-flex items-center justify-center shrink-0"
                          title={`Delete ${s.student_name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Toolbar */}
        {filteredStudents.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalItems={totalStudents}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[25, 50, 100]}
            itemName="residents"
            variant="table-footer"
          />
        )}
      </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl sm:max-w-3xl rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-2xl animate-in fade-in zoom-in duration-150 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900">Student Admission & Registration</h3>
                <p className="text-xs text-slate-500 mt-0.5">Enroll a student resident into the hostel directory</p>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSingleStudentSubmit} className="space-y-4">
              {/* Row 1: Name & USN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    USN / Enrollment No <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={addUsn}
                    onChange={(e) => setAddUsn(e.target.value)}
                    placeholder="e.g. 1AM22CS045"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 font-mono"
                  />
                </div>
              </div>

              {/* Row 2: Email & Gender */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    placeholder="e.g. student@amc.edu"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gender <span className="text-red-500">*</span></label>
                  <Select value={addGender} onValueChange={(val: 'M' | 'F') => setAddGender(val)}>
                    <SelectTrigger className="w-full bg-slate-50 border-slate-200">
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="M">Male (Boys Hostel)</SelectItem>
                      <SelectItem value="F">Female (Girls Hostel)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Row 3: Student Mobile & Father/Guardian Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Student Mobile Number <span className="text-red-500">*</span></label>
                  <input
                    type="tel"
                    required
                    pattern="^[6-9][0-9]{9}$"
                    title="Please enter a valid 10-digit Indian phone number starting with 6-9"
                    maxLength={10}
                    value={addPhone}
                    onChange={(e) => setAddPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Father / Guardian Name</label>
                  <input
                    type="text"
                    value={addFatherName}
                    onChange={(e) => setAddFatherName(e.target.value)}
                    placeholder="e.g. Suresh Kumar"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              {/* Row 3b: Course, Semester & Batch */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Course / Branch</label>
                  <input
                    type="text"
                    value={addCourse}
                    onChange={(e) => setAddCourse(e.target.value)}
                    placeholder="e.g. B.E CSE"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                  <input
                    type="text"
                    value={addSemester}
                    onChange={(e) => setAddSemester(e.target.value)}
                    placeholder="e.g. 6"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Batch</label>
                  <input
                    type="text"
                    value={addBatch}
                    onChange={(e) => setAddBatch(e.target.value)}
                    placeholder="e.g. 2022-2026"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              {/* Row 4: Guardian Phone & Emergency Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Guardian Contact Phone <span className="text-red-500">*</span></label>
                  <input
                    type="tel"
                    required
                    pattern="^[6-9][0-9]{9}$"
                    title="Please enter a valid 10-digit Indian phone number starting with 6-9"
                    maxLength={10}
                    value={addGuardianPhone}
                    onChange={(e) => setAddGuardianPhone(e.target.value)}
                    placeholder="e.g. 9811223344"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Emergency Contact <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    pattern="^[6-9][0-9]{9}$"
                    title="Please enter a valid 10-digit Indian phone number starting with 6-9"
                    maxLength={10}
                    value={addEmergencyContact}
                    onChange={(e) => setAddEmergencyContact(e.target.value)}
                    placeholder="e.g. 9899001122"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addAllotDirectly}
                    onChange={(e) => setAddAllotDirectly(e.target.checked)}
                    className="w-4 h-4 rounded text-[#0B1437] focus:ring-[#0B1437] border-slate-300"
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    Immediately allocate a hostel room & bed slot upon admission
                  </span>
                </label>
              </div>

              {addAllotDirectly && (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-4 animate-in fade-in duration-150">
                  {/* Allocation 2-in-a-row Row 1: Hostel Block & Floor */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Hostel Block <span className="text-rose-500">*</span>
                      </label>
                      <Select value={addHostelId} onValueChange={handleAddHostelChange}>
                        <SelectTrigger className="w-full bg-white border-slate-200">
                          <SelectValue placeholder="-- Select Hostel Block --" />
                        </SelectTrigger>
                        <SelectContent>
                          {hostels.map((h) => (
                            <SelectItem key={h.id} value={String(h.id)}>
                              {h.name} ({h.gender})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Floor <span className="text-rose-500">*</span>
                      </label>
                      <Select
                        value={addFloor}
                        onValueChange={handleAddFloorChange}
                        disabled={!addHostelId}
                      >
                        <SelectTrigger className="w-full bg-white border-slate-200 disabled:opacity-50">
                          <SelectValue placeholder={!addHostelId ? 'Select hostel first' : '-- Select Floor --'} />
                        </SelectTrigger>
                        <SelectContent>
                          {addAvailableFloors.map((fl) => (
                            <SelectItem key={fl} value={String(fl)}>
                              {Number(fl) === 0 ? 'Ground Floor' : `Floor ${fl}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Allocation 2-in-a-row Row 2: Available Room & Bed Slot */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Available Room <span className="text-rose-500">*</span>
                      </label>
                      <Select
                        value={addRoomId}
                        onValueChange={handleAddRoomChange}
                        disabled={!addFloor}
                      >
                        <SelectTrigger className="w-full bg-white border-slate-200 disabled:opacity-50">
                          <SelectValue
                            placeholder={
                              !addFloor
                                ? 'Select floor first'
                                : addFloorRooms.length === 0
                                ? 'No available rooms'
                                : '-- Select Room --'
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {addFloorRooms.map((r) => (
                            <SelectItem key={r.id} value={String(r.id)}>
                              Room {r.no || r.room_no || r.name} ({r.occupied_count || 0}/{r.capacity || 1} occ)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Bed Slot <span className="text-rose-500">*</span>
                      </label>
                      <Select
                        value={addBedNo}
                        onValueChange={setAddBedNo}
                        disabled={!addRoomId || addVacantBeds.length === 0}
                      >
                        <SelectTrigger className="w-full bg-white border-slate-200 disabled:opacity-50">
                          <SelectValue
                            placeholder={
                              !addRoomId
                                ? 'Select room first'
                                : addVacantBeds.length === 0
                                ? 'No vacant beds'
                                : '-- Select Bed --'
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {addVacantBeds.map((b) => (
                            <SelectItem key={b} value={b}>
                              Bed {b}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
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
                  disabled={isSubmittingSingle}
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingSingle ? 'Registering...' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-3xl p-6 border border-slate-200 shadow-2xl animate-in fade-in zoom-in duration-150 my-8 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Bulk Import Students (CSV)</h3>
                <p className="text-xs text-slate-500 mt-0.5">Upload a CSV file containing multiple student records</p>
              </div>
              <button
                onClick={() => setShowBulkModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-4 overflow-y-auto flex-1">
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Target Hostel Block <span className="text-rose-500">*</span>
                </label>
                <Select value={bulkHostelId || undefined} onValueChange={setBulkHostelId}>
                  <SelectTrigger className="w-full bg-white rounded-xl border-slate-200 text-xs font-semibold">
                    <SelectValue placeholder={hostels.length === 0 ? 'No hostels configured in Hostel & Block Management' : 'Select Hostel Block for Imported Students'} />
                  </SelectTrigger>
                  <SelectContent>
                    {hostels.map((h) => (
                      <SelectItem key={h.id} value={String(h.id)}>
                        {h.name} ({h.gender === 'M' ? 'Boys' : h.gender === 'F' ? 'Girls' : 'Co-Ed'} · {h.floor_count ?? 1} Floors)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {(() => {
                  const selectedHostel = hostels.find((h) => String(h.id) === bulkHostelId);
                  if (!selectedHostel || selectedHostel.gender === 'C' || parsedRows.length === 0) return null;
                  const mismatchCount = parsedRows.filter((r) => r.isValid && r.gender !== selectedHostel.gender).length;
                  if (mismatchCount === 0) return null;
                  return (
                    <p className="text-[11px] text-amber-700 font-medium flex items-center gap-1.5 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {mismatchCount} {mismatchCount === 1 ? 'student has' : 'students have'} a gender that does not match {selectedHostel.name} ({selectedHostel.gender === 'M' ? 'Boys' : 'Girls'}).
                      </span>
                    </p>
                  );
                })()}
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between p-4 bg-slate-50 rounded-2xl border border-dashed border-slate-300 gap-4">
                <div className="flex items-center gap-3">
                  <FileText className="w-8 h-8 text-slate-400 shrink-0" />
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">CSV Template Format</h4>
                    <p className="text-[11px] text-slate-500 font-mono">
                      student_name, enrollment_no, email, gender, phone, father_name, guardian_phone, emergency_contact, course, sem, batch
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadSampleCSV}
                  className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 shadow-2xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Sample CSV</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                  const files = e.dataTransfer.files;
                  if (files && files.length > 0) {
                    processCSVFile(files[0]);
                  }
                }}
                className={`p-6 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-2 cursor-pointer transition-all text-center ${
                  isDragging 
                    ? 'border-emerald-600 bg-emerald-100/70 ring-4 ring-emerald-400/20 scale-[0.99]' 
                    : 'border-emerald-300 hover:border-emerald-500 bg-emerald-50/40'
                }`}
              >
                <UploadCloud className={`w-8 h-8 transition-colors ${isDragging ? 'text-emerald-800 animate-bounce' : 'text-emerald-700'}`} />
                <div className="text-xs font-bold text-slate-800">
                  {bulkFile ? bulkFile.name : isDragging ? 'Drop CSV File Here' : 'Click to select CSV File or drag and drop here'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {bulkFile ? `${(bulkFile.size / 1024).toFixed(1)} KB • Click or drop another to replace` : 'Supports standard UTF-8 .csv files'}
                </div>
              </div>

              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Parsed Rows Preview ({parsedRows.filter(r => r.isValid).length} valid of {parsedRows.length} total)
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      Scroll horizontally & vertically to inspect all columns
                    </span>
                  </div>

                  <div className="table-scroll-container border border-slate-200 rounded-2xl overflow-x-auto overflow-y-auto max-h-60 overscroll-contain transform-gpu">
                    <table className="w-full min-w-[860px] text-left text-xs text-slate-600 border-collapse">
                      <thead className="bg-slate-50 font-semibold text-slate-700 border-b border-slate-200 sticky top-0 z-10">
                        <tr>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Status</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Student Name</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">USN / Enrollment</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Course / Sem / Batch</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Gender</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Contact & Email</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Guardian Details</th>
                          <th className="px-4 py-2.5 whitespace-nowrap bg-slate-50">Emergency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedRows.map((r, i) => (
                          <tr key={i} className={r.isValid ? 'hover:bg-slate-50/80 transition-colors' : 'bg-rose-50/50'}>
                            <td className="px-4 py-2 whitespace-nowrap">
                              {r.isValid ? (
                                r.isExisting ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                                    Update Existing
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    New Student
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] text-rose-600 font-semibold bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 whitespace-nowrap">
                                  <AlertTriangle className="w-3 h-3" />
                                  {r.errorReason}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2 font-medium text-slate-900 whitespace-nowrap">{r.student_name || '-'}</td>
                            <td className="px-4 py-2 font-mono font-semibold text-slate-800 whitespace-nowrap">{r.enrollment_no || '-'}</td>
                            <td className="px-4 py-2 whitespace-nowrap">
                              <div className="font-semibold text-slate-800">{r.course || '-'}</div>
                              <div className="text-[11px] text-slate-500">
                                {r.semester ? `Sem ${r.semester}` : 'Sem -'} · {r.batch || 'Batch -'}
                              </div>
                            </td>
                            <td className="px-4 py-2 whitespace-nowrap">
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                r.gender === 'F' ? 'bg-pink-50 text-pink-700 border border-pink-200' : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}>
                                {r.gender === 'F' ? 'Female' : 'Male'}
                              </span>
                            </td>
                            <td className="px-4 py-2 whitespace-nowrap">
                              <div className="font-mono text-slate-800">{r.phone || '-'}</div>
                              {r.email && <div className="text-[11px] text-slate-500">{r.email}</div>}
                            </td>
                            <td className="px-4 py-2 whitespace-nowrap">
                              <div className="font-medium text-slate-900">{r.father_name || 'Guardian'}</div>
                              <div className="text-[11px] font-mono text-slate-500">{r.guardian_phone || '-'}</div>
                            </td>
                            <td className="px-4 py-2 font-mono whitespace-nowrap">{r.emergency_contact || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitBulkImport}
                disabled={isImporting || !bulkHostelId || parsedRows.filter(r => r.isValid).length === 0}
                className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {isImporting
                    ? 'Importing Records...'
                    : `Import ${parsedRows.filter(r => r.isValid).length} Students`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showAllocateModal && selectedStudent && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 border border-slate-200 shadow-xl animate-in fade-in zoom-in duration-150">
            <h3 className="text-lg font-bold text-slate-900 mb-1">Allocate Bed to Resident</h3>
            <p className="text-xs text-slate-500 mb-5">
              Assigning room for: <strong className="text-slate-800">{selectedStudent.student_name}</strong> ({selectedStudent.enrollment_no})
            </p>

            <form onSubmit={handleAllocate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Hostel Block <span className="text-rose-500">*</span>
                </label>
                <Select value={selectedHostelId} onValueChange={handleHostelChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="-- Select Hostel Block --" />
                  </SelectTrigger>
                  <SelectContent>
                    {hostels.map((h) => (
                      <SelectItem key={h.id} value={String(h.id)}>{h.name} ({h.gender})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Floor <span className="text-rose-500">*</span>
                  </label>
                  <Select
                    value={allocateFloor}
                    onValueChange={handleAllocateFloorChange}
                    disabled={!selectedHostelId}
                  >
                    <SelectTrigger className="disabled:opacity-50">
                      <SelectValue placeholder={!selectedHostelId ? 'Select hostel first' : '-- Select Floor --'} />
                    </SelectTrigger>
                    <SelectContent>
                      {allocateAvailableFloors.map((fl) => (
                        <SelectItem key={fl} value={String(fl)}>
                          {Number(fl) === 0 ? 'Ground Floor' : `Floor ${fl}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Available Room <span className="text-rose-500">*</span>
                  </label>
                  <Select
                    value={selectedRoomId}
                    onValueChange={handleAllocateRoomChange}
                    disabled={!allocateFloor}
                  >
                    <SelectTrigger className="disabled:opacity-50">
                      <SelectValue
                        placeholder={
                          !allocateFloor
                            ? 'Select floor first'
                            : allocateFloorRooms.length === 0
                            ? 'No available rooms on this floor'
                            : '-- Select Room --'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {allocateFloorRooms.map((r) => (
                        <SelectItem key={r.id} value={String(r.id)}>
                          Room {r.no || r.room_no || r.name} ({r.occupied_count || 0}/{r.capacity || 1} occ)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bed Slot <span className="text-rose-500">*</span>
                </label>
                <Select
                  value={bedNo}
                  onValueChange={setBedNo}
                  disabled={!selectedRoomId || allocateVacantBeds.length === 0}
                >
                  <SelectTrigger className="disabled:opacity-50">
                    <SelectValue
                      placeholder={
                        !selectedRoomId
                          ? 'Select room first'
                          : allocateVacantBeds.length === 0
                          ? 'No vacant beds'
                          : '-- Select Bed --'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {allocateVacantBeds.map((b) => (
                      <SelectItem key={b} value={b}>
                        Bed {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAllocateModal(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer"
                >
                  Confirm Allotment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl sm:max-w-3xl rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-2xl animate-in fade-in zoom-in duration-150 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900">Edit Student Record</h3>
                <p className="text-xs text-slate-500 mt-0.5">Update personal details, institutional contact, and emergency info</p>
              </div>
              <button
                onClick={() => setShowEditModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditStudentSubmit} className="space-y-4">
              {/* Row 1: Student Full Name & USN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    USN / Enrollment No <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editUsn}
                    onChange={(e) => setEditUsn(e.target.value)}
                    placeholder="e.g. 1AM22CS045"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 font-mono"
                  />
                </div>
              </div>

              {/* Row 2: Email & Gender */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student Email
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="e.g. student@amc.edu"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gender <span className="text-red-500">*</span></label>
                  <Select value={editGender} onValueChange={(val: 'M' | 'F') => setEditGender(val)}>
                    <SelectTrigger className="w-full bg-slate-50 border-slate-200">
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="M">Male (Boys Hostel)</SelectItem>
                      <SelectItem value="F">Female (Girls Hostel)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Row 3: Student Mobile & Father/Guardian Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Student Mobile Number</label>
                  <input
                    type="tel"
                    pattern="^[6-9][0-9]{9}$"
                    title="Please enter a valid 10-digit Indian phone number starting with 6-9"
                    maxLength={10}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Father / Guardian Name</label>
                  <input
                    type="text"
                    value={editFatherName}
                    onChange={(e) => setEditFatherName(e.target.value)}
                    placeholder="e.g. Suresh Kumar"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              {/* Row 3b: Course, Semester & Batch */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Course / Branch</label>
                  <input
                    type="text"
                    value={editCourse}
                    onChange={(e) => setEditCourse(e.target.value)}
                    placeholder="e.g. B.E CSE"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                  <input
                    type="text"
                    value={editSemester}
                    onChange={(e) => setEditSemester(e.target.value)}
                    placeholder="e.g. 6"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Batch</label>
                  <input
                    type="text"
                    value={editBatch}
                    onChange={(e) => setEditBatch(e.target.value)}
                    placeholder="e.g. 2022-2026"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              {/* Row 4: Guardian Phone & Emergency Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Guardian Contact Phone</label>
                  <input
                    type="tel"
                    pattern="^[6-9][0-9]{9}$"
                    title="Please enter a valid 10-digit Indian phone number starting with 6-9"
                    maxLength={10}
                    value={editGuardianPhone}
                    onChange={(e) => setEditGuardianPhone(e.target.value)}
                    placeholder="e.g. 9811223344"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Emergency Contact
                  </label>
                  <input
                    type="tel"
                    pattern="^[6-9][0-9]{9}$"
                    title="Please enter a valid 10-digit Indian phone number starting with 6-9"
                    maxLength={10}
                    value={editEmergencyContact}
                    onChange={(e) => setEditEmergencyContact(e.target.value)}
                    placeholder="e.g. 9899001122"
                    className="w-full bg-slate-50 px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  disabled={isSubmittingEdit}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmittingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSubmittingEdit ? 'Saving Changes...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
