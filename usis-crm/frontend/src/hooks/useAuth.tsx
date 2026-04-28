import { useContext } from 'react';
import { AuthContext } from './AuthContext';
import type { AuthContextType } from './AuthContext';

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    console.error('useAuth was called outside AuthProvider (or during HMR remount). Returning safe fallback context.');
    return {
      user: null,
      login: async () => {
        throw new Error('Authentication provider is not ready. Please refresh the page and try again.');
      },
      logout: () => {
        localStorage.removeItem('token');
      },
      isLoading: false,
      isAuthenticated: false,
    };
  }
  return context;
};
