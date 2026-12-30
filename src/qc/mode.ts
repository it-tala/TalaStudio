// Practice: the same app with made-up orders that live only on this tablet. Nothing is sent, and it has a storage of its own.
const KEY = 'tala-qc-practice';
/** A build that is practice only (PUBLIC_QC_PRACTICE=1), for showing the app without the database. */
export const only = import.meta.env.PUBLIC_QC_PRACTICE === '1';
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const asked = () => location.hash === '#practice';
if (asked()) { try { localStorage.setItem(KEY, '1'); } catch { /* then it stays for this visit */ } }
export const practice = only || asked() || read();
export const enter = () => { location.hash = '#practice'; location.reload(); };
export const leave = () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } location.hash = '#tasks'; location.reload(); };
