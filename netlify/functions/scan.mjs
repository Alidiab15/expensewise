// Runs the same scan logic as api/scan.js on Netlify.
import handler from '../../api/scan.js'

export default async (request) => {
  let body
  try { body = await request.json() } catch { body = undefined }
  let status = 200
  let payload
  const res = { status(s) { status = s; return this }, json(j) { payload = j } }
  await handler({ method: request.method, headers: { authorization: request.headers.get('authorization') || '' }, body }, res)
  return Response.json(payload, { status })
}

export const config = { path: '/api/scan' }
