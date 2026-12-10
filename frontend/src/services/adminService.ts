import { supabase } from '../lib/supabase';
import type { Hostel, HostelRoom, HostelStudent } from '../types';
import { getActiveOrgId } from '../utils/authService';


let inFlightDashboardStatsPromise: Promise<any> | null = null;
let inFlightWardensPromise: Promise<any[]> | null = null;
let inFlightCaretakersPromise: Promise<any[]> | null = null;
let inFlightSecurityStaffPromise: Promise<any[]> | null = null;
let cachedHostelsList: Hostel[] | null = null;
let inFlightHostelsListPromise: Promise<Hostel[]> | null = null;

export const adminService = {

  /**
   * Fetch aggregated system-wide dashboard stats, scoped to the active org.
   * Uses in-flight deduplication to prevent parallel duplicate requests.
   */
  async getDashboardStats() {
    if (inFlightDashboardStatsPromise) {
      return inFlightDashboardStatsPromise;
    }

    inFlightDashboardStatsPromise = (async () => {
      try {
        // Resolve the current user's org_id for tenant isolation
        let orgId: string | undefined;
        try {
          const stored = localStorage.getItem('hms_user');
          if (stored) {
            const parsed = JSON.parse(stored);
            orgId = parsed.org_id;
          }
          if (!orgId) {
            const { data: authUser } = await supabase.auth.getUser();
            if (authUser?.user?.id) {
              const { data: prof } = await supabase.from('profiles').select('org_id').eq('id', authUser.user.id).maybeSingle();
              orgId = prof?.org_id;
            }
          }
        } catch (e) {
          console.warn('Could not determine active org_id:', e);
        }

        // SAFETY GUARD: Never run unfiltered queries — that would leak data across tenants.
        // If org_id is still unknown, return zeroed stats and surface the error.
        if (!orgId) {
          console.error('[adminService.getDashboardStats] BLOCKED: org_id is undefined. Returning empty stats to prevent cross-tenant data leak.');
          return {
            statistics: {
              total_hostels: 0,
              total_capacity: 0,
              occupied_beds: 0,
              vacant_beds: 0,
              occupancy_rate: 0,
              pending_gate_passes: 0,
              active_issues: 0
            },
            recent_passes: [],
            weekly_trends: [],
            trend_stats: { peakDay: 'N/A', peakCount: 0, average: 0, trendPercent: '+0%' }
          };
        }

        const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
        const fourteenDaysAgoDate = fourteenDaysAgo.split('T')[0];

        // Direct table queries for tenant accuracy
        const [h, beds, a, p, iss, recentPassesRes, trendPassesRes] = await Promise.all([
          supabase.from('hostels').select('id', { count: 'exact', head: true }).eq('is_active', true).eq('org_id', orgId),
          supabase.from('beds').select('id', { count: 'exact', head: true }).eq('org_id', orgId),
          supabase.from('room_allocations').select('id', { count: 'exact', head: true }).eq('is_active', true).eq('org_id', orgId),
          // Match both PENDING (uppercase) and pending (lowercase)
          supabase.from('gate_passes').select('id', { count: 'exact', head: true }).or('status.eq.PENDING,status.eq.pending').eq('org_id', orgId),
          // Count issues that are NOT completed
          supabase.from('issues').select('id', { count: 'exact', head: true }).not('status', 'in', '(COMPLETED,completed,closed,CLOSED)').eq('org_id', orgId),
          // Top recent gate passes with student, hostel, and room metadata
          supabase
            .from('gate_passes')
            .select('id, token, pass_type, reason, out_date, out_time, expected_return_date, expected_return_time, status, created_at, actual_exit_time, actual_entry_time, student:students(id, student_name, enrollment_no), hostel:hostels(id, name), room:hostel_rooms(id, no, floor)')
            .eq('org_id', orgId)
            .order('created_at', { ascending: false })
            .limit(10),
          // Gate passes in the last 14 days for 7-day movement trend and week-over-week calculation
          supabase
            .from('gate_passes')
            .select('id, out_date, created_at, actual_exit_time, status')
            .eq('org_id', orgId)
            .or(`created_at.gte.${fourteenDaysAgo},out_date.gte.${fourteenDaysAgoDate}`)
        ]);

        const totalCapacity = beds.count || 0;
        const occupied = a.count || 0;

        const stats = {
          total_hostels: h.count || 0,
          total_capacity: totalCapacity,
          occupied_beds: occupied,
          vacant_beds: Math.max(0, totalCapacity - occupied),
          occupancy_rate: totalCapacity > 0 ? Math.round((occupied / totalCapacity) * 100) : 0,
          pending_gate_passes: p.count || 0,
          active_issues: iss.count || 0
        };

        // Format recent gate passes
        const recent_passes = (recentPassesRes.data || []).map((gp: any) => ({
          id: gp.id,
          token: gp.token,
          student_name: gp.student?.student_name || 'Resident Student',
          enrollment_no: gp.student?.enrollment_no || 'N/A',
          hostel_name: gp.hostel?.name || 'Hostel Block',
          room_no: gp.room?.no || 'N/A',
          floor: gp.room?.floor !== undefined ? gp.room?.floor : null,
          pass_type: gp.pass_type || 'DAY_OUT',
          out_date: gp.out_date || (gp.created_at ? gp.created_at.split('T')[0] : 'N/A'),
          out_time: gp.out_time || 'N/A',
          expected_return_date: gp.expected_return_date,
          expected_return_time: gp.expected_return_time,
          status: gp.status?.toLowerCase() || 'pending',
          reason: gp.reason || 'N/A',
          purpose: gp.reason || 'N/A',
          actual_exit_time: gp.actual_exit_time,
          actual_entry_time: gp.actual_entry_time,
          created_at: gp.created_at
        }));

        // Compute 7-day weekly movement trends
        const now = new Date();
        const days7: { day: string; dateStr: string; fullDay: string }[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
          const dateStr = d.toISOString().split('T')[0];
          const day = d.toLocaleDateString('en-US', { weekday: 'short' });
          const fullDay = d.toLocaleDateString('en-US', { weekday: 'long' });
          days7.push({ day, dateStr, fullDay });
        }

        const priorDateStrs = new Set<string>();
        for (let i = 13; i >= 7; i--) {
          const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
          priorDateStrs.add(d.toISOString().split('T')[0]);
        }

        const allTrendPasses = trendPassesRes.data || [];

        const dailyCounts = days7.map(({ dateStr }) => {
          return allTrendPasses.filter((gp: any) => {
            const exitDate = gp.actual_exit_time ? gp.actual_exit_time.split('T')[0] : null;
            const createDate = gp.created_at ? gp.created_at.split('T')[0] : null;
            return exitDate === dateStr || gp.out_date === dateStr || createDate === dateStr;
          }).length;
        });

        const prior7Count = allTrendPasses.filter((gp: any) => {
          const exitDate = gp.actual_exit_time ? gp.actual_exit_time.split('T')[0] : null;
          const createDate = gp.created_at ? gp.created_at.split('T')[0] : null;
          return (exitDate && priorDateStrs.has(exitDate)) || (gp.out_date && priorDateStrs.has(gp.out_date)) || (createDate && priorDateStrs.has(createDate));
        }).length;

        const maxCount = Math.max(...dailyCounts, 0);
        const total7Days = dailyCounts.reduce((sum, c) => sum + c, 0);

        const weekly_trends = days7.map((d, index) => {
          const count = dailyCounts[index];
          const heightPercent = maxCount > 0 && count > 0 
            ? Math.max(15, Math.round((count / maxCount) * 100)) 
            : 8;
          return {
            day: d.day,
            count,
            height: `${heightPercent}%`
          };
        });

        let peakDay = 'N/A';
        let peakCount = 0;
        if (maxCount > 0) {
          const peakIndex = dailyCounts.indexOf(maxCount);
          peakDay = days7[peakIndex].fullDay;
          peakCount = maxCount;
        }

        const average = total7Days > 0 ? +(total7Days / 7).toFixed(1) : 0;

        let trendPercent = '+0%';
        if (prior7Count > 0) {
          const diff = Math.round(((total7Days - prior7Count) / prior7Count) * 100);
          trendPercent = diff >= 0 ? `+${diff}%` : `${diff}%`;
        } else if (total7Days > 0) {
          trendPercent = '+100%';
        }

        const trend_stats = {
          peakDay,
          peakCount,
          average,
          trendPercent
        };

        console.log('[adminService.getDashboardStats] orgId:', orgId, 'stats:', stats, 'recentPasses:', recent_passes.length, 'trends:', weekly_trends);
        return {
          statistics: stats,
          recent_passes,
          weekly_trends,
          trend_stats
        };
      } finally {
        inFlightDashboardStatsPromise = null;
      }
    })();

    return inFlightDashboardStatsPromise;
  },



  /**
   * Fetch all active hostel blocks with occupancy metrics
   */
  async getHostels(passedWardens?: any[], passedCaretakers?: any[]): Promise<Hostel[]> {
    let hostels: any[] = [];
    const orgId = getActiveOrgId();
    try {
      let query = supabase
        .from('hostels')
        .select('id, name, gender, floor_count, address, warden_id, caretaker_id, is_active, rooms:hostel_rooms(id, capacity, is_active)')
        .eq('is_active', true)
        .order('id', { ascending: true });
      
      if (orgId) {
        query = query.eq('org_id', orgId);
      }
      const { data, error } = await query;
      if (!error && data) {
        hostels = data;
      }
    } catch (e) {
      console.warn('Failed to load hostels from supabase:', e);
    }
    const combinedHostels = hostels;
    if (combinedHostels.length === 0) {
      return [];
    }

    const [wardensList, caretakersList, activeAllocsRes] = await Promise.all([
      passedWardens ? Promise.resolve(passedWardens) : adminService.getWardens(),
      passedCaretakers ? Promise.resolve(passedCaretakers) : adminService.getCaretakers(),
      orgId 
        ? supabase.from('room_allocations').select('id, bed:beds(room:hostel_rooms(hostel_id))').eq('is_active', true).eq('org_id', orgId)
        : supabase.from('room_allocations').select('id, bed:beds(room:hostel_rooms(hostel_id))').eq('is_active', true)
    ]);

    const activeAllocs = activeAllocsRes.data || [];

    return combinedHostels.map((h: any) => {
      const totalRooms = (h.rooms || []).filter((r: any) => r.is_active).length;
      const totalCap = (h.rooms || []).filter((r: any) => r.is_active).reduce((sum: number, r: any) => sum + (r.capacity || 0), 0);
      const occ = activeAllocs.filter((a: any) => a.bed?.room?.hostel_id === h.id).length;
      
      const wDetail = h.warden_id ? wardensList.find((w: any) => String(w.id) === String(h.warden_id)) : null;
      const cDetail = h.caretaker_id ? caretakersList.find((c: any) => String(c.id) === String(h.caretaker_id)) : null;

      return {
        ...h,
        total_rooms: totalRooms,
        total_capacity: totalCap,
        occupied_beds: occ,
        warden: h.warden_id || null,
        warden_detail: wDetail || null,
        caretaker: h.caretaker_id || null,
        caretaker_detail: cDetail || null
      };
    });
  },

  /**
   * Alias for getHostels — kept for backward compatibility with components
   * that call adminService.getHostelsList() for filter dropdowns.
   */
  async getHostelsList(): Promise<Hostel[]> {
    return adminService.getHostels();
  },

  async createHostel(payload: { name: string; gender: 'M' | 'F' | 'C'; floor_count: number; address?: string; warden?: any; caretaker?: any }) {
    let createdHostel: any = null;
    const orgId = getActiveOrgId();
    const { data, error } = await supabase
      .from('hostels')
      .insert({
        name: payload.name,
        gender: payload.gender,
        floor_count: payload.floor_count,
        address: payload.address || '',
        warden_id: payload.warden || null,
        caretaker_id: payload.caretaker || null,
        is_active: true,
        ...(orgId ? { org_id: orgId } : {})
      })
      .select()
      .single();
    if (error || !data) {
      throw error || new Error("Failed to create hostel in the database.");
    }
    createdHostel = data;

    // If warden is UUID, try linking in DB
    const isUuid = typeof payload.warden === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.warden);
    if (isUuid) {
      try {
        await supabase.from('warden_hostel_assignments').insert({
          warden_profile_id: payload.warden,
          hostel_id: createdHostel.id,
          ...(orgId ? { org_id: orgId } : {})
        });
      } catch (we) {
        console.warn('Warden assignment insert failed:', we);
      }
    }

    return {
      ...createdHostel,
      warden: payload.warden || null,
      caretaker: payload.caretaker || null
    };
  },

  async updateHostel(id: string | number, payload: Partial<{ name: string; gender: 'M' | 'F' | 'C'; floor_count: number; address?: string; warden?: any; caretaker?: any }>) {
    try {
      const sanitizedWardenId = payload.warden === 'none' || payload.warden === '' ? null : (payload.warden !== undefined ? payload.warden : undefined);
      const sanitizedCaretakerId = payload.caretaker === 'none' || payload.caretaker === '' ? null : (payload.caretaker !== undefined ? payload.caretaker : undefined);

      await supabase.from('hostels').update({
        ...(payload.name ? { name: payload.name } : {}),
        ...(payload.gender ? { gender: payload.gender } : {}),
        ...(payload.floor_count !== undefined ? { floor_count: payload.floor_count } : {}),
        ...(payload.address !== undefined ? { address: payload.address } : {}),
        ...(sanitizedWardenId !== undefined ? { warden_id: sanitizedWardenId } : {}),
        ...(sanitizedCaretakerId !== undefined ? { caretaker_id: sanitizedCaretakerId } : {})
      }).eq('id', id);

      const isUuid = typeof payload.warden === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.warden);
      const orgId = getActiveOrgId();
      if (isUuid) {
        try {
          await supabase.from('warden_hostel_assignments').delete().eq('hostel_id', id);
          await supabase.from('warden_hostel_assignments').insert({
            warden_profile_id: payload.warden,
            hostel_id: id,
            ...(orgId ? { org_id: orgId } : {})
          });
        } catch (we) {
          console.warn('Warden assignment update failed:', we);
        }
      } else if (payload.warden === null || payload.warden === 'none' || payload.warden === '') {
        try {
          await supabase.from('warden_hostel_assignments').delete().eq('hostel_id', id);
        } catch (we) {
          console.warn('Warden assignment clear failed:', we);
        }
      }
    } catch (e) {
      console.warn('Hostel update in Supabase failed:', e);
      throw e;
    }

    return { id, ...payload };
  },

  async deleteHostel(id: string | number) {
    try {
      await supabase.from('hostels').update({ is_active: false }).eq('id', id);
    } catch (e) {
      console.warn('Hostel soft-delete in Supabase failed:', e);
      throw e;
    }
    return { success: true };
  },

  /**
   * Fetch rooms with bed slots and assigned occupants
   */
  async getRooms(hostelId?: string | number): Promise<HostelRoom[]> {
    const orgId = getActiveOrgId();
    let query = supabase
      .from('hostel_rooms')
      .select('*, hostel:hostels(name), beds(*, allocations:room_allocations(*, student:students(*)))')
      .eq('is_active', true)
      .order('no', { ascending: true });

    if (orgId) {
      query = query.eq('org_id', orgId);
    }
    if (hostelId) {
      query = query.eq('hostel_id', hostelId);
    }

    const { data: rooms, error } = await query;
    if (error) throw error;


    return (rooms || []).map((r: any) => {
      const activeOccupants: any[] = [];
      (r.beds || []).forEach((b: any) => {
        (b.allocations || []).forEach((a: any) => {
          if (a.is_active && a.student) {
            activeOccupants.push({
              ...a.student,
              bed_number: b.bed_number,
              allocated_at: a.allocated_at
            });
          }
        });
      });

      const occCount = activeOccupants.length;
      return {
        ...r,
        name: r.name || `Room ${r.no}`,
        hostel: r.hostel_id,
        hostel_name: r.hostel?.name || '',
        room_no: r.no,
        vacant: occCount < r.capacity,
        occupied_count: occCount,
        current_occupancy: occCount,
        occupants: activeOccupants,
        room_type_display: r.room_type === 'S' ? 'Single' : r.room_type === 'D' ? 'Double' : r.room_type === 'T' ? 'Triple' : r.room_type === 'P' ? 'Scholar' : r.room_type === 'B' ? 'Dormitory' : 'Multi-Bed'
      };
    });
  },

  /**
   * Update room configuration, floor, bed capacity, and room type
   */
  async updateRoom(roomId: string | number, payload: Partial<{ no: string; room_no?: string; name?: string; floor: number; capacity: number; room_type: string; hostel: number | string; hostel_id?: number | string }>) {
    const numId = Number(roomId);
    const capacity = payload.capacity !== undefined ? Number(payload.capacity) : undefined;
    const floor = payload.floor !== undefined ? Number(payload.floor) : undefined;
    const roomNo = payload.no !== undefined || payload.room_no !== undefined ? String(payload.no || payload.room_no).trim() : undefined;
    const roomType = payload.room_type;
    const rawHostel = payload.hostel || payload.hostel_id;
    const hostelId = rawHostel !== undefined && !isNaN(Number(rawHostel)) ? Number(rawHostel) : undefined;

    // 1. Try RPC resize_room_capacity if capacity is changing
    if (capacity !== undefined) {
      try {
        await supabase.rpc('resize_room_capacity', {
          p_room_id: numId,
          p_new_capacity: capacity
        });
      } catch (e) {
        console.warn('RPC resize_room_capacity skipped/fallback:', e);
      }
    }

    // 2. Direct update on hostel_rooms
    const updateData: any = {};
    if (capacity !== undefined) updateData.capacity = capacity;
    if (roomNo !== undefined) updateData.no = roomNo;
    if (floor !== undefined) updateData.floor = floor;
    if (roomType !== undefined) updateData.room_type = roomType;
    if (hostelId !== undefined && hostelId > 0) updateData.hostel_id = hostelId;

    let updatedRoom: any = null;
    if (Object.keys(updateData).length > 0) {
      const { data, error } = await supabase
        .from('hostel_rooms')
        .update(updateData)
        .eq('id', numId)
        .select('*, hostel:hostels(name)')
        .maybeSingle();
      if (error) throw error;
      updatedRoom = data;
    }

    // 3. Ensure beds table matches new capacity
    if (capacity !== undefined) {
      try {
        const { data: existingBeds } = await supabase
          .from('beds')
          .select('id, bed_number')
          .eq('room_id', numId)
          .order('bed_number', { ascending: true });

        const currentCount = existingBeds?.length || 0;
        if (capacity > currentCount) {
          const newBeds = [];
          for (let b = currentCount + 1; b <= capacity; b++) {
            newBeds.push({ room_id: numId, bed_number: b });
          }
          if (newBeds.length > 0) {
            await supabase.from('beds').insert(newBeds);
          }
        }
      } catch (be) {
        console.warn('Bed sync warning:', be);
      }
    }

    return updatedRoom ? {
      ...updatedRoom,
      name: payload.name || `Room ${updatedRoom.no || ''}`,
      room_no: updatedRoom.no,
      hostel: updatedRoom.hostel_id,
      hostel_name: updatedRoom.hostel?.name || '',
      room_type_display: updatedRoom.room_type === 'S' ? 'Single' : updatedRoom.room_type === 'D' ? 'Double' : updatedRoom.room_type === 'T' ? 'Triple' : updatedRoom.room_type === 'P' ? 'Scholar' : updatedRoom.room_type === 'B' ? 'Dormitory' : 'Multi-Bed'
    } : { id: numId, ...payload };
  },

  /**
   * Fetch resident students directory
   */
  async getStudents(): Promise<HostelStudent[]> {
    let students: any[] = [];
    const orgId = getActiveOrgId();
    try {
      // 1. Clean query with only required student fields and active allocation hierarchy
      let query = supabase
        .from('students')
        .select(`
          id,
          student_name,
          enrollment_no,
          father_name,
          gender,
          phone,
          email,
          guardian_phone,
          emergency_contact,
          course,
          semester,
          batch,
          hostel_id,
          no_dues,
          status,
          org_id,
          allocations:room_allocations(
            id,
            bed_id,
            is_active,
            allocated_at,
            vacated_at,
            bed:beds(
              id,
              bed_number,
              room:hostel_rooms(
                id,
                no,
                floor,
                hostel:hostels(id, name)
              )
            )
          )
        `)
        .order('student_name', { ascending: true, nullsFirst: false });

      if (orgId) {
        query = query.eq('org_id', orgId);
      }

      const { data, error } = await query;

      if (!error && data && data.length > 0) {
        students = data;
      } else {
        if (error) {
          console.warn('Student query error, attempting resilient fallback:', error.message || error);
        }
        // Fallback: Direct select from students table
        let rawQuery = supabase
          .from('students')
          .select('*')
          .order('student_name', { ascending: true, nullsFirst: false });

        if (orgId) {
          rawQuery = rawQuery.eq('org_id', orgId);
        }

        const { data: rawData, error: rawError } = await rawQuery;

        if (!rawError && rawData) {
          students = rawData;
          // Enrich active allocations if possible
          try {
            let allocQuery = supabase
              .from('room_allocations')
              .select('*, bed:beds(*, room:hostel_rooms(*, hostel:hostels(*)))')
              .eq('is_active', true);
            if (orgId) {
              allocQuery = allocQuery.eq('org_id', orgId);
            }
            const { data: allocData } = await allocQuery;

            if (allocData && allocData.length > 0) {
              students = students.map((st: any) => ({
                ...st,
                allocations: allocData.filter((a: any) => String(a.student_id) === String(st.id))
              }));
            }
          } catch (allocErr) {
            console.warn('Allocations enrichment fallback warning:', allocErr);
          }
        }
      }
    } catch (e) {
      console.warn('Failed to load students from supabase:', e);
      try {
        let simpleQuery = supabase.from('students').select('*');
        if (orgId) simpleQuery = simpleQuery.eq('org_id', orgId);
        const { data: simpleData } = await simpleQuery;
        if (simpleData) students = simpleData;
      } catch (fe) {
        console.warn('Simple fallback failed:', fe);
      }
    }

    const mappedStudents = students.map((s: any) => {
      const activeAlloc = (s.allocations || []).find((a: any) => a.is_active === true);
      const isAllotted = !!activeAlloc;
      const bed = isAllotted ? (Array.isArray(activeAlloc?.bed) ? activeAlloc.bed[0] : activeAlloc?.bed) : null;
      const room = isAllotted ? (Array.isArray(bed?.room) ? bed.room[0] : bed?.room) : null;
      const hostel = isAllotted ? (Array.isArray(room?.hostel) ? room.hostel[0] : room?.hostel) : null;
      const resolvedEmail = s.email || s.profile?.email || '';

      return {
        ...s,
        id: s.id,
        student_name: s.student_name || s.name || 'Resident Student',
        enrollment_no: s.enrollment_no || s.usn || '',
        gender: s.gender || 'M',
        phone: s.phone || '',
        email: resolvedEmail,
        room_allotted: isAllotted,
        hostel_name: isAllotted ? (hostel?.name || '') : '',
        room_no: isAllotted ? (room?.no || '') : '',
        room_number: isAllotted ? (room?.no || '') : '',
        bed_number: isAllotted ? (bed?.bed_number || null) : null,
        floor: isAllotted ? (room?.floor !== undefined ? room.floor : null) : null,
        hostel: isAllotted ? (hostel ? hostel.id : null) : null,
        room_detail: isAllotted ? (room || null) : null
      };
    });

    if (typeof localStorage !== 'undefined') {
      try {
        const cacheKey = orgId ? `hms_cached_students_${orgId}` : 'hms_cached_students';
        localStorage.setItem(cacheKey, JSON.stringify(mappedStudents));
      } catch (_) {}
    }

    return mappedStudents;
  },

  /**
   * Fetch resident students directory structured into allotted, unallotted, and summary counts
   */
  async getStructuredResidents(hostelId?: string | number) {
    let rawStudents: any[] = [];
    const orgId = getActiveOrgId();
    try {
      let query = supabase
        .from('students')
        .select(`
          id,
          student_name,
          enrollment_no,
          father_name,
          gender,
          phone,
          email,
          guardian_phone,
          emergency_contact,
          course,
          semester,
          batch,
          hostel_id,
          no_dues,
          status,
          org_id,
          allocations:room_allocations(
            id,
            bed_id,
            is_active,
            allocated_at,
            vacated_at,
            bed:beds(
              id,
              bed_number,
              room:hostel_rooms(
                id,
                no,
                floor,
                hostel:hostels(id, name)
              )
            )
          )
        `)
        .order('student_name', { ascending: true, nullsFirst: false });

      if (orgId) {
        query = query.eq('org_id', orgId);
      }

      const { data, error } = await query;

      if (!error && data) {
        rawStudents = data;
      } else {
        if (error) console.warn('[adminService.getStructuredResidents] Query warning:', error);
        rawStudents = await this.getStudents();
      }
    } catch (e) {
      console.warn('Failed to load structured residents from Supabase:', e);
      rawStudents = await this.getStudents();
    }


    const allotted: any[] = [];
    const unallotted: any[] = [];
    const all: any[] = [];

    const targetHostelStr = hostelId && hostelId !== 'ALL' && hostelId !== 'all' ? String(hostelId) : null;

    for (const s of rawStudents) {
      const activeAlloc = (s.allocations || []).find((a: any) => a.is_active === true);
      const isAllotted = !!activeAlloc;

      const bed = isAllotted ? (Array.isArray(activeAlloc?.bed) ? activeAlloc.bed[0] : activeAlloc?.bed) : null;
      const room = isAllotted ? (Array.isArray(bed?.room) ? bed.room[0] : bed?.room) : null;
      const hostel = isAllotted ? (Array.isArray(room?.hostel) ? room.hostel[0] : room?.hostel) : null;

      const vacatedAlloc = !isAllotted
        ? (s.allocations || []).find((a: any) => a.vacated_at) || (s.allocations || [])[0]
        : null;

      const formattedItem: any = {
        ...s,
        id: s.id,
        student_name: s.student_name || s.name || 'Resident Student',
        enrollment_no: s.enrollment_no || s.usn || '',
        gender: s.gender || 'M',
        phone: s.phone || '',
        email: s.email || s.profile?.email || null,
        father_name: s.father_name || '',
        guardian_phone: s.guardian_phone || '',
        emergency_contact: s.emergency_contact || '',
        status: s.status || 'ACTIVE',
        room_allotted: isAllotted,
        hostel: isAllotted ? (hostel?.id || s.hostel_id || null) : (s.hostel_id || null),
        hostel_id: isAllotted ? (hostel?.id || s.hostel_id || null) : (s.hostel_id || null),
        hostel_name: isAllotted ? (hostel?.name || '') : '',
        room_id: isAllotted ? (room?.id || null) : null,
        room_no: isAllotted ? (room?.no || '') : '',
        room_number: isAllotted ? (room?.no || '') : '',
        floor: isAllotted ? (room?.floor !== undefined ? room.floor : null) : null,
        bed_id: isAllotted ? (bed?.id || null) : null,
        bed_number: isAllotted ? (bed?.bed_number || null) : null,
        allocated_at: isAllotted ? (activeAlloc?.allocated_at || null) : null,
        unallotted_reason: !isAllotted ? (vacatedAlloc ? 'PREVIOUSLY_VACATED' : 'NEVER_ALLOTTED') : null,
        last_vacated_at: !isAllotted ? (vacatedAlloc?.vacated_at || null) : null,
        room_detail: isAllotted ? (room || null) : null,
        allocations: s.allocations || []
      };

      // Filter by hostelId if specified
      if (targetHostelStr) {
        if (isAllotted && String(formattedItem.hostel_id) !== targetHostelStr) {
          continue;
        }
        if (!isAllotted && formattedItem.hostel_id && String(formattedItem.hostel_id) !== targetHostelStr) {
          continue;
        }
      }

      all.push(formattedItem);
      if (isAllotted) {
        allotted.push(formattedItem);
      } else {
        unallotted.push(formattedItem);
      }
    }

    return {
      summary: {
        total: all.length,
        allotted: allotted.length,
        unallotted: unallotted.length
      },
      allotted,
      unallotted,
      all
    };
  },

  /**
   * Update student details
   */
  async updateStudent(studentId: number | string, payload: {
    student_name?: string;
    enrollment_no?: string;
    email?: string;
    gender?: 'M' | 'F';
    phone?: string;
    father_name?: string;
    guardian_phone?: string;
    emergency_contact?: string;
    course?: string;
    semester?: string;
    batch?: string;
    hostel_id?: number | string | null;
  }) {
    const updateData: any = {};
    if (payload.student_name !== undefined) updateData.student_name = payload.student_name;
    if (payload.enrollment_no !== undefined) updateData.enrollment_no = payload.enrollment_no;
    if (payload.gender !== undefined) updateData.gender = payload.gender;
    if (payload.phone !== undefined) updateData.phone = payload.phone;
    if (payload.father_name !== undefined) updateData.father_name = payload.father_name;
    if (payload.guardian_phone !== undefined) updateData.guardian_phone = payload.guardian_phone;
    if (payload.emergency_contact !== undefined) updateData.emergency_contact = payload.emergency_contact;
    if (payload.email !== undefined) updateData.email = payload.email;
    if (payload.course !== undefined) updateData.course = payload.course;
    if (payload.semester !== undefined) updateData.semester = payload.semester;
    if (payload.batch !== undefined) updateData.batch = payload.batch;
    if (payload.hostel_id !== undefined) updateData.hostel_id = payload.hostel_id;

    let resData: any = null;
    const { data, error } = await supabase
      .from('students')
      .update(updateData)
      .eq('id', studentId)
      .select()
      .maybeSingle();

    if (error) {
      // If error is about email column not existing on students table, omit email and retry
      if (error.message?.includes('email') || error.code === '42703') {
        const { email: _omitted, ...safeUpdate } = updateData;
        const { data: retryData, error: retryErr } = await supabase
          .from('students')
          .update(safeUpdate)
          .eq('id', studentId)
          .select()
          .maybeSingle();
        if (retryErr) throw retryErr;
        resData = retryData;
      } else {
        throw error;
      }
    } else {
      resData = data;
    }

    // Also sync to auth profile if linked
    if (resData?.profile_id) {
      try {
        const profileUpdate: any = {};
        if (payload.email) profileUpdate.email = payload.email;
        if (payload.student_name) profileUpdate.first_name = payload.student_name;
        if (payload.phone) profileUpdate.phone = payload.phone;
        if (Object.keys(profileUpdate).length > 0) {
          await supabase.from('profiles').update(profileUpdate).eq('id', resData.profile_id);
        }
      } catch (pe) {
        console.warn('Student linked profile update warning:', pe);
      }
    }

    return resData || { id: studentId, ...payload };
  },

  /**
   * Create single student record
   */
  async createStudent(payload: {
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
    hostel_id?: number | string | null;
    room_id?: number | string;
    bed_number?: number | string;
  }) {
    let profileId: string | null = null;
    const studentEmail = payload.email || `${payload.enrollment_no.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.hms.edu`;
    const orgId = getActiveOrgId();

    try {
      const { data: edgeData, error: edgeError } = await supabase.functions.invoke('enroll-staff', {
        body: {
          name: payload.student_name,
          email: studentEmail,
          phone: payload.phone || '',
          role: 'STUDENT',
          org_id: orgId
        }
      });
      if (!edgeError && edgeData?.userId) {
        profileId = edgeData.userId;
      }
    } catch (e) {
      console.warn('Student enroll edge function skipped:', e);
    }

    const { data, error } = await supabase
      .from('students')
      .insert({
        student_name: payload.student_name,
        enrollment_no: payload.enrollment_no,
        email: studentEmail,
        gender: payload.gender,
        phone: payload.phone || '',
        father_name: payload.father_name || '',
        guardian_phone: payload.guardian_phone || '',
        emergency_contact: payload.emergency_contact || '',
        ...(payload.course ? { course: payload.course.trim() } : {}),
        ...(payload.semester ? { semester: String(payload.semester).trim() } : {}),
        ...(payload.batch ? { batch: payload.batch.trim() } : {}),
        ...(payload.hostel_id ? { hostel_id: Number(payload.hostel_id) } : {}),
        profile_id: profileId,
        no_dues: true,
        status: 'ACTIVE',
        ...(orgId ? { org_id: orgId } : {})
      })
      .select()
      .single();
    
    if (error || !data) {
      throw error || new Error("Failed to create student in the database.");
    }
    const createdStudent = data;

    // Immediate room allocation if specified
    if (payload.room_id) {
      try {
        let bedId: any = null;
        const bedNum = payload.bed_number ? Number(payload.bed_number) : 1;
        const { data: bedRecord } = await supabase
          .from('beds')
          .select('id')
          .eq('room_id', payload.room_id)
          .eq('bed_number', bedNum)
          .single();
        bedId = bedRecord?.id;

        if (bedId) {
          await supabase.rpc('allocate_student_room', {
            p_student_id: data.id,
            p_bed_id: bedId
          });
        }
      } catch (ae) {
        console.warn('Initial room allocation failed:', ae);
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        const cacheKey = orgId ? `hms_cached_students_${orgId}` : 'hms_cached_students';
        const existingCache: any[] = JSON.parse(localStorage.getItem(cacheKey) || '[]');
        const updatedCache = [
          ...existingCache.filter(e => e.id !== createdStudent.id && e.enrollment_no !== createdStudent.enrollment_no),
          createdStudent
        ];
        localStorage.setItem(cacheKey, JSON.stringify(updatedCache));
      } catch (_) {}
    }

    return createdStudent;
  },

  /**
   * Bulk create student records
   */
  async bulkCreateStudents(students: Array<{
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
    hostel_id?: number | string | null;
  }>, defaultHostelId?: number | string | null) {
    if (!students || students.length === 0) return [];

    const activeOrgId = getActiveOrgId();
    const resolvedDefaultHostelId = defaultHostelId ? Number(defaultHostelId) : null;
    const dbPayload = students.map(s => {
      const email = (s.email || '').trim().toLowerCase() || `${s.enrollment_no.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.hms.edu`;
      const rowHostelId = s.hostel_id ? Number(s.hostel_id) : resolvedDefaultHostelId;
      return {
        student_name: s.student_name.trim(),
        enrollment_no: s.enrollment_no.trim().toUpperCase(),
        email: email,
        gender: s.gender || 'M',
        phone: (s.phone || '').trim(),
        father_name: (s.father_name || '').trim(),
        guardian_phone: (s.guardian_phone || '').trim(),
        emergency_contact: (s.emergency_contact || '').trim(),
        ...(s.course ? { course: s.course.trim() } : {}),
        ...(s.semester ? { semester: String(s.semester).trim() } : {}),
        ...(s.batch ? { batch: s.batch.trim() } : {}),
        ...(rowHostelId ? { hostel_id: rowHostelId } : {}),
        ...(activeOrgId ? { org_id: activeOrgId } : {}),
        no_dues: true,
        status: 'ACTIVE'
      };
    });

    const updateLocalCache = (savedRecords: any[]) => {
      if (typeof localStorage !== 'undefined') {
        try {
          const cacheKey = activeOrgId ? `hms_cached_students_${activeOrgId}` : 'hms_cached_students';
          const existingCache: any[] = JSON.parse(localStorage.getItem(cacheKey) || '[]');
          const recordsToCache = (savedRecords && savedRecords.length > 0) ? savedRecords : dbPayload;
          const updatedCache = [
            ...existingCache.filter(e => !recordsToCache.some(d => d.enrollment_no === e.enrollment_no || (d.email && d.email === e.email))),
            ...recordsToCache
          ];
          localStorage.setItem(cacheKey, JSON.stringify(updatedCache));
        } catch (_) {}
      }
    };

    try {
      // 1. Primary Attempt: Upsert with composite key (org_id, enrollment_no)
      const { data, error } = await supabase
        .from('students')
        .upsert(dbPayload, { onConflict: 'org_id,enrollment_no', ignoreDuplicates: false })
        .select();
      
      if (!error && data) {
        updateLocalCache(data);
        return data;
      }

      // 2. Secondary Attempt: Upsert with enrollment_no
      const { data: data2, error: error2 } = await supabase
        .from('students')
        .upsert(dbPayload, { onConflict: 'enrollment_no', ignoreDuplicates: false })
        .select();
      
      if (!error2 && data2) {
        updateLocalCache(data2);
        return data2;
      }

      // 3. Bulletproof Fallback: Query existing USNs, update existing and insert new records
      console.warn('Upsert fallback triggered, performing smart split update/insert');
      const usns = dbPayload.map(p => p.enrollment_no);
      let existingQuery = supabase
        .from('students')
        .select('id, enrollment_no')
        .in('enrollment_no', usns);
      if (activeOrgId) {
        existingQuery = existingQuery.eq('org_id', activeOrgId);
      }
      const { data: existingRecords } = await existingQuery;
      
      const existingMap = new Map((existingRecords || []).map(r => [r.enrollment_no, r.id]));
      const toInsert: any[] = [];
      const updatePromises: PromiseLike<any>[] = [];

      for (const p of dbPayload) {
        const existingId = existingMap.get(p.enrollment_no);
        if (existingId) {
          updatePromises.push(
            supabase
              .from('students')
              .update({
                student_name: p.student_name,
                email: p.email,
                gender: p.gender,
                phone: p.phone,
                father_name: p.father_name,
                guardian_phone: p.guardian_phone,
                emergency_contact: p.emergency_contact
              })
              .eq('id', existingId)
          );
        } else {
          toInsert.push(p);
        }
      }

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('students').insert(toInsert);
        if (insErr) console.warn('Insert batch warning:', insErr.message);
      }
      if (updatePromises.length > 0) {
        await Promise.all(updatePromises);
      }

      updateLocalCache(dbPayload);
      return dbPayload;
    } catch (e: any) {
      console.warn('Bulk student insertion error:', e);
      updateLocalCache(dbPayload);
      throw e;
    }
  },

  /**
   * Delete a single student record
   */
  async deleteStudent(studentId: number | string) {
    return this.bulkDeleteStudents([studentId]);
  },

  /**
   * Bulk delete student records and clean up associated room allocations/passes
   */
  async bulkDeleteStudents(studentIds: (number | string)[]) {
    if (!studentIds || studentIds.length === 0) return true;

    try {
      // 1. Release active room allocations
      try {
        await supabase
          .from('room_allocations')
          .delete()
          .in('student_id', studentIds);
      } catch (ae) {
        console.warn('Allocations cleanup warning:', ae);
      }

      // 2. Clean up gate passes
      try {
        await supabase
          .from('gate_passes')
          .delete()
          .in('student_id', studentIds);
      } catch (gpe) {
        console.warn('Gate passes cleanup warning:', gpe);
      }

      // 3. Clean up maintenance issues/complaints
      try {
        await supabase
          .from('issues')
          .delete()
          .in('student_id', studentIds);
      } catch (me) {
        console.warn('Issues cleanup warning:', me);
      }

      // 4. Delete students
      const { error } = await supabase
        .from('students')
        .delete()
        .in('id', studentIds);

      if (error) throw error;
      return true;
    } catch (e: any) {
      console.error('Failed to delete student(s):', e);
      throw e;
    }
  },

  /**
   * Staff: Wardens - Backed by Supabase profiles table (role = 'WARDEN')
   */
  async getWardens() {
    if (inFlightWardensPromise) {
      return inFlightWardensPromise;
    }

    inFlightWardensPromise = (async () => {
      try {
        const orgId = getActiveOrgId();
        // Fetch manually added wardens
        let customQuery = supabase
          .from('hostel_wardens')
          .select('id, name, email, phone, designation, experience, is_active, org_id')
          .eq('is_active', true)
          .order('id', { ascending: true });
        if (orgId) customQuery = customQuery.eq('org_id', orgId);
        
        const { data: customWardens } = await customQuery;
        let combined: any[] = customWardens || [];

        // Fetch registered warden profiles
        try {
          let profQuery = supabase
            .from('profiles')
            .select('id, first_name, last_name, email, phone, role, org_id')
            .eq('role', 'WARDEN');
          if (orgId) profQuery = profQuery.eq('org_id', orgId);

          const { data: profileWardens } = await profQuery;
          if (profileWardens && profileWardens.length > 0) {
            const mapped = profileWardens.map((w: any) => {
              const matchedCustom = (customWardens || []).find((cw: any) => 
                (cw.email && w.email && cw.email.toLowerCase() === w.email.toLowerCase()) ||
                cw.id === w.id
              );
              return {
                id: w.id,
                name: `${w.first_name || ''} ${w.last_name || ''}`.trim() || matchedCustom?.name || w.email,
                email: w.email,
                phone: w.phone || matchedCustom?.phone || '',
                designation: matchedCustom?.designation || 'Hostel Warden',
                experience: matchedCustom?.experience !== undefined ? Number(matchedCustom.experience) : 5
              };
            });

            const profileEmails = mapped.map(m => (m.email || '').toLowerCase()).filter(Boolean);
            const nonDuplicateCustom = (customWardens || []).filter((cw: any) => !profileEmails.includes((cw.email || '').toLowerCase()));
            combined = [...mapped, ...nonDuplicateCustom];
          }
        } catch (err) {
          console.warn('Could not fetch WARDEN profiles:', err);
        }
        
        return combined;
      } finally {
        inFlightWardensPromise = null;
      }
    })();

    return inFlightWardensPromise;
  },

  async createWarden(payload: { name: string; email?: string; phone: string; designation?: string; experience?: number }) {
    const orgId = getActiveOrgId();
    if (payload.email) {
      try {
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('enroll-staff', {
          body: { ...payload, role: 'WARDEN', org_id: orgId }
        });
        if (!edgeError && edgeData?.success) {
          return { id: edgeData.userId, name: payload.name, email: payload.email, phone: payload.phone };
        }
        if (edgeData && !edgeData.success) {
          throw new Error(edgeData.error || "Edge function failed during user creation.");
        }
        if (edgeError) console.warn("Edge function failed, falling back to manual insert:", edgeError);
      } catch (e) {
        console.warn("Could not invoke edge function:", e);
      }
    }
    const { data, error } = await supabase
      .from('hostel_wardens')
      .insert({ ...payload, ...(orgId ? { org_id: orgId } : {}) })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async updateWarden(id: string | number, payload: Partial<{ name: string; email?: string; phone: string; designation?: string; experience?: number }>) {
    const isUuid = typeof id === 'string' && id.includes('-');
    let targetEmail = payload.email;

    if (isUuid) {
      const profileUpdate: any = {};
      if (payload.name) {
        const parts = payload.name.trim().split(' ');
        profileUpdate.first_name = parts[0] || '';
        profileUpdate.last_name = parts.slice(1).join(' ') || '';
      }
      if (payload.phone !== undefined) profileUpdate.phone = payload.phone;
      if (payload.email !== undefined) profileUpdate.email = payload.email;

      let profileResult: any = null;
      if (Object.keys(profileUpdate).length > 0) {
        const { data: profData, error: profError } = await supabase
          .from('profiles')
          .update(profileUpdate)
          .eq('id', id)
          .select()
          .maybeSingle();
        if (profError) throw profError;
        profileResult = profData;
        if (profData?.email) targetEmail = profData.email;
      }

      if (!targetEmail) {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', id).maybeSingle();
        if (prof?.email) targetEmail = prof.email;
      }

      if (targetEmail) {
        try {
          const orgId = getActiveOrgId();
          const { data: existingWarden } = await supabase
            .from('hostel_wardens')
            .select('id')
            .ilike('email', targetEmail)
            .maybeSingle();

          if (existingWarden) {
            await supabase.from('hostel_wardens').update({
              ...(payload.name ? { name: payload.name } : {}),
              ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
              ...(payload.designation ? { designation: payload.designation } : {}),
              ...(payload.experience !== undefined ? { experience: Number(payload.experience) } : {})
            }).eq('id', existingWarden.id);
          } else {
            await supabase.from('hostel_wardens').insert({
              name: payload.name || targetEmail,
              email: targetEmail,
              phone: payload.phone || '',
              designation: payload.designation || 'Hostel Warden',
              experience: Number(payload.experience) || 5,
              is_active: true,
              ...(orgId ? { org_id: orgId } : {})
            });
          }
        } catch (we) {
          console.warn('Sync to hostel_wardens failed:', we);
        }
      }

      return { id, ...payload, ...(profileResult || {}), email: targetEmail };
    }

    const { data, error } = await supabase.from('hostel_wardens').update(payload).eq('id', id).select().single();
    if (error) throw error;

    if (data?.email) {
      try {
        const profSync: any = {};
        if (payload.name) {
          const parts = payload.name.trim().split(' ');
          profSync.first_name = parts[0] || '';
          profSync.last_name = parts.slice(1).join(' ') || '';
        }
        if (payload.phone !== undefined) profSync.phone = payload.phone;
        if (Object.keys(profSync).length > 0) {
          await supabase.from('profiles').update(profSync).ilike('email', data.email);
        }
      } catch (pe) {
        console.warn('Profile sync from hostel_wardens update failed:', pe);
      }
    }

    return data;
  },

  async deleteWarden(id: string | number) {
    if (typeof id === 'string' && id.includes('-')) {
      try {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', id).maybeSingle();
        if (prof?.email) {
          await supabase.from('hostel_wardens').update({ is_active: false }).ilike('email', prof.email);
        }
      } catch (e) {
        console.warn('Hostel wardens deactivate error:', e);
      }
      const { error } = await supabase.from('profiles').delete().eq('id', id);
      if (error) throw error;
      return { success: true };
    }
    const { error } = await supabase.from('hostel_wardens').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  },

  /**
   * Staff: Caretakers - Directly backed by Supabase hostel_caretakers table
   */
  async getCaretakers() {
    if (inFlightCaretakersPromise) {
      return inFlightCaretakersPromise;
    }

    inFlightCaretakersPromise = (async () => {
      try {
        const orgId = getActiveOrgId();
        let query = supabase
          .from('hostel_caretakers')
          .select('id, name, email, phone, experience, is_active, org_id')
          .eq('is_active', true)
          .order('id', { ascending: true });
        if (orgId) query = query.eq('org_id', orgId);

        const { data: customCaretakers } = await query;
        let combined: any[] = customCaretakers || [];

        try {
          let profQuery = supabase
            .from('profiles')
            .select('id, first_name, last_name, email, phone, role, org_id')
            .eq('role', 'CARETAKER');
          if (orgId) profQuery = profQuery.eq('org_id', orgId);

          const { data: profileCaretakers } = await profQuery;
          if (profileCaretakers && profileCaretakers.length > 0) {
            const mapped = profileCaretakers.map((c: any) => {
              const matched = (customCaretakers || []).find((cd: any) => 
                (cd.email && c.email && cd.email.toLowerCase() === c.email.toLowerCase()) ||
                cd.id === c.id
              );
              return {
                id: c.id,
                name: `${c.first_name || ''} ${c.last_name || ''}`.trim() || matched?.name || c.email,
                email: c.email,
                phone: c.phone || matched?.phone || '',
                experience: matched?.experience !== undefined ? Number(matched.experience) : 3
              };
            });
            const profileEmails = mapped.map(m => (m.email || '').toLowerCase()).filter(Boolean);
            const nonDup = (customCaretakers || []).filter((cd: any) => !profileEmails.includes((cd.email || '').toLowerCase()));
            combined = [...mapped, ...nonDup];
          }
        } catch (err) {
          console.warn('Could not fetch CARETAKER profiles:', err);
        }
        return combined;
      } finally {
        inFlightCaretakersPromise = null;
      }
    })();

    return inFlightCaretakersPromise;
  },

  async createCaretaker(payload: { name: string; email?: string; phone: string; experience?: number }) {
    const orgId = getActiveOrgId();
    if (payload.email) {
      try {
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('enroll-staff', {
          body: { ...payload, role: 'CARETAKER', org_id: orgId }
        });
        if (!edgeError && edgeData?.success) {
          return { id: edgeData.userId, name: payload.name, email: payload.email, phone: payload.phone };
        }
      } catch (e) {
        console.warn("Could not invoke edge function:", e);
      }
    }
    const { data, error } = await supabase
      .from('hostel_caretakers')
      .insert({ ...payload, ...(orgId ? { org_id: orgId } : {}) })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async updateCaretaker(id: string | number, payload: Partial<{ name: string; email?: string; phone: string; experience?: number }>) {
    const isUuid = typeof id === 'string' && id.includes('-');
    let targetEmail = payload.email;

    if (isUuid) {
      const profileUpdate: any = {};
      if (payload.name) {
        const parts = payload.name.trim().split(' ');
        profileUpdate.first_name = parts[0] || '';
        profileUpdate.last_name = parts.slice(1).join(' ') || '';
      }
      if (payload.phone !== undefined) profileUpdate.phone = payload.phone;
      if (payload.email !== undefined) profileUpdate.email = payload.email;

      let profileResult: any = null;
      if (Object.keys(profileUpdate).length > 0) {
        const { data: profData, error: profError } = await supabase
          .from('profiles')
          .update(profileUpdate)
          .eq('id', id)
          .select()
          .maybeSingle();
        if (profError) throw profError;
        profileResult = profData;
        if (profData?.email) targetEmail = profData.email;
      }

      if (!targetEmail) {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', id).maybeSingle();
        if (prof?.email) targetEmail = prof.email;
      }

      if (targetEmail) {
        try {
          const orgId = getActiveOrgId();
          const { data: existingCaretaker } = await supabase
            .from('hostel_caretakers')
            .select('id')
            .ilike('email', targetEmail)
            .maybeSingle();

          if (existingCaretaker) {
            await supabase.from('hostel_caretakers').update({
              ...(payload.name ? { name: payload.name } : {}),
              ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
              ...(payload.experience !== undefined ? { experience: Number(payload.experience) } : {})
            }).eq('id', existingCaretaker.id);
          } else {
            await supabase.from('hostel_caretakers').insert({
              name: payload.name || targetEmail,
              email: targetEmail,
              phone: payload.phone || '',
              experience: Number(payload.experience) || 3,
              is_active: true,
              ...(orgId ? { org_id: orgId } : {})
            });
          }
        } catch (ce) {
          console.warn('Sync to hostel_caretakers failed:', ce);
        }
      }

      return { id, ...payload, ...(profileResult || {}), email: targetEmail };
    }

    const { data, error } = await supabase.from('hostel_caretakers').update(payload).eq('id', id).select().single();
    if (error) throw error;

    if (data?.email) {
      try {
        const profSync: any = {};
        if (payload.name) {
          const parts = payload.name.trim().split(' ');
          profSync.first_name = parts[0] || '';
          profSync.last_name = parts.slice(1).join(' ') || '';
        }
        if (payload.phone !== undefined) profSync.phone = payload.phone;
        if (Object.keys(profSync).length > 0) {
          await supabase.from('profiles').update(profSync).ilike('email', data.email);
        }
      } catch (pe) {
        console.warn('Profile sync from hostel_caretakers update failed:', pe);
      }
    }

    return data;
  },

  async deleteCaretaker(id: string | number) {
    if (typeof id === 'string' && id.includes('-')) {
      try {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', id).maybeSingle();
        if (prof?.email) {
          await supabase.from('hostel_caretakers').update({ is_active: false }).ilike('email', prof.email);
        }
      } catch (e) {
        console.warn('Hostel caretakers deactivate error:', e);
      }
      const { error } = await supabase.from('profiles').delete().eq('id', id);
      if (error) throw error;
      return { success: true };
    }
    const { error } = await supabase.from('hostel_caretakers').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  },

  /**
   * Staff: Security
   */
  async getSecurityStaff() {
    if (inFlightSecurityStaffPromise) {
      return inFlightSecurityStaffPromise;
    }

    inFlightSecurityStaffPromise = (async () => {
      try {
        const orgId = getActiveOrgId();
        // Fetch manually added security staff
        let query = supabase
          .from('security_staff')
          .select('id, name, email, phone, designation, experience, is_active, org_id')
          .eq('is_active', true)
          .order('id', { ascending: true });
        if (orgId) query = query.eq('org_id', orgId);
        
        const { data: customSecurity } = await query;
        let combined: any[] = customSecurity || [];

        // Fetch registered security profiles
        try {
          let profQuery = supabase.from('profiles').select('*').eq('role', 'SECURITY');
          if (orgId) profQuery = profQuery.eq('org_id', orgId);

          const { data: profileSecurity } = await profQuery;
          if (profileSecurity && profileSecurity.length > 0) {
            const mapped = profileSecurity.map((w: any) => {
              const matched = (customSecurity || []).find((cs: any) => 
                (cs.email && w.email && cs.email.toLowerCase() === w.email.toLowerCase()) ||
                cs.id === w.id
              );
              return {
                id: w.id,
                name: `${w.first_name || ''} ${w.last_name || ''}`.trim() || matched?.name || w.email,
                email: w.email,
                phone: w.phone || matched?.phone || '',
                designation: matched?.designation || 'Security Guard',
                experience: matched?.experience !== undefined ? Number(matched?.experience) : 5
              };
            });
            const profileEmails = mapped.map(m => (m.email || '').toLowerCase()).filter(Boolean);
            const nonDuplicateCustom = (customSecurity || []).filter((cs: any) => !profileEmails.includes((cs.email || '').toLowerCase()));
            combined = [...mapped, ...nonDuplicateCustom];
          }
        } catch (err) {
          console.warn('Could not fetch SECURITY profiles:', err);
        }

        return combined;
      } finally {
        inFlightSecurityStaffPromise = null;
      }
    })();

    return inFlightSecurityStaffPromise;
  },

  async createSecurityStaff(payload: { name: string; email?: string; phone: string; designation?: string; experience?: number }) {
    const orgId = getActiveOrgId();
    if (payload.email) {
      try {
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('enroll-staff', {
          body: { ...payload, role: 'SECURITY', org_id: orgId }
        });
        if (!edgeError && edgeData?.success) {
          return { id: edgeData.userId, name: payload.name, email: payload.email, phone: payload.phone };
        }
      } catch (e) {
        console.warn("Could not invoke edge function:", e);
      }
    }
    const { data, error } = await supabase
      .from('security_staff')
      .insert({ ...payload, ...(orgId ? { org_id: orgId } : {}) })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async updateSecurityStaff(id: string | number, payload: Partial<{ name: string; email?: string; phone: string; designation?: string; experience?: number }>) {
    const isUuid = typeof id === 'string' && id.includes('-');
    let targetEmail = payload.email;

    if (isUuid) {
      const profileUpdate: any = {};
      if (payload.name) {
        const parts = payload.name.trim().split(' ');
        profileUpdate.first_name = parts[0] || '';
        profileUpdate.last_name = parts.slice(1).join(' ') || '';
      }
      if (payload.phone !== undefined) profileUpdate.phone = payload.phone;
      if (payload.email !== undefined) profileUpdate.email = payload.email;

      let profileResult: any = null;
      if (Object.keys(profileUpdate).length > 0) {
        const { data: profData, error: profError } = await supabase
          .from('profiles')
          .update(profileUpdate)
          .eq('id', id)
          .select()
          .maybeSingle();
        if (profError) throw profError;
        profileResult = profData;
        if (profData?.email) targetEmail = profData.email;
      }

      if (!targetEmail) {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', id).maybeSingle();
        if (prof?.email) targetEmail = prof.email;
      }

      if (targetEmail) {
        try {
          const { data: existingSecurity } = await supabase
            .from('security_staff')
            .select('id')
            .ilike('email', targetEmail)
            .maybeSingle();

          if (existingSecurity) {
            await supabase.from('security_staff').update({
              ...(payload.name ? { name: payload.name } : {}),
              ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
              ...(payload.designation ? { designation: payload.designation } : {}),
              ...(payload.experience !== undefined ? { experience: Number(payload.experience) } : {})
            }).eq('id', existingSecurity.id);
          } else {
            await supabase.from('security_staff').insert({
              name: payload.name || targetEmail,
              email: targetEmail,
              phone: payload.phone || '',
              designation: payload.designation || 'Security Guard',
              experience: Number(payload.experience) || 5,
              is_active: true
            });
          }
        } catch (se) {
          console.warn('Sync to security_staff failed:', se);
        }
      }

      return { id, ...payload, ...(profileResult || {}), email: targetEmail };
    }

    const { data, error } = await supabase.from('security_staff').update(payload).eq('id', id).select().single();
    if (error) throw error;

    if (data?.email) {
      try {
        const profSync: any = {};
        if (payload.name) {
          const parts = payload.name.trim().split(' ');
          profSync.first_name = parts[0] || '';
          profSync.last_name = parts.slice(1).join(' ') || '';
        }
        if (payload.phone !== undefined) profSync.phone = payload.phone;
        if (Object.keys(profSync).length > 0) {
          await supabase.from('profiles').update(profSync).ilike('email', data.email);
        }
      } catch (pe) {
        console.warn('Profile sync from security_staff update failed:', pe);
      }
    }

    return data;
  },

  async deleteSecurityStaff(id: string | number) {
    if (typeof id === 'string' && id.includes('-')) {
      try {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', id).maybeSingle();
        if (prof?.email) {
          await supabase.from('security_staff').update({ is_active: false }).ilike('email', prof.email);
        }
      } catch (e) {
        console.warn('Security staff deactivate error:', e);
      }
      const { error } = await supabase.from('profiles').delete().eq('id', id);
      if (error) throw error;
      return { success: true };
    }
    const { error } = await supabase.from('security_staff').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  },

  // =========================================================================
  // USER MANAGEMENT (Stalight-style Org User Directory)
  // =========================================================================

  async getUsers() {
    const orgId = getActiveOrgId();
    let profileQuery = supabase
      .from('profiles')
      .select('id, email, role, first_name, last_name, phone, is_active, org_id, created_at, updated_at')
      .order('first_name', { ascending: true });

    let studentQuery = supabase
      .from('students')
      .select('profile_id, email, enrollment_no, phone, course, semester, batch');

    if (orgId) {
      profileQuery = profileQuery.eq('org_id', orgId);
      studentQuery = studentQuery.eq('org_id', orgId);
    }

    const [{ data, error }, { data: studentRows }] = await Promise.all([profileQuery, studentQuery]);
    if (error) throw error;

    const studentsList = studentRows || [];
    return (data || []).map((u: any) => {
      if (u.role !== 'STUDENT') return u;
      const emailLower = (u.email || '').trim().toLowerCase();
      const emailPrefix = emailLower.includes('@') ? emailLower.split('@')[0] : '';
      const matched = studentsList.find(
        (s: any) =>
          (s.profile_id && s.profile_id === u.id) ||
          (s.email && s.email.trim().toLowerCase() === emailLower) ||
          (emailPrefix && s.enrollment_no && s.enrollment_no.trim().toLowerCase() === emailPrefix) ||
          (u.phone && s.phone && s.phone.trim() === u.phone.trim())
      );
      if (!matched) return u;
      return {
        ...u,
        course: matched.course || '',
        semester: matched.semester || '',
        batch: matched.batch || '',
        enrollment_no: matched.enrollment_no || '',
      };
    });
  },

  async enrollUser(payload: {
    first_name: string;
    last_name?: string;
    email: string;
    phone?: string;
    role: 'ADMIN' | 'WARDEN' | 'SECURITY' | 'STUDENT';
  }) {
    const fullName = `${payload.first_name.trim()} ${(payload.last_name || '').trim()}`.trim();
    const { data, error } = await supabase.functions.invoke('enroll-staff', {
      body: {
        name: fullName,
        email: payload.email.trim().toLowerCase(),
        phone: (payload.phone || '').trim(),
        role: payload.role.toUpperCase(),
      },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
  },

  async updateUserProfile(
    userId: string,
    payload: {
      first_name?: string;
      last_name?: string;
      phone?: string;
      role?: 'ADMIN' | 'WARDEN' | 'SECURITY' | 'STUDENT';
      is_active?: boolean;
    }
  ) {
    const orgId = getActiveOrgId();
    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (payload.first_name !== undefined) updateData.first_name = payload.first_name.trim();
    if (payload.last_name !== undefined) updateData.last_name = payload.last_name.trim();
    if (payload.phone !== undefined) updateData.phone = payload.phone.trim();
    if (payload.role !== undefined) updateData.role = payload.role.toUpperCase();
    if (payload.is_active !== undefined) updateData.is_active = payload.is_active;

    let query = supabase.from('profiles').update(updateData).eq('id', userId);
    if (orgId) query = query.eq('org_id', orgId);

    const { data, error } = await query.select().maybeSingle();
    if (error) throw error;

    // Sync active status to linked role tables when is_active changes
    if (payload.is_active !== undefined && data) {
      const nextStatus = payload.is_active ? 'ACTIVE' : 'SUSPENDED';
      const emailLower = (data.email || '').trim().toLowerCase();
      try {
        if (data.role === 'STUDENT') {
          let stUpdate = supabase
            .from('students')
            .update({ status: nextStatus })
            .or(`profile_id.eq.${userId}${emailLower ? `,email.ilike.${emailLower}` : ''}`);
          if (orgId) stUpdate = stUpdate.eq('org_id', orgId);
          await stUpdate;
        } else if (data.role === 'WARDEN' && emailLower) {
          let wUpdate = supabase
            .from('hostel_wardens')
            .update({ is_active: payload.is_active })
            .ilike('email', emailLower);
          if (orgId) wUpdate = wUpdate.eq('org_id', orgId);
          await wUpdate;
        } else if (data.role === 'SECURITY' && emailLower) {
          let sUpdate = supabase
            .from('security_staff')
            .update({ is_active: payload.is_active })
            .ilike('email', emailLower);
          if (orgId) sUpdate = sUpdate.eq('org_id', orgId);
          await sUpdate;
        }
      } catch (syncErr) {
        console.warn('Role table active status sync warning:', syncErr);
      }
    }

    return data;
  },

  async bulkUserAction(userIds: string[], action: 'activate' | 'deactivate' | 'delete') {
    if (!userIds || userIds.length === 0) return { success: true, count: 0 };
    const orgId = getActiveOrgId();

    if (action === 'delete') {
      let query = supabase.from('profiles').delete().in('id', userIds);
      if (orgId) query = query.eq('org_id', orgId);
      const { error } = await query;
      if (error) throw error;
      return { success: true, count: userIds.length };
    }

    const isActive = action === 'activate';
    let query = supabase
      .from('profiles')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .in('id', userIds);
    if (orgId) query = query.eq('org_id', orgId);
    const { error } = await query;
    if (error) throw error;
    return { success: true, count: userIds.length };
  },

  async sendUserPasswordReset(email: string) {
    const { data, error } = await supabase.functions.invoke('reset-password', {
      body: { action: 'request_otp', email: email.trim().toLowerCase() },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
  },

  async getStudentRecordForProfile(profileId: string, email: string, phone?: string) {
    const orgId = getActiveOrgId();
    const selectClause =
      '*, allocations:room_allocations(id, is_active, bed:beds(id, bed_number, room:hostel_rooms(id, no, floor, hostel:hostels(id, name))))';

    const cleanEmail = (email || '').trim();
    const emailPrefix = cleanEmail.includes('@') ? cleanEmail.split('@')[0].trim() : '';
    const cleanPhone = (phone || '').trim();

    const orFilters = [`profile_id.eq.${profileId}`];
    if (cleanEmail) orFilters.push(`email.ilike.${cleanEmail}`);
    if (emailPrefix) orFilters.push(`enrollment_no.ilike.${emailPrefix}`);
    if (cleanPhone) orFilters.push(`phone.eq.${cleanPhone}`);

    let query = supabase
      .from('students')
      .select(selectClause)
      .or(orFilters.join(','));
    if (orgId) query = query.eq('org_id', orgId);

    const { data, error } = await query.limit(1).maybeSingle();
    if (error) {
      console.warn('getStudentRecordForProfile warning:', error.message);
      return null;
    }
    if (!data) return null;

    const activeAlloc = (data.allocations || []).find((a: any) => a.is_active === true);
    const bed = activeAlloc ? (Array.isArray(activeAlloc.bed) ? activeAlloc.bed[0] : activeAlloc.bed) : null;
    const room = bed ? (Array.isArray(bed.room) ? bed.room[0] : bed.room) : null;
    const hostel = room ? (Array.isArray(room.hostel) ? room.hostel[0] : room.hostel) : null;

    return {
      ...data,
      room_allotted: !!activeAlloc,
      hostel_name: hostel?.name || '',
      room_no: room?.no || '',
      bed_number: bed?.bed_number || null,
    };
  },

  async getRoleDetailsForProfile(user: { id: string; email: string; role: string; org_id?: string }) {
    const orgId = user.org_id || getActiveOrgId();
    const emailLower = (user.email || '').trim().toLowerCase();

    if (user.role === 'WARDEN') {
      let wQuery = supabase.from('hostel_wardens').select('*').ilike('email', emailLower);
      if (orgId) wQuery = wQuery.eq('org_id', orgId);
      const { data: warden } = await wQuery.limit(1).maybeSingle();

      let assignedHostels: string[] = [];
      if (warden?.id) {
        const { data: directHostels } = await supabase
          .from('hostels')
          .select('name')
          .eq('warden_id', warden.id);
        const { data: mapped } = await supabase
          .from('warden_hostel_assignments')
          .select('hostel:hostels(name)')
          .eq('warden_id', warden.id);
        const names = [
          ...(directHostels || []).map((h: any) => h.name),
          ...(mapped || []).map((m: any) => (Array.isArray(m.hostel) ? m.hostel[0]?.name : m.hostel?.name)),
        ].filter(Boolean);
        assignedHostels = Array.from(new Set(names));
      }
      return { type: 'WARDEN' as const, warden, assignedHostels };
    }

    if (user.role === 'SECURITY') {
      let sQuery = supabase.from('security_staff').select('*').ilike('email', emailLower);
      if (orgId) sQuery = sQuery.eq('org_id', orgId);
      const { data: security } = await sQuery.limit(1).maybeSingle();
      return { type: 'SECURITY' as const, security };
    }

    if (user.role === 'ADMIN') {
      let org: any = null;
      if (orgId) {
        const { data } = await supabase
          .from('organizations')
          .select('id, name, code, address')
          .eq('id', orgId)
          .maybeSingle();
        org = data;
      }
      return { type: 'ADMIN' as const, organization: org };
    }

    return null;
  }
};
