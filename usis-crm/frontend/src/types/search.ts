export interface GlobalSearchResult {
  id: string;
  entity_id?: string | number;
  type: string;
  group: string;
  title: string;
  subtitle: string;
  url: string;
  relevance: number;
  metadata?: Record<string, any>;
}
