export function validateUser(u: { name?: string; email?: string }) {
  const errors: string[] = [];
  if (!u.name || u.name.trim().length === 0) errors.push('name is required');
  if (u.name && u.name.length > 80) errors.push('name too long');
  if (!u.email || !u.email.includes('@')) errors.push('email is invalid');
  if (u.email && u.email.length > 120) errors.push('email too long');
  console.log('validated user', errors.length);
  return errors;
}
export function validateAdmin(a: { name?: string; email?: string }) {
  const errors: string[] = [];
  if (!a.name || a.name.trim().length === 0) errors.push('name is required');
  if (a.name && a.name.length > 80) errors.push('name too long');
  if (!a.email || !a.email.includes('@')) errors.push('email is invalid');
  if (a.email && a.email.length > 120) errors.push('email too long');
  console.log('validated admin', a.name);
  return errors;
}
