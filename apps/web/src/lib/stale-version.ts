const KEY = 'tien_version_reload';
const MISSING_CODE =
  /ChunkLoadError|failed to load chunk|loading (css )?chunk|module factory is not available|dynamically imported module|importing a module script failed/i;

/**
 * A tab left open during a release asks for files that no longer exist. Loading the page again
 * fixes that. Once a minute at most, so a lasting fault shows the error page instead of looping.
 */
export function reloadForNewVersion(
  error: Error,
  reload: () => void = () => window.location.reload(),
): boolean {
  if (!MISSING_CODE.test(`${error.name} ${error.message}`)) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  reload();
  return true;
}
