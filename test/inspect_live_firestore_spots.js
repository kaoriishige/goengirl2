const https = require('https');

const url = 'https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots';

https.get(url, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    try {
      const parsed = JSON.parse(data);
      console.log('--- FIRESTORE SHARED_NETWORK_SPOTS DOCUMENTS ---');
      if (parsed.documents) {
        console.log(`Total documents found: ${parsed.documents.length}`);
        parsed.documents.forEach(doc => {
          const docId = doc.name.split('/').pop();
          const fields = doc.fields || {};
          const name = fields.name ? fields.name.stringValue : '(no name)';
          const spotId = fields.spot_id ? fields.spot_id.stringValue : '(no spot_id)';
          const regAt = fields.registered_at ? fields.registered_at.stringValue : (fields.created_at ? fields.created_at.stringValue : '');
          console.log(`Doc ID: ${docId} | spot_id: ${spotId} | Name: ${name} | regAt: ${regAt}`);
          if (docId === 'master') {
            console.log('>> Master doc spots count:', fields.spots && fields.spots.arrayValue && fields.spots.arrayValue.values ? fields.spots.arrayValue.values.length : 0);
          }
        });
      } else {
        console.log('No documents or error:', parsed);
      }
    } catch (e) {
      console.error(e);
    }
  });
}).on('error', err => console.error(err));
