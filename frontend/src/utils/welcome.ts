const WELCOME_STORAGE_KEY = 'agentshield.welcome.completed';

export function hasCompletedWelcome(): boolean {
  try {
    return localStorage.getItem(WELCOME_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markWelcomeCompleted(): void {
  try {
    localStorage.setItem(WELCOME_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors in restricted browser contexts
  }
}

export function resetWelcomeCompleted(): void {
  try {
    localStorage.removeItem(WELCOME_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
