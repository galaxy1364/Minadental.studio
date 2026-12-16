// Staging k6 Load Test — T-PRF-002 (5x peak clinic users -> 0 5xx, error rate < 0.1%)
// Usage: k6 run --summary-export=k6_summary.json -e BASE_URL=https://staging.minadental.ir -e STAFF_TOKEN=... scripts/phase8/k6-load-5x.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 25 },
    { duration: '5m', target: 50 }, // 5x real peak clinic concurrency (10 -> 50 VUs)
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.001'],
    http_req_duration: ['p(95)<300'],
    'http_reqs{status:500}': ['count==0'],
  },
};

export default function () {
  const baseUrl = __ENV.BASE_URL || 'http://127.0.0.1:3000';
  const headers = {
    Authorization: `Bearer ${__ENV.STAFF_TOKEN || ''}`,
    Accept: 'application/json',
  };

  const r1 = http.get(`${baseUrl}/api/sql/patients/page?limit=50`, { headers });
  check(r1, { 'patients page 200': (r) => r.status === 200, 'no 5xx': (r) => r.status < 500 });

  const r2 = http.get(`${baseUrl}/api/sql/patients/search?q=0912`, { headers });
  check(r2, { 'patients search 200': (r) => r.status === 200, 'no 5xx': (r) => r.status < 500 });

  const r3 = http.get(`${baseUrl}/api/sql/revision`, { headers });
  check(r3, { 'revision 200': (r) => r.status === 200, 'no 5xx': (r) => r.status < 500 });

  sleep(0.2);
}
