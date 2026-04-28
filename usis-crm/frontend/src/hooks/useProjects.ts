import { useState, useEffect } from 'react';
import api from '../services/api';

export interface Project {
  id: number;
  project_name: string;
  project_number: string;
  client_company_name?: string;
  client_name?: string;
  location_city: string;
  location_state: string;
  submission_state: string;
  estimated_value: number;
  assigned_estimator?: string;
  created_at: string;
  updated_at: string;
  due_date: string;
  outcome_state?: string;
  bc_sync_status?: string;
  bc_sync_error?: string;
  project_status?: string;
  status?: string;
  proposal_submitted_at?: string;
  submission_date?: string;
  is_archived?: boolean;
}

interface UseProjectsResult {
  projects: Project[];
  loading: boolean;
  error: string | null;
}

export const useProjects = (limit: number = 10): UseProjectsResult => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        setLoading(true);
        const response = await api.getProjects(undefined, { limit, timeoutMs: 30000 });
        
        let projectList: Project[] = [];
        
        // The API returns: { count, data, limit, offset, success }
        if (response && typeof response === 'object') {
          // Handle array response
          if (Array.isArray(response)) {
            projectList = response;
          }
          // Handle object with data property (most likely case)
          else if ('data' in response && Array.isArray(response.data)) {
            const rawData = (response as any).data;
            projectList = rawData.map((p: any) => ({
              id: p.id,
              project_name: p.project_name || p.name || '',
              project_number: p.project_number || '',
              client_company_name: p.client_company_name || p.client_name || '',
              client_name: p.client_name || p.client_company_name || '',
              location_city: p.location_city || p.location || '',
              location_state: p.location_state || '',
              submission_state: p.submission_state || p.outcome_state || p.status || '',
              estimated_value: parseFloat(p.estimated_value) || 0,
              assigned_estimator: p.assigned_estimator || '',
              created_at: p.created_at || '',
              updated_at: p.updated_at || '',
              due_date: p.due_date || '',
              outcome_state: p.outcome_state || '',
              bc_sync_status: p.bc_sync_status || 'unknown',
              bc_sync_error: p.bc_sync_error || '',
              project_status: p.project_status || p.status || '',
              status: p.status || p.project_status || '',
              proposal_submitted_at: p.proposal_submitted_at || '',
              submission_date: p.submission_date || '',
              is_archived: Boolean(p.is_archived),
            }));
          }
        }
        
        setProjects(projectList);
        setError(null);
      } catch (err) {
        console.error('Error fetching projects:', err);
        setError(err instanceof Error ? err.message : 'Failed to fetch projects');
        setProjects([]);
      } finally {
        setLoading(false);
      }
    };

    fetchProjects();
  }, [limit]);

  return { projects, loading, error };
};
