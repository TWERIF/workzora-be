export type ProjectStatus = 'open' | 'awaiting_payment' | 'in_progress' | 'completed' | 'closed';

export interface ProjectRecord {
  id: string;
  title: string;
  description: string;
  price: string | number;
  clientId: string;
  freelancerId: string | null;
  invitedFreelancerId?: string | null;
  time?: number | null;
  status: ProjectStatus;
}

export const canViewProject = (project: ProjectRecord, viewer?: { id: string; role: string } | null) =>
  !project.invitedFreelancerId ||
  Boolean(viewer && (viewer.role === 'admin' || [project.clientId, project.invitedFreelancerId, project.freelancerId].includes(viewer.id)));
