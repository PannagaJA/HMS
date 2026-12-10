/**
 * Student Resident Role Service
 * Self-service actions: personal profile, room assignment, gate pass applications, and dining schedules.
 */
import { supabase } from '../lib/supabase';
import { diningService } from './facilitiesService';
import type { GatePassRequest, HostelStudent } from '../types';
import { getActiveOrgId } from '../utils/authService';

export const studentService = {
  /**
   * Fetch student's own profile and room allocation
   */
  async getMyProfile(userId?: string) {
    const stored = localStorage.getItem('hms_user');
    const userObj = stored ? JSON.parse(stored) : null;
    const email = userObj?.email;
    const studentName = userObj?.first_name || userObj?.student_name;
    const phone = userObj?.phone;

    let student: any = null;
    const identifierToLookup = email || userObj?.enrollment_no || userObj?.username || userId;

    // Strategy 0: Direct RPC lookup (works across RLS barriers)
    if (identifierToLookup) {
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_student_profile', {
          p_identifier: identifierToLookup
        });
        if (!rpcError && rpcData) {
          student = rpcData;
          let rpcRoommates: any[] = rpcData.roommates || [];
          // If RPC didn't return roommates or returned empty, check local cache for same room
          if (rpcRoommates.length === 0 && rpcData.room_no && typeof localStorage !== 'undefined') {
            try {
              const activeOrg = getActiveOrgId();
              const cachedStudents: any[] = JSON.parse(localStorage.getItem(activeOrg ? `hms_cached_students_${activeOrg}` : 'hms_cached_students') || localStorage.getItem('hms_cached_students') || '[]');
              const customStudents: any[] = JSON.parse(localStorage.getItem('hms_custom_students') || '[]');
              const allLocal = [...cachedStudents, ...customStudents];
              rpcRoommates = allLocal
                .filter((s: any) => 
                  s.room_allotted === true &&
                  (s.room_no === rpcData.room_no || s.room_number === rpcData.room_no) &&
                  String(s.id) !== String(rpcData.id) &&
                  s.enrollment_no !== rpcData.enrollment_no
                )
                .map((s: any) => ({
                  id: s.id,
                  student_name: s.student_name,
                  enrollment_no: s.enrollment_no,
                  phone: s.phone || '',
                  gender: s.gender || 'M',
                  course: s.course || '',
                  semester: s.semester || '',
                  batch: s.batch || '',
                  bed_number: s.bed_number || null,
                  room_no: rpcData.room_no,
                  hostel_name: s.hostel_name || rpcData.hostel_name,
                }));
            } catch (_) {}
          }
          return { profile: student, roommates: rpcRoommates };
        }
      } catch (_) {}
    }

    if (userId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
      if (isUuid) {
        const { data } = await supabase
          .from('students')
          .select('*, allocations:room_allocations(id, bed_id, is_active, allocated_at, vacated_at, bed:beds(id, bed_number, room:hostel_rooms(id, no, floor, hostel:hostels(id, name))))')
          .eq('profile_id', userId)
          .maybeSingle();
        student = data;
      }
    }

    if (!student && email) {
      const { data, error } = await supabase
        .from('students')
        .select('*, allocations:room_allocations(id, bed_id, is_active, allocated_at, vacated_at, bed:beds(id, bed_number, room:hostel_rooms(id, no, floor, hostel:hostels(id, name))))')
        .ilike('email', email)
        .maybeSingle();
      if (!error) student = data;
    }

    // Strategy 3: look up by USN (part before @)
    if (!student && email) {
      const usnPrefix = email.split('@')[0];
      const { data, error } = await supabase
        .from('students')
        .select('*, allocations:room_allocations(id, bed_id, is_active, allocated_at, vacated_at, bed:beds(id, bed_number, room:hostel_rooms(id, no, floor, hostel:hostels(id, name))))')
        .ilike('enrollment_no', usnPrefix)
        .maybeSingle();
      if (!error) student = data;
    }

    if (!student && studentName && studentName !== 'Student' && studentName !== 'Resident') {
      const { data } = await supabase
        .from('students')
        .select('*, allocations:room_allocations(id, bed_id, is_active, allocated_at, vacated_at, bed:beds(id, bed_number, room:hostel_rooms(id, no, floor, hostel:hostels(id, name))))')
        .ilike('student_name', studentName)
        .limit(1)
        .maybeSingle();
      student = data;
    }

    if (!student && phone) {
      const { data } = await supabase
        .from('students')
        .select('*, allocations:room_allocations(id, bed_id, is_active, allocated_at, vacated_at, bed:beds(id, bed_number, room:hostel_rooms(id, no, floor, hostel:hostels(id, name))))')
        .eq('phone', phone)
        .limit(1)
        .maybeSingle();
      student = data;
    }

    // Strategy 5: Check LocalStorage Directory Cache (for resident imported from CSV / synthetic sessions)
    if (!student && typeof localStorage !== 'undefined') {
      try {
        const activeOrg = getActiveOrgId();
        const cachedStudents: any[] = JSON.parse(localStorage.getItem(activeOrg ? `hms_cached_students_${activeOrg}` : 'hms_cached_students') || localStorage.getItem('hms_cached_students') || '[]');
        const customStudents: any[] = JSON.parse(localStorage.getItem('hms_custom_students') || '[]');
        const allLocal = [...cachedStudents, ...customStudents];

        const targetEmail = (email || '').toLowerCase().trim();
        const targetEnrollment = (userObj?.enrollment_no || userObj?.username || (email?.includes('@') ? email.split('@')[0] : '')).toLowerCase().trim();
        const targetPhone = (phone || '').trim();
        const targetName = (studentName || '').toLowerCase().trim();

        student = allLocal.find(s =>
          (targetEmail && s.email && s.email.toLowerCase().trim() === targetEmail) ||
          (targetEnrollment && s.enrollment_no && s.enrollment_no.toLowerCase().trim() === targetEnrollment) ||
          (targetEnrollment && s.email && s.email.toLowerCase().trim().startsWith(targetEnrollment)) ||
          (targetPhone && s.phone && s.phone.trim() === targetPhone) ||
          (targetName && !['student', 'resident', 'user', 'admin'].includes(targetName) && s.student_name && s.student_name.toLowerCase().trim() === targetName) ||
          (userId && String(s.id) === String(userId))
        );
      } catch (e) {
        console.warn('LocalStorage student lookup warning:', e);
      }
    }

    // No dangerous fallback — if no student found, return null profile

    let activeAlloc = (student?.allocations || []).find((a: any) => a.is_active) || student?.allocations?.[0];

    // If activeAlloc not loaded via nested join, perform explicit query
    if (student?.id && !activeAlloc) {
      try {
        const { data: allocData } = await supabase
          .from('room_allocations')
          .select('*, bed:beds(*, room:hostel_rooms(*, hostel:hostels(*)))')
          .eq('student_id', student.id)
          .eq('is_active', true)
          .maybeSingle();
        if (allocData) activeAlloc = allocData;
      } catch (ae) {
        console.warn('Direct room_allocations query:', ae);
      }
    }

    const bed = Array.isArray(activeAlloc?.bed) ? activeAlloc.bed[0] : activeAlloc?.bed;
    const room = Array.isArray(bed?.room) ? bed.room[0] : bed?.room;
    const hostel = Array.isArray(room?.hostel) ? room.hostel[0] : room?.hostel;

    const profile = student ? {
      ...student,
      room_allotted: !!activeAlloc,
      hostel_name: hostel?.name || '',
      room_no: room?.no || '',
      room_number: room?.no || '',
      floor: room?.floor !== undefined ? room?.floor : null,
      bed_number: bed?.bed_number || null,
      hostel: hostel ? hostel.id : null,
      room_detail: room || null
    } : null;

    let roommates: HostelStudent[] = [];

    if (room?.id && student?.id) {
      try {
        // Query co-residents in the same room directly (no RPC needed)
        const { data: bedsInRoom } = await supabase
          .from('beds')
          .select('id, bed_number')
          .eq('room_id', room.id);

        const bedIds = (bedsInRoom || []).map((b: any) => b.id);
        if (bedIds.length > 0) {
          const { data: coAllocations } = await supabase
            .from('room_allocations')
            .select('student_id, bed_id, student:students(id, student_name, enrollment_no, phone, gender)')
            .eq('is_active', true)
            .in('bed_id', bedIds)
            .neq('student_id', student.id);

          if (coAllocations) {
            const bedMap = new Map((bedsInRoom || []).map((b: any) => [b.id, b.bed_number]));
            roommates = coAllocations
              .filter((alloc: any) => alloc.student)
              .map((alloc: any) => ({
                ...alloc.student,
                bed_number: bedMap.get(alloc.bed_id) || null,
              }));
          }
        }
      } catch (err) {
        console.warn('Failed to fetch roommates:', err);
      }
    }

    // If roommates still empty, check localStorage cached students
    if (roommates.length === 0 && profile?.room_no && typeof localStorage !== 'undefined') {
      try {
        const activeOrg = getActiveOrgId();
        const cachedStudents: any[] = JSON.parse(localStorage.getItem(activeOrg ? `hms_cached_students_${activeOrg}` : 'hms_cached_students') || localStorage.getItem('hms_cached_students') || '[]');
        const customStudents: any[] = JSON.parse(localStorage.getItem('hms_custom_students') || '[]');
        const allLocal = [...cachedStudents, ...customStudents];
        roommates = allLocal
          .filter((s: any) => 
            s.room_allotted === true &&
            (s.room_no === profile.room_no || s.room_number === profile.room_no) &&
            String(s.id) !== String(profile.id) &&
            s.enrollment_no !== profile.enrollment_no
          )
          .map((s: any) => ({
            id: s.id,
            student_name: s.student_name,
            enrollment_no: s.enrollment_no,
            phone: s.phone || '',
            gender: s.gender || 'M',
            bed_number: s.bed_number || null,
            room_no: profile.room_no,
            hostel_name: s.hostel_name || profile.hostel_name,
            no_dues: s.no_dues ?? true,
            status: s.status || 'ACTIVE'
          } as HostelStudent));
      } catch (_) {}
    }

    return { profile, roommates };
  },

  /**
   * Fetch student's own gate passes
   */
  async getMyGatePasses(studentId?: number): Promise<GatePassRequest[]> {
    let resolvedStudentId = studentId;

    if (!resolvedStudentId) {
      // Strategy 1: Supabase auth profile_id
      const { data: user } = await supabase.auth.getUser();
      const userId = user.user?.id;
      if (userId) {
        const { data: st } = await supabase.from('students').select('id').eq('profile_id', userId).maybeSingle();
        if (st) resolvedStudentId = st.id;
      }

      // Strategy 2: email match from localStorage
      if (!resolvedStudentId) {
        const stored = localStorage.getItem('hms_user');
        const userObj = stored ? JSON.parse(stored) : null;
        const email = userObj?.email;
        if (email) {
          const { data: st } = await supabase.from('students').select('id').ilike('email', email).maybeSingle();
          if (st) resolvedStudentId = st.id;
        }

        // Strategy 3: USN prefix from email
        if (!resolvedStudentId && email) {
          const usnPrefix = email.split('@')[0];
          const { data: st } = await supabase.from('students').select('id').ilike('enrollment_no', usnPrefix).maybeSingle();
          if (st) resolvedStudentId = st.id;
        }

        // Strategy 4: phone match
        if (!resolvedStudentId) {
          const phone = userObj?.phone;
          if (phone) {
            const { data: st } = await supabase.from('students').select('id').eq('phone', phone).maybeSingle();
            if (st) resolvedStudentId = st.id;
          }
        }
      }
    }

    // Safety: if we still can't identify the student, return empty list
    if (!resolvedStudentId) {
      console.warn('[getMyGatePasses] Could not resolve student identity — returning empty list');
      return [];
    }

    const orgId = getActiveOrgId();
    let query = supabase
      .from('gate_passes')
      .select('*, student:students(*), hostel:hostels(name), room:hostel_rooms(no, floor)')
      .eq('student_id', resolvedStudentId)
      .order('created_at', { ascending: false });

    if (orgId) {
      query = query.eq('org_id', orgId);
    }

    const { data: passes, error } = await query;

    if (error) {
      console.warn('Error fetching gate passes:', error);
      return [];
    }

    return (passes || []).map((gp: any) => ({
      ...gp,
      student_name: gp.student?.student_name || 'Resident',
      enrollment_no: gp.student?.enrollment_no || 'N/A',
      hostel_name: gp.hostel?.name || 'Block A',
      room_no: gp.room?.no || '101',
      floor: gp.room?.floor !== undefined ? gp.room?.floor : null
    }));
  },


  /**
   * Apply for a new gate pass
   */
  async applyGatePass(payload: {
    pass_type?: string;
    reason: string;
    out_date: string;
    out_time: string;
    expected_return_date: string;
    expected_return_time: string;
  }) {
    const { data: user } = await supabase.auth.getUser();
    const userId = user.user?.id;

    // 1. Find student record — try multiple strategies for students without profile_id
    let studentId: number | null = null;
    let hostelId: number = 1;
    let roomId: number = 1;

    const resolveStudentWithAlloc = async (query: any) => {
      const { data: student } = await query;
      if (!student) return null;
      const activeAlloc: any = (student.allocations || []).find((a: any) => a.is_active) || student.allocations?.[0];
      const bed: any = Array.isArray(activeAlloc?.bed) ? activeAlloc.bed[0] : activeAlloc?.bed;
      const room: any = Array.isArray(bed?.room) ? bed.room[0] : bed?.room;
      return { student, roomId: room?.id || null, hostelId: room?.hostel_id || null };
    };

    const allocSelect = 'id, org_id, allocations:room_allocations(id, is_active, bed:beds(room:hostel_rooms(id, hostel_id)))';

    let studentOrgId: string | null = null;

    // Strategy 1: profile_id (Supabase auth)
    if (userId) {
      const result = await resolveStudentWithAlloc(
        supabase.from('students').select(allocSelect).eq('profile_id', userId).maybeSingle()
      );
      if (result?.student) {
        studentId = result.student.id;
        studentOrgId = result.student.org_id || null;
        if (result.roomId) roomId = result.roomId;
        if (result.hostelId) hostelId = result.hostelId;
      }
    }

    // Strategy 2: email from localStorage
    if (!studentId) {
      const stored = localStorage.getItem('hms_user');
      const userObj = stored ? JSON.parse(stored) : null;
      const email = userObj?.email;
      if (email) {
        const result = await resolveStudentWithAlloc(
          supabase.from('students').select(allocSelect).ilike('email', email).maybeSingle()
        );
        if (result?.student) {
          studentId = result.student.id;
          studentOrgId = result.student.org_id || null;
          if (result.roomId) roomId = result.roomId;
          if (result.hostelId) hostelId = result.hostelId;
        }

        // Strategy 3: USN prefix from email
        if (!studentId) {
          const usnPrefix = email.split('@')[0];
          const result2 = await resolveStudentWithAlloc(
            supabase.from('students').select(allocSelect).ilike('enrollment_no', usnPrefix).maybeSingle()
          );
          if (result2?.student) {
            studentId = result2.student.id;
            studentOrgId = result2.student.org_id || null;
            if (result2.roomId) roomId = result2.roomId;
            if (result2.hostelId) hostelId = result2.hostelId;
          }
        }
      }

      // Strategy 4: phone
      if (!studentId) {
        const phone = userObj?.phone;
        if (phone) {
          const result = await resolveStudentWithAlloc(
            supabase.from('students').select(allocSelect).eq('phone', phone).maybeSingle()
          );
          if (result?.student) {
            studentId = result.student.id;
            studentOrgId = result.student.org_id || null;
            if (result.roomId) roomId = result.roomId;
            if (result.hostelId) hostelId = result.hostelId;
          }
        }
      }
    }

    if (!studentId) {
      throw new Error('Could not find your student resident record. Please ensure you are registered as a hostel resident.');
    }

    // Resolve fallback hostel/room from DB if allocation wasn't found
    if (roomId === 1 || hostelId === 1) {
      const activeOrg = getActiveOrgId() || studentOrgId;
      let hQuery = supabase.from('hostels').select('id');
      if (activeOrg) hQuery = hQuery.eq('org_id', activeOrg);
      const { data: defaultHostel } = await hQuery.limit(1).maybeSingle();
      if (hostelId === 1 && defaultHostel?.id) hostelId = defaultHostel.id;
      let rQuery = supabase.from('hostel_rooms').select('id').eq('hostel_id', hostelId);
      if (activeOrg) rQuery = rQuery.eq('org_id', activeOrg);
      const { data: defaultRoom } = await rQuery.limit(1).maybeSingle();
      if (roomId === 1 && defaultRoom?.id) roomId = defaultRoom.id;
    }


    // Format dates to YYYY-MM-DD
    const formatSqlDate = (dStr: string) => {
      if (!dStr) return new Date().toISOString().split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return dStr;
      if (/^\d{2}-\d{2}-\d{4}$/.test(dStr)) {
        const [d, m, y] = dStr.split('-');
        return `${y}-${m}-${d}`;
      }
      return dStr;
    };

    // Format times to HH:MM:SS
    const formatSqlTime = (tStr: string) => {
      if (!tStr) return '18:00:00';
      if (/^\d{2}:\d{2}$/.test(tStr)) return `${tStr}:00`;
      return tStr;
    };

    const outDateFormatted = formatSqlDate(payload.out_date);
    const returnDateFormatted = formatSqlDate(payload.expected_return_date);
    const outTimeFormatted = formatSqlTime(payload.out_time);
    const returnTimeFormatted = formatSqlTime(payload.expected_return_time);

    const insertPayload: any = {
      student_id: studentId,
      hostel_id: hostelId,
      room_id: roomId,
      pass_type: payload.pass_type || 'DAY_OUT',
      reason: payload.reason || 'General Outing',
      out_date: outDateFormatted,
      out_time: outTimeFormatted,
      expected_return_date: returnDateFormatted,
      expected_return_time: returnTimeFormatted,
      status: 'pending'
    };

    const storedUser = typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem('hms_user') || 'null') : null;
    const orgId = studentOrgId || getActiveOrgId() || storedUser?.org_id;
    if (orgId) {
      insertPayload.org_id = orgId;
    }

    let { data, error } = await supabase
      .from('gate_passes')
      .insert(insertPayload)
      .select('*, student:students(*), hostel:hostels(name), room:hostel_rooms(no)')
      .single();

    // Fallback: If RLS error (42501) occurs, try SECURITY DEFINER RPC
    if (error && (error.code === '42501' || error.message?.includes('row-level security'))) {
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('submit_student_gate_pass', {
          p_student_id: studentId,
          p_hostel_id: hostelId,
          p_room_id: roomId,
          p_pass_type: payload.pass_type || 'DAY_OUT',
          p_reason: payload.reason || 'General Outing',
          p_out_date: outDateFormatted,
          p_out_time: outTimeFormatted,
          p_expected_return_date: returnDateFormatted,
          p_expected_return_time: returnTimeFormatted,
          p_org_id: orgId || null
        });
        if (!rpcErr && rpcData) {
          data = {
            ...rpcData,
            student: { student_name: storedUser?.name || 'Resident', enrollment_no: storedUser?.enrollment_no || 'N/A' },
            hostel: { name: 'Block A' },
            room: { no: '101' }
          };
          error = null;
        }
      } catch (_) {}
    }

    if (error) {
      console.error('Failed to submit gate pass to Supabase:', error);
      throw error;
    }

    return {
      ...data,
      student_name: data?.student?.student_name || 'Resident',
      enrollment_no: data?.student?.enrollment_no || 'N/A',
      hostel_name: data?.hostel?.name || 'Block A',
      room_no: data?.room?.no || '101'
    };
  },

  /**
   * Fetch today's meal schedule
   */
  async getTodayMenu(hostelId?: number | string) {
    return diningService.getTodayMenu(hostelId);
  }
};
