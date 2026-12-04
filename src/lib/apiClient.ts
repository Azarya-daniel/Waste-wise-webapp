function resolveApiUrl(path: string): string {
  const configuredBase = (
    (import.meta.env.VITE_API_BASE_URL as string | undefined) || ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (!configuredBase) {
    return path;
  }
  return `${configuredBase}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function postApiJson<T>(
  path: string,
  payload: unknown,
  actionLabel = 'request'
): Promise<T> {
  const url = resolveApiUrl(path);
  let response: Response;

  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (networkErr) {
    console.error(`[WasteWise Client] Network error during ${actionLabel}`, {
      url,
      message:
        networkErr instanceof Error ? networkErr.message : String(networkErr),
    });
    throw new Error(
      `Network error: Unable to reach the WasteWise backend for ${actionLabel}. Check your internet connection and try again.`
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const trimmed = rawText.trim();

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  // Inspect HTTP status & Content-Type before attempting JSON.parse
  if (looksLikeHtml) {
    console.error(`[WasteWise Client] Received HTML instead of JSON from ${url}`, {
      status: response.status,
      contentType,
      snippet: trimmed.slice(0, 160),
    });

    if (response.status === 413) {
      throw new Error(
        'Upload error (HTTP 413): The image payload exceeded the server size limit. Please select a smaller photograph.'
      );
    }

    if (response.status === 200 || response.status === 404) {
      throw new Error(
        `Routing error (HTTP ${response.status}): The API route "${path}" returned an HTML page instead of the backend function. Ensure Cloudflare Pages Functions (functions/api/) are deployed and _routes.json includes "/api/*".`
      );
    }

    if (response.status === 502 || response.status === 504) {
      throw new Error(
        `Gateway error (HTTP ${response.status}): The serverless backend timed out or failed to respond during ${actionLabel}. Please try again with a smaller image.`
      );
    }

    throw new Error(
      `Server routing error (HTTP ${response.status}): Received HTML instead of JSON from "${path}".`
    );
  }

  if (!trimmed) {
    console.error(`[WasteWise Client] Empty response body from ${url}`, {
      status: response.status,
      contentType,
    });
    throw new Error(
      `Backend returned an empty response (HTTP ${response.status}) during ${actionLabel}.`
    );
  }

  const isJsonContentType =
    contentType.includes('application/json') ||
    contentType.includes('+json');

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    console.error(`[WasteWise Client] Non-JSON response from ${url}`, {
      status: response.status,
      contentType,
      isJsonContentType,
      snippet: trimmed.slice(0, 180),
    });

    if (response.status === 413) {
      throw new Error(
        'Upload error (HTTP 413): The uploaded image exceeds the server size limit.'
      );
    }

    throw new Error(
      `Invalid server response (HTTP ${response.status}, Content-Type: ${
        contentType || 'unknown'
      }) during ${actionLabel}. Expected JSON.`
    );
  }

  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === 'object'
        ? (parsed as { error?: unknown; message?: unknown; source?: unknown })
        : null;
    const serverMessage =
      typeof errObj?.error === 'string' && errObj.error.trim()
        ? errObj.error.trim()
        : typeof errObj?.message === 'string' && errObj.message.trim()
        ? errObj.message.trim()
        : `Backend error (HTTP ${response.status}) during ${actionLabel}.`;

    const errorSource =
      typeof errObj?.source === 'string' ? errObj.source : 'backend';

    console.error(`[WasteWise Client] API error from ${url}`, {
      status: response.status,
      source: errorSource,
      serverMessage,
    });
    throw new Error(serverMessage);
  }

  if (!isJsonContentType && typeof parsed !== 'object') {
    throw new Error(
      `Unexpected response format from backend (${contentType || 'unknown'}).`
    );
  }

  return parsed as T;
}
