export interface SourceItem {
  n: number;
  title: string;
  source_url: string;
  license: string;
  lang: 'fr' | 'en' | 'ar';
  snippet: string;
}

export interface SourcesMessage {
  type: 'sources';
  answer_id: string;
  items: SourceItem[];
}