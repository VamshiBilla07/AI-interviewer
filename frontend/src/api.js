async function request(path, payload, signal) {
  const response = await fetch('/api' + path, {
    method: payload === undefined ? 'GET' : 'POST',
    headers: payload === undefined ? {} : { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  }).catch(error => {
    if (error.name === 'AbortError') throw error;
    throw new Error('The server could not be reached. Try again.');
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    const error = new Error(result.error || 'The request failed. Try again.');
    error.status = response.status;
    throw error;
  }
  return response;
}

export async function api(path, payload, signal) {
  const response = await request(path, payload, signal);
  return response.json().catch(() => { throw new Error('The server returned an unreadable response. Please try again.'); });
}

export async function downloadResumePdf(id, accepted, template) {
  const response = await request('/resumes/' + id + '/pdf', { accepted, template });
  if (response.headers.get('content-type') !== 'application/pdf') {
    throw new Error('The server did not return a PDF. Try again.');
  }
  return response.blob();
}

export async function uploadResume(file) {
  const { id, url, method, fields } = await api('/uploads', { name: file.name, size: file.size });
  let body = file;
  if (fields) {
    body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    body.append('file', file);
  }
  const result = await fetch(url, { method, body }).catch(() => null);
  if (!result?.ok) throw new Error('The file could not be uploaded. Try again.');
  return api('/uploads/' + id + '/complete', {});
}
