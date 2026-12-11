// New passwords: at least 8 characters with both letters and numbers.
// (Existing accounts with older, shorter passwords can still log in.)
export const passwordProblem = (pw: string): string => {
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must include both letters and numbers.';
  return '';
};
