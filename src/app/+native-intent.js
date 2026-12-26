// A .ipk opened from Files or the share sheet arrives as a file:// URL: send it to the install screen.
export function redirectSystemPath({ path }) {
  try {
    if (typeof path === 'string' && path.startsWith('file://')) return `/install?file=${encodeURIComponent(path)}`;
  } catch {}
  return path;
}
