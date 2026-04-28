import axios, { AxiosInstance } from 'axios';
import type { ThemeColorConfig } from '../theme';
import type { 
  User, 
  Project, 
  Communication, 
  Estimate, 
  Material, 
  Submittal, 
  DashboardMetrics, 
  ApiResponse 
} from '../types';
import type {
  ProjectSpecVendorGroup,
  QuoteComparisonData,
  RFPVendorQuoteItem,
} from '../types/rfpQuotes';
import type {
  ReportGenerationRequest,
  ReportShareCreateRequest,
} from '../types/reports';
import type {
  GenerateScheduleResponse,
  ProjectSchedule,
  ScheduleTask,
  ScheduleTaskMutationPayload,
} from '../types/schedule';
import type {
  ReportsFilters,
  ReportsOverviewPayload,
  ReportsAiMetricsPayload,
  ReportsPunchStatsPayload,
  ReportsFinancialVariancePayload,
  ReportsBidPerformancePayload,
  ReportsVendorActivityPayload,
  ReportsPredictivePayload,
} from '../types/reports';
import type { GlobalSearchResult } from '../types/search';
import type {
  LeadBid,
  LeadFormPayload,
  LeadListResponse,
  LeadReviewRecord,
} from '../types/lead';
import type {
  ChangeOrder,
  ChangeOrderFormPayload,
  ChangeOrderListResponse,
} from '../types/changeOrder';
import type { PunchItemResolvePayload } from '../types/punchList';

class ApiService {
  private api: AxiosInstance;

  constructor() {
    const browserHost = window.location.hostname;
    const normalizedHost =
      browserHost === '0.0.0.0' || browserHost === '::' || browserHost === '[::]'
        ? 'localhost'
        : browserHost;

    const isDev = !!(import.meta as any)?.env?.DEV;

    const configuredBaseUrl = (import.meta as any)?.env?.VITE_API_BASE_URL;
    const normalizedConfiguredBaseUrl = configuredBaseUrl
      ? (() => {
          const trimmed = String(configuredBaseUrl).trim();
          if (trimmed.startsWith('/')) {
            return trimmed;
          }

          const withProtocol = /^https?:\/\//i.test(trimmed)
            ? trimmed.replace(/\/+$/, '')
            : `https://${trimmed.replace(/^\/\//, '')}`.replace(/\/+$/, '');

          return /\/api(?:\/|$)/i.test(withProtocol) ? withProtocol : `${withProtocol}/api`;
        })()
      : '';

    const apiBaseUrl =
      normalizedConfiguredBaseUrl ||
      (isDev
        ? '/api'
        : `${window.location.protocol}//${normalizedHost}:5000/api`);

    this.api = axios.create({
      baseURL: apiBaseUrl,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add auth token
    this.api.interceptors.request.use(
      (config) => {
        const token = localStorage.getItem('token');
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor for error handling
    this.api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          localStorage.removeItem('token');
          window.location.href = '/login';
        }
        return Promise.reject(error);
      }
    );
  }

  // Authentication
  async login(username: string, password: string): Promise<ApiResponse<{ user: User; token: string }>> {
    const response = await this.api.post('/auth/login', { username, password });
    return response.data;
  }

  async logout(): Promise<ApiResponse<null>> {
    const response = await this.api.post('/auth/logout');
    localStorage.removeItem('token');
    return response.data;
  }

  async getProfile(): Promise<ApiResponse<User>> {
    const response = await this.api.get('/auth/profile');
    return response.data;
  }

  // Projects
  async getProjects(
    stage?: string,
    options?: { limit?: number; offset?: number; timeoutMs?: number; submissionState?: string }
  ): Promise<ApiResponse<Project[]>> {
    const params = new URLSearchParams();
    if (stage) params.append('stage', stage);
    if (typeof options?.limit === 'number') params.append('limit', String(options.limit));
    if (typeof options?.offset === 'number') params.append('offset', String(options.offset));
    if (options?.submissionState) params.append('submission_state', options.submissionState);

    const query = params.toString();
    const url = query ? `/projects?${query}` : '/projects';
    const response = await this.api.get(url, {
      ...(options?.timeoutMs ? { timeout: options.timeoutMs } : {}),
    });
    return response.data;
  }

  async getProjectDashboardSummary(): Promise<ApiResponse<any>> {
    const response = await this.api.get('/projects/dashboard-summary?source=building_connected', { timeout: 30000 });
    return response.data;
  }

  async getProjectDashboardWidgets(limit: number = 25): Promise<ApiResponse<any>> {
    const response = await this.api.get(`/projects/dashboard-widgets?source=building_connected&limit=${limit}`, { timeout: 30000 });
    return response.data;
  }

  async getProject(id: number): Promise<ApiResponse<Project>> {
    const response = await this.api.get(`/projects/${id}`);
    return response.data;
  }

  async createProject(project: Partial<Project>): Promise<ApiResponse<Project>> {
    const response = await this.api.post('/projects', project);
    return response.data;
  }

  async updateProject(id: number, project: Partial<Project>): Promise<ApiResponse<Project>> {
    const response = await this.api.put(`/projects/${id}`, project);
    return response.data;
  }

  async deleteProject(id: number): Promise<ApiResponse<null>> {
    const response = await this.api.delete(`/projects/${id}`);
    return response.data;
  }

  async getProjectsByStatus(status: string): Promise<ApiResponse<Project[]>> {
    const response = await this.api.get(`/projects/status/${status}`);
    return response.data;
  }

  async getWonProjects(filters?: { client?: string; trade_name?: string; market_sector?: string }): Promise<ApiResponse<Project[]>> {
    const params = new URLSearchParams();
    if (filters?.client) params.append('client', filters.client);
    if (filters?.trade_name) params.append('trade_name', filters.trade_name);
    if (filters?.market_sector) params.append('market_sector', filters.market_sector);
    
    const response = await this.api.get(`/projects/won?${params.toString()}`);
    return response.data;
  }

  // Communications
  async getCommunications(): Promise<ApiResponse<Communication[]>> {
    const response = await this.api.get('/communications');
    return response.data;
  }

  async getCommunicationsByProject(projectId: number): Promise<ApiResponse<Communication[]>> {
    const response = await this.api.get(`/communications/project/${projectId}`);
    return response.data;
  }

  async createCommunication(communication: Partial<Communication>): Promise<ApiResponse<Communication>> {
    const response = await this.api.post('/communications', communication);
    return response.data;
  }

  async updateCommunication(id: number, communication: Partial<Communication>): Promise<ApiResponse<Communication>> {
    const response = await this.api.put(`/communications/${id}`, communication);
    return response.data;
  }

  // Estimates
  async getEstimates(): Promise<ApiResponse<Estimate[]>> {
    const response = await this.api.get('/estimates');
    return response.data;
  }

  async getEstimatesByProject(projectId: number): Promise<ApiResponse<Estimate[]>> {
    const response = await this.api.get(`/estimates/project/${projectId}`);
    return response.data;
  }

  async createEstimate(estimate: Partial<Estimate>): Promise<ApiResponse<Estimate>> {
    const response = await this.api.post('/estimates', estimate);
    return response.data;
  }

  async updateEstimate(id: number, estimate: Partial<Estimate>): Promise<ApiResponse<Estimate>> {
    const response = await this.api.put(`/estimates/${id}`, estimate);
    return response.data;
  }

  // Materials
  async getMaterials(): Promise<ApiResponse<Material[]>> {
    const response = await this.api.get('/materials');
    return response.data;
  }

  async createMaterial(material: Partial<Material>): Promise<ApiResponse<Material>> {
    const response = await this.api.post('/materials', material);
    return response.data;
  }

  async updateMaterial(id: number, material: Partial<Material>): Promise<ApiResponse<Material>> {
    const response = await this.api.put(`/materials/${id}`, material);
    return response.data;
  }

  async getMaterialCategories(): Promise<ApiResponse<string[]>> {
    const response = await this.api.get('/materials/categories');
    return response.data;
  }

  // Submittals
  async getSubmittals(): Promise<ApiResponse<Submittal[]>> {
    const response = await this.api.get('/submittals');
    return response.data;
  }

  async getSubmittalsByProject(projectId: number): Promise<ApiResponse<Submittal[]>> {
    try {
      const response = await this.api.get(`/submittals/projects/${projectId}`);
      return response.data;
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        const response = await this.api.get(`/submittals/project/${projectId}`);
        return response.data;
      }
      throw error;
    }
  }

