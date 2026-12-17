// Compatible gateways return their catalog in a few common envelope shapes.
export function extractModelIds(payload) {
  const raw = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.models) ? payload.models : Array.isArray(payload?.data?.models) ? payload.data.models : [];
  return [...new Set(raw.map(item => typeof item === 'string' ? item : item?.id).filter(id => typeof id === 'string' && id.trim()))].sort((a,b) => a.localeCompare(b));
}
