import React, { useState, useEffect } from 'react';
import { 
  Bell, 
  Calendar, 
  Clock, 
  User, 
  FileDown, 
  Eye,
  Search, 
  Plus,
  Loader2,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Image as ImageIcon,
  FileText
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useDebounce';
import { announcementService } from '../../services/announcementService';
import { supabase } from '../../lib/supabase';
import type { Announcement } from '../../types';
import { useNotification } from '../../context/NotificationContext';
import { Pagination } from '../common/Pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

export const Announcements: React.FC = () => {
  const { user } = useAuth();
  const { confirm, showSuccess, showError } = useNotification();
  
  const canCreate = ['ADMIN', 'WARDEN', 'SECURITY', 'CARETAKER'].includes(user?.role || '');
  const [activeTab, setActiveTab] = useState<'received' | 'sent'>('received');
  
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Pagination & Search
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);
  const [totalCount, setTotalCount] = useState(0);

  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: '',
    message: '',
    priority: 'low' as 'low' | 'medium' | 'high',
    target_roles: [] as string[],
    expires_at: '',
    target_hostel_id: '' as string
  });
  const [hostels, setHostels] = useState<{ id: number; name: string }[]>([]);

  // Attachment State (< 1 MB)
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentPreview, setAttachmentPreview] = useState<string>('');
  const [attachmentName, setAttachmentName] = useState<string>('');
  const [attachmentType, setAttachmentType] = useState<'image' | 'pdf' | ''>('');
  const [attachmentSize, setAttachmentSize] = useState<number>(0);

  // Dedicated File Preview Modal State (Image / PDF Viewer)
  const [previewModalUrl, setPreviewModalUrl] = useState<string | null>(null);
  const [previewModalName, setPreviewModalName] = useState<string>('');
  const [previewModalType, setPreviewModalType] = useState<'image' | 'pdf' | ''>('');

  const handleOpenPreview = (url: string, name?: string, type?: 'image' | 'pdf') => {
    const isImage = type === 'image' || url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(name || '');
    setPreviewModalUrl(url);
    setPreviewModalName(name || (isImage ? 'Attached Image' : 'Attached Document.pdf'));
    setPreviewModalType(isImage ? 'image' : 'pdf');
  };

  const handleAttachmentSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Strict 1 MB size limit (1024 * 1024 bytes)
    if (file.size > 1024 * 1024) {
      showError('Attachment must be less than 1 MB in size.');
      e.target.value = '';
      return;
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');

    if (!isPdf && !isImage) {
      showError('Only Images (PNG, JPG, WebP) and PDF files are allowed.');
      e.target.value = '';
      return;
    }

    setAttachmentFile(file);
    setAttachmentName(file.name);
    setAttachmentSize(file.size);
    setAttachmentType(isPdf ? 'pdf' : 'image');

    const reader = new FileReader();
    reader.onloadend = () => {
      setAttachmentPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAttachment = () => {
    setAttachmentFile(null);
    setAttachmentPreview('');
    setAttachmentName('');
    setAttachmentType('');
    setAttachmentSize(0);
  };

  const fetchAnnouncements = async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (activeTab === 'received') {
        const { data, count } = await announcementService.getAnnouncements(user.role, user.id, page, pageSize);
        setAnnouncements(data);
        setTotalCount(count);
      } else {
        const { data, count } = await announcementService.getSentAnnouncements(user.role, page, pageSize);
        setAnnouncements(data);
        setTotalCount(count);
      }
    } catch (error) {
      console.error('Failed to fetch announcements', error);
      showError('Failed to fetch announcements');
    } finally {
      setLoading(false);
    }
  };

  const fetchHostels = async () => {
    try {
      const data = await announcementService.getHostels();
      if (data) setHostels(data);
    } catch (err) {
      console.warn('Failed to load hostels', err);
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    fetchAnnouncements();
  }, [user?.id, user?.role, activeTab, page, pageSize]); // Re-fetch only on actual user ID/role change, tab, page or pageSize change

  useEffect(() => {
    if (!user?.id) return;

    // Realtime Websocket Updates
    const channel = supabase
      .channel('public:announcements:page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, (payload) => {
        console.log('Realtime event received in Announcements:', payload.eventType, payload);
        
        if (payload.eventType === 'INSERT') {
          const newA = payload.new as Announcement;
          const userRole = (user?.role || '').toUpperCase();
          const targetRoles = (newA.target_roles || []).map((r: string) => r.toUpperCase());
          const createdByRole = (newA.created_by_role || '').toUpperCase();
          const isNotExpired = !newA.expires_at || new Date(newA.expires_at).getTime() > Date.now();
          const isTargeted = targetRoles.includes(userRole) || targetRoles.includes('ALL');
          const isSender = createdByRole === userRole;
          
          if (activeTab === 'received' && isTargeted && !isSender) {
            if (isNotExpired) {
              setAnnouncements(prev => {
                const list = prev.filter(a => a.id !== newA.id);
                return [newA, ...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, pageSize);
              });
              setTotalCount(prev => prev + 1);
            }
          } else if (activeTab === 'sent' && isSender) {
            setAnnouncements(prev => {
              const list = prev.filter(a => a.id !== newA.id);
              return [newA, ...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, pageSize);
            });
            setTotalCount(prev => prev + 1);
          }
        } else if (payload.eventType === 'DELETE') {
          const deletedId = payload.old.id;
          console.log('Removing deleted announcement:', deletedId);
          setAnnouncements(prev => prev.filter(a => a.id !== deletedId));
          setTotalCount(prev => Math.max(0, prev - 1));
        }
      })
      .subscribe((status) => {
        console.log('Announcements WebSocket status:', status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, user?.role, activeTab, pageSize]);

  const handleMarkRead = async (id: string) => {
    if (!user) return;
    await announcementService.markAsRead(id, user.id);
    setAnnouncements(prev => 
      prev.map(a => a.id === id ? { ...a, is_read: true } : a)
    );
    // Dispatch custom event to notify ProtectedRoute to decrease bell count instantly
    window.dispatchEvent(new Event('announcementRead'));
  };

  const handleDelete = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const isConfirmed = await confirm({
      title: 'Delete Announcement',
      message: 'Are you sure you want to delete this announcement? This action cannot be undone.',
      confirmText: 'Delete',
      isDestructive: true
    });
    
    if (isConfirmed) {
      try {
        await announcementService.deleteAnnouncement(id);
        showSuccess('Announcement deleted successfully.');
        setAnnouncements(prev => prev.filter(a => a.id !== id));
        setTotalCount(prev => Math.max(0, prev - 1));
        if (selectedAnnouncement?.id === id) {
          setSelectedAnnouncement(null);
        }
      } catch (err) {
        console.error('Failed to delete announcement:', err);
        showError('Failed to delete announcement.');
      }
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAnnouncement.title || !newAnnouncement.message || newAnnouncement.target_roles.length === 0) return;
    
    setIsSubmitting(true);
    try {
      const payload: Partial<Announcement> = {
        title: newAnnouncement.title,
        message: newAnnouncement.message,
        priority: newAnnouncement.priority,
        target_roles: newAnnouncement.target_roles,
        created_by_role: user?.role,
        created_by_name: user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : 'Staff Member',
        is_circular: Boolean(attachmentPreview),
        file_url: attachmentPreview || undefined,
        file_name: attachmentName || undefined,
        target_hostel_id: newAnnouncement.target_hostel_id ? parseInt(newAnnouncement.target_hostel_id) : null,
      };

      if (newAnnouncement.expires_at) {
        payload.expires_at = new Date(`${newAnnouncement.expires_at}T23:59:59`).toISOString();
      }

      await announcementService.createAnnouncement(payload);
      
      showSuccess('Announcement published successfully.');
      setShowCreateModal(false);
      setNewAnnouncement({ title: '', message: '', priority: 'low', target_roles: [], expires_at: '', target_hostel_id: '' });
      handleRemoveAttachment();
      if (activeTab === 'sent') {
        setPage(1);
        fetchAnnouncements();
      }
    } catch (error) {
      console.error('Error creating announcement:', error);
      showError('Failed to publish announcement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRoleToggle = (role: string) => {
    setNewAnnouncement(prev => ({
      ...prev,
      target_roles: prev.target_roles.includes(role)
        ? prev.target_roles.filter(r => r !== role)
        : [...prev.target_roles, role]
    }));
  };

  const getPriorityColor = (priority: string) => {
    switch (priority.toLowerCase()) {
      case 'high': return 'bg-rose-100 text-rose-700 border-rose-200';
      case 'medium': return 'bg-amber-100 text-amber-700 border-amber-200';
      case 'low': return 'bg-emerald-100 text-emerald-700 border-emerald-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const filteredAnnouncements = announcements
    .filter(a => {
      // In received tab, verify not expired
      if (activeTab === 'received' && a.expires_at) {
        if (new Date(a.expires_at).getTime() <= Date.now()) {
          return false;
        }
      }
      const query = debouncedSearchQuery.toLowerCase().trim();
      if (!query) return true;
      return (
        (a.title || '').toLowerCase().includes(query) || 
        (a.message || '').toLowerCase().includes(query)
      );
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  return (
    <div className="w-full space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Announcements & Circulars
          </h1>
          <p className="text-sm text-slate-500 mt-1">Stay updated with official campus notifications</p>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search announcements..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 focus:border-[#0B1437] transition-all"
            />
          </div>
          
          {canCreate && (
            <button 
              onClick={() => {
                if (hostels.length === 0) fetchHostels();
                setShowCreateModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-[#0B1437] hover:bg-[#111f54] text-white rounded-xl text-sm font-bold shadow-sm transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">New Announcement</span>
            </button>
          )}
        </div>
      </div>

      {canCreate && (
        <div className="flex items-center gap-2 border-b border-slate-200 mb-6">
          <button
            onClick={() => { setActiveTab('received'); setPage(1); }}
            className={`px-4 py-3 text-sm font-bold border-b-2 transition-colors ${activeTab === 'received' ? 'border-[#0B1437] text-[#0B1437]' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            Received
          </button>
          <button
            onClick={() => { setActiveTab('sent'); setPage(1); }}
            className={`px-4 py-3 text-sm font-bold border-b-2 transition-colors ${activeTab === 'sent' ? 'border-[#0B1437] text-[#0B1437]' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            Sent
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-64 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex flex-col items-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-[#0B1437]" />
            <span className="text-sm font-medium">Loading announcements...</span>
          </div>
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 bg-white rounded-2xl border border-slate-200 shadow-sm text-center px-6">
          <h3 className="text-lg font-bold text-slate-900">
            {activeTab === 'sent' ? 'No Sent Announcements' : 'No Announcements Found'}
          </h3>
          <p className="text-sm text-slate-500 max-w-sm mt-1">
            {searchQuery 
              ? "We couldn't find any announcements matching your search." 
              : activeTab === 'sent' 
                ? "You haven't sent any announcements yet."
                : "You're all caught up! There are no new announcements."}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredAnnouncements.map((announcement) => (
              <div 
                key={announcement.id}
                onClick={() => {
                  setSelectedAnnouncement(announcement);
                  if (activeTab === 'received' && !announcement.is_read) handleMarkRead(announcement.id);
                }}
                className={`cursor-pointer bg-white rounded-2xl border ${announcement.is_read || activeTab === 'sent' ? 'border-slate-200 shadow-sm' : 'border-[#0B1437]/30 shadow-md ring-1 ring-[#0B1437]/5'} p-5 flex flex-col transition-all hover:shadow-lg hover:-translate-y-0.5`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex flex-wrap gap-2">
                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md border ${getPriorityColor(announcement.priority)}`}>
                      {announcement.priority}
                    </span>
                    {announcement.is_circular && (
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-700 border border-purple-200">
                        Circular
                      </span>
                    )}
                  </div>
                  {activeTab === 'received' && !announcement.is_read && (
                    <span className="flex w-2.5 h-2.5 rounded-full bg-[#0B1437] shrink-0" />
                  )}
                </div>

                <h3 className="font-bold text-slate-900 leading-tight mb-2 line-clamp-2">
                  {announcement.title}
                </h3>
                
                <p className="text-sm text-slate-600 line-clamp-3 mb-3 flex-1 break-words">
                  {announcement.message}
                </p>

                {/* Card Attachment Preview */}
                {announcement.file_url && (
                  <div className="mb-3">
                    {(announcement.file_url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(announcement.file_name || '')) ? (
                      <div className="relative rounded-xl overflow-hidden border border-slate-100 bg-slate-50 h-32 flex items-center justify-center">
                        <img 
                          src={announcement.file_url} 
                          alt={announcement.file_name || 'Announcement Attachment'} 
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-xs text-white text-[10px] font-semibold flex items-center gap-1">
                          <ImageIcon className="w-3 h-3" /> Image
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 p-2.5 rounded-xl bg-purple-50 border border-purple-100 text-purple-900">
                        <FileText className="w-4 h-4 text-purple-700 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-semibold block truncate">
                            {announcement.file_name || 'Attached Document.pdf'}
                          </span>
                          <span className="text-[10px] text-purple-600 block">PDF Attachment</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-4 mt-auto border-t border-slate-100 flex items-center justify-between">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Posted: {new Date(announcement.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </div>
                    {announcement.expires_at && (
                      <div className="flex items-center gap-1.5 text-[11px] text-amber-600 font-medium">
                        <Calendar className="w-3 h-3 text-amber-500" />
                        <span>Expires: {new Date(announcement.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                      </div>
                    )}
                  </div>
                  
                  {activeTab === 'sent' ? (
                    <button
                      onClick={(e) => handleDelete(announcement.id, e)}
                      className="flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 transition-colors p-1.5 rounded-md hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" /> Delete
                    </button>
                  ) : (
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#0B1437] transition-colors">
                      <Eye className="w-3.5 h-3.5" /> View Details
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Controls */}
          {totalCount > 0 && (
            <Pagination
              currentPage={page}
              totalItems={totalCount}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[6, 9, 18, 27]}
              itemName="announcements"
              variant="table-footer"
            />
          )}
        </div>
      )}

      {/* Announcement Details Modal */}
      {selectedAnnouncement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
              <div>
                <div className="flex gap-2 mb-3">
                  <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md border ${getPriorityColor(selectedAnnouncement.priority)}`}>
                    {selectedAnnouncement.priority} Priority
                  </span>
                  {selectedAnnouncement.is_circular && (
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-700 border border-purple-200">
                      Official Circular / Attachment
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-bold text-slate-900 leading-snug">
                  {selectedAnnouncement.title}
                </h2>
              </div>
              <button 
                onClick={() => setSelectedAnnouncement(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              <div className="flex flex-wrap gap-x-6 gap-y-3 mb-6 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <User className="w-4 h-4 text-slate-400" />
                  <span>From: <strong className="text-slate-900">{selectedAnnouncement.created_by_name || 'Admin'}</strong></span>
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <Clock className="w-4 h-4 text-slate-400" />
                  <span>Posted: <strong className="text-slate-900">{new Date(selectedAnnouncement.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</strong></span>
                </div>
                {selectedAnnouncement.expires_at && (
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <Calendar className="w-4 h-4 text-amber-500" />
                    <span>Expires: <strong className="text-amber-700">{new Date(selectedAnnouncement.expires_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</strong></span>
                  </div>
                )}
              </div>

              {/* Attachment Display (Image vs PDF) */}
              {selectedAnnouncement.file_url && (
                <div className="mb-6">
                  {(selectedAnnouncement.file_url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(selectedAnnouncement.file_name || '')) ? (
                    <div className="space-y-3 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4 text-teal-700" />
                          <span>Attached Image</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(selectedAnnouncement.file_url!, selectedAnnouncement.file_name, 'image')}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-lg shadow-2xs transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-teal-700" /> View Image
                          </button>
                          <a
                            href={selectedAnnouncement.file_url}
                            download={selectedAnnouncement.file_name || 'announcement-image.png'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0B1437] hover:bg-[#111f54] text-white text-xs font-bold rounded-lg shadow-2xs transition-colors cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5" /> Download
                          </a>
                        </div>
                      </div>
                      <div 
                        onClick={() => handleOpenPreview(selectedAnnouncement.file_url!, selectedAnnouncement.file_name, 'image')}
                        className="rounded-xl overflow-hidden border border-slate-200/80 bg-white cursor-pointer group relative"
                        title="Click to view full image"
                      >
                        <img
                          src={selectedAnnouncement.file_url}
                          alt={selectedAnnouncement.file_name || 'Attached Image'}
                          className="w-full max-h-72 object-contain mx-auto group-hover:opacity-95 transition-opacity"
                        />
                        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <span className="px-3 py-1.5 rounded-full bg-white/90 text-slate-900 text-xs font-bold shadow-sm flex items-center gap-1.5">
                            <Eye className="w-3.5 h-3.5 text-teal-700" /> Click to Expand
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-purple-50 rounded-2xl border border-purple-100 gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-700 shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-purple-950">Attached PDF Document</p>
                          <p className="text-[10px] text-purple-700 mt-0.5 truncate max-w-[200px] sm:max-w-xs">
                            {selectedAnnouncement.file_name || 'Document.pdf'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button 
                          type="button"
                          onClick={() => handleOpenPreview(selectedAnnouncement.file_url!, selectedAnnouncement.file_name, 'pdf')}
                          className="flex items-center gap-1.5 px-3 py-2 bg-white border border-purple-200 hover:bg-purple-100/60 text-purple-900 text-xs font-bold rounded-xl shadow-2xs transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-purple-700" /> View Document
                        </button>
                        <a 
                          href={selectedAnnouncement.file_url} 
                          download={selectedAnnouncement.file_name || 'Document.pdf'}
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl shadow-2xs transition-colors cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" /> Download PDF
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                {selectedAnnouncement.message}
              </div>
            </div>
            
            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-between items-center shrink-0">
              {(activeTab === 'sent' || selectedAnnouncement.created_by_role === user?.role || user?.role === 'ADMIN') ? (
                <button
                  onClick={() => handleDelete(selectedAnnouncement.id)}
                  className="px-4 py-2 bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" /> Delete
                </button>
              ) : <div />}
              <button
                onClick={() => setSelectedAnnouncement(null)}
                className="px-5 py-2 bg-white border border-slate-200 text-slate-700 text-sm font-bold rounded-xl hover:bg-slate-50 transition-colors shadow-sm cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compose Announcement Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-5 h-5 text-[#0B1437]" />
                New Announcement
              </h2>
              <button 
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAnnouncement} className="flex-1 overflow-y-auto p-6 space-y-5">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newAnnouncement.title}
                  onChange={e => setNewAnnouncement(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Enter a descriptive title..."
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 focus:border-[#0B1437] focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  Message <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={4}
                  value={newAnnouncement.message}
                  onChange={e => setNewAnnouncement(prev => ({ ...prev, message: e.target.value }))}
                  placeholder="Type the full announcement details here..."
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 focus:border-[#0B1437] focus:bg-white transition-all resize-none"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">Priority Level</label>
                  <Select
                    value={newAnnouncement.priority}
                    onValueChange={(val: any) => setNewAnnouncement(prev => ({ ...prev, priority: val }))}
                  >
                    <SelectTrigger className="w-full h-11 bg-slate-50 border-slate-200 font-semibold text-slate-800 rounded-xl">
                      <SelectValue placeholder="Select Priority" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">🟢 Low Priority</SelectItem>
                      <SelectItem value="medium">🟡 Medium Priority</SelectItem>
                      <SelectItem value="high">🔴 High Priority</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">Target Hostel</label>
                  <Select
                    value={newAnnouncement.target_hostel_id || 'ALL'}
                    onValueChange={(val) => setNewAnnouncement(prev => ({ ...prev, target_hostel_id: val === 'ALL' ? '' : val }))}
                  >
                    <SelectTrigger className="w-full h-11 bg-slate-50 border-slate-200 font-semibold text-slate-800 rounded-xl">
                      <SelectValue placeholder="Select Target Hostel" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Hostels</SelectItem>
                      {hostels.map(h => (
                        <SelectItem key={h.id} value={h.id.toString()}>
                          {h.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    Target Audience <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {['STUDENT', 'WARDEN', 'SECURITY', 'CARETAKER']
                      .filter(role => role !== user?.role)
                      .map(role => (
                      <label key={role} className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-100 transition-colors">
                        <input
                          type="checkbox"
                          checked={newAnnouncement.target_roles.includes(role)}
                          onChange={() => handleRoleToggle(role)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-[#0B1437] focus:ring-[#0B1437]"
                        />
                        {role.charAt(0) + role.slice(1).toLowerCase()}
                      </label>
                    ))}
                  </div>
                  {newAnnouncement.target_roles.length === 0 && (
                    <p className="text-[10px] text-rose-500 mt-1 font-medium">Select at least one role.</p>
                  )}
                </div>
              </div>

              {/* Attachment Upload (Optional, max 1MB) */}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  Attachment (Optional)
                  <span className="font-normal text-slate-500 ml-2 text-xs">Image or PDF under 1 MB</span>
                </label>
                {!attachmentPreview ? (
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-[#0B1437]/50 rounded-2xl p-4 cursor-pointer bg-slate-50/50 hover:bg-slate-50 transition-all group">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mb-1.5 group-hover:bg-[#0B1437]/10 transition-colors">
                      <Paperclip className="w-5 h-5 text-slate-500 group-hover:text-[#0B1437]" />
                    </div>
                    <span className="text-xs font-bold text-slate-700 group-hover:text-[#0B1437]">
                      Click to upload Image or PDF
                    </span>
                    <span className="text-[10px] text-slate-400 mt-0.5">Supports PNG, JPG, WebP, PDF (Max 1 MB)</span>
                    <input
                      type="file"
                      accept="image/png, image/jpeg, image/webp, application/pdf"
                      className="hidden"
                      onChange={handleAttachmentSelect}
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-200">
                    <div className="flex items-center gap-3 min-w-0">
                      {attachmentType === 'image' ? (
                        <img
                          src={attachmentPreview}
                          alt="Preview"
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 cursor-pointer hover:opacity-90"
                          onClick={() => handleOpenPreview(attachmentPreview, attachmentName, 'image')}
                          title="Click to preview"
                        />
                      ) : (
                        <div 
                          className="w-12 h-12 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center border border-purple-200 cursor-pointer hover:bg-purple-200/80 transition-colors"
                          onClick={() => handleOpenPreview(attachmentPreview, attachmentName, 'pdf')}
                          title="Click to preview PDF"
                        >
                          <FileText className="w-6 h-6" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate max-w-[200px]">
                          {attachmentName}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {(attachmentSize / 1024).toFixed(1)} KB • {attachmentType.toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(attachmentPreview, attachmentName, attachmentType as any)}
                        className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-[#0B1437] hover:bg-slate-200 transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold"
                        title="View / Preview uploaded file"
                      >
                        <Eye className="w-3.5 h-3.5 text-teal-700" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveAttachment}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Remove attachment"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  Expire Date (Optional)
                  <span className="font-normal text-slate-500 ml-2 block sm:inline mt-1 sm:mt-0">Deletes after this date.</span>
                </label>
                <input
                  type="date"
                  min={new Date().toISOString().split('T')[0]}
                  value={newAnnouncement.expires_at}
                  onChange={e => setNewAnnouncement(prev => ({ ...prev, expires_at: e.target.value }))}
                  className="w-full sm:w-1/2 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1437]/20 focus:border-[#0B1437] focus:bg-white transition-all"
                />
              </div>

            </form>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateAnnouncement}
                disabled={isSubmitting || !newAnnouncement.title || !newAnnouncement.message || newAnnouncement.target_roles.length === 0}
                className="flex items-center gap-2 px-6 py-2.5 bg-[#0B1437] hover:bg-[#111f54] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all shadow-sm cursor-pointer"
              >
                {isSubmitting ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</>
                ) : (
                  'Publish Announcement'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated In-App File / Image / PDF Viewer Modal */}
      {previewModalUrl && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-4 sm:px-6 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0 bg-slate-50/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`p-2 rounded-xl ${previewModalType === 'image' ? 'bg-teal-50 text-teal-700' : 'bg-purple-50 text-purple-700'}`}>
                  {previewModalType === 'image' ? <ImageIcon className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate max-w-xs sm:max-w-md">
                    {previewModalName || 'Attachment Preview'}
                  </h3>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {previewModalType === 'image' ? 'Image File Preview' : 'PDF Document Preview'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewModalUrl}
                  download={previewModalName || 'attachment'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0B1437] hover:bg-[#111f54] text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewModalUrl(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                  title="Close viewer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Viewer Content Body */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex items-center justify-center bg-slate-900/5 min-h-[400px]">
              {previewModalType === 'image' ? (
                <div className="flex items-center justify-center w-full h-full max-h-[75vh]">
                  <img
                    src={previewModalUrl}
                    alt={previewModalName || 'Preview'}
                    className="max-w-full max-h-[75vh] object-contain rounded-2xl shadow-md border border-slate-200 bg-white"
                  />
                </div>
              ) : (
                <div className="w-full h-full min-h-[550px] max-h-[75vh] flex flex-col">
                  <iframe
                    src={previewModalUrl}
                    title={previewModalName || 'PDF Viewer'}
                    className="w-full h-[70vh] rounded-2xl border border-slate-200 bg-white shadow-sm"
                  />
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-3.5 px-6 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0 text-xs text-slate-500 font-medium">
              <span>{previewModalName}</span>
              <button
                type="button"
                onClick={() => setPreviewModalUrl(null)}
                className="px-4 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer"
              >
                Close Viewer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
