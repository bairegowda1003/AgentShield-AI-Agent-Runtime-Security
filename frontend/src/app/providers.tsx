import React from 'react';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AppStateProvider } from '@/contexts/AppStateContext';

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <ToastProvider>
          <AppStateProvider>{children}</AppStateProvider>
        </ToastProvider>
      </ThemeProvider>
    </MotionConfig>
  );
};