  async createSubmittal(projectId: number, submittal: Partial<Submittal>): Promise<ApiResponse<Submittal>> {
    try {
      const response = await this.api.post(`/submittals/projects/${projectId}`, submittal);
      return response.data;
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        const response = await this.api.post('/submittals', submittal);
        return response.data;
      }
      throw error;
    }
  }

  async updateSubmittal(projectId: number, id: number, submittal: Partial<Submittal>): Promise<ApiResponse<Submittal>> {
    try {
      const response = await this.api.put(`/submittals/projects/${projectId}/${id}`, submittal);
      return response.data;
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        const response = await this.api.put(`/submittals/${id}`, submittal);
        return response.data;
      }
      throw error;
    }
  }

  // Analytics
  async getDashboardMetrics(): Promise<ApiResponse<DashboardMetrics>> {
    const response = await this.api.get('/analytics/dashboard');
    return response.data;
  }

  async getProjectAnalytics(timeRange?: string): Promise<ApiResponse<any>> {
    const params = timeRange ? { timeRange } : {};
    const response = await this.api.get('/analytics/projects', { params });
    return response.data;
  }

  async getRevenueAnalytics(timeRange?: string): Promise<ApiResponse<any>> {
    const params = timeRange ? { timeRange } : {};
    const response = await this.api.get('/analytics/revenue', { params });
    return response.data;
  }

  // Search
  async search(query: string): Promise<ApiResponse<any[]>> {
    const response = await this.api.get(`/search?q=${encodeURIComponent(query)}`);
    return response.data;
  }

  // File upload
  async uploadFile(file: File, projectId?: number): Promise<ApiResponse<string>> {
    const formData = new FormData();
    formData.append('file', file);
    if (projectId) {
      formData.append('projectId', projectId.toString());
    }

    const response = await this.api.post('/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  }

  // Users
  async getUsers(): Promise<ApiResponse<User[]>> {
    const response = await this.api.get('/users');
    return response.data;
  }

  async createUser(user: Partial<User>): Promise<ApiResponse<User>> {
    const response = await this.api.post('/users', user);
    return response.data;
  }

  async updateUser(id: number, user: Partial<User>): Promise<ApiResponse<User>> {
    const response = await this.api.put(`/users/${id}`, user);
    return response.data;
  }

  async deleteUser(id: number): Promise<ApiResponse<null>> {
    const response = await this.api.delete(`/users/${id}`);
    return response.data;
  }

  async getLeads(
    filters?: { client?: string; trade_name?: string },
    options?: { limit?: number; offset?: number; timeoutMs?: number }
  ): Promise<ApiResponse<any[]>> {
    const params = new URLSearchParams();
    if (filters?.client) params.append('client', filters.client);
    if (filters?.trade_name) params.append('trade_name', filters.trade_name);
    if (typeof options?.limit === 'number') params.append('limit', String(options.limit));
    if (typeof options?.offset === 'number') params.append('offset', String(options.offset));
    
    const queryString = params.toString();
    const url = queryString ? `/projects/leads?${queryString}` : '/projects/leads';
    
    const response = await this.api.get(url, {
      ...(options?.timeoutMs ? { timeout: options.timeoutMs } : {}),
    });
    return response.data;
  }

  async getProjectDetails(id: number): Promise<ApiResponse<any>> {
    // Try the individual project endpoint first
    try {
      const response = await this.api.get(`/projects/${id}`);
      return response.data;
    } catch (error) {
      // Fallback to searching in leads data
      const leadsResponse = await this.api.get('/projects/leads');
      const lead = leadsResponse.data.data?.find((l: any) => l.project_id === id || l.id === id);
      
      if (lead) {
        return { success: true, data: lead };
      }
      
      // Try estimates endpoint as well
      const estimatesResponse = await this.api.get('/estimates');
      const estimate = estimatesResponse.data.data?.find((e: any) => e.projectId === id || e.id === id);
      
      if (estimate) {
        return { success: true, data: estimate };
      }
      
      // If not found in any, return error
      return { 
        success: false, 
        message: `Project with ID ${id} not found`,
        data: null 
      };
    }
  }

  // RFIs
  async getRfis(projectId: number): Promise<ApiResponse<any[]>> {
    const response = await this.api.get(`/rfis/project/${projectId}`);
    return response.data;
  }

  async getRfi(id: number): Promise<ApiResponse<any>> {
    const response = await this.api.get(`/rfis/${id}`);
    return response.data;
  }

  async createRfi(rfi: any): Promise<ApiResponse<any>> {
    const response = await this.api.post('/rfis', rfi);
    return response.data;
  }

  async updateRfi(id: number, rfi: any): Promise<ApiResponse<any>> {
    const response = await this.api.put(`/rfis/${id}`, rfi);
    return response.data;
  }

  async deleteRfi(id: number): Promise<ApiResponse<null>> {
    const response = await this.api.delete(`/rfis/${id}`);
    return response.data;
  }

  async updateRfiStatus(id: number, status: string): Promise<ApiResponse<any>> {
    const response = await this.api.patch(`/rfis/${id}/status`, { status });
    return response.data;
  }

  // Specifications
  async getSpecifications(projectId: number): Promise<ApiResponse<any[]>> {
    const response = await this.api.get(`/specifications/project/${projectId}`);
    return response.data;
  }

  async getSpecificationsByDivision(projectId: number, division: number): Promise<ApiResponse<any[]>> {
    const response = await this.api.get(`/specifications/project/${projectId}/division/${division}`);
    return response.data;
  }

  async getSpecification(id: number): Promise<ApiResponse<any>> {
    const response = await this.api.get(`/specifications/${id}`);
    return response.data;
  }

  async createSpecification(specification: any): Promise<ApiResponse<any>> {
    const response = await this.api.post('/specifications', specification);
    return response.data;
  }

  async updateSpecification(id: number, specification: any): Promise<ApiResponse<any>> {
    const response = await this.api.put(`/specifications/${id}`, specification);
    return response.data;
  }

  async deleteSpecification(id: number): Promise<ApiResponse<null>> {
    const response = await this.api.delete(`/specifications/${id}`);
    return response.data;
  }

  async updateSpecificationStatus(id: number, status: string): Promise<ApiResponse<any>> {
    const response = await this.api.patch(`/specifications/${id}/status`, { status });
    return response.data;
  }

  async getSpecificationStats(projectId: number): Promise<ApiResponse<any>> {
    const response = await this.api.get(`/specifications/project/${projectId}/stats`);
    return response.data;
  }

  // Generic HTTP methods for any endpoint
  async get(endpoint: string, config?: any): Promise<any> {
    const response = await this.api.get(endpoint, config);
    return response.data;
  }

  async post(endpoint: string, data?: any, config?: any): Promise<any> {
    const isBcTrigger = endpoint.includes('/bc-integration/trigger-pull');
    const isLeadDecision = /\/projects\/leads\/\d+\/decision/.test(endpoint);
    const requestConfig = {
      ...(config || {}),
      ...(isBcTrigger ? { timeout: 120000 } : {}),
      ...(isLeadDecision ? { timeout: 90000 } : {}),
    };

    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    if (isFormData) {
      const headers = {
        ...((requestConfig as any)?.headers || {}),
        'Content-Type': undefined,
      };
      const response = await this.api.request({
        url: endpoint,
        method: 'post',
        data,
        ...requestConfig,
        headers,
      });
      return response.data;
    }

    const response = await this.api.post(endpoint, data, requestConfig);
    return response.data;
  }

  async put(endpoint: string, data: any): Promise<any> {
    const response = await this.api.put(endpoint, data);
    return response.data;
  }

  async patch(endpoint: string, data: any): Promise<any> {
    const response = await this.api.patch(endpoint, data);
    return response.data;
  }

  async delete(endpoint: string, config?: any): Promise<any> {
    const response = await this.api.delete(endpoint, config);
    return response.data;
  }

  async getBlob(endpoint: string, config?: any): Promise<any> {
    return this.api.get(endpoint, { ...(config || {}), responseType: 'blob' });
  }

  async postBlob(endpoint: string, data?: any, config?: any): Promise<any> {
    return this.api.post(endpoint, data, { ...(config || {}), responseType: 'blob' });
  }

  // Project Files Management
  async getProjectFiles(projectId: string, fileType?: string): Promise<ApiResponse<any[]>> {
    const params = fileType ? `?type=${fileType}` : '';
    const response = await this.api.get(`/projects/${projectId}/files${params}`);
    return response.data;
  }

  async uploadProjectFile(projectId: string, file: File, description?: string): Promise<ApiResponse<any>> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('projectId', projectId);
    if (description) {
      formData.append('description', description);
    }

    const response = await this.api.post(`/projects/${projectId}/files`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  }

  async deleteProjectFile(projectId: string, fileId: string): Promise<ApiResponse<null>> {
    const response = await this.api.delete(`/projects/${projectId}/files/${fileId}`);
    return response.data;
  }

  getFileViewUrl(fileId: string): string {
    return `${this.api.defaults.baseURL}/files/${fileId}/view`;
  }

  getFileDownloadUrl(fileId: string): string {
    return `${this.api.defaults.baseURL}/files/${fileId}/download`;
  }
}

const apiService = new ApiService();

const shouldUseLegacyFallback = (error: any): boolean => {
  const status = error?.response?.status;
  return !status || status === 404 || status === 405;
};

const normalizeApiPath = (path: string): string => {
  if (path.startsWith('/api/')) {
    return path.slice(4);
  }
  if (path === '/api') {
    return '/';
  }
  return path;
};

const getBudgetFallbackPaths = (path: string): string[] => {
  const initializeMatch = path.match(/^\/api\/budgets\/projects\/(\d+)\/initialize$/);
  if (initializeMatch) {
    const projectId = initializeMatch[1];
    return [
      `/api/budgets/project/${projectId}/initialize`,
      `/api/projects/${projectId}/budget/initialize`,
    ];
  }

  const costCodesMatch = path.match(/^\/api\/budgets\/projects\/(\d+)\/costcodes$/);
  if (costCodesMatch) {
    const projectId = costCodesMatch[1];
    return [
      `/api/budgets/project/${projectId}/costcodes`,
      `/api/projects/${projectId}/budget/costcodes`,
    ];
  }

  const projectMatch = path.match(/^\/api\/budgets\/projects\/(\d+)$/);
  if (projectMatch) {
    const projectId = projectMatch[1];
    return [
      `/api/budgets/project/${projectId}`,
      `/api/projects/${projectId}/budget`,
      `/api/projects/${projectId}/budgets`,
    ];
  }

  return [];
};

const requestWithBudgetFallback = async (
  method: 'get' | 'post' | 'put',
  path: string,
  data?: any
) => {
  const callPrimary = () => {
    const normalized = normalizeApiPath(path);
    if (method === 'get') return apiService.get(normalized);
    if (method === 'post') return apiService.post(normalized, data);
    return apiService.put(normalized, data);
  };

  try {
    return await callPrimary();
  } catch (error: any) {
    if (!shouldUseLegacyFallback(error)) {
      throw error;
    }

    const fallbackPaths = getBudgetFallbackPaths(path);
    let lastError: any = error;

    for (const fallbackPath of fallbackPaths) {
      try {
        const normalized = normalizeApiPath(fallbackPath);
        if (method === 'get') return await apiService.get(normalized);
        if (method === 'post') return await apiService.post(normalized, data);
        return await apiService.put(normalized, data);
      } catch (fallbackError: any) {
        if (!shouldUseLegacyFallback(fallbackError)) {
          throw fallbackError;
        }
        lastError = fallbackError;
      }
    }

    throw lastError;
  }
};

const api = {
  get: (path: string) => requestWithBudgetFallback('get', path),
  post: (path: string, data?: any) => requestWithBudgetFallback('post', path, data),
  put: (path: string, data?: any) => requestWithBudgetFallback('put', path, data),
};

export const budgetsApi = {
  getBudgetByProject: (projectId: number) =>
    api.get(`/api/budgets/projects/${projectId}`),

  initializeBudget: (projectId: number, initialData?: any) =>
    api.post(`/api/budgets/projects/${projectId}/initialize`, initialData || {}),

  updateBudget: (projectId: number, updates: any) =>
    api.put(`/api/budgets/projects/${projectId}`, updates),

  getBudgetByCostCodes: (projectId: number) =>
    api.get(`/api/budgets/projects/${projectId}/costcodes`),
};

export const officesApi = {
  list: () => apiService.get('/offices'),
  create: (data: any) => apiService.post('/offices', data),
  update: (officeId: number, data: any) => apiService.put(`/offices/${officeId}`, data),
  delete: (officeId: number) => apiService.delete(`/offices/${officeId}`),
};

export const materialsApi = {
  list: (filters?: any) => apiService.get('/materials', { params: filters }),
  getById: (materialId: number) => apiService.get(`/materials/${materialId}`),
  create: (data: any) => apiService.post('/materials', data),
  update: (materialId: number, data: any) => apiService.put(`/materials/${materialId}`, data),
  delete: (materialId: number) => apiService.delete(`/materials/${materialId}`),
  importCsv: (formData: FormData) => apiService.post('/materials/import', formData),
};

export const reportsApi = {
  listReports: () => apiService.get('/reports/list'),
  listTemplates: () => apiService.get('/reports/templates'),
  getTemplate: (templateId: string) => apiService.get(`/reports/templates/${templateId}`),
  saveTemplate: (templateId: string, payload: ReportGenerationRequest & { template_format?: 'html' | 'layout_json' }) =>
    apiService.put(`/reports/templates/${templateId}`, payload),
  resetTemplate: (templateId: string) => apiService.delete(`/reports/templates/${templateId}`),
  downloadPurchaseOrderPDF: (poId: number) =>
    apiService.getBlob(`/reports/purchase_orders/${poId}/pdf`),
  downloadEstimateQuotePDF: (estimateId: number) =>
    apiService.getBlob(`/reports/estimates/${estimateId}/quote-pdf`),
  generateDynamicReport: (
    reportType: string,
    referenceId: number,
    payload?: ReportGenerationRequest
  ) => apiService.postBlob(`/reports/generate/${reportType}/${referenceId}`, payload || {}),
  generateDynamicReportExcel: (
    reportType: string,
    referenceId: number,
    payload?: ReportGenerationRequest
  ) => apiService.postBlob(`/reports/generate/${reportType}/${referenceId}/excel`, payload || {}),
  previewDynamicReport: (
    reportType: string,
    referenceId: number,
    payload?: ReportGenerationRequest
  ) => apiService.post(`/reports/generate/${reportType}/${referenceId}`, { ...(payload || {}), preview_only: true }),
  createShareLink: (
    reportType: string,
    referenceId: number,
    payload?: ReportShareCreateRequest
  ) => apiService.post(`/reports/${reportType}/${referenceId}/share`, payload || {}),
  listMyShareLinks: () => apiService.get('/reports/shares'),
  getSharedReport: (token: string, payload?: { password?: string }) =>
    apiService.get(`/reports/share/${token}`, { params: payload || {} }),
  downloadSharedReportPdf: (token: string, payload?: { password?: string }) =>
    apiService.getBlob(`/reports/share/${token}/pdf`, { params: payload || {} }),
  downloadSharedReportExcel: (token: string, payload?: { password?: string }) =>
    apiService.getBlob(`/reports/share/${token}/excel`, { params: payload || {} }),
  generateBidPackage: (
    projectId: number,
    payload?: { rfp_ids?: number[]; rfp_id?: number; include_takeoffs?: boolean; include_drawings?: boolean; notes?: string }
  ) => apiService.postBlob(`/reports/bid-package/${projectId}`, payload || {}),
  getOverview: (params?: ReportsFilters) => apiService.get('/reports/overview', { params }),
  downloadOverviewCsv: (params?: ReportsFilters) => apiService.getBlob('/reports/overview.csv', { params }),
  getAiMetrics: (params?: ReportsFilters) => apiService.get('/reports/ai-metrics', { params }),
  downloadAiMetricsCsv: (params?: ReportsFilters) => apiService.getBlob('/reports/ai-metrics.csv', { params }),
  getPunchListStats: (params?: ReportsFilters) => apiService.get('/reports/punch-list-stats', { params }),
  downloadPunchListStatsCsv: (params?: ReportsFilters) => apiService.getBlob('/reports/punch-list-stats.csv', { params }),
  getFinancialVariance: (params?: ReportsFilters) => apiService.get('/reports/financial-variance', { params }),
  downloadFinancialVarianceCsv: (params?: ReportsFilters) => apiService.getBlob('/reports/financial-variance.csv', { params }),
  getBidPerformance: (params?: ReportsFilters) => apiService.get('/reports/bid-performance', { params }),
  downloadBidPerformanceCsv: (params?: ReportsFilters) => apiService.getBlob('/reports/bid-performance.csv', { params }),
  getVendorActivity: (params?: ReportsFilters) => apiService.get('/reports/vendor-activity', { params }),
  downloadVendorActivityCsv: (params?: ReportsFilters) => apiService.getBlob('/reports/vendor-activity.csv', { params }),
  getPredictive: (params?: ReportsFilters) => apiService.get('/reports/predictive', { params }),
};

export const searchApi = {
  global: (params: { q?: string; limit?: number; type?: string | string[] }) =>
    apiService.get('/search', { params }) as Promise<{ success: boolean; data: GlobalSearchResult[]; count: number; query: string }>,
};

export const submittalsApi = {
  getByProject: async (projectId: number) => {
    try {
      return await apiService.get(`/submittals/projects/${projectId}`);
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        return apiService.get(`/submittals/project/${projectId}`);
      }
      throw error;
    }
  },

  getDetail: async (projectId: number, submittalId: number) => {
    try {
      return await apiService.get(`/submittals/projects/${projectId}/${submittalId}`);
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        return apiService.get(`/submittals/${submittalId}`);
      }
      throw error;
    }
  },

  create: async (projectId: number, data: any) => {
    try {
      return await apiService.post(`/submittals/projects/${projectId}`, data);
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        return apiService.post('/submittals', data);
      }
      throw error;
    }
  },

  update: async (projectId: number, submittalId: number, data: any) => {
    try {
      return await apiService.put(`/submittals/projects/${projectId}/${submittalId}`, data);
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        return apiService.put(`/submittals/${submittalId}`, data);
      }
      throw error;
    }
  },

  delete: async (projectId: number, submittalId: number) => {
    try {
      return await apiService.delete(`/submittals/projects/${projectId}/${submittalId}`);
    } catch (error: any) {
      const status = error?.response?.status;
      if (!status || status === 404 || status === 405) {
        return apiService.delete(`/submittals/${submittalId}`);
      }
      throw error;
    }
  },

  autoGenerate: async (projectId: number, options?: { preview_only?: boolean; limit_per_code?: number }) => {
    return apiService.post(`/submittals/projects/${projectId}/auto-generate`, options || {});
  },
};

