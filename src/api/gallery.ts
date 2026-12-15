import { type MermaidRenderConfig } from '../MermaidViewer';
import { normalizeRenderConfig, isPublicConfig } from '../config/mermaid-config';

export interface GalleryDiagramSummary {
  id: string;
  title: string;
  description: string;
  tags: string[];
  previewCode: string;
  createdAt: number;
  updatedAt: number;
}

export interface GalleryDiagramDetail {
  id: string;
  title: string;
  description: string;
  tags: string[];
  code: string;
  config: MermaidRenderConfig;
  createdAt: number;
  updatedAt: number;
}

interface GalleryListResponse {
  items: GalleryDiagramSummary[];
  page: number;
  limit: number;
  hasMore: boolean;
}

interface GalleryCreateResponse {
  id: string;
  shareUrl: string;
}

interface GalleryDetailResponse {
  item: GalleryDiagramDetail;
}

async function expectOk<T>(response: Response, publishing = false): Promise<T> {
  if (!response.ok) {
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After')) || 60;
      throw new Error(`Too many requests. Try again in ${seconds} seconds.`);
    }
    if (response.status >= 500 && publishing) throw new Error('Gallery service unavailable. Please try again later.');
    let message = `Request failed (${response.status})`;
    try {
      const payload = await response.json() as { error?: string };
      if (typeof payload?.error === 'string' && payload.error) {
        message = payload.error;
      }
    } catch {
      // no-op
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export async function listGalleryDiagrams(params?: { q?: string; tag?: string; page?: number; limit?: number }) {
  const url = new URL('/api/gallery', window.location.origin);
  if (params?.q) url.searchParams.set('q', params.q);
  if (params?.tag) url.searchParams.set('tag', params.tag);
  if (params?.page) url.searchParams.set('page', String(params.page));
  if (params?.limit) url.searchParams.set('limit', String(params.limit));

  const response = await fetch(url.toString());
  return expectOk<GalleryListResponse>(response);
}

export async function getGalleryDiagram(id: string) {
  const response = await fetch(`/api/diagrams/${encodeURIComponent(id)}`);
  const payload = await expectOk<GalleryDetailResponse>(response);
  return { ...payload.item, config: normalizeRenderConfig(payload.item.config) };
}

export async function publishDiagramToGallery(input: {
  title: string;
  description?: string;
  tags?: string[];
  code: string;
  config: MermaidRenderConfig;
}) {
  if (!isPublicConfig(input.config)) throw new Error('Invalid strict diagram configuration');
  const response = await fetch('/api/diagrams', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(input),
  }).catch(() => { throw new Error('Network error. Check your connection and try again.'); });

  return expectOk<GalleryCreateResponse>(response, true);
}
