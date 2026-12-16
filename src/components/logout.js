export async function logout(endpoint, loginPath) {
  try {
    const response = await fetch(endpoint, { method: 'POST' });
    if (response.status === 503) {
      window.alert('Other devices may still be signed in. Sign in again and retry logout.');
    } else if (!response.ok) {
      throw new Error();
    }
    // Discard the in-memory router cache, including protected pages.
    window.location.replace(loginPath);
  } catch {
    window.alert('Sign-out could not be confirmed. Please retry before leaving this device.');
  }
}
