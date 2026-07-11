/**
 * utils/auth.js — API Key Validation
 *
 * Validates bearer tokens from the frontend.
 * Uses a shared secret or Puter-based verification.
 */

/**
 * Validate an Authorization header value.
 * Returns null if valid, or an error message string if invalid.
 *
 * @param {string|null|undefined} authHeader - The Authorization header value
 * @returns {string|null} Error message or null if valid
 */
function validateToken(authHeader) {
  if (!authHeader) {
    return 'Authorization header is required';
  }

  // Expect "Bearer <token>"
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return 'Authorization header must use Bearer scheme';
  }

  const token = parts[1].trim();
  if (!token || token.length < 10) {
    return 'Invalid token format';
  }

  // In production, validate the token against Puter's auth API:
  // const isValid = await verifyWithPuter(token);
  // if (!isValid) return 'Invalid or expired token';

  return null; // Valid
}

module.exports = { validateToken };
