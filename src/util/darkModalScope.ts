export function getIsDarkModalScope(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.classList.contains('dark') ||
    document.documentElement.classList.contains('theme-dark')
  );
}