export const usersApi = {
  list: () => apiService.get('/users'),
  getById: (userId: number) => apiService.get(`/users/${userId}`),
  create: (data: any) => apiService.post('/users', data),
  update: (userId: number, data: any) => apiService.put(`/users/${userId}`, data),
  delete: (userId: number) => apiService.delete(`/users/${userId}`),
  updatePermissions: (userId: number, permissions: any) =>
    apiService.put(`/users/${userId}/permissions`, permissions),
  resetPassword: (userId: number, newPassword: string) =>
    apiService.post(`/users/${userId}/reset-password`, { new_password: newPassword }),
};

export const aiApi = {
  chat: (payload: {
    message: string;
    project_id?: number;
    provider?: 'xai' | 'local';
    mode?: 'general' | 'construction_review' | 'code_assistant';
    images?: Array<{ data_url: string; name?: string; mime_type?: string }>;
    stream?: boolean;
  }) =>
    api.post('/api/ai/chat', payload),

  /**
   * Dedicated "Review This Drawing" call – always uses provider=local,
   * mode=construction_review.  Streams via SSE when stream=true.
   */
  reviewDrawing: (payload: {
    image_data_url: string;
    drawing_id?: number;
    drawing_label?: string;
    user_message?: string;
    stream?: boolean;
  }) =>
    api.post('/api/ai/review-drawing', payload),

  /** GET /api/ai/status – checks if the local llama.cpp server is reachable. */
  getStatus: () => api.get('/api/ai/status'),

  /** POST /api/ai/save-review – persist an AI review as a drawing annotation. */
  saveReview: (payload: { drawing_id: number; review_text: string; drawing_label?: string }) =>
    api.post('/api/ai/save-review', payload),

  /** PUT /api/drawings/:project_id/:drawing_id – rename or update drawing metadata. */
  renameDrawing: (payload: {
    project_id: number;
    drawing_id: number;
    drawing_name?: string;
    drawing_number?: string;
    revision?: string;
    discipline?: string;
  }) =>
    api.put(`/api/drawings/${payload.project_id}/${payload.drawing_id}`, {
      drawing_name: payload.drawing_name,
      drawing_number: payload.drawing_number,
      revision: payload.revision,
      discipline: payload.discipline,
    }),

  /** Multipart chat call for Grok file attachments (PDF/TXT/CSV/etc). */
  chatWithFiles: (formData: FormData) => apiService.post('/ai/chat', formData),

  chatStream: async (
    payload: {
      message: string;
      project_id?: number;
      provider?: 'xai' | 'local';
      mode?: 'general' | 'construction_review' | 'code_assistant';
      images?: Array<{ data_url: string; name?: string; mime_type?: string }>;
      stream?: boolean;
    },
    handlers: {
      onChunk?: (chunk: string) => void;
      onDone?: (fullReply: string) => void;
      onError?: (message: string) => void;
    } = {}
  ) => {
    const token = localStorage.getItem('token');
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...payload, stream: true }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `AI stream request failed (${response.status})`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream')) {
      const json = await response.json();
      const fallbackReply = json?.reply || json?.message || '';
      if (fallbackReply) handlers.onDone?.(String(fallbackReply));
      return;
    }

    if (!response.body) {
      throw new Error('Streaming response body is not available.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullReply = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() || '';

      for (const eventBlock of events) {
        const dataLines = eventBlock
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.replace(/^data:\s?/, ''));
        if (!dataLines.length) continue;

        const eventData = dataLines.join('');
        if (!eventData) continue;

        let streamError = '';
        try {
          const payloadJson = JSON.parse(eventData);
          if (payloadJson?.type === 'chunk' && payloadJson?.delta) {
            const chunk = String(payloadJson.delta);
            fullReply += chunk;
            handlers.onChunk?.(chunk);
          } else if (payloadJson?.type === 'done') {
            const doneReply = String(payloadJson.reply || fullReply || '');
            handlers.onDone?.(doneReply);
            return;
          } else if (payloadJson?.type === 'error') {
            streamError = String(payloadJson.error || 'Streaming failed.');
            handlers.onError?.(streamError);
          }
        } catch {
          // Ignore malformed event lines and continue stream processing.
        }

        if (streamError) {
          throw new Error(streamError);
        }
      }
    }

    if (fullReply) {
      handlers.onDone?.(fullReply);
    }
  },
};

