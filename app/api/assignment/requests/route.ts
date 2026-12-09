const serviceUrl = () => (process.env.REQUEST_API_URL || 'http://request-api:8080').replace(/\/$/, '');
const responseHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

async function forward(path: string, init?: RequestInit) {
  try {
    const response = await fetch(`${serviceUrl()}${path}`, { ...init, signal: AbortSignal.timeout(8000) });
    const body = await response.text();
    return new Response(body, { status: response.status, headers: { ...responseHeaders, 'Content-Type': 'application/json' } });
  } catch {
    return Response.json({ error: 'Request service is unavailable.' }, { status: 503, headers: responseHeaders });
  }
}

export async function GET() {
  return forward('/requests');
}

export async function POST(request: Request) {
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 10000) {
      return Response.json({ error: 'Request is too large.' }, { status: 413, headers: responseHeaders });
    }
    return forward('/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400, headers: responseHeaders });
  }
}

export async function PATCH(request: Request) {
  try {
    const input = await request.json() as { id?: number; status?: string };
    if (!Number.isSafeInteger(input.id) || !input.status) {
      return Response.json({ error: 'Provide a request ID and status.' }, { status: 400, headers: responseHeaders });
    }
    return forward(`/requests/${input.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: input.status }),
    });
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400, headers: responseHeaders });
  }
}
