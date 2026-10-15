
export const ROLE_ROUTES = {
  patient: "/clearmind",
  child_patient: "/clearmind-kids",
  psychologist: "/psicologa",
};

export function getRoleRoute(role, passwordChangeRequired = false) {
  if (passwordChangeRequired && ['patient', 'child_patient'].includes(role)) return '/cambiar-contrasena';
  return ROLE_ROUTES[role] ?? "/login";
}
