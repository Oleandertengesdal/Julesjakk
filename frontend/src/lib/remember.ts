/** Small choices this device remembers, such as the last time control. Never needed for anything to work. */
export function recall(name: string): string | null {
  try {
    return localStorage.getItem(`sjakkportal.${name}`);
  } catch {
    return null;
  }
}

export function remember(name: string, value: string): void {
  try {
    localStorage.setItem(`sjakkportal.${name}`, value);
  } catch {
    // Private mode or full storage: asked again next time.
  }
}
