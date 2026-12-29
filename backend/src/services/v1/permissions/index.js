// Permissões por pessoa. Spec: docs/superpowers/specs/2026-12-09-permissoes-design.md
// O papel (role) é só o atalho de origem; superadmin é um selo que implica todas.

export const PERMISSIONS = [
  'upload',
  'download', // reservada: ainda não libera nada
  'panel.view',
  'panel.audit',
  'panel.operate',
  'panel.configure',
  'users.list',
  'users.create',
  'users.edit',
  'users.delete',
];

export const PRESETS = {
  user: ['upload'],
  admin: PERMISSIONS.filter((p) => p !== 'download'),
};

// quem tem a chave da esquerda precisa da da direita
const DEPENDS_ON = {
  'panel.audit': 'panel.view',
  'panel.operate': 'panel.view',
  'panel.configure': 'panel.view',
  'users.create': 'users.list',
  'users.edit': 'users.list',
  'users.delete': 'users.list',
};

const KNOWN = new Set(PERMISSIONS);

/** Completa as dependências, tira chaves desconhecidas e repetidas, e ordena como PERMISSIONS. */
export function withDependencies(list) {
  const set = new Set((list ?? []).filter((p) => KNOWN.has(p)));
  for (const p of [...set]) if (DEPENDS_ON[p]) set.add(DEPENDS_ON[p]);
  return PERMISSIONS.filter((p) => set.has(p));
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Permissões que valem: superadmin tem todas; lista guardada (mesmo vazia) manda; null segue o preset do papel. */
export function effectivePermissions(user) {
  if (user?.role === 'superadmin') return [...PERMISSIONS];
  if (Array.isArray(user?.permissions)) return withDependencies(user.permissions);
  return [...(PRESETS[user?.role] ?? [])];
}

/** O papel que uma lista de permissões vale (quem entra pelo Aegis: o papel da conta não conta). */
export function roleFor(list) {
  if (sameSet(list, PERMISSIONS)) return 'superadmin';
  return sameSet(list, PRESETS.admin) ? 'admin' : 'user';
}

/** Foge do preset do papel? */
export function isCustom(user) {
  if (user?.role === 'superadmin' || !Array.isArray(user?.permissions)) return false;
  return !sameSet(withDependencies(user.permissions), PRESETS[user.role] ?? []);
}

/** O que gravar: null quando a lista é igual ao preset do papel (volta a seguir o preset). */
export function storedPermissions(list, role) {
  const full = withDependencies(list);
  const preset = PRESETS[role];
  return preset && sameSet(full, preset) ? null : full;
}

/** O ator pode mexer no alvo? Superadmin só por superadmin; senão, o alvo não pode ter nada que o ator não tem. */
export function canManage(actor, target) {
  if (target?.role === 'superadmin') return actor?.role === 'superadmin';
  const mine = effectivePermissions(actor);
  return effectivePermissions(target).every((p) => mine.includes(p));
}

/** Chaves que o ator tentaria conceder sem ter. */
export function exceedsOwn(actor, list) {
  const mine = effectivePermissions(actor);
  return withDependencies(list).filter((p) => !mine.includes(p));
}
