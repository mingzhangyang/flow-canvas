import { type MermaidRenderConfig } from '../MermaidViewer';
import { normalizeRenderConfig } from '../config/mermaid-config';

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

async function expectOk<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = await response.json() as { error?: string };
      if (payload?.error) {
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
  const response = await fetch('/api/diagrams', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ...input, config: normalizeRenderConfig(input.config) }),
  });

  return expectOk<GalleryCreateResponse>(response);
}
