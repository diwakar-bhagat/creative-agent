/** What a new login ID and password must look like. The page and the server both check. */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;
/** Neon Auth keeps email accounts, and takes no longer password. */
export const EMAIL_PASSWORD_MAX = 128;
export const validEmail = (v: string) => v.length <= 100 && /^[^\s@,:]+@[^\s@]+\.[^\s@.]{2,}$/.test(v);
export const validLogin = (id: string) => /^[a-z0-9._-]{3,30}$/.test(id);
