const https = require('https');

const url = 'https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots/SPOT_1793071933885';

https.get(url, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    try {
      const parsed = JSON.parse(data);
      console.log('--- RECENT SPOT DATA ---');
      console.log(JSON.stringify(parsed.fields, null, 2));
    } catch (e) {
      console.error(e);
    }
  });
}).on('error', err => console.error(err));