// ─── Report Builder API (drag-and-drop layout CRUD + AI tool dispatch) ───────
export const reportBuilderApi = {
  list: (projectId?: number) =>
    apiService.get(`/reports/builder${projectId ? `?project_id=${projectId}` : ''}`),
  get: (id: number) => apiService.get(`/reports/builder/${id}`),
  create: (data: { name: string; description?: string; layout?: any[]; widgets?: Record<string, any>; project_id?: number | null }) =>
    apiService.post('/reports/builder', data),
  update: (id: number, data: { name?: string; description?: string; layout?: any[]; widgets?: Record<string, any> }) =>
    apiService.put(`/reports/builder/${id}`, data),
  delete: (id: number) => apiService.delete(`/reports/builder/${id}`),
  /** Dispatch an AI tool call (add/remove/rename widget, save layout, fetch reviews) */
  aiTool: (tool: string, params: Record<string, any>) =>
    apiService.post('/reports/builder/ai-tool', { tool, params }),
};

export const aiTemplatesApi = {
  list: (params?: { project_id?: number; task_type?: string }) =>
    apiService.get('/ai/templates', { params }),
  getById: (templateId: number) => apiService.get(`/ai/templates/${templateId}`),
  create: (data: any) => apiService.post('/ai/templates', data),
  update: (templateId: number, data: any) => apiService.put(`/ai/templates/${templateId}`, data),
  delete: (templateId: number) => apiService.delete(`/ai/templates/${templateId}`),
  useTemplate: (data: { project_id: number; template_id: number; variables?: Record<string, any> }) =>
    apiService.post('/ai/grok/use-template', data),
};

