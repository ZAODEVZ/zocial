// What stays on this device only: who you follow, what you saved, who you hid, your draft.
const get = (k) => { try { const v = JSON.parse(localStorage.getItem('zocial.' + k)); return Array.isArray(v) ? v : []; } catch { return []; } };
export const has = (k, v) => get(k).includes(String(v).toLowerCase());
export const all = get;
export function toggle(k, v) { const x = String(v).toLowerCase(), l = get(k), on = !l.includes(x); localStorage.setItem('zocial.' + k, JSON.stringify(on ? [x, ...l].slice(0, 500) : l.filter((y) => y !== x))); return on; }
export const note = (k, v) => { if (v === undefined) return localStorage.getItem('zocial.' + k) ?? ''; v === '' ? localStorage.removeItem('zocial.' + k) : localStorage.setItem('zocial.' + k, v); return v; };
