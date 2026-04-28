import React, { createContext, useState, useEffect, ReactNode } from 'react';
import api from '../services/api';

export interface User {
  user_id: number;
  email: string;
  username?: string;
  full_name: string;
  firstName?: string;
  lastName?: string;
  role?: string;
  permissions?: {
    tabs?: string[];
  };
}

export interface AuthContextType {
  user: User | null;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => void;
  isLoading: boolean;
  isAuthenticated: boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const initializeAuth = async () => {
      const token = localStorage.getItem('token');
      if (token) {
        try {
          const response = await api.get('/auth/verify-token');
          if (response.data.success) {
            // Get full profile
            const profileResponse = await api.get('/auth/profile');
            if (profileResponse.data.success) {
              setUser(profileResponse.data.data);
            }
          } else {
            localStorage.removeItem('token');
          }
        } catch (error) {
          console.log('Token verification failed, clearing auth');
          localStorage.removeItem('token');
        }
      }
      setIsLoading(false);
    };

    initializeAuth();
  }, []);

  const login = async (identifier: string, password: string): Promise<void> => {
    try {
      setIsLoading(true);
      console.log('Login attempt for:', identifier);

      const response = await api.post('/auth/login', { identifier, password });
      console.log('Full response:', response);
      console.log('response.data:', response.data);
      console.log('response.data type:', typeof response.data);
      console.log('response.data keys:', Object.keys(response.data || {}));

      // Check if the response structure is nested differently
      let token, success, userData;

      // Try accessing from response.data directly
      if ((response as any).data && (response as any).data.token) {
        token = response.data.token;
        success = response.data.success;
        userData = response.data.data;
      } else if ((response as any).token) {
        // Fallback if properties are at response root
        token = (response as any).token;
        success = (response as any).success;
        userData = (response as any).data;
      }

      console.log('Token:', token);
      console.log('Success:', success);
      console.log('UserData:', userData);

      if (success && token && userData) {
        console.log('All required fields present, setting auth');
        localStorage.setItem('token', token);
        setUser(userData);
        setIsLoading(false);
        console.log('Login successful!');
        return;
      }

      console.error('Missing required fields:', { success, hasToken: !!token, hasUserData: !!userData });
      throw new Error('Invalid response: missing required fields');
    } catch (error: any) {
      console.error('Login error:', error);
      setIsLoading(false);
      throw new Error(error.response?.data?.message || error.message || 'Login failed');
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      console.log('Logout API error (continuing anyway)', error);
    }
    localStorage.removeItem('token');
    setUser(null);
  };

  const value: AuthContextType = {
    user,
    login,
    logout,
    isLoading,
    isAuthenticated: !!user,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