export const aiAgentApi = {
  run: (data: { message: string; session_id?: string; project_id?: number; project_ids?: string[]; unit_prices?: Record<string, any> }) =>
    apiService.post('/ai/grok/agent', data),
  listSyncProjects: (params?: { enabled_only?: boolean }) =>
    apiService.get('/ai/sync-projects', { params }),
  listRecentBatchReports: (params?: { limit?: number }) =>
    apiService.get('/ai/batch-reports/recent', { params }),
};

export const workflowsApi = {
  list: () => api.get('/api/workflows'),
  update: (ruleId: number, data: any) => api.put(`/api/workflows/${ruleId}`, data),
};

export const scheduleApi = {
  getProjectSchedule: (projectId: number) => apiService.get(`/projects/${projectId}/schedule`) as Promise<{ success: boolean; data: ProjectSchedule | null }>,
  generateFromAi: (projectId: number) => apiService.post(`/projects/${projectId}/schedule/generate-from-ai`, {}) as Promise<{ success: boolean; data: GenerateScheduleResponse }>,
  exportJson: (projectId: number) => apiService.get(`/projects/${projectId}/schedule/export/json`) as Promise<{ success: boolean; data: ProjectSchedule }>,
  listTasks: (projectId: number) => apiService.get(`/projects/${projectId}/schedule/tasks`) as Promise<{ success: boolean; data: ScheduleTask[] }>,
  createTask: (projectId: number, payload: ScheduleTaskMutationPayload) => apiService.post(`/projects/${projectId}/schedule/tasks`, payload) as Promise<{ success: boolean; data: ScheduleTask }>,
  updateTask: (projectId: number, taskId: number, payload: Partial<ScheduleTaskMutationPayload>) => apiService.patch(`/projects/${projectId}/schedule/tasks/${taskId}`, payload) as Promise<{ success: boolean; data: ScheduleTask }>,
  deleteTask: (projectId: number, taskId: number) => apiService.delete(`/projects/${projectId}/schedule/tasks/${taskId}`) as Promise<{ success: boolean; message?: string }>,
  getOverview: () => apiService.get('/projects/schedule/overview') as Promise<{ success: boolean; data: { upcoming_tasks: ScheduleTask[]; summary: { upcoming_count: number; delayed_project_count: number } } }>,
};

