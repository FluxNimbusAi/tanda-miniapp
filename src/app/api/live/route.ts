// Owner P0 override 12-07: /api/live alias -> live-status (public feed consumers
// call /api/live on every TandaBill surface; same handler, same cache posture).
export { GET } from '../live-status/route';
export const dynamic = 'force-dynamic';
