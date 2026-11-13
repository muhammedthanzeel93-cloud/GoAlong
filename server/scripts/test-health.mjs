import http from 'http';
import { createApp } from '../dist/app.js';

async function testHealthEndpoint() {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(5050, resolve));
  console.log('Test server listening on port 5050');

  try {
    const response = await fetch('http://localhost:5050/api/v1/health');
    const data = await response.json();

    console.log('Health Endpoint Status Code:', response.status);
    console.log('Health Endpoint Response Body:\n', JSON.stringify(data, null, 2));

    if (response.status !== 200) {
      throw new Error(`Expected HTTP 200, got ${response.status}`);
    }

    if (!data.success || !data.data || data.data.service !== 'keram-backend-api') {
      throw new Error('Invalid health response format');
    }

    if (!data.data.database || typeof data.data.database.readyState !== 'number') {
      throw new Error('Missing safe database readyState in health response');
    }

    console.log('✅ Health endpoint verification passed successfully!');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    console.log('Test server closed');
  }
}

testHealthEndpoint().catch((err) => {
  console.error('❌ Health check failed:', err);
  process.exit(1);
});
