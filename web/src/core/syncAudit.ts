/**
 * SHA-256 Hash and logging utility for Front-to-Back Synchronization Audit.
 */
export async function computeSHA256(content: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const msgBuffer = new TextEncoder().encode(content);
      const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (err) {
    // Ignore and proceed to fallback
  }

  // Fallback hash if crypto is not available (e.g. in non-secure HTTP iframes)
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  return 'fallback_' + Math.abs(hash).toString(16);
}

export function logAudit(stage: string, path: string, content: string, extra = '') {
  computeSHA256(content).then(sha => {
    console.log(
      `[SYNC AUDIT] [${stage}] File: ${path}, Length: ${content.length}, SHA-256: ${sha}, Timestamp: ${new Date().toISOString()}${extra ? ' | ' + extra : ''}`
    );
  });
}
