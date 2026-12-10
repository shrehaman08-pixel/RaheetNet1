import type {
  DeliveryOrder,
  HazardZone,
  NegotiationLogEntry,
  PaginatedResult,
  ReliefRequest,
  Vehicle,
  Warehouse,
} from '../types/domain';

export interface PublicConfigResponse {
  demoMode: boolean;
  storeBackend: 'firestore' | 'memory';
  mapsBrowserKey: string;
  geminiModel: string;
  demoPresets: Array<{
    id: string;
    label: string;
    language: 'en' | 'hi' | 'te';
    text: string;
    expectedOutcome: string;
  }>;
  corridors: Array<{
    id: string;
    name: string;
    fromLocation: string;
    toLocation: string;
  }>;
}

export interface SessionStatus {
  authenticated: boolean;
  username: string | null;
}

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = (await res.json()) as T & ApiErrorPayload;
  if (!res.ok) {
    throw new Error(data.error?.message || `Request failed with HTTP ${res.status}`);
  }
  return data;
}

export const apiClient = {
  getConfig: () => apiRequest<PublicConfigResponse>('/api/config'),
  getSession: () => apiRequest<SessionStatus>('/api/auth/session'),
  login: (username: string, passcode: string) =>
    apiRequest<SessionStatus>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, passcode }),
    }),
  logout: () => apiRequest<SessionStatus>('/api/auth/logout', { method: 'POST' }),

  submitSos: (rawText: string, waitingMinutes?: number) =>
    apiRequest<{
      request: ReliefRequest;
      order: DeliveryOrder;
      negotiationLogs: NegotiationLogEntry[];
    }>('/api/sos', {
      method: 'POST',
      body: JSON.stringify({ rawText, waitingMinutes }),
    }),

  listOrders: (page = 1, limit = 5) =>
    apiRequest<PaginatedResult<DeliveryOrder>>(`/api/orders?page=${page}&limit=${limit}`),

  approveOrder: (orderId: string, note?: string) =>
    apiRequest<{ order: DeliveryOrder }>(`/api/orders/${encodeURIComponent(orderId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  rejectOrder: (orderId: string, note?: string) =>
    apiRequest<{ order: DeliveryOrder }>(`/api/orders/${encodeURIComponent(orderId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  advanceOrderStatus: (orderId: string, status: 'IN_TRANSIT' | 'DELIVERED') =>
    apiRequest<{ order: DeliveryOrder }>(`/api/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  triggerDisruption: (
    type: 'flood_road' | 'vehicle_breakdown',
    targetId: string,
    reason?: string,
  ) =>
    apiRequest<{
      disruptionSummary: string;
      affectedOrders: DeliveryOrder[];
      negotiationLogs: NegotiationLogEntry[];
    }>('/api/disrupt', {
      method: 'POST',
      body: JSON.stringify({ type, targetId, reason }),
    }),

  resetDemo: () =>
    apiRequest<{ reset: boolean; message: string }>('/api/demo/reset', { method: 'POST' }),

  listNegotiations: (page = 1, limit = 8) =>
    apiRequest<PaginatedResult<NegotiationLogEntry>>(
      `/api/negotiations?page=${page}&limit=${limit}`,
    ),

  listInventory: (page = 1, limit = 10) =>
    apiRequest<PaginatedResult<Warehouse>>(`/api/inventory?page=${page}&limit=${limit}`),

  listFleet: (page = 1, limit = 10) =>
    apiRequest<PaginatedResult<Vehicle>>(`/api/fleet?page=${page}&limit=${limit}`),

  listHazards: (page = 1, limit = 10) =>
    apiRequest<PaginatedResult<HazardZone>>(`/api/hazards?page=${page}&limit=${limit}`),
};
