// Staging k6 4-Hour Soak Test — T-PRF-004 (4h steady load -> no memory leak or latency degradation)
// Usage: k6 run --summary-export=k6_summary.json -e BASE_URL=https://staging.minadental.ir -e STAFF_TOKEN=... scripts/phase8/k6-soak-4h.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '5m', target: 20 },
    { duration: '4h', target: 20 }, // 4-hour sustained soak on Staging
    { duration: '5m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.001'],
    http_req_duration: ['p(95)<300'],
  },
};

export default function () {
  const baseUrl = __ENV.BASE_URL || 'http://127.0.0.1:3000';
  const headers = {
    Authorization: `Bearer ${__ENV.STAFF_TOKEN || ''}`,
    Accept: 'application/json',
  };

  const r1 = http.get(`${baseUrl}/api/sql/patients/page?limit=50`, { headers });
  check(r1, { 'soak patients page 200': (r) => r.status === 200 });

  const r2 = http.get(`${baseUrl}/api/sql/revision`, { headers });
  check(r2, { 'soak revision 200': (r) => r.status === 200 });

  sleep(0.5);
}