export const activityApi = {
  list: (params?: { limit?: number; project_id?: number; entity_type?: string; action_type?: string }) =>
    apiService.get('/activity', { params }),
};

export const feedbackApi = {
  create: (payload: {
    message: string;
    subject?: string;
    severity?: 'info' | 'minor' | 'major' | 'critical';
    page_url?: string;
    project_id?: number | null;
    environment?: string;
    app_mode?: string;
  }) => apiService.post('/beta-feedback', payload) as Promise<{ success: boolean; data?: { id: number; created_at: string }; message?: string }>,
};

export const leadsApi = {
  list: (params?: {
    status?: string;
    gc_company_id?: number;
    due_date_from?: string;
    due_date_to?: string;
    search?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }) => apiService.get('/leads', { params }) as Promise<LeadListResponse>,
  getById: (leadId: number) => apiService.get(`/leads/${leadId}`) as Promise<{ success: boolean; data: LeadBid }>,
  create: (data: LeadFormPayload | any) => apiService.post('/leads', data) as Promise<{ success: boolean; data: { id: number; leadNumber: string; status: string } }>,
  update: (leadId: number, data: Partial<LeadFormPayload> | any) => apiService.put(`/leads/${leadId}`, data),
  updateStatus: (leadId: number, data: { status: string; note?: string }) => apiService.post(`/leads/${leadId}/status`, data),
  runAiReview: (leadId: number) => apiService.post(`/leads/${leadId}/ai-review`, {}) as Promise<{ success: boolean; data: any }>,
  importBuildingConnected: (data?: any) => apiService.post('/leads/import-buildingconnected', data || {}),
  getReviews: (leadId: number) =>
    apiService.get('/activity', { params: { entity_type: 'lead', action_type: 'lead_ai_review_saved', limit: 20, lead_id: leadId } }) as Promise<{ success: boolean; data: LeadReviewRecord[] }>,
};

export const changeOrdersApi = {
  listByProject: (projectId: number, params?: { status?: string }) =>
    apiService.get(`/change-orders/project/${projectId}`, { params }) as Promise<ChangeOrderListResponse>,
  getById: (changeOrderId: number) => apiService.get(`/change-orders/${changeOrderId}`) as Promise<{ success: boolean; data: ChangeOrder }>,
  createByProject: (projectId: number, data: ChangeOrderFormPayload | any) =>
    apiService.post(`/change-orders/project/${projectId}`, data) as Promise<{ success: boolean; data: ChangeOrder }>,
  update: (changeOrderId: number, data: Partial<ChangeOrderFormPayload> | any) =>
    apiService.put(`/change-orders/${changeOrderId}`, data) as Promise<{ success: boolean; data: ChangeOrder }>,
  delete: (changeOrderId: number) => apiService.delete(`/change-orders/${changeOrderId}`),
  createFromAiReview: (data: { annotation_id: number; title?: string; project_id?: number; lead_bid_id?: number | null; revised_amount?: number; original_amount?: number; reason?: Record<string, any>; line_item_changes?: any[]; status?: string }) =>
    apiService.post('/change-orders/from-ai-review', data) as Promise<{ success: boolean; data: ChangeOrder; message?: string }>,
  updateFromAiReview: (changeOrderId: number, data: { annotation_id: number; title?: string; revised_amount?: number; original_amount?: number; reason?: Record<string, any>; line_item_changes?: any[]; status?: string }) =>
    apiService.post(`/change-orders/${changeOrderId}/from-ai-review`, data) as Promise<{ success: boolean; data: ChangeOrder; message?: string }>,
};

export const projectsApi = {
  getAIInsights: (projectId: number) => apiService.get(`/projects/${projectId}/ai-insights`),
  regenerateSubmittals: (projectId: number) => apiService.post(`/projects/${projectId}/regenerate-submittals`),
  regenerateEstimates: (projectId: number) => apiService.post(`/projects/${projectId}/regenerate-estimates`),
  getSpecVendors: (projectId: number) =>
    apiService.get(`/projects/${projectId}/spec-vendors`) as Promise<{ success: boolean; data: ProjectSpecVendorGroup[]; message?: string }>,
  saveSpecVendors: (
    projectId: number,
    payload: {
      replace?: boolean;
      spec_vendors?: Array<{
        project_job_cost_code_id: number;
        contact_id: number;
        status?: 'approved' | 'preferred' | 'disqualified';
        notes?: string;
      }>;
      groups?: Array<{
        project_job_cost_code_id: number;
        vendors: Array<{
          contact_id: number;
          status?: 'approved' | 'preferred' | 'disqualified';
          notes?: string;
        }>;
      }>;
    }
  ) => apiService.post(`/projects/${projectId}/spec-vendors`, payload) as Promise<{ success: boolean; data: ProjectSpecVendorGroup[]; message?: string }>,
};

