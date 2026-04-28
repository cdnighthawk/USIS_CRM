export const hasTabAccess = (user: any, tabKey: string): boolean => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Boolean(user?.permissions?.tabs?.includes(tabKey));
};
