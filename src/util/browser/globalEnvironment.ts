export const IS_TAURI = false;
export const IS_PRODUCTION_HOST =
  typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';
