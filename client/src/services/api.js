export async function request(path, method = 'GET', body, signal) {
  const res = await fetch(`/api${path}`, {
    method, signal,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  });
  if (!res.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The scheduling API is unavailable.');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Request failed.');
  return data;
}
