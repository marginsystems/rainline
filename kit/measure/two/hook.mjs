const home = `file://${process.env.MODULES ?? process.env.ROOT}/package.json`;
export async function resolve(asked, context, next) {
  const name = asked.replace('rapier3d-deterministic-compat', 'rapier3d-compat');
  const bare = !name.startsWith('.') && !name.startsWith('/') && !name.startsWith('file:') && !name.startsWith('node:') && !name.startsWith('data:');
  return next(name, bare ? { ...context, parentURL: home } : context);
}
