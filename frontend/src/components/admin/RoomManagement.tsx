import React, { useEffect, useState } from 'react';
import { BedDouble, Plus, X, Layers, Building2, Pencil, Trash2 } from 'lucide-react';
import type { HostelRoom, Hostel } from '../../types';
import { apiClient } from '../../api/apiClient';
import { useNotification } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import { wardenService } from '../../services/wardenService';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

export const RoomManagement: React.FC = () => {
  const { user } = useAuth();
  const { showSuccess, showError, showWarning, confirm } = useNotification();
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [loadingHostels, setLoadingHostels] = useState(true);
  const [selectedHostelId, setSelectedHostelId] = useState<string>('');
  const [rooms, setRooms] = useState<HostelRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [selectedFloor, setSelectedFloor] = useState<string>('');
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showSingleRoomModal, setShowSingleRoomModal] = useState(false);
  const [showEditRoomModal, setShowEditRoomModal] = useState(false);
  const [showOccupantsDrawer, setShowOccupantsDrawer] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<HostelRoom | null>(null);
  const [editingRoom, setEditingRoom] = useState<HostelRoom | null>(null);

  // Single Room Form State (Add / Create)
  const [singleHostelId, setSingleHostelId] = useState<string>('');
  const [singleFloor, setSingleFloor] = useState<string>('0');
  const [singleRoomNo, setSingleRoomNo] = useState<string>('');
  const [singleRoomName, setSingleRoomName] = useState<string>('');
  const [singleRoomType, setSingleRoomType] = useState<string>('S');
  const [singleCapacity, setSingleCapacity] = useState<number>(1);
  const [isSubmittingSingle, setIsSubmittingSingle] = useState<boolean>(false);

  // Edit Room Form State
  const [editHostelId, setEditHostelId] = useState<string>('');
  const [editFloor, setEditFloor] = useState<string>('0');
  const [editRoomNo, setEditRoomNo] = useState<string>('');
  const [editRoomName, setEditRoomName] = useState<string>('');
  const [editRoomType, setEditRoomType] = useState<string>('S');
  const [editCapacity, setEditCapacity] = useState<number>(1);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState<boolean>(false);

  // Bulk room generator state
  const [bulkHostelId, setBulkHostelId] = useState<string>('');
  const [bulkFloor, setBulkFloor] = useState(1);
  const [bulkCount, setBulkCount] = useState(10);
  const [bulkCapacity, setBulkCapacity] = useState(2);
  const [bulkRoomType, setBulkRoomType] = useState('D');

  useEffect(() => {
    fetchHostels();
  }, []);

  useEffect(() => {
    if (selectedHostelId) {
      fetchRooms(selectedHostelId);
      setSelectedFloor(''); // Reset floor selection on block change
    } else {
      setRooms([]);
      setSelectedFloor('');
    }
  }, [selectedHostelId]);

  const fetchHostels = async () => {
    setLoadingHostels(true);
    try {
      let list: Hostel[] = [];
      if (user?.role === 'WARDEN') {
        list = await wardenService.getAssignedHostels(user?.id);
      } else {
        const res = await apiClient.get<Hostel[]>('/hms/hostels/');
        list = res.data || [];
      }
      setHostels(list);
    } catch (err) {
      console.error('Failed to load hostels', err);
    } finally {
      setLoadingHostels(false);
    }
  };

  const fetchRooms = async (hostelId: string) => {
    setLoadingRooms(true);
    try {
      const res = await apiClient.get<HostelRoom[]>(`/hms/rooms/?hostel=${hostelId}`);
      setRooms(res.data);
    } catch (err) {
      console.error('Failed to load rooms', err);
    } finally {
      setLoadingRooms(false);
    }
  };

  const generateNextRoomNumber = (floorStr: string, targetHostelId: string) => {
    const floorNum = Number(floorStr);
    const existingRoomsOnFloor = rooms.filter(
      (r) => String(r.hostel || selectedHostelId) === String(targetHostelId) && Number(r.floor) === floorNum
    );

    if (floorNum === 0) {
      // Ground floor format: G01, G02, G03...
      const gNumbers = existingRoomsOnFloor
        .map((r) => {
          const match = (r.no || r.room_no || '').match(/G?0*(\d+)/i);
          return match ? parseInt(match[1], 10) : 0;
        })
        .filter((n) => !isNaN(n) && n > 0);
      const nextSeq = gNumbers.length > 0 ? Math.max(...gNumbers) + 1 : 1;
      return `G${String(nextSeq).padStart(2, '0')}`;
    } else {
      // Standard floor format: 101, 102 (Floor 1), 201, 202 (Floor 2), etc.
      const baseNum = floorNum * 100;
      const numList = existingRoomsOnFloor
        .map((r) => {
          const val = parseInt(r.no || r.room_no || '0', 10);
          return isNaN(val) ? 0 : val;
        })
        .filter((n) => n >= baseNum && n < baseNum + 100);

      const nextSeq = numList.length > 0 ? Math.max(...numList) + 1 : baseNum + 1;
      return String(nextSeq);
    }
  };

  const handleSingleHostelChange = (hostelVal: string) => {
    setSingleHostelId(hostelVal);
    const suggestedNo = generateNextRoomNumber(singleFloor, hostelVal);
    setSingleRoomNo(suggestedNo);
    setSingleRoomName(suggestedNo ? `Room ${suggestedNo}` : '');
  };

  const handleSingleFloorChange = (floorVal: string) => {
    setSingleFloor(floorVal);
    const suggestedNo = generateNextRoomNumber(floorVal, singleHostelId || selectedHostelId);
    setSingleRoomNo(suggestedNo);
    setSingleRoomName(suggestedNo ? `Room ${suggestedNo}` : '');
  };

  const handleOpenAddSingleRoom = () => {
    if (hostels.length === 0) {
      showWarning('No hostel blocks found. Please create a hostel block in Hostel Management first.');
      return;
    }
    const targetHostel = selectedHostelId || '';
    setSingleHostelId(targetHostel);
    const defaultFloor = selectedFloor && selectedFloor !== 'all' && selectedFloor !== 'ALL' ? selectedFloor : '';
    setSingleFloor(defaultFloor);
    const initialNo = targetHostel && defaultFloor !== '' ? generateNextRoomNumber(defaultFloor, targetHostel) : '';
    setSingleRoomNo(initialNo);
    setSingleRoomName(initialNo ? `Room ${initialNo}` : '');
    setSingleRoomType('S');
    setSingleCapacity(1);
    setShowSingleRoomModal(true);
  };

  const handleSingleRoomTypeChange = (type: string) => {
    setSingleRoomType(type);
    if (type === 'S') setSingleCapacity(1);
    else if (type === 'D') setSingleCapacity(2);
    else if (type === 'T') setSingleCapacity(3);
    else if (type === 'P') setSingleCapacity(4);
  };

  const handleCreateSingleRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleHostelId) {
      showWarning('Please select a hostel block');
      return;
    }
    if (singleFloor === '') {
      showWarning('Please select a floor');
      return;
    }
    if (!singleRoomNo.trim()) {
      showWarning('Please enter a room number');
      return;
    }

    setIsSubmittingSingle(true);
    try {
      await apiClient.post('/hms/rooms/', {
        hostel: Number(singleHostelId),
        no: singleRoomNo.trim(),
        name: singleRoomName.trim() || `Room ${singleRoomNo.trim()}`,
        floor: Number(singleFloor),
        capacity: Number(singleCapacity),
        room_type: singleRoomType,
        vacant: true,
      });

      showSuccess(`Room ${singleRoomNo.trim()} created successfully.`);
      setShowSingleRoomModal(false);
      if (selectedHostelId !== singleHostelId) {
        setSelectedHostelId(singleHostelId);
        setSelectedFloor(singleFloor);
      } else {
        fetchRooms(singleHostelId);
      }
    } catch (err: any) {
      console.error('Failed to create room:', err);
      showError('Failed to create room: ' + (err.response?.data?.detail || err.response?.data?.no?.[0] || err.message));
    } finally {
      setIsSubmittingSingle(false);
    }
  };

  const handleOpenEditRoom = (e: React.MouseEvent, room: HostelRoom) => {
    e.stopPropagation(); // prevent opening occupants drawer
    setShowOccupantsDrawer(false); // dismiss occupants view so edit modal is clean
    setEditingRoom(room);
    const rNo = room.no || room.room_no || '';
    setEditHostelId(String(room.hostel || room.hostel_id || selectedHostelId));
    setEditFloor(String(room.floor));
    setEditRoomNo(rNo);
    setEditRoomName(room.name || (rNo ? `Room ${rNo}` : ''));
    setEditRoomType(room.room_type || 'S');
    setEditCapacity(room.capacity || 1);
    setShowEditRoomModal(true);
  };

  const handleEditRoomTypeChange = (type: string) => {
    setEditRoomType(type);
    if (type === 'S') setEditCapacity(1);
    else if (type === 'D') setEditCapacity(2);
    else if (type === 'T') setEditCapacity(3);
    else if (type === 'P') setEditCapacity(4);
  };

  const handleUpdateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom || !editRoomNo.trim() || !editHostelId) return;

    setIsSubmittingEdit(true);
    try {
      await apiClient.patch(`/hms/rooms/${editingRoom.id}/`, {
        hostel: Number(editHostelId),
        no: editRoomNo.trim(),
        name: editRoomName.trim() || `Room ${editRoomNo.trim()}`,
        floor: Number(editFloor),
        capacity: Number(editCapacity),
        room_type: editRoomType,
      });

      showSuccess(`Room ${editRoomNo.trim()} updated successfully.`);
      setShowEditRoomModal(false);
      setEditingRoom(null);

      // If hostel block or floor changed, sync selected state
      if (selectedHostelId !== editHostelId) {
        setSelectedHostelId(editHostelId);
        setSelectedFloor(editFloor);
      } else {
        if (selectedFloor !== 'ALL' && selectedFloor !== editFloor) {
          setSelectedFloor(editFloor);
        }
        await fetchRooms(editHostelId);
      }
    } catch (err: any) {
      console.error('Failed to update room:', err);
      showError('Failed to update room: ' + (err.response?.data?.detail || err.message));
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleDeleteRoom = async (e: React.MouseEvent, roomId: number, roomNo: string) => {
    e.stopPropagation();
    const isConfirmed = await confirm({
      title: 'Delete Room',
      message: `Are you sure you want to delete Room ${roomNo}? This will decommission the room and all its physical bed slots.`,
      confirmText: 'Delete Room',
      isDestructive: true
    });
    if (!isConfirmed) return;

    try {
      await apiClient.delete(`/hms/rooms/${roomId}/`);
      showSuccess(`Room ${roomNo} deleted successfully.`);
      fetchRooms(selectedHostelId);
    } catch (err: any) {
      console.error('Failed to delete room:', err);
      showError('Failed to delete room: ' + (err.response?.data?.detail || err.message));
    }
  };

  const handleOpenBulkModal = () => {
    if (hostels.length === 0) {
      showWarning('No hostel blocks found. Please create a hostel block in Hostel Management first.');
      return;
    }
    setBulkHostelId(selectedHostelId || (hostels.length > 0 ? String(hostels[0].id) : ''));
    setBulkFloor(selectedFloor && selectedFloor !== 'ALL' && selectedFloor !== 'all' ? Number(selectedFloor) : 1);
    setBulkCount(10);
    setBulkRoomType('D');
    setBulkCapacity(2);
    setShowBulkModal(true);
  };

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetHostel = bulkHostelId || selectedHostelId;
    if (!targetHostel) {
      showWarning('Please select a hostel block for bulk room generation.');
      return;
    }
    if (!bulkRoomType) {
      showWarning('Please select a room type.');
      return;
    }
    try {
      await apiClient.post('/hms/rooms/bulk_create_rooms/', {
        hostel_id: Number(targetHostel),
        floor: Number(bulkFloor),
        room_count: Number(bulkCount),
        capacity: Number(bulkCapacity),
        room_type: bulkRoomType,
      });
      showSuccess(`Successfully generated ${bulkCount} rooms on Floor ${bulkFloor}.`);
      setShowBulkModal(false);
      if (selectedHostelId !== targetHostel) {
        setSelectedHostelId(targetHostel);
        setSelectedFloor(String(bulkFloor));
      } else {
        fetchRooms(targetHostel);
      }
    } catch (err: any) {
      showError(err.response?.data?.detail || 'Failed to generate rooms');
    }
  };

  const handleViewRoom = (room: HostelRoom) => {
    setSelectedRoom(room);
    setShowOccupantsDrawer(true);
  };

  const currentSelectedHostel = hostels.find((h) => String(h.id) === String(selectedHostelId));
  const configuredMaxFloor = Number(currentSelectedHostel?.floor_count ?? 3);

  // Combine configured hostel floors (Ground 0 .. floor_count) with any existing legacy room floors
  const existingRoomFloors = Array.from(new Set(rooms.map((r) => Number(r.floor)))).filter((f) => !isNaN(f));
  const configuredFloors = Array.from({ length: Math.max(1, configuredMaxFloor) + 1 }, (_, i) => i);
  const allFloorNumbers = Array.from(new Set([...configuredFloors, ...existingRoomFloors])).sort((a, b) => a - b);

  const floors = allFloorNumbers.map((f) => ({
    value: f,
    label: f === 0 ? 'Ground Floor' : `Floor ${f}`,
    isExtra: f > configuredMaxFloor,
  }));

  const filteredRooms = rooms.filter((r) => {
    if (!selectedFloor || selectedFloor === 'ALL') return true;
    return String(r.floor) === String(selectedFloor);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Room Matrix & Bed Allocation</h1>
          <p className="text-sm text-slate-500 mt-0.5">Visualize room occupancy, bed slots, and residential allocations per floor</p>
        </div>
        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <button
            onClick={handleOpenAddSingleRoom}
            className="flex-1 sm:flex-initial px-5 py-2.5 rounded-full bg-[#0B1437] text-white text-xs sm:text-sm font-semibold hover:bg-[#111f54] transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Room</span>
          </button>
          <button
            onClick={handleOpenBulkModal}
            className="flex-1 sm:flex-initial px-5 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Layers className="w-4 h-4 text-slate-500" />
            <span>Bulk Generate</span>
          </button>
        </div>
      </div>

      <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 flex-1">
          {/* Block Selector Dropdown */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 flex-1 max-w-md">
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Select Block:</span>
            <div className="flex-1 min-w-[200px]">
              <Select value={selectedHostelId} onValueChange={setSelectedHostelId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="-- Select Hostel Block --" />
                </SelectTrigger>
                <SelectContent>
                  {hostels.map((h) => (
                    <SelectItem key={h.id} value={String(h.id)}>{h.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Floor Selector Dropdown */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 sm:w-64">
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Floor:</span>
            <div className="flex-1">
              <Select
                value={selectedFloor}
                onValueChange={(val) => setSelectedFloor(val)}
                disabled={!selectedHostelId}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="-- Select Floor --" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Floors</SelectItem>
                  {floors.map((f) => (
                    <SelectItem key={f.value} value={String(f.value)}>
                      {f.label}{f.isExtra ? ' (Existing Rooms)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          {selectedHostelId && selectedFloor && (
            <span className="px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-700">
              {filteredRooms.length} {filteredRooms.length === 1 ? 'Room' : 'Rooms'} Shown
            </span>
          )}
        </div>
      </div>

      {loadingHostels ? (
        <div className="bg-white p-14 rounded-3xl border border-slate-200/80 shadow-sm text-center text-slate-400 text-xs">
          Loading hostel blocks...
        </div>
      ) : hostels.length === 0 ? (
        <div className="bg-white p-14 rounded-3xl border border-slate-200/80 shadow-sm text-center space-y-4 animate-in fade-in">
          <div className="w-16 h-16 rounded-3xl bg-blue-100 text-teal-950 flex items-center justify-center mx-auto shadow-inner">
            <Building2 className="w-8 h-8 text-[#0B1437]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {user?.role === 'WARDEN' ? 'No Hostels Assigned' : 'No Hostels Created Yet'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              {user?.role === 'WARDEN'
                ? 'You are not currently assigned to any hostel block. Please contact the administrator.'
                : 'No hostel blocks found for your organization. Please create a hostel block in Hostel Management before configuring rooms.'}
            </p>
          </div>
        </div>
      ) : !selectedHostelId ? (
        <div className="bg-white p-14 rounded-3xl border border-slate-200/80 shadow-sm text-center space-y-4 animate-in fade-in">
          <div className="w-16 h-16 rounded-3xl bg-blue-100 text-teal-950 flex items-center justify-center mx-auto shadow-inner">
            <Building2 className="w-8 h-8 text-[#0B1437]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Select a Hostel Block</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Please choose a hostel block and floor from the dropdowns above to view room matrices, bed occupancies, and resident distributions.
            </p>
          </div>
        </div>
      ) : !selectedFloor ? (
        <div className="bg-white p-14 rounded-3xl border border-slate-200/80 shadow-sm text-center space-y-4 animate-in fade-in">
          <div className="w-16 h-16 rounded-3xl bg-blue-100 text-teal-950 flex items-center justify-center mx-auto shadow-inner">
            <Layers className="w-8 h-8 text-[#0B1437]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Select a Floor</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Please choose a floor (or "All Floors") from the floor dropdown to view the room cards and bed slots.
            </p>
          </div>
        </div>
      ) : loadingRooms ? (
        <div className="bg-white p-12 rounded-3xl border border-slate-200/80 shadow-sm text-center text-slate-400 text-xs">
          Loading rooms...
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-slate-200/80 shadow-sm text-center space-y-4 animate-in fade-in">
          <div className="w-16 h-16 rounded-3xl bg-blue-100 text-teal-950 flex items-center justify-center mx-auto shadow-inner">
            <BedDouble className="w-8 h-8 text-[#0B1437]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">No Rooms Configured for this Block</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              There are currently no room allocations setup for the selected floor or hostel block. Create a room manually or generate slots in bulk.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={handleOpenAddSingleRoom}
              className="px-6 py-2.5 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] transition-all shadow-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Single Room</span>
            </button>
            <button
              onClick={handleOpenBulkModal}
              className="px-6 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-all shadow-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <Layers className="w-4 h-4 text-slate-500" />
              <span>Bulk Generate</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {filteredRooms.map((room) => {
            const isFull = room.occupied_count >= room.capacity;
            const isPartiallyOccupied = room.occupied_count > 0 && !isFull;

            return (
              <div
                key={room.id}
                onClick={() => handleViewRoom(room)}
                className={`group p-4 rounded-3xl border transition-all cursor-pointer relative overflow-hidden hover:shadow-md ${
                  isFull
                    ? 'bg-rose-50/60 border-rose-200 hover:border-rose-400'
                    : isPartiallyOccupied
                    ? 'bg-amber-50/60 border-amber-200 hover:border-amber-400'
                    : 'bg-emerald-50/60 border-emerald-200 hover:border-emerald-400'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700">
                    {room.floor === 0 ? 'GF' : `Fl ${room.floor}`}
                  </span>
                  
                  <div className="flex items-center gap-1">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isFull ? 'bg-rose-100 text-rose-800' : isPartiallyOccupied ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {isFull ? 'FULL' : isPartiallyOccupied ? 'PARTIAL' : 'VACANT'}
                    </span>

                    {/* Edit Room Quick Icon Button */}
                    <button
                      onClick={(e) => handleOpenEditRoom(e, room)}
                      className="p-1 rounded-lg bg-white/80 hover:bg-white text-slate-500 hover:text-[#0B1437] transition-colors border border-slate-200 shadow-2xs cursor-pointer opacity-90 group-hover:opacity-100"
                      title="Edit Room Details"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>

                    {/* Quick Delete for Vacant Rooms */}
                    {room.occupied_count === 0 && (
                      <button
                        onClick={(e) => handleDeleteRoom(e, room.id, room.no)}
                        className="p-1 rounded-lg bg-white/80 hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors border border-slate-200 shadow-2xs cursor-pointer opacity-80 hover:opacity-100"
                        title="Delete Vacant Room"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-lg font-bold text-slate-900 mb-1">
                  Room {room.no}
                </div>

                <div className="text-xs text-slate-500 mb-3 flex items-center gap-1">
                  <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                  <span>{room.room_type_display || `${room.capacity}-Bed`}</span>
                </div>

                <div className="flex items-center gap-1 pt-2 border-t border-slate-200/60">
                  {Array.from({ length: room.capacity }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-2 flex-1 rounded-full ${
                        i < room.occupied_count ? 'bg-[#0B1437]' : 'bg-white border border-slate-300'
                      }`}
                      title={`Bed ${i + 1}: ${i < room.occupied_count ? 'Occupied' : 'Vacant'}`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Room Occupants Centered Modal Popup */}
      {showOccupantsDrawer && selectedRoom && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-3xl border border-slate-200/80 shadow-2xl p-6 sm:p-7 relative max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-100 text-teal-950 flex items-center justify-center font-bold shadow-xs">
                  <BedDouble className="w-6 h-6 text-[#0B1437]" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">Room {selectedRoom.no}</h3>
                  <p className="text-xs text-slate-500">
                    {selectedRoom.hostel_name || 'Hostel Block'} · {selectedRoom.floor === 0 ? 'Ground Floor' : `Floor ${selectedRoom.floor}`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowOccupantsDrawer(false)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Room Info Cards */}
            <div className="grid grid-cols-2 gap-3 my-5">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="block text-[11px] font-medium text-slate-400">Room Category</span>
                <span className="text-sm font-bold text-slate-800">{selectedRoom.room_type_display || 'Standard'}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="block text-[11px] font-medium text-slate-400">Total Capacity</span>
                <span className="text-sm font-bold text-slate-800">{selectedRoom.capacity} Beds</span>
              </div>
            </div>

            {/* Live Occupants List */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-800 tracking-tight">
                  CURRENT OCCUPANTS ({selectedRoom.occupied_count} / {selectedRoom.capacity})
                </h4>
                {selectedRoom.vacant ? (
                  <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                    {selectedRoom.capacity - selectedRoom.occupied_count} Available
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-rose-600 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200">
                    No Vacancy
                  </span>
                )}
              </div>

              {selectedRoom.occupants && selectedRoom.occupants.length > 0 ? (
                <div className="space-y-2">
                  {selectedRoom.occupants.map((occ: any, i: number) => (
                    <div
                      key={i}
                      className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-white text-slate-700 font-bold border border-slate-200 flex items-center justify-center text-xs shadow-2xs">
                          {occ.student_name ? occ.student_name.charAt(0).toUpperCase() : 'S'}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{occ.student_name}</div>
                          <div className="text-xs text-slate-400 font-mono">{occ.enrollment_no}</div>
                          {(occ.course || occ.semester || occ.batch) && (
                            <div className="text-[11px] font-medium text-teal-800 mt-0.5">
                              {[occ.course, occ.semester ? `Sem ${occ.semester}` : null, occ.batch].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 bg-slate-50/60 rounded-2xl border border-dashed border-slate-200">
                  <p className="text-xs text-slate-400">No students currently assigned to this room.</p>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => handleOpenEditRoom(e, selectedRoom)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  <span>Edit Room Configuration</span>
                </button>
                {selectedRoom.occupied_count === 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      setShowOccupantsDrawer(false);
                      handleDeleteRoom(e, selectedRoom.id, selectedRoom.no);
                    }}
                    className="px-4 py-2 rounded-full border border-rose-200 bg-rose-50/50 text-xs font-semibold text-rose-600 hover:bg-rose-100 flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Room</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowOccupantsDrawer(false)}
                className="px-6 py-2.5 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] transition-colors cursor-pointer shadow-sm"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Room Modal Popup */}
      {showEditRoomModal && editingRoom && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-2xl relative z-50">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#0B1437] flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 leading-tight">Edit Room {editingRoom.no}</h3>
                  <p className="text-xs text-slate-400">Update room configuration, floor, or bed slots</p>
                </div>
              </div>
              <button
                onClick={() => setShowEditRoomModal(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Hostel Block <span className="text-red-500">*</span></label>
                <Select value={editHostelId} onValueChange={setEditHostelId}>
                  <SelectTrigger className="w-full bg-slate-50">
                    <SelectValue placeholder="-- Select Hostel Block --" />
                  </SelectTrigger>
                  <SelectContent>
                    {hostels.map((h) => (
                      <SelectItem key={h.id} value={String(h.id)}>{h.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Floor <span className="text-red-500">*</span></label>
                  <Select value={editFloor} onValueChange={setEditFloor}>
                    <SelectTrigger className="w-full bg-slate-50">
                      <SelectValue placeholder="-- Select Floor --" />
                    </SelectTrigger>
                    <SelectContent>
                      {(() => {
                        const targetHostel = hostels.find((h) => String(h.id) === String(editHostelId));
                        const maxFl = Number(targetHostel?.floor_count ?? 3);
                        const flList = Array.from({ length: Math.max(1, maxFl) + 1 }, (_, i) => i);
                        // Also include current room floor if higher
                        const currentFl = Number(editFloor);
                        if (!isNaN(currentFl) && !flList.includes(currentFl)) {
                          flList.push(currentFl);
                          flList.sort((a, b) => a - b);
                        }
                        return flList.map((fl) => (
                          <SelectItem key={fl} value={String(fl)}>
                            {fl === 0 ? 'Ground Floor' : `Floor ${fl}`}{fl > maxFl ? ' (Existing)' : ''}
                          </SelectItem>
                        ));
                      })()}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Number <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    value={editRoomNo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditRoomNo(val);
                      setEditRoomName(val.trim() ? `Room ${val.trim()}` : '');
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Room Name <span className="text-slate-400 font-normal">(Auto-generated from Room Number)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Room 101"
                  value={editRoomName}
                  onChange={(e) => setEditRoomName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Type <span className="text-red-500">*</span></label>
                  <Select value={editRoomType} onValueChange={handleEditRoomTypeChange}>
                    <SelectTrigger className="w-full bg-slate-50">
                      <SelectValue placeholder="-- Select Type --" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="S">Single</SelectItem>
                      <SelectItem value="D">Double</SelectItem>
                      <SelectItem value="T">Triple</SelectItem>
                      <SelectItem value="P">Scholar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bed Capacity <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={editCapacity}
                    onChange={(e) => setEditCapacity(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={(e) => handleDeleteRoom(e, editingRoom.id, editingRoom.no || '')}
                  className="px-3.5 py-2 rounded-full border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEditRoomModal(false)}
                    className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingEdit}
                    className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Single Room Modal Popup */}
      {showSingleRoomModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-xl animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#0B1437] flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 leading-tight">Add Room</h3>
                  <p className="text-xs text-slate-400">Configure a single room slot in the hostel</p>
                </div>
              </div>
              <button
                onClick={() => setShowSingleRoomModal(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSingleRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Hostel <span className="text-red-500">*</span></label>
                <Select value={singleHostelId} onValueChange={handleSingleHostelChange}>
                  <SelectTrigger className="w-full bg-slate-50">
                    <SelectValue placeholder="-- Select Hostel Block --" />
                  </SelectTrigger>
                  <SelectContent>
                    {hostels.map((h) => (
                      <SelectItem key={h.id} value={String(h.id)}>{h.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Floor <span className="text-red-500">*</span></label>
                  <Select value={singleFloor} onValueChange={handleSingleFloorChange}>
                    <SelectTrigger className="w-full bg-slate-50">
                      <SelectValue placeholder="-- Select Floor --" />
                    </SelectTrigger>
                    <SelectContent>
                      {(() => {
                        const targetHostel = hostels.find((h) => String(h.id) === String(singleHostelId || selectedHostelId));
                        const maxFl = Number(targetHostel?.floor_count ?? 3);
                        const flList = Array.from({ length: Math.max(1, maxFl) + 1 }, (_, i) => i);
                        return flList.map((fl) => (
                          <SelectItem key={fl} value={String(fl)}>
                            {fl === 0 ? 'Ground Floor' : `Floor ${fl}`}
                          </SelectItem>
                        ));
                      })()}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Number <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 101, G02"
                    value={singleRoomNo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSingleRoomNo(val);
                      setSingleRoomName(val.trim() ? `Room ${val.trim()}` : '');
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Room Name <span className="text-slate-400 font-normal">(Auto-generated from Room Number)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Room 101"
                  value={singleRoomName}
                  onChange={(e) => setSingleRoomName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Type <span className="text-red-500">*</span></label>
                  <Select value={singleRoomType} onValueChange={handleSingleRoomTypeChange}>
                    <SelectTrigger className="w-full bg-slate-50">
                      <SelectValue placeholder="-- Select Type --" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="S">Single</SelectItem>
                      <SelectItem value="D">Double</SelectItem>
                      <SelectItem value="T">Triple</SelectItem>
                      <SelectItem value="P">Scholar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bed Capacity <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={singleCapacity}
                    onChange={(e) => setSingleCapacity(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowSingleRoomModal(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingSingle}
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingSingle ? 'Adding...' : 'Add Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Room Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 border border-slate-200 shadow-xl animate-in fade-in zoom-in duration-150">
            <h3 className="text-lg font-bold text-slate-900 mb-1">Bulk Room Generator</h3>
            <p className="text-xs text-slate-500 mb-5">Automatically create numbered room slots on a floor.</p>

            <form onSubmit={handleBulkGenerate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Hostel Block <span className="text-red-500">*</span></label>
                <Select value={bulkHostelId} onValueChange={setBulkHostelId}>
                  <SelectTrigger className="w-full bg-slate-50">
                    <SelectValue placeholder="-- Select Hostel Block --" />
                  </SelectTrigger>
                  <SelectContent>
                    {hostels.map((h) => (
                      <SelectItem key={h.id} value={String(h.id)}>{h.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Floor Number <span className="text-red-500">*</span>
                    {(() => {
                      const targetHostel = hostels.find((h) => String(h.id) === String(bulkHostelId || selectedHostelId));
                      const maxFl = Number(targetHostel?.floor_count ?? 3);
                      return <span className="text-slate-400 font-normal ml-1">(0 - {maxFl})</span>;
                    })()}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={(() => {
                      const targetHostel = hostels.find((h) => String(h.id) === String(bulkHostelId || selectedHostelId));
                      return Number(targetHostel?.floor_count ?? 3);
                    })()}
                    required
                    value={bulkFloor}
                    onChange={(e) => setBulkFloor(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Number of Rooms <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={bulkCount}
                    onChange={(e) => setBulkCount(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bed Capacity <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    required
                    value={bulkCapacity}
                    onChange={(e) => setBulkCapacity(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Type <span className="text-red-500">*</span></label>
                  <Select 
                    value={bulkRoomType} 
                    onValueChange={(val) => {
                      setBulkRoomType(val);
                      if (val === 'S') setBulkCapacity(1);
                      else if (val === 'D') setBulkCapacity(2);
                      else if (val === 'T') setBulkCapacity(3);
                      else if (val === 'P') setBulkCapacity(4);
                    }}
                  >
                    <SelectTrigger className="w-full bg-slate-50">
                      <SelectValue placeholder="-- Select Room Type --" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="S">Single</SelectItem>
                      <SelectItem value="D">Double</SelectItem>
                      <SelectItem value="T">Triple</SelectItem>
                      <SelectItem value="P">Scholar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#0B1437] text-white text-xs font-semibold hover:bg-[#111f54] shadow-sm cursor-pointer"
                >
                  Generate Matrix
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