export const contactsApi = {
  // Companies
  listCompanies: (filters?: any) => {
    const normalizedFilters = { ...(filters || {}) };
    if (Array.isArray(normalizedFilters.type)) {
      normalizedFilters.type = normalizedFilters.type.join(',');
    }
    return apiService.get('/companies', { params: normalizedFilters });
  },
  getCompany: (companyId: number) => apiService.get(`/companies/${companyId}`),
  createCompany: (data: any) => apiService.post('/companies', data),
  updateCompany: (companyId: number, data: any) => apiService.put(`/companies/${companyId}`, data),
  getCompanyPortal: (companyId: number) => apiService.get(`/companies/${companyId}/portal`),
  inviteCompanyPortal: (companyId: number, data?: { regenerate_token?: boolean; note?: string }) =>
    apiService.post(`/companies/${companyId}/portal/invite`, data || {}),
  disableCompanyPortal: (companyId: number) => apiService.post(`/companies/${companyId}/portal/disable`, {}),

  // Contacts (people)
  listContacts: (filters?: any) => {
    const normalizedFilters = { ...(filters || {}) };
    if (Array.isArray(normalizedFilters.type)) {
      normalizedFilters.type = normalizedFilters.type.join(',');
    }
    return apiService.get('/contacts', { params: normalizedFilters });
  },
  getContact: (contactId: number) => apiService.get(`/contacts/${contactId}`),
  createContact: (data: any) => apiService.post('/contacts', data),
  updateContact: (contactId: number, data: any) => apiService.put(`/contacts/${contactId}`, data),
  deleteContact: (contactId: number) => apiService.delete(`/contacts/${contactId}`),

  // Search contacts (for link-existing picker, excludes already-linked if exclude_project provided)
  searchContacts: (q: string, excludeProject?: number) =>
    apiService.get('/contacts/search', { params: { q, ...(excludeProject ? { exclude_project: excludeProject } : {}) } }),

  // Project-scoped contacts (junction table)
  listProjectContacts: (projectId: number) =>
    apiService.get(`/contacts/projects/${projectId}/contacts`),
  addContactToProject: (projectId: number, data: {
    contact_id?: number;
    first_name?: string; last_name?: string; email?: string; phone?: string; mobile?: string;
    company_id?: number; contact_type?: string; job_title?: string; is_employee?: boolean;
    project_role?: string; is_primary?: boolean; link_notes?: string;
  }) => apiService.post(`/contacts/projects/${projectId}/contacts`, data),
  updateProjectContact: (projectId: number, contactId: number, data: { project_role?: string; is_primary?: boolean; link_notes?: string }) =>
    apiService.put(`/contacts/projects/${projectId}/contacts/${contactId}`, data),
  removeContactFromProject: (projectId: number, contactId: number) =>
    apiService.delete(`/contacts/projects/${projectId}/contacts/${contactId}`),

  // Backward-compatible aliases
  list: (filters?: any) => contactsApi.listContacts(filters),
  getById: (contactId: number) => contactsApi.getContact(contactId),
  create: (data: any) => contactsApi.createContact(data),
  update: (contactId: number, data: any) => contactsApi.updateContact(contactId, data),
  delete: (contactId: number) => contactsApi.deleteContact(contactId),
};

export const onboardingApi = {
  list: (params?: { status?: string; contact_id?: number; project_id?: number }) =>
    apiService.get('/onboardings', { params }),
  getById: (onboardingId: number) =>
    apiService.get(`/onboardings/${onboardingId}`),
  create: (data: any) =>
    apiService.post('/onboardings', data),
  update: (onboardingId: number, data: any) =>
    apiService.put(`/onboardings/${onboardingId}`, data),
  listQuestions: () =>
    apiService.get('/onboarding-questions'),
  saveAnswers: (onboardingId: number, data: any) =>
    apiService.post(`/onboardings/${onboardingId}/answers`, data),
  upsertDocument: (onboardingId: number, data: any) =>
    apiService.post(`/onboardings/${onboardingId}/documents`, data),
  generateLink: (onboardingId: number, daysValid = 30) =>
    apiService.post(`/onboardings/${onboardingId}/generate-link`, { days_valid: daysValid }),
  getFormMapping: (onboardingId: number, formType: 'i9' | 'w4' | 'ca_de4') =>
    apiService.get(`/onboardings/${onboardingId}/forms/mapping`, { params: { form_type: formType } }),
  generatePrefillPdf: (onboardingId: number, formType: 'i9' | 'w4' | 'ca_de4') =>
    apiService.post(`/onboardings/${onboardingId}/forms/generate`, { form_type: formType }),
  downloadGeneratedForm: (onboardingId: number, fileName: string) =>
    apiService.getBlob(`/onboardings/${onboardingId}/forms/download/${encodeURIComponent(fileName)}`),
};

