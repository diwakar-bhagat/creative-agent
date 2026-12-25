/** What a new login ID and password must look like. The page and the server both check. */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;
export const validLogin = (id: string) => /^[a-z0-9._-]{3,30}$/.test(id);
