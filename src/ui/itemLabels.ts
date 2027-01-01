// Format tracker item labels and escape values inserted into row markup.
// Escape item names and input values for HTML.
export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Capitalize words in tracker labels, including parenthesized names.
export function titleCase(text: string) {
  return text.replace(/(^|[\s\-\(])([a-z])/g, (_match, prefix, char) => {
    return prefix + char.toUpperCase();
  });
}

// Escape an attribute value using the same HTML rules.
export function escapeAttr(value: string) {
  return escapeHtml(value);
}
