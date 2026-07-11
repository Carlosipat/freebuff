/**
 * utils/safety.js — Input Validation & Safety Helpers
 *
 * Provides reusable validation and sanitization for all route handlers.
 */

/**
 * Sanitize a string by trimming whitespace and removing control characters.
 * Returns the sanitized string.
 */
function sanitizeString(input) {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''); // Remove control chars
}

/**
 * Validate that a value is a non-empty string within length limits.
 * Returns an error message or null.
 */
function validateString(input, { field = 'value', min = 1, max = 10000 } = {}) {
  if (typeof input !== 'string') {
    return `${field} must be a string`;
  }
  const trimmed = input.trim();
  if (trimmed.length < min) {
    return `${field} must be at least ${min} character${min === 1 ? '' : 's'}`;
  }
  if (trimmed.length > max) {
    return `${field} must be at most ${max} characters`;
  }
  return null;
}

/**
 * Validate an array of strings.
 * Returns an array of error messages (empty if valid).
 */
function validateStringArray(arr, { field = 'array', maxItems = 50, maxItemLength = 4000 } = {}) {
  const errors = [];
  if (!Array.isArray(arr)) {
    errors.push(`${field} must be an array`);
    return errors;
  }
  if (arr.length === 0) {
    errors.push(`${field} must not be empty`);
    return errors;
  }
  if (arr.length > maxItems) {
    errors.push(`${field} must have at most ${maxItems} items`);
  }
  for (let i = 0; i < arr.length; i++) {
    const itemError = validateString(arr[i], {
      field: `${field}[${i}]`,
      max: maxItemLength,
    });
    if (itemError) errors.push(itemError);
  }
  return errors;
}

/**
 * Basic URL validation (checks format, not reachability).
 * Returns an error message or null.
 */
function validateUrl(input, { field = 'URL' } = {}) {
  if (typeof input !== 'string' || !input.trim()) {
    return `${field} is required`;
  }
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return `${field} must use http or https protocol`;
    }
    return null;
  } catch {
    return `${field} is not a valid URL`;
  }
}

module.exports = {
  sanitizeString,
  validateString,
  validateStringArray,
  validateUrl,
};
