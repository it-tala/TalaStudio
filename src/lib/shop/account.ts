// Who is signed in. The pages only use the four functions of `account`, so the real sign-in can replace the
// demonstration here without touching them.
//
// `demo` is what this preview runs on: nothing leaves the browser, no email is sent, no account exists anywhere.
// The real one needs Supabase Auth (email links) with a table for the company details: a change to the live project,
// so it waits for the user's go-ahead.
export type Person = { email: string; name?: string; company?: string; country?: string; business?: string };
export interface Account {
  demo: boolean;
  current(): Person | null;
  // Asks for a sign-in link. The person's details go along when they register.
  requestLink(p: Person): Promise<void>;
  // demo only: does what clicking the link in the email will do
  openLink(): void;
  signOut(): void;
}
const ME = 'ts_demo_account', ASKED = 'ts_demo_link', KNOWN = 'ts_demo_known';
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off */ } };

const demo: Account = {
  demo: true,
  current: () => read(ME),
  async requestLink(p) {
    const known: Record<string, Person> = read(KNOWN) ?? {}, email = p.email.trim().toLowerCase();
    known[email] = { ...known[email], ...p, email };
    write(KNOWN, known); write(ASKED, email);
  },
  openLink() { const known = read(KNOWN) ?? {}; write(ME, known[read(ASKED)] ?? null); write(ASKED, null); },
  signOut() { write(ME, null); },
};
export const account = demo;

// Only pages of this site: a link like ?next=https://… is ignored
export const nextPage = (fallback = '/account') => {
  const n = new URLSearchParams(location.search).get('next');
  return n && /^\/(?![/\\])/.test(n) ? n : fallback;
};
