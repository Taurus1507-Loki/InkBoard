export function createId(): string {
  const now = Date.now().toString(16).padStart(12, '0');
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    const uuid = crypto.randomUUID().replace(/-/g, '');
    return `${now.slice(0, 8)}-${now.slice(8, 12)}-7${uuid.slice(13, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20, 32)}`;
  }
  const rand = Math.random().toString(16).slice(2).padEnd(16, '0');
  return `${now.slice(0, 8)}-${now.slice(8, 12)}-7${rand.slice(0, 3)}-8${rand.slice(3, 6)}-${rand.slice(6, 18)}`;
}
