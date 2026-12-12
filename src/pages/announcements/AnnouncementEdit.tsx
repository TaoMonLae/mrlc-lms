import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router';
import { AnnouncementForm } from '@/src/components/announcements/AnnouncementForm';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Megaphone } from 'lucide-react';
import type { AnnouncementFormValues } from '../../../shared/announcements';
import { apiSend } from '../../lib/api';
import { toast } from 'sonner';
import { useAnnouncements } from './announcementData';
import type { Announcement } from './AnnouncementsList';

export default function AnnouncementEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);
  const { data: announcement, fallback } = useAnnouncements<Announcement>(`/api/announcements/${id}`);

  const handleSubmit = async (values: AnnouncementFormValues) => {
    setIsLoading(true);
    try {
      await apiSend(`/api/announcements/${id}`, 'PUT', values);
      toast.success('Announcement updated successfully');
      navigate('/announcements');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update announcement');
    } finally {
      setIsLoading(false);
    }
  };

  if (!announcement) return fallback;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button aria-label="Back" 
            variant="ghost" 
            size="icon" 
            render={<Link to="/announcements" />}
            className="rounded-full hover:bg-muted"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-aubergine-600" />
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Edit Announcement</h1>
            </div>
            <p className="text-sm text-muted-foreground">Modify the existing broadcast details.</p>
          </div>
        </div>
      </div>

      <AnnouncementForm key={id} initialData={announcement} onSubmit={handleSubmit} isLoading={isLoading} />
    </div>
  );
}
