// Staging k6 Spike Test — T-PRF-003 (10x sudden spike -> recovery <= 2 minutes)
// Usage: k6 run --summary-export=k6_summary.json -e BASE_URL=https://staging.minadental.ir -e STAFF_TOKEN=... scripts/phase8/k6-spike-10x.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 10 },  // Baseline
    { duration: '10s', target: 100 }, // Sudden 10x spike
    { duration: '1m', target: 100 },  // Hold spike
    { duration: '10s', target: 10 },  // Drop back to baseline
    { duration: '2m', target: 10 },   // Verify recovery <= 2 min
  ],
  thresholds: {
    http_req_failed: ['rate<0.005'],
    'http_reqs{status:500}': ['count==0'],
  },
};

export default function () {
  const baseUrl = __ENV.BASE_URL || 'http://127.0.0.1:3000';
  const headers = {
    Authorization: `Bearer ${__ENV.STAFF_TOKEN || ''}`,
    Accept: 'application/json',
  };

  const res = http.get(`${baseUrl}/api/sql/patients/page?limit=50`, { headers });
  check(res, { 'spike status 200': (r) => r.status === 200, 'no 5xx': (r) => r.status < 500 });
  sleep(0.1);
}