/** Public-facing (no auth required) — used by the new-hire onboarding portal at /onboard/:token */
export const publicOnboardingApi = {
  getByToken: (token: string) =>
    apiService.get(`/onboarding/public/${token}`),
  saveStep: (token: string, step: string, data: Record<string, any>) =>
    apiService.put(`/onboarding/public/${token}/step`, { step, data }),
  getFormMapping: (token: string, formType: 'i9' | 'w4' | 'ca_de4') =>
    apiService.get(`/onboarding/public/${token}/forms/mapping`, { params: { form_type: formType } }),
  generatePrefillPdf: (token: string, formType: 'i9' | 'w4' | 'ca_de4') =>
    apiService.post(`/onboarding/public/${token}/forms/generate`, { form_type: formType }),
  downloadGeneratedForm: (token: string, fileName: string) =>
    apiService.getBlob(`/onboarding/public/${token}/forms/download/${encodeURIComponent(fileName)}`),
  uploadDocument: (token: string, formData: FormData) =>
    apiService.post(`/onboarding/public/${token}/documents`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  sign: (token: string, documentType: string, signatureData: string) =>
    apiService.post(`/onboarding/public/${token}/sign`, {
      document_type: documentType,
      signature_data: signatureData,
    }),
  complete: (token: string, notes?: string) =>
    apiService.post(`/onboarding/public/${token}/complete`, { notes: notes || '' }),
};

export const hrApi = {
  listEmployees: (params?: {
    q?: string;
    status?: string;
    department?: string;
    hire_date_from?: string;
    hire_date_to?: string;
    include_inactive?: boolean;
  }) => apiService.get('/hr/employees', { params }),
  getEmployee: (employeeId: number) => apiService.get(`/hr/employees/${employeeId}`),
  createEmployee: (data: any) => apiService.post('/hr/employees', data),
  quickAddEmployee: (data: any) => apiService.post('/hr/employees/quick-add', data),
  updateEmployee: (employeeId: number, data: any) => apiService.put(`/hr/employees/${employeeId}`, data),
  uploadDocument: (employeeId: number, formData: FormData) =>
    apiService.post(`/hr/employees/${employeeId}/documents`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  deleteDocument: (employeeId: number, filename: string) =>
    apiService.delete(`/hr/employees/${employeeId}/documents/${encodeURIComponent(filename)}`),
  /** Returns a URL to open/download a stored document directly via bearer token. */
  getDocumentUrl: (employeeId: number, filename: string): string => {
    const token = localStorage.getItem('token') || '';
    const base = (import.meta as any)?.env?.VITE_API_BASE_URL || '/api';
    return `${base}/hr/employees/${employeeId}/documents/${encodeURIComponent(filename)}?token=${encodeURIComponent(token)}`;
  },
};

export const vendorsApi = {
  getPerformance: (params?: { days?: number; project_id?: number }) =>
    apiService.get('/vendors/performance', { params }),
};

export const themeSettingsApi = {
  get: () => apiService.get('/settings/theme'),
  save: (colors: ThemeColorConfig) => apiService.post('/settings/theme', { colors }),
};

export const rfpsApi = {
  list: (params?: { status?: string; q?: string; project_id?: number }) =>
    apiService.get('/rfps', { params }),
  getById: (rfpId: number) =>
    apiService.get(`/rfps/${rfpId}`),
  create: (data: any) =>
    apiService.post('/rfps', data),
  update: (rfpId: number, data: any) =>
    apiService.put(`/rfps/${rfpId}`, data),
  send: (rfpId: number) =>
    apiService.post(`/rfps/${rfpId}/send`, {}),
  resendFailed: (rfpId: number) =>
    apiService.post(`/rfps/${rfpId}/resend-failed`, {}),
  processRetryQueue: (payload?: { rfp_id?: number; limit?: number }) =>
    apiService.post('/rfps/retry-queue/process', payload || {}),
  comparison: (rfpId: number) =>
    apiService.get(`/rfps/${rfpId}/comparison`),
  getQuotes: (rfpId: number) =>
    apiService.get(`/rfps/${rfpId}/quotes`) as Promise<{ success: boolean; data: { rfp: any; quote_items: RFPVendorQuoteItem[] } }>,
  saveQuotes: (
    rfpId: number,
    payload: {
      quote_items: Array<{
        rfp_line_item_id: number;
        contact_id: number;
        unit_price?: number | null;
        quantity?: number;
        lead_time_days?: number | null;
        notes?: string;
        is_no_bid?: boolean;
      }>;
    }
  ) => apiService.post(`/rfps/${rfpId}/quotes`, payload) as Promise<{ success: boolean; data: { quote_items: RFPVendorQuoteItem[] }; message?: string }>,
  getComparisonData: (rfpId: number) =>
    apiService.get(`/rfps/${rfpId}/comparison`) as Promise<{ success: boolean; data: QuoteComparisonData }>,
  exportCsv: (rfpId: number) =>
    apiService.getBlob(`/rfps/${rfpId}/export.csv`),
  getAttachmentBlob: (attachmentPath: string, token: string) =>
    apiService.getBlob(`${attachmentPath}?token=${encodeURIComponent(token)}`),
  searchVendors: (q: string) =>
    apiService.get('/rfps/vendors/search', { params: { q } }),
  listProjectTakeoffs: (projectId: number, params?: { estimate_id?: number; q?: string }) =>
    apiService.get(`/rfps/projects/${projectId}/takeoffs`, { params }),

  // Public token-based endpoints (no auth header required in backend)
  getPublicByToken: (token: string) =>
    apiService.get(`/rfps/public/token/${token}`),
  submitPublicByToken: (token: string, formData: FormData) =>
    apiService.post(`/rfps/public/token/${token}/submit`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
};

export const vendorPortalApi = {
  getDashboard: (token: string) =>
    apiService.get(`/vendor-portal/token/${token}`),
  getRfp: (token: string, rfpVendorId: number) =>
    apiService.get(`/vendor-portal/token/${token}/rfps/${rfpVendorId}`),
  submitQuote: (token: string, rfpVendorId: number, formData: FormData) =>
    apiService.post(`/vendor-portal/token/${token}/rfps/${rfpVendorId}/quote`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  listDocuments: (token: string) =>
    apiService.get(`/vendor-portal/token/${token}/documents`),
  listMessages: (token: string) =>
    apiService.get(`/vendor-portal/token/${token}/messages`),
  createMessage: (
    token: string,
    payload: {
      rfp_id?: number | null;
      rfp_vendor_id?: number | null;
      subject?: string;
      message: string;
      message_type?: string;
      attachments?: Array<Record<string, any>>;
    }
  ) => apiService.post(`/vendor-portal/token/${token}/messages`, payload),
  listAttachments: (token: string, rfpVendorId: number) =>
    apiService.get(`/vendor-portal/token/${token}/rfp-vendors/${rfpVendorId}/attachments`),
};

export const qualityApi = {
  listProjectPunchItems: (projectId: number, params?: { status?: string; severity?: string; trade?: string; assigned_company_id?: number; include_deleted?: boolean }) =>
    apiService.get(`/projects/${projectId}/punch-list`, { params }),
  createProjectPunchItems: (projectId: number, payload: any) =>
    apiService.post(`/projects/${projectId}/punch-items`, payload),
  updatePunchItem: (punchItemId: number, payload: any) =>
    apiService.patch(`/punch-items/${punchItemId}`, payload),
  resolvePunchItem: (punchItemId: number, payload: PunchItemResolvePayload | FormData) =>
    payload instanceof FormData
      ? apiService.post(`/punch-items/${punchItemId}/resolve`, payload, { headers: { 'Content-Type': 'multipart/form-data' } })
      : apiService.post(`/punch-items/${punchItemId}/resolve`, payload),
  createPunchItemsFromPhoto: (formData: FormData) =>
    apiService.post('/punch-items/from-photo', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  createPunchItemsFromAiReview: (payload: { ai_review_id: number; project_id?: number; lead_bid_id?: number; change_order_id?: number; create_items?: boolean }) =>
    apiService.post('/punch-items/from-ai-review', payload),
  listVendorPunchItems: (token: string) =>
    apiService.get(`/vendor-portal/token/${token}/punch-items`),
  resolveVendorPunchItem: (token: string, punchItemId: number, payload: PunchItemResolvePayload | FormData) =>
    payload instanceof FormData
      ? apiService.patch(`/vendor-portal/token/${token}/punch-items/${punchItemId}`, payload, { headers: { 'Content-Type': 'multipart/form-data' } })
      : apiService.patch(`/vendor-portal/token/${token}/punch-items/${punchItemId}`, payload),
};

export default apiService;
