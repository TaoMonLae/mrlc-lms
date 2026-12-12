import { LoadError } from '../../components/ui/load-error';
import { studentLabel } from '../../components/StudentLife';
import { apiGet } from '../../lib/api';
import React, { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router';
import { ArrowLeft, Edit2, ShieldAlert, Shield, Clock, CheckCircle2, AlertTriangle, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePermissions } from '../../lib/permissions';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';
import { toast } from 'sonner';

function caseTime(value?: string) {
  if (!value || Number.isNaN(Date.parse(value))) return '—';
  return new Date(value).toLocaleString('en-GB', {timeZone:SCHOOL_TIME_ZONE, dateStyle:'medium', timeStyle:'short'});
}

export default function CaseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [newNote, setNewNote] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loadRevision, setLoadRevision] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [caseData, setCaseData] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { hasPermission, isAdmin } = usePermissions();

  useEffect(() => {
    const controller = new AbortController();
    setCaseData(null); setLoadError(''); setNewNote(''); setConfirmDelete(false);
    apiGet(`/api/cases/${id}`, { signal: controller.signal }).then(data => {
      if (!data?.id) throw new Error('Case unavailable.');
      if (!controller.signal.aborted) setCaseData(data);
    }).catch(err => { if (!controller.signal.aborted) setLoadError(err.message || 'Could not load case.'); });
    return () => controller.abort();
  }, [id, loadRevision]);

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'CRITICAL': return <Badge variant="destructive">Critical</Badge>;
      case 'URGENT': return <Badge variant="destructive" className="py-1 uppercase text-xs">Urgent</Badge>;
      case 'HIGH': return <Badge className="bg-aubergine-100 text-aubergine-800 hover:bg-aubergine-100 dark:bg-aubergine-900/30 dark:text-aubergine-400 border-0 py-1 uppercase text-xs">High</Badge>;
      case 'MEDIUM': return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 border-0 py-1 uppercase text-xs">Medium</Badge>;
      case 'LOW': return <Badge className="bg-muted text-foreground hover:bg-muted border-0 py-1 uppercase text-xs">Low</Badge>;
      default: return null;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'OPEN': return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 border-0 text-sm"><AlertTriangle className="w-4 h-4 mr-1"/> Open</Badge>;
      case 'IN_PROGRESS': return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 border-0 text-sm"><Clock className="w-4 h-4 mr-1"/> In Progress</Badge>;
      case 'FOLLOW_UP': return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 border-0 text-sm"><Clock className="w-4 h-4 mr-1"/> Follow Up</Badge>;
      case 'RESOLVED': return <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 border-0 text-sm"><CheckCircle2 className="w-4 h-4 mr-1"/> Resolved</Badge>;
      case 'CLOSED': return <Badge variant="outline" className="text-muted-foreground border-input text-sm">Closed</Badge>;
      default: return null;
    }
  };

  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    setIsSubmitting(true);
    const token = sessionStorage.getItem('auth_token');
    try {
      const res = await fetch(`/api/cases/${id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content: newNote }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to add note');
      }
      const note = await res.json();
      setCaseData((prev: any) => prev?.id === id ? { ...prev, notes: [...(prev.notes || []), note] } : prev);
      toast.success('Note added successfully');
      setNewNote('');
    } catch (e: any) {
      toast.error(e.message || 'Failed to add note');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCase = async () => {
    setIsDeleting(true);
    const token = sessionStorage.getItem('auth_token');
    try {
      const res = await fetch(`/api/cases/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to delete case');
      }
      toast.success('Case deleted.');
      navigate('/cases');
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete case');
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  if (loadError) return <LoadError title="Case unavailable" message={loadError} onRetry={() => setLoadRevision(n => n + 1)} />;

  if (!caseData) {
    return <div className="p-8 text-center text-muted-foreground">Loading case...</div>;
  }

  // Normalize the API record (Prisma CaseRecord) into the shape this view uses.
  const activeCase = {
    id: caseData.id,
    caseNumber: caseData.caseNumber || `CAS-${String(caseData.id || '').slice(0, 8).toUpperCase()}`,
    title: caseData.title,
    description: caseData.description,
    type: caseData.type || caseData.category || 'Uncategorized',
    priority: caseData.priority,
    status: caseData.status,
    studentId: caseData.studentId,
    studentName: studentLabel(caseData.student),
    openedAt: caseData.openedAt || caseData.createdAt,
    notes: (caseData.notes || []).map((n: any) => ({
      id: n.id,
      note: n.content ?? n.note ?? '',
      createdByName:
        n.createdByName ||
        (n.createdBy ? `${n.createdBy.firstName ?? ''} ${n.createdBy.lastName ?? ''}`.trim() : '') ||
        'Staff',
      createdAt: n.createdAt,
    })),
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12 [overflow-wrap:anywhere]">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div>
          <Button variant="ghost" size="sm" className="-ml-3 mb-2 text-muted-foreground hover:text-foreground" render={<Link to="/cases" />} nativeButton={false}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Cases
          </Button>
          <div className="flex items-center gap-3">
             <div className={`p-3 rounded-sm border shadow-sm ${activeCase.type === 'PROTECTION' ? 'bg-red-50 border-red-100 dark:bg-red-900/20 dark:border-red-900/30 text-red-500' : 'bg-card border-border text-muted-foreground'}`}>
                {activeCase.type === 'PROTECTION' ? <ShieldAlert className="h-8 w-8" /> : <Shield className="h-8 w-8" />}
             </div>
             <div>
               <h1 className="text-2xl font-bold tracking-tight text-foreground">{activeCase.title}</h1>
               <div className="flex flex-wrap items-center gap-2 mt-2">
                 <span className="font-mono text-sm text-muted-foreground">{activeCase.caseNumber}</span>
                 <span className="text-slate-300 dark:text-slate-700">•</span>
                 {isAdmin && activeCase.studentId ? <Link to={`/students/${activeCase.studentId}`} className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                    {activeCase.studentName}
                 </Link> : activeCase.studentName}
               </div>
             </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
           <Link className={buttonVariants({variant:'outline'})} to={`/cases/${id}/edit`}>
             <Edit2 className="size-4" /> Edit Details
           </Link>
           {hasPermission('manage_cases') && (
             <Button
               variant="outline"
               className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:hover:bg-red-900/20"
               onClick={() => setConfirmDelete(true)}
             >
               <Trash2 className="mr-2 h-4 w-4" /> Delete Case
             </Button>
           )}
        </div>
      </div>

      <Dialog open={confirmDelete} onOpenChange={(open) => { if (!open) setConfirmDelete(false); }}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" /> Delete Case
            </DialogTitle>
            <DialogDescription className="pt-1">
              Are you sure you want to permanently delete <strong className="text-foreground">{activeCase.title}</strong>? This will also remove all case notes and cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={isDeleting}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeleteCase} disabled={isDeleting}>
              {isDeleting ? 'Deleting…' : 'Delete Case'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Main Content Area */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-card border border-border rounded-sm overflow-hidden shadow-sm p-6">
            <div className="flex justify-between items-start mb-6">
               <div className="space-y-4 w-full">
                  <div className="flex flex-wrap gap-2">
                    {getStatusBadge(activeCase.status)}
                    {getPriorityBadge(activeCase.priority)}
                    <Badge variant="outline" className="text-muted-foreground font-normal uppercase">{activeCase.type}</Badge>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground mb-1">Description / Concern</h3>
                    <p className="text-foreground whitespace-pre-wrap">{activeCase.description}</p>
                  </div>
               </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-sm overflow-hidden shadow-sm">
             <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between">
                <h3 className="font-semibold text-foreground flex items-center">
                  <MessageSquare className="w-4 h-4 mr-2 text-muted-foreground" /> Case Notes & Timeline
                </h3>
             </div>
             <div className="p-6 space-y-8">

                <ol className="divide-y divide-border">
                  <li className="pb-3 text-sm text-muted-foreground">Case opened · {caseTime(activeCase.openedAt)}</li>
                  {activeCase.notes.map(note => <li key={note.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm">{note.createdByName}</strong>
                      <time className="text-xs text-muted-foreground">{caseTime(note.createdAt)}</time>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-6">{note.note}</p>
                  </li>)}
                </ol>

                <div className="pt-6 border-t border-border space-y-4">
                  <h4 className="text-sm font-medium text-foreground flex items-center">
                    <Plus className="w-4 h-4 mr-1" /> Add New Note
                  </h4>
                  <Textarea
                    aria-label="Case note" placeholder="Type your follow-up note or update here..."
                    rows={4}
                    disabled={isSubmitting}
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground">Notes are shared with people who can access this case.</p>
                    <Button

                      onClick={handleAddNote}
                      disabled={isSubmitting || !newNote.trim()}
                    >
                      {isSubmitting ? 'Posting...' : 'Post Note'}
                    </Button>
                  </div>
                </div>

             </div>
          </div>
        </div>

        {/* Sidebar Info */}
        <div className="space-y-6">
          <div className="bg-card border border-border rounded-sm shadow-sm p-6 overflow-hidden">
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4 border-b border-border pb-2">Case Details</h3>

            <dl className="space-y-4">
              <div>
                <dt className="text-xs text-muted-foreground">Opened On</dt>
                <dd className="font-medium text-foreground">{caseTime(activeCase.openedAt)}</dd>
              </div>
            </dl>
          </div>

          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-sm shadow-sm p-6 overflow-hidden text-sm text-amber-800 dark:text-amber-300">
             <AlertTriangle className="w-5 h-5 mb-2" />
             <p className="font-semibold mb-1">Privacy Notice</p>
             <p>Case data contains sensitive information. Do not share externally unless mandated by local safeguarding laws. Ensure notes accurately reflect facts.</p>
          </div>
        </div>

      </div>
    </div>
  );
}
