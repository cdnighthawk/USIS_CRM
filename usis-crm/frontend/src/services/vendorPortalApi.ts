import apiService from './api';

export const vendorPortalApi = {
  getDashboard: (token: string) => apiService.get(`/vendor-portal/token/${token}`),
  getRfp: (token: string, rfpVendorId: number) => apiService.get(`/vendor-portal/token/${token}/rfps/${rfpVendorId}`),
  submitQuote: (token: string, rfpVendorId: number, formData: FormData) =>
    apiService.post(`/vendor-portal/token/${token}/rfps/${rfpVendorId}/quote`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  listDocuments: (token: string) => apiService.get(`/vendor-portal/token/${token}/documents`),
  listMessages: (token: string) => apiService.get(`/vendor-portal/token/${token}/messages`),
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
